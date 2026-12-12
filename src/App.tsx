import { RouterProvider } from "react-router";
import { router } from "@/app/routes";
import { AppProvider } from "@/context/AppContext";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ToastProvider } from "@/components/ToastProvider";

export default function App() {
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
