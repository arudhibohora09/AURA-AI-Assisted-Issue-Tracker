import type { GetServerSideProps } from 'next';
import { requireUser } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';

// Client conversations moved to the business development team. Old links (including saved notifications)
// land the business team on their client list and everyone else back on the project.
export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  const slug = context.params?.slug;
  const destination = isBusinessTeam(session.user.role) ? '/business/team/clients' : typeof slug === 'string' ? `/projects/${slug}` : '/projects';
  return { redirect: { destination, permanent: false } };
};

export default function MovedClients() {
  return null;
}
