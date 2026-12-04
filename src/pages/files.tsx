import type { GetServerSideProps } from 'next';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import FilesBrowser from '@/components/FilesBrowser';

type Props = { currentUser: { name: string; role: string } };

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  return { props: { currentUser: { name: session.user.name, role: session.user.role } } };
};

export default function MyFiles({ currentUser }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink }}>My files</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>Photos, videos, voice notes and documents you sent in project chats, or sent and received in direct messages.</p>
      <FilesBrowser />
    </AppShell>
  );
}
