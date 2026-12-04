import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { canAccessProject } from '@/lib/businessAccess';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import FilesBrowser from '@/components/FilesBrowser';

type Props = { currentUser: { name: string; role: string }; project: { slug: string; name: string } };

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project || !(await canAccessProject(session.user, project.id))) return { notFound: true };

  return { props: { currentUser: { name: session.user.name, role: session.user.role }, project: { slug: project.slug, name: project.name } } };
};

export default function BusinessProjectFiles({ currentUser, project }: Props) {
  return (
    <BusinessTeamShell currentUser={currentUser} chatProjectSlug={project.slug} wide>
      <Link href={`/business/team/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, margin: '4px 0 0', fontSize: 28 }}>{project.name} Files</h1>
      <p style={{ color: '#888', fontSize: 13, margin: '4px 0 14px' }}>
        Documents filed with the project, plus every file shared with the clients you look after and in the developer chat.
      </p>
      <FilesBrowser projectSlug={project.slug} />
    </BusinessTeamShell>
  );
}
