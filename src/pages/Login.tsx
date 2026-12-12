import { useState } from "react";
import { useNavigate } from "react-router";
import { useApp } from "@/context/useApp";

export default function Login() {
  const { signIn, authError } = useApp();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { user, error: signInError } = await signIn(email, password);
    setLoading(false);

    if (signInError || !user) {
      setError(signInError ?? "Unable to sign in.");
      return;
    }

    if (user.role === "superadmin") {
      navigate("/admin", { replace: true });
    } else {
      setError("Access restricted to Super Admin accounts only.");
    }
  }

  const displayError = error || authError || "";

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden px-4"
      style={{ background: "#13131f", fontFamily: "'Inter', sans-serif" }}
    >
      {/* Background Ambient Glows */}
      <div
        className="absolute top-[-10%] left-[-10%] w-96 h-96 rounded-full mix-blend-screen filter blur-[100px] opacity-20"
        style={{ background: "#7c5cfc" }}
      />
      <div
        className="absolute bottom-[-10%] right-[-10%] w-96 h-96 rounded-full mix-blend-screen filter blur-[100px] opacity-20"
        style={{ background: "#14b8a6" }}
      />

      {/* Main Glass Card */}
      <div
        className="w-full max-w-[420px] relative z-10 p-8 rounded-3xl backdrop-blur-xl shadow-2xl"
        style={{
          background: "rgba(28, 28, 46, 0.75)",
          border: "1px solid rgba(46, 46, 74, 0.8)",
        }}
      >
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-black text-2xl mb-4 shadow-lg shadow-purple-500/20"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#14b8a6)" }}
          >
            S
          </div>
          <h1 className="text-2xl font-bold text-white tracking-wide">
            Sari-Smart ERP
          </h1>
          <p className="text-sm mt-1" style={{ color: "#8888aa" }}>
            Super Admin Portal
          </p>
        </div>

        <div className="mb-6">
          <h2 className="text-xl font-bold text-white">Welcome back</h2>
          <p className="text-sm mt-1" style={{ color: "#8888aa" }}>
            Sign in with your Super Admin account to view organizations, sales,
            and products.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label
              className="text-[11px] font-semibold uppercase tracking-wider mb-2 block"
              style={{ color: "#8888aa" }}
            >
              Email
            </label>
            <div className="relative">
              <svg
                className="absolute left-3.5 top-1/2 -translate-y-1/2"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#8888aa"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <input
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                placeholder="admin@organization.com"
                type="email"
                required
                className="w-full pl-10 pr-4 py-3 rounded-xl text-sm outline-none transition-all"
                style={{
                  background: "#13131f",
                  border: "1.5px solid #2e2e4a",
                  color: "#e8e8f0",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#8b5cf6")}
                onBlur={(e) => (e.target.style.borderColor = "#2e2e4a")}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <label
                className="text-[11px] font-semibold uppercase tracking-wider block"
                style={{ color: "#8888aa" }}
              >
                Password
              </label>
            </div>
            <div className="relative">
              <svg
                className="absolute left-3.5 top-1/2 -translate-y-1/2"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#8888aa"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <input
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                placeholder="••••••••"
                type={showPass ? "text" : "password"}
                required
                className="w-full pl-10 pr-12 py-3 rounded-xl text-sm outline-none transition-all"
                style={{
                  background: "#13131f",
                  border: "1.5px solid #2e2e4a",
                  color: "#e8e8f0",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#8b5cf6")}
                onBlur={(e) => (e.target.style.borderColor = "#2e2e4a")}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold hover:text-white transition-colors"
                style={{ color: "#8888aa" }}
              >
                {showPass ? "HIDE" : "SHOW"}
              </button>
            </div>
          </div>

          {displayError && (
            <div
              className="text-xs px-3 py-2.5 rounded-xl flex items-start gap-2"
              style={{ background: "#f8717120", color: "#f87171" }}
            >
              <svg
                className="shrink-0 mt-0.5"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{displayError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl text-white font-bold text-sm mt-2 transition-all hover:scale-[1.02] hover:shadow-lg hover:shadow-purple-500/20 disabled:opacity-60 disabled:hover:scale-100 flex items-center justify-center gap-2"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
          >
            {loading ? (
              <>
                <svg
                  className="animate-spin"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
                Signing in…
              </>
            ) : (
              "Sign In"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
