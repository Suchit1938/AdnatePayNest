import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Landmark,
  Percent,
  PiggyBank,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import api from "../api/axios";
import StatsCard from "../components/dashboard/StatsCard";
import EmptyState from "../components/ui/EmptyState";
import PageContent from "../components/ui/PageContent";
import PageHeader from "../components/ui/PageHeader";
import SectionCard from "../components/ui/SectionCard";
import TablePagination from "../components/ui/TablePagination";
import { useToast } from "../components/ui/useToast";
import usePaginatedRows from "../components/ui/usePaginatedRows";
import { useAuth } from "../context/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import { showEmailDeliveryToast } from "../utils/emailToast";
import { formatCurrency } from "../utils/format";

const initialForm = {
  customerId: "",
  depositAmount: "100000",
  interestRate: "",
  tenureMonths: "12",
  startDate: new Date().toISOString().slice(0, 10),
  linkedAccountNumber: "",
  nomineeName: "",
  notes: "",
};

const fdTenureOptions = [
  { label: "1 Year", value: "12" },
  { label: "2 Years", value: "24" },
  { label: "5 Years", value: "60" },
];

const maturityInstructionOptions = [
  {
    value: "credit_to_account",
    label: "Credit maturity amount to account",
    helper: "Example: if your FD matures at Rs. 1,07,000, the bank credits Rs. 1,07,000 to your linked account.",
  },
  {
    value: "renew_principal_interest",
    label: "Renew FD with principal + interest",
    helper: "Example: if your FD matures at Rs. 1,07,000, the bank creates a new FD for Rs. 1,07,000.",
  },
  {
    value: "manual_review",
    label: "Ask me at maturity",
    helper: "Example: when the FD matures, you decide whether to credit the money or renew it.",
  },
];

const PREMATURE_WITHDRAWAL_PENALTY_RATE = 0.01;

const depositRateTemplates = [
  { productType: "fd", label: "FD 1 Year", minTenureMonths: 12, maxTenureMonths: 12, annualInterestRate: 7, minAmount: 1000 },
  { productType: "fd", label: "FD 2 Years", minTenureMonths: 24, maxTenureMonths: 24, annualInterestRate: 7.25, minAmount: 1000 },
  { productType: "fd", label: "FD 5 Years", minTenureMonths: 60, maxTenureMonths: 60, annualInterestRate: 7.75, minAmount: 1000 },
  { productType: "rd", label: "RD 6 Months", minTenureMonths: 6, maxTenureMonths: 6, annualInterestRate: 6.25, minAmount: 500 },
  { productType: "rd", label: "RD 1 Year", minTenureMonths: 12, maxTenureMonths: 12, annualInterestRate: 6.75, minAmount: 500 },
  { productType: "rd", label: "RD 2 Years", minTenureMonths: 24, maxTenureMonths: 24, annualInterestRate: 7.25, minAmount: 500 },
];

const normalizeAllowedRateCards = (cards = []) =>
  depositRateTemplates.map((template) => {
    const existing = cards.find(
      (card) =>
        card.productType === template.productType &&
        Number(card.minTenureMonths) === template.minTenureMonths
    );

    return {
      ...template,
      annualInterestRate: existing?.annualInterestRate ?? template.annualInterestRate,
      minAmount: existing?.minAmount ?? template.minAmount,
    };
  });

const statusStyles = {
  active: "bg-emerald-50 text-emerald-700",
  matured: "bg-blue-50 text-blue-700",
  closed: "bg-slate-100 text-slate-700",
  renewed: "bg-violet-50 text-violet-700",
};

const statusLabel = (value) =>
  String(value || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Not set";

const addMonths = (dateValue, months) => {
  const date = new Date(dateValue || new Date());
  date.setMonth(date.getMonth() + Number(months || 0));
  return date;
};

const calculatePreview = (form) => {
  const principal = Number(form.depositAmount || 0);
  const annualRate = Number(form.interestRate || 0) / 100;
  const tenureMonths = Math.max(1, Number(form.tenureMonths || 1));
  const years = tenureMonths / 12;
  const compoundingFrequency = 4;
  const maturityAmount = Math.round(
    principal * (1 + annualRate / compoundingFrequency) ** (compoundingFrequency * years)
  );

  return {
    maturityDate: addMonths(form.startDate, tenureMonths),
    maturityAmount,
    interestEarned: Math.max(0, maturityAmount - principal),
  };
};

const getApplicableRate = (rateCards, productType, tenureMonths) =>
  (rateCards || []).find(
    (rule) =>
      rule.productType === productType &&
      Number(tenureMonths || 0) >= Number(rule.minTenureMonths || 0) &&
      Number(tenureMonths || 0) <= Number(rule.maxTenureMonths || 0)
  );

const PreviewMetric = ({ label, value, tone = "default" }) => {
  const toneStyles = {
    default: "border-slate-200 bg-white text-slate-950",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    info: "border-blue-200 bg-blue-50 text-blue-800",
  };

  return (
    <div className={`rounded-lg border px-3 py-3 ${toneStyles[tone] || toneStyles.default}`}>
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-words text-base font-extrabold leading-snug">{value}</p>
    </div>
  );
};

const RequiredMark = () => <span className="ml-1 text-sm font-black text-red-600">*</span>;

const getMaturityInstructionHelper = (value) =>
  maturityInstructionOptions.find((option) => option.value === value)?.helper ||
  maturityInstructionOptions[0].helper;

const getAmountValidationMessage = (value, label) => {
  const amount = Number(value);

  if (String(value).trim() === "" || !Number.isFinite(amount)) {
    return `Enter a valid ${label}.`;
  }

  if (amount <= 0) {
    return `${label} must be greater than zero.`;
  }

  if (!Number.isInteger(amount)) {
    return `${label} must be a whole rupee amount.`;
  }

  return "";
};

const getHeldPeriodFdRate = (rateCards, heldMonths) =>
  normalizeAllowedRateCards(rateCards)
    .filter((rule) => rule.productType === "fd" && heldMonths >= Number(rule.minTenureMonths || 0))
    .sort((left, right) => Number(right.minTenureMonths || 0) - Number(left.minTenureMonths || 0))[0] || null;

const buildFdWithdrawalPreview = (fd, rateCards) => {
  const depositAmount = Number(fd.depositAmount || 0);
  const tenureMonths = Number(fd.tenureMonths || 0);
  const startDate = new Date(fd.startDate || new Date());
  const elapsedMonths = Math.max(
    1,
    Math.floor((Date.now() - startDate.getTime()) / (30 * 24 * 60 * 60 * 1000))
  );
  const heldMonths = Math.min(elapsedMonths, tenureMonths || elapsedMonths);
  const heldRate = getHeldPeriodFdRate(rateCards, heldMonths);
  const applicableRate = Number(heldRate?.annualInterestRate || 0);
  const penaltyRate = PREMATURE_WITHDRAWAL_PENALTY_RATE * 100;
  const elapsedYears = heldMonths / 12;
  const valueBeforePenalty = Math.round(depositAmount * (1 + (applicableRate / 100) * elapsedYears));
  const penaltyAmount = Math.round(depositAmount * PREMATURE_WITHDRAWAL_PENALTY_RATE);

  return {
    fd,
    elapsedMonths,
    heldMonths,
    applicableRate,
    penaltyRate,
    valueBeforePenalty,
    penaltyAmount,
    payoutAmount: Math.max(0, valueBeforePenalty - penaltyAmount),
  };
};

const buildFdRenewalPreview = (fd, rateCards) => {
  const currentRate = getApplicableRate(rateCards, "fd", fd.tenureMonths);
  const openingDate = new Date();
  const renewalAmount = Math.round(Number(fd.maturityAmount || 0));
  const calculation = currentRate
    ? calculatePreview({
        depositAmount: renewalAmount,
        interestRate: currentRate.annualInterestRate,
        tenureMonths: fd.tenureMonths,
        startDate: openingDate,
      })
    : null;

  return {
    fd,
    renewalAmount,
    currentRate,
    openingDate,
    calculation,
  };
};

const FixedDeposits = ({ adminMode = false, embedded = false }) => {
  const toast = useToast();
  const { user } = useAuth();
  const [fixedDeposits, setFixedDeposits] = useState([]);
  const [approvalRequests, setApprovalRequests] = useState([]);
  const [rateCards, setRateCards] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [calculatedPreview, setCalculatedPreview] = useState(null);
  const [withdrawalPreview, setWithdrawalPreview] = useState(null);
  const [renewalPreview, setRenewalPreview] = useState(null);
  const customerAccounts = user?.accounts?.length
    ? user.accounts
    : [user?.account].filter(Boolean);
  const hasMultipleCustomerAccounts = customerAccounts.length > 1;
  const defaultLinkedAccountNumber = customerAccounts[0]?.accountNumber || "";
  const selectedLinkedAccount =
    customerAccounts.find((account) => account.accountNumber === form.linkedAccountNumber) ||
    customerAccounts[0];
  const selectedLinkedAccountNumber = hasMultipleCustomerAccounts
    ? form.linkedAccountNumber
    : form.linkedAccountNumber || defaultLinkedAccountNumber;

  const loadFixedDeposits = useCallback(() =>
    api
      .get("/fixed-deposits")
      .then(({ data }) => setFixedDeposits(data.fixedDeposits || []))
      .catch(() => toast.error("Unable to load fixed deposits.")), [toast]);

  const loadApprovalRequests = useCallback(() =>
    api
      .get("/deposit-approvals")
      .then(({ data }) =>
        setApprovalRequests((data.requests || []).filter((request) => request.productType === "fd"))
      )
      .catch(() => setApprovalRequests([])), []);

  useEffect(() => {
    loadFixedDeposits();
    loadApprovalRequests();
    api
      .get("/fixed-deposits/rates")
      .then(({ data }) => setRateCards(normalizeAllowedRateCards(data.rateCards || [])))
      .catch(() => toast.error("Unable to load deposit rates."));

  }, [loadApprovalRequests, loadFixedDeposits, toast]);

  const applicableFdRate = useMemo(
    () => getApplicableRate(rateCards, "fd", form.tenureMonths),
    [rateCards, form.tenureMonths]
  );
  const minimumFdAmount = Number(applicableFdRate?.minAmount || 1000);
  const fdAmountError = useMemo(() => {
    const amountError = getAmountValidationMessage(form.depositAmount, "FD amount");

    if (amountError) return amountError;
    if (Number(form.depositAmount) < minimumFdAmount) {
      return `Minimum FD amount is Rs. ${minimumFdAmount.toLocaleString("en-IN")}.`;
    }

    return "";
  }, [form.depositAmount, minimumFdAmount]);
  const formWithRate = useMemo(
    () => ({
      ...form,
      interestRate: applicableFdRate?.annualInterestRate ?? form.interestRate,
    }),
    [applicableFdRate?.annualInterestRate, form]
  );
  const preview = useMemo(() => calculatePreview(formWithRate), [formWithRate]);
  const selectedTenureLabel =
    fdTenureOptions.find((option) => option.value === form.tenureMonths)?.label || `${form.tenureMonths} months`;
  const activeFds = fixedDeposits.filter((fd) => fd.status === "active");
  const totalDeposit = activeFds.reduce((sum, fd) => sum + Number(fd.depositAmount || 0), 0);
  const totalMaturity = activeFds.reduce((sum, fd) => sum + Number(fd.maturityAmount || 0), 0);
  const totalInterest = activeFds.reduce((sum, fd) => sum + Number(fd.interestEarned || 0), 0);
  const upcomingMaturities = activeFds.filter((fd) => {
    const maturityDate = new Date(fd.maturityDate);
    const today = new Date();
    const next90Days = new Date();
    next90Days.setDate(today.getDate() + 90);
    return maturityDate >= today && maturityDate <= next90Days;
  }).length;
  const pendingCreateRequest = approvalRequests.find(
    (request) => request.status === "pending" && request.actionType === "create"
  );

  const filteredFixedDeposits = useMemo(() => {
    const searchText = query.trim().toLowerCase();

    return fixedDeposits.filter((fd) => {
      const matchesSearch = !searchText ||
        [
          fd.fdNumber,
          fd.customerName,
          fd.customerId,
          adminMode ? fd.bankName : "",
          fd.nomineeName,
        ]
          .join(" ")
          .toLowerCase()
          .includes(searchText);
      const matchesStatus = !statusFilter || fd.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [adminMode, fixedDeposits, query, statusFilter]);
  const pagination = usePaginatedRows(filteredFixedDeposits);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setCalculatedPreview(null);
  };

  const calculateFixedDepositPreview = () => {
    if (fdAmountError) {
      toast.warning(fdAmountError);
      return;
    }

    setCalculatedPreview(preview);
    toast.success("FD maturity calculated.");
  };

  const createFixedDeposit = async (event) => {
    event.preventDefault();

    if (fdAmountError) {
      toast.warning(fdAmountError);
      return;
    }

    if (!calculatedPreview) {
      toast.warning("Calculate FD maturity before creating the deposit.");
      return;
    }

    if (hasMultipleCustomerAccounts && !selectedLinkedAccountNumber) {
      toast.warning("Select the account to debit for this FD.");
      return;
    }

    if (pendingCreateRequest) {
      toast.warning("An FD creation request is already pending manager approval.");
      return;
    }

    setIsSubmitting(true);
    try {
      const fixedDepositPayload = { ...formWithRate };
      delete fixedDepositPayload.bankName;

      fixedDepositPayload.linkedAccountNumber = selectedLinkedAccountNumber;

      const { data } = await api.post("/fixed-deposits", fixedDepositPayload);
      toast.success("FD request submitted for manager approval. Amount will be debited only after approval.");
      showEmailDeliveryToast(toast, data.email, "FD request email sent to your registered email.");
      setForm({
        ...initialForm,
        interestRate: "",
        customerId: "",
      });
      setCalculatedPreview(null);
      await loadFixedDeposits();
      await loadApprovalRequests();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to create fixed deposit.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const runFdAction = async (fd, action, successMessage) => {
    setUpdatingId(`${fd.id}:${action}`);
    try {
      const { data } = await api.post(`/fixed-deposits/${fd.id}/${action}`);
      toast.success(action === "premature-withdrawal" ? "FD withdrawal request submitted for manager approval." : successMessage);
      if (action === "premature-withdrawal") {
        showEmailDeliveryToast(toast, data.email, "FD withdrawal request email sent to your registered email.");
      }
      await loadFixedDeposits();
      await loadApprovalRequests();
      if (action === "premature-withdrawal") {
        setWithdrawalPreview(null);
      }
      if (action === "renew") {
        setRenewalPreview(null);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to update FD.");
    } finally {
      setUpdatingId("");
    }
  };

  const updateMaturityInstruction = async (fd, maturityInstruction) => {
    setUpdatingId(`${fd.id}:maturity-instruction`);
    try {
      await api.patch(`/fixed-deposits/${fd.id}/maturity-instruction`, {
        maturityInstruction,
      });
      toast.success("FD maturity instruction updated.");
      await loadFixedDeposits();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to update maturity instruction.");
    } finally {
      setUpdatingId("");
    }
  };

  const updateStatus = async (fd, status) => {
    setUpdatingId(fd.id);
    try {
      await api.patch(`/fixed-deposits/${fd.id}/status`, { status });
      toast.success(`FD marked ${statusLabel(status)}.`);
      await loadFixedDeposits();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to update FD status.");
    } finally {
      setUpdatingId("");
    }
  };

  const content = (
    <PageContent>
        {!embedded && (
          <PageHeader
          eyebrow={adminMode ? "Admin / Fixed Deposits" : "Customer / Fixed Deposits"}
          title={adminMode ? "Fixed Deposits" : "My Fixed Deposits"}
          subtitle={
            adminMode
              ? "Monitor customer FDs, maturity values, and closure status."
              : "Track your active FDs, interest earned, maturity date, and total maturity amount."
          }
        />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2">
          <StatsCard
            title="Active FD Amount"
            value={formatCurrency(totalDeposit)}
            icon={PiggyBank}
            accent="bg-blue-500"
            iconTone="bg-blue-50 text-blue-600"
            badge={{ text: `${activeFds.length} active`, tone: "success" }}
          />
          <StatsCard
            title="Maturity Value"
            value={formatCurrency(totalMaturity)}
            icon={Banknote}
            accent="bg-emerald-500"
            iconTone="bg-emerald-50 text-emerald-600"
            footer={{ text: "Principal plus estimated interest" }}
          />
          <StatsCard
            title="Interest Earned"
            value={formatCurrency(totalInterest)}
            icon={Percent}
            accent="bg-violet-500"
            iconTone="bg-violet-50 text-violet-600"
          />
          <StatsCard
            title="Maturing Soon"
            value={upcomingMaturities}
            icon={CalendarClock}
            accent="bg-amber-500"
            iconTone="bg-amber-50 text-amber-600"
            footer={{ text: "Next 90 days" }}
          />
        </div>

        {!adminMode && approvalRequests.filter((request) => request.status === "pending").length > 0 && (
          <SectionCard
            title="Pending FD Approvals"
            subtitle="These requests are waiting for manager review. Amounts move only after approval."
            icon={CalendarClock}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {approvalRequests
                .filter((request) => request.status === "pending")
                .map((request) => (
                  <div key={request.id} className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-black text-slate-950">{request.id}</p>
                        <p className="mt-1 text-xs font-bold uppercase tracking-wide text-amber-700">
                          {statusLabel(request.actionType)}
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-700">
                        Pending
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-700">
                      {request.actionType === "create"
                        ? `${formatCurrency(request.amount)} for ${request.payload?.tenureMonths || "-"} months`
                        : `${request.depositNumber} payout ${formatCurrency(request.amount)}`}
                    </p>
                  </div>
                ))}
            </div>
          </SectionCard>
        )}

        <section className={adminMode ? "" : "grid grid-cols-1 gap-6 min-[1900px]:grid-cols-[minmax(520px,0.9fr)_minmax(680px,1.1fr)]"}>
          {!adminMode && (
            <SectionCard
              title="Create Fixed Deposit"
              subtitle="Enter deposit terms and review the cumulative maturity preview before saving."
              icon={Plus}
            >
              <form onSubmit={createFixedDeposit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className="label-field">
                <span>Deposit Amount (₹)<RequiredMark /></span>
                <input
                  type="number"
                  min={minimumFdAmount}
                  step="1"
                  value={form.depositAmount}
                  onChange={(event) => updateForm("depositAmount", event.target.value)}
                  className={`input-field ${fdAmountError ? "border-red-300 bg-red-50/50 focus:border-red-400 focus:ring-red-100" : ""}`}
                  aria-invalid={Boolean(fdAmountError)}
                />
                {fdAmountError && <p className="mt-2 text-xs font-semibold text-red-600">{fdAmountError}</p>}
              </label>
              <div className="rounded-lg border border-bank-card-border bg-bank-surface px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-bank-eyebrow">Interest Rate</p>
                <p className="mt-1 text-lg font-extrabold text-slate-950">
                  {formWithRate.interestRate || "0"}% p.a.
                </p>
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  {applicableFdRate
                    ? `${applicableFdRate.label} from configured FD rates`
                    : "No configured FD rate matched this tenure."}
                </p>
              </div>
              <div className="label-field">
                <span>Tenure<RequiredMark /></span>
                <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg border border-bank-card-border bg-bank-surface p-1">
                  {fdTenureOptions.map((option) => {
                    const isSelected = option.value === form.tenureMonths;

                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => updateForm("tenureMonths", option.value)}
                        className={`min-h-10 rounded-md px-2 text-sm font-bold transition ${
                          isSelected
                            ? "bg-white text-bank-eyebrow shadow-sm"
                            : "text-slate-500 hover:bg-white/70 hover:text-slate-800"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="rounded-lg border border-bank-card-border bg-bank-surface px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-bank-eyebrow">Opening Date</p>
                <p className="mt-1 text-sm font-semibold text-slate-700">{formatDate(form.startDate)}</p>
              </div>
              {hasMultipleCustomerAccounts ? (
                <label className="label-field">
                  <span>Linked Account<RequiredMark /></span>
                  <select
                    value={selectedLinkedAccountNumber}
                    onChange={(event) => updateForm("linkedAccountNumber", event.target.value)}
                    className="input-field"
                  >
                    <option value="">Select linked account</option>
                    {customerAccounts.map((account) => (
                      <option key={account.accountNumber} value={account.accountNumber}>
                        {account.accountType || "Account"} / {account.accountNumber}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="label-field">
                  <span>Linked Account</span>
                  <div className="input-field bg-slate-100 font-semibold text-slate-600">
                    {selectedLinkedAccount
                      ? `${selectedLinkedAccount.accountType || "Account"} / ${selectedLinkedAccount.accountNumber}`
                      : "Default account"}
                  </div>
                </div>
              )}
              <label className="label-field">
                <span>Nominee</span>
                <input
                  value={form.nomineeName}
                  onChange={(event) => updateForm("nomineeName", event.target.value)}
                  className="input-field"
                  placeholder="Optional"
                />
              </label>
              <label className="label-field md:col-span-2">
                <span>Notes</span>
                <input
                  value={form.notes}
                  onChange={(event) => updateForm("notes", event.target.value)}
                  className="input-field"
                  placeholder="Renewal instruction or internal note"
                />
              </label>

              <div className="md:col-span-2 rounded-lg border border-bank-card-border bg-bank-surface px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-bank-eyebrow">Current FD terms</p>
                    <p className="mt-1 text-sm font-semibold text-slate-700">
                      {selectedTenureLabel} at {formWithRate.interestRate || "0"}% p.a. | Minimum {formatCurrency(minimumFdAmount)}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                    calculatedPreview ? "bg-emerald-100 text-emerald-700" : "bg-white text-slate-500"
                  }`}>
                    {calculatedPreview ? "Calculated" : "Calculation pending"}
                  </span>
                </div>
              </div>

              <div className={`md:col-span-2 rounded-lg border p-4 ${
                calculatedPreview
                  ? "border-blue-100 bg-blue-50"
                  : "border-dashed border-slate-300 bg-slate-50"
              }`}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-950">Maturity Preview</p>
                    <p className="text-xs font-semibold text-slate-500">Cumulative payout at maturity</p>
                  </div>
                  <Calculator size={18} className={calculatedPreview ? "text-bank-eyebrow" : "text-slate-400"} />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <PreviewMetric
                    label="Maturity Date"
                    value={calculatedPreview ? formatDate(calculatedPreview.maturityDate) : "Calculate first"}
                    tone="info"
                  />
                  <PreviewMetric
                    label="Maturity Amount"
                    value={calculatedPreview ? formatCurrency(calculatedPreview.maturityAmount) : "Calculate first"}
                    tone="success"
                  />
                  <PreviewMetric
                    label="Interest Earned"
                    value={calculatedPreview ? formatCurrency(calculatedPreview.interestEarned) : "Calculate first"}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:col-span-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={calculateFixedDepositPreview}
                  disabled={Boolean(fdAmountError)}
                  className="btn-secondary justify-center"
                >
                  <Calculator size={18} />
                  Calculate FD
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting || !calculatedPreview || Boolean(pendingCreateRequest) || Boolean(fdAmountError)}
                  className="btn-primary justify-center"
                  title={pendingCreateRequest ? "An FD creation request is already pending manager approval." : "Create FD"}
                >
                  <CheckCircle2 size={18} />
                  {pendingCreateRequest ? "Pending Approval" : isSubmitting ? "Creating..." : "Create FD"}
                </button>
              </div>
            </form>
          </SectionCard>
          )}

          <SectionCard
            title={adminMode ? "FD Register" : "FD Portfolio"}
            subtitle={
              adminMode
                ? "Review FD numbers, maturity dates, total maturity value, and current status."
                : "Review FD numbers, maturity dates, total maturity value, and what should happen when each FD matures."
            }
            icon={Landmark}
          >
            {!adminMode && (
              <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
                Maturity instruction means what the bank should do when the FD reaches its maturity date.
                Example: if your FD matures at Rs. 1,07,000, choose whether that amount should be credited to your linked account, renewed as a new FD, or reviewed by you at maturity.
              </div>
            )}
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="input-field pl-10"
                  placeholder={adminMode ? "Search FD, customer, bank" : "Search FD or nominee"}
                />
              </label>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="input-field"
              >
                <option value="">All status</option>
                <option value="active">Active</option>
                <option value="matured">Matured</option>
                <option value="closed">Closed</option>
                <option value="renewed">Renewed</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-bank-card-border bg-white">
              <table className={`w-full text-left text-sm ${adminMode ? "min-w-[920px]" : "min-w-[760px]"}`}>
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-3">FD</th>
                    {adminMode && <th className="px-4 py-3">Customer</th>}
                    <th className="px-4 py-3">Deposit (₹)</th>
                    <th className="px-4 py-3">Rate (% p.a.)</th>
                    <th className="px-4 py-3">Maturity</th>
                    <th className="px-4 py-3">Status</th>
                    {!adminMode && <th className="px-4 py-3">Maturity Instruction</th>}
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.pageRows.map((fd) => {
                    const hasMatured = new Date(fd.maturityDate) <= new Date();

                    return (
                    <tr key={fd.id} className="table-row">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{fd.fdNumber}</p>
                        <p className="mt-1 text-xs font-semibold text-slate-500">
                          {adminMode ? `${fd.bankName} / ` : ""}{formatDate(fd.startDate)}
                        </p>
                      </td>
                      {adminMode && (
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{fd.customerName}</p>
                          <p className="mt-1 text-xs font-semibold text-slate-500">
                            {fd.customerId || "Customer"}
                          </p>
                        </td>
                      )}
                      <td className="px-4 py-3">{formatCurrency(fd.depositAmount)}</td>
                      <td className="px-4 py-3">{fd.interestRate}%</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{formatDate(fd.maturityDate)}</p>
                        <p className="mt-1 text-xs font-semibold text-emerald-700">
                          {formatCurrency(fd.maturityAmount)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[fd.status] || statusStyles.active}`}>
                          {statusLabel(fd.status)}
                        </span>
                      </td>
                      {!adminMode && (
                        <td className="px-4 py-3">
                          <select
                            value={fd.maturityInstruction || "credit_to_account"}
                            disabled={
                              updatingId === `${fd.id}:maturity-instruction` ||
                              !["active", "matured"].includes(fd.status)
                            }
                            onChange={(event) =>
                              updateMaturityInstruction(fd, event.target.value)
                            }
                            className="input-field min-w-48 bg-white py-2 text-xs"
                          >
                            {maturityInstructionOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <p className="mt-2 max-w-64 text-xs font-semibold leading-relaxed text-slate-500">
                            {getMaturityInstructionHelper(fd.maturityInstruction || "credit_to_account")}
                          </p>
                        </td>
                      )}
                      <td className="px-4 py-3">
                        {adminMode ? (
                          <select
                            value={fd.status}
                            disabled={updatingId === fd.id}
                            onChange={(event) => updateStatus(fd, event.target.value)}
                            className="input-field min-w-32 bg-white py-2 text-xs"
                          >
                            <option value="active">Active</option>
                            <option value="matured">Matured</option>
                            <option value="closed">Closed</option>
                            <option value="renewed">Renewed</option>
                          </select>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {fd.status === "active" && !hasMatured && (
                              <button
                                type="button"
                                disabled={updatingId === `${fd.id}:premature-withdrawal`}
                                onClick={() => setWithdrawalPreview(buildFdWithdrawalPreview(fd, rateCards))}
                                className="rounded-lg border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-60"
                              >
                                Withdraw
                              </button>
                            )}
                            {["active", "matured"].includes(fd.status) && hasMatured && (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingId === `${fd.id}:payout`}
                                  onClick={() => runFdAction(fd, "payout", "Maturity Amount Credited")}
                                  className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                                >
                                  Payout
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingId === `${fd.id}:renew`}
                                  onClick={() => setRenewalPreview(buildFdRenewalPreview(fd, rateCards))}
                                  className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-60"
                                >
                                  <RefreshCw size={14} />
                                  Renew
                                </button>
                              </>
                            )}
                            {!["active", "matured"].includes(fd.status) && (
                              <span className="text-xs font-semibold text-slate-400">No action</span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredFixedDeposits.length === 0 && (
              <div className="mt-4">
                <EmptyState message="No fixed deposits found for the current filters." />
              </div>
            )}
            <TablePagination {...pagination} />
          </SectionCard>
        </section>

        {withdrawalPreview && (
          <div className="fixed inset-0 z-50 flex items-stretch justify-center overflow-y-auto bg-slate-950/50 p-3 sm:items-center sm:p-4">
            <div className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-amber-200 bg-white shadow-2xl sm:max-h-[calc(100vh-2rem)]">
              <div className="shrink-0 border-b border-amber-100 bg-amber-50 px-4 py-4 sm:px-5">
                <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 gap-3">
                  <div className="rounded-lg bg-amber-100 p-2 text-amber-700">
                    <AlertTriangle size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-950">Premature FD Withdrawal</h3>
                    <p className="mt-1 text-sm font-semibold text-amber-800">
                      Interest is recalculated for the held period, then a fixed 1% penalty is deducted.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWithdrawalPreview(null)}
                  className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-slate-800"
                  aria-label="Close withdrawal warning"
                >
                  <X size={18} />
                </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
                <div className="rounded-lg border border-bank-card-border bg-bank-surface px-4 py-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-bank-eyebrow">
                    {withdrawalPreview.fd.fdNumber}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-700">
                    Original {withdrawalPreview.fd.tenureMonths / 12}-year FD rate was {withdrawalPreview.fd.interestRate}% p.a.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <PreviewMetric label="Held Period" value={`${withdrawalPreview.heldMonths} months`} />
                  <PreviewMetric label="Held-Period Rate" value={`${withdrawalPreview.applicableRate}% p.a.`} tone="info" />
                  <PreviewMetric label="Fixed Penalty Rate" value={`${withdrawalPreview.penaltyRate}% of deposit`} />
                  <PreviewMetric label="Value Before Penalty" value={formatCurrency(withdrawalPreview.valueBeforePenalty)} />
                  <PreviewMetric label="Penalty Deduction" value={`- ${formatCurrency(withdrawalPreview.penaltyAmount)}`} />
                  <PreviewMetric label="Estimated Payout" value={formatCurrency(withdrawalPreview.payoutAmount)} tone="success" />
                </div>

                <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                  This will close the FD immediately. The original full-tenure rate will not apply because the deposit is being withdrawn before maturity.
                </p>

                {withdrawalPreview.applicableRate === 0 && (
                  <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800">
                    No FD interest slab applies yet because this deposit has been held for less than 12 months. The fixed 1% premature withdrawal penalty still applies.
                  </p>
                )}
              </div>

              <div className="shrink-0 border-t border-bank-card-border bg-white p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setWithdrawalPreview(null)}
                  className="btn-secondary justify-center"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={updatingId === `${withdrawalPreview.fd.id}:premature-withdrawal`}
                  onClick={() => runFdAction(withdrawalPreview.fd, "premature-withdrawal", "FD withdrawn")}
                  className="btn-danger-soft justify-center"
                >
                  <AlertTriangle size={18} />
                  Confirm Withdrawal
                </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {renewalPreview && (
          <div className="fixed inset-0 z-50 flex items-stretch justify-center overflow-y-auto bg-slate-950/50 p-3 sm:items-center sm:p-4">
            <div className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-blue-200 bg-white shadow-2xl sm:max-h-[calc(100vh-2rem)]">
              <div className="shrink-0 border-b border-blue-100 bg-blue-50 px-4 py-4 sm:px-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 gap-3">
                    <div className="rounded-lg bg-blue-100 p-2 text-blue-700">
                      <RefreshCw size={20} />
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold text-slate-950">Renew FD</h3>
                      <p className="mt-1 text-sm font-semibold text-blue-800">
                        Renewal uses the current FD rate for the same tenure and reinvests principal plus interest.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRenewalPreview(null)}
                    className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-slate-800"
                    aria-label="Close renewal preview"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
                <div className="rounded-lg border border-bank-card-border bg-bank-surface px-4 py-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-bank-eyebrow">
                    {renewalPreview.fd.fdNumber}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-700">
                    Old rate was {renewalPreview.fd.interestRate}% p.a. for {renewalPreview.fd.tenureMonths} months.
                  </p>
                </div>

                {renewalPreview.currentRate?.annualInterestRate ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <PreviewMetric label="Renewal Amount" value={formatCurrency(renewalPreview.renewalAmount)} tone="success" />
                    <PreviewMetric label="Current Rate" value={`${renewalPreview.currentRate.annualInterestRate}% p.a.`} tone="info" />
                    <PreviewMetric label="Tenure" value={`${renewalPreview.fd.tenureMonths} months`} />
                    <PreviewMetric label="New Start Date" value={formatDate(renewalPreview.openingDate)} />
                    <PreviewMetric label="New Maturity Date" value={formatDate(renewalPreview.calculation?.maturityDate)} />
                    <PreviewMetric label="Estimated New Maturity" value={formatCurrency(renewalPreview.calculation?.maturityAmount)} tone="success" />
                  </div>
                ) : (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                    Current FD rate is not configured for this tenure. Configure the rate before renewing.
                  </p>
                )}

                <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
                  Example: if this FD matures at Rs. 1,07,000, renewal creates a new FD for Rs. 1,07,000 at today&apos;s configured rate.
                </p>
              </div>

              <div className="shrink-0 border-t border-bank-card-border bg-white p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRenewalPreview(null)}
                    className="btn-secondary justify-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!renewalPreview.currentRate?.annualInterestRate || updatingId === `${renewalPreview.fd.id}:renew`}
                    onClick={() => runFdAction(renewalPreview.fd, "renew", "FD Renewed")}
                    className="btn-primary justify-center"
                  >
                    <RefreshCw size={18} />
                    Confirm Renewal
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </PageContent>
  );

  if (embedded) {
    return content;
  }

  return (
    <DashboardLayout>
      {content}
    </DashboardLayout>
  );
};

export default FixedDeposits;
