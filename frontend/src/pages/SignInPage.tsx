import { type FormEvent, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Code2,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { authClient } from "../lib/authClient";

export function SignInPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result =
        mode === "sign-in"
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ name, email, password });
      if (result.error) {
        setError(result.error.message ?? "Authentication failed. Try again.");
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Authentication failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-aside">
        <Link className="back-home" to="/">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <div className="auth-aside-content">
          <div className="auth-emblem">
            <ShieldCheck size={26} />
          </div>
          <span className="eyebrow">A clearer view of your codebase</span>
          <h1>Build shared ownership, one insight at a time.</h1>
          <p>
            Connect your GitHub repository and see where knowledge is
            concentrated—with the context to understand why.
          </p>
          <div className="auth-aside-note">
            <Code2 size={17} />
            <span>GitHub App access is read-only for repository analysis.</span>
          </div>
        </div>
        <div className="auth-aside-footer">MAINRELY · REPOSITORY INSIGHTS</div>
      </section>

      <section className="auth-main">
        <div className="auth-top-brand">
          <Brand />
          <span>Secure workspace access</span>
        </div>
        <div className="auth-card">
          <div className="auth-heading">
            <span className="eyebrow">
              {mode === "sign-in" ? "Welcome back" : "Get started"}
            </span>
            <h2>
              {mode === "sign-in"
                ? "Sign in to Mainrely"
                : "Create your account"}
            </h2>
            <p>
              {mode === "sign-in"
                ? "Pick up where your team left off."
                : "Start understanding your repository’s ownership."}
            </p>
          </div>
          <form onSubmit={submit} className="auth-form">
            {mode === "sign-up" && (
              <label className="field-label">
                Your name
                <input
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Alex Morgan"
                  required
                />
              </label>
            )}
            <label className="field-label">
              Work email
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                required
              />
            </label>
            <label className="field-label">
              Password
              <span className="password-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "sign-in" ? "current-password" : "new-password"
                  }
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button
              className="button button-primary auth-submit"
              type="submit"
              disabled={busy}
            >
              {busy
                ? "Please wait..."
                : mode === "sign-in"
                  ? "Sign in"
                  : "Create account"}
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>
          <div className="auth-switch">
            {mode === "sign-in"
              ? "New to Mainrely?"
              : "Already have an account?"}
            <button
              onClick={() => {
                setError("");
                setMode(mode === "sign-in" ? "sign-up" : "sign-in");
              }}
            >
              {mode === "sign-in" ? "Create an account" : "Sign in"}
            </button>
          </div>
          <div className="auth-privacy">
            <ShieldCheck size={15} /> Your account is protected by Better Auth.
          </div>
        </div>
        <p className="auth-legal">
          By continuing, you agree to use Mainrely responsibly with repositories
          you’re authorized to analyze.
        </p>
      </section>
    </main>
  );
}
