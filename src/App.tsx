import { RouterProvider } from "react-router";
import { router } from "@/app/routes";
import { AppProvider } from "@/context/AppContext";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ToastProvider } from "@/components/ToastProvider";
import { hasSupabaseConfig } from "@/lib/supabase";

export default function App() {
  if (!hasSupabaseConfig) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ background: "#13131f", color: "#ffffff" }}
      >
        <div
          className="max-w-lg w-full rounded-2xl p-6"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <h1 className="text-lg font-bold text-white">
            Missing Deployment Environment Variables
          </h1>
          <p className="text-xs mt-2 leading-relaxed" style={{ color: "#aaaabd" }}>
            This deployment is missing{" "}
            <code className="text-purple-400">VITE_SUPABASE_URL</code> and/or{" "}
            <code className="text-purple-400">VITE_SUPABASE_ANON_KEY</code>.
            Add both variables in{" "}
            <strong className="text-white">
              Vercel → Project Settings → Environment Variables
            </strong>{" "}
            and redeploy.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary section="Sari-Smart ERP">
      <ToastProvider>
        <AppProvider>
          <RouterProvider router={router} />
        </AppProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
