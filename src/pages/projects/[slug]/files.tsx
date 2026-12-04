import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { projectFileAccess } from '@/lib/projectFiles';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import FilesBrowser from '@/components/FilesBrowser';

type Props = { currentUser: { name: string; role: string }; project: { slug: string; name: string } };

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  if (!(await projectFileAccess(session.user, project.id)).library) return { redirect: { destination: `/projects/${slug}`, permanent: false } };

  return { props: { currentUser: { name: session.user.name, role: session.user.role }, project: { slug: project.slug, name: project.name } } };
};

export default function ProjectFiles({ currentUser, project }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{project.name} Files</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        Project documents, plus every file shared in its chat, tasks and developer conversations.{' '}
        <Link href={`/projects/${project.slug}/chat`} style={{ color: COLORS.primaryDark }}>
          Open chat
        </Link>
      </p>
      <FilesBrowser projectSlug={project.slug} />
    </AppShell>
  );
}
