import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { DevEnvironment, DevLinkKind, EnvironmentType, Prisma, Project, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { notifyUsers } from '@/lib/notify';
import { syncConcernAfterStatus } from '@/lib/concernSync';
import { minutesLoggedToday } from '@/lib/timeLogReport';
import { WORKDAY_MINUTES } from '@/lib/timeLogTypes';
import { extractTicketNumbers, guessEnvironmentType, parseSmartCommands } from '@/lib/devKeys';
import { normalizeStages, sprintStages, STATUS_LABELS, STATUS_ORDER } from '@/lib/statusFlow';
import { createRelease } from '@/lib/releases';

/**
 * Turns GitHub webhook events into ticket updates, the way Jira's GitHub integration does:
 * the ticket key (AURA-42) in a branch name, commit message or PR title is the only link.
 *
 * Default automation, limited to each project's own stages and only ever moving a ticket forward:
 *   branch created / pushed        -> In Progress
 *   pull request opened            -> Testing in Development
 *   PR merged into the dev branch  -> Ready for Staging   (when no other PR of the ticket is open)
 *   staging deployment succeeds    -> Ready for Testing
 *   production deployment succeeds -> Completed
 * Projects without deployment events get the same two moves when commits reach the staging / production branch.
 *
 * A production release (a successful production deployment, or commits reaching the production branch) also
 * creates the project's next version X.Y.Z.A from the tickets it completed; see releases.ts and versions.ts.
 */

export function newWebhookSecret(): string {
  return randomBytes(24).toString('hex');
}

export function signatureIsValid(rawBody: Buffer, secret: string, header: string | undefined): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(header.slice('sha256='.length), 'hex');
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Automated moves are recorded against this inactive account, so they show as "GitHub" in a ticket's history. */
export async function githubBotUserId(): Promise<string> {
  const email = 'github-bot@aura.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing.id;
  const bot = await prisma.user.create({
    data: { name: 'GitHub', email, passwordHash: randomBytes(32).toString('hex'), role: 'DEVELOPER', isActive: false },
  });
  return bot.id;
}

type ProjectWithEnvs = Project & { environments: DevEnvironment[] };

type TaskRow = Prisma.TaskGetPayload<{ include: { sprint: true; assignees: true } }>;

type Ctx = { project: ProjectWithEnvs; botId: string; notes: string[] };

async function tasksForKeys(project: Project, ...texts: (string | null | undefined)[]): Promise<TaskRow[]> {
  if (!project.keyPrefix) return [];
  const numbers = extractTicketNumbers(project.keyPrefix, ...texts);
  if (numbers.length === 0) return [];
  return prisma.task.findMany({ where: { projectId: project.id, number: { in: numbers } }, include: { sprint: true, assignees: true } });
}

async function link(
  ctx: Ctx,
  task: TaskRow,
  kind: DevLinkKind,
  externalId: string,
  data: { title: string; url?: string | null; state?: string | null; author?: string | null; branch?: string | null; baseBranch?: string | null; sha?: string | null; environment?: string | null }
) {
  const values = {
    title: data.title.slice(0, 300),
    url: data.url ?? null,
    state: data.state ?? null,
    author: data.author ?? null,
    branch: data.branch ?? null,
    baseBranch: data.baseBranch ?? null,
    sha: data.sha ?? null,
    environment: data.environment ?? null,
  };
  await prisma.devLink.upsert({
    where: { taskId_kind_externalId: { taskId: task.id, kind, externalId } },
    create: { projectId: ctx.project.id, taskId: task.id, kind, externalId, ...values },
    update: values,
  });
}

/** Moves a ticket forward to `target` if its project (and sprint) have that stage; never backwards. */
async function advance(ctx: Ctx, taskId: string, target: TaskStatus, why: string): Promise<boolean> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, include: { sprint: true, assignees: true } });
  if (!task) return false;
  const from = STATUS_ORDER.indexOf(task.status);
  const to = STATUS_ORDER.indexOf(target);
  if (from === -1 || to === -1 || to <= from) return false;
  if (!normalizeStages(ctx.project.stages).includes(target)) return false;
  if (task.sprint && !sprintStages(task.sprint.stages, ctx.project.stages).includes(target)) return false;

  await prisma.$transaction([
    prisma.task.update({ where: { id: task.id }, data: { status: target } }),
    prisma.taskStatusEvent.create({ data: { taskId: task.id, fromStatus: task.status, toStatus: target, changedById: ctx.botId, note: `GitHub: ${why}` } }),
  ]);
  await notifyUsers(
    [task.createdById, ...task.assignees.map((a) => a.userId)],
    ctx.botId,
    'STATUS_CHANGE',
    `GitHub moved "${task.name}" to ${STATUS_LABELS[target]} (${why})`,
    `/projects/${ctx.project.slug}/tasks/${task.id}`
  );
  await syncConcernAfterStatus(task.id, target, ctx.botId, 'GitHub');
  ctx.notes.push(`${ctx.project.keyPrefix}-${task.number} -> ${STATUS_LABELS[target]}`);
  return true;
}

function envForName(project: ProjectWithEnvs, name: string): { type: EnvironmentType; branch: string | null } {
  const mapped = project.environments.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return mapped ? { type: mapped.type, branch: mapped.branch } : { type: guessEnvironmentType(name), branch: null };
}

async function findUserByEmail(email: string | null | undefined) {
  if (!email) return null;
  return prisma.user.findFirst({
    where: { isActive: true, OR: [{ email: { equals: email, mode: 'insensitive' } }, { contactEmail: { equals: email, mode: 'insensitive' } }] },
  });
}

type PushCommit = { id: string; message: string; url?: string; author?: { name?: string; email?: string } };

async function handlePush(ctx: Ctx, payload: any) {
  const ref: string = payload.ref ?? '';
  if (!ref.startsWith('refs/heads/') || payload.deleted) return;
  const branch = ref.slice('refs/heads/'.length);
  const commits: PushCommit[] = Array.isArray(payload.commits) ? payload.commits : [];
  const repoUrl: string | undefined = payload.repository?.html_url;

  // The branch name alone links its tickets and starts them.
  for (const task of await tasksForKeys(ctx.project, branch)) {
    await link(ctx, task, 'BRANCH', branch, { title: branch, url: repoUrl ? `${repoUrl}/tree/${branch}` : null, state: 'open', author: payload.pusher?.name, branch });
    await advance(ctx, task.id, 'IN_PROGRESS', `branch ${branch} pushed`);
  }

  // Projects that don't report GitHub deployments are promoted by branch instead: commits reaching the
  // staging branch make a ticket Ready for Testing, and the production branch completes it. Once a project
  // sends deployment events, those take over (a merge to main is not yet a successful deploy).
  const envOfBranch = ctx.project.environments.find((e) => e.branch === branch);
  const promoteTo: TaskStatus | null =
    envOfBranch?.type === 'STAGING' ? 'READY_FOR_TESTING' : envOfBranch?.type === 'PRODUCTION' ? 'COMPLETED' : null;
  const usesDeployments = promoteTo ? Boolean(await prisma.githubDelivery.findFirst({ where: { projectId: ctx.project.id, event: 'deployment_status' }, select: { id: true } })) : false;

  const touched = new Set<string>();
  for (const commit of commits) {
    const tasks = await tasksForKeys(ctx.project, commit.message);
    if (tasks.length === 0) continue;
    const title = commit.message.split('\n')[0];
    const committer = ctx.project.smartCommits ? await findUserByEmail(commit.author?.email) : null;
    const commands = ctx.project.smartCommits ? parseSmartCommands(commit.message) : null;
    for (const task of tasks) {
      // Smart commands run once per commit, even though the same sha is reported again when it is merged on.
      const seen = await prisma.devLink.findFirst({ where: { taskId: task.id, kind: 'COMMIT', sha: commit.id } });
      await link(ctx, task, 'COMMIT', `${commit.id}:${branch}`, { title, url: commit.url, author: commit.author?.name, branch, sha: commit.id });
      await advance(ctx, task.id, 'IN_PROGRESS', `commit ${commit.id.slice(0, 7)}`);
      touched.add(task.id);
      if (promoteTo && !usesDeployments) await advance(ctx, task.id, promoteTo, `commit ${commit.id.slice(0, 7)} reached ${branch}`);
      if (seen || !commands || !committer) continue;
      if (commands.comment) await prisma.comment.create({ data: { taskId: task.id, authorId: committer.id, body: `${commands.comment}\n(from commit ${commit.id.slice(0, 7)})` } });
      if (commands.minutes) {
        // Same rule as the time-log form: a day holds at most a full workday, so log only what fits.
        const room = WORKDAY_MINUTES - (await minutesLoggedToday(committer.id));
        const minutes = Math.min(commands.minutes, room);
        if (minutes > 0) await prisma.timeLogEntry.create({ data: { taskId: task.id, userId: committer.id, minutes, note: `commit ${commit.id.slice(0, 7)}${minutes < commands.minutes ? ` (capped at the ${WORKDAY_MINUTES}-minute day)` : ''}` } });
      }
      if (commands.done) await advance(ctx, task.id, 'COMPLETED', `#done in commit ${commit.id.slice(0, 7)}`);
    }
  }

  // No deployment events: commits reaching the production branch are the release.
  if (promoteTo === 'COMPLETED' && !usesDeployments && touched.size > 0) {
    const release = await createRelease(ctx.project, [...touched], { externalId: `push:${payload.after ?? commits[commits.length - 1]?.id}`, sha: payload.after ?? null, environment: envOfBranch?.name ?? branch, actorId: ctx.botId });
    if (release) ctx.notes.push(`${ctx.project.name} ${release.version} released`);
  }
}

async function handleCreate(ctx: Ctx, payload: any) {
  if (payload.ref_type !== 'branch') return;
  const branch: string = payload.ref;
  const repoUrl: string | undefined = payload.repository?.html_url;
  for (const task of await tasksForKeys(ctx.project, branch)) {
    await link(ctx, task, 'BRANCH', branch, { title: branch, url: repoUrl ? `${repoUrl}/tree/${branch}` : null, state: 'open', author: payload.sender?.login, branch });
    await advance(ctx, task.id, 'IN_PROGRESS', `branch ${branch} created`);
  }
}

async function handlePullRequest(ctx: Ctx, payload: any) {
  const pr = payload.pull_request;
  if (!pr) return;
  const action: string = payload.action;
  const head: string = pr.head?.ref ?? '';
  const base: string = pr.base?.ref ?? '';
  const merged = Boolean(pr.merged);
  const state = merged ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open';

  for (const task of await tasksForKeys(ctx.project, pr.title, head)) {
    await link(ctx, task, 'PULL_REQUEST', String(pr.number), {
      title: `#${pr.number} ${pr.title}`,
      url: pr.html_url,
      state,
      author: pr.user?.login,
      branch: head,
      baseBranch: base,
      sha: merged ? pr.merge_commit_sha : pr.head?.sha,
    });

    if (action === 'closed' && merged) {
      const devBranches = ctx.project.environments.filter((e) => e.type === 'DEVELOPMENT' || e.type === 'TESTING').map((e) => e.branch).filter(Boolean);
      if (devBranches.length && !devBranches.includes(base)) continue;
      // Only when this was the ticket's last open pull request.
      const others = await prisma.devLink.count({ where: { taskId: task.id, kind: 'PULL_REQUEST', state: { in: ['open', 'draft'] }, NOT: { externalId: String(pr.number) } } });
      if (others === 0) await advance(ctx, task.id, 'READY_FOR_STAGING', `PR #${pr.number} merged into ${base}`);
    } else if (action !== 'closed') {
      await advance(ctx, task.id, pr.draft ? 'IN_PROGRESS' : 'TESTING_IN_DEVELOPMENT', `PR #${pr.number} ${pr.draft ? 'drafted' : 'opened'}`);
    }
  }
}

async function handleDeploymentStatus(ctx: Ctx, payload: any) {
  const deployment = payload.deployment;
  const status = payload.deployment_status;
  if (!deployment || !status) return;
  const state: string = status.state;
  if (!['success', 'failure', 'error'].includes(state)) return;

  const envName: string = status.environment || deployment.environment || 'unknown';
  const env = envForName(ctx.project, envName);
  const branches = [deployment.ref, env.branch].filter((b): b is string => Boolean(b));

  // Without asking GitHub for the commit list, a deployment covers the tickets whose commits or merged PRs
  // reached the environment's branch (push events carry every commit of a merge), or that match its sha.
  const candidates = await prisma.devLink.findMany({
    where: {
      projectId: ctx.project.id,
      OR: [
        { kind: 'COMMIT', branch: { in: branches } },
        { kind: 'COMMIT', sha: deployment.sha },
        { kind: 'PULL_REQUEST', state: 'merged', baseBranch: { in: branches } },
        { kind: 'PULL_REQUEST', state: 'merged', sha: deployment.sha },
      ],
    },
    select: { taskId: true },
  });
  const taskIds = [...new Set(candidates.map((c) => c.taskId))];
  const external = String(deployment.id);

  for (const taskId of taskIds) {
    const task = await prisma.task.findUnique({ where: { id: taskId }, include: { sprint: true, assignees: true } });
    if (!task) continue;
    const already = await prisma.devLink.findFirst({ where: { taskId, kind: 'DEPLOYMENT', environment: envName, state: 'success', NOT: { externalId: external } } });
    if (already) continue;
    await link(ctx, task, 'DEPLOYMENT', external, {
      title: `Deployed to ${envName}`,
      url: status.target_url || status.log_url || null,
      state,
      author: status.creator?.login,
      branch: deployment.ref,
      sha: deployment.sha,
      environment: envName,
    });
    if (state !== 'success') continue;
    if (env.type === 'STAGING') await advance(ctx, taskId, 'READY_FOR_TESTING', `deployed to ${envName}`);
    if (env.type === 'PRODUCTION') await advance(ctx, taskId, 'COMPLETED', `deployed to ${envName}`);
  }
  ctx.notes.push(`${envName} deployment ${state}: ${taskIds.length} ticket(s)`);

  // A successful production deployment is a release: it gets the next version of the project.
  if (env.type === 'PRODUCTION' && state === 'success') {
    const release = await createRelease(ctx.project, taskIds, { externalId: external, sha: deployment.sha, environment: envName, actorId: ctx.botId });
    if (release) ctx.notes.push(`${ctx.project.name} ${release.version} released`);
  }
}

/** Processes one verified delivery and returns a one-line summary for the project's event log. */
export async function processGithubEvent(project: ProjectWithEnvs, event: string, payload: any): Promise<string> {
  const ctx: Ctx = { project, botId: await githubBotUserId(), notes: [] };
  switch (event) {
    case 'ping':
      return 'Connected - GitHub sent a ping';
    case 'push':
      await handlePush(ctx, payload);
      break;
    case 'create':
      await handleCreate(ctx, payload);
      break;
    case 'pull_request':
      await handlePullRequest(ctx, payload);
      break;
    case 'deployment_status':
      await handleDeploymentStatus(ctx, payload);
      break;
    default:
      return 'Ignored';
  }
  return ctx.notes.length ? ctx.notes.join('; ') : 'No ticket changed';
}
