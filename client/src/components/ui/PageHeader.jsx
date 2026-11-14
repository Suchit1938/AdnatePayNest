import { useNavigate, Link } from "react-router-dom";
import { ChevronRight, Bell } from "lucide-react";
import { useAuth } from "../../context/useAuth";

const NotificationBell = () => {
  const { user } = useAuth();
  if (!user) return null;

  const rolePathMap = {
    customer: "/notifications",
    admin: "/admin/notifications",
    manager: "/manager/notifications",
  };

  const targetPath = rolePathMap[user.role] || "/notifications";

  return (
    <Link
      to={targetPath}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-bank-card-border bg-white text-slate-600 shadow-sm transition hover:border-bank-accent/45 hover:bg-slate-50 hover:text-slate-900"
      title="View Alerts & Notifications"
    >
      <Bell size={18} />
      <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
    </Link>
  );
};

const UserProfilePill = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  if (!user) return null;

  const initials = (user.name || "U")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const profilePathMap = {
    customer: "/profile",
    admin: "/admin/profile",
    manager: "/manager/profile",
  };

  const targetPath = profilePathMap[user.role] || "/profile";

  return (
    <button
      type="button"
      onClick={() => navigate(targetPath)}
      className="flex items-center gap-3 rounded-full border border-bank-card-border bg-white p-2 pr-4 shadow-sm transition hover:border-bank-accent/45 shrink-0"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bank-sidebar text-xs font-bold text-white shadow-sm">
        {initials}
      </div>
      <div className="hidden text-left sm:block">
        <p className="text-xs font-bold leading-tight text-slate-800">{user.name}</p>
        <p className="mt-0.5 text-[10px] font-semibold leading-none text-slate-400">
          {user.email}
        </p>
      </div>
      <ChevronRight size={14} className="text-slate-400 shrink-0" />
    </button>
  );
};

const PageHeader = ({ eyebrow, title, subtitle, badge, showProfilePill = true, children }) => (
  <div className="flex min-w-0 flex-col items-stretch justify-between gap-4 border-b border-bank-card-border/70 pb-5 md:flex-row md:items-start md:pb-6">
    <div className="min-w-0 flex-1">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className={eyebrow ? "page-title mt-2" : "page-title"}>{title}</h1>
        {badge && (
          <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
            {badge}
          </span>
        )}
      </div>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    <div className="flex w-full min-w-0 flex-row flex-wrap items-center gap-3 md:w-auto md:justify-end shrink-0">
      {children}
      {showProfilePill && (
        <div className="flex items-center gap-3 shrink-0">
          <NotificationBell />
          <UserProfilePill />
        </div>
      )}
    </div>
  </div>
);

export default PageHeader;
