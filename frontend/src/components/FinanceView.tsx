"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  CreditCard,
  FilePlus2,
  Plus,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  AgreementItem,
  CandidateItem,
  ClientItem,
  CommissionItem,
  CreditNoteItem,
  ExpenseItem,
  GuaranteeItem,
  InvoiceItem,
  PaymentReceiptItem,
  PlacementItem,
  approveCommission,
  approveInvoice,
  completeGuarantee,
  createCreditNote,
  createExpense,
  createInvoice,
  createInvoiceFromPlacement,
  fetchAgreements,
  fetchCandidates,
  fetchClients,
  fetchCommissions,
  fetchCreditNotes,
  fetchExpenses,
  fetchGuarantees,
  fetchInvoices,
  fetchPayments,
  fetchPlacements,
  markCommissionPayable,
  payCommission,
  recordInvoicePayment,
  voidInvoice,
} from "@/lib/api";
import { DatePeriod, matchesAnyDatePeriod } from "@/lib/dateFilter";
import { formatLabel, formatMoney } from "@/lib/formatters";
import { EmptyState, FilterTabs, FilterToolbar, PageHeader } from "./AdminListControls";
import { AdminPagination, usePagination } from "./AdminPagination";
import { DataTable, DataTableColumn } from "./DataTable";
import {
  CreateInvoiceDrawer,
  IssueRefundDrawer,
  RecordExpenseDrawer,
  RecordReceiptDrawer,
  VoidInvoiceDrawer,
} from "./finance/FinanceDrawers";
import { SearchableSelect } from "./SearchableSelect";

type FinanceTab = "invoices" | "receipts" | "refunds" | "expenses" | "guarantees" | "commissions";

const FINANCE_STATUS_PILLS: Record<string, string> = {
  paid: "pill--good",
  applied: "pill--good",
  completed: "pill--good",
  approved: "pill--info",
  issued: "pill--info",
  active: "pill--good",
  partially_paid: "pill--warn",
  payable: "pill--warn",
  pending: "pill--warn",
  draft: "pill--plain",
  void: "pill--bad",
  cancelled: "pill--bad",
  claimed: "pill--bad",
};

const EXPENSE_CATEGORIES = [
  { value: "job_advertising", label: "Job Advertising" },
  { value: "background_check", label: "Background Check" },
  { value: "candidate_travel", label: "Candidate Travel" },
  { value: "medical_screening", label: "Medical & Screening" },
  { value: "client_hospitality", label: "Client Hospitality" },
  { value: "software_tools", label: "Software & Tools" },
  { value: "office_operations", label: "Office Operations" },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cash", label: "Cash" },
  { value: "check", label: "Check" },
  { value: "card", label: "Card" },
];

export function FinanceView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<FinanceTab>("invoices");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [candidateFilter, setCandidateFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<DatePeriod>("all");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [receipts, setReceipts] = useState<PaymentReceiptItem[]>([]);
  const [refunds, setRefunds] = useState<CreditNoteItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [guarantees, setGuarantees] = useState<GuaranteeItem[]>([]);
  const [commissions, setCommissions] = useState<CommissionItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [agreements, setAgreements] = useState<AgreementItem[]>([]);
  const [placements, setPlacements] = useState<PlacementItem[]>([]);

  // Create Invoice Drawer
  const [invoiceDrawerOpen, setInvoiceDrawerOpen] = useState(false);
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [invPlacementId, setInvPlacementId] = useState("");
  const [invClientId, setInvClientId] = useState("");
  const [invAgreementId, setInvAgreementId] = useState("");
  const [invCandidateId, setInvCandidateId] = useState("");
  const [invDesc, setInvDesc] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invTaxRate, setInvTaxRate] = useState("10");

  // Record Receipt (Payment) Drawer
  const [receiptDrawerOpen, setReceiptDrawerOpen] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [recInvoiceId, setRecInvoiceId] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recMethod, setRecMethod] = useState("bank_transfer");
  const [recDate, setRecDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [recRef, setRecRef] = useState("");

  // Issue Refund (Credit Note) Drawer
  const [refundDrawerOpen, setRefundDrawerOpen] = useState(false);
  const [savingRefund, setSavingRefund] = useState(false);
  const [refInvoiceId, setRefInvoiceId] = useState("");
  const [refAmount, setRefAmount] = useState("");
  const [refReason, setRefReason] = useState("");

  // Void Invoice Drawer
  const [voidTarget, setVoidTarget] = useState<InvoiceItem | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  // Record Expense Drawer
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expCategory, setExpCategory] = useState("job_advertising");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expClientId, setExpClientId] = useState("");
  const [expCandidateId, setExpCandidateId] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [savingExpense, setSavingExpense] = useState(false);

  const loadFinance = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [
        invRes,
        payRes,
        cnRes,
        expRes,
        guarRes,
        commRes,
        cliRes,
        candRes,
        agrRes,
        plcRes,
      ] = await Promise.all([
        fetchInvoices().catch(() => ({ items: [] })),
        fetchPayments().catch(() => ({ items: [] })),
        fetchCreditNotes().catch(() => ({ items: [] })),
        fetchExpenses().catch(() => ({ items: [] })),
        fetchGuarantees().catch(() => ({ items: [] })),
        fetchCommissions().catch(() => ({ items: [] })),
        fetchClients().catch(() => ({ items: [] })),
        fetchCandidates().catch(() => ({ items: [] })),
        fetchAgreements().catch(() => ({ items: [] })),
        fetchPlacements().catch(() => ({ items: [] })),
      ]);
      setInvoices(invRes.items || []);
      setReceipts(payRes.items || []);
      setRefunds(cnRes.items || []);
      setExpenses(expRes.items || []);
      setGuarantees(guarRes.items || []);
      setCommissions(commRes.items || []);
      setClients(cliRes.items || []);
      setCandidates(candRes.items || []);
      setAgreements(agrRes.items || []);
      setPlacements(plcRes.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load finance records");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    void Promise.resolve().then(loadFinance);
  }, [loadFinance]);

  const clientNameMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name])),
    [clients]
  );
  const candidateNameMap = useMemo(
    () => new Map(candidates.map((c) => [c.id, c.full_name])),
    [candidates]
  );
  const placementMap = useMemo(
    () => new Map(placements.map((p) => [p.id, p])),
    [placements]
  );
  const invoiceMap = useMemo(
    () => new Map(invoices.map((i) => [i.id, i])),
    [invoices]
  );

  const resolveClientName = useCallback(
    (clientId?: number | null, fallbackName?: string) =>
      fallbackName || (clientId ? clientNameMap.get(clientId) || `Client #${clientId}` : ""),
    [clientNameMap]
  );

  const resolveCandidateName = useCallback(
    (candidateId?: number | null, fallbackName?: string) =>
      fallbackName ||
      (candidateId ? candidateNameMap.get(candidateId) || `Candidate #${candidateId}` : ""),
    [candidateNameMap]
  );

  const q = search.trim().toLowerCase();

  const matchesParties = useCallback(
    (clientId?: number | null, candidateId?: number | null) => {
      if (clientFilter !== "all" && String(clientId ?? "") !== clientFilter) return false;
      if (candidateFilter !== "all" && String(candidateId ?? "") !== candidateFilter) return false;
      return true;
    },
    [candidateFilter, clientFilter]
  );

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((inv) => {
        if (statusFilter !== "all" && inv.status !== statusFilter) return false;
        if (!matchesParties(inv.client_id, inv.candidate_id)) return false;
        if (!matchesAnyDatePeriod([inv.issue_date, inv.created_at], periodFilter)) return false;
        if (!q) return true;
        const cname = resolveClientName(inv.client_id, inv.client_name).toLowerCase();
        const candName = resolveCandidateName(inv.candidate_id, inv.candidate_name).toLowerCase();
        return (
          inv.invoice_number.toLowerCase().includes(q) ||
          cname.includes(q) ||
          candName.includes(q) ||
          inv.status.toLowerCase().includes(q)
        );
      }),
    [invoices, matchesParties, periodFilter, q, resolveCandidateName, resolveClientName, statusFilter]
  );

  const filteredReceipts = useMemo(
    () =>
      receipts.filter((r) => {
        const inv = invoiceMap.get(r.invoice_id);
        const cid = r.client_id ?? inv?.client_id;
        const candId = r.candidate_id ?? inv?.candidate_id;
        if (statusFilter !== "all" && r.method !== statusFilter) return false;
        if (!matchesParties(cid, candId)) return false;
        if (!matchesAnyDatePeriod([r.payment_date, r.created_at], periodFilter)) return false;
        if (!q) return true;
        const invNum = (r.invoice_number || inv?.invoice_number || "").toLowerCase();
        const cname = resolveClientName(cid, r.client_name).toLowerCase();
        const candName = resolveCandidateName(candId, r.candidate_name).toLowerCase();
        return (
          r.receipt_number.toLowerCase().includes(q) ||
          invNum.includes(q) ||
          cname.includes(q) ||
          candName.includes(q) ||
          r.method.toLowerCase().includes(q) ||
          r.reference.toLowerCase().includes(q)
        );
      }),
    [
      invoiceMap,
      matchesParties,
      periodFilter,
      q,
      receipts,
      resolveCandidateName,
      resolveClientName,
      statusFilter,
    ]
  );

  const filteredRefunds = useMemo(
    () =>
      refunds.filter((cn) => {
        const inv = invoiceMap.get(cn.invoice_id);
        const cid = cn.client_id ?? inv?.client_id;
        const candId = cn.candidate_id ?? inv?.candidate_id;
        if (statusFilter !== "all" && cn.status !== statusFilter) return false;
        if (!matchesParties(cid, candId)) return false;
        if (!matchesAnyDatePeriod([cn.created_at], periodFilter)) return false;
        if (!q) return true;
        const invNum = (cn.invoice_number || inv?.invoice_number || "").toLowerCase();
        const cname = resolveClientName(cid, cn.client_name).toLowerCase();
        const candName = resolveCandidateName(candId, cn.candidate_name).toLowerCase();
        return (
          cn.credit_note_number.toLowerCase().includes(q) ||
          invNum.includes(q) ||
          cname.includes(q) ||
          candName.includes(q) ||
          cn.reason.toLowerCase().includes(q)
        );
      }),
    [
      invoiceMap,
      matchesParties,
      periodFilter,
      q,
      refunds,
      resolveCandidateName,
      resolveClientName,
      statusFilter,
    ]
  );

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        if (statusFilter !== "all" && e.category !== statusFilter) return false;
        if (!matchesParties(e.client_id, e.candidate_id)) return false;
        if (!matchesAnyDatePeriod([e.incurred_on, e.created_at], periodFilter)) return false;
        if (!q) return true;
        const cname = resolveClientName(e.client_id, e.client_name).toLowerCase();
        const candName = resolveCandidateName(e.candidate_id, e.candidate_name).toLowerCase();
        return (
          e.category.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          cname.includes(q) ||
          candName.includes(q)
        );
      }),
    [expenses, matchesParties, periodFilter, q, resolveCandidateName, resolveClientName, statusFilter]
  );

  const filteredGuarantees = useMemo(
    () =>
      guarantees.filter((g) => {
        const plc = placementMap.get(g.placement_id);
        if (statusFilter !== "all" && g.status !== statusFilter) return false;
        if (!matchesParties(plc?.client_id, plc?.candidate_id)) return false;
        if (!matchesAnyDatePeriod([g.start_date, g.created_at], periodFilter)) return false;
        if (!q) return true;
        const cname = resolveClientName(plc?.client_id).toLowerCase();
        const candName = resolveCandidateName(plc?.candidate_id).toLowerCase();
        return (
          String(g.placement_id).includes(q) ||
          (plc?.placement_code || "").toLowerCase().includes(q) ||
          cname.includes(q) ||
          candName.includes(q) ||
          g.status.toLowerCase().includes(q)
        );
      }),
    [guarantees, matchesParties, periodFilter, placementMap, q, resolveCandidateName, resolveClientName, statusFilter]
  );

  const filteredCommissions = useMemo(
    () =>
      commissions.filter((c) => {
        const plc = placementMap.get(c.placement_id);
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        if (!matchesParties(plc?.client_id, plc?.candidate_id)) return false;
        if (!matchesAnyDatePeriod([c.paid_at, c.approved_at, c.created_at], periodFilter)) return false;
        if (!q) return true;
        const cname = resolveClientName(plc?.client_id).toLowerCase();
        const candName = resolveCandidateName(plc?.candidate_id).toLowerCase();
        return (
          String(c.placement_id).includes(q) ||
          (plc?.placement_code || "").toLowerCase().includes(q) ||
          cname.includes(q) ||
          candName.includes(q) ||
          String(c.user_id).includes(q) ||
          c.status.toLowerCase().includes(q)
        );
      }),
    [commissions, matchesParties, periodFilter, placementMap, q, resolveCandidateName, resolveClientName, statusFilter]
  );

  const statusOptions = useMemo(() => {
    const values = new Set<string>();
    if (tab === "invoices") invoices.forEach((i) => values.add(i.status));
    else if (tab === "receipts") receipts.forEach((r) => values.add(r.method));
    else if (tab === "refunds") refunds.forEach((r) => values.add(r.status));
    else if (tab === "expenses") expenses.forEach((e) => values.add(e.category));
    else if (tab === "guarantees") guarantees.forEach((g) => values.add(g.status));
    else commissions.forEach((c) => values.add(c.status));
    return [
      {
        value: "all",
        label:
          tab === "expenses"
            ? "All categories"
            : tab === "receipts"
              ? "All methods"
              : "All statuses",
      },
      ...Array.from(values)
        .sort()
        .map((val) => ({
          value: val,
          label: formatLabel(val),
        })),
    ];
  }, [commissions, expenses, guarantees, invoices, receipts, refunds, tab]);

  const resetKey = `${tab}|${search}|${statusFilter}|${clientFilter}|${candidateFilter}|${periodFilter}`;
  const invoicePagination = usePagination(filteredInvoices, { resetKey });
  const receiptPagination = usePagination(filteredReceipts, { resetKey });
  const refundPagination = usePagination(filteredRefunds, { resetKey });
  const expensePagination = usePagination(filteredExpenses, { resetKey });
  const guaranteePagination = usePagination(filteredGuarantees, { resetKey });
  const commissionPagination = usePagination(filteredCommissions, { resetKey });

  const activePagination =
    tab === "invoices"
      ? invoicePagination
      : tab === "receipts"
        ? receiptPagination
        : tab === "refunds"
          ? refundPagination
          : tab === "expenses"
            ? expensePagination
            : tab === "guarantees"
              ? guaranteePagination
              : commissionPagination;

  const summary = useMemo(() => {
    const billed = filteredInvoices.reduce(
      (acc, inv) => acc + (inv.status !== "void" ? inv.total_amount : 0),
      0
    );
    const collected = filteredReceipts.reduce((acc, r) => acc + r.amount, 0);
    const refunded = filteredRefunds.reduce((acc, r) => acc + r.amount, 0);
    const expenseTotal = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
    return { billed, collected, refunded, expenseTotal };
  }, [filteredExpenses, filteredInvoices, filteredReceipts, filteredRefunds]);

  const receivableInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          (inv.status === "issued" || inv.status === "partially_paid") &&
          inv.remaining_balance > 0
      ),
    [invoices]
  );

  const refundableInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          (inv.status === "issued" || inv.status === "partially_paid" || inv.status === "paid") &&
          inv.total_amount - inv.credited_amount > 0
      ),
    [invoices]
  );

  const runAction = async (key: string, fn: () => Promise<void>, successMessage: string) => {
    setBusyId(key);
    setError(null);
    try {
      await fn();
      onShowToast(successMessage);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const openCreateInvoiceDrawer = () => {
    const firstClient = clients[0]?.id;
    const firstAgr =
      agreements.find((a) => a.client_id === firstClient && a.status === "active") ??
      agreements.find((a) => a.status === "active") ??
      agreements[0];
    setInvPlacementId("");
    setInvClientId(firstAgr ? String(firstAgr.client_id) : firstClient ? String(firstClient) : "");
    setInvAgreementId(firstAgr ? String(firstAgr.id) : "");
    setInvCandidateId("");
    setInvDesc("Recruitment placement service fee");
    setInvAmount("");
    setInvTaxRate("10");
    setError(null);
    setInvoiceDrawerOpen(true);
  };

  const openReceiptDrawerForInvoice = (invoice?: InvoiceItem) => {
    const target = invoice ?? receivableInvoices[0];
    setRecInvoiceId(target ? String(target.id) : "");
    setRecAmount(target ? String(target.remaining_balance) : "");
    setRecMethod("bank_transfer");
    setRecDate(new Date().toISOString().slice(0, 10));
    setRecRef("");
    setError(null);
    setReceiptDrawerOpen(true);
  };

  const openRefundDrawerForInvoice = (invoice?: InvoiceItem) => {
    const target = invoice ?? refundableInvoices[0];
    const maxCredit = target ? Math.max(0, Math.round((target.total_amount - target.credited_amount) * 100) / 100) : 0;
    setRefInvoiceId(target ? String(target.id) : "");
    setRefAmount(maxCredit > 0 ? String(maxCredit) : "");
    setRefReason("");
    setError(null);
    setRefundDrawerOpen(true);
  };

  const handleCreateInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingInvoice(true);
    setError(null);
    try {
      if (invPlacementId) {
        const created = await createInvoiceFromPlacement(Number(invPlacementId));
        onShowToast(`Created invoice ${created.invoice_number} from placement`);
      } else {
        const clientId = Number(invClientId);
        const agreementId = Number(invAgreementId);
        const amt = Number(invAmount);
        if (!clientId || !agreementId) {
          setError("Select a Client and active Agreement.");
          setSavingInvoice(false);
          return;
        }
        if (!Number.isFinite(amt) || amt <= 0) {
          setError("Enter a valid positive invoice amount.");
          setSavingInvoice(false);
          return;
        }
        const created = await createInvoice({
          client_id: clientId,
          agreement_id: agreementId,
          candidate_id: invCandidateId ? Number(invCandidateId) : null,
          tax_rate: Number(invTaxRate) || 0,
          items: [
            {
              description: invDesc.trim() || "Recruitment service fee",
              amount: amt,
            },
          ],
        });
        onShowToast(`Created draft invoice ${created.invoice_number}`);
      }
      setInvoiceDrawerOpen(false);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create invoice");
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleRecordReceipt = async (event: React.FormEvent) => {
    event.preventDefault();
    const invoiceId = Number(recInvoiceId);
    const amount = Number(recAmount);
    if (!invoiceId || !Number.isFinite(amount) || amount <= 0) {
      setError("Select an invoice and enter a positive payment amount.");
      return;
    }
    setSavingReceipt(true);
    setError(null);
    try {
      const res = await recordInvoicePayment(invoiceId, {
        amount,
        method: recMethod,
        payment_date: recDate || undefined,
        reference: recRef.trim(),
      });
      setReceiptDrawerOpen(false);
      onShowToast(`Issued receipt ${res.payment.receipt_number}`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record receipt");
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleIssueRefund = async (event: React.FormEvent) => {
    event.preventDefault();
    const invoiceId = Number(refInvoiceId);
    const amount = Number(refAmount);
    if (!invoiceId || !Number.isFinite(amount) || amount <= 0 || !refReason.trim()) {
      setError("Select an invoice, enter a positive refund amount, and provide a reason.");
      return;
    }
    setSavingRefund(true);
    setError(null);
    try {
      const res = await createCreditNote({
        invoice_id: invoiceId,
        amount,
        reason: refReason.trim(),
      });
      setRefundDrawerOpen(false);
      onShowToast(`Issued refund / credit note ${res.credit_note.credit_note_number}`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue refund");
    } finally {
      setSavingRefund(false);
    }
  };

  const handleVoidInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!voidTarget || !voidReason.trim()) return;
    setVoiding(true);
    setError(null);
    try {
      await voidInvoice(voidTarget.id, voidReason.trim());
      onShowToast(`Voided invoice ${voidTarget.invoice_number}`);
      setVoidTarget(null);
      setVoidReason("");
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not void invoice");
    } finally {
      setVoiding(false);
    }
  };

  const handleCreateExpense = async (event: React.FormEvent) => {
    event.preventDefault();
    const numeric = Number(expAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("Enter a valid positive expense amount.");
      return;
    }
    setSavingExpense(true);
    setError(null);
    try {
      await createExpense({
        category: expCategory,
        amount: numeric,
        incurred_on: expDate || undefined,
        client_id: expClientId ? Number(expClientId) : null,
        candidate_id: expCandidateId ? Number(expCandidateId) : null,
        description: expDesc.trim(),
      });
      setExpenseOpen(false);
      setExpAmount("");
      setExpClientId("");
      setExpCandidateId("");
      setExpDesc("");
      onShowToast("Expense recorded");
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record expense");
    } finally {
      setSavingExpense(false);
    }
  };

  const renderClientCandidate = (
    clientId?: number | null,
    candidateId?: number | null,
    clientFallback?: string,
    candidateFallback?: string
  ) => {
    const clientLabel = resolveClientName(clientId, clientFallback);
    const candidateLabel = resolveCandidateName(candidateId, candidateFallback);
    return (
      <div className="cell__text" style={{ gap: 2 }}>
        <b>{clientLabel || "Agency / General"}</b>
        {candidateLabel ? (
          <small>Candidate: {candidateLabel}</small>
        ) : (
          <small className="muted">No linked candidate</small>
        )}
      </div>
    );
  };

  const invoiceColumns: DataTableColumn<InvoiceItem>[] = [
    {
      key: "number",
      header: "Invoice",
      className: "td-main",
      render: (inv) => (
        <div className="cell__text" style={{ gap: 3 }}>
          <b>{inv.invoice_number}</b>
          <small>
            {inv.issue_date ? `Issued ${inv.issue_date}` : "Draft"}
            {inv.due_date ? ` · Due ${inv.due_date}` : ""}
          </small>
        </div>
      ),
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (inv) =>
        renderClientCandidate(inv.client_id, inv.candidate_id, inv.client_name, inv.candidate_name),
    },
    {
      key: "amounts",
      header: "Billed / Paid / Refund",
      render: (inv) => (
        <div className="cell__text" style={{ gap: 2 }}>
          <b>{formatMoney(inv.total_amount, inv.currency)}</b>
          <small>
            Paid {formatMoney(inv.paid_amount, inv.currency)}
            {inv.credited_amount > 0
              ? ` · Refund ${formatMoney(inv.credited_amount, inv.currency)}`
              : ""}
            {` · Bal ${formatMoney(inv.remaining_balance, inv.currency)}`}
          </small>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (inv) => (
        <span
          className={`pill ${inv.is_overdue ? "pill--bad" : FINANCE_STATUS_PILLS[inv.status] || "pill--plain"}`}
        >
          {inv.is_overdue ? "Overdue" : formatLabel(inv.status)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (inv) => {
        const canReceive =
          (inv.status === "issued" || inv.status === "partially_paid") && inv.remaining_balance > 0;
        const canRefund =
          (inv.status === "issued" || inv.status === "partially_paid" || inv.status === "paid") &&
          inv.total_amount - inv.credited_amount > 0;
        const canVoid = (inv.status === "draft" || inv.status === "issued") && inv.paid_amount === 0;
        return (
          <div className="row-actions">
            {inv.status === "draft" && (
              <button
                type="button"
                className="row-act-primary row-act-primary--submit"
                disabled={busyId === `inv-${inv.id}`}
                onClick={() =>
                  void runAction(
                    `inv-${inv.id}`,
                    async () => {
                      await approveInvoice(inv.id);
                    },
                    `Issued ${inv.invoice_number}`
                  )
                }
              >
                <Check size={13} /> Issue
              </button>
            )}
            {canReceive && (
              <button
                type="button"
                className="row-act-primary row-act-primary--approve"
                onClick={() => openReceiptDrawerForInvoice(inv)}
              >
                <CreditCard size={13} /> Receipt
              </button>
            )}
            {(canRefund || canVoid) && (
              <div className="row-actions__dock" role="group" aria-label={`Actions for ${inv.invoice_number}`}>
                {canRefund && (
                  <button
                    type="button"
                    className="row-act-btn row-act-btn--warn"
                    title="Issue refund / credit note"
                    aria-label={`Refund ${inv.invoice_number}`}
                    onClick={() => openRefundDrawerForInvoice(inv)}
                  >
                    <RotateCcw size={14} strokeWidth={1.85} />
                  </button>
                )}
                {canVoid && (
                  <button
                    type="button"
                    className="row-act-btn row-act-btn--danger"
                    title="Void invoice"
                    aria-label={`Void ${inv.invoice_number}`}
                    onClick={() => {
                      setVoidTarget(inv);
                      setVoidReason("");
                    }}
                  >
                    <Ban size={14} strokeWidth={1.85} />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      },
    },
  ];

  const receiptColumns: DataTableColumn<PaymentReceiptItem>[] = [
    {
      key: "receipt",
      header: "Receipt",
      className: "td-main",
      render: (r) => {
        const inv = invoiceMap.get(r.invoice_id);
        return (
          <div className="cell__text" style={{ gap: 2 }}>
            <b>{r.receipt_number}</b>
            <small>{r.invoice_number || inv?.invoice_number || `Invoice #${r.invoice_id}`}</small>
          </div>
        );
      },
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (r) => {
        const inv = invoiceMap.get(r.invoice_id);
        return renderClientCandidate(
          r.client_id ?? inv?.client_id,
          r.candidate_id ?? inv?.candidate_id,
          r.client_name,
          r.candidate_name
        );
      },
    },
    {
      key: "method",
      header: "Method / Ref",
      render: (r) => (
        <div className="cell__text" style={{ gap: 2 }}>
          <span className="tag">{formatLabel(r.method)}</span>
          <small>{r.reference || r.payment_date}</small>
        </div>
      ),
    },
    {
      key: "date",
      header: "Payment Date",
      render: (r) => r.payment_date,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => (
        <b style={{ color: "var(--good)" }}>
          {formatMoney(r.amount, r.currency || invoiceMap.get(r.invoice_id)?.currency || "USD")}
        </b>
      ),
    },
  ];

  const refundColumns: DataTableColumn<CreditNoteItem>[] = [
    {
      key: "credit_note",
      header: "Refund / Credit Note",
      className: "td-main",
      render: (cn) => {
        const inv = invoiceMap.get(cn.invoice_id);
        return (
          <div className="cell__text" style={{ gap: 2 }}>
            <b>{cn.credit_note_number}</b>
            <small>
              {cn.invoice_number || inv?.invoice_number || `Invoice #${cn.invoice_id}`} · {cn.reason}
            </small>
          </div>
        );
      },
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (cn) => {
        const inv = invoiceMap.get(cn.invoice_id);
        return renderClientCandidate(
          cn.client_id ?? inv?.client_id,
          cn.candidate_id ?? inv?.candidate_id,
          cn.client_name,
          cn.candidate_name
        );
      },
    },
    {
      key: "date",
      header: "Issued On",
      render: (cn) => cn.created_at.slice(0, 10),
    },
    {
      key: "status",
      header: "Status",
      render: (cn) => (
        <span className={`pill ${FINANCE_STATUS_PILLS[cn.status] || "pill--info"}`}>
          {formatLabel(cn.status)}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Refund Amount",
      align: "right",
      render: (cn) => (
        <b style={{ color: "var(--warn)" }}>
          {formatMoney(cn.amount, cn.currency || invoiceMap.get(cn.invoice_id)?.currency || "USD")}
        </b>
      ),
    },
  ];

  const expenseColumns: DataTableColumn<ExpenseItem>[] = [
    {
      key: "category",
      header: "Expense",
      className: "td-main",
      render: (e) => (
        <div className="cell__text" style={{ gap: 2 }}>
          <b>{formatLabel(e.category)}</b>
          {e.description ? <small>{e.description}</small> : <small className="muted">No note</small>}
        </div>
      ),
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (e) =>
        renderClientCandidate(e.client_id, e.candidate_id, e.client_name, e.candidate_name),
    },
    {
      key: "incurred_on",
      header: "Date",
      render: (e) => e.incurred_on,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (e) => <b>{formatMoney(e.amount, e.currency)}</b>,
    },
  ];

  const guaranteeColumns: DataTableColumn<GuaranteeItem>[] = [
    {
      key: "id",
      header: "Guarantee",
      className: "td-main",
      render: (g) => {
        const plc = placementMap.get(g.placement_id);
        return (
          <div className="cell__text" style={{ gap: 2 }}>
            <b>Guarantee #{g.id}</b>
            <small>{plc?.placement_code || `Placement #${g.placement_id}`}</small>
          </div>
        );
      },
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (g) => {
        const plc = placementMap.get(g.placement_id);
        return renderClientCandidate(plc?.client_id, plc?.candidate_id);
      },
    },
    {
      key: "window",
      header: "Warranty Window",
      render: (g) => `${g.start_date} → ${g.end_date}`,
    },
    {
      key: "status",
      header: "Status",
      render: (g) => (
        <span className={`pill ${FINANCE_STATUS_PILLS[g.status] || "pill--plain"}`}>
          {formatLabel(g.status)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (g) =>
        g.status === "active" ? (
          <div className="row-actions">
            <button
              type="button"
              className="row-act-primary row-act-primary--approve"
              disabled={busyId === `guar-${g.id}`}
              onClick={() =>
                void runAction(
                  `guar-${g.id}`,
                  async () => {
                    await completeGuarantee(g.id);
                  },
                  "Guarantee completed"
                )
              }
            >
              <Check size={13} /> Complete
            </button>
          </div>
        ) : null,
    },
  ];

  const commissionColumns: DataTableColumn<CommissionItem>[] = [
    {
      key: "id",
      header: "Commission",
      className: "td-main",
      render: (c) => {
        const plc = placementMap.get(c.placement_id);
        return (
          <div className="cell__text" style={{ gap: 2 }}>
            <b>{plc?.placement_code || `Placement #${c.placement_id}`}</b>
            <small>
              User #{c.user_id} · {c.rate_pct}% rate
            </small>
          </div>
        );
      },
    },
    {
      key: "parties",
      header: "Client & Candidate",
      render: (c) => {
        const plc = placementMap.get(c.placement_id);
        return renderClientCandidate(plc?.client_id, plc?.candidate_id);
      },
    },
    {
      key: "amount",
      header: "Payout",
      render: (c) => (
        <div className="cell__text" style={{ gap: 2 }}>
          <b>{formatMoney(c.amount)}</b>
          <small>Base {formatMoney(c.base_amount)}</small>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (c) => (
        <span className={`pill ${FINANCE_STATUS_PILLS[c.status] || "pill--plain"}`}>
          {formatLabel(c.status)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (c) => (
        <div className="row-actions">
          {c.status === "pending" && (
            <button
              type="button"
              className="row-act-primary row-act-primary--submit"
              disabled={busyId === `comm-${c.id}`}
              onClick={() =>
                void runAction(
                  `comm-${c.id}`,
                  async () => {
                    await approveCommission(c.id);
                  },
                  "Commission approved"
                )
              }
            >
              Approve
            </button>
          )}
          {c.status === "approved" && (
            <button
              type="button"
              className="row-act-primary"
              disabled={busyId === `comm-${c.id}`}
              onClick={() =>
                void runAction(
                  `comm-${c.id}`,
                  async () => {
                    await markCommissionPayable(c.id);
                  },
                  "Marked payable"
                )
              }
            >
              Mark payable
            </button>
          )}
          {c.status === "payable" && (
            <button
              type="button"
              className="row-act-primary row-act-primary--approve"
              disabled={busyId === `comm-${c.id}`}
              onClick={() =>
                void runAction(
                  `comm-${c.id}`,
                  async () => {
                    await payCommission(c.id);
                  },
                  "Commission paid"
                )
              }
            >
              Pay
            </button>
          )}
        </div>
      ),
    },
  ];

  const primaryAction = !isLiveConnected ? (
    <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
      Connect API
    </button>
  ) : tab === "invoices" ? (
    <button type="button" className="btn btn--primary" onClick={openCreateInvoiceDrawer}>
      <FilePlus2 size={15} /> New invoice
    </button>
  ) : tab === "receipts" ? (
    <button
      type="button"
      className="btn btn--primary"
      disabled={receivableInvoices.length === 0}
      onClick={() => openReceiptDrawerForInvoice()}
    >
      <CreditCard size={15} /> Record receipt
    </button>
  ) : tab === "refunds" ? (
    <button
      type="button"
      className="btn btn--primary"
      disabled={refundableInvoices.length === 0}
      onClick={() => openRefundDrawerForInvoice()}
    >
      <RotateCcw size={15} /> Issue refund
    </button>
  ) : (
    <button type="button" className="btn btn--primary" onClick={() => setExpenseOpen(true)}>
      <Plus size={15} /> Record expense
    </button>
  );

  const clientAgreements = useMemo(
    () => agreements.filter((a) => String(a.client_id) === invClientId),
    [agreements, invClientId]
  );

  return (
    <div className="admin-list-page">
      <PageHeader
        title="Finance, Billing & Expenses"
        subtitle="Manage client invoices, payment receipts, credit refunds, and operational expenses linked to clients & candidates."
        meta={[
          `${formatMoney(summary.billed)} billed`,
          `${formatMoney(summary.collected)} receipts`,
          `${formatMoney(summary.refunded)} refunds`,
          `${formatMoney(summary.expenseTotal)} expenses`,
        ]}
        onRefresh={isLiveConnected ? () => void loadFinance() : undefined}
        refreshing={loading}
        refreshDisabled={loading}
        refreshLabel="Reload finance records"
        actions={primaryAction}
      />

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <Wallet size={24} />
          <b>Connect to manage finance records</b>
          <span className="muted">
            Sign in to manage invoices, receipts, refunds, expenses, guarantees, and commissions.
          </span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
            Sign in
          </button>
        </section>
      ) : (
        <>
          <FilterTabs
            tone="dark"
            ariaLabel="Finance section tabs"
            value={tab}
            onChange={(nextTab) => {
              setTab(nextTab as FinanceTab);
              setStatusFilter("all");
            }}
            tabs={[
              { value: "invoices", label: "Invoices", count: filteredInvoices.length },
              { value: "receipts", label: "Receipts", count: filteredReceipts.length },
              { value: "refunds", label: "Refunds", count: filteredRefunds.length },
              { value: "expenses", label: "Expenses", count: filteredExpenses.length },
              { value: "guarantees", label: "Guarantees", count: filteredGuarantees.length },
              { value: "commissions", label: "Commissions", count: filteredCommissions.length },
            ]}
          />

          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={`Search ${tab}, client, or candidate...`}
            filters={
              <>
                <SearchableSelect
                  autoWidth
                  pill
                  searchable={false}
                  ariaLabel={`Filter ${tab} by status`}
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={statusOptions}
                />
                {clients.length > 0 && (
                  <SearchableSelect
                    autoWidth
                    pill
                    ariaLabel="Filter by client"
                    searchPlaceholder="Search client..."
                    value={clientFilter}
                    onChange={setClientFilter}
                    options={[
                      { value: "all", label: "All clients" },
                      ...clients.map((c) => ({
                        value: String(c.id),
                        label: c.name,
                        badge: c.code,
                      })),
                    ]}
                  />
                )}
                {candidates.length > 0 && (
                  <SearchableSelect
                    autoWidth
                    pill
                    ariaLabel="Filter by candidate"
                    searchPlaceholder="Search candidate..."
                    value={candidateFilter}
                    onChange={setCandidateFilter}
                    options={[
                      { value: "all", label: "All candidates" },
                      ...candidates.map((c) => ({
                        value: String(c.id),
                        label: c.full_name,
                        sub: c.email,
                      })),
                    ]}
                  />
                )}
              </>
            }
            periodFilter={periodFilter}
            onPeriodFilterChange={setPeriodFilter}
            pagination={activePagination}
          />

          {error && (
            <div
              role="alert"
              style={{
                color: "var(--bad)",
                background: "var(--bad-soft)",
                borderRadius: 12,
                padding: "10px 14px",
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          <div className="table-wrap">
            {tab === "invoices" ? (
              <DataTable
                columns={invoiceColumns}
                rows={invoicePagination.pagedItems}
                rowKey={(inv) => inv.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Receipt size={20} strokeWidth={1.8} />}
                    title="No invoices match these filters"
                    description="Create a new invoice or adjust your client, candidate, or date filters."
                    actions={
                      <button type="button" className="btn btn--primary" onClick={openCreateInvoiceDrawer}>
                        <FilePlus2 size={14} /> New invoice
                      </button>
                    }
                  />
                }
              />
            ) : tab === "receipts" ? (
              <DataTable
                columns={receiptColumns}
                rows={receiptPagination.pagedItems}
                rowKey={(r) => r.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<CreditCard size={20} strokeWidth={1.8} />}
                    title="No receipts match these filters"
                    description="Record a payment receipt against any issued client invoice."
                    actions={
                      receivableInvoices.length > 0 ? (
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => openReceiptDrawerForInvoice()}
                        >
                          <CreditCard size={14} /> Record receipt
                        </button>
                      ) : undefined
                    }
                  />
                }
              />
            ) : tab === "refunds" ? (
              <DataTable
                columns={refundColumns}
                rows={refundPagination.pagedItems}
                rowKey={(r) => r.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<RotateCcw size={20} strokeWidth={1.8} />}
                    title="No refunds or credit notes match these filters"
                    description="Issue a refund or credit note against an invoice when needed."
                    actions={
                      refundableInvoices.length > 0 ? (
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => openRefundDrawerForInvoice()}
                        >
                          <RotateCcw size={14} /> Issue refund
                        </button>
                      ) : undefined
                    }
                  />
                }
              />
            ) : tab === "expenses" ? (
              <DataTable
                columns={expenseColumns}
                rows={expensePagination.pagedItems}
                rowKey={(e) => e.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Wallet size={20} strokeWidth={1.8} />}
                    title="No expenses match these filters"
                    description="Record operational, sourcing, or candidate-related expenses."
                    actions={
                      <button type="button" className="btn btn--primary" onClick={() => setExpenseOpen(true)}>
                        <Plus size={14} /> Record expense
                      </button>
                    }
                  />
                }
              />
            ) : tab === "guarantees" ? (
              <DataTable
                columns={guaranteeColumns}
                rows={guaranteePagination.pagedItems}
                rowKey={(g) => g.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<ShieldCheck size={20} strokeWidth={1.8} />}
                    title="No guarantees match these filters"
                    description="Try switching the time period, party, or status filter."
                  />
                }
              />
            ) : (
              <DataTable
                columns={commissionColumns}
                rows={commissionPagination.pagedItems}
                rowKey={(c) => c.id}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Wallet size={20} strokeWidth={1.8} />}
                    title="No commissions match these filters"
                    description="Try switching the time period, party, or status filter."
                  />
                }
              />
            )}
          </div>

          <AdminPagination footer pagination={activePagination} itemLabel={tab} />
        </>
      )}

      <CreateInvoiceDrawer
        open={invoiceDrawerOpen}
        saving={savingInvoice}
        invPlacementId={invPlacementId}
        invClientId={invClientId}
        invAgreementId={invAgreementId}
        invCandidateId={invCandidateId}
        invDesc={invDesc}
        invAmount={invAmount}
        invTaxRate={invTaxRate}
        placements={placements}
        clients={clients}
        agreements={agreements}
        clientAgreements={clientAgreements}
        candidates={candidates}
        resolveClientName={resolveClientName}
        resolveCandidateName={resolveCandidateName}
        onClose={() => setInvoiceDrawerOpen(false)}
        onSubmit={handleCreateInvoice}
        setInvPlacementId={setInvPlacementId}
        setInvClientId={setInvClientId}
        setInvAgreementId={setInvAgreementId}
        setInvCandidateId={setInvCandidateId}
        setInvDesc={setInvDesc}
        setInvAmount={setInvAmount}
        setInvTaxRate={setInvTaxRate}
      />

      <RecordReceiptDrawer
        open={receiptDrawerOpen}
        saving={savingReceipt}
        recInvoiceId={recInvoiceId}
        recAmount={recAmount}
        recMethod={recMethod}
        recDate={recDate}
        recRef={recRef}
        receivableInvoices={receivableInvoices}
        invoiceMap={invoiceMap}
        paymentMethodOptions={PAYMENT_METHOD_OPTIONS}
        resolveClientName={resolveClientName}
        resolveCandidateName={resolveCandidateName}
        onClose={() => setReceiptDrawerOpen(false)}
        onSubmit={handleRecordReceipt}
        setRecInvoiceId={setRecInvoiceId}
        setRecAmount={setRecAmount}
        setRecMethod={setRecMethod}
        setRecDate={setRecDate}
        setRecRef={setRecRef}
      />

      <IssueRefundDrawer
        open={refundDrawerOpen}
        saving={savingRefund}
        refInvoiceId={refInvoiceId}
        refAmount={refAmount}
        refReason={refReason}
        refundableInvoices={refundableInvoices}
        invoiceMap={invoiceMap}
        resolveClientName={resolveClientName}
        resolveCandidateName={resolveCandidateName}
        onClose={() => setRefundDrawerOpen(false)}
        onSubmit={handleIssueRefund}
        setRefInvoiceId={setRefInvoiceId}
        setRefAmount={setRefAmount}
        setRefReason={setRefReason}
      />

      <VoidInvoiceDrawer
        target={voidTarget}
        voidReason={voidReason}
        voiding={voiding}
        onClose={() => setVoidTarget(null)}
        onSubmit={handleVoidInvoice}
        setVoidReason={setVoidReason}
      />

      <RecordExpenseDrawer
        open={expenseOpen}
        saving={savingExpense}
        expCategory={expCategory}
        expAmount={expAmount}
        expDate={expDate}
        expClientId={expClientId}
        expCandidateId={expCandidateId}
        expDesc={expDesc}
        clients={clients}
        candidates={candidates}
        expenseCategories={EXPENSE_CATEGORIES}
        onClose={() => setExpenseOpen(false)}
        onSubmit={handleCreateExpense}
        setExpCategory={setExpCategory}
        setExpAmount={setExpAmount}
        setExpDate={setExpDate}
        setExpClientId={setExpClientId}
        setExpCandidateId={setExpCandidateId}
        setExpDesc={setExpDesc}
      />
    </div>
  );
}
