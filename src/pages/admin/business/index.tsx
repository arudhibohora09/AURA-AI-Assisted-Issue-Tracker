import type { GetServerSideProps } from 'next';

// The business directory now lives in the Business Team area.
export const getServerSideProps: GetServerSideProps = async (context) => {
  const q = typeof context.query.q === 'string' ? `?q=${encodeURIComponent(context.query.q)}` : '';
  return { redirect: { destination: `/business/team/directory${q}`, permanent: false } };
};

export default function Moved() {
  return null;
}
