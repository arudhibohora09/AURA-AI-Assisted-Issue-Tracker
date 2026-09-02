import { PrismaClient, UserRole, TaskStatus, TaskPriority, TaskType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { faker } from '@faker-js/faker';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const PROJECTS = [
  { name: 'One2One App', slug: 'one2one-app', clientName: 'One2One Inc.' },
  { name: 'Acme Portal', slug: 'acme-portal', clientName: 'Acme Corp.' },
  { name: 'ZenHR', slug: 'zenhr', clientName: 'ZenHR' },
  { name: 'EduSuite', slug: 'edusuite', clientName: 'EduSuite' },
];

const ROLES: UserRole[] = ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'QA'];

const LINEAR_ORDER: TaskStatus[] = [
  'BACKLOG', 'TASK_BREAKDOWN', 'TODO', 'IN_PROGRESS', 'TESTING_IN_DEVELOPMENT',
  'READY_FOR_STAGING', 'READY_FOR_TESTING', 'QA_TESTING', 'VERIFICATION', 'COMPLETED',
];

const STATUSES: TaskStatus[] = [...LINEAR_ORDER, 'REVERTED'];
const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const TYPES: TaskType[] = ['FEATURE', 'BUG_FIXES', 'MISCELLANEOUS'];

function randomFrom<T>(arr: T[]) {
  return arr[Math.floor(Math.random() * arr.length)];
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
  creator: { id: string },
  users: { id: string }[],
  revertCount: number,
  compressToSameDay: boolean
): StatusEvent[] {
  const sequence: TaskStatus[] = [];

  if (finalStatus === 'REVERTED') {
    const preRevertSteps = Math.min(Math.max(2, Math.floor(Math.random() * 4) + 2), LINEAR_ORDER.length - 2);
    for (let i = 0; i <= preRevertSteps; i++) sequence.push(LINEAR_ORDER[i]);
    for (let r = 0; r < Math.max(1, revertCount); r++) {
      sequence.push('REVERTED');
      if (r < revertCount - 1) sequence.push('TASK_BREAKDOWN');
    }
  } else {
    const endIndex = LINEAR_ORDER.indexOf(finalStatus);
    for (let i = 0; i <= endIndex; i++) sequence.push(LINEAR_ORDER[i]);
  }

  const span = compressToSameDay
    ? 1000 * 60 * 60 * 6
    : Math.max(endAt.getTime() - createdAt.getTime(), 1000 * 60 * 60);
  const n = sequence.length;

  return sequence.map((toStatus, i) => ({
    fromStatus: i === 0 ? null : sequence[i - 1],
    toStatus,
    changedById: i === 0 ? creator.id : randomFrom(users).id,
    changedAt: new Date(createdAt.getTime() + (span * (i + 1)) / (n + 1)),
  }));
}

async function main() {
  // 1. Create users
  const users = [];
  for (let i = 0; i < 15; i++) {
    const role = ROLES[Math.floor(i / 4)] || 'DEVELOPER';
    users.push(await prisma.user.create({
      data: {
        name: faker.person.fullName(),
        email: faker.internet.email().toLowerCase(),
        passwordHash: faker.string.alphanumeric(32), // Not real hash, just for seed
        role,
        isActive: true,
        avatarUrl: faker.image.avatar(),
      }
    }));
  }

  // 2. Create projects
  const projects = [];
  for (const proj of PROJECTS) {
    projects.push(await prisma.project.create({
      data: {
        ...proj,
        description: faker.lorem.sentence(),
      }
    }));
  }

  // 3. Create tags per project
  const tagNames = ['v1', 'v1.1', 'phase 2', 'august 21', 'urgent', 'backend', 'frontend', 'QA', 'infra'];
  const tagsByProject: Record<string, any[]> = {};
  for (const project of projects) {
    tagsByProject[project.id] = [];
    for (const tagName of faker.helpers.arrayElements(tagNames, 4)) {
      tagsByProject[project.id].push(await prisma.tag.create({
        data: { name: tagName, projectId: project.id }
      }));
    }
  }

  // 4. Create ~200 tasks with status event histories and edge cases
  let taskCount = 0;
  const tasks = [];
  const now = new Date();
  for (const project of projects) {
    const numTasks = faker.number.int({ min: 40, max: 60 });
    for (let i = 0; i < numTasks; i++) {
      taskCount++;
      // Edge cases
      let status: TaskStatus = randomFrom(STATUSES);
      let description = faker.lorem.sentences(2);
      let isHalted = false;
      let edgeCase = '';
      let revertCount = 1;
      let compressToSameDay = false;

      // Edge case logic
      if (taskCount <= 8) { status = 'REVERTED'; revertCount = 1; edgeCase = 'reverted_once'; }
      else if (taskCount <= 12) { status = 'REVERTED'; revertCount = 2; edgeCase = 'reverted_twice'; }
      else if (taskCount <= 14) { status = 'REVERTED'; revertCount = 3; edgeCase = 'reverted_thrice'; }
      else if (taskCount <= 20) { status = randomFrom(['IN_PROGRESS', 'READY_FOR_TESTING']); edgeCase = 'stale'; }
      else if (taskCount <= 25) { status = randomFrom(['IN_PROGRESS', 'READY_FOR_STAGING']); edgeCase = 'past_deadline'; }
      else if (taskCount <= 28) { status = 'COMPLETED'; compressToSameDay = true; edgeCase = 'same_day_deploy'; }
      else if (taskCount <= 38) { description = ''; edgeCase = 'empty_description'; }
      else if (taskCount <= 42) { isHalted = true; edgeCase = 'halted'; }

      // Task fields
      const createdBy = randomFrom(users);
      const assignees = faker.helpers.arrayElements(users, faker.number.int({ min: 1, max: 3 }));
      const taskType = randomFrom(TYPES);
      const priority = randomFrom(PRIORITIES);
      const deadline = faker.date.soon({ days: 30 });
      const estimatedMinutes = faker.number.int({ min: 30, max: 480 });
      const createdAt = faker.date.past({ years: 1 });
      const updatedAt = now;

      const statusHistory = buildStatusHistory(
        status,
        createdAt,
        updatedAt,
        createdBy,
        users,
        revertCount,
        compressToSameDay
      );

      // Create task
      const task = await prisma.task.create({
        data: {
          projectId: project.id,
          name: faker.hacker.phrase(),
          description,
          status,
          priority,
          taskType,
          deadline,
          estimatedMinutes,
          isHalted,
          createdById: createdBy.id,
          createdAt,
          updatedAt,
          tags: {
            create: faker.helpers.arrayElements(tagsByProject[project.id], faker.number.int({ min: 1, max: 2 })).map(tag => ({
              tagId: tag.id
            }))
          },
          assignees: {
            create: assignees.map(user => ({ userId: user.id }))
          },
          statusEvents: {
            create: statusHistory
          }
        }
      });

      tasks.push(task);
    }
  }

  console.log(`Seeded ${users.length} users, ${projects.length} projects, ${taskCount} tasks.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
