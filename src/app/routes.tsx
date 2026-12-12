import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { useApp } from "@/context/useApp";
import LoginPage from "@/pages/Login";

const SuperAdmin = lazy(() => import("@/pages/SuperAdmin"));

function AuthLoadingScreen({ label = "Restoring Supabase session…" }: { label?: string }) {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-3"
      style={{ background: "#13131f", fontFamily: "'Inter', sans-serif" }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold animate-pulse"
        style={{ background: "linear-gradient(135deg,#8b5cf6,#14b8a6)" }}
      >
        S
      </div>
      <p className="text-xs" style={{ color: "#8888aa" }}>
        {label}
      </p>
    </div>
  );
}

function LoginRoute() {
  const { currentUser, authLoading } = useApp();
  if (authLoading) return <AuthLoadingScreen />;
  if (currentUser?.role === "superadmin") {
    return <Navigate to="/admin" replace />;
  }
  return <LoginPage />;
}

function RequireSuperAdmin() {
  const { currentUser, authLoading } = useApp();
  if (authLoading) return <AuthLoadingScreen />;
  if (!currentUser || currentUser.role !== "superadmin") {
    return <Navigate to="/login" replace />;
  }
  return (
    <Suspense fallback={<AuthLoadingScreen label="Loading Super Admin dashboard…" />}>
      <Outlet />
    </Suspense>
  );
}

function HomeRedirect() {
  const { currentUser, authLoading } = useApp();
  if (authLoading) return <AuthLoadingScreen />;
  return (
    <Navigate
      to={currentUser?.role === "superadmin" ? "/admin" : "/login"}
      replace
    />
  );
}

export const router = createBrowserRouter([
  { path: "/login", element: <LoginRoute /> },
  {
    element: <RequireSuperAdmin />,
    children: [{ path: "/admin", element: <SuperAdmin /> }],
  },
  { path: "/", element: <HomeRedirect /> },
  { path: "*", element: <HomeRedirect /> },
]);
