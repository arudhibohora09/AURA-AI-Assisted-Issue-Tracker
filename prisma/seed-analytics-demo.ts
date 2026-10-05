// Additive demo-data seed: inserts 10 new projects with 20 tasks each, on top of
// whatever already exists in the DB (does not touch existing users/projects/tasks).
// Run with: npx tsx prisma/seed-analytics-demo.ts
import { PrismaClient, UserRole, TaskStatus, TaskPriority, TaskType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { faker } from '@faker-js/faker';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const PROJECT_NAMES = [
  'Nimbus CRM', 'Orbit Billing', 'Falcon Logistics', 'Harbor Analytics', 'Quill Docs',
  'Vertex Payments', 'Solace Support Desk', 'Pinnacle Inventory', 'Lumen Scheduling', 'Anchor Compliance',
];

const ROLES: UserRole[] = ['PROJECT_MANAGER', 'DEVELOPER', 'QA'];

const LINEAR_ORDER: TaskStatus[] = [
  'BACKLOG', 'TASK_BREAKDOWN', 'TODO', 'IN_PROGRESS', 'TESTING_IN_DEVELOPMENT',
  'READY_FOR_STAGING', 'READY_FOR_TESTING', 'QA_TESTING', 'VERIFICATION', 'COMPLETED',
];
const STATUSES: TaskStatus[] = [...LINEAR_ORDER, 'REVERTED'];
const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const TYPES: TaskType[] = ['FEATURE', 'BUG_FIXES', 'MISCELLANEOUS', 'CLIENT_CONCERN'];

function randomFrom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

type StatusEvent = {
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedById: string;
  changedAt: Date;
};

function buildStatusHistory(
  finalStatus: TaskStatus,
  createdAt: Date,
  endAt: Date,
  creatorId: string,
  userIds: string[]
): StatusEvent[] {
  const sequence: TaskStatus[] = [];

  if (finalStatus === 'REVERTED') {
    const preRevertSteps = Math.min(Math.max(2, Math.floor(Math.random() * 4) + 2), LINEAR_ORDER.length - 2);
    for (let i = 0; i <= preRevertSteps; i++) sequence.push(LINEAR_ORDER[i]);
    sequence.push('REVERTED');
  } else {
    const endIndex = LINEAR_ORDER.indexOf(finalStatus);
    for (let i = 0; i <= endIndex; i++) sequence.push(LINEAR_ORDER[i]);
  }

  const span = Math.max(endAt.getTime() - createdAt.getTime(), 1000 * 60 * 60);
  const n = sequence.length;

  return sequence.map((toStatus, i) => ({
    fromStatus: i === 0 ? null : sequence[i - 1],
    toStatus,
    changedById: i === 0 ? creatorId : randomFrom(userIds),
    changedAt: new Date(createdAt.getTime() + (span * (i + 1)) / (n + 1)),
  }));
}

async function main() {
  // Reuse whatever staff users already exist; top up to at least 6 so assignees/status
  // changers vary instead of collapsing onto a single account.
  const existingUsers = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'QA'] } } });
  const users = [...existingUsers];
  const neededNewUsers = Math.max(0, 6 - users.length);
  for (let i = 0; i < neededNewUsers; i++) {
    users.push(await prisma.user.create({
      data: {
        name: faker.person.fullName(),
        email: faker.internet.email().toLowerCase(),
        passwordHash: faker.string.alphanumeric(32),
        role: randomFrom(ROLES),
        isActive: true,
        avatarUrl: faker.image.avatar(),
      },
    }));
  }
  const userIds = users.map((u) => u.id);

  const existingSlugs = new Set((await prisma.project.findMany({ select: { slug: true } })).map((p) => p.slug));

  let totalTasks = 0;
  const now = new Date();

  for (const name of PROJECT_NAMES) {
    let slug = slugify(name);
    let suffix = 1;
    while (existingSlugs.has(slug)) {
      slug = `${slugify(name)}-${++suffix}`;
    }
    existingSlugs.add(slug);

    // Projects must predate their own tickets — backdate the project so every task
    // (and its status history) can fall between project creation and now.
    const projectCreatedAt = faker.date.recent({ days: 75 });

    const project = await prisma.project.create({
      data: {
        name,
        slug,
        clientName: faker.company.name(),
        description: faker.lorem.sentence(),
        createdAt: projectCreatedAt,
      },
    });

    const tagNames = faker.helpers.arrayElements(['v1', 'phase 2', 'urgent', 'backend', 'frontend', 'QA', 'infra'], 3);
    const tags = [];
    for (const tagName of tagNames) {
      tags.push(await prisma.tag.create({ data: { name: tagName, projectId: project.id } }));
    }

    for (let i = 0; i < 20; i++) {
      totalTasks++;

      // Spread statuses so the dashboard's status/priority/trend charts have real
      // variety instead of a flat distribution.
      let status: TaskStatus;
      if (i < 8) status = 'COMPLETED'; // healthy completion rate
      else if (i < 10) status = 'REVERTED';
      else status = randomFrom(STATUSES.filter((s) => s !== 'COMPLETED' && s !== 'REVERTED'));

      const createdBy = randomFrom(users);
      const assignees = faker.helpers.arrayElements(users, faker.number.int({ min: 1, max: 3 }));
      // Always after the project's own creation date, so a project's tickets and
      // their status history never predate the project itself.
      const createdAt = faker.date.between({ from: projectCreatedAt, to: now });
      const updatedAt = now;

      const statusHistory = buildStatusHistory(status, createdAt, updatedAt, createdBy.id, userIds);

      await prisma.task.create({
        data: {
          projectId: project.id,
          name: faker.hacker.phrase(),
          description: faker.lorem.sentences(2),
          status,
          priority: randomFrom(PRIORITIES),
          taskType: randomFrom(TYPES),
          deadline: faker.date.soon({ days: 30 }),
          estimatedMinutes: faker.number.int({ min: 30, max: 480 }),
          createdById: createdBy.id,
          createdAt,
          updatedAt,
          tags: { create: faker.helpers.arrayElements(tags, faker.number.int({ min: 1, max: 2 })).map((t) => ({ tagId: t.id })) },
          assignees: { create: assignees.map((u) => ({ userId: u.id })) },
          statusEvents: { create: statusHistory },
        },
      });
    }

    console.log(`Seeded project "${name}" (${slug}) with 20 tasks.`);
  }

  console.log(`Done. Added ${PROJECT_NAMES.length} projects, ${totalTasks} tasks, ${neededNewUsers} new users.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
