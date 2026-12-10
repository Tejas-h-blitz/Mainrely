import { ArrowRight, LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { authClient } from "../lib/authClient";
import { Brand } from "./Brand";

export function SiteHeader({ signedIn = false }: { signedIn?: boolean }) {
  const navigate = useNavigate();

  async function signOut() {
    await authClient.signOut();
    navigate("/");
  }

  return (
    <header className="site-header">
      <div className="nav-wrap">
        <Brand />
        <nav className="nav-links" aria-label="Main navigation">
          <a href="/#how-it-works">How it works</a>
          <a href="/#why-mainrely">Why Mainrely</a>
        </nav>
        {signedIn ? (
          <div className="nav-actions">
            <Link className="button button-quiet" to="/dashboard">
              Dashboard <ArrowRight size={16} />
            </Link>
            <button
              className="icon-button"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={17} />
            </button>
          </div>
        ) : (
          <div className="nav-actions">
            <Link className="nav-signin" to="/sign-in">
              Sign in
            </Link>
            <Link className="button button-primary button-small" to="/sign-in">
              Get started <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
