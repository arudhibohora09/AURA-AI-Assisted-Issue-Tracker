import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageBilling } from '@/lib/billing';
import { canAccessClient } from '@/lib/businessAccess';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import InvoiceDocument, { type InvoiceData } from '@/components/InvoiceDocument';

type Props = {
  currentUser: { name: string; role: string };
  clientId: string;
  invoice: InvoiceData;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageBilling(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };

  const inv = await prisma.invoice.findUnique({ where: { id }, include: { items: true, client: { include: { user: { select: { name: true } } } } } });
  if (!inv || !canAccessClient(session.user, inv.client)) return { notFound: true };

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      clientId: inv.clientProfileId,
      invoice: {
        number: inv.number,
        status: inv.status,
        currency: inv.currency,
        issueDate: inv.issueDate.toISOString(),
        dueDate: inv.dueDate.toISOString(),
        paidAt: inv.paidAt?.toISOString() ?? null,
        notes: inv.notes,
        companyName: inv.client.companyName,
        contactName: inv.client.user.name,
        items: inv.items.map((i) => ({ id: i.id, description: i.description, quantity: i.quantity, unitAmount: i.unitAmount })),
      },
    },
  };
};

export default function InvoiceView({ currentUser, clientId, invoice }: Props) {
  return (
    <BusinessTeamShell currentUser={currentUser}>
      <Link href={`/business/team/billing/${clientId}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to this client">
        ← {invoice.companyName}
      </Link>
      <div style={{ marginTop: 12 }}>
        <InvoiceDocument invoice={invoice} />
      </div>
    </BusinessTeamShell>
  );
}
