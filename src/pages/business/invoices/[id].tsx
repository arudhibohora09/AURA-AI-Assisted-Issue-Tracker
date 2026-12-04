import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireClient } from '@/lib/auth';
import { CLIENT_COLORS } from '@/lib/theme';
import BusinessShell from '@/components/BusinessShell';
import InvoiceDocument, { type InvoiceData } from '@/components/InvoiceDocument';

type Props = {
  contactName: string;
  companyName: string;
  companyLogoUrl: string | null;
  invoice: InvoiceData;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireClient(context);
  if ('redirect' in session) return session;

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };

  const profile = await prisma.clientProfile.findUnique({ where: { userId: session.user.id } });
  if (!profile) return { notFound: true };

  // Clients only ever see their own invoices, and never drafts or voided ones.
  const inv = await prisma.invoice.findFirst({ where: { id, clientProfileId: profile.id, status: { in: ['SENT', 'PAID'] } }, include: { items: true } });
  if (!inv) return { notFound: true };

  return {
    props: {
      contactName: session.user.name,
      companyName: profile.companyName,
      companyLogoUrl: profile.logoUrl ?? null,
      invoice: {
        number: inv.number,
        status: inv.status,
        currency: inv.currency,
        issueDate: inv.issueDate.toISOString(),
        dueDate: inv.dueDate.toISOString(),
        paidAt: inv.paidAt?.toISOString() ?? null,
        notes: inv.notes,
        companyName: profile.companyName,
        contactName: session.user.name,
        items: inv.items.map((i) => ({ id: i.id, description: i.description, quantity: i.quantity, unitAmount: i.unitAmount })),
      },
    },
  };
};

export default function ClientInvoice({ contactName, companyName, companyLogoUrl, invoice }: Props) {
  return (
    <BusinessShell companyName={companyName} contactName={contactName} companyLogoUrl={companyLogoUrl}>
      <Link href="/business/billing" style={{ color: CLIENT_COLORS.primary, fontSize: 13 }} title="Back to billing">
        ← Billing
      </Link>
      <div style={{ marginTop: 12 }}>
        <InvoiceDocument invoice={invoice} />
      </div>
    </BusinessShell>
  );
}
