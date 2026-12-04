import type { CSSProperties } from 'react';
import { formatMoney, INVOICE_COLORS, INVOICE_LABELS, invoiceTotal, type InvoiceStatusKey } from '@/lib/billingTypes';
import { useFormatDate } from '@/hooks/useCalendarMode';

export type InvoiceData = {
  number: number;
  status: InvoiceStatusKey;
  currency: string;
  issueDate: string;
  dueDate: string;
  paidAt: string | null;
  notes: string | null;
  companyName: string;
  contactName: string;
  items: { id: string; description: string; quantity: number; unitAmount: number }[];
};

/** A printable invoice, shared by the business development view and the client portal. */
export default function InvoiceDocument({ invoice }: { invoice: InvoiceData }) {
  const fmt = useFormatDate();
  const color = INVOICE_COLORS[invoice.status];
  const total = invoiceTotal(invoice.items);

  return (
    <div style={sheet}>
      <style>{`@media print { body * { visibility: hidden; } .invoice-sheet, .invoice-sheet * { visibility: visible; } .invoice-sheet { position: absolute; inset: 0; border: none !important; box-shadow: none !important; } .no-print { display: none !important; } }`}</style>
      <div className="invoice-sheet" style={{ ...inner }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, letterSpacing: '0.12em', color: '#6c68a0', fontWeight: 700 }}>INVOICE</div>
            <h1 style={{ margin: '2px 0 0', fontSize: 30 }}>#{invoice.number}</h1>
          </div>
          <span style={{ borderRadius: 999, padding: '4px 14px', fontSize: 12, fontWeight: 700, color, background: `${color}1A`, border: `1px solid ${color}55` }}>{INVOICE_LABELS[invoice.status]}</span>
        </div>

        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', margin: '22px 0', fontSize: 14 }}>
          <div>
            <div style={metaLabel}>Billed to</div>
            <b>{invoice.companyName}</b>
            <div>{invoice.contactName}</div>
          </div>
          <div>
            <div style={metaLabel}>Issued</div>
            {fmt(invoice.issueDate)}
          </div>
          <div>
            <div style={metaLabel}>Due</div>
            {fmt(invoice.dueDate)}
          </div>
          {invoice.paidAt && (
            <div>
              <div style={metaLabel}>Paid</div>
              {fmt(invoice.paidAt)}
            </div>
          )}
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr>
              <th style={th}>Description</th>
              <th style={{ ...th, textAlign: 'right' }}>Qty</th>
              <th style={{ ...th, textAlign: 'right' }}>Unit price</th>
              <th style={{ ...th, textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((i) => (
              <tr key={i.id}>
                <td style={td}>{i.description}</td>
                <td style={{ ...td, textAlign: 'right' }}>{i.quantity}</td>
                <td style={{ ...td, textAlign: 'right' }}>{formatMoney(i.unitAmount, invoice.currency)}</td>
                <td style={{ ...td, textAlign: 'right' }}>{formatMoney(i.quantity * i.unitAmount, invoice.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} style={{ ...td, textAlign: 'right', fontWeight: 700, borderBottom: 'none' }}>
                Total
              </td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700, fontSize: 16, borderBottom: 'none' }}>{formatMoney(total, invoice.currency)}</td>
            </tr>
          </tfoot>
        </table>

        {invoice.notes && <p style={{ marginTop: 20, fontSize: 13, color: '#4a4768', whiteSpace: 'pre-wrap' }}>{invoice.notes}</p>}
      </div>
      <div className="no-print" style={{ marginTop: 14 }}>
        <button type="button" onClick={() => window.print()} style={printBtn}>
          Print / save as PDF
        </button>
      </div>
    </div>
  );
}

const sheet: CSSProperties = { maxWidth: 760 };
const inner: CSSProperties = { background: '#fff', border: '1px solid #e5e3f0', borderRadius: 16, padding: 32, color: '#15132b' };
const metaLabel: CSSProperties = { fontSize: 11, color: '#6c68a0', fontWeight: 700, marginBottom: 2, textTransform: 'uppercase' };
const th: CSSProperties = { textAlign: 'left', padding: '8px 6px', borderBottom: '2px solid #15132b', fontSize: 12, textTransform: 'uppercase', color: '#6c68a0' };
const td: CSSProperties = { padding: '10px 6px', borderBottom: '1px solid #e5e3f0' };
const printBtn: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: '1px solid #e5e3f0', background: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
