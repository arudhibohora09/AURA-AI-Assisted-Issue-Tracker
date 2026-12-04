import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { assertProjectAccess, getMentionCandidates, serializeMessage, ProjectAccessError } from '@/lib/chat';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import ProjectChatPanel from '@/components/ProjectChatPanel';
import type { ChatMember, ChatMessage } from '@/hooks/useProjectChat';

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  members: ChatMember[];
  initialMessages: ChatMessage[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  try {
    await assertProjectAccess(project.id, session.user.id);
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return { redirect: { destination: `/projects/${slug}`, permanent: false } };
    }
    throw err;
  }

  const [members, messages] = await Promise.all([
    getMentionCandidates(project.id),
    prisma.projectMessage.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { author: true, attachments: true },
    }),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      members,
      initialMessages: messages.map(serializeMessage),
    },
  };
};

export default function ProjectChat({ currentUser, project, members, initialMessages }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${project.name}`}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{project.name} Chat</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        Mention teammates with @Name, attach photos, videos or files, paste links, or record a voice note.{' '}
        <Link href={`/projects/${project.slug}/files`} style={{ color: COLORS.primaryDark }}>
          All shared files
        </Link>
      </p>

      <div style={{ marginTop: 12, border: `1px solid ${COLORS.border}`, borderRadius: 8, background: '#fff', display: 'flex', flexDirection: 'column', height: '65vh' }}>
        <ProjectChatPanel projectSlug={project.slug} initialMessages={initialMessages} members={members} />
      </div>
    </AppShell>
  );
}
