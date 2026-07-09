import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Wallet } from "lucide-react";
import api from "../../api/axios";
import StatsCard from "../../components/dashboard/StatsCard";
import PageContent from "../../components/ui/PageContent";
import PageHeader from "../../components/ui/PageHeader";
import SectionCard from "../../components/ui/SectionCard";
import { useToast } from "../../components/ui/useToast";
import DashboardLayout from "../../layouts/DashboardLayout";
import { BANK_NAME, formatCurrency, maskAccountNumber } from "../../utils/format";
import { useAuth } from "../../context/useAuth";

const createTransferIdempotencyKey = () => {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `transfer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const RequiredMark = () => <span className="ml-1 text-sm font-black text-red-600">*</span>;

const accountSelectLabel = (account) =>
  `${account.accountType || "Account"} - ${maskAccountNumber(account.accountNumber)}`;

const TransferFunds = () => {
  const toast = useToast();
  const { setSessionUser, user } = useAuth();
  const userAccounts = useMemo(
    () =>
      user?.accounts?.length
        ? user.accounts
        : [user?.account].filter(Boolean),
    [user]
  );
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [transferMode, setTransferMode] = useState("beneficiary");
  const [formData, setFormData] = useState({
    beneficiaryId: "",
    fromAccountNumber: "",
    toAccountNumber: "",
    amount: "",
    remarks: "",
  });
  const [ownFormData, setOwnFormData] = useState({
    fromAccountNumber: "",
    toAccountNumber: "",
    amount: "",
    remarks: "",
  });
  const [isTransferring, setIsTransferring] = useState(false);
  const [isOwnTransferring, setIsOwnTransferring] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [transferReview, setTransferReview] = useState(null);
  const transferLocks = useRef({
    beneficiary: false,
    own: false,
  });
  const firstAccountNumber = userAccounts[0]?.accountNumber || "";

  useEffect(() => {
    api.get("/users/beneficiaries").then(({ data }) => {
      setBeneficiaries(data.beneficiaries || []);
    });
  }, []);

  const selectedBeneficiary =
    beneficiaries.find(
      (beneficiary) => String(beneficiary.id) === formData.beneficiaryId
    ) || null;
  const selectedBeneficiaryAccounts = selectedBeneficiary?.accounts?.length
    ? selectedBeneficiary.accounts
    : [{ accountNumber: selectedBeneficiary?.account, accountType: selectedBeneficiary?.accountType }].filter(
        (account) => account.accountNumber
      );
  const effectiveFormData = {
    ...formData,
    beneficiaryId: String(selectedBeneficiary?.id ?? ""),
    fromAccountNumber: userAccounts.some(
      (account) => account.accountNumber === formData.fromAccountNumber
    )
      ? formData.fromAccountNumber
      : userAccounts.length === 1
        ? firstAccountNumber
        : "",
    toAccountNumber: selectedBeneficiaryAccounts.some(
      (account) => account.accountNumber === formData.toAccountNumber
    )
      ? formData.toAccountNumber
      : selectedBeneficiaryAccounts.length === 1
        ? selectedBeneficiaryAccounts[0]?.accountNumber || ""
        : "",
  };
  const effectiveOwnFormData = {
    ...ownFormData,
    fromAccountNumber: userAccounts.some(
      (account) => account.accountNumber === ownFormData.fromAccountNumber
    )
      ? ownFormData.fromAccountNumber
      : userAccounts.length === 1
        ? firstAccountNumber
        : "",
    toAccountNumber: userAccounts.some(
      (account) => account.accountNumber === ownFormData.toAccountNumber
    )
      ? ownFormData.toAccountNumber
      : "",
  };
  const selectedFromAccount = userAccounts.find(
    (account) => account.accountNumber === effectiveFormData.fromAccountNumber
  );
  const selectedOwnFromAccount = userAccounts.find(
    (account) => account.accountNumber === effectiveOwnFormData.fromAccountNumber
  );
  const selectedOwnToAccount = userAccounts.find(
    (account) => account.accountNumber === effectiveOwnFormData.toAccountNumber
  );
  const selectedTransferLimit = Number(selectedFromAccount?.transferLimit || 0);
  const selectedBalance = Number(selectedFromAccount?.balance || 0);
  const selectedOdLimit = Number(selectedFromAccount?.overdraftLimit || 0);
  const selectedOdUsed = Number(selectedFromAccount?.overdraftUsed || 0);
  const selectedOdAvailable = Math.max(0, selectedOdLimit - selectedOdUsed);
  const beneficiaryTransferAmount = Number(formData.amount || 0);
  const overdraftNeeded = Math.max(0, beneficiaryTransferAmount - selectedBalance);
  const ownTransferAmount = Number(ownFormData.amount || 0);
  const beneficiaryAccounts = selectedBeneficiaryAccounts;
  const hasMultipleUserAccounts = userAccounts.length > 1;
  const hasMultipleBeneficiaryAccounts = beneficiaryAccounts.length > 1;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => {
      if (name === "beneficiaryId") {
        const beneficiary = beneficiaries.find(
          (item) => String(item.id) === value
        );
        const accounts = beneficiary?.accounts?.length
          ? beneficiary.accounts
          : [{ accountNumber: beneficiary?.account }].filter(
              (account) => account.accountNumber
            );

        return {
          ...current,
          beneficiaryId: value,
          toAccountNumber: accounts.length === 1 ? accounts[0]?.accountNumber || "" : "",
        };
      }

      return { ...current, [name]: value };
    });
  };

  const handleOwnChange = (event) => {
    const { name, value } = event.target;

    setOwnFormData((current) => {
      if (name === "fromAccountNumber") {
        return {
          ...current,
          fromAccountNumber: value,
          toAccountNumber: current.toAccountNumber === value ? "" : current.toAccountNumber,
        };
      }

      return { ...current, [name]: value };
    });
  };

  const submitTransfer = async (event, confirmed = false) => {
    event?.preventDefault();
    if (transferLocks.current.beneficiary) return;

    setMessage("");
    setError("");

    if (
      !selectedBeneficiary ||
      !effectiveFormData.fromAccountNumber ||
      !effectiveFormData.toAccountNumber ||
      !formData.amount
    ) {
      toast.warning("Select a beneficiary, source account, destination account, and amount.");
      return;
    }

    if (!confirmed) {
      setTransferReview({
        mode: "beneficiary",
        title: "Confirm Payee Transfer",
        from: accountSelectLabel(selectedFromAccount),
        to: `${selectedBeneficiary.name} / ${maskAccountNumber(effectiveFormData.toAccountNumber)}`,
        amount: beneficiaryTransferAmount,
        note:
          overdraftNeeded > 0
            ? `${formatCurrency(overdraftNeeded)} will be drawn from overdraft for this transfer.`
            : "This transfer will be covered by your available account balance.",
      });
      return;
    }

    try {
      setTransferReview(null);
      transferLocks.current.beneficiary = true;
      setIsTransferring(true);
      const { data } = await api.post("/transfers", {
        ...effectiveFormData,
        idempotencyKey: createTransferIdempotencyKey(),
      });
      const isPendingApproval = data.transaction?.status === "pending" || data.approval;

      const successMessage = isPendingApproval
        ? `${formatCurrency(formData.amount)} is pending manager approval.`
        : `${formatCurrency(formData.amount)} transferred to ${selectedBeneficiary.name}.`;
      setMessage(successMessage);
      toast[isPendingApproval ? "info" : "success"](successMessage);
      if (!isPendingApproval) {
        const nextUser = {
          ...user,
          account: data.account,
          accounts: data.accounts,
          totalTransfers: (user?.totalTransfers || 0) + 1,
        };

        setSessionUser(nextUser);
      }
      setFormData((current) => ({
        ...current,
        beneficiaryId: "",
        toAccountNumber: "",
        amount: "",
        remarks: "",
      }));
    } catch (transferError) {
      const errorMessage = transferError.response?.data?.message || "Transfer failed.";
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      transferLocks.current.beneficiary = false;
      setIsTransferring(false);
    }
  };

  const submitOwnTransfer = async (event, confirmed = false) => {
    event?.preventDefault();
    if (transferLocks.current.own) return;

    setMessage("");
    setError("");

    if (userAccounts.length < 2) {
      const errorMessage = "You need at least two accounts for own account transfer.";
      setError(errorMessage);
      toast.warning(errorMessage);
      return;
    }

    if (
      !effectiveOwnFormData.fromAccountNumber ||
      !effectiveOwnFormData.toAccountNumber ||
      !ownFormData.amount
    ) {
      const errorMessage = "Select both accounts and enter an amount.";
      setError(errorMessage);
      toast.warning(errorMessage);
      return;
    }

    if (effectiveOwnFormData.fromAccountNumber === effectiveOwnFormData.toAccountNumber) {
      const errorMessage = "From and to accounts cannot be the same.";
      setError(errorMessage);
      toast.warning(errorMessage);
      return;
    }

    if (ownTransferAmount < 1) {
      const errorMessage = "Enter an amount greater than 0.";
      setError(errorMessage);
      toast.warning(errorMessage);
      return;
    }

    if (ownTransferAmount > Number(selectedOwnFromAccount?.balance || 0)) {
      const errorMessage = "Insufficient balance. OD is not available for own account transfer.";
      setError(errorMessage);
      toast.warning(errorMessage);
      return;
    }

    if (!confirmed) {
      setTransferReview({
        mode: "own",
        title: "Confirm Own Account Transfer",
        from: accountSelectLabel(selectedOwnFromAccount),
        to: accountSelectLabel(selectedOwnToAccount),
        amount: ownTransferAmount,
        note: "OD and manager approval are not applied to own account transfers.",
      });
      return;
    }

    try {
      setTransferReview(null);
      transferLocks.current.own = true;
      setIsOwnTransferring(true);
      const { data } = await api.post("/transfers/own-account", {
        ...effectiveOwnFormData,
        idempotencyKey: createTransferIdempotencyKey(),
      });

      const successMessage = `${formatCurrency(ownFormData.amount)} moved from ${selectedOwnFromAccount?.accountType || "account"} to ${selectedOwnToAccount?.accountType || "account"}.`;
      setMessage(successMessage);
      toast.success(successMessage);
      const nextUser = {
        ...user,
        account: data.account,
        accounts: data.accounts,
        totalTransfers: (user?.totalTransfers || 0) + 1,
      };

      setSessionUser(nextUser);
      setOwnFormData((current) => ({ ...current, amount: "", remarks: "" }));
    } catch (transferError) {
      const errorMessage =
        transferError.response?.data?.message || "Own account transfer failed.";
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      transferLocks.current.own = false;
      setIsOwnTransferring(false);
    }
  };

  const totalBalance = userAccounts.reduce(
    (sum, account) => sum + Number(account.balance || 0),
    0
  );

  return (
    <DashboardLayout>
      <PageContent>
        <PageHeader
          title="Transfer Funds"
          subtitle={`Move funds between your accounts or to saved ${BANK_NAME} payees.`}
        />

        <div className="stat-grid">
          <StatsCard
            title="Available Balance"
            value={formatCurrency(totalBalance)}
            icon={Wallet}
            accent="bg-blue-500"
            iconTone="bg-blue-50 text-blue-600"
            badge={{ text: `${userAccounts.length} account${userAccounts.length === 1 ? "" : "s"}`, tone: "neutral" }}
          />
          <StatsCard
            title="Per Transfer Limit"
            value={selectedTransferLimit > 0 ? formatCurrency(selectedTransferLimit) : "No limit"}
            icon={ArrowLeftRight}
            accent="bg-amber-500"
            iconTone="bg-amber-50 text-amber-600"
            footer={{ text: "For the selected account" }}
          />
        </div>

        <SectionCard
          title={transferMode === "own" ? "Own Account Transfer" : "Payee Transfer"}
          subtitle={
            transferMode === "own"
              ? "Move funds instantly between your own accounts"
              : "Send funds to a saved beneficiary"
          }
        >
          {message && <div className="alert-success mb-6">{message}</div>}
          {error && <div className="alert-error mb-6">{error}</div>}

          <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTransferMode("beneficiary");
                setMessage("");
                setError("");
              }}
              className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
                transferMode === "beneficiary"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Beneficiary
            </button>
            <button
              type="button"
              onClick={() => {
                setTransferMode("own");
                setMessage("");
                setError("");
              }}
              className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
                transferMode === "own"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Own Account
            </button>
          </div>

          {transferMode === "beneficiary" ? (
            <form onSubmit={submitTransfer} className="grid grid-cols-1 gap-x-5 gap-y-5 lg:grid-cols-2">

        <label className="label-field">
          <span>From Account<RequiredMark /></span>
          {hasMultipleUserAccounts ? (
            <select
              name="fromAccountNumber"
              value={effectiveFormData.fromAccountNumber}
              onChange={handleChange}
              className="input-field"
            >
              <option value="">Select source account</option>
              {userAccounts.map((account) => (
                <option key={account.accountNumber} value={account.accountNumber}>
                  {accountSelectLabel(account)}
                </option>
              ))}
            </select>
          ) : (
            <div className="input-field bg-slate-100 font-semibold text-slate-600">
              {selectedFromAccount
                ? accountSelectLabel(selectedFromAccount)
                : "No active account"}
            </div>
          )}
          {selectedTransferLimit > 0 && (
            <span className="mt-2 block text-xs font-semibold text-slate-500">
              Per transfer limit: {formatCurrency(selectedTransferLimit)}. Higher amounts need manager approval.
            </span>
          )}
        </label>

        {selectedFromAccount && (
          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900 lg:col-span-2">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="font-semibold">Balance (Rs.)</p>
                <p className="mt-1 text-lg font-bold">{formatCurrency(selectedBalance)}</p>
              </div>
              <div>
                <p className="font-semibold">OD Available (Rs.)</p>
                <p className="mt-1 text-lg font-bold">{formatCurrency(selectedOdAvailable)}</p>
              </div>
              <div>
                <p className="font-semibold">OD Uses (/month)</p>
                <p className="mt-1 text-lg font-bold">
                  {selectedFromAccount.odCountThisMonth || 0} / {selectedFromAccount.odMonthlyUseLimit ?? 3}
                </p>
              </div>
            </div>
            {beneficiaryTransferAmount > 0 && (
              <p className="mt-3 font-semibold">
                {overdraftNeeded > 0
                  ? `${formatCurrency(overdraftNeeded)} will use OD from this ${selectedFromAccount.accountType} account.`
                  : "This transfer can be covered by the selected account balance."}
              </p>
            )}
            {selectedFromAccount.odBlocked && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">
                OD is blocked for this account until the next monthly reset.
              </p>
            )}
          </div>
        )}

        <label className="label-field">
          <span>Beneficiary<RequiredMark /></span>
          <select
            name="beneficiaryId"
            value={effectiveFormData.beneficiaryId}
            onChange={handleChange}
            className="input-field"
            disabled={beneficiaries.length === 0}
          >
            <option value="">Select beneficiary</option>
            {beneficiaries.length === 0 && (
              <option value="">No saved beneficiaries</option>
            )}
            {beneficiaries.map((beneficiary) => (
              <option key={beneficiary.id} value={beneficiary.id}>
                {beneficiary.name}
              </option>
            ))}
          </select>
        </label>

        {hasMultipleBeneficiaryAccounts ? (
          <label className="label-field">
            <span>Beneficiary Account<RequiredMark /></span>
            <select
              name="toAccountNumber"
              value={effectiveFormData.toAccountNumber}
              onChange={handleChange}
              className="input-field"
            >
              <option value="">Select beneficiary account</option>
              {beneficiaryAccounts.map((account) => (
                <option key={account.accountNumber} value={account.accountNumber}>
                  {account.accountType || "Account"} - {maskAccountNumber(account.accountNumber)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="label-field">
            <span>Beneficiary Account</span>
            <div className="input-field bg-slate-100 font-semibold text-slate-600">
              {beneficiaryAccounts[0]
                ? `${beneficiaryAccounts[0].accountType || "Account"} - ${maskAccountNumber(beneficiaryAccounts[0].accountNumber)}`
                : "No beneficiary account selected"}
            </div>
          </div>
        )}

        <label className="label-field">
          <span>Amount<RequiredMark /></span>
          <input
            name="amount"
            type="number"
            min="1"
            value={formData.amount}
            onChange={handleChange}
            className="input-field"
            placeholder="Enter amount"
          />
        </label>

        <label className="label-field lg:col-span-2">
          Remarks
          <input
            name="remarks"
            value={formData.remarks}
            onChange={handleChange}
            className="input-field"
            placeholder="Optional note"
          />
        </label>

            <button
              type="submit"
              className="btn-primary w-full lg:col-span-2 lg:w-fit"
              disabled={beneficiaries.length === 0 || isTransferring}
            >
              {isTransferring ? "Processing..." : "Send Transfer Request"}
            </button>
          </form>
          ) : (
            <form onSubmit={submitOwnTransfer} className="grid grid-cols-1 gap-x-5 gap-y-5 lg:grid-cols-2">
              {userAccounts.length < 2 && (
                <div className="alert-error lg:col-span-2">
                  You need at least two accounts to transfer money between your own accounts.
                </div>
              )}

              <label className="label-field">
                <span>From Account<RequiredMark /></span>
                <select
                  name="fromAccountNumber"
                  value={effectiveOwnFormData.fromAccountNumber}
                  onChange={handleOwnChange}
                  className="input-field"
                  disabled={userAccounts.length < 2}
                >
                  <option value="">Select source account</option>
                  {userAccounts.map((account) => (
                    <option key={account.accountNumber} value={account.accountNumber}>
                      {accountSelectLabel(account)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="label-field">
                <span>To Account<RequiredMark /></span>
                <select
                  name="toAccountNumber"
                  value={effectiveOwnFormData.toAccountNumber}
                  onChange={handleOwnChange}
                  className="input-field"
                  disabled={userAccounts.length < 2}
                >
                  <option value="">Select destination account</option>
                  {userAccounts
                    .filter((account) => !effectiveOwnFormData.fromAccountNumber || account.accountNumber !== effectiveOwnFormData.fromAccountNumber)
                    .map((account) => (
                      <option key={account.accountNumber} value={account.accountNumber}>
                        {accountSelectLabel(account)}
                      </option>
                    ))}
                </select>
              </label>

              <label className="label-field">
                <span>Amount<RequiredMark /></span>
                <input
                  name="amount"
                  type="number"
                  min="1"
                  value={ownFormData.amount}
                  onChange={handleOwnChange}
                  className="input-field"
                  placeholder="Enter amount"
                  disabled={userAccounts.length < 2}
                />
              </label>

              {selectedOwnFromAccount && selectedOwnToAccount && ownTransferAmount > 0 && (
                <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900 lg:col-span-2">
                  <p className="font-bold">Transfer Preview</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="font-semibold">{selectedOwnFromAccount.accountType} after transfer</p>
                      <p className="mt-1 text-lg font-bold">
                        {formatCurrency(
                          Math.max(0, Number(selectedOwnFromAccount.balance || 0) - ownTransferAmount)
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold">{selectedOwnToAccount.accountType} after transfer</p>
                      <p className="mt-1 text-lg font-bold">
                        {formatCurrency(Number(selectedOwnToAccount.balance || 0) + ownTransferAmount)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 font-semibold">
                    OD and manager approval are not applied to own account transfers.
                  </p>
                </div>
              )}

              <label className="label-field">
                Remarks
                <input
                  name="remarks"
                  value={ownFormData.remarks}
                  onChange={handleOwnChange}
                  className="input-field"
                  placeholder="Optional note"
                  disabled={userAccounts.length < 2}
                />
              </label>

              <button
                type="submit"
                className="btn-primary w-full lg:col-span-2 lg:w-fit"
                disabled={userAccounts.length < 2 || isOwnTransferring}
              >
                {isOwnTransferring ? "Processing..." : "Transfer Between Own Accounts"}
              </button>
            </form>
          )}
        </SectionCard>

        {transferReview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">
                Review before sending
              </p>
              <h2 className="mt-2 text-2xl font-black text-slate-950">
                {transferReview.title}
              </h2>
              <div className="mt-5 space-y-3 rounded-xl border border-bank-card-border bg-bank-surface p-4">
                <div className="flex justify-between gap-4">
                  <span className="text-sm font-bold text-slate-500">From</span>
                  <span className="text-right text-sm font-black text-slate-900">
                    {transferReview.from}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-sm font-bold text-slate-500">To</span>
                  <span className="text-right text-sm font-black text-slate-900">
                    {transferReview.to}
                  </span>
                </div>
                <div className="flex justify-between gap-4 border-t border-slate-200 pt-3">
                  <span className="text-sm font-bold text-slate-500">Amount</span>
                  <span className="text-right text-lg font-black text-slate-950">
                    {formatCurrency(transferReview.amount)}
                  </span>
                </div>
              </div>
              <p className="mt-4 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                {transferReview.note}
              </p>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setTransferReview(null)}
                  className="btn-secondary justify-center"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={() =>
                    transferReview.mode === "own"
                      ? submitOwnTransfer(null, true)
                      : submitTransfer(null, true)
                  }
                  className="btn-primary justify-center"
                  disabled={isTransferring || isOwnTransferring}
                >
                  {isTransferring || isOwnTransferring ? "Processing..." : "Confirm & Send"}
                </button>
              </div>
            </div>
          </div>
        )}
      </PageContent>
    </DashboardLayout>
  );
};

export default TransferFunds;
