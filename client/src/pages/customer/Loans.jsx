import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeIndianRupee,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  FolderUp,
  Gauge,
  Landmark,
  ReceiptText,
  ShieldCheck,
  Upload,
  Send,
  WalletCards,
  MessageSquareText,
  X,
} from "lucide-react";

import api from "../../api/axios";
import EmptyState from "../../components/ui/EmptyState";
import MetricTile from "../../components/ui/MetricTile";
import PageContent from "../../components/ui/PageContent";
import PageHeader from "../../components/ui/PageHeader";
import SectionCard from "../../components/ui/SectionCard";
import TablePagination from "../../components/ui/TablePagination";
import usePaginatedRows from "../../components/ui/usePaginatedRows";
import { useToast } from "../../components/ui/useToast";
import LoanTimeline from "../../components/loans/LoanTimeline";
import DashboardLayout from "../../layouts/DashboardLayout";
import { useAuth } from "../../context/useAuth";
import { showEmailDeliveryToast } from "../../utils/emailToast";
import { formatCurrency, maskAccountNumber } from "../../utils/format";
import { getTierTone } from "../../utils/ui";

const statusStyles = {
  submitted: "bg-blue-50 text-blue-700",
  under_review: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  disbursed: "bg-violet-50 text-violet-700",
  closed: "bg-slate-100 text-slate-700",
};

const statusLabel = (status) =>
  String(status || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const detailLabel = (value) =>
  String(value || "")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (letter) => letter.toUpperCase());

const customerFactorLabels = {
  incomeStrength: "Income",
  liabilities: "Active Loans",
  classification: "Customer Profile",
  employmentStability: "Employment Stability",
  accountHistory: "Account History",
  overdraftUsage: "Overdraft Usage",
};

const getCustomerFactorStatus = (score, maxScore = 0) => {
  const numericScore = Number(score || 0);
  const numericMaxScore = Number(maxScore || 0);
  const ratio = numericMaxScore > 0 ? numericScore / numericMaxScore : 0;

  if (numericScore <= 0) {
    return {
      label: "Needs confirmation",
      tone: "border-amber-100 bg-amber-50 text-amber-800",
    };
  }

  if (ratio >= 0.75) {
    return {
      label: "Looks good",
      tone: "border-emerald-100 bg-emerald-50 text-emerald-800",
    };
  }

  if (ratio >= 0.5) {
    return {
      label: "Acceptable",
      tone: "border-blue-100 bg-blue-50 text-blue-800",
    };
  }

  return {
    label: "Needs review",
    tone: "border-amber-100 bg-amber-50 text-amber-800",
  };
};

const RequiredMark = () => (
  <span className="ml-1 text-sm font-black text-red-600" aria-label="required">
    *
  </span>
);

const loanMetricToneStyles = {
  blue: {
    accent: "bg-blue-500",
    icon: "bg-blue-50 text-blue-600",
  },
  amber: {
    accent: "bg-amber-500",
    icon: "bg-amber-50 text-amber-600",
  },
  emerald: {
    accent: "bg-emerald-500",
    icon: "bg-emerald-50 text-emerald-600",
  },
  red: {
    accent: "bg-red-500",
    icon: "bg-red-50 text-red-600",
  },
  slate: {
    accent: "bg-slate-500",
    icon: "bg-slate-50 text-slate-600",
  },
};

const LoanMetricCard = ({
  label,
  value,
  helper,
  icon: Icon,
  tone = "blue",
  className = "",
}) => {
  const styles = loanMetricToneStyles[tone] || loanMetricToneStyles.blue;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-bank-card-border bg-white p-5 shadow-sm ${className}`.trim()}
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 ${styles.accent}`} />
      <div className="flex min-w-0 items-start gap-4 pt-3">
        {Icon && (
          <div className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl shadow-sm ring-1 ring-black/5 ${styles.icon}`}>
            <Icon size={26} strokeWidth={2.2} />
          </div>
        )}
        <div className="min-w-0">
          <p className="break-words text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
            {label}
          </p>
          <p className="mt-2 break-words text-3xl font-black leading-tight text-slate-950 sm:text-4xl">
            {value}
          </p>
          {helper && (
            <p className="mt-4 break-words text-sm font-semibold leading-6 text-slate-500">
              {helper}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

const initialForm = {
  loanType: "personal",
  amount: "100000",
  tenureMonths: "24",
  monthlyIncome: "",
  existingMonthlyLiabilities: "0",
  employmentType: "salaried",
  employmentDurationMonths: "",
  disbursementAccountNumber: "",
  purpose: "",
  applicationRulesAccepted: false,
};

const initialCalculator = {
  loanType: "personal",
  amount: "100000",
  tenureMonths: "24",
};

const initialSupportingDetails = {
  personal: {
    expenseCategory: "",
    requestedFor: "",
  },
  home: {
    propertyLocation: "",
    propertyType: "",
    builderOrSeller: "",
  },
  vehicle: {
    vehicleType: "",
    vehicleModel: "",
    dealerName: "",
  },
  education: {
    instituteName: "",
    courseName: "",
    admissionStatus: "",
    academicYear: "",
  },
};

const documentOptionsByLoanType = {
  personal: ["Income Proof", "Bank Statement", "Employment Proof"],
  home: ["Income Proof", "Bank Statement", "Property Document", "Property Valuation"],
  vehicle: ["Income Proof", "Bank Statement", "Vehicle Quotation", "Dealer Invoice"],
  education: ["Admission Letter", "Fee Structure", "Bank Statement", "Student ID/Entrance Result", "Co-applicant Income Proof"],
};

const admissionStatusOptions = ["Confirmed", "Provisional", "Awaiting Result"];
const allowedDocumentExtensions = [".pdf", ".png", ".jpg", ".jpeg"];
const allowedDocumentMimeTypes = ["application/pdf", "image/png", "image/jpeg"];
const emptyRows = [];
const educationRequiredDetailFields = ["instituteName", "courseName", "admissionStatus", "academicYear"];
const getUploadUrl = (fileUrl = "") => {
  if (!fileUrl) return "";
  if (fileUrl.startsWith("http://") || fileUrl.startsWith("https://") || fileUrl.startsWith("data:")) return fileUrl;
  return `${api.defaults.baseURL.replace(/\/api$/, "")}${fileUrl}`;
};
const createLoanIdempotencyKey = () => {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `loan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const isEmiPayableNow = (row) => {
  if (!row || ["paid", "foreclosed"].includes(row.status)) return false;
  if (["missed", "overdue"].includes(row.status)) return true;

  const dueDate = row.dueDate ? new Date(row.dueDate) : null;
  if (!dueDate || Number.isNaN(dueDate.getTime())) return false;

  const dueDay = new Date(dueDate);
  const today = new Date();
  dueDay.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  return dueDay <= today;
};

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN") : "Not scheduled";

const formatDateTime = (value) => {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleString("en-IN");
};

const supportingDetailFieldsByLoanType = {
  personal: [
    { key: "expenseCategory", label: "Expense Category", placeholder: "Medical, travel, wedding, renovation" },
    { key: "requestedFor", label: "Requested For", placeholder: "Brief beneficiary or expense detail" },
  ],
  home: [
    { key: "propertyLocation", label: "Property Location", placeholder: "City, area, or project name" },
    { key: "propertyType", label: "Property Type", placeholder: "Apartment, plot, villa" },
    { key: "builderOrSeller", label: "Builder / Seller", placeholder: "Builder or seller name" },
  ],
  vehicle: [
    { key: "vehicleType", label: "Vehicle Type", placeholder: "Car, bike, commercial vehicle" },
    { key: "vehicleModel", label: "Vehicle Model", placeholder: "Model and variant" },
    { key: "dealerName", label: "Dealer Name", placeholder: "Dealer or showroom name" },
  ],
  education: [
    { key: "instituteName", label: "Institute Name", placeholder: "University or college name" },
    { key: "courseName", label: "Course Name", placeholder: "Program or degree name" },
    { key: "admissionStatus", label: "Admission Status", type: "select", options: admissionStatusOptions },
    { key: "academicYear", label: "Academic Year", placeholder: "2026-27" },
  ],
};

const openEmiStatuses = new Set(["pending", "missed", "overdue", "part_paid"]);

const getLoanScoreTone = (score) => {
  const value = Number(score || 0);

  if (value >= 80) {
    return {
      label: "Strong",
      ring: "ring-emerald-200",
      text: "text-emerald-700",
      bg: "bg-emerald-50",
      bar: "bg-emerald-500",
    };
  }

  if (value >= 65) {
    return {
      label: "Eligible",
      ring: "ring-blue-200",
      text: "text-blue-700",
      bg: "bg-blue-50",
      bar: "bg-blue-500",
    };
  }

  if (value >= 50) {
    return {
      label: "Review",
      ring: "ring-amber-200",
      text: "text-amber-700",
      bg: "bg-amber-50",
      bar: "bg-amber-500",
    };
  }

  return {
    label: "Weak",
    ring: "ring-red-200",
    text: "text-red-700",
    bg: "bg-red-50",
    bar: "bg-red-500",
  };
};

const getLoanOutstandingExposure = (loan) =>
  Number(loan.outstandingPrincipal || 0) +
  Number(loan.foreclosureQuote?.accruedInterest || loan.accruedInterest || 0) +
  Number(loan.foreclosureQuote?.unpaidPenalties || loan.accruedPenalty || 0);

const getLoanNextOpenEmi = (loan) =>
  (loan.amortizationSchedule || []).find((row) => openEmiStatuses.has(row.status));

const loanScoreLabels = {
  incomeStrength: "Income Strength",
  liabilities: "Active Loans",
  classification: "Classification",
  employmentStability: "Employment Stability",
  accountHistory: "Account History",
  overdraftUsage: "Overdraft Usage",
};

const defaultLoanScoreWeights = {
  incomeStrength: 20,
  liabilities: 30,
  classification: 20,
  employmentStability: 15,
  accountHistory: 10,
  overdraftUsage: 5,
};

const getScoreReason = (loan) => {
  const scores = loan.eligibilityDetails?.componentScores || {};
  const weights = loan.eligibilityDetails?.scoreWeights || defaultLoanScoreWeights;
  const weakest = Object.entries(scores)
    .map(([key, value]) => ({
      key,
      value: Number(value || 0),
      max: Number(weights[key] || defaultLoanScoreWeights[key] || 0),
    }))
    .filter((item) => item.max > 0)
    .sort((left, right) => left.value / left.max - right.value / right.max)[0];

  if (!weakest) return "Score is based on income, active loans, classification, employment, account history, and overdraft usage.";

  return `Main score reducer: ${loanScoreLabels[weakest.key] || weakest.key} at ${weakest.value}/${weakest.max}.`;
};

const clampPercent = (percent) => Math.max(0, Math.min(100, percent));

const formatDetailLabel = (key) =>
  String(key || "")
    .replace(/([A-Z])/g, " $1")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());

const tabIcons = {
  overview: ClipboardList,
  documents: FileText,
  repayment: ReceiptText,
  schedule: CalendarClock,
};

const Loans = () => {
  const toast = useToast();
  const { user } = useAuth();

  const doesLoanNeedInfo = (l) =>
    l.additionalInfoRequested ||
    (l.documents || []).some((doc) => doc.reviewStatus === "additional_info_required");

  const getLoanManagerNote = (l) => {
    if (l.additionalInfoRequested && l.managerNote) return l.managerNote;
    const docWithNote = (l.documents || []).find(
      (doc) => doc.reviewStatus === "additional_info_required"
    );
    if (docWithNote) {
      return `${docWithNote.documentType}: ${docWithNote.managerNote}`;
    }
    return l.managerNote || "Manager requested more information.";
  };

  const [loans, setLoans] = useState([]);
  const [customerReply, setCustomerReply] = useState("");
  const [newDocType, setNewDocType] = useState("Income Proof");
  const [loanRules, setLoanRules] = useState({
    loanTypes: [],
    emiPenaltyPolicy: {
      gracePeriodDays: 5,
      fixedPenaltyAmount: 500,
      penaltyRatePercentage: 2,
    },
  });
  const [form, setForm] = useState(initialForm);
  const [calculator, setCalculator] = useState(initialCalculator);
  const [isCalculatorAppliedToForm, setIsCalculatorAppliedToForm] = useState(false);
  const [supportingDetails, setSupportingDetails] = useState(initialSupportingDetails);
  const [selectedLoanId, setSelectedLoanId] = useState("");
  const [documents, setDocuments] = useState([]);
  const [applyStep, setApplyStep] = useState(1);
  const [touchedFields, setTouchedFields] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [downloadingDocumentKey, setDownloadingDocumentKey] = useState("");
  const [payingEmiNumber, setPayingEmiNumber] = useState(null);
  const [partPaymentAmount, setPartPaymentAmount] = useState("");
  const [partPaymentImpact, setPartPaymentImpact] = useState("reduce_emi");
  const [isPostingPartPayment, setIsPostingPartPayment] = useState(false);
  const [isForeclosing, setIsForeclosing] = useState(false);
  const [selectedLoanTab, setSelectedLoanTab] = useState("overview");

  const location = useLocation();
  const [activeLoanPageTab, setActiveLoanPageTab] = useState(() => {
    const tab = new URLSearchParams(location.search).get("tab");
    if (tab === "loans" || tab === "apply" || tab === "calculator") return tab;
    return "apply";
  });

  useEffect(() => {
    const tab = new URLSearchParams(location.search).get("tab");
    if (tab === "loans" || tab === "apply" || tab === "calculator") {
      setActiveLoanPageTab(tab);
    }
  }, [location.search]);

  const [selectedPaymentAccountNumber, setSelectedPaymentAccountNumber] = useState("");
  const loanActionLocks = useRef({
    emi: false,
    partPayment: false,
    foreclosure: false,
  });
  const loanActionIdempotencyKeys = useRef({
    application: createLoanIdempotencyKey(),
    emi: createLoanIdempotencyKey(),
    partPayment: createLoanIdempotencyKey(),
    foreclosure: createLoanIdempotencyKey(),
  });

  const customerAccounts = useMemo(
    () => (user?.accounts?.length ? user.accounts : [user?.account].filter(Boolean)),
    [user]
  );
  const hasMultipleCustomerAccounts = customerAccounts.length > 1;
  const loadLoans = useCallback(() =>
    api.get("/loans").then(({ data }) => {
      const fetchedLoans = data.loans || [];
      setLoans(fetchedLoans);
      const infoRequestedLoan = fetchedLoans.find((l) => l.additionalInfoRequested);
      if (infoRequestedLoan) {
        setSelectedLoanId(infoRequestedLoan.id);
      }
      setLoanRules({
        loanTypes: [],
        emiPenaltyPolicy: {
          gracePeriodDays: 5,
          fixedPenaltyAmount: 500,
          penaltyRatePercentage: 2,
        },
        ...(data.loanRules || {}),
      });
      const firstRule = data.loanRules?.loanTypes?.[0];

      if (firstRule) {
        setForm((current) => ({
          ...current,
          loanType: current.loanType || firstRule.key,
          disbursementAccountNumber:
            current.disbursementAccountNumber ||
            (customerAccounts.length === 1 ? customerAccounts[0]?.accountNumber || "" : ""),
        }));
        setCalculator((current) => ({
          ...current,
          loanType: current.loanType || firstRule.key,
        }));
      }
    }), [customerAccounts]);

  useEffect(() => {
    loadLoans().catch(() => toast.error("Unable to load loan details."));
  }, [loadLoans, toast]);

  const selectedRule =
    loanRules.loanTypes?.find((rule) => rule.key === form.loanType) ||
    loanRules.loanTypes?.[0];
  const calculatorRule =
    loanRules.loanTypes?.find((rule) => rule.key === calculator.loanType) ||
    loanRules.loanTypes?.[0];
  const calculatorInterestRate = Math.max(0, Number(calculatorRule?.annualInterestRate || 0));
  const calculatorMaxAmount = Math.round(Number(calculatorRule?.maxAmount || 0));
  const calculatorAmount = Number(calculator.amount || 0);
  const calculatorTenureMonths = Number(calculator.tenureMonths || 0);
  const normalizedCalculatorTenureMonths = Math.max(1, calculatorTenureMonths || 1);
  const calculatorMonthlyRate = calculatorInterestRate / 12 / 100;
  const calculatorEmi = useMemo(() => {
    if (calculatorAmount <= 0) return 0;
    if (calculatorMonthlyRate <= 0) {
      return Math.round(calculatorAmount / normalizedCalculatorTenureMonths);
    }

    const factor = (1 + calculatorMonthlyRate) ** normalizedCalculatorTenureMonths;
    return Math.round((calculatorAmount * calculatorMonthlyRate * factor) / (factor - 1));
  }, [calculatorAmount, calculatorMonthlyRate, normalizedCalculatorTenureMonths]);
  const calculatorTotalRepayment = calculatorEmi * normalizedCalculatorTenureMonths;
  const calculatorTotalInterest = Math.max(0, calculatorTotalRepayment - calculatorAmount);
  const effectiveInterestRate = Math.max(
    0,
    Number(selectedRule?.annualInterestRate || 0)
  );
  const effectiveMaxAmount = Math.round(Number(selectedRule?.maxAmount || 0));
  const amount = Number(form.amount || 0);
  const tenureMonths = Math.max(1, Number(form.tenureMonths || 1));
  const monthlyRate = effectiveInterestRate / 12 / 100;
  const emiPreview = useMemo(() => {
    if (amount <= 0) return 0;
    if (monthlyRate <= 0) return Math.round(amount / tenureMonths);
    const factor = (1 + monthlyRate) ** tenureMonths;
    return Math.round((amount * monthlyRate * factor) / (factor - 1));
  }, [amount, monthlyRate, tenureMonths]);
  const totalRepayment = emiPreview * tenureMonths;
  const totalInterest = Math.max(0, totalRepayment - amount);
  const activeLoans = loans.filter((loan) => ["approved", "disbursed"].includes(loan.status));
  const pendingLoans = loans.filter((loan) => ["submitted", "under_review"].includes(loan.status));
  const selectedLoan = loans.find((loan) => loan.id === selectedLoanId);
  const effectivePaymentAccountNumber =
    selectedPaymentAccountNumber ||
    selectedLoan?.disbursementAccountNumber ||
    customerAccounts[0]?.accountNumber ||
    "";
  const selectedPaymentAccount =
    customerAccounts.find((account) => account.accountNumber === effectivePaymentAccountNumber) ||
    customerAccounts[0];
  const summaryLoan = selectedLoan || activeLoans[0] || loans[0];
  const selectedSupportingFields = supportingDetailFieldsByLoanType[form.loanType] || [];
  const isEducationLoan = form.loanType === "education";
  const isStudentEducationLoan = isEducationLoan && form.employmentType === "student";
  const incomeFieldLabel = isStudentEducationLoan ? "Co-applicant Monthly Income" : "Monthly Income";
  const liabilitiesFieldLabel = isStudentEducationLoan
    ? "Co-applicant Monthly Liabilities"
    : "Existing Monthly Liabilities";
  const nextEmi =
    summaryLoan?.amortizationSchedule?.find((row) =>
      ["pending", "missed", "overdue"].includes(row.status)
    ) ||
    summaryLoan?.amortizationSchedule?.[0];
  const selectedLoanNextScheduledEmi = selectedLoan?.amortizationSchedule?.find(
    (row) => !["paid", "foreclosed"].includes(row.status)
  );
  const selectedLoanNextPayableEmi = isEmiPayableNow(selectedLoanNextScheduledEmi)
    ? selectedLoanNextScheduledEmi
    : null;
  const selectedLoanForeclosureQuote = selectedLoan?.foreclosureQuote || {};
  const selectedLoanDocuments = selectedLoan
    ? [
        {
          key: "sanction",
          title: "Sanction Letter",
          fileName: selectedLoan.sanctionLetter?.fileName || "Loan sanction letter",
          fileUrl: selectedLoan.sanctionLetter?.fileUrl,
          status: selectedLoan.sanctionLetter?.status || "generated",
          generatedAt: selectedLoan.sanctionLetter?.generatedAt,
          fallbackDate: "approval",
        },
        {
          key: "agreement",
          title: "Loan Agreement",
          fileName: selectedLoan.loanAgreement?.fileName || "Loan agreement",
          fileUrl: selectedLoan.loanAgreement?.fileUrl,
          status: selectedLoan.loanAgreement?.status || "generated",
          generatedAt: selectedLoan.loanAgreement?.generatedAt,
          fallbackDate: "sanction",
        },
        {
          key: "repayment",
          title: "Repayment Schedule",
          fileName: selectedLoan.repaymentScheduleDocument?.fileName || "Repayment schedule",
          fileUrl: selectedLoan.repaymentScheduleDocument?.fileUrl,
          status: selectedLoan.repaymentScheduleDocument?.status || "generated",
          generatedAt: selectedLoan.repaymentScheduleDocument?.generatedAt,
          fallbackDate: "disbursal",
        },
      ].filter((document) => document.fileUrl)
    : [];
  const selectedLoanAmortizationRows = selectedLoan?.amortizationSchedule || emptyRows;
  const amortizationPagination = usePaginatedRows(selectedLoanAmortizationRows);
  const canManageRepayment = selectedLoan?.status === "disbursed";
  const isApprovedAwaitingDisbursal = selectedLoan?.status === "approved";

  const selectedLoanNextStep = selectedLoan
    ? doesLoanNeedInfo(selectedLoan)
      ? getLoanManagerNote(selectedLoan)
      : selectedLoan.status === "rejected"
        ? selectedLoan.rejectionReason || "Application was rejected after review."
        : selectedLoan.status === "submitted"
          ? "Next step: manager review will begin."
          : selectedLoan.status === "under_review"
            ? "Next step: manager decision is pending."
            : selectedLoan.status === "approved"
              ? "Next step: manager disbursal is pending."
              : selectedLoan.status === "disbursed" && selectedLoanNextPayableEmi
                ? `Next step: pay EMI ${selectedLoanNextPayableEmi.emiNumber} for ${formatCurrency(selectedLoanNextPayableEmi.emiAmount)}.`
                : selectedLoan.status === "disbursed" && selectedLoanNextScheduledEmi
                  ? `Next EMI ${selectedLoanNextScheduledEmi.emiNumber} is scheduled for ${formatDate(selectedLoanNextScheduledEmi.dueDate)}.`
                : selectedLoan.status === "closed"
                  ? "Loan is closed. No further customer action is required."
                  : "Track the latest status and documents here."
    : "";

  const outstandingExposure = selectedLoan ? getLoanOutstandingExposure(selectedLoan) : 0;
  const nextOpenEmi = selectedLoan ? getLoanNextOpenEmi(selectedLoan) : null;
  const scoreTone = selectedLoan ? getLoanScoreTone(selectedLoan.eligibilityScore) : {};

  const summaryCards = selectedLoan ? [
    {
      label: "Sanctioned Amount",
      value: formatCurrency(selectedLoan.amount),
      helper: `${selectedLoan.tenureMonths || 0} months / ${selectedLoan.annualInterestRate || 0}% p.a.`,
      tone: "border-blue-100 bg-gradient-to-br from-blue-50/50 to-white text-blue-800 shadow-sm",
      icon: BadgeIndianRupee,
      iconColor: "text-blue-600",
    },
    {
      label: "Outstanding Exposure",
      value: formatCurrency(outstandingExposure),
      helper: `${selectedLoan.remainingTenureMonths ?? 0} EMI(s) remaining`,
      tone: "border-amber-100 bg-gradient-to-br from-amber-50/50 to-white text-amber-800 shadow-sm",
      icon: WalletCards,
      iconColor: "text-amber-600",
    },
    {
      label: "Next EMI Due",
      value: nextOpenEmi?.dueDate ? new Date(nextOpenEmi.dueDate).toLocaleDateString() : "Not set",
      helper: nextOpenEmi?.emiAmount ? formatCurrency(nextOpenEmi.emiAmount) : "No open EMI row",
      tone: "border-emerald-100 bg-gradient-to-br from-emerald-50/50 to-white text-emerald-800 shadow-sm",
      icon: CalendarClock,
      iconColor: "text-emerald-600",
    },
    {
      label: "Eligibility Score",
      value: `${selectedLoan.eligibilityScore || 0}/100`,
      helper: selectedLoan.eligibilityRecommendation || (selectedLoan.eligibilityScore >= 65 ? "Highly eligible" : "Provisional eligibility"),
      tone: `border-slate-200 bg-gradient-to-br ${scoreTone.bg}/30 to-white ${scoreTone.text} shadow-sm`,
      icon: Gauge,
      iconColor: scoreTone.text,
    },
  ] : [];

  const sanction = selectedLoan?.sanctionLetter || {};
  const agreement = selectedLoan?.loanAgreement || {};
  const repaymentSchedule = selectedLoan?.repaymentScheduleDocument || {};
  const readyDocumentCount = [
    sanction.fileUrl,
    agreement.fileUrl,
    repaymentSchedule.fileUrl,
  ].filter(Boolean).length;

  const profileDetails = selectedLoan ? [
    { label: "Loan Product", value: selectedLoan.loanTypeLabel },
    { label: "Sanctioned Amount", value: formatCurrency(selectedLoan.amount) },
    { label: "Interest Rate", value: `${selectedLoan.annualInterestRate || 0}% p.a.` },
    { label: "Installment (EMI)", value: formatCurrency(selectedLoan.emiAmount) },
    { label: "Total Debt Obligation", value: formatCurrency(selectedLoan.totalRepayment) },
    { label: "Outstanding Principal", value: formatCurrency(selectedLoan.outstandingPrincipal ?? 0) },
    { label: "Disbursement Account", value: selectedLoan.disbursementAccountNumber ? maskAccountNumber(selectedLoan.disbursementAccountNumber) : "Not set" },
    { label: "Classification", value: selectedLoan.customerClassification ? String(selectedLoan.customerClassification).replaceAll("_", " ").toUpperCase() : "not recorded" },
  ] : [];

  const lifecycleDetails = selectedLoan ? [
    { label: "Underwriter / Reviewer", value: selectedLoan.reviewedBy || "Not recorded" },
    { label: "Reviewed Date", value: formatDateTime(selectedLoan.reviewedAt) },
    { label: "Disbursal Date", value: selectedLoan.disbursedAt ? formatDateTime(selectedLoan.disbursedAt) : "Not disbursed" },
    { label: "Closed Date", value: selectedLoan.closedAt ? formatDateTime(selectedLoan.closedAt) : "Not closed" },
    { label: "Generated Documents", value: `${readyDocumentCount}/3 generated` },
  ] : [];

  const selectedLoanTabs = selectedLoan
    ? [
        { key: "overview", label: "Overview" },
        { key: "submitted_docs", label: `Supporting Documents (${(selectedLoan.documents || []).length})` },
        ...(selectedLoanDocuments.length > 0
          ? [{ key: "documents", label: `Documents (${selectedLoanDocuments.length})` }]
          : []),
        ...(["approved", "disbursed", "closed"].includes(selectedLoan.status)
          ? [{ key: "repayment", label: "Repayment" }]
          : []),
        ...(["approved", "disbursed", "closed"].includes(selectedLoan.status) &&
        selectedLoanAmortizationRows.length > 0
          ? [{ key: "schedule", label: "Schedule" }]
          : []),
      ]
    : [];
  const loanPageTabs = [
    { key: "apply", label: "Apply Loan", count: pendingLoans.length },
    { key: "calculator", label: "EMI Calculator" },
    { key: "loans", label: "My Loans", count: loans.length },
  ];
  const partPaymentPolicy = loanRules.partPaymentPolicy || {
    enabled: true,
    minimumAmount: 1000,
    minimumPrincipalPercentage: 1,
    lockInMonths: 0,
    chargePercentage: 0,
  };
  const emiPenaltyPolicy = {
    gracePeriodDays: 5,
    fixedPenaltyAmount: 500,
    penaltyRatePercentage: 2,
    ...(loanRules.emiPenaltyPolicy || {}),
  };
  const emiPenaltyText = `after a ${emiPenaltyPolicy.gracePeriodDays}-day grace period: higher of ${formatCurrency(emiPenaltyPolicy.fixedPenaltyAmount)} or ${emiPenaltyPolicy.penaltyRatePercentage}% of the EMI`;
  const selectedOutstandingPrincipal = Number(
    selectedLoan?.outstandingPrincipal ?? selectedLoan?.amount ?? 0
  );
  const minimumPartPayment = Math.max(
    Number(partPaymentPolicy.minimumAmount || 0),
    Math.ceil(
      selectedOutstandingPrincipal *
        Number(partPaymentPolicy.minimumPrincipalPercentage || 0) /
        100
    )
  );
  const partPaymentPreviewAmount = Number(partPaymentAmount || 0);
  const maxPartPaymentBeforeForeclosure = Math.floor(selectedOutstandingPrincipal * 0.9) - 1;
  const partPaymentCharge = Math.round(
    partPaymentPreviewAmount * Number(partPaymentPolicy.chargePercentage || 0) / 100
  );
  const partPaymentTotalDebit = partPaymentPreviewAmount + partPaymentCharge;
  const partPaymentLockEndsAt = selectedLoan?.disbursedAt
    ? new Date(new Date(selectedLoan.disbursedAt).setMonth(
      new Date(selectedLoan.disbursedAt).getMonth() + Number(partPaymentPolicy.lockInMonths || 0)
    ))
    : null;
  const isPartPaymentLocked = Boolean(
    partPaymentLockEndsAt && partPaymentLockEndsAt > new Date()
  );

  const validateLoanCalculator = () => {
    const errors = {};
    const numericAmount = Number(calculator.amount || 0);
    const numericTenure = Number(calculator.tenureMonths || 0);
    const minimumAmount = Number(calculatorRule?.minAmount || 1);
    const minimumTenure = Number(calculatorRule?.minTenureMonths || 1);
    const maximumTenure = Number(calculatorRule?.maxTenureMonths || 0);

    if (!calculatorRule) {
      errors.loanType = "Select a valid loan type.";
    }

    if (!Number.isFinite(numericAmount) || numericAmount < minimumAmount) {
      errors.amount = `Minimum amount is ${formatCurrency(minimumAmount)}.`;
    } else if (calculatorMaxAmount && numericAmount > calculatorMaxAmount) {
      errors.amount = `Maximum amount is ${formatCurrency(calculatorMaxAmount)} for your classification.`;
    }

    if (!Number.isFinite(numericTenure) || numericTenure < minimumTenure) {
      errors.tenureMonths = `Minimum tenure is ${minimumTenure} months.`;
    } else if (maximumTenure && numericTenure > maximumTenure) {
      errors.tenureMonths = `Maximum tenure is ${calculatorRule?.maxTenureMonths} months.`;
    }

    return errors;
  };

  const calculatorValidationErrors = validateLoanCalculator();
  const hasCalculatorValidationErrors = Object.keys(calculatorValidationErrors).length > 0;

  const validateLoanForm = () => {
    const errors = {};
    const numericAmount = Number(form.amount || 0);
    const numericTenure = Number(form.tenureMonths || 0);
    const numericMonthlyIncome = Number(form.monthlyIncome || 0);
    const numericLiabilities = Number(form.existingMonthlyLiabilities || 0);
    const numericEmploymentDuration = Number(form.employmentDurationMonths || 0);
    const purpose = form.purpose.trim();
    const selectedAccount = hasMultipleCustomerAccounts
      ? form.disbursementAccountNumber
      : form.disbursementAccountNumber || customerAccounts[0]?.accountNumber || "";
    const minimumEmploymentDurationByType = {
      salaried: 6,
      "self-employed": 12,
      business: 12,
    };
    const requiredEmploymentDuration =
      minimumEmploymentDurationByType[form.employmentType] || 0;

    if (!selectedRule) {
      errors.loanType = "Select a valid loan type.";
    }

    if (form.loanType === "education" && form.employmentType !== "student") {
      errors.employmentType = "Education loans are available only under the Student category.";
    }

    if (numericAmount < Number(selectedRule?.minAmount || 1)) {
      errors.amount = `Minimum amount is ${formatCurrency(selectedRule?.minAmount || 1)}.`;
    } else if (effectiveMaxAmount && numericAmount > effectiveMaxAmount) {
      errors.amount = `Maximum amount is ${formatCurrency(effectiveMaxAmount)} for your classification.`;
    }

    if (numericTenure < Number(selectedRule?.minTenureMonths || 1)) {
      errors.tenureMonths = `Minimum tenure is ${selectedRule?.minTenureMonths || 1} months.`;
    } else if (numericTenure > Number(selectedRule?.maxTenureMonths || 0)) {
      errors.tenureMonths = `Maximum tenure is ${selectedRule?.maxTenureMonths} months.`;
    }

    if (numericMonthlyIncome <= 0) {
      errors.monthlyIncome = `${incomeFieldLabel} must be greater than zero.`;
    }

    if (numericLiabilities < 0) {
      errors.existingMonthlyLiabilities = "Existing liabilities cannot be negative.";
    }

    if (requiredEmploymentDuration > 0 && numericEmploymentDuration <= 0) {
      errors.employmentDurationMonths = "Employment duration is required for this employment type.";
    } else if (
      requiredEmploymentDuration > 0 &&
      numericEmploymentDuration < requiredEmploymentDuration
    ) {
      errors.employmentDurationMonths = `Minimum employment duration is ${requiredEmploymentDuration} months.`;
    }

    if (numericMonthlyIncome > 0 && emiPreview > numericMonthlyIncome * 0.5) {
      const emiRatio = Math.round((emiPreview / numericMonthlyIncome) * 100);
      errors.emiPreview = `Estimated EMI is ${emiRatio}% of ${incomeFieldLabel.toLowerCase()}; the allowed maximum is 50%.`;
    }

    if (
      numericMonthlyIncome > 0 &&
      numericLiabilities >= 0 &&
      numericLiabilities + emiPreview > numericMonthlyIncome * 0.6
    ) {
      const obligationRatio = Math.round(((numericLiabilities + emiPreview) / numericMonthlyIncome) * 100);
      errors.totalObligations = `Total monthly obligations are ${obligationRatio}% of ${incomeFieldLabel.toLowerCase()}; the allowed maximum is 60%.`;
    }

    if (!selectedAccount) {
      errors.disbursementAccountNumber = "Select the account where the loan amount should be credited.";
    }

    if (purpose.length < 20) {
      errors.purpose = "Purpose must be at least 20 characters.";
    }

    if (form.loanType === "education") {
      const admissionStatus = supportingDetails.education?.admissionStatus || "";

      educationRequiredDetailFields.forEach((field) => {
        if (!String(supportingDetails.education?.[field] || "").trim()) {
          errors[`supportingDetails.${field}`] = "This education detail is required.";
        }
      });

      if (admissionStatus && !admissionStatusOptions.includes(admissionStatus)) {
        errors["supportingDetails.admissionStatus"] = "Select a valid admission status.";
      }
    }

    if (!documents.some((document) => document.documentType === "Bank Statement")) {
      errors.documents = "Bank Statement is mandatory for loan review.";
    } else if (
      form.employmentType === "student" &&
      !documents.some((document) => document.documentType === "Co-applicant Income Proof")
    ) {
      errors.documents = "Co-applicant income proof is required when employment type is Student.";
    }

    if (!form.applicationRulesAccepted) {
      errors.applicationRulesAccepted = "Please accept the loan application rules before submitting.";
    }

    return errors;
  };

  const validationErrors = validateLoanForm();
  const visibleErrors = Object.fromEntries(
    Object.entries(validationErrors).filter(
      ([field]) =>
        submitAttempted ||
        touchedFields[field] ||
        (field === "documents" && form.employmentType === "student") ||
        (field === "disbursementAccountNumber" && customerAccounts.length === 0) ||
        (field === "emiPreview" &&
          (touchedFields.amount || touchedFields.tenureMonths || touchedFields.monthlyIncome)) ||
        (field === "totalObligations" &&
          (touchedFields.amount ||
            touchedFields.tenureMonths ||
            touchedFields.monthlyIncome ||
            touchedFields.existingMonthlyLiabilities))
    )
  );

  const getStep1Errors = () => {
    const all = validateLoanForm();
    const res = {};
    const step1Keys = [
      "loanType",
      "amount",
      "tenureMonths",
      "monthlyIncome",
      "existingMonthlyLiabilities",
      "employmentType",
      "employmentDurationMonths",
      "disbursementAccountNumber",
      "emiPreview",
      "totalObligations",
    ];
    step1Keys.forEach((key) => {
      if (all[key]) res[key] = all[key];
    });
    return res;
  };

  const getStep2Errors = () => {
    const all = validateLoanForm();
    const res = {};
    if (all.purpose) res.purpose = all.purpose;
    Object.keys(all).forEach((key) => {
      if (key.startsWith("supportingDetails.")) {
        res[key] = all[key];
      }
    });
    return res;
  };

  const getStep3Errors = () => {
    const all = validateLoanForm();
    const res = {};
    if (all.documents) res.documents = all.documents;
    return res;
  };

  const handleNextFromStep1 = (e) => {
    e?.preventDefault();
    setSubmitAttempted(true);
    const errs = getStep1Errors();
    if (Object.keys(errs).length > 0) {
      toast.warning("Please fix the highlighted financial details before continuing.");
      return;
    }
    setApplyStep(2);
  };

  const handleNextFromStep2 = (e) => {
    e?.preventDefault();
    const errs = getStep2Errors();
    if (Object.keys(errs).length > 0) {
      toast.warning("Please provide loan purpose and required details before continuing.");
      return;
    }
    setApplyStep(3);
  };

  const handleNextFromStep3 = (e) => {
    e?.preventDefault();
    const errs = getStep3Errors();
    if (Object.keys(errs).length > 0) {
      toast.warning(errs.documents || "Please upload mandatory documents before continuing.");
      return;
    }
    setApplyStep(4);
  };

  const updateForm = (field, value) => {
    setForm((current) => {
      if (field === "loanType") {
        const nextForm = { ...current, loanType: value };

        if (value === "education") {
          nextForm.employmentType = "student";
          nextForm.employmentDurationMonths = "";
        } else if (current.loanType === "education" && current.employmentType === "student") {
          nextForm.employmentType = "salaried";
        }

        return nextForm;
      }

      return { ...current, [field]: value };
    });
    setTouchedFields((current) => ({
      ...current,
      [field]: true,
      ...(field === "amount" || field === "tenureMonths" || field === "monthlyIncome"
        ? { emiPreview: true }
        : {}),
      ...(field === "amount" ||
      field === "tenureMonths" ||
      field === "monthlyIncome" ||
      field === "existingMonthlyLiabilities"
        ? { totalObligations: true }
        : {}),
      ...(field === "employmentType" ? { documents: true } : {}),
    }));

    if (field === "loanType") {
      setDocuments([]);
      setSubmitAttempted(false);
      setTouchedFields({ loanType: true });
    }
  };

  const updateSupportingDetail = (field, value) => {
    setSupportingDetails((current) => ({
      ...current,
      [form.loanType]: {
        ...(current[form.loanType] || {}),
        [field]: value,
      },
    }));
    setTouchedFields((current) => ({ ...current, [`supportingDetails.${field}`]: true }));
  };

  const updateCalculator = (field, value) => {
    setCalculator((current) => ({ ...current, [field]: value }));
  };

  const applyCalculatorToApplication = () => {
    if (hasCalculatorValidationErrors) {
      toast.warning(Object.values(calculatorValidationErrors)[0]);
      return;
    }

    const loanTypeChanged = form.loanType !== calculator.loanType;

    setForm((current) => ({
      ...current,
      loanType: calculator.loanType,
      amount: calculator.amount,
      tenureMonths: calculator.tenureMonths,
      ...(calculator.loanType === "education"
        ? { employmentType: "student", employmentDurationMonths: "" }
        : current.loanType === "education" && current.employmentType === "student"
          ? { employmentType: "salaried" }
          : {}),
    }));
    setIsCalculatorAppliedToForm(true);
    setTouchedFields((current) => ({
      ...current,
      loanType: true,
      amount: true,
      tenureMonths: true,
      emiPreview: true,
      totalObligations: true,
    }));
    setActiveLoanPageTab("apply");

    if (loanTypeChanged) {
      setDocuments([]);
      setSubmitAttempted(false);
    }
  };

  const addDocument = (documentType, file) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const hasAllowedExtension = allowedDocumentExtensions.some((extension) =>
      lowerName.endsWith(extension)
    );

    if (!allowedDocumentMimeTypes.includes(file.type) && !hasAllowedExtension) {
      toast.warning("Upload only PDF, PNG, JPG, or JPEG files.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.warning("Upload files up to 2 MB for this version.");
      return;
    }

    setDocuments((current) => [
      ...current.filter((document) => document.documentType !== documentType),
      {
        documentType,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        file,
      },
    ]);
    setTouchedFields((current) => ({ ...current, documents: true }));
  };

  const removeDocument = (documentType) => {
    setDocuments((current) =>
      current.filter((document) => document.documentType !== documentType)
    );
    setTouchedFields((current) => ({ ...current, documents: true }));
  };

  const downloadLoanDocument = async (document) => {
    if (!document?.fileUrl) {
      toast.warning("Document file is not available yet.");
      return;
    }

    setDownloadingDocumentKey(document.key);

    try {
      const response = await fetch(getUploadUrl(document.fileUrl));

      if (!response.ok) {
        throw new Error("Unable to download document");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");

      link.href = url;
      link.download = document.fileName || `${document.title}.pdf`;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`${document.title} downloaded.`);
    } catch {
      toast.error("Unable to download document. Please try again.");
    } finally {
      setDownloadingDocumentKey("");
    }
  };

  const uploadLoanDocumentDirectly = async (document) => {
    const { data: target } = await api.post("/loans/document-upload-target", {
      documentType: document.documentType,
      fileName: document.fileName,
      mimeType: document.mimeType,
      size: document.size,
    });

    if (target?.directUpload === false) return null;

    if (target.provider === "cloudinary") {
      const cloudinaryPayload = new FormData();

      Object.entries(target.fields || {}).forEach(([key, value]) => {
        cloudinaryPayload.append(key, value);
      });
      cloudinaryPayload.append("file", document.file);

      const response = await fetch(target.uploadUrl, {
        method: target.method || "POST",
        body: cloudinaryPayload,
      });

      if (!response.ok) {
        throw new Error("Unable to upload document");
      }

      const result = await response.json();

      return {
        documentType: document.documentType,
        fileName: document.fileName,
        mimeType: document.mimeType,
        size: document.size,
        fileUrl: result.secure_url || result.url || "",
        storedFileName: result.public_id || "",
      };
    }

    if (target.provider === "s3") {
      const response = await fetch(target.uploadUrl, {
        method: target.method || "PUT",
        headers: target.headers || { "Content-Type": document.mimeType },
        body: document.file,
      });

      if (!response.ok) {
        throw new Error("Unable to upload document");
      }

      return {
        documentType: document.documentType,
        fileName: document.fileName,
        mimeType: document.mimeType,
        size: document.size,
        fileUrl: target.result?.fileUrl || "",
        storedFileName: target.result?.storedFileName || "",
      };
    }

    return null;
  };

  const handleResubmitDocument = async (doc, file) => {
    if (!file) return;

    const MAX_LOAN_DOCUMENT_SIZE = 2 * 1024 * 1024;
    const ALLOWED_LOAN_DOCUMENT_MIME_TYPES = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
    ]);

    if (!ALLOWED_LOAN_DOCUMENT_MIME_TYPES.has(file.type)) {
      toast.error("Upload only PDF, JPG, or PNG documents.");
      return;
    }

    if (file.size > MAX_LOAN_DOCUMENT_SIZE) {
      toast.error("File size cannot exceed 2 MB.");
      return;
    }

    const toastId = toast.loading(`Uploading replacement for ${doc.documentType}...`);

    try {
      const uploadedDoc = await uploadLoanDocumentDirectly({
        documentType: doc.documentType,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        file: file,
      });

      if (!uploadedDoc) {
        throw new Error("Direct upload failed.");
      }

      const { data } = await api.patch(`/loans/${selectedLoanId}/documents/${doc.id || doc._id}/resubmit`, {
        fileName: uploadedDoc.fileName,
        fileUrl: uploadedDoc.fileUrl,
        storedFileName: uploadedDoc.storedFileName,
        mimeType: uploadedDoc.mimeType,
        size: uploadedDoc.size,
      });

      toast.dismissToast(toastId);
      toast.success(data.message || "Document resubmitted successfully.");
      
      await loadLoans();
    } catch (error) {
      toast.dismissToast(toastId);
      console.error("Document resubmission failed:", error);
      toast.error(error.response?.data?.message || error.message || "Failed to upload replacement document. Please try again.");
    }
  };

  const handleUploadNewDocument = async (file) => {
    if (!file) return;

    const MAX_LOAN_DOCUMENT_SIZE = 2 * 1024 * 1024;
    const ALLOWED_LOAN_DOCUMENT_MIME_TYPES = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
    ]);

    if (!ALLOWED_LOAN_DOCUMENT_MIME_TYPES.has(file.type)) {
      toast.error("Upload only PDF, JPG, or PNG documents.");
      return;
    }

    if (file.size > MAX_LOAN_DOCUMENT_SIZE) {
      toast.error("File size cannot exceed 2 MB.");
      return;
    }

    const toastId = toast.loading(`Uploading additional document ${newDocType}...`);

    try {
      const uploadedDoc = await uploadLoanDocumentDirectly({
        documentType: newDocType,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        file: file,
      });

      if (!uploadedDoc) {
        throw new Error("Direct upload failed.");
      }

      const { data } = await api.post(`/loans/${selectedLoanId}/documents`, {
        documentType: newDocType,
        fileName: uploadedDoc.fileName,
        fileUrl: uploadedDoc.fileUrl,
        storedFileName: uploadedDoc.storedFileName,
        mimeType: uploadedDoc.mimeType,
        size: uploadedDoc.size,
      });

      toast.dismissToast(toastId);
      toast.success(data.message || "Additional document uploaded successfully.");
      
      await loadLoans();
    } catch (error) {
      toast.dismissToast(toastId);
      console.error("Additional document upload failed:", error);
      toast.error(error.response?.data?.message || error.message || "Failed to upload document. Please try again.");
    }
  };

  const handleSubmitReply = async () => {
    if (!customerReply.trim()) {
      toast.error("Please enter a response message.");
      return;
    }

    const toastId = toast.loading("Sending response to manager...");

    try {
      const { data } = await api.patch(`/loans/${selectedLoanId}/reply`, {
        customerReply,
      });

      toast.dismissToast(toastId);
      toast.success(data.message || "Clarification response sent successfully.");
      setCustomerReply("");
      await loadLoans();
    } catch (error) {
      toast.dismissToast(toastId);
      console.error("Clarification response failed:", error);
      toast.error(error.response?.data?.message || error.message || "Failed to send response. Please try again.");
    }
  };

  const submitLoan = async (event) => {
    event.preventDefault();
    setSubmitAttempted(true);
    const validationErrors = validateLoanForm();

    if (Object.keys(validationErrors).length > 0) {
      toast.warning("Please fix the highlighted loan application details.");
      return;
    }

    setIsSubmitting(true);

    try {
      const basePayload = {
        ...form,
        amount: Number(form.amount),
        tenureMonths: Number(form.tenureMonths),
        monthlyIncome: Number(form.monthlyIncome),
        existingMonthlyLiabilities: Number(form.existingMonthlyLiabilities),
        employmentDurationMonths: Number(form.employmentDurationMonths),
        idempotencyKey: loanActionIdempotencyKeys.current.application,
        disbursementAccountNumber:
          form.disbursementAccountNumber || customerAccounts[0]?.accountNumber,
        supportingDetails: JSON.stringify(supportingDetails[form.loanType] || {}),
      };
      const directUploadedDocuments = [];

      for (const document of documents) {
        const uploadedDocument = await uploadLoanDocumentDirectly(document);

        if (!uploadedDocument) {
          throw new Error(`Unable to upload ${document.documentType || "document"}`);
        }

        directUploadedDocuments.push(uploadedDocument);
      }

      const { data } = await api.post("/loans", {
        ...basePayload,
        documentTypes: directUploadedDocuments.map((document) => document.documentType),
        documents: directUploadedDocuments,
      });

      toast.success(data.message || "Loan application submitted.");
      showEmailDeliveryToast(toast, data.email, "Loan application email sent to your registered email.");
      setForm(initialForm);
      setIsCalculatorAppliedToForm(false);
      setSupportingDetails(initialSupportingDetails);
      setDocuments([]);
      setTouchedFields({});
      setSubmitAttempted(false);
      loanActionIdempotencyKeys.current.application = createLoanIdempotencyKey();
      await loadLoans();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Unable to reach the banking service. Please try again shortly."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const payNextEmi = async () => {
    if (!selectedLoan || !selectedLoanNextPayableEmi) {
      toast.warning("The next scheduled EMI is not due yet.");
      return;
    }
    if (loanActionLocks.current.emi) return;

    loanActionLocks.current.emi = true;
    setPayingEmiNumber(selectedLoanNextPayableEmi.emiNumber);

    try {
      const { data } = await api.patch(
        `/loans/${selectedLoan.id}/emis/${selectedLoanNextPayableEmi.emiNumber}/pay`,
        {
          paymentAccountNumber:
            selectedPaymentAccount?.accountNumber || selectedLoan.disbursementAccountNumber,
          idempotencyKey: loanActionIdempotencyKeys.current.emi,
        }
      );

      setLoans((current) =>
        current.map((loan) => (loan.id === data.loan.id ? data.loan : loan))
      );
      setSelectedLoanId(data.loan.id);
      loanActionIdempotencyKeys.current.emi = createLoanIdempotencyKey();
      toast.success(data.message || "EMI paid successfully.");
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to pay EMI.");
    } finally {
      loanActionLocks.current.emi = false;
      setPayingEmiNumber(null);
    }
  };

  const postPartPayment = async () => {
    if (!selectedLoan) return;
    if (loanActionLocks.current.partPayment) return;
    const amount = Number(partPaymentAmount || 0);

    if (amount <= 0) {
      toast.warning("Enter a valid part-payment amount.");
      return;
    }
    if (partPaymentPolicy.enabled === false) {
      toast.warning("Part-payment is currently disabled by bank policy.");
      return;
    }
    if (isPartPaymentLocked) {
      toast.warning(`Part-payment is available after ${partPaymentLockEndsAt.toLocaleDateString()}.`);
      return;
    }
    if (amount < minimumPartPayment) {
      toast.warning(`Minimum part-payment is ${formatCurrency(minimumPartPayment)}.`);
      return;
    }
    if (amount >= selectedOutstandingPrincipal) {
      toast.warning("Use foreclosure to clear the full outstanding principal.");
      return;
    }
    if (amount > maxPartPaymentBeforeForeclosure) {
      toast.warning(
        `Use foreclosure when paying ${formatCurrency(Math.ceil(selectedOutstandingPrincipal * 0.9))} or more toward principal.`
      );
      return;
    }

    loanActionLocks.current.partPayment = true;
    setIsPostingPartPayment(true);

    try {
      const { data } = await api.post(`/loans/${selectedLoan.id}/part-payments`, {
        amount,
        repaymentImpact: partPaymentImpact,
        paymentAccountNumber:
          selectedPaymentAccount?.accountNumber || selectedLoan.disbursementAccountNumber,
        idempotencyKey: loanActionIdempotencyKeys.current.partPayment,
      });

      setLoans((current) =>
        current.map((loan) => (loan.id === data.loan.id ? data.loan : loan))
      );
      setSelectedLoanId(data.loan.id);
      setPartPaymentAmount("");
      loanActionIdempotencyKeys.current.partPayment = createLoanIdempotencyKey();
      toast.success(data.message || "Part-payment posted successfully.");
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to post part-payment.");
    } finally {
      loanActionLocks.current.partPayment = false;
      setIsPostingPartPayment(false);
    }
  };

  const forecloseSelectedLoan = async () => {
    if (!selectedLoan) return;
    if (loanActionLocks.current.foreclosure) return;

    loanActionLocks.current.foreclosure = true;
    setIsForeclosing(true);

    try {
      const { data } = await api.post(`/loans/${selectedLoan.id}/foreclose`, {
        paymentAccountNumber:
          selectedPaymentAccount?.accountNumber || selectedLoan.disbursementAccountNumber,
        idempotencyKey: loanActionIdempotencyKeys.current.foreclosure,
      });

      setLoans((current) =>
        current.map((loan) => (loan.id === data.loan.id ? data.loan : loan))
      );
      setSelectedLoanId(data.loan.id);
      loanActionIdempotencyKeys.current.foreclosure = createLoanIdempotencyKey();
      toast.success(data.message || "Loan foreclosed successfully.");
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to foreclose loan.");
    } finally {
      loanActionLocks.current.foreclosure = false;
      setIsForeclosing(false);
    }
  };

  return (
    <DashboardLayout>
      <PageContent>
        <PageHeader
          eyebrow="Loan Management"
          title="Loans"
          subtitle="Apply for a loan, review affordability, and track application and EMI status."
        >
          <span className={`badge-pill capitalize ${getTierTone(user?.classification).badge}`}>
            {user?.classification || "Customer"} classification
          </span>
        </PageHeader>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-2">
          <LoanMetricCard
            label="Active Loans"
            value={activeLoans.length}
            helper="Approved or disbursed loans"
            icon={Landmark}
            tone="blue"
          />
          <LoanMetricCard
            label="Pending Applications"
            value={pendingLoans.length}
            helper="Awaiting manager review"
            icon={ClipboardList}
            tone={pendingLoans.length ? "amber" : "emerald"}
          />
          <LoanMetricCard
            label="Outstanding Balance"
            value={formatCurrency(
              activeLoans.reduce(
                (sum, loan) => sum + Number(loan.outstandingPrincipal ?? loan.amount ?? 0),
                0
              )
            )}
            helper="Live active principal"
            icon={WalletCards}
            tone="emerald"
          />
          <LoanMetricCard
            label="Next EMI"
            value={nextEmi ? formatCurrency(nextEmi.emiAmount) : "Not scheduled"}
            helper={nextEmi ? "Next pending installment" : "No EMI currently due"}
            icon={ReceiptText}
            tone={nextEmi ? "red" : "slate"}
          />
        </div>

        <div className="overflow-x-auto rounded-2xl border border-bank-card-border bg-white p-3 shadow-sm">
          <div className="flex min-w-max gap-2">
            {loanPageTabs.map((tab) => {
              const isActive = activeLoanPageTab === tab.key;

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveLoanPageTab(tab.key)}
                  className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? "bg-bank-sidebar text-white shadow-sm hover:bg-bank-sidebar-hover"
                      : "text-slate-600 hover:bg-bank-surface hover:text-bank-eyebrow"
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                        isActive ? "bg-white/20 text-white" : "bg-bank-surface text-slate-500"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <section className="grid grid-cols-1 gap-6">
          {activeLoanPageTab === "calculator" && (
          <SectionCard
            title="EMI Calculator"
            subtitle="Estimate repayment before starting a loan application."
            icon={Calculator}
          >
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-bank-card-border bg-white p-5 shadow-sm sm:grid-cols-2">
                <label className="label-field sm:col-span-2">
                  <span>Loan Type</span>
                  <select
                    value={calculator.loanType}
                    onChange={(event) => updateCalculator("loanType", event.target.value)}
                    className="input-field"
                  >
                    {(loanRules.loanTypes || []).map((rule) => (
                      <option key={rule.key} value={rule.key}>
                        {rule.label}
                      </option>
                    ))}
                  </select>
                  {calculatorValidationErrors.loanType && (
                    <span className="mt-1 text-xs font-semibold text-red-600">
                      {calculatorValidationErrors.loanType}
                    </span>
                  )}
                </label>
                <label className="label-field">
                  <span>Loan Amount</span>
                  <input
                    type="number"
                    min={calculatorRule?.minAmount || 1}
                    max={calculatorMaxAmount || calculatorRule?.maxAmount || undefined}
                    value={calculator.amount}
                    onChange={(event) => updateCalculator("amount", event.target.value)}
                    className="input-field"
                  />
                  <span className="mt-1 text-xs font-semibold text-slate-500">
                    {formatCurrency(calculatorRule?.minAmount || 0)} to{" "}
                    {formatCurrency(calculatorMaxAmount || calculatorRule?.maxAmount || 0)}
                  </span>
                  {calculatorValidationErrors.amount && (
                    <span className="mt-1 text-xs font-semibold text-red-600">
                      {calculatorValidationErrors.amount}
                    </span>
                  )}
                </label>
                <label className="label-field">
                  <span>Tenure</span>
                  <input
                    type="number"
                    min={calculatorRule?.minTenureMonths || 1}
                    max={calculatorRule?.maxTenureMonths || 240}
                    value={calculator.tenureMonths}
                    onChange={(event) => updateCalculator("tenureMonths", event.target.value)}
                    className="input-field"
                  />
                  <span className="mt-1 text-xs font-semibold text-slate-500">
                    {calculatorRule?.minTenureMonths || 1} to{" "}
                    {calculatorRule?.maxTenureMonths || 240} months
                  </span>
                  {calculatorValidationErrors.tenureMonths && (
                    <span className="mt-1 text-xs font-semibold text-red-600">
                      {calculatorValidationErrors.tenureMonths}
                    </span>
                  )}
                </label>
              </div>

              <div className="overflow-hidden rounded-xl border border-bank-card-border bg-white shadow-sm">
                <div className="border-b border-bank-card-border bg-bank-surface px-4 py-3">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                    Estimated Monthly EMI
                  </p>
                  <p className="mt-1 text-3xl font-bold text-slate-950">
                    {formatCurrency(calculatorEmi)}
                  </p>
                  <span className="mt-3 inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
                    {calculatorInterestRate}% p.a.
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-1">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-bold uppercase text-slate-500">Total Interest</p>
                    <p className="mt-1 font-bold text-slate-950">
                      {formatCurrency(calculatorTotalInterest)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-bold uppercase text-slate-500">Total Repayment</p>
                    <p className="mt-1 font-bold text-slate-950">
                      {formatCurrency(calculatorTotalRepayment)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applyCalculatorToApplication}
                    disabled={hasCalculatorValidationErrors}
                    className="btn-primary justify-center sm:col-span-2 xl:col-span-1"
                  >
                    <Send size={17} />
                    Apply With These Details
                  </button>
                </div>
              </div>
            </div>
          </SectionCard>
          )}

          {activeLoanPageTab === "apply" && (
          <SectionCard
            title="Apply For Loan Application Wizard"
            subtitle="Complete the 4-chapter application step-by-step for real-time EMI calculation and underwriting."
            icon={BadgeIndianRupee}
          >
            <form onSubmit={submitLoan} className="space-y-6">
              {/* Stepper Progress Path Header - Connected Circles & Lines */}
              <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-slate-50/50 p-6 shadow-xs">
                {/* Header with Title and Overall Progress Bar */}
                <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-bank-sidebar text-white shadow-sm font-bold text-sm">
                      {applyStep}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Chapter {applyStep} of 4: {
                          applyStep === 1 ? "Financial & Loan Details" :
                          applyStep === 2 ? "Purpose & Supporting Details" :
                          applyStep === 3 ? "Document Uploads" :
                          "Review & Submission"
                        }
                      </h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {applyStep === 1 && "Specify loan product, amount, tenure, income and disbursal account"}
                        {applyStep === 2 && "State your loan purpose and fill in product specifications"}
                        {applyStep === 3 && "Attach mandatory bank statements and supporting files"}
                        {applyStep === 4 && "Review your loan schedule, EMI breakdown and submit"}
                      </p>
                    </div>
                  </div>

                  {/* Overall Progress Percentage */}
                  <div className="w-full sm:w-48 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-500">Overall Progress</span>
                      <span className="text-bank-sidebar font-extrabold">{applyStep * 25}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 p-0.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500 transition-all duration-500 ease-out"
                        style={{ width: `${applyStep * 25}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Connected Circular Stepper Path */}
                <div className="relative my-2 px-4">
                  {/* Connected Background Line (Desktop) */}
                  <div className="absolute top-6 left-12 right-12 hidden md:block h-1 bg-slate-200 -translate-y-1/2 z-0 rounded-full">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-blue-600 transition-all duration-500 ease-out rounded-full"
                      style={{
                        width: `${((applyStep - 1) / 3) * 100}%`,
                      }}
                    />
                  </div>

                  {/* Circle Nodes */}
                  <div className="relative z-10 grid grid-cols-2 gap-4 md:flex md:items-start md:justify-between">
                    {[
                      { id: 1, label: "Financial Details", icon: Landmark, desc: "Amount & income" },
                      { id: 2, label: "Purpose & Specs", icon: ClipboardList, desc: "Loan purpose" },
                      { id: 3, label: "Documents", icon: FolderUp, desc: "Upload files" },
                      { id: 4, label: "Review & Submit", icon: ShieldCheck, desc: "EMI & submit" },
                    ].map((step) => {
                      const Icon = step.icon;
                      const isCompleted = applyStep > step.id;
                      const isActive = applyStep === step.id;

                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => {
                            if (step.id < applyStep) {
                              setApplyStep(step.id);
                            }
                          }}
                          disabled={step.id > applyStep}
                          className={`flex flex-col items-center text-center transition-all group ${
                            step.id < applyStep ? "cursor-pointer" : step.id === applyStep ? "cursor-default" : "cursor-not-allowed"
                          }`}
                        >
                          {/* Circle Node Container */}
                          <div
                            className={`flex h-12 w-12 items-center justify-center rounded-full font-bold transition-all duration-300 ${
                              isCompleted
                                ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20 ring-4 ring-emerald-100"
                                : isActive
                                ? "bg-bank-sidebar text-white shadow-lg shadow-bank-sidebar/30 ring-4 ring-blue-100 scale-110"
                                : "bg-white text-slate-400 border-2 border-slate-300"
                            }`}
                          >
                            {isCompleted ? <Check size={20} className="stroke-[3]" /> : <Icon size={20} />}
                          </div>

                          {/* Chapter Label below circle */}
                          <div className="mt-2.5 text-center max-w-[130px]">
                            <p
                              className={`text-xs transition-colors ${
                                isActive
                                  ? "text-bank-sidebar font-extrabold"
                                  : isCompleted
                                  ? "text-emerald-700 font-bold"
                                  : "text-slate-400 font-semibold"
                              }`}
                            >
                              {step.label}
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-slate-400 hidden sm:block truncate">
                              {step.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CHAPTER 1: Financial & Loan Details */}
              {applyStep === 1 && (
                <div className="space-y-6">

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {/* Loan Type */}
                    <label className="label-field">
                      <span>Loan Type<RequiredMark /></span>
                      <select
                        value={form.loanType}
                        onChange={(event) => updateForm("loanType", event.target.value)}
                        disabled={isCalculatorAppliedToForm}
                        className="input-field"
                      >
                        {(loanRules.loanTypes || []).map((rule) => (
                          <option key={rule.key} value={rule.key}>
                            {rule.label}
                          </option>
                        ))}
                      </select>
                      {visibleErrors.loanType && <span className="mt-1 text-xs font-semibold text-red-600">{visibleErrors.loanType}</span>}
                    </label>

                    {/* Amount */}
                    <label className="label-field">
                      <span>Amount<RequiredMark /></span>
                      <input
                        type="number"
                        min={selectedRule?.minAmount || 1}
                        max={effectiveMaxAmount || selectedRule?.maxAmount || undefined}
                        value={form.amount}
                        onChange={(event) => updateForm("amount", event.target.value)}
                        disabled={isCalculatorAppliedToForm}
                        className="input-field"
                        required
                      />
                      {visibleErrors.amount && <span className="mt-1 text-xs font-semibold text-red-600">{visibleErrors.amount}</span>}
                    </label>

                    {/* Tenure */}
                    <label className="label-field">
                      <span>Tenure (Months)<RequiredMark /></span>
                      <input
                        type="number"
                        min={selectedRule?.minTenureMonths || 1}
                        max={selectedRule?.maxTenureMonths || 240}
                        value={form.tenureMonths}
                        onChange={(event) => updateForm("tenureMonths", event.target.value)}
                        disabled={isCalculatorAppliedToForm}
                        className="input-field"
                        required
                      />
                      <span className="mt-1 text-xs font-semibold text-slate-500">
                        {selectedRule?.minTenureMonths || 1} to {selectedRule?.maxTenureMonths || 240} months
                      </span>
                      {visibleErrors.tenureMonths && <span className="mt-1 text-xs font-semibold text-red-600">{visibleErrors.tenureMonths}</span>}
                    </label>

                    {/* Income */}
                    <label className="label-field">
                      <span>{incomeFieldLabel}<RequiredMark /></span>
                      <input
                        type="number"
                        min="1"
                        value={form.monthlyIncome}
                        onChange={(event) => updateForm("monthlyIncome", event.target.value)}
                        className="input-field"
                        required
                      />
                      {visibleErrors.monthlyIncome && <span className="mt-1 text-xs font-semibold text-red-600">{visibleErrors.monthlyIncome}</span>}
                    </label>

                    {/* Liabilities */}
                    <label className="label-field">
                      <span>{liabilitiesFieldLabel}</span>
                      <input
                        type="number"
                        min="0"
                        value={form.existingMonthlyLiabilities}
                        onChange={(event) => updateForm("existingMonthlyLiabilities", event.target.value)}
                        className="input-field"
                      />
                      {visibleErrors.existingMonthlyLiabilities && (
                        <span className="mt-1 text-xs font-semibold text-red-600">
                          {visibleErrors.existingMonthlyLiabilities}
                        </span>
                      )}
                    </label>

                    {/* Employment Type */}
                    <label className="label-field">
                      <span>Employment Type<RequiredMark /></span>
                      {isEducationLoan ? (
                        <div className="input-field bg-slate-100 font-semibold text-slate-600">Student</div>
                      ) : (
                        <select
                          value={form.employmentType}
                          onChange={(event) => updateForm("employmentType", event.target.value)}
                          className="input-field"
                        >
                          <option value="salaried">Salaried</option>
                          <option value="self-employed">Self-employed</option>
                          <option value="student">Student</option>
                          <option value="business">Business</option>
                        </select>
                      )}
                      {visibleErrors.employmentType && (
                        <span className="mt-1 text-xs font-semibold text-red-600">
                          {visibleErrors.employmentType}
                        </span>
                      )}
                    </label>

                    {/* Employment Duration */}
                    <label className="label-field">
                      <span>
                        Employment Duration (Months)
                        {["salaried", "self-employed", "business"].includes(form.employmentType) && <RequiredMark />}
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={form.employmentDurationMonths}
                        onChange={(event) => updateForm("employmentDurationMonths", event.target.value)}
                        className="input-field"
                        placeholder="Months"
                      />
                      {visibleErrors.employmentDurationMonths && (
                        <span className="mt-1 text-xs font-semibold text-red-600">
                          {visibleErrors.employmentDurationMonths}
                        </span>
                      )}
                    </label>

                    {/* Receive Account */}
                    <label className="label-field md:col-span-2 xl:col-span-3">
                      <span>Receive Loan Amount In<RequiredMark /></span>
                      {hasMultipleCustomerAccounts ? (
                        <select
                          value={form.disbursementAccountNumber}
                          onChange={(event) => updateForm("disbursementAccountNumber", event.target.value)}
                          className="input-field"
                        >
                          <option value="">Select credit account</option>
                          {customerAccounts.map((account) => (
                            <option key={account.accountNumber} value={account.accountNumber}>
                              {account.accountType || "Account"} - {account.accountNumber} - {formatCurrency(account.balance || 0)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="input-field bg-slate-100 font-semibold text-slate-600">
                          {customerAccounts[0]
                            ? `${customerAccounts[0].accountType || "Account"} - ${customerAccounts[0].accountNumber} - ${formatCurrency(customerAccounts[0].balance || 0)}`
                            : "No active account"}
                        </div>
                      )}
                      {visibleErrors.disbursementAccountNumber && (
                        <span className="mt-1 text-xs font-semibold text-red-600">
                          {visibleErrors.disbursementAccountNumber}
                        </span>
                      )}
                    </label>
                  </div>

                  {/* Real-time EMI Quick Preview Widget */}
                  {form.amount && form.tenureMonths && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-blue-100 p-2 text-blue-700">
                          <BadgeIndianRupee size={20} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Live Estimated Monthly EMI</p>
                          <p className="text-lg font-extrabold text-slate-900">{formatCurrency(emiPreview)}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
                          {effectiveInterestRate}% p.a. Rate
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Step 1 Navigation */}
                  <div className="flex justify-end pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleNextFromStep1}
                      className="btn-primary flex items-center gap-2 shadow-sm"
                    >
                      <span>Next: Purpose & Specs</span>
                      <ArrowRight size={18} />
                    </button>
                  </div>
                </div>
              )}

              {/* CHAPTER 2: Purpose & Supporting Details */}
              {applyStep === 2 && (
                <div className="space-y-6">

                  {/* Purpose */}
                  <label className="label-field">
                    <div className="flex items-center justify-between">
                      <span>Purpose of Loan<RequiredMark /></span>
                      <span className="text-xs font-semibold text-slate-400">
                        {form.purpose.length}/20 min chars
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={form.purpose}
                      onChange={(event) => updateForm("purpose", event.target.value)}
                      className="input-field"
                      placeholder="Provide a brief explanation of why you need this loan (min 20 characters)"
                    />
                    {visibleErrors.purpose && <span className="mt-1 text-xs font-semibold text-red-600">{visibleErrors.purpose}</span>}
                  </label>

                  {/* Supporting Details Block */}
                  {selectedSupportingFields.length > 0 ? (
                    <div className="rounded-xl border border-bank-card-border bg-white p-5 shadow-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 mb-4">
                        <div>
                          <p className="font-bold text-slate-950">Product Specific Details</p>
                          <p className="mt-0.5 text-xs font-medium text-slate-500">
                            Details tailored for <span className="font-bold text-slate-800">{selectedRule?.label || "Loan"}</span> applications.
                          </p>
                        </div>
                        <span className="rounded-full bg-bank-surface px-3 py-1 text-xs font-bold text-slate-600 border border-slate-200">
                          {selectedRule?.label || "Loan"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {selectedSupportingFields.map((field) => (
                          <label key={field.key} className="label-field">
                            <span>
                              {field.label}
                              {form.loanType === "education" &&
                                educationRequiredDetailFields.includes(field.key) && <RequiredMark />}
                            </span>
                            {field.type === "select" ? (
                              <select
                                value={supportingDetails[form.loanType]?.[field.key] || ""}
                                onChange={(event) => updateSupportingDetail(field.key, event.target.value)}
                                className="input-field"
                              >
                                <option value="">Select status</option>
                                {field.options.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={supportingDetails[form.loanType]?.[field.key] || ""}
                                onChange={(event) => updateSupportingDetail(field.key, event.target.value)}
                                className="input-field"
                                placeholder={field.placeholder}
                              />
                            )}
                            {visibleErrors[`supportingDetails.${field.key}`] && (
                              <span className="mt-1 text-xs font-semibold text-red-600">
                                {visibleErrors[`supportingDetails.${field.key}`]}
                              </span>
                            )}
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs font-medium text-slate-500">
                      No additional product-specific details required for {selectedRule?.label || "this loan"}.
                    </div>
                  )}

                  {/* Step 2 Navigation */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setApplyStep(1)}
                      className="btn-secondary flex items-center gap-2"
                    >
                      <ArrowLeft size={18} />
                      <span>Back to Financial Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNextFromStep2}
                      className="btn-primary flex items-center gap-2 shadow-sm"
                    >
                      <span>Next: Upload Documents</span>
                      <ArrowRight size={18} />
                    </button>
                  </div>
                </div>
              )}

              {/* CHAPTER 3: Document Uploads */}
              {applyStep === 3 && (
                <div className="space-y-6">

                  <div className="rounded-xl border border-bank-card-border bg-bank-surface p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-3 mb-4">
                      <div>
                        <p className="font-bold text-slate-950">Required & Supporting Documents</p>
                        <p className="mt-1 text-xs font-medium text-slate-500">
                          Mandatory documents marked with an asterisk (<RequiredMark />).
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                        {documents.length} uploaded
                      </span>
                    </div>

                    {visibleErrors.documents && (
                      <p className="mb-4 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                        {visibleErrors.documents}
                      </p>
                    )}

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {(documentOptionsByLoanType[form.loanType] || []).map((documentType) => {
                        const document = documents.find((item) => item.documentType === documentType);
                        const isMandatoryDocument =
                          documentType === "Bank Statement" ||
                          (form.employmentType === "student" &&
                            documentType === "Co-applicant Income Proof");

                        return (
                          <div key={documentType} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-bold text-slate-950">
                                    {documentType}
                                    {isMandatoryDocument && <RequiredMark />}
                                  </p>
                                  {isMandatoryDocument && (
                                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                                      Required
                                    </span>
                                  )}
                                  {document && (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                      ✓ Uploaded
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 truncate text-sm font-semibold text-slate-600">
                                  {document?.fileName || "No file selected"}
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                  PDF, PNG, JPG/JPEG up to 2 MB
                                </p>
                              </div>
                              <FileText size={20} className="shrink-0 text-slate-400" />
                            </div>
                            <div className="mt-3 flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                              <label className="btn-secondary cursor-pointer px-3 py-1.5 text-xs">
                                <Upload size={14} />
                                {document ? "Replace File" : "Choose File"}
                                <input
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg"
                                  className="sr-only"
                                  onChange={(event) => addDocument(documentType, event.target.files?.[0])}
                                />
                              </label>
                              {document && (
                                <button
                                  type="button"
                                  onClick={() => removeDocument(documentType)}
                                  className="btn-danger-soft px-3 py-1.5 text-xs"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 3 Navigation */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setApplyStep(2)}
                      className="btn-secondary flex items-center gap-2"
                    >
                      <ArrowLeft size={18} />
                      <span>Back to Purpose</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNextFromStep3}
                      className="btn-primary flex items-center gap-2 shadow-sm"
                    >
                      <span>Next: Review & Submit</span>
                      <ArrowRight size={18} />
                    </button>
                  </div>
                </div>
              )}

              {/* CHAPTER 4: Review, EMI Calculation & Submit */}
              {applyStep === 4 && (
                <div className="space-y-6">

                  {/* Summary Card */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">Application Summary</h4>
                    
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Loan Product</p>
                        <p className="font-bold text-slate-900 mt-0.5">{selectedRule?.label || form.loanType}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Requested Amount</p>
                        <p className="font-bold text-slate-900 mt-0.5">{formatCurrency(form.amount)}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Tenure</p>
                        <p className="font-bold text-slate-900 mt-0.5">{form.tenureMonths} Months</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Disbursal Account</p>
                        <p className="font-bold text-slate-900 mt-0.5 truncate">
                          {form.disbursementAccountNumber
                            ? maskAccountNumber(form.disbursementAccountNumber)
                            : customerAccounts[0]?.accountNumber
                            ? maskAccountNumber(customerAccounts[0].accountNumber)
                            : "Default Account"}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs pt-3 border-t border-slate-100">
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Monthly Income</p>
                        <p className="font-bold text-slate-900 mt-0.5">{formatCurrency(form.monthlyIncome)}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Employment Type</p>
                        <p className="font-bold text-slate-900 mt-0.5 capitalize">{form.employmentType}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Uploaded Documents</p>
                        <p className="font-bold text-emerald-700 mt-0.5">{documents.length} Files Attached</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Purpose</p>
                        <p className="font-semibold text-slate-800 mt-0.5 truncate">{form.purpose || "—"}</p>
                      </div>
                    </div>
                  </div>

                  {/* EMI Breakdown Preview Card */}
                  <div className="overflow-hidden rounded-xl border border-bank-card-border bg-white shadow-xs">
                    <div className="border-b border-bank-card-border bg-bank-surface px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                            Estimated Monthly Installment (EMI)
                          </p>
                          <p className="mt-1 text-2xl font-bold text-slate-950">
                            {formatCurrency(emiPreview)}
                          </p>
                        </div>
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
                          {effectiveInterestRate}% p.a. Interest Rate
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                      {visibleErrors.emiPreview && (
                        <div className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm font-semibold text-amber-800 sm:col-span-2">
                          {visibleErrors.emiPreview}
                        </div>
                      )}
                      {visibleErrors.totalObligations && (
                        <div className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm font-semibold text-amber-800 sm:col-span-2">
                          {visibleErrors.totalObligations}
                        </div>
                      )}
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs font-bold uppercase text-slate-500">Total Payable Interest</p>
                        <p className="mt-1 font-bold text-slate-950">{formatCurrency(totalInterest)}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs font-bold uppercase text-slate-500">Total Repayment Amount</p>
                        <p className="mt-1 font-bold text-slate-950">{formatCurrency(totalRepayment)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Declaration & Rules Acceptance */}
                  <label className="flex gap-3 rounded-xl border border-bank-card-border bg-white p-4 text-sm font-semibold leading-6 text-slate-600 shadow-xs">
                    <input
                      type="checkbox"
                      checked={form.applicationRulesAccepted}
                      onChange={(event) => updateForm("applicationRulesAccepted", event.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-bank-primary focus:ring-bank-primary"
                    />
                    <span>
                      I confirm that my loan details and uploaded documents are correct, and I accept the bank&apos;s verification, EMI debit, final approval rules, and late or missed EMI penalty {emiPenaltyText}.
                      {visibleErrors.applicationRulesAccepted && (
                        <span className="mt-2 block text-xs font-semibold text-red-600">
                          {visibleErrors.applicationRulesAccepted}
                        </span>
                      )}
                    </span>
                  </label>

                  {/* Step 4 Navigation */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setApplyStep(3)}
                      className="btn-secondary flex items-center gap-2"
                      disabled={isSubmitting}
                    >
                      <ArrowLeft size={18} />
                      <span>Back to Documents</span>
                    </button>
                    <button
                      type="submit"
                      className="btn-primary flex items-center gap-2 shadow-md px-6 py-2.5 text-base"
                      disabled={isSubmitting}
                    >
                      <Send size={18} />
                      <span>{isSubmitting ? "Submitting Application..." : "Submit Loan Application"}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          </SectionCard>
          )}

          {activeLoanPageTab === "loans" && (
          <SectionCard
            title="Application Tracking"
            subtitle="Select an application to view loan-specific details and next actions."
            icon={ClipboardList}
          >
            {loans.length === 0 ? (
              <EmptyState message="No loan applications have been submitted yet." />
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {loans.map((loan) => (
                  <button
                    key={loan.id}
                    type="button"
                    onClick={() => {
                      setSelectedLoanId(loan.id);
                      setSelectedLoanTab("overview");
                    }}
                    className={`relative overflow-hidden rounded-xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                      selectedLoan?.id === loan.id
                        ? doesLoanNeedInfo(loan)
                          ? "border-amber-300 bg-amber-50/60 ring-1 ring-amber-200"
                          : "border-blue-200 bg-blue-50/60"
                        : doesLoanNeedInfo(loan)
                          ? "border-amber-200 bg-amber-50/30 ring-1 ring-amber-100"
                          : "border-bank-card-border bg-white"
                    }`}
                  >
                    <div className={`absolute inset-x-0 top-0 h-1.5 ${
                      loan.status === "rejected"
                        ? "bg-red-500"
                        : doesLoanNeedInfo(loan)
                          ? "bg-amber-500"
                          : loan.status === "approved" || loan.status === "disbursed" || loan.status === "closed"
                            ? "bg-emerald-500"
                            : "bg-blue-500"
                    }`} />

                    <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-[1.4fr_1fr_auto] md:items-center">
                      <div className="min-w-0">
                        <p className="break-words text-lg font-black text-slate-950">
                          {loan.loanTypeLabel}
                        </p>
                        <p className="mt-1 break-words text-sm font-semibold text-slate-500">
                          {loan.id}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                          Requested Amount
                        </p>
                        <p className="mt-1 break-words text-base font-black text-slate-950">
                          {formatCurrency(loan.amount)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        {doesLoanNeedInfo(loan) && (
                          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800 animate-pulse flex items-center gap-1">
                            <AlertTriangle size={12} />
                            Action Required
                          </span>
                        )}
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusStyles[loan.status] || statusStyles.submitted}`}>
                          {statusLabel(loan.status)}
                        </span>
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-bank-accent ring-1 ring-bank-card-border">
                          {selectedLoan?.id === loan.id ? "Details shown" : "View details"}
                        </span>
                      </div>
                    </div>

                    {(doesLoanNeedInfo(loan) || (selectedLoan?.id === loan.id && loan.rejectionReason)) && (
                      <div className="mt-4">
                        {doesLoanNeedInfo(loan) && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-900">
                            <p className="flex items-center gap-1.5 font-black text-amber-850">
                              <AlertTriangle size={15} />
                              Manager Information Request
                            </p>
                            <p className="mt-1 font-semibold pl-5 leading-relaxed">
                              {getLoanManagerNote(loan)}
                            </p>
                          </div>
                        )}
                        {selectedLoan?.id === loan.id && loan.rejectionReason && (
                          <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-sm text-red-900">
                            <p className="font-black text-red-800">Application Rejected</p>
                            <p className="mt-1 font-semibold leading-relaxed">
                              Reason: {loan.rejectionReason}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
          )}
        </section>

        {activeLoanPageTab === "loans" && selectedLoan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true">
            <button
              type="button"
              className="absolute inset-0 cursor-default w-full h-full"
              aria-label="Close loan details"
              onClick={() => setSelectedLoanId("")}
            />
            <aside className="relative flex h-[85vh] min-h-[500px] max-h-[900px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-bank-card-border bg-bank-bg shadow-2xl">
              {/* Modal Header */}
              <div className="border-b border-bank-card-border bg-white px-6 py-5 shrink-0 text-left">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 border-l-4 border-bank-accent pl-4">
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700">
                      LOAN PORTFOLIO DETAIL
                    </p>
                    <h2 className="mt-1 break-words text-2xl font-black leading-tight text-slate-950 sm:text-3xl">
                      {user?.name || "Customer Name"}
                    </h2>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-bank-surface px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-bank-card-border font-mono">
                        Code: {selectedLoan.customerCode || "N/A"}
                      </span>
                      <span className="rounded-full bg-bank-surface px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-bank-card-border font-mono">
                        ID: {selectedLoan.id}
                      </span>
                      <span className="rounded-full bg-bank-surface px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-bank-card-border">
                        {selectedLoan.loanTypeLabel}
                      </span>
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusStyles[selectedLoan.status] || statusStyles.submitted}`}>
                        {statusLabel(selectedLoan.status).toUpperCase()}
                      </span>
                      {selectedLoan.eligibilityScore !== undefined && (
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${scoreTone.bg} ${scoreTone.text} ring-1 ${scoreTone.ring}`}>
                          {scoreTone.label} score
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedLoanId("")}
                    className="btn-secondary shrink-0 justify-center px-4 py-2 cursor-pointer shadow-sm hover:border-red-200 hover:text-red-600 hover:bg-red-50"
                  >
                    <X size={17} />
                    Close
                  </button>
                </div>
              </div>

              {/* Segmented Control Navigation */}
              <div className="border-b border-bank-card-border bg-white px-6 py-4 flex shrink-0 text-left">
                  <div className="flex bg-slate-100 p-1 rounded-xl gap-1 border border-slate-200/60 shadow-inner w-fit">
                    {selectedLoanTabs.map((tab) => {
                      const TabIcon = tabIcons[tab.key] || ClipboardList;
                      const isActive = selectedLoanTab === tab.key;
                      const isTabActionRequired = tab.key === "submitted_docs" && doesLoanNeedInfo(selectedLoan);
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setSelectedLoanTab(tab.key)}
                          className={`relative inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all duration-200 cursor-pointer ${
                            isActive
                              ? isTabActionRequired
                                ? "bg-amber-100 text-amber-900 shadow-sm ring-1 ring-amber-300"
                                : "bg-white text-blue-700 shadow-sm ring-1 ring-black/5"
                              : isTabActionRequired
                                ? "bg-amber-50 text-amber-700 hover:bg-amber-100/50"
                                : "text-slate-500 hover:text-slate-900"
                          }`}
                        >
                          <TabIcon size={14} className={isActive ? (isTabActionRequired ? "text-amber-700" : "text-blue-600") : (isTabActionRequired ? "text-amber-500 animate-pulse" : "text-slate-400")} />
                          <span>{tab.label}</span>
                          {isTabActionRequired && (
                            <span className="absolute -top-1 -right-1 flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
              </div>

              {/* Modal Scrollable Content Container */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50 text-left">
              {selectedLoanNextStep && (
                doesLoanNeedInfo(selectedLoan) ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
                    <div className="flex items-center gap-2 font-black text-amber-850">
                      <AlertTriangle className="text-amber-600 shrink-0 animate-pulse" size={18} />
                      Action Required: Information Requested
                    </div>
                    <p className="mt-2 font-semibold pl-6 leading-relaxed text-amber-850">
                      {selectedLoanNextStep}
                    </p>
                    {selectedLoanTab !== "submitted_docs" && (
                      <div className="mt-3 pl-6">
                        <button
                          type="button"
                          onClick={() => setSelectedLoanTab("submitted_docs")}
                          className="inline-flex items-center gap-1 text-xs font-black text-amber-700 hover:text-amber-950 hover:underline cursor-pointer bg-transparent border-0 p-0"
                        >
                          Go to Supporting Documents & Reply Note →
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`rounded-xl border px-4 py-3 text-sm font-bold leading-6 ${
                    selectedLoan.status === "rejected"
                      ? "border-red-100 bg-red-50 text-red-800"
                      : selectedLoan.status === "approved" || selectedLoan.status === "closed"
                        ? "border-emerald-100 bg-emerald-50 text-emerald-800"
                        : "border-blue-100 bg-blue-50 text-blue-800"
                  }`}>
                    {selectedLoanNextStep}
                  </div>
                )
              )}

              {selectedLoanTab === "overview" && (
                <>
                {/* Summary Cards Grid */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {summaryCards.map((card) => {
                    const CardIcon = card.icon;
                    return (
                      <div key={card.label} className={`relative overflow-hidden rounded-xl border p-4 transition-all hover:shadow-sm duration-200 ${card.tone}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{card.label}</p>
                            <p className="mt-2.5 break-words text-xl font-black leading-tight text-slate-900">{card.value}</p>
                          </div>
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-black/5 ${card.iconColor}`}>
                            <CardIcon size={18} />
                          </span>
                        </div>
                        <p className="mt-3.5 line-clamp-1 text-xs font-semibold text-slate-500">{card.helper}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Main Specification & Underwriting Split Layout */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.75fr_1.25fr]">
                  {/* Left Column: Loan profile & notes */}
                  <div className="space-y-6">
                    <div className="rounded-xl border border-bank-card-border bg-white p-6 shadow-sm">
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3.5">
                        <BadgeIndianRupee size={18} className="text-blue-600" />
                        Loan Specifications & Lifecycle
                      </h3>
                      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">Financial Terms</h4>
                          <div className="space-y-3">
                            {profileDetails.map((item) => (
                              <div key={item.label} className="flex justify-between items-center text-sm border-b border-slate-50 pb-2">
                                <span className="font-semibold text-slate-500">{item.label}</span>
                                <span className="font-bold text-slate-900">{item.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">Lifecycle & Compliance</h4>
                          <div className="space-y-3">
                            {lifecycleDetails.map((item) => (
                              <div key={item.label} className="flex justify-between items-center text-sm border-b border-slate-50 pb-2">
                                <span className="font-semibold text-slate-500">{item.label}</span>
                                <span className="font-bold text-slate-900">{item.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Reviewer & Underwriter Notes */}
                    {(selectedLoan.purpose || selectedLoan.rejectionReason || selectedLoan.managerNote) && (
                      <div className="rounded-xl border border-bank-card-border bg-white p-6 shadow-sm">
                        <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3 mb-4">
                          Reviewer & Underwriter Notes
                        </h3>
                        <div className="space-y-3">
                          {selectedLoan.purpose && (
                            <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                              <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Stated Purpose of Loan</p>
                              <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700">{selectedLoan.purpose}</p>
                            </div>
                          )}
                          {(selectedLoan.rejectionReason || selectedLoan.managerNote) && (
                            <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                              <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Decision Remarks</p>
                              <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700">{selectedLoan.rejectionReason || selectedLoan.managerNote}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Lifecycle progress timeline */}
                    <div className="rounded-xl border border-bank-card-border bg-white p-6 shadow-sm">
                      <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3 mb-4">
                        Application Lifecycle Timeline
                      </h3>
                      <LoanTimeline loan={selectedLoan} />
                    </div>
                  </div>

                  {/* Right Column: Underwriting details */}
                  <div className="rounded-xl border border-bank-card-border bg-white p-6 shadow-sm h-fit">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3.5">
                      <Gauge size={18} className={scoreTone.text} />
                      Underwriting Eligibility
                    </h3>
                    <div className="mt-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">Total Eligibility Score</p>
                        <p className={`text-4xl font-black mt-1 ${scoreTone.text}`}>{selectedLoan.eligibilityScore || 0}/100</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-semibold text-slate-500">FOIR Limit</p>
                        <p className="text-lg font-black text-slate-800 mt-1">{selectedLoan.eligibilityDetails?.foir ?? "N/A"}%</p>
                      </div>
                    </div>
                    <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${scoreTone.bar}`}
                        style={{ width: `${Math.max(4, Math.min(100, Number(selectedLoan.eligibilityScore || 0)))}%` }}
                      />
                    </div>
                    <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100/50">
                      {getScoreReason(selectedLoan)}
                    </p>

                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mt-6 mb-3">Score Metrics</h4>
                    <div className="space-y-4">
                      {Object.entries(selectedLoan.eligibilityDetails?.componentScores || {}).map(([key, value]) => {
                        const weights = selectedLoan.eligibilityDetails?.scoreWeights || defaultLoanScoreWeights;
                        const maxScore = Number(weights[key] || defaultLoanScoreWeights[key] || 0);
                        const percent = maxScore > 0 ? Math.round((Number(value || 0) / maxScore) * 100) : 0;

                        return (
                          <div key={key} className="text-xs">
                            <div className="flex justify-between items-center font-bold text-slate-700 mb-1">
                              <span>{loanScoreLabels[key] || formatDetailLabel(key)}</span>
                              <span className="text-slate-900">{value} / {maxScore}</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-bank-accent"
                                style={{ width: `${clampPercent(percent)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              {Object.entries(selectedLoan.supportingDetails || {}).filter(([, value]) => value).length > 0 && (
                <div className="mt-4 rounded-xl border border-bank-card-border bg-white p-4">
                  <p className="font-bold text-slate-950">Supporting Details</p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(selectedLoan.supportingDetails || {})
                      .filter(([, value]) => value)
                      .map(([key, value]) => (
                        <div key={key} className="rounded-lg bg-bank-surface px-3 py-2">
                          <p className="text-xs font-bold uppercase text-slate-500">
                            {detailLabel(key)}
                          </p>
                          <p className="mt-1 break-words text-sm font-bold text-slate-800">
                            {value}
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              )}
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.entries(selectedLoan.eligibilityDetails?.componentScores || {}).map(([key, value]) => {
                  const status = getCustomerFactorStatus(
                    value,
                    selectedLoan.eligibilityDetails?.scoreWeights?.[key]
                  );

                  return (
                  <div key={key} className={`rounded-lg border p-3 ${status.tone}`}>
                    <p className="text-xs font-bold uppercase text-slate-500">
                      {customerFactorLabels[key] || detailLabel(key)}
                    </p>
                    <p className="mt-1 text-lg font-bold">{status.label}</p>
                  </div>
                  );
                })}
              </div>
                </>
              )}

            {selectedLoanTab === "submitted_docs" && (
              <div className="space-y-6">
                {/* Reply Form */}
                {doesLoanNeedInfo(selectedLoan) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm text-left">
                    <h4 className="text-sm font-bold text-amber-900 flex items-center gap-1.5">
                      <MessageSquareText size={16} className="text-amber-600" />
                      Reply / Send Clarification Details
                    </h4>
                    <p className="mt-1 text-xs font-semibold text-amber-850 leading-relaxed">
                      Write an explanation or reply message to the bank manager regarding this information request.
                    </p>
                    <div className="mt-3">
                      <textarea
                        rows={3}
                        value={customerReply}
                        onChange={(e) => setCustomerReply(e.target.value)}
                        placeholder="Type your message to the manager here..."
                        className="w-full rounded-lg border border-amber-200 p-2.5 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400 placeholder:text-slate-400"
                      />
                    </div>
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={handleSubmitReply}
                        className="btn-primary px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-sm"
                      >
                        <Send size={12} className="inline mr-1" />
                        Send Reply Note
                      </button>
                    </div>
                  </div>
                )}

                {/* Submitted Supporting Documents List */}
                <SectionCard
                  title="Submitted Supporting Documents"
                  subtitle="Review your uploaded documents, verification status, and re-upload files if requested by the manager."
                  icon={FileText}
                >
                  <div className="grid grid-cols-1 gap-4">
                    {(selectedLoan.documents || []).length === 0 ? (
                      <EmptyState message="No supporting documents uploaded for this loan." />
                    ) : (
                      (selectedLoan.documents || []).map((doc) => {
                        const isActionRequired = doc.reviewStatus === "additional_info_required";
                        return (
                          <div
                            key={doc.id || doc._id}
                            className={`rounded-xl border p-4 transition-all duration-200 shadow-sm bg-white ${
                              isActionRequired
                                ? "border-amber-200 bg-amber-50/20 shadow-amber-50/50"
                                : doc.reviewStatus === "verified"
                                  ? "border-emerald-100 bg-emerald-50/5"
                                  : "border-bank-card-border"
                            }`}
                          >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-base font-black text-slate-950">
                                    {doc.documentType}
                                  </p>
                                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                    doc.reviewStatus === "verified"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : doc.reviewStatus === "pending"
                                        ? "bg-blue-50 text-blue-700 border border-blue-200 animate-pulse"
                                        : doc.reviewStatus === "additional_info_required"
                                          ? "bg-amber-100 text-amber-850 border border-amber-300 animate-pulse"
                                          : "bg-slate-50 text-slate-750 border border-slate-200"
                                  }`}>
                                    {doc.reviewStatus === "additional_info_required"
                                      ? "Action Required"
                                      : doc.reviewStatus === "verified"
                                        ? "Verified"
                                        : doc.reviewStatus === "pending"
                                          ? "Pending Verification"
                                          : String(doc.reviewStatus || "").replaceAll("_", " ").toUpperCase()}
                                  </span>
                                </div>
                                <p className="mt-1 break-all text-sm font-semibold text-slate-500">
                                  {doc.fileName}
                                </p>
                                {doc.size > 0 && (
                                  <p className="mt-0.5 text-xs font-semibold text-slate-400">
                                    {(doc.size / 1024 / 1024).toFixed(2)} MB
                                  </p>
                                )}

                                {isActionRequired && doc.managerNote && (
                                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                                    <p className="flex items-center gap-1.5 font-black text-amber-850">
                                      <AlertTriangle size={15} className="text-amber-600" />
                                      Feedback from Manager
                                    </p>
                                    <p className="mt-1 font-semibold pl-5 leading-relaxed">
                                      {doc.managerNote}
                                    </p>
                                  </div>
                                )}
                              </div>

                              <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                                {doc.fileUrl && (
                                  <a
                                    href={getUploadUrl(doc.fileUrl)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                                  >
                                    <FileText size={14} />
                                    View Current
                                  </a>
                                )}

                                {isActionRequired && (
                                  <label className="btn-primary cursor-pointer px-3 py-1.5 text-xs inline-flex items-center gap-1 relative">
                                    <Upload size={14} />
                                    Upload Replacement
                                    <input
                                      type="file"
                                      accept=".pdf,.jpg,.jpeg,.png"
                                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                      onChange={(e) => handleResubmitDocument(doc, e.target.files?.[0])}
                                    />
                                  </label>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </SectionCard>

                {/* Upload New Additional Document Widget */}
                {["submitted", "under_review"].includes(selectedLoan.status) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left shadow-sm">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Upload size={16} className="text-slate-600" />
                      Upload New Additional Document
                    </h4>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      If you need to submit new/extra files not listed above (e.g. Tax Returns or Pay Slips), you can add them here.
                    </p>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1.5fr_1fr] sm:items-center">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                          Document Type
                        </label>
                        <select
                          value={newDocType}
                          onChange={(e) => setNewDocType(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-bank-accent"
                        >
                          <option value="Income Proof">Income Proof (Salary Slip/ITR)</option>
                          <option value="Address Proof">Address Proof (Utility Bill/Rent Agreement)</option>
                          <option value="Identity Proof">Identity Proof (PAN/Aadhar/Passport)</option>
                          <option value="Bank Statement">Bank Statement</option>
                          <option value="Employment Proof">Employment Verification Letter</option>
                          <option value="Tax Return">Tax Return (Form 16/ITR)</option>
                          <option value="Other">Other Document</option>
                        </select>
                      </div>
                      <div className="sm:pt-5">
                        <label className="btn-secondary w-full cursor-pointer py-2.5 text-xs inline-flex justify-center items-center gap-1.5 relative border bg-white hover:bg-slate-50">
                          <Upload size={14} />
                          Choose File & Upload
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                            onChange={(e) => handleUploadNewDocument(e.target.files?.[0])}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedLoanTab === "documents" && selectedLoanDocuments.length > 0 && (
              <SectionCard
                title="Loan Documents"
                subtitle="Sanction, agreement, and repayment schedule PDFs appear here when generated."
                icon={FileText}
              >
                <div className="grid grid-cols-1 gap-3">
                  {selectedLoanDocuments.map((document) => (
                    <div
                      key={document.key}
                      className="rounded-xl border border-bank-card-border bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-lg font-black text-slate-950">
                              {document.title}
                            </p>
                            <span className="rounded-full bg-bank-surface px-3 py-1 text-xs font-bold text-slate-600">
                              {statusLabel(document.status)}
                            </span>
                          </div>
                          <p className="mt-1 break-words text-sm font-bold text-slate-700">
                            {document.fileName}
                          </p>
                          <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">
                            Generated on{" "}
                            {document.generatedAt
                              ? new Date(document.generatedAt).toLocaleDateString()
                              : document.fallbackDate}
                            .
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2 lg:justify-end">
                          <a
                            href={getUploadUrl(document.fileUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-secondary justify-center px-4 py-2 text-sm"
                          >
                            <FileText size={16} />
                            View PDF
                          </a>
                          <button
                            type="button"
                            onClick={() => downloadLoanDocument(document)}
                            className="btn-primary justify-center px-4 py-2 text-sm"
                            disabled={downloadingDocumentKey === document.key}
                          >
                            <Download size={16} />
                            {downloadingDocumentKey === document.key ? "Downloading..." : "Download"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}

            {selectedLoanTab === "repayment" &&
              ["approved", "disbursed", "closed"].includes(selectedLoan.status) && (
              <SectionCard
                title="Repayment Management"
                subtitle="Track live loan balance, penalties, part-payments, and foreclosure amount."
                icon={ReceiptText}
              >
              <div className="metric-grid">
                <MetricTile
                  label="Outstanding Principal"
                  value={formatCurrency(selectedLoan.outstandingPrincipal ?? selectedLoan.amount)}
                  tone="accent"
                />
                <MetricTile
                  label="Current EMI"
                  value={formatCurrency(selectedLoan.emiAmount || 0)}
                  tone="success"
                />
                <MetricTile
                  label="EMIs Remaining"
                  value={String(selectedLoan.remainingTenureMonths || 0)}
                />
                <MetricTile
                  label="Accrued Interest"
                  value={formatCurrency(selectedLoanForeclosureQuote.accruedInterest || 0)}
                  tone="warning"
                />
                <MetricTile
                  label="Unpaid Penalties"
                  value={formatCurrency(selectedLoanForeclosureQuote.unpaidPenalties || 0)}
                  tone={selectedLoanForeclosureQuote.unpaidPenalties > 0 ? "danger" : "success"}
                />
                <MetricTile
                  label="Foreclosure Fee"
                  value={formatCurrency(selectedLoanForeclosureQuote.foreclosureFee || 0)}
                />
              </div>

              {(canManageRepayment || isApprovedAwaitingDisbursal) && (
                <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
                  {canManageRepayment && (
                    <div className="rounded-xl border border-bank-card-border bg-white p-4 shadow-sm xl:col-span-2">
                      <label className="label-field">
                        <span>Payment Source Account</span>
                        <select
                          value={effectivePaymentAccountNumber}
                          onChange={(event) => setSelectedPaymentAccountNumber(event.target.value)}
                          className="input-field"
                        >
                          {customerAccounts.map((account) => (
                            <option key={account.accountNumber} value={account.accountNumber}>
                              {account.accountType || "Account"} - {account.accountNumber} - {formatCurrency(account.walletBalance ?? account.balance ?? 0)}
                            </option>
                          ))}
                        </select>
                        <span className="mt-1 text-xs font-semibold text-slate-500">
                          EMI, part-payment, and foreclosure will debit this account.
                        </span>
                      </label>
                    </div>
                  )}
                  <div className="rounded-xl border border-bank-card-border bg-white p-4 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                      Part-Payment
                    </p>
                    <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">
                      {canManageRepayment
                        ? "Choose whether the recalculation lowers future EMIs or keeps the EMI and finishes the loan sooner."
                        : "Part-payment starts after the manager disburses the approved loan."}
                    </p>
                    <div className="mt-4 grid grid-cols-2 rounded-lg border border-bank-card-border bg-bank-surface p-1">
                      <button
                        type="button"
                        onClick={() => setPartPaymentImpact("reduce_emi")}
                        disabled={!canManageRepayment}
                        className={`min-h-10 rounded-md px-3 text-sm font-bold transition ${
                          partPaymentImpact === "reduce_emi"
                            ? "bg-white text-bank-accent shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Lower EMI
                      </button>
                      <button
                        type="button"
                        onClick={() => setPartPaymentImpact("reduce_tenure")}
                        disabled={!canManageRepayment}
                        className={`min-h-10 rounded-md px-3 text-sm font-bold transition ${
                          partPaymentImpact === "reduce_tenure"
                            ? "bg-white text-bank-accent shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Shorter Tenure
                      </button>
                    </div>
                    <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 px-3 py-3 text-sm font-semibold leading-6 text-blue-800">
                      <p>Minimum: {formatCurrency(minimumPartPayment)}</p>
                      <p>Part-payment limit: up to {formatCurrency(Math.max(0, maxPartPaymentBeforeForeclosure))}</p>
                      <p>Charge: {Number(partPaymentPolicy.chargePercentage || 0)}%</p>
                      {isPartPaymentLocked && (
                        <p>Available after {partPaymentLockEndsAt.toLocaleDateString()}.</p>
                      )}
                      {partPaymentPreviewAmount > 0 && (
                        <p className="mt-1 font-bold text-blue-950">
                          Principal {formatCurrency(partPaymentPreviewAmount)} + charge {formatCurrency(partPaymentCharge)} = debit {formatCurrency(partPaymentTotalDebit)}
                        </p>
                      )}
                    </div>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                      <input
                        type="number"
                        min={minimumPartPayment || 1}
                        value={partPaymentAmount}
                        onChange={(event) => setPartPaymentAmount(event.target.value)}
                        className="input-field"
                        placeholder="Amount"
                        disabled={!canManageRepayment || partPaymentPolicy.enabled === false || isPartPaymentLocked}
                      />
                      <button
                        type="button"
                        onClick={postPartPayment}
                        disabled={
                          !canManageRepayment ||
                          partPaymentPolicy.enabled === false ||
                          isPartPaymentLocked ||
                          isPostingPartPayment
                        }
                        className="btn-primary justify-center px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-70"
                      >
                        <BadgeIndianRupee size={16} />
                        {isPostingPartPayment ? "Posting..." : "Part-Pay"}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700">
                      Foreclosure Quote
                    </p>
                    <p className="mt-2 text-2xl font-black text-emerald-950">
                      {formatCurrency(selectedLoanForeclosureQuote.totalPayable || 0)}
                    </p>
                    <p className="mt-2 text-sm font-semibold leading-6 text-emerald-800">
                      {canManageRepayment
                        ? "Principal + accrued interest + unpaid penalties + foreclosure fee."
                        : "Foreclosure becomes payable after loan disbursal."}
                    </p>
                    <button
                      type="button"
                      onClick={forecloseSelectedLoan}
                      disabled={!canManageRepayment || isForeclosing}
                      className="btn-primary mt-4 justify-center bg-emerald-600 px-4 py-2 text-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      <CheckCircle2 size={16} />
                      {isForeclosing ? "Closing..." : "Foreclose Loan"}
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 overflow-x-auto rounded-xl border border-bank-card-border bg-white">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="table-head">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Principal</th>
                      <th className="px-4 py-3">Interest</th>
                      <th className="px-4 py-3">Fees / Penalty</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedLoan.repaymentHistory || []).length === 0 ? (
                      <tr className="table-row">
                        <td className="px-4 py-4 text-sm font-semibold text-slate-500" colSpan={8}>
                          No repayment activity recorded yet.
                        </td>
                      </tr>
                    ) : (
                      (selectedLoan.repaymentHistory || []).map((entry, index) => (
                        <tr key={`${entry.transactionId || entry.paymentType}-${index}`} className="table-row">
                          <td className="px-4 py-3">
                            {entry.paidAt ? new Date(entry.paidAt).toLocaleDateString() : "Not set"}
                          </td>
                          <td className="px-4 py-3 font-bold">
                            {statusLabel(entry.paymentType)}
                            {entry.paymentType === "part_payment" && entry.repaymentImpact && (
                              <p className="mt-1 text-xs font-semibold text-slate-500">
                                {entry.repaymentImpact === "reduce_tenure"
                                  ? `${entry.previousRemainingTenure} to ${entry.revisedRemainingTenure} EMIs`
                                  : `${formatCurrency(entry.previousEmiAmount)} to ${formatCurrency(entry.revisedEmiAmount)}`}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">{formatCurrency(entry.amount)}</td>
                          <td className="px-4 py-3">{formatCurrency(entry.principalPaid)}</td>
                          <td className="px-4 py-3">{formatCurrency(entry.interestPaid)}</td>
                          <td className="px-4 py-3">
                            {formatCurrency(Number(entry.penaltyPaid || 0) + Number(entry.partPaymentCharge || 0))}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              entry.status === "failed"
                                ? "bg-red-50 text-red-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}>
                              {statusLabel(entry.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {entry.receiptFileUrl ? (
                              <a
                                href={getUploadUrl(entry.receiptFileUrl)}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-secondary justify-center px-3 py-2 text-xs"
                              >
                                <FileText size={14} />
                                View
                              </a>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              </SectionCard>
            )}

            {selectedLoanTab === "schedule" &&
              ["approved", "disbursed", "closed"].includes(selectedLoan.status) &&
              (selectedLoan.amortizationSchedule || []).length > 0 && (
                <SectionCard
                  title="Amortization Schedule"
                  subtitle="Repayment schedule for the approved loan."
                  icon={CalendarClock}
                >
              {selectedLoan.status === "disbursed" && selectedLoanNextScheduledEmi && (
                <div className={`mb-4 flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                  selectedLoanNextPayableEmi
                    ? "border-emerald-100 bg-emerald-50"
                    : "border-blue-100 bg-blue-50"
                }`}>
                  <div>
                    <p className={`text-sm font-bold ${
                      selectedLoanNextPayableEmi ? "text-emerald-900" : "text-blue-900"
                    }`}>
                      Next EMI: {formatCurrency(selectedLoanNextScheduledEmi.emiAmount)}
                    </p>
                    <p className={`mt-1 text-xs font-semibold ${
                      selectedLoanNextPayableEmi ? "text-emerald-700" : "text-blue-700"
                    }`}>
                      EMI {selectedLoanNextScheduledEmi.emiNumber} is due on {formatDate(selectedLoanNextScheduledEmi.dueDate)}.
                      {selectedLoanNextPayableEmi
                        ? " Choose the repayment account before paying."
                        : " It will become payable on the due date. Use part-payment for extra principal payment."}
                    </p>
                    {selectedLoanNextPayableEmi && customerAccounts.length > 0 && (
                      <label className="mt-3 block">
                        <span className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                          Payment Source
                        </span>
                        <select
                          value={effectivePaymentAccountNumber}
                          onChange={(event) => setSelectedPaymentAccountNumber(event.target.value)}
                          className="input-field mt-1"
                        >
                          {customerAccounts.map((account) => (
                            <option key={account.accountNumber} value={account.accountNumber}>
                              {account.accountType || "Account"} - {account.accountNumber} - {formatCurrency(account.walletBalance ?? account.balance ?? 0)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {selectedLoanNextPayableEmi ? (
                    <button
                      type="button"
                      onClick={payNextEmi}
                      disabled={payingEmiNumber === selectedLoanNextPayableEmi.emiNumber}
                      className="btn-primary justify-center bg-emerald-600 px-4 py-2 text-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      <CheckCircle2 size={16} />
                      {payingEmiNumber === selectedLoanNextPayableEmi.emiNumber
                        ? "Paying..."
                        : "Pay Next EMI"}
                    </button>
                  ) : (
                    <span className="inline-flex min-h-10 items-center justify-center rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-bold text-blue-700">
                      Upcoming
                    </span>
                  )}
                </div>
              )}
              {selectedLoan.status === "closed" && (
                <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">
                  This loan is closed. All scheduled EMIs are paid.
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="table-head">
                    <tr>
                      <th className="px-4 py-3">EMI</th>
                      <th className="px-4 py-3">Due Date</th>
                      <th className="px-4 py-3">Principal</th>
                      <th className="px-4 py-3">Interest</th>
                      <th className="px-4 py-3">Balance</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {amortizationPagination.pageRows.map((row) => (
                      <tr key={row.emiNumber} className="table-row">
                        <td className="px-4 py-3 font-bold">{row.emiNumber}</td>
                        <td className="px-4 py-3">{row.dueDate ? new Date(row.dueDate).toLocaleDateString() : "Not set"}</td>
                        <td className="px-4 py-3">{formatCurrency(row.principalComponent)}</td>
                        <td className="px-4 py-3">{formatCurrency(row.interestComponent)}</td>
                        <td className="px-4 py-3">{formatCurrency(row.outstandingBalance)}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                            <CheckCircle2 size={13} />
                            {statusLabel(row.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <TablePagination
                  page={amortizationPagination.page}
                  pageSize={amortizationPagination.pageSize}
                  setPage={amortizationPagination.setPage}
                  totalItems={amortizationPagination.totalItems}
                  totalPages={amortizationPagination.totalPages}
                />
              </div>
                </SectionCard>
              )}
              </div>
            </aside>
          </div>
        )}
      </PageContent>
    </DashboardLayout>
  );
};

export default Loans;
