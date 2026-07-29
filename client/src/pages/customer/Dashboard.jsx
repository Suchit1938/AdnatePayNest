import {
  AlertTriangle,
  ArrowLeftRight,
  BadgeIndianRupee,
  Bell,
  CalendarClock,
  Check,
  ChevronRight,
  CircleCheckBig,
  Clock,
  Copy,
  CreditCard,
  FileText,
  History,
  Landmark,
  PiggyBank,
  ShieldCheck,
  UserCheck,
  WalletCards,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import api from "../../api/axios";
import StatsCard from "../../components/dashboard/StatsCard";
import PageContent from "../../components/ui/PageContent";
import PageHeader from "../../components/ui/PageHeader";
import { RechartsDonut } from "../../components/ui/RechartsReports";
import SectionCard from "../../components/ui/SectionCard";
import { useToast } from "../../components/ui/useToast";
import { useAuth } from "../../context/useAuth";
import { BANK_NAME, formatCurrency, maskAccountNumber } from "../../utils/format";
import DashboardLayout from "../../layouts/DashboardLayout";
import { getCustomerAccounts, getCustomerOverdraftSummary } from "../../utils/overdraft";
import { getCustomerTransactionTitle, getTierTone } from "../../utils/ui";

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

const getStatusBadgeColor = (status) => {
  if (status === "success" || status === "completed") {
    return "bg-emerald-50 text-emerald-700";
  }

  if (status === "pending") {
    return "bg-amber-50 text-amber-700";
  }

  if (status === "failed" || status === "rejected") {
    return "bg-red-50 text-red-700";
  }

  return "bg-slate-100 text-slate-600";
};

const Dashboard = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [loans, setLoans] = useState([]);
  const [fixedDeposits, setFixedDeposits] = useState([]);
  const [recurringDeposits, setRecurringDeposits] = useState([]);
  const [recentTxns, setRecentTxns] = useState([]);
  const [copied, setCopied] = useState(false);

  const accounts = getCustomerAccounts(user);
  const primaryAccount = accounts[0];
  const totalBalance = accounts.reduce(
    (sum, currentAccount) => sum + Number(currentAccount.balance || 0),
    0
  );
  const { overdraftLimit, overdraftUsed, availableOverdraft } =
    getCustomerOverdraftSummary(user);
  const pendingRequests = user?.pendingRequests || 0;

  const doesLoanNeedInfo = (l) =>
    l.additionalInfoRequested ||
    (l.documents || []).some((doc) => doc.reviewStatus === "additional_info_required");

  const loansWithInfoRequest = loans.filter(doesLoanNeedInfo);
  const pendingLoansWithoutInfoRequest = loans.filter(
    (loan) => ["submitted", "under_review"].includes(loan.status) && !doesLoanNeedInfo(loan)
  );

  const investmentRows = [
    ...fixedDeposits.map((fd) => ({
      id: fd.id,
      product: "FD",
      number: fd.fdNumber,
      status: fd.status,
      amount: Number(fd.depositAmount || 0),
      currentValue: Number(fd.maturityAmount || fd.depositAmount || 0),
      maturityDate: fd.maturityDate,
    })),
    ...recurringDeposits.map((rd) => ({
      id: rd.id,
      product: "RD",
      number: rd.rdNumber,
      status: rd.status,
      amount: Number(rd.monthlyInstallmentAmount || 0) * Number(rd.installmentsPaid || 0),
      currentValue: Number(rd.accumulatedValue || 0),
      maturityDate: rd.maturityDate,
    })),
  ];
  const activeInvestments = investmentRows.filter((row) => row.status === "active");
  const today = new Date();
  const sevenDaysFromNow = new Date();
  sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);
  const nearMaturityInvestments = activeInvestments
    .filter((row) => {
      const maturityDate = new Date(row.maturityDate || 0);
      return maturityDate >= today && maturityDate <= sevenDaysFromNow;
    })
    .sort((left, right) => new Date(left.maturityDate) - new Date(right.maturityDate))
    .slice(0, 3);
  const attentionItems = [
    pendingRequests > 0 && {
      key: "pending-requests",
      title: "Pending transfer review",
      detail: `${pendingRequests} request${pendingRequests === 1 ? "" : "s"} awaiting bank approval.`,
      tone: "warning",
      icon: Clock,
      action: "Review transactions",
      path: "/transactions",
    },
    overdraftUsed > 0 && {
      key: "overdraft-due",
      title: "Overdraft outstanding",
      detail: `${formatCurrency(overdraftUsed)} is currently used from your overdraft limit.`,
      tone: "danger",
      icon: Landmark,
      action: "Repay now",
      path: "/overdraft",
    },
    loansWithInfoRequest.length > 0 && {
      key: "loans-info-requested",
      title: "Action Required: Loan Info Requested",
      detail: `The bank manager has requested additional details or documents for your loan application${loansWithInfoRequest.length === 1 ? "" : "s"}.`,
      tone: "warning",
      icon: AlertTriangle,
      action: "View Request",
      path: "/loans?tab=loans",
    },
    pendingLoansWithoutInfoRequest.length > 0 && {
      key: "pending-loans",
      title: "Loan application in review",
      detail: `${pendingLoansWithoutInfoRequest.length} application${pendingLoansWithoutInfoRequest.length === 1 ? "" : "s"} waiting for status updates.`,
      tone: "info",
      icon: BadgeIndianRupee,
      action: "Track loans",
      path: "/loans?tab=loans",
    },
    nearMaturityInvestments.length > 0 && {
      key: "maturity-soon",
      title: "Investment nearing maturity",
      detail: `${nearMaturityInvestments.length} FD/RD matures within 7 days.`,
      tone: "warning",
      icon: CalendarClock,
      action: "View deposits",
      path: "/deposits",
    },
  ].filter(Boolean);
  useEffect(() => {
    api
      .get("/loans")
      .then(({ data }) => setLoans(data.loans || []))
      .catch(() => setLoans([]));

    api
      .get("/fixed-deposits")
      .then(({ data }) => setFixedDeposits(data.fixedDeposits || []))
      .catch(() => setFixedDeposits([]));

    api
      .get("/recurring-deposits")
      .then(({ data }) => setRecurringDeposits(data.recurringDeposits || []))
      .catch(() => setRecurringDeposits([]));

    api
      .get("/transfers/transactions")
      .then(({ data }) => {
        const txns = data.transactions || [];
        const sorted = [...txns].sort(
          (left, right) =>
            new Date(right.createdAt || right.date || 0) -
            new Date(left.createdAt || left.date || 0)
        );
        setRecentTxns(sorted.slice(0, 3));
      })
      .catch(() => {
        setRecentTxns([]);
      });
  }, []);

  const handleCopyAccount = (num) => {
    if (!num) return;
    navigator.clipboard.writeText(num);
    setCopied(true);
    toast.success("Account number copied.");
    setTimeout(() => setCopied(false), 2000);
  };

  const tier = (user?.classification || "standard").toLowerCase();
  const tierLabel = `${tier.toUpperCase()} TIER`;

  return (
    <DashboardLayout>
      <PageContent>
        <PageHeader
          title={`${getGreeting()}${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}
          subtitle={`Start with your balance, review anything that needs attention, and continue with secure ${BANK_NAME} actions.`}
        >
          <button
            type="button"
            onClick={() => navigate("/profile")}
            className="flex items-center gap-3 rounded-full border border-bank-card-border bg-white p-2 pr-4 shadow-sm transition hover:border-bank-accent/45"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bank-sidebar text-xs font-bold text-white shadow-sm">
              {user?.name
                ? user.name
                    .split(" ")
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2)
                : "U"}
            </div>
            <div className="hidden text-left sm:block">
              <p className="text-xs font-bold leading-tight text-slate-800">{user?.name}</p>
              <p className="mt-0.5 text-[10px] font-semibold leading-none text-slate-400">
                {user?.email}
              </p>
            </div>
            <ChevronRight size={14} className="text-slate-400" />
          </button>
        </PageHeader>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(340px,450px)_minmax(300px,450px)] lg:items-stretch lg:justify-start">
          <div className="lg:h-[330px]">
            <div
              className="relative flex min-h-[300px] w-full flex-col justify-between overflow-hidden rounded-[1.4rem] border border-white/10 bg-[linear-gradient(135deg,#1d2c4c_0%,#45659f_50%,#39217d_100%)] p-7 text-white shadow-xl shadow-slate-950/25 lg:h-full"
              style={{
                maxWidth: "450px",
              }}
            >
              <div className="pointer-events-none absolute right-0 top-0 -mr-16 -mt-16 h-40 w-40 rounded-full bg-white/5 blur-3xl" />
              <div className="pointer-events-none absolute bottom-0 left-0 -mb-16 -ml-16 h-32 w-32 rounded-full bg-white/5 blur-2xl" />

              <div className="relative flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-extrabold tracking-widest text-white/60">
                    {BANK_NAME.toUpperCase()}
                  </p>
                  <p className="mt-1 text-xs font-extrabold italic text-blue-100/45">
                    Technology & Trust
                  </p>
                </div>
                <span className="rounded-md bg-white/13 px-3 py-2 text-sm font-black tracking-wide backdrop-blur">
                  {tierLabel}
                </span>
              </div>

              <div className="relative">
                <p className="text-sm font-black uppercase tracking-wide text-blue-100/55">
                  Total Available Balance
                </p>
                <p className="mt-3 break-words text-5xl font-black leading-none text-white">
                  {formatCurrency(totalBalance)}
                </p>
              </div>

              <div className="relative grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-blue-100/45">Cardholder</p>
                  <p className="mt-2 max-w-[220px] truncate text-lg font-black tracking-wide text-white">
                    {user?.name || "Customer"}
                  </p>
                </div>
                {primaryAccount && (
                  <div className="sm:text-right">
                    <p className="text-xs font-black uppercase tracking-wide text-blue-100/45">
                      Account Number
                    </p>
                    <div className="mt-2 flex items-center gap-1.5 sm:justify-end">
                      <p className="truncate text-lg font-black tracking-wide text-white">
                        {maskAccountNumber(primaryAccount.accountNumber)}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopyAccount(primaryAccount.accountNumber)}
                        className="rounded p-1 text-white/65 transition hover:bg-white/15 hover:text-white active:scale-95"
                        title="Copy Account Number"
                        aria-label="Copy primary account number"
                      >
                        {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:h-[330px] lg:grid-rows-2">
            <StatsCard
              title="Pending Approvals"
              value={String(pendingRequests)}
              icon={Clock}
              accent="bg-amber-500"
              iconTone="bg-amber-50 text-amber-600"
              onClick={() => navigate("/transactions")}
              className="h-full"
              badge={
                pendingRequests > 0
                  ? { text: "Awaiting approval", tone: "warning" }
                  : { text: "No action required", tone: "success" }
              }
            />
            <StatsCard
              title="Available Overdraft"
              value={formatCurrency(availableOverdraft)}
              icon={Landmark}
              accent="bg-violet-500"
              iconTone="bg-violet-50 text-violet-600"
              onClick={() => navigate("/overdraft")}
              className="h-full"
              badge={{ text: `${tier.charAt(0).toUpperCase() + tier.slice(1)} Tier`, tone: "neutral" }}
            />
          </div>
        </div>

        <SectionCard
          title="Account Snapshot"
          subtitle="Review account health, alerts, and linked balances."
          icon={WalletCards}
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div>
              <div className="mb-3 flex items-center gap-2">
                {attentionItems.length ? (
                  <AlertTriangle size={18} className="text-amber-600" />
                ) : (
                  <CircleCheckBig size={18} className="text-emerald-600" />
                )}
                <h3 className="text-sm font-black uppercase tracking-wide text-slate-700">
                  Needs Attention
                </h3>
              </div>
              {attentionItems.length ? (
                <div className="grid grid-cols-1 gap-3">
                  {attentionItems.map((item) => {
                    const Icon = item.icon;
                    const toneStyles = {
                      warning: "border-amber-200 bg-amber-50 text-amber-800",
                      danger: "border-red-200 bg-red-50 text-red-800",
                      info: "border-blue-200 bg-blue-50 text-blue-800",
                    };

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => navigate(item.path)}
                        className={`flex items-start gap-3 rounded-xl border p-3 text-left transition hover:shadow-sm ${toneStyles[item.tone] || toneStyles.info}`}
                      >
                        <div className="rounded-lg bg-white/80 p-2">
                          <Icon size={18} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-extrabold text-slate-950">{item.title}</p>
                          <p className="mt-1 text-sm font-semibold leading-5 text-current">
                            {item.detail}
                          </p>
                          <p className="mt-2 inline-flex items-center gap-1 text-xs font-black uppercase tracking-wide">
                            {item.action} <ChevronRight size={14} />
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                  No pending approvals, overdraft dues, maturity alerts, or loan reviews need action.
                </div>
              )}
            </div>

            <div>
              <div className="mb-3 flex items-center gap-2">
                <WalletCards size={18} className="text-bank-eyebrow" />
                <h3 className="text-sm font-black uppercase tracking-wide text-slate-700">
                  Linked Accounts
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {accounts.map((account) => (
                  <button
                    key={account.accountNumber || account.accountType}
                    type="button"
                    onClick={() => navigate("/accounts")}
                    className="rounded-xl border border-bank-card-border bg-white p-3 text-left transition hover:border-bank-accent/40 hover:bg-bank-surface"
                  >
                    <p className="text-sm font-black text-slate-950">
                      {account.accountType || "Account"}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      {maskAccountNumber(account.accountNumber)}
                    </p>
                    <p className="mt-2 text-lg font-extrabold text-slate-950">
                      {formatCurrency(account.balance)}
                    </p>
                  </button>
                ))}
                {accounts.length === 0 && (
                  <div className="rounded-xl border border-dashed border-bank-card-border bg-bank-surface p-4 text-sm font-semibold text-slate-500">
                    No linked account details available.
                  </div>
                )}
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Quick Actions" subtitle="The most common customer tasks are one tap away.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: "Transfer", path: "/transfer", icon: ArrowLeftRight, tone: "bg-blue-50 text-blue-600" },
              { label: "Statement", path: "/statement", icon: FileText, tone: "bg-amber-50 text-amber-600" },
              { label: "Payees", path: "/beneficiaries", icon: UserCheck, tone: "bg-sky-50 text-sky-600" },
              { label: "Deposits", path: "/deposits", icon: PiggyBank, tone: "bg-cyan-50 text-cyan-600" },
              { label: "Loans", path: "/loans", icon: BadgeIndianRupee, tone: "bg-emerald-50 text-emerald-600" },
            ].map((action) => {
              const Icon = action.icon;

              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => navigate(action.path)}
                  className="flex min-h-28 flex-col items-center justify-center gap-3 rounded-xl border border-bank-card-border bg-white p-4 text-center transition hover:border-bank-accent/60 hover:bg-bank-surface hover:shadow-sm"
                >
                  <div className={`rounded-lg p-3 ${action.tone}`}>
                    <Icon size={20} />
                  </div>
                  <span className="text-xs font-bold text-slate-700">{action.label}</span>
                </button>
              );
            })}
          </div>
        </SectionCard>

        <section className="section-split">
          <SectionCard
            className="section-split-main"
            title="Recent Activity"
            subtitle="Latest money movement with status and reference details."
            icon={History}
          >
            <div className="space-y-3">
              {recentTxns.map((txn) => {
                const isDebit = accounts.some(
                  (account) => account.accountNumber === txn.fromAccountNumber
                );
                const status = String(txn.status || "").toLowerCase();
                const amount = Number(txn.amount || 0);

                return (
                  <div
                    key={txn.id}
                    className="flex flex-col gap-3 rounded-lg border border-bank-card-border bg-white p-3 transition hover:bg-bank-surface/30 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {getCustomerTransactionTitle(txn, { isDebit })}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-slate-500">
                        {txn.createdAt
                          ? new Date(txn.createdAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                            })
                          : txn.date || "Recent"}{" "}
                        | Ref {txn.id}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeColor(status)}`}
                      >
                        {status === "success" || status === "completed" ? "Success" : status || "Recorded"}
                      </span>
                      <p className={`text-sm font-bold ${isDebit ? "text-red-600" : "text-emerald-600"}`}>
                        {isDebit ? "-" : "+"}
                        {formatCurrency(amount)}
                      </p>
                    </div>
                  </div>
                );
              })}
              {recentTxns.length === 0 && (
                <p className="rounded-xl bg-bank-surface py-4 text-center text-sm font-medium text-slate-500">
                  No recent transactions found.
                </p>
              )}
              {recentTxns.length > 0 && (
                <div className="pt-1 text-right">
                  <button
                    type="button"
                    onClick={() => navigate("/transactions")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-bank-accent transition hover:text-bank-accent-hover"
                  >
                    View all transactions <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Overdraft Health"
            subtitle="Consolidated limit and outstanding dues."
            icon={ShieldCheck}
          >
            <div className="flex flex-col items-center justify-around gap-6 sm:flex-row">
              <div className="h-48 w-48 shrink-0">
                <RechartsDonut
                  rows={[
                    { label: "Used", value: overdraftUsed, color: "#f59e0b" },
                    { label: "Available", value: availableOverdraft, color: "#dbeafe" },
                  ]}
                  emptyMessage="No overdraft limit is available to chart."
                  height={190}
                />
              </div>

              <div className="w-full flex-1 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-bank-card-border bg-slate-50/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Total Limit
                    </p>
                    <p className="text-base font-bold text-slate-900">
                      {formatCurrency(overdraftLimit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-bank-card-border bg-slate-50/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Available
                    </p>
                    <p className="text-base font-bold text-emerald-600">
                      {formatCurrency(availableOverdraft)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-100 bg-amber-50/50 p-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800/80">
                      Outstanding Due
                    </p>
                    <p className={`text-lg font-extrabold ${overdraftUsed > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                      {formatCurrency(overdraftUsed)}
                    </p>
                  </div>
                  {overdraftUsed > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate("/overdraft")}
                      className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700"
                    >
                      Pay Now
                    </button>
                  )}
                </div>
              </div>
            </div>
          </SectionCard>
        </section>

        <section className="section-split">
          <SectionCard
            className="section-split-main"
            title="Balance Overview"
            subtitle="Linked account balances and account details."
            icon={CreditCard}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {accounts.map((account) => {
                const balance = Number(account.balance || 0);

                return (
                  <div
                    key={account.accountNumber || account.accountType}
                    className="group relative rounded-xl border border-bank-card-border bg-white p-4 transition hover:border-bank-accent/40 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-extrabold text-slate-900">
                          {account.accountType || "Savings"} Account
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-500">
                          Account No: {maskAccountNumber(account.accountNumber)}
                        </p>
                        <p className="text-xs font-semibold text-slate-400">
                          IFSC: {account.ifsc || "ADNT0000000"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Available Balance
                        </p>
                        <p className="mt-1 text-xl font-extrabold text-slate-950">
                          {formatCurrency(balance)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              {accounts.length === 0 && (
                <p className="col-span-full w-full rounded-xl bg-bank-surface p-4 text-center text-sm font-semibold text-slate-500">
                  No linked account details available.
                </p>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Customer Details" subtitle="Verified profile details." icon={ShieldCheck}>
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-bank-card-border py-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Customer ID
                </span>
                <span className="text-sm font-bold text-slate-800">
                  {user?.customerId || "Not assigned"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-bank-card-border py-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Tier Classification
                </span>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${getTierTone(user?.classification).badge}`}>
                    {user?.classification || "Standard"}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate("/overdraft")}
                    className="inline-flex items-center text-xs font-bold text-blue-600 hover:text-blue-800"
                  >
                    Details <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Account Status
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {user?.status
                    ? user.status.charAt(0).toUpperCase() + user.status.slice(1)
                    : "Active"}
                </span>
              </div>
            </div>
          </SectionCard>
        </section>

        {nearMaturityInvestments.length > 0 && (
          <SectionCard
            title="Investments Near Maturity"
            subtitle="FD/RD maturity dates due within the next 7 days."
            icon={Bell}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {nearMaturityInvestments.map((row) => (
                <button
                  key={`${row.product}-${row.id}`}
                  type="button"
                  onClick={() =>
                    navigate(row.product === "FD" ? "/deposits?tab=fixed" : "/deposits?tab=recurring")
                  }
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left transition hover:border-amber-300 hover:bg-amber-100"
                >
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-700">
                    {row.product} Nearing Maturity
                  </p>
                  <p className="mt-1 font-black text-slate-950">{row.number}</p>
                  <p className="mt-2 text-sm font-semibold text-amber-800">
                    Matures on {new Date(row.maturityDate).toLocaleDateString("en-IN")}
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-700">
                    Value {formatCurrency(row.currentValue || row.amount)}
                  </p>
                </button>
              ))}
            </div>
          </SectionCard>
        )}
      </PageContent>
    </DashboardLayout>
  );
};

export default Dashboard;
