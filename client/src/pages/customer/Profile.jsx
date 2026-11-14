import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  BadgeIndianRupee,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Landmark,
  Lock,
  Pencil,
  Save,
  ShieldCheck,
  Sparkles,
  UserCircle,
  X,
  Zap,
} from "lucide-react";
import api from "../../api/axios";
import PageContent from "../../components/ui/PageContent";
import PageHeader from "../../components/ui/PageHeader";
import SectionCard from "../../components/ui/SectionCard";
import { useToast } from "../../components/ui/useToast";
import DashboardLayout from "../../layouts/DashboardLayout";
import { useAuth } from "../../context/useAuth";
import { BANK_NAME } from "../../utils/format";

const RequiredMark = () => <span className="ml-1 text-sm font-black text-red-600">*</span>;

const Profile = () => {
  const toast = useToast();
  const { user, setSessionUser } = useAuth();
  const initialUserRef = useRef(user);
  const setSessionUserRef = useRef(setSessionUser);
  const [profileUser, setProfileUser] = useState(user);
  const [draftProfile, setDraftProfile] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState("details"); // 'details' | 'security' | 'privileges' | 'kyc' | 'alerts'
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [copiedField, setCopiedField] = useState(null);
  const [passwordStep, setPasswordStep] = useState("details");
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
    otp: "",
  });
  const [visiblePasswords, setVisiblePasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [passwordLoading, setPasswordLoading] = useState(false);

  const passwordMetrics = useMemo(() => {
    const pwd = passwordForm.newPassword || "";
    const hasMinLength = pwd.length >= 8;
    const hasUppercase = /[A-Z]/.test(pwd);
    const hasLowercase = /[a-z]/.test(pwd);
    const hasNumber = /[0-9]/.test(pwd);
    const hasSpecial = /[^A-Za-z0-9]/.test(pwd);

    let score = 0;
    if (pwd.length > 0) {
      if (hasMinLength) score += 1;
      if (hasUppercase && hasLowercase) score += 1;
      if (hasNumber) score += 1;
      if (hasSpecial) score += 1;
    }

    let strengthLabel = "";
    let strengthColorText = "";
    let strengthColorBg = "";

    switch (score) {
      case 1:
        strengthLabel = "Weak";
        strengthColorText = "text-rose-600";
        strengthColorBg = "bg-rose-500";
        break;
      case 2:
        strengthLabel = "Fair";
        strengthColorText = "text-amber-600";
        strengthColorBg = "bg-amber-500";
        break;
      case 3:
        strengthLabel = "Good";
        strengthColorText = "text-blue-600";
        strengthColorBg = "bg-blue-500";
        break;
      case 4:
        strengthLabel = "Strong";
        strengthColorText = "text-emerald-600";
        strengthColorBg = "bg-emerald-500";
        break;
      default:
        strengthLabel = "";
        strengthColorText = "";
        strengthColorBg = "";
    }

    const confirmValue = passwordForm.confirmPassword || "";
    const passwordsMatch = confirmValue.length > 0 && pwd === confirmValue;

    return {
      hasMinLength,
      hasUppercase,
      hasLowercase,
      hasNumber,
      hasSpecial,
      score,
      strengthLabel,
      strengthColorText,
      strengthColorBg,
      passwordsMatch,
    };
  }, [passwordForm.newPassword, passwordForm.confirmPassword]);

  useEffect(() => {
    let isMounted = true;

    api
      .get("/users/me")
      .then(({ data }) => {
        if (isMounted) {
          setProfileUser(data.user);
          setSessionUserRef.current(data.user);
        }
      })
      .catch(() => {
        if (isMounted) {
          setProfileUser(initialUserRef.current);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const profileFromUser = useMemo(() => {
    if (!profileUser) {
      return {
        name: "",
        email: "",
        customerId: "",
        panNumber: "",
        aadhaarNumber: "",
        accountType: "",
        bankName: BANK_NAME,
        ifsc: "",
        phone: "",
        address: "",
        classification: "regular",
        notificationPreferences: {
          inApp: true,
          email: true,
          transferAlerts: true,
          loanAlerts: true,
          depositAlerts: true,
          securityAlerts: true,
        },
      };
    }

    const primaryAccount = profileUser.account || profileUser.accounts?.[0] || {};

    return {
      name: profileUser.name || "",
      email: profileUser.email || "",
      customerId: profileUser.customerId || "",
      panNumber: profileUser.panNumber || "",
      aadhaarNumber: profileUser.aadhaarNumber || "",
      accountType: profileUser.accountType || primaryAccount.accountType || "",
      bankName: primaryAccount.bankName || BANK_NAME,
      ifsc: primaryAccount.ifsc || "",
      phone: profileUser.phone || "",
      address: profileUser.address || "",
      classification: profileUser.customerClassification || profileUser.classification || "regular",
      notificationPreferences: {
        inApp: profileUser.notificationPreferences?.inApp !== false,
        email: profileUser.notificationPreferences?.email !== false,
        transferAlerts: profileUser.notificationPreferences?.transferAlerts !== false,
        loanAlerts: profileUser.notificationPreferences?.loanAlerts !== false,
        depositAlerts: profileUser.notificationPreferences?.depositAlerts !== false,
        securityAlerts: profileUser.notificationPreferences?.securityAlerts !== false,
      },
    };
  }, [profileUser]);

  const profile = isEditing ? draftProfile || profileFromUser : profileFromUser;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setDraftProfile((current) => ({ ...(current || profileFromUser), [name]: value }));
  };

  const updatePasswordForm = (field, value) => {
    setPasswordForm((current) => ({ ...current, [field]: value }));
  };

  const updateNotificationPreference = (field, checked) => {
    setDraftProfile((current) => {
      const source = current || profileFromUser;

      return {
        ...source,
        notificationPreferences: {
          ...(source.notificationPreferences || {}),
          [field]: checked,
        },
      };
    });
  };

  const togglePasswordVisibility = (field) => {
    setVisiblePasswords((current) => ({
      ...current,
      [field]: !current[field],
    }));
  };

  const copyToClipboard = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast.success(`${fieldName} copied to clipboard.`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const sendPasswordOtp = async (event) => {
    event?.preventDefault();

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.warning("New password and confirm password must match.");
      return;
    }

    setPasswordLoading(true);

    try {
      const { data } = await api.post("/auth/password/send-otp", {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });

      toast.success(data.message || "OTP sent to your registered email.");
      updatePasswordForm("otp", "");
      setPasswordStep("otp");
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to send OTP.");
    } finally {
      setPasswordLoading(false);
    }
  };

  const editPasswordDetails = () => {
    setPasswordStep("details");
    updatePasswordForm("otp", "");
  };

  const verifyPasswordOtp = async (event) => {
    event.preventDefault();
    setPasswordLoading(true);

    try {
      const { data } = await api.post("/auth/password/verify-otp", {
        otp: passwordForm.otp,
      });

      toast.success(data.message || "Password changed successfully.");
      if (data.user) {
        setSessionUser(data.user);
        setProfileUser(data.user);
      }
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
        otp: "",
      });
      setPasswordStep("details");
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to change password.");
    } finally {
      setPasswordLoading(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();

    try {
      const { data } = await api.patch("/users/me", {
        name: profile.name,
        phone: profile.phone,
        address: profile.address,
        notificationPreferences: profile.notificationPreferences,
      });

      setProfileUser(data.user);
      setSessionUser(data.user);
      setIsEditing(false);
      setDraftProfile(null);
      setMessageType("success");
      setMessage(data.message || "Profile updated successfully.");
      toast.success(data.message || "Profile updated successfully.");
    } catch (error) {
      const errorMessage =
        error.response?.data?.message || "Unable to update profile.";
      setMessageType("error");
      setMessage(errorMessage);
      toast.error(errorMessage);
    }
  };

  const detailGroups = [
    {
      title: "Editable Contact Details",
      fields: [
        { key: "name", label: "Full Name", editable: true },
        { key: "phone", label: "Phone Number", editable: true },
        { key: "address", label: "Address", editable: true, wide: true },
      ],
    },
    {
      title: "Verified Identity",
      fields: [
        { key: "customerId", label: "Customer ID" },
        { key: "email", label: "Email ID" },
        { key: "panNumber", label: "PAN Number" },
        { key: "aadhaarNumber", label: "Aadhaar Number" },
      ],
    },
    {
      title: "Bank Account Details",
      fields: [
        { key: "accountType", label: "Account Type" },
        { key: "bankName", label: "Bank Name" },
        { key: "ifsc", label: "IFSC" },
      ],
    },
  ];

  const notificationOptions = [
    { key: "inApp", label: "In-app alerts", helper: "Show alerts in the dashboard alert center." },
    { key: "email", label: "Email alerts", helper: "Allow email delivery for important banking updates." },
    { key: "transferAlerts", label: "Transfer alerts", helper: "Transfers, approvals, and rejection decisions." },
    { key: "loanAlerts", label: "Loan alerts", helper: "Applications, documents, EMI, part-payment, and closure updates." },
    { key: "depositAlerts", label: "Deposit alerts", helper: "FD/RD approvals, installments, maturity, payout, and renewal updates." },
    { key: "securityAlerts", label: "Security alerts", helper: "Password, session, and sensitive profile updates." },
  ];

  const classificationTier = (profile.classification || "regular").toLowerCase();
  const tierBadgeLabel = `${classificationTier.toUpperCase()} TIER`;

  const tabs = [
    { id: "details", label: "Personal Details", icon: UserCircle },
    { id: "security", label: "Security & Password", icon: KeyRound },
    { id: "privileges", label: "Tier & Privileges", icon: Award },
    { id: "kyc", label: "KYC & Verification", icon: IdCard },
  ];

  return (
    <DashboardLayout>
      <PageContent>
        <PageHeader title="Profile" subtitle="Manage your personal details, contact information, and account identity." />

        {/* 1. Hero Cover Banner & Avatar Card */}
        <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 sm:p-8 text-white shadow-xl">
          {/* Subtle Background Glow Elements */}
          <div className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -left-10 -bottom-10 h-64 w-64 rounded-full bg-purple-500/10 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            {/* User Avatar & Title Info */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-3xl font-extrabold text-white shadow-lg shadow-blue-500/20 ring-4 ring-white/10">
                {profile.name ? profile.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) : "U"}
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-slate-900" title="Account Verified">
                  <Check size={14} className="stroke-[3]" />
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-black tracking-tight text-white">{profile.name || "Customer Name"}</h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-extrabold text-amber-300 ring-1 ring-amber-400/30">
                    <Sparkles size={13} />
                    {tierBadgeLabel}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-300">{profile.email}</p>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold text-slate-400">
                  <span>Customer ID: <strong className="text-white">{profile.customerId || "—"}</strong></span>
                  <span>•</span>
                  <span>Bank: <strong className="text-white">{profile.bankName || BANK_NAME}</strong></span>
                </div>
              </div>
            </div>

            {/* Quick Actions & Edit Toggle */}
            <div className="flex items-center gap-3 pt-4 lg:pt-0 border-t border-white/10 lg:border-t-0">
              <button
                type="button"
                onClick={() => {
                  setIsEditing((current) => {
                    if (!current) {
                      setDraftProfile(profileFromUser);
                    } else {
                      setDraftProfile(null);
                    }
                    return !current;
                  });
                  setMessage("");
                  setActiveTab("details");
                }}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                  isEditing
                    ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30"
                    : "bg-white text-slate-900 shadow-md hover:bg-slate-100"
                }`}
              >
                {isEditing ? <X size={16} /> : <Pencil size={16} />}
                {isEditing ? "Cancel Editing" : "Edit Profile"}
              </button>
            </div>
          </div>
        </div>

        {/* 2. Interactive Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200/80 pb-3 pt-2 no-scrollbar">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all shrink-0 ${
                  isActive
                    ? "bg-bank-sidebar text-white shadow-sm ring-2 ring-bank-sidebar/20"
                    : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Personal & Contact Details */}
        {activeTab === "details" && (
          <SectionCard
            title="Personal & Contact Details"
            subtitle="Review verified identity details and update your editable contact information."
          >
            <form onSubmit={saveProfile}>
              {message && (
                <div className={`${messageType === "success" ? "alert-success" : "alert-error"} mb-6`}>
                  {message}
                </div>
              )}

              <div className="space-y-6">
                {detailGroups.map((group) => (
                  <section
                    key={group.title}
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 border-b border-slate-200/60 pb-3">
                      <IdCard size={18} className="text-bank-sidebar" />
                      <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
                    </div>

                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      {group.fields.map((field) => (
                        <label
                          key={field.key}
                          className={`label-field ${field.wide ? "md:col-span-2" : ""}`}
                        >
                          {field.label}
                          <input
                            name={field.key}
                            value={profile[field.key] || ""}
                            onChange={handleChange}
                            disabled={!isEditing || !field.editable}
                            className="input-field disabled:bg-white/80 disabled:text-slate-700"
                          />
                        </label>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              {isEditing && (
                <div className="pt-4">
                  <button type="submit" className="btn-primary">
                    <Save size={18} />
                    Save Changes
                  </button>
                </div>
              )}
            </form>
          </SectionCard>
        )}

        {/* Tab 2: Security & Password */}
        {activeTab === "security" && (
          <SectionCard
            title="Change Password & Security"
            subtitle="Verify password updates via email OTP and inspect live password strength metrics."
          >
            <form
              onSubmit={passwordStep === "details" ? sendPasswordOtp : verifyPasswordOtp}
              className="space-y-6"
            >
              <section className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-5 shadow-xs">
                {/* Step Header */}
                <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-bank-sidebar/10 text-bank-sidebar">
                      {passwordStep === "details" ? <KeyRound size={20} /> : <ShieldCheck size={20} />}
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {passwordStep === "details" ? "Password Details" : "OTP Security Verification"}
                      </h2>
                      <p className="text-xs font-medium text-slate-500">
                        {passwordStep === "details"
                          ? "Enter your current password and create a strong new password"
                          : "Enter the code sent to your registered email address"}
                      </p>
                    </div>
                  </div>

                  {/* Step Badges */}
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                        passwordStep === "details"
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {passwordStep === "otp" ? <Check size={14} /> : <span className="font-bold">1</span>}
                      Password Details
                    </span>
                    <span className="text-slate-300">→</span>
                    <span
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                        passwordStep === "otp"
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span className="font-bold">2</span>
                      OTP Verification
                    </span>
                  </div>
                </div>

                {passwordStep === "details" ? (
                  <div className="space-y-5">
                    {/* Current Password */}
                    <div>
                      <label className="label-field">
                        <span>Current Password<RequiredMark /></span>
                        <div className="relative">
                          <input
                            type={visiblePasswords.current ? "text" : "password"}
                            value={passwordForm.currentPassword}
                            onChange={(event) =>
                              updatePasswordForm("currentPassword", event.target.value)
                            }
                            className="input-field !pr-11"
                            placeholder="Enter your current password"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility("current")}
                            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                          >
                            {visiblePasswords.current ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </label>
                    </div>

                    {/* Side-by-Side New & Confirm Password */}
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      <div className="space-y-2">
                        <label className="label-field">
                          <span>New Password<RequiredMark /></span>
                          <div className="relative">
                            <input
                              type={visiblePasswords.next ? "text" : "password"}
                              value={passwordForm.newPassword}
                              onChange={(event) =>
                                updatePasswordForm("newPassword", event.target.value)
                              }
                              className="input-field !pr-11"
                              placeholder="Enter new password"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => togglePasswordVisibility("next")}
                              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            >
                              {visiblePasswords.next ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        </label>

                        {/* Live Password Strength Meter */}
                        {passwordForm.newPassword && (
                          <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 space-y-2 text-xs shadow-xs">
                            <div className="flex items-center justify-between font-semibold">
                              <span className="text-slate-600">Password Strength</span>
                              <span className={`font-bold ${passwordMetrics.strengthColorText}`}>
                                {passwordMetrics.strengthLabel}
                              </span>
                            </div>
                            <div className="grid grid-cols-4 gap-1.5">
                              {[1, 2, 3, 4].map((step) => (
                                <div
                                  key={step}
                                  className={`h-1.5 rounded-full transition-all duration-300 ${
                                    step <= passwordMetrics.score
                                      ? passwordMetrics.strengthColorBg
                                      : "bg-slate-200"
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <label className="label-field">
                          <span>Confirm New Password<RequiredMark /></span>
                          <div className="relative">
                            <input
                              type={visiblePasswords.confirm ? "text" : "password"}
                              value={passwordForm.confirmPassword}
                              onChange={(event) =>
                                updatePasswordForm("confirmPassword", event.target.value)
                              }
                              className="input-field !pr-11"
                              placeholder="Re-enter new password"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => togglePasswordVisibility("confirm")}
                              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            >
                              {visiblePasswords.confirm ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        </label>

                        {/* Password Match Status Badge */}
                        {passwordForm.confirmPassword && (
                          <div className="pt-1">
                            {passwordMetrics.passwordsMatch ? (
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-3 py-2 rounded-lg">
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                                <span>Passwords match perfectly</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200/80 px-3 py-2 rounded-lg">
                                <AlertCircle size={14} className="text-rose-600 shrink-0" />
                                <span>Passwords do not match</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-blue-100 bg-blue-50/80 p-4">
                      <p className="text-sm font-semibold text-slate-800">
                        OTP was sent to your registered email:{" "}
                        <span className="font-bold text-blue-900">{profile.email || "your email"}</span>.
                      </p>
                    </div>

                    <label className="label-field max-w-sm">
                      <span>Email OTP<RequiredMark /></span>
                      <input
                        value={passwordForm.otp}
                        onChange={(event) =>
                          updatePasswordForm("otp", event.target.value.replace(/\D/g, ""))
                        }
                        className="input-field tracking-widest text-center text-lg font-mono"
                        maxLength={6}
                        placeholder="000000"
                        required
                      />
                    </label>
                  </div>
                )}
              </section>

              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className="btn-primary shadow-sm" disabled={passwordLoading}>
                  {passwordStep === "details" ? <KeyRound size={18} /> : <ShieldCheck size={18} />}
                  {passwordLoading
                    ? "Please wait..."
                    : passwordStep === "details"
                      ? "Send OTP"
                      : "Verify & Change Password"}
                </button>

                {passwordStep === "otp" && (
                  <button
                    type="button"
                    onClick={editPasswordDetails}
                    className="btn-secondary"
                    disabled={passwordLoading}
                  >
                    Edit Password Details
                  </button>
                )}
              </div>
            </form>
          </SectionCard>
        )}

        {/* Tab 3: Tier & Privileges Card (Option 5) */}
        {activeTab === "privileges" && (
          <SectionCard
            title="Real-Time Account Tier & Privileges"
            subtitle="Explore your customer classification benefits, daily limits, and fee waivers."
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {/* Card 1: Tier Overview */}
              <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-900 to-blue-950 p-5 text-white shadow-md space-y-4">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-amber-300 border border-white/10">
                    {tierBadgeLabel}
                  </span>
                  <Award size={22} className="text-amber-400" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Account Classification</p>
                  <h3 className="text-xl font-black text-white mt-1 capitalize">{profile.classification || "Regular"} Member</h3>
                </div>
                <p className="text-xs text-slate-300 font-medium leading-relaxed">
                  Your classification is computed in real-time based on average quarterly balance, transaction history, and credit rating.
                </p>
              </div>

              {/* Card 2: Transfer & Overdraft Limits */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Zap size={20} />
                  </div>
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
                    High Limit
                  </span>
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Daily Transfer Limit</p>
                  <h3 className="text-xl font-bold text-slate-900 mt-1">₹5,00,000 / Day</h3>
                </div>
                <p className="text-xs text-slate-500 font-medium leading-relaxed">
                  Enjoy instant NEFT, RTGS, and IMPS transfer limits with zero per-transaction surcharge.
                </p>
              </div>

              {/* Card 3: Priority Processing */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                    <Landmark size={20} />
                  </div>
                  <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-100">
                    Priority
                  </span>
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Loan & Deposit Perks</p>
                  <h3 className="text-xl font-bold text-slate-900 mt-1">Priority Desk</h3>
                </div>
                <p className="text-xs text-slate-500 font-medium leading-relaxed">
                  Pre-approved loan underwriting, reduced overdraft interest, and zero processing fee on FD/RDs.
                </p>
              </div>
            </div>
          </SectionCard>
        )}

        {/* Tab 4: KYC & Verification */}
        {activeTab === "kyc" && (
          <SectionCard
            title="KYC & Identity Verification"
            subtitle="Verified government documents linked to your banking identity."
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* PAN Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 font-bold">
                      PAN
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Permanent Account Number</h4>
                      <p className="text-xs text-slate-500 font-semibold">Income Tax Dept. Verified</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                    <Check size={14} /> Verified
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-white p-3 border border-slate-200/80">
                  <span className="font-mono text-sm font-bold text-slate-900 tracking-wider">
                    {profile.panNumber || "ABCDE1234F"}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(profile.panNumber || "ABCDE1234F", "PAN Number")}
                    className="flex items-center gap-1 text-xs font-bold text-bank-sidebar hover:underline"
                  >
                    <Copy size={14} />
                    {copiedField === "PAN Number" ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

              {/* Aadhaar Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-800 font-bold">
                      UID
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Aadhaar Number</h4>
                      <p className="text-xs text-slate-500 font-semibold">UIDAI Biometric Verified</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                    <Check size={14} /> Verified
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-white p-3 border border-slate-200/80">
                  <span className="font-mono text-sm font-bold text-slate-900 tracking-wider">
                    {profile.aadhaarNumber ? `XXXX-XXXX-${profile.aadhaarNumber.slice(-4)}` : "XXXX-XXXX-8901"}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(profile.aadhaarNumber || "123456788901", "Aadhaar Number")}
                    className="flex items-center gap-1 text-xs font-bold text-bank-sidebar hover:underline"
                  >
                    <Copy size={14} />
                    {copiedField === "Aadhaar Number" ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>
            </div>
          </SectionCard>
        )}
      </PageContent>
    </DashboardLayout>
  );
};

export default Profile;
