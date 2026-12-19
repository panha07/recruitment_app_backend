"use client";

import type { Dispatch, FormEvent, ReactNode, SetStateAction } from "react";
import { X } from "lucide-react";
import type {
  AgreementItem,
  CandidateItem,
  ClientItem,
  InvoiceItem,
  PlacementItem,
} from "@/lib/api";
import { formatMoney } from "@/lib/formatters";
import { SearchableSelect } from "../SearchableSelect";

interface DrawerShellProps {
  open: boolean;
  label: string;
  closeLabel: string;
  title: string;
  subtitle: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

function FinanceDrawerShell({
  open,
  label,
  closeLabel,
  title,
  subtitle,
  wide = false,
  onClose,
  children,
}: DrawerShellProps) {
  if (!open) return null;
  return (
    <div className="layer" role="dialog" aria-modal="true" aria-label={label}>
      <div className="scrim" onClick={onClose} />
      <aside className={wide ? "drawer drawer--wide" : "drawer"}>
        <div className="drawer__head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            type="button"
            className="ibtn ibtn--line"
            onClick={onClose}
            aria-label={closeLabel}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export interface CreateInvoiceDrawerProps {
  open: boolean;
  saving: boolean;
  invPlacementId: string;
  invClientId: string;
  invAgreementId: string;
  invCandidateId: string;
  invDesc: string;
  invAmount: string;
  invTaxRate: string;
  placements: PlacementItem[];
  clients: ClientItem[];
  agreements: AgreementItem[];
  clientAgreements: AgreementItem[];
  candidates: CandidateItem[];
  resolveClientName: (clientId?: number | null, fallback?: string) => string;
  resolveCandidateName: (candidateId?: number | null, fallback?: string) => string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  setInvPlacementId: Dispatch<SetStateAction<string>>;
  setInvClientId: Dispatch<SetStateAction<string>>;
  setInvAgreementId: Dispatch<SetStateAction<string>>;
  setInvCandidateId: Dispatch<SetStateAction<string>>;
  setInvDesc: Dispatch<SetStateAction<string>>;
  setInvAmount: Dispatch<SetStateAction<string>>;
  setInvTaxRate: Dispatch<SetStateAction<string>>;
}

export function CreateInvoiceDrawer({
  open,
  saving,
  invPlacementId,
  invClientId,
  invAgreementId,
  invCandidateId,
  invDesc,
  invAmount,
  invTaxRate,
  placements,
  clients,
  agreements,
  clientAgreements,
  candidates,
  resolveClientName,
  resolveCandidateName,
  onClose,
  onSubmit,
  setInvPlacementId,
  setInvClientId,
  setInvAgreementId,
  setInvCandidateId,
  setInvDesc,
  setInvAmount,
  setInvTaxRate,
}: CreateInvoiceDrawerProps) {
  return (
    <FinanceDrawerShell
      open={open}
      wide
      label="Create invoice"
      closeLabel="Close invoice drawer"
      title="Create Client Invoice"
      subtitle="Generate from a confirmed placement or create a custom fee invoice linked to a client & candidate."
      onClose={onClose}
    >
      <form className="drawer__body" onSubmit={(e) => void onSubmit(e)}>
        {placements.length > 0 && (
          <div className="field">
            <span>Generate From Placement (Optional)</span>
            <SearchableSelect
              ariaLabel="Select placement"
              searchPlaceholder="Search placement, client, or candidate..."
              value={invPlacementId}
              onChange={(val) => {
                setInvPlacementId(val);
                const plc = placements.find((p) => String(p.id) === val);
                if (plc) {
                  setInvClientId(String(plc.client_id));
                  setInvCandidateId(String(plc.candidate_id));
                  setInvAmount(String(plc.calculated_fee));
                }
              }}
              options={[
                { value: "", label: "Manual invoice entry" },
                ...placements.map((p) => ({
                  value: String(p.id),
                  label: `${p.placement_code} · ${resolveClientName(p.client_id)}`,
                  sub: `${resolveCandidateName(p.candidate_id)} · ${formatMoney(p.calculated_fee, p.currency)}`,
                })),
              ]}
            />
          </div>
        )}

        {!invPlacementId && (
          <div className="formgrid">
            <div className="field">
              <span>Client *</span>
              <SearchableSelect
                ariaLabel="Select client"
                searchPlaceholder="Search client..."
                value={invClientId}
                onChange={(val) => {
                  setInvClientId(val);
                  const matchAgr = agreements.find((a) => String(a.client_id) === val);
                  setInvAgreementId(matchAgr ? String(matchAgr.id) : "");
                }}
                options={clients.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  badge: c.code,
                }))}
              />
            </div>
            <div className="field">
              <span>Agreement *</span>
              <SearchableSelect
                searchable={false}
                ariaLabel="Select agreement"
                value={invAgreementId}
                onChange={setInvAgreementId}
                options={(clientAgreements.length ? clientAgreements : agreements).map((a) => ({
                  value: String(a.id),
                  label: a.agreement_code,
                  sub: a.status,
                }))}
              />
            </div>
            <div className="field span2">
              <span>Candidate (Optional)</span>
              <SearchableSelect
                ariaLabel="Select candidate"
                searchPlaceholder="Search candidate..."
                value={invCandidateId}
                onChange={setInvCandidateId}
                options={[
                  { value: "", label: "No specific candidate" },
                  ...candidates.map((c) => ({
                    value: String(c.id),
                    label: c.full_name,
                    sub: c.email,
                  })),
                ]}
              />
            </div>
            <label className="field span2">
              <span>Line Item Description *</span>
              <input
                className="input"
                required
                value={invDesc}
                onChange={(e) => setInvDesc(e.target.value)}
                placeholder="Placement service fee"
              />
            </label>
            <label className="field">
              <span>Subtotal (USD) *</span>
              <input
                className="input"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                placeholder="1500.00"
              />
            </label>
            <label className="field">
              <span>Tax Rate (%)</span>
              <input
                className="input"
                type="number"
                step="0.1"
                min="0"
                value={invTaxRate}
                onChange={(e) => setInvTaxRate(e.target.value)}
              />
            </label>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? "Creating..." : "Create invoice"}
          </button>
        </div>
      </form>
    </FinanceDrawerShell>
  );
}

export interface RecordReceiptDrawerProps {
  open: boolean;
  saving: boolean;
  recInvoiceId: string;
  recAmount: string;
  recMethod: string;
  recDate: string;
  recRef: string;
  receivableInvoices: InvoiceItem[];
  invoiceMap: Map<number, InvoiceItem>;
  paymentMethodOptions: Array<{ value: string; label: string }>;
  resolveClientName: (clientId?: number | null, fallback?: string) => string;
  resolveCandidateName: (candidateId?: number | null, fallback?: string) => string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  setRecInvoiceId: Dispatch<SetStateAction<string>>;
  setRecAmount: Dispatch<SetStateAction<string>>;
  setRecMethod: Dispatch<SetStateAction<string>>;
  setRecDate: Dispatch<SetStateAction<string>>;
  setRecRef: Dispatch<SetStateAction<string>>;
}

export function RecordReceiptDrawer({
  open,
  saving,
  recInvoiceId,
  recAmount,
  recMethod,
  recDate,
  recRef,
  receivableInvoices,
  invoiceMap,
  paymentMethodOptions,
  resolveClientName,
  resolveCandidateName,
  onClose,
  onSubmit,
  setRecInvoiceId,
  setRecAmount,
  setRecMethod,
  setRecDate,
  setRecRef,
}: RecordReceiptDrawerProps) {
  return (
    <FinanceDrawerShell
      open={open}
      label="Record receipt"
      closeLabel="Close receipt drawer"
      title="Record Payment Receipt"
      subtitle="Log full or partial payment and generate an official RCP receipt."
      onClose={onClose}
    >
      <form className="drawer__body" onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <span>Invoice *</span>
          <SearchableSelect
            ariaLabel="Select invoice for payment"
            searchPlaceholder="Search invoice, client, or candidate..."
            value={recInvoiceId}
            onChange={(val) => {
              setRecInvoiceId(val);
              const inv = invoiceMap.get(Number(val));
              if (inv) setRecAmount(String(inv.remaining_balance));
            }}
            options={receivableInvoices.map((inv) => ({
              value: String(inv.id),
              label: `${inv.invoice_number} · ${resolveClientName(inv.client_id, inv.client_name)}`,
              sub: `${resolveCandidateName(inv.candidate_id, inv.candidate_name) || "General"} · Due ${formatMoney(inv.remaining_balance, inv.currency)}`,
            }))}
          />
        </div>
        <label className="field">
          <span>Receipt Amount (USD) *</span>
          <input
            className="input"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={recAmount}
            onChange={(e) => setRecAmount(e.target.value)}
          />
        </label>
        <div className="field">
          <span>Payment Method</span>
          <SearchableSelect
            searchable={false}
            ariaLabel="Select payment method"
            value={recMethod}
            onChange={setRecMethod}
            options={paymentMethodOptions}
          />
        </div>
        <label className="field">
          <span>Payment Date</span>
          <input
            className="input"
            type="date"
            value={recDate}
            onChange={(e) => setRecDate(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Bank / Transaction Reference</span>
          <input
            className="input"
            value={recRef}
            onChange={(e) => setRecRef(e.target.value)}
            placeholder="ABA / Wire transfer ref"
          />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? "Recording..." : "Issue receipt"}
          </button>
        </div>
      </form>
    </FinanceDrawerShell>
  );
}

export interface IssueRefundDrawerProps {
  open: boolean;
  saving: boolean;
  refInvoiceId: string;
  refAmount: string;
  refReason: string;
  refundableInvoices: InvoiceItem[];
  invoiceMap: Map<number, InvoiceItem>;
  resolveClientName: (clientId?: number | null, fallback?: string) => string;
  resolveCandidateName: (candidateId?: number | null, fallback?: string) => string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  setRefInvoiceId: Dispatch<SetStateAction<string>>;
  setRefAmount: Dispatch<SetStateAction<string>>;
  setRefReason: Dispatch<SetStateAction<string>>;
}

export function IssueRefundDrawer({
  open,
  saving,
  refInvoiceId,
  refAmount,
  refReason,
  refundableInvoices,
  invoiceMap,
  resolveClientName,
  resolveCandidateName,
  onClose,
  onSubmit,
  setRefInvoiceId,
  setRefAmount,
  setRefReason,
}: IssueRefundDrawerProps) {
  return (
    <FinanceDrawerShell
      open={open}
      label="Issue refund"
      closeLabel="Close refund drawer"
      title="Issue Refund / Credit Note"
      subtitle="Credit or refund part or all of an issued or paid invoice."
      onClose={onClose}
    >
      <form className="drawer__body" onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <span>Invoice *</span>
          <SearchableSelect
            ariaLabel="Select invoice to refund"
            searchPlaceholder="Search invoice, client, or candidate..."
            value={refInvoiceId}
            onChange={(val) => {
              setRefInvoiceId(val);
              const inv = invoiceMap.get(Number(val));
              if (inv) {
                setRefAmount(
                  String(
                    Math.max(0, Math.round((inv.total_amount - inv.credited_amount) * 100) / 100)
                  )
                );
              }
            }}
            options={refundableInvoices.map((inv) => ({
              value: String(inv.id),
              label: `${inv.invoice_number} · ${resolveClientName(inv.client_id, inv.client_name)}`,
              sub: `${resolveCandidateName(inv.candidate_id, inv.candidate_name) || "General"} · Max ${formatMoney(inv.total_amount - inv.credited_amount, inv.currency)}`,
            }))}
          />
        </div>
        <label className="field">
          <span>Refund / Credit Amount (USD) *</span>
          <input
            className="input"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={refAmount}
            onChange={(e) => setRefAmount(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Reason *</span>
          <textarea
            className="textarea"
            rows={3}
            required
            value={refReason}
            onChange={(e) => setRefReason(e.target.value)}
            placeholder="Fee adjustment, overpayment refund, or cancellation credit..."
          />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? "Issuing..." : "Issue refund"}
          </button>
        </div>
      </form>
    </FinanceDrawerShell>
  );
}

export interface VoidInvoiceDrawerProps {
  target: InvoiceItem | null;
  voidReason: string;
  voiding: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  setVoidReason: Dispatch<SetStateAction<string>>;
}

export function VoidInvoiceDrawer({
  target,
  voidReason,
  voiding,
  onClose,
  onSubmit,
  setVoidReason,
}: VoidInvoiceDrawerProps) {
  return (
    <FinanceDrawerShell
      open={Boolean(target)}
      label="Void invoice"
      closeLabel="Close void drawer"
      title={`Void ${target?.invoice_number || ""}`}
      subtitle="Voiding permanently cancels this unpaid invoice with an audit trail."
      onClose={onClose}
    >
      <form className="drawer__body" onSubmit={(e) => void onSubmit(e)}>
        <label className="field">
          <span>Void Reason *</span>
          <textarea
            className="textarea"
            rows={3}
            required
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder="Why is this invoice being voided?"
          />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--danger" disabled={voiding}>
            {voiding ? "Voiding..." : "Void invoice"}
          </button>
        </div>
      </form>
    </FinanceDrawerShell>
  );
}

export interface RecordExpenseDrawerProps {
  open: boolean;
  saving: boolean;
  expCategory: string;
  expAmount: string;
  expDate: string;
  expClientId: string;
  expCandidateId: string;
  expDesc: string;
  clients: ClientItem[];
  candidates: CandidateItem[];
  expenseCategories: Array<{ value: string; label: string }>;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  setExpCategory: Dispatch<SetStateAction<string>>;
  setExpAmount: Dispatch<SetStateAction<string>>;
  setExpDate: Dispatch<SetStateAction<string>>;
  setExpClientId: Dispatch<SetStateAction<string>>;
  setExpCandidateId: Dispatch<SetStateAction<string>>;
  setExpDesc: Dispatch<SetStateAction<string>>;
}

export function RecordExpenseDrawer({
  open,
  saving,
  expCategory,
  expAmount,
  expDate,
  expClientId,
  expCandidateId,
  expDesc,
  clients,
  candidates,
  expenseCategories,
  onClose,
  onSubmit,
  setExpCategory,
  setExpAmount,
  setExpDate,
  setExpClientId,
  setExpCandidateId,
  setExpDesc,
}: RecordExpenseDrawerProps) {
  return (
    <FinanceDrawerShell
      open={open}
      wide
      label="Record expense"
      closeLabel="Close expense drawer"
      title="Record Expense"
      subtitle="Log an agency expense and optionally link it to a client or candidate."
      onClose={onClose}
    >
      <form className="drawer__body" onSubmit={(e) => void onSubmit(e)}>
        <div className="formgrid">
          <div className="field">
            <span>Category *</span>
            <SearchableSelect
              ariaLabel="Select expense category"
              searchPlaceholder="Search category..."
              value={expCategory}
              onChange={setExpCategory}
              options={expenseCategories}
            />
          </div>
          <label className="field">
            <span>Amount (USD) *</span>
            <input
              className="input"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="150.00"
            />
          </label>
          <div className="field">
            <span>Client (Optional)</span>
            <SearchableSelect
              ariaLabel="Select linked client"
              searchPlaceholder="Search client..."
              value={expClientId}
              onChange={setExpClientId}
              options={[
                { value: "", label: "General agency expense" },
                ...clients.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  badge: c.code,
                })),
              ]}
            />
          </div>
          <div className="field">
            <span>Candidate (Optional)</span>
            <SearchableSelect
              ariaLabel="Select linked candidate"
              searchPlaceholder="Search candidate..."
              value={expCandidateId}
              onChange={setExpCandidateId}
              options={[
                { value: "", label: "No specific candidate" },
                ...candidates.map((c) => ({
                  value: String(c.id),
                  label: c.full_name,
                  sub: c.email,
                })),
              ]}
            />
          </div>
          <label className="field span2">
            <span>Incurred date</span>
            <input
              className="input"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
            />
          </label>
          <label className="field span2">
            <span>Description</span>
            <textarea
              className="textarea"
              rows={3}
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Background check, sourcing ad, candidate travel, or client meeting..."
            />
          </label>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? "Saving..." : "Save expense"}
          </button>
        </div>
      </form>
    </FinanceDrawerShell>
  );
}
