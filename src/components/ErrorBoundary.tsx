import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  section?: string;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected rendering error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `[ErrorBoundary:${this.props.section ?? "App"}]`,
      error,
      info.componentStack
    );
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onRetry?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="rounded-2xl p-6 my-2 flex flex-col gap-3"
        style={{
          background: "#1c1c2e",
          border: "1px solid #f8717155",
          color: "#e8e8f0",
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold shrink-0"
            style={{ background: "#f8717120", color: "#f87171" }}
          >
            !
          </span>
          <div>
            <div className="text-sm font-semibold text-white">
              {this.props.section
                ? `${this.props.section} encountered an error`
                : "Something went wrong"}
            </div>
            <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
              Other sections of the dashboard remain available.
            </div>
          </div>
        </div>

        <div
          className="text-xs font-mono px-3 py-2 rounded-xl overflow-x-auto"
          style={{ background: "#13131f", color: "#fca5a5" }}
        >
          {this.state.message}
        </div>

        <div>
          <button
            onClick={this.handleReset}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-90"
            style={{ background: "#8b5cf6" }}
          >
            Retry Section
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
