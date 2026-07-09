import { CheckCircle2, Circle, Clock3, XCircle } from "lucide-react";

const defaultSteps = [
  { key: "submitted", label: "Submitted", helper: "Application received" },
  { key: "under_review", label: "Document Review", helper: "Bank verification" },
  { key: "approved", label: "Sanctioned", helper: "Offer approved" },
  { key: "disbursed", label: "Disbursed", helper: "Funds released" },
  { key: "closed", label: "Closed", helper: "Loan completed" },
];

const LoanTimeline = ({ loan, steps = defaultSteps }) => {
  const stageIndex =
    loan?.status === "rejected"
      ? -1
      : Math.max(0, steps.findIndex((step) => step.key === loan?.status));

  return (
    <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-5">
      {steps.map((step, index) => {
        const isComplete = stageIndex >= index;
        const isCurrent = loan?.status === step.key;
        const isRejected = loan?.status === "rejected" && index === 1;
        const Icon = isRejected ? XCircle : isComplete ? CheckCircle2 : isCurrent ? Clock3 : Circle;

        return (
          <div
            key={step.key}
            className={`rounded-lg border px-3 py-3 ${
              isRejected
                ? "border-red-200 bg-red-50 text-red-800"
                : isCurrent
                  ? "border-blue-200 bg-blue-50 text-blue-800"
                  : isComplete
                    ? "border-emerald-100 bg-emerald-50 text-emerald-800"
                    : "border-bank-card-border bg-white text-slate-500"
            }`}
          >
            <div className="flex items-center gap-2">
              <Icon size={16} />
              <p className="text-xs font-bold uppercase tracking-[0.12em]">
                {isRejected ? "Rejected" : step.label}
              </p>
            </div>
            <p className="mt-1 text-xs font-semibold leading-4 opacity-80">
              {isRejected ? "Application stopped" : step.helper}
            </p>
          </div>
        );
      })}
    </div>
  );
};

export { defaultSteps as loanTimelineSteps };
export default LoanTimeline;
