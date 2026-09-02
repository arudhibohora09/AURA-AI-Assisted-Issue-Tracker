import type { GetServerSideProps } from 'next';
import { requireUser } from '@/lib/auth';

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await requireUser(context);
  return {
    redirect: {
      destination: 'user' in session ? '/projects' : '/login',
      permanent: false,
    },
  };
};

export default function Home() {
  return null;
}
