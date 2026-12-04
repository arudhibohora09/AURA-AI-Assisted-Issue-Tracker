import type { GetServerSideProps } from 'next';
import { DateTime } from '@/hooks/useCalendarMode';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { STATUS_ACCENTS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import StatusDot from '@/components/StatusDot';

type HistoryEntry = {
  id: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: string;
  changedByName: string;
  note: string | null;
};

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  task: { id: string; name: string; status: TaskStatus };
  history: HistoryEntry[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  const id = context.params?.id;
  if (typeof slug !== 'string' || typeof id !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const task = await prisma.task.findFirst({
    where: { id, projectId: project.id },
    include: { statusEvents: { orderBy: { changedAt: 'asc' }, include: { changedBy: true } } },
  });
  if (!task) return { notFound: true };

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      task: { id: task.id, name: task.name, status: task.status },
      history: task.statusEvents.map((e) => ({
        id: e.id,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        changedAt: e.changedAt.toISOString(),
        changedByName: e.changedBy.name,
        note: e.note,
      })),
    },
  };
};

export default function TaskStatusHistory({ currentUser, project, task, history }: Props) {
  return (
    <AppShell currentUser={currentUser} project={project}>
      <div style={{ maxWidth: 700 }}>
        <Link href={`/projects/${project.slug}/tasks/${task.id}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${task.name}`}>
          ← {task.name}
        </Link>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>Status History</h1>
        <p style={{ color: '#888', fontSize: 13, marginTop: -8, display: 'flex', alignItems: 'center', gap: 6 }}>
          Currently: <StatusDot status={task.status} bold />
        </p>

        <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column' }}>
          {[...history].reverse().map((h, i, arr) => (
            <div key={h.id} style={{ display: 'flex', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <span style={timelineDotStyle(h.toStatus)} />
                {i < arr.length - 1 && <span style={timelineLineStyle} />}
              </div>
              <div style={{ paddingBottom: 16, fontSize: 13 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {h.fromStatus ? (
                    <>
                      <StatusDot status={h.fromStatus} />
                      <span style={{ color: '#ccc' }}>→</span>
                    </>
                  ) : (
                    <span style={{ color: '#888' }}>Created in</span>
                  )}
                  <StatusDot status={h.toStatus} bold />
                </div>
                <div style={{ color: '#888', marginTop: 3 }}>
                  {h.changedByName} · <DateTime value={h.changedAt} />
                </div>
                {h.note && <div style={{ color: '#555', marginTop: 3 }}>{h.note}</div>}
              </div>
            </div>
          ))}
          {history.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No status changes yet.</p>}
        </div>
      </div>
    </AppShell>
  );
}

function timelineDotStyle(status: TaskStatus): CSSProperties {
  return {
    width: 10,
    height: 10,
    borderRadius: '50%',
    background: STATUS_ACCENTS[status],
    flexShrink: 0,
    marginTop: 4,
  };
}

const timelineLineStyle: CSSProperties = {
  flex: 1,
  width: 2,
  background: COLORS.border,
  marginTop: 2,
};
