import { TaskStatus } from '@prisma/client';

export type StatusEventLike = {
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: Date;
};

export type TaskStatusDates = {
  enteredAt: Partial<Record<TaskStatus, Date>>;
  qaTestingCompletedAt: Date | null;
  completedAt: Date | null;
  reversionCount: number;
};

export function computeTaskStatusDates(events: StatusEventLike[]): TaskStatusDates {
  const sorted = [...events].sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());

  const enteredAt: Partial<Record<TaskStatus, Date>> = {};
  let qaTestingCompletedAt: Date | null = null;
  let reversionCount = 0;

  for (const event of sorted) {
    if (!(event.toStatus in enteredAt)) {
      enteredAt[event.toStatus] = event.changedAt;
    }
    if (event.toStatus === 'REVERTED') {
      reversionCount++;
    }
    if (qaTestingCompletedAt === null && event.fromStatus === 'QA_TESTING') {
      qaTestingCompletedAt = event.changedAt;
    }
  }

  return {
    enteredAt,
    qaTestingCompletedAt,
    completedAt: enteredAt.COMPLETED ?? null,
    reversionCount,
  };
}
