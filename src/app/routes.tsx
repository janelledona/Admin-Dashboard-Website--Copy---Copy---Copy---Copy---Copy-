import { Suspense, useEffect, useState } from "react";
import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { useApp } from "@/context/useApp";
import { lazyWithReload } from "@/lib/lazyWithReload";
import LoginPage from "@/pages/Login";

const SuperAdmin = lazyWithReload(() => import("@/pages/SuperAdmin"));

function AuthLoadingScreen({
  label = "Restoring Supabase session…",
  onSkip,
}: {
  label?: string;
  onSkip?: () => void;
}) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!onSkip) return;
    const t = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(t);
  }, [onSkip]);

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center"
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
      {slow && onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="mt-2 px-3 py-1.5 rounded-lg text-xs font-medium text-white transition-opacity hover:opacity-90 cursor-pointer"
          style={{
            background: "rgba(139, 92, 246, 0.2)",
            border: "1px solid rgba(139, 92, 246, 0.45)",
          }}
        >
          Taking too long? Go to Sign In
        </button>
      )}
    </div>
  );
}

function LoginRoute() {
  const { currentUser, authLoading, skipAuthRestore } = useApp();
  if (authLoading) return <AuthLoadingScreen onSkip={skipAuthRestore} />;
  if (currentUser?.role === "superadmin") {
    return <Navigate to="/admin" replace />;
  }
  return <LoginPage />;
}

function RequireSuperAdmin() {
  const { currentUser, authLoading, skipAuthRestore } = useApp();
  if (authLoading) return <AuthLoadingScreen onSkip={skipAuthRestore} />;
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
  const { currentUser, authLoading, skipAuthRestore } = useApp();
  if (authLoading) return <AuthLoadingScreen onSkip={skipAuthRestore} />;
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
