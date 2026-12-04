import type { GetServerSideProps } from 'next';
import { requireBusinessTeam } from '@/lib/auth';

// The business development workspace opens on the leads inbox.
export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  return { redirect: { destination: '/business/team/leads', permanent: false } };
};

export default function BusinessTeamHome() {
  return null;
}
