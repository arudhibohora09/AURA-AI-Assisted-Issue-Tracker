import type { GetServerSideProps } from 'next';

// The business directory now lives in the Business Team area.
export const getServerSideProps: GetServerSideProps = async (context) => {
  return { redirect: { destination: `/business/team/directory/${context.params?.id}`, permanent: false } };
};

export default function Moved() {
  return null;
}
