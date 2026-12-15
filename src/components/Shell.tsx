import { useEffect, useState, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { locationWord, recordTitle } from "../location";
import { Link, NavLink, useBase, useNavigate } from "../paths";
import { useYard } from "../store";
import { InstallBanner } from "./InstallBanner";

function Mark() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">SW</span>
      <span className="brand-name">Slam <span>Witness</span></span>
    </span>
  );
}

export function BootScreen({ message, onRetry, word = "Yard" }: { message?: string; onRetry?: () => void; word?: string }) {
  return (
    <div className="boot">
      <Mark />
      <p>{message ?? `Loading the ${recordTitle(word).toLowerCase()}`}</p>
      {onRetry ? (
        <button type="button" className="btn btn-gold" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

function Icon({ name }: { name: "home" | "check" | "list" | "plans" }) {
  const paths = {
    home: "M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-5H10v5H5a1 1 0 0 1-1-1z",
    check: "M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2z",
    list: "M5 7h14M5 12h14M5 17h10",
    plans: "M5 5h14v14H5zM5 9h14M9 9v10",
  };
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="1.8" aria-hidden="true">
      <path d={paths[name]} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Shell() {
  const { reset, branding } = useYard();
  const word = locationWord(branding);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = useBase();
  const rel = pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const overview = rel === "/";
  const inspect = rel.startsWith("/inspect");
  const registers = rel.startsWith("/registers") || rel.startsWith("/inspections") || rel.startsWith("/ncrs");
  const plans = rel.startsWith("/plans");
  const settings = rel.startsWith("/settings");

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function confirmReset() {
    setBusy(true);
    try {
      await reset();
      setOpen(false);
      navigate("/");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar">
        <Link className="demo-banner" to="/plans">
          Demo with sample data. See Plans to use Slam Witness on your projects.
        </Link>
        <div className="topbar-inner">
          <Link to="/" aria-label="Slam Witness overview"><Mark /></Link>
          <nav className="header-nav" aria-label="Primary">
            <NavLink to="/" end className={overview ? "active" : undefined}>Overview</NavLink>
            <NavLink to="/inspect/new" className={inspect ? "active" : undefined}>Inspect</NavLink>
            <NavLink to="/registers" className={registers ? "active" : undefined}>Registers</NavLink>
            <NavLink to="/plans" className={plans ? "active" : undefined}>Plans</NavLink>
            <NavLink to="/settings" className={settings ? "active" : undefined}>Settings</NavLink>
          </nav>
          <Link className="header-settings" to="/settings">Settings</Link>
          <button type="button" className="header-reset" onClick={() => setOpen(true)}>Reset</button>
        </div>
        <InstallBanner />
      </header>
      <main id="content">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Primary">
        <NavLink to="/" end className={overview ? "active" : undefined}>
          <Icon name="home" />
          Overview
        </NavLink>
        <NavLink to="/inspect/new" className={inspect ? "active" : undefined}>
          <Icon name="check" />
          Inspect
        </NavLink>
        <NavLink to="/registers" className={registers ? "active" : undefined}>
          <Icon name="list" />
          Registers
        </NavLink>
        <NavLink to="/plans" className={plans ? "active" : undefined}>
          <Icon name="plans" />
          Plans
        </NavLink>
      </nav>
      {open ? (
        <div className="modal-back" onClick={() => setOpen(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="reset-title">Reset the demo?</h2>
            <p>This clears inspections, non-conformances and photos stored in this browser, then restores the sample {recordTitle(word).toLowerCase()}.</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
              <button type="button" className="btn btn-gold" data-testid="confirm-reset" onClick={() => void confirmReset()} disabled={busy}>
                {busy ? "Resetting" : "Reset demo"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Page({
  narrow,
  barred,
  children,
}: {
  narrow?: boolean;
  barred?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`${narrow ? "wrap narrow" : "wrap"}${barred ? " has-bar" : ""}`}>
      {children}
      <footer className="footer">
        <span>Slam Witness</span>
        <a href="https://slamai.ie" target="_blank" rel="noopener noreferrer">by SlamAI</a>
      </footer>
    </div>
  );
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Overview" ? "Slam Witness" : `${title} · Slam Witness`;
  }, [title]);
}
