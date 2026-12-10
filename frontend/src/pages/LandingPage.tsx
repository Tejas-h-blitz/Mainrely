import {
  ArrowDownRight,
  ArrowRight,
  Check,
  CircleHelp,
  GitBranch,
  ShieldAlert,
  UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand } from "../components/Brand";
import { SiteHeader } from "../components/SiteHeader";
import { authClient } from "../lib/authClient";

export function LandingPage() {
  const { data: session } = authClient.useSession();

  return (
    <div className="marketing-page">
      <SiteHeader signedIn={Boolean(session?.user)} />
      <main>
        <section className="hero-section">
          <div className="hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">
                <span className="eyebrow-pip" />
                Resilience for the people behind your code
              </span>
              <h1>
                Know where your codebase depends on <em>one person.</em>
              </h1>
              <p className="hero-description">
                Mainrely maps repository history into clear components and
                explainable maintainer-risk signals—so teams can spot
                concentration before it becomes a blocker.
              </p>
              <div className="hero-actions">
                <Link
                  className="button button-primary button-large"
                  to="/sign-in"
                >
                  Connect a repository <ArrowRight size={17} />
                </Link>
                <a
                  className="button button-quiet button-large"
                  href="#how-it-works"
                >
                  See how it works <ArrowDownRight size={17} />
                </a>
              </div>
              <div className="hero-proof">
                <span className="proof-icon">
                  <Check size={14} />
                </span>
                Read-only repository analysis
                <span className="proof-separator">·</span>
                Clear, evidence-based signals
              </div>
            </div>

            <div
              className="hero-visual"
              aria-label="Example component risk report"
            >
              <div className="visual-orbit orbit-one" />
              <div className="visual-orbit orbit-two" />
              <div className="report-card">
                <div className="report-topline">
                  <div className="repo-mini-icon">
                    <GitBranch size={16} />
                  </div>
                  <div>
                    <strong>acme / platform</strong>
                    <span>Repository health overview</span>
                  </div>
                  <span className="live-tag">
                    <span /> ANALYZED
                  </span>
                </div>
                <div className="report-summary">
                  <div>
                    <span className="summary-label">Components</span>
                    <strong>12</strong>
                  </div>
                  <div>
                    <span className="summary-label">Need a closer look</span>
                    <strong className="summary-alert">3</strong>
                  </div>
                </div>
                <div className="report-list">
                  <div className="report-row">
                    <span className="component-symbol symbol-blue">A</span>
                    <span className="report-component">
                      <strong>src / auth</strong>
                      <small>4 contributors · 2 active</small>
                    </span>
                    <span className="risk-badge risk-low">
                      <span className="risk-dot" /> Low
                    </span>
                  </div>
                  <div className="report-row report-row-highlight">
                    <span className="component-symbol symbol-coral">B</span>
                    <span className="report-component">
                      <strong>services / billing</strong>
                      <small>1 contributor · 1 active</small>
                    </span>
                    <span className="risk-badge risk-high">
                      <span className="risk-dot" /> High
                    </span>
                  </div>
                  <div className="report-row">
                    <span className="component-symbol symbol-violet">C</span>
                    <span className="report-component">
                      <strong>packages / design</strong>
                      <small>3 contributors · 2 active</small>
                    </span>
                    <span className="risk-badge risk-medium">
                      <span className="risk-dot" /> Medium
                    </span>
                  </div>
                </div>
                <div className="report-insight">
                  <ShieldAlert size={16} />
                  <span>
                    <strong>Why high?</strong> One maintainer authored 92% of
                    recent changes.
                  </span>
                </div>
              </div>
              <div className="floating-note">
                <UsersRound size={17} />
                <span>
                  <strong>Explainable by design</strong>
                  <small>Every signal has a reason</small>
                </span>
              </div>
            </div>
          </div>
          <div className="hero-bottom-line">
            <span>INSIGHT THAT STARTS WITH YOUR REPOSITORY HISTORY</span>
            <span className="hero-scroll">
              Scroll to explore <ArrowDownRight size={14} />
            </span>
          </div>
        </section>

        <section className="value-section" id="why-mainrely">
          <div className="section-heading">
            <span className="eyebrow">Visibility, not guesswork</span>
            <h2>Understand the shape of your team’s knowledge.</h2>
            <p>
              Mainrely turns commit history into a practical starting point for
              stronger shared ownership.
            </p>
          </div>
          <div className="value-grid">
            <article className="value-card">
              <div className="value-icon icon-coral">
                <ShieldAlert size={21} />
              </div>
              <h3>Find concentrated ownership</h3>
              <p>
                See which components rely heavily on one contributor, with
                recent activity and contribution share in context.
              </p>
            </article>
            <article className="value-card">
              <div className="value-icon icon-blue">
                <GitBranch size={21} />
              </div>
              <h3>Work with real components</h3>
              <p>
                Start from detected repository paths, then rename, reorganize,
                or exclude components to match how your team works.
              </p>
            </article>
            <article className="value-card">
              <div className="value-icon icon-violet">
                <CircleHelp size={21} />
              </div>
              <h3>Understand every signal</h3>
              <p>
                Risk levels come with plain-language reasons and the numbers
                that explain them. No mystery scores.
              </p>
            </article>
          </div>
        </section>

        <section className="steps-section" id="how-it-works">
          <div className="steps-intro">
            <span className="eyebrow">A useful view in three steps</span>
            <h2>From repository to a clearer picture.</h2>
            <Link className="text-link" to="/sign-in">
              Get started <ArrowRight size={16} />
            </Link>
          </div>
          <div className="steps-list">
            {[
              [
                "01",
                "Connect",
                "Install the Mainrely GitHub App on a repository.",
              ],
              [
                "02",
                "Sync",
                "Analyze recent commit history and changed files.",
              ],
              [
                "03",
                "Understand",
                "Explore components, maintainers, and risk reasons.",
              ],
            ].map(([number, title, copy]) => (
              <div className="step-row" key={number}>
                <span className="step-number">{number}</span>
                <strong>{title}</strong>
                <p>{copy}</p>
                <ArrowRight size={17} className="step-arrow" />
              </div>
            ))}
          </div>
        </section>

        <section className="final-cta">
          <div>
            <span className="eyebrow">Make knowledge visible</span>
            <h2>See where your team can share the load.</h2>
          </div>
          <Link className="button button-light button-large" to="/sign-in">
            Start with a repository <ArrowRight size={17} />
          </Link>
        </section>
      </main>
      <footer className="site-footer">
        <div className="footer-inner">
          <Brand />
          <span>
            Repository maintainer insights for teams that build together.
          </span>
          <span>© {new Date().getFullYear()} Mainrely</span>
        </div>
      </footer>
    </div>
  );
}
