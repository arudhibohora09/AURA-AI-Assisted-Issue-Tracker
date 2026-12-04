// Pure, no server-only imports — safe to use from client components.

export type BillingIntervalKey = 'MONTHLY' | 'YEARLY';
export type InvoiceStatusKey = 'DRAFT' | 'SENT' | 'PAID' | 'VOID';

export const CURRENCIES = ['NPR', 'USD', 'EUR', 'INR'] as const;

export const INTERVAL_LABELS: Record<BillingIntervalKey, string> = { MONTHLY: 'month', YEARLY: 'year' };

export const INVOICE_LABELS: Record<InvoiceStatusKey, string> = { DRAFT: 'Draft', SENT: 'Sent', PAID: 'Paid', VOID: 'Void' };

export const INVOICE_COLORS: Record<InvoiceStatusKey, string> = { DRAFT: '#6B7280', SENT: '#0891B2', PAID: '#15803D', VOID: '#B91C1C' };

/** Whole-unit amount a person types ("1500.50") to minor units (150050). Null if not a valid non-negative amount. */
export function toMinor(input: string | number): number | null {
  const n = typeof input === 'number' ? input : Number(String(input).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function formatMoney(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function invoiceTotal(items: { quantity: number; unitAmount: number }[]): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitAmount, 0);
}

/** Price normalised to a month, to tell an upgrade from a downgrade across monthly and yearly plans. */
export function monthlyEquivalent(plan: { amount: number; interval: BillingIntervalKey }): number {
  return plan.interval === 'YEARLY' ? plan.amount / 12 : plan.amount;
}
