import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";

import { AuthProvider } from "../context/AuthContext";
import ProtectedRoutes from "./ProtectedRoutes";

const Login = lazy(() => import("../pages/auth/Login"));
const ForcePasswordChange = lazy(() => import("../pages/auth/ForcePasswordChange"));
const AdminDashboard = lazy(() => import("../pages/admin/Dashboard"));
const AdminCustomers = lazy(() => import("../pages/admin/Customers"));
const AdminClassifications = lazy(() => import("../pages/admin/Classifications"));
const AdminReports = lazy(() => import("../pages/admin/Reports"));
const AdminSettlement = lazy(() => import("../pages/admin/Settlement"));
const AdminNotifications = lazy(() => import("../pages/admin/Notifications"));
const AdminProfile = lazy(() => import("../pages/admin/Profile"));
const AdminBusinessRules = lazy(() => import("../pages/admin/BusinessRules"));
const AdminFixedDeposits = lazy(() => import("../pages/admin/FixedDeposits"));
const ManagerDashboard = lazy(() => import("../pages/manager/Dashboard"));
const Dashboard = lazy(() => import("../pages/customer/Dashboard"));
const TransferFunds = lazy(() => import("../pages/customer/TransferFunds"));
const Transactions = lazy(() => import("../pages/customer/Transactions"));
const Notifications = lazy(() => import("../pages/customer/Notifications"));
const Accounts = lazy(() => import("../pages/customer/Accounts"));
const Beneficiaries = lazy(() => import("../pages/customer/Beneficiaries"));
const Statement = lazy(() => import("../pages/customer/Statement"));
const Profile = lazy(() => import("../pages/customer/Profile"));
const Overdraft = lazy(() => import("../pages/customer/Overdraft"));
const Loans = lazy(() => import("../pages/customer/Loans"));
const Deposits = lazy(() => import("../pages/customer/Deposits"));

const RouteFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-bank-surface px-4 text-center text-sm font-bold text-bank-eyebrow">
    Loading AdnatePayNest...
  </div>
);

const customerRoute = (element) => (
  <ProtectedRoutes allowedRoles={["customer"]}>
    {element}
  </ProtectedRoutes>
);

const adminRoute = (element) => (
  <ProtectedRoutes allowedRoles={["admin"]}>
    {element}
  </ProtectedRoutes>
);

const authenticatedRoute = (element) => (
  <ProtectedRoutes allowedRoles={["customer", "admin", "manager"]}>
    {element}
  </ProtectedRoutes>
);

const AppRoutes = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/force-password-change"
              element={authenticatedRoute(<ForcePasswordChange />)}
            />

            <Route path="/customer" element={<Navigate to="/" replace />} />

            <Route
              path="/admin"
              element={adminRoute(<AdminDashboard />)}
            />
            <Route
              path="/admin/users"
              element={adminRoute(<AdminCustomers />)}
            />
            <Route
              path="/admin/customers"
              element={adminRoute(<AdminCustomers managementMode="customers" />)}
            />
            <Route
              path="/admin/managers"
              element={adminRoute(<AdminCustomers managementMode="managers" />)}
            />
            <Route
              path="/admin/classifications"
              element={adminRoute(<AdminClassifications />)}
            />
            <Route
              path="/admin/reports"
              element={adminRoute(<AdminReports />)}
            />
            <Route
              path="/admin/settlement"
              element={adminRoute(<AdminSettlement />)}
            />
            <Route
              path="/admin/business-rules"
              element={adminRoute(<AdminBusinessRules />)}
            />
            <Route
              path="/admin/fixed-deposits"
              element={adminRoute(<AdminFixedDeposits />)}
            />
            <Route
              path="/admin/notifications"
              element={adminRoute(<AdminNotifications />)}
            />
            <Route
              path="/admin/profile"
              element={adminRoute(<AdminProfile />)}
            />
            <Route
              path="/admin/customers/create"
              element={<Navigate to="/admin/users" replace />}
            />
            <Route
              path="/admin/managers/create"
              element={<Navigate to="/admin/users" replace />}
            />
            <Route
              path="/admin/:section"
              element={adminRoute(<AdminDashboard />)}
            />

            <Route
              path="/manager"
              element={
                <ProtectedRoutes allowedRoles={["manager"]}>
                  <ManagerDashboard />
                </ProtectedRoutes>
              }
            />
            <Route
              path="/manager/:section"
              element={
                <ProtectedRoutes allowedRoles={["manager"]}>
                  <ManagerDashboard />
                </ProtectedRoutes>
              }
            />

            <Route path="/" element={customerRoute(<Dashboard />)} />
            <Route path="/transfer" element={customerRoute(<TransferFunds />)} />
            <Route path="/accounts" element={customerRoute(<Accounts />)} />
            <Route path="/overdraft" element={customerRoute(<Overdraft />)} />
            <Route path="/loans" element={customerRoute(<Loans />)} />
            <Route path="/deposits" element={customerRoute(<Deposits />)} />
            <Route path="/fixed-deposits" element={customerRoute(<Deposits defaultTab="fixed" />)} />
            <Route path="/recurring-deposits" element={customerRoute(<Deposits defaultTab="recurring" />)} />
            <Route path="/beneficiaries" element={customerRoute(<Beneficiaries />)} />
            <Route path="/transactions" element={customerRoute(<Transactions />)} />
            <Route path="/statement" element={customerRoute(<Statement />)} />
            <Route path="/notifications" element={customerRoute(<Notifications />)} />
            <Route path="/profile" element={customerRoute(<Profile />)} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default AppRoutes;
