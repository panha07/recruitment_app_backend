import { apiFetch } from "./client";

export interface InvoiceItem {
  id: number;
  invoice_number: string;
  client_id: number;
  client_name?: string;
  agreement_id: number;
  candidate_id?: number | null;
  candidate_name?: string;
  status: string;
  is_overdue: boolean;
  issue_date: string | null;
  due_date: string | null;
  currency: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  credited_amount: number;
  remaining_balance: number;
  void_reason?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PaymentReceiptItem {
  id: number;
  receipt_number: string;
  invoice_id: number;
  invoice_number?: string;
  currency?: string;
  client_id?: number | null;
  client_name?: string;
  candidate_id?: number | null;
  candidate_name?: string;
  amount: number;
  payment_date: string;
  method: string;
  reference: string;
  recorded_by_id: number | null;
  created_at: string;
}

export interface CreditNoteItem {
  id: number;
  credit_note_number: string;
  invoice_id: number;
  invoice_number?: string;
  currency?: string;
  client_id?: number | null;
  client_name?: string;
  candidate_id?: number | null;
  candidate_name?: string;
  guarantee_claim_id: number | null;
  amount: number;
  reason: string;
  status: string;
  created_by_id: number | null;
  created_at: string;
}

export interface PlacementItem {
  id: number;
  placement_code: string;
  application_id: number;
  job_id: number;
  client_id: number;
  candidate_id: number;
  recruiter_id: number | null;
  agreed_salary: number;
  calculated_fee: number;
  currency: string;
  joining_date: string;
  guarantee_days: number;
  status: string;
}

export interface GuaranteeClaimItem {
  id: number;
  guarantee_id: number;
  claim_type: string;
  reason: string;
  status: string;
  created_at?: string;
}

export interface GuaranteeItem {
  id: number;
  placement_id: number;
  start_date: string;
  end_date: string;
  status: string;
  completed_at: string | null;
  claims?: GuaranteeClaimItem[];
  created_at?: string;
  updated_at?: string;
}

export interface CommissionItem {
  id: number;
  placement_id: number;
  user_id: number;
  rule_id: number | null;
  rate_pct: number;
  base_amount: number;
  amount: number;
  status: string;
  approved_at: string | null;
  paid_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ExpenseItem {
  id: number;
  category: string;
  amount: number;
  currency: string;
  incurred_on: string;
  client_id?: number | null;
  client_name?: string;
  candidate_id?: number | null;
  candidate_name?: string;
  description: string;
  recorded_by_id: number | null;
  created_at?: string;
}

export async function fetchInvoices(): Promise<{ items: InvoiceItem[] }> {
  return apiFetch<{ items: InvoiceItem[] }>("/invoices");
}

export async function createInvoice(payload: {
  client_id: number;
  agreement_id: number;
  candidate_id?: number | null;
  currency?: string;
  tax_rate?: number;
  items: Array<{ placement_id?: number | null; description: string; amount: number }>;
}): Promise<InvoiceItem> {
  return apiFetch<InvoiceItem>("/invoices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createInvoiceFromPlacement(placementId: number): Promise<InvoiceItem> {
  return apiFetch<InvoiceItem>(`/invoices/from-placement/${placementId}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function approveInvoice(invoiceId: number): Promise<InvoiceItem> {
  return apiFetch<InvoiceItem>(`/invoices/${invoiceId}/approve`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function voidInvoice(invoiceId: number, reason: string): Promise<InvoiceItem> {
  return apiFetch<InvoiceItem>(`/invoices/${invoiceId}/void`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function fetchPayments(): Promise<{ items: PaymentReceiptItem[] }> {
  return apiFetch<{ items: PaymentReceiptItem[] }>("/payments");
}

export async function recordInvoicePayment(
  invoiceId: number,
  payload: { amount: number; method?: string; payment_date?: string; reference?: string }
): Promise<{ payment: PaymentReceiptItem; invoice: InvoiceItem }> {
  return apiFetch<{ payment: PaymentReceiptItem; invoice: InvoiceItem }>(
    `/invoices/${invoiceId}/payments`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchCreditNotes(): Promise<{ items: CreditNoteItem[] }> {
  return apiFetch<{ items: CreditNoteItem[] }>("/credit-notes");
}

export async function createCreditNote(payload: {
  invoice_id: number;
  amount: number;
  reason: string;
}): Promise<{ credit_note: CreditNoteItem; invoice: InvoiceItem }> {
  return apiFetch<{ credit_note: CreditNoteItem; invoice: InvoiceItem }>("/credit-notes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchPlacements(): Promise<{ items: PlacementItem[] }> {
  return apiFetch<{ items: PlacementItem[] }>("/placements");
}

export async function fetchGuarantees(): Promise<{ items: GuaranteeItem[] }> {
  return apiFetch<{ items: GuaranteeItem[] }>("/guarantees");
}

export async function completeGuarantee(guaranteeId: number): Promise<GuaranteeItem> {
  return apiFetch<GuaranteeItem>(`/guarantees/${guaranteeId}/complete`, {
    method: "POST",
  });
}

export async function fetchCommissions(): Promise<{ items: CommissionItem[] }> {
  return apiFetch<{ items: CommissionItem[] }>("/commissions");
}

export async function approveCommission(commissionId: number): Promise<CommissionItem> {
  return apiFetch<CommissionItem>(`/commissions/${commissionId}/approve`, {
    method: "POST",
  });
}

export async function markCommissionPayable(commissionId: number): Promise<CommissionItem> {
  return apiFetch<CommissionItem>(`/commissions/${commissionId}/mark-payable`, {
    method: "POST",
  });
}

export async function payCommission(commissionId: number): Promise<CommissionItem> {
  return apiFetch<CommissionItem>(`/commissions/${commissionId}/pay`, {
    method: "POST",
  });
}

export async function fetchExpenses(): Promise<{ items: ExpenseItem[] }> {
  return apiFetch<{ items: ExpenseItem[] }>("/expenses");
}

export async function createExpense(payload: {
  category: string;
  amount: number;
  incurred_on?: string;
  client_id?: number | null;
  candidate_id?: number | null;
  description?: string;
}): Promise<ExpenseItem> {
  return apiFetch<ExpenseItem>("/expenses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
