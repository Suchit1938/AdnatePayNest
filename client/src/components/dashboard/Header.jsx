import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bell,
  Search,
  ShieldCheck,
  User,
  ChevronDown,
  ArrowLeftRight,
  WalletCards,
  BadgeIndianRupee,
  ReceiptText,
  X,
} from "lucide-react";
import { useAuth } from "../../context/useAuth";

const Header = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const initials = (user?.name || "U")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const rolePathMap = {
    customer: "/notifications",
    admin: "/admin/notifications",
    manager: "/manager/notifications",
  };

  const profilePathMap = {
    customer: "/profile",
    admin: "/admin/profile",
    manager: "/manager/profile",
  };

  const quickSearchLinks = [
    { label: "My Accounts & Balance", path: "/accounts", icon: WalletCards, role: "customer" },
    { label: "Fund Transfers", path: "/transfer", icon: ArrowLeftRight, role: "customer" },
    { label: "Loans & Applications", path: "/loans", icon: BadgeIndianRupee, role: "customer" },
    { label: "Account Statements", path: "/statement", icon: ReceiptText, role: "customer" },
    { label: "System Control Center", path: "/admin", icon: ShieldCheck, role: "admin" },
    { label: "Manager Approvals", path: "/manager/approvals", icon: ShieldCheck, role: "manager" },
  ].filter((item) => !item.role || item.role === user?.role);

  const filteredLinks = quickSearchLinks.filter((item) =>
    item.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Keyboard shortcut listener (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const classification = user?.customerClassification || user?.role || "customer";

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        {/* Left: Global Search Trigger */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-1.5 text-xs font-semibold text-slate-500 transition-all hover:border-slate-300 hover:bg-slate-100/80 hover:text-slate-700"
          >
            <Search size={15} className="text-slate-400" />
            <span className="hidden sm:inline">Search accounts, transfers, loans...</span>
            <span className="sm:hidden">Search...</span>
            <kbd className="hidden sm:inline-block rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-400 shadow-xs border border-slate-200">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Right: Security Status, Notification Bell & User Pill */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Security Live Session Pill */}
          <div className="hidden md:flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>256-Bit Encrypted</span>
          </div>

          {/* Notification Bell Icon with Badge */}
          <Link
            to={rolePathMap[user?.role] || "/notifications"}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            title="View Notifications"
          >
            <Bell size={17} />
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
          </Link>

          {/* User Profile Dropdown Pill */}
          <Link
            to={profilePathMap[user?.role] || "/profile"}
            className="flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 pr-3 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-bank-sidebar text-xs font-bold text-white shadow-xs">
              {initials}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-bold text-slate-900 leading-tight">{user?.name || "User"}</p>
              <p className="text-[10px] font-semibold text-slate-500 capitalize leading-tight">
                {classification}
              </p>
            </div>
            <ChevronDown size={14} className="text-slate-400 hidden sm:block" />
          </Link>
        </div>
      </header>

      {/* Global Quick Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 pt-20 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 flex-1">
                <Search size={18} className="text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Type to search dashboard pages & features..."
                  className="w-full text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400"
                  autoFocus
                />
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1 max-h-60 overflow-y-auto">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-2 pb-1">
                Quick Jump Pages
              </p>
              {filteredLinks.length > 0 ? (
                filteredLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <Icon size={16} />
                      </div>
                      <span>{item.label}</span>
                    </button>
                  );
                })
              ) : (
                <p className="p-3 text-xs font-semibold text-slate-400 text-center">
                  No matching feature found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Header;
