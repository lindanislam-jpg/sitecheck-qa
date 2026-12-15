import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { INSPECTION_TYPES } from "../catalog";
import { LOCATION_PRESETS } from "../location";
import { buildReportPdf } from "../pdf";
import type { Assignee, Branding, Inspection, InspectionType, Ncr, Project } from "../types";

type Session = {
  id: string;
  email: string;
  name: string;
  role: string;
  access: "full" | "readonly";
  plan: string;
  status: string;
  periodEnd: string | null;
  pilotReportType: string | null;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json() as T & { error?: string; code?: string };
  if (!response.ok) {
    const error = new Error(body.error || "The request failed.") as Error & { status?: number; code?: string };
    error.status = response.status;
    error.code = body.code;
    throw error;
  }
  return body;
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="Slam Witness">
            <span className="brand-mark" aria-hidden="true">SW</span>
            <span className="brand-name">Slam <span>Witness</span></span>
          </Link>
          <nav className="header-nav" aria-label="Account">
            <Link to="/choose-plan">Plans</Link>
            <Link to="/app">Records</Link>
            <Link to="/demo">Demo</Link>
          </nav>
          <Link className="header-settings" to="/login">Sign in</Link>
        </div>
      </header>
      <main>
        <div className="wrap">{children}<footer className="footer"><span>Slam Witness</span><a href="https://slamai.ie" target="_blank" rel="noopener noreferrer">by SlamAI</a></footer></div>
      </main>
    </div>
  );
}

function Landing() {
  return (
    <Frame>
      <p className="kicker">Inspection records</p>
      <h1 className="page-title">Slam Witness</h1>
      <p className="lede">Weld checks, hold points, non-conformances and sign-off reports for one company.</p>
      <hr className="gold-rule" />
      <div className="btn-row">
        <Link className="btn btn-gold" to="/signup">Create a company</Link>
        <Link className="btn btn-navy" to="/login">Sign in</Link>
        <Link className="btn btn-ghost" to="/demo">Try the demo</Link>
      </div>
      <div className="plan-list">
        <article className="plan"><h2>Team</h2><p className="plan-price">€450/month</p><p>One site, up to 15 users, checklists, PDFs and the NCR register.</p></article>
        <article className="plan"><h2>Projects</h2><p className="plan-price">€950/month</p><p>Multiple sites, unlimited forms, client sign-off login and databook export.</p></article>
        <article className="plan"><h2>Pilot</h2><p className="plan-price">€1,500 one-off</p><p>30 days' access to one report type, then choose a subscription.</p></article>
        <article className="plan"><h2>Enterprise</h2><p className="plan-price">custom quote</p><p>Company single sign-on, links to your systems, dedicated setup.</p><a className="btn btn-gold" href="https://calendly.com/lindanislam/free-20-minute-call" target="_blank" rel="noopener noreferrer">Book a call</a></article>
      </div>
    </Frame>
  );
}

function Signup() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    try {
      await api("auth/signup", { method: "POST", body: JSON.stringify(Object.fromEntries(data.entries())) });
      navigate("/choose-plan");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-up failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Create a company</h1>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Company</span><input className="input" name="companyName" required data-testid="signup-company" /></label>
        <label className="field"><span>Your name</span><input className="input" name="name" required data-testid="signup-name" /></label>
        <label className="field"><span>Email</span><input className="input" name="email" type="email" required data-testid="signup-email" /></label>
        <label className="field"><span>Password</span><input className="input" name="password" type="password" minLength={10} required data-testid="signup-password" /></label>
        <label className="field"><span>Default location word</span>
          <select className="select" name="locationWord" defaultValue="Factory" data-testid="signup-location">
            {LOCATION_PRESETS.map((preset) => <option key={preset}>{preset}</option>)}
          </select>
        </label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit" data-testid="signup-submit">Create account</button>
      </form>
    </Frame>
  );
}

function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    try {
      await api("auth/login", { method: "POST", body: JSON.stringify(Object.fromEntries(data.entries())) });
      navigate("/app");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Sign in</h1>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Email</span><input className="input" name="email" type="email" required data-testid="login-email" /></label>
        <label className="field"><span>Password</span><input className="input" name="password" type="password" required data-testid="login-password" /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit" data-testid="login-submit">Sign in</button>
      </form>
      <p><Link className="text-link" to="/forgot">Forgot password</Link></p>
    </Frame>
  );
}

function Forgot() {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ devLink?: string }>("auth/forgot", { method: "POST", body: JSON.stringify({ email: data.get("email") }) });
      setLink(result.devLink || "If that email has an account, a reset link is ready.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start a reset.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Reset password</h1>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Email</span><input className="input" name="email" type="email" required /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit">Send reset link</button>
      </form>
      {link ? <p data-testid="reset-link">{link}</p> : null}
    </Frame>
  );
}

function Reset() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await api("auth/reset", { method: "POST", body: JSON.stringify({ token: params.get("token"), password: data.get("password") }) });
      navigate("/login");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Reset failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Choose a new password</h1>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>New password</span><input className="input" name="password" type="password" minLength={10} required /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit">Save password</button>
      </form>
    </Frame>
  );
}

function Join() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await api("invites/accept", { method: "POST", body: JSON.stringify({ token: params.get("token"), name: data.get("name"), password: data.get("password") }) });
      navigate("/app");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invite failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Join the company</h1>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Your name</span><input className="input" name="name" required data-testid="join-name" /></label>
        <label className="field"><span>Password</span><input className="input" name="password" type="password" minLength={10} required data-testid="join-password" /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit" data-testid="join-submit">Join</button>
      </form>
    </Frame>
  );
}

function ChoosePlan() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function choose(plan: string) {
    setError("");
    try {
      if (plan === "enterprise") return;
      const result = await api<{ url: string }>("billing/checkout", { method: "POST", body: JSON.stringify({ plan }) });
      if (result.url.startsWith("http")) window.location.href = result.url;
      else navigate(result.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Checkout failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Choose a plan</h1>
      <p className="lede">No free trial. Access stays read-only until a plan is active.</p>
      {error ? <div className="errors">{error}</div> : null}
      <div className="plan-list">
        <article className="plan"><h2>Team</h2><p className="plan-price">€450/month</p><p>One site, up to 15 users.</p><button className="btn btn-gold" type="button" data-testid="plan-team" onClick={() => void choose("team")}>Subscribe</button></article>
        <article className="plan"><h2>Projects</h2><p className="plan-price">€950/month</p><p>Multiple sites, client sign-off and databook export.</p><button className="btn btn-gold" type="button" data-testid="plan-projects" onClick={() => void choose("projects")}>Subscribe</button></article>
        <article className="plan"><h2>Pilot</h2><p className="plan-price">€1,500 one-off</p><p>30 days, one report type.</p><button className="btn btn-navy" type="button" data-testid="plan-pilot" onClick={() => void choose("pilot")}>Pay once</button></article>
        <article className="plan"><h2>Enterprise</h2><p className="plan-price">custom quote</p><a className="btn btn-gold" href="https://calendly.com/lindanislam/free-20-minute-call">Book a call</a></article>
      </div>
    </Frame>
  );
}

function Checkout() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const plan = params.get("plan") || "team";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await api("billing/local-complete", { method: "POST", body: JSON.stringify({ plan, card: data.get("card"), reportType: "weld-visual" }) });
      navigate("/app");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Payment failed.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Checkout</h1>
      <p className="lede">Stripe test keys are not on this server yet, so this practice checkout activates the same plan. Use card 4242 4242 4242 4242.</p>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <p className="kicker">{plan}</p>
        <label className="field"><span>Card number</span><input className="input" name="card" data-testid="card-number" placeholder="4242 4242 4242 4242" required /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-gold" type="submit" data-testid="pay">Pay</button>
      </form>
    </Frame>
  );
}

function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [company, setCompany] = useState<{ name?: string; location_word?: string } | null>(null);
  const [locations, setLocations] = useState<Array<{ id: string; location_type: string; location_name: string }>>([]);
  const [inspections, setInspections] = useState<Array<{ id: string; report_number: string; status: string }>>([]);
  const [events, setEvents] = useState<Array<{ action: string; entity_type: string; actor_name: string }>>([]);
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [type, setType] = useState("Factory");
  const [place, setPlace] = useState("");

  async function load() {
    const me = await api<{ user: Session | null; company: { name: string; location_word: string } | null }>("auth/me");
    setSession(me.user);
    setCompany(me.company);
    if (!me.user) return;
    const listed = await api<{ locations: Array<{ id: string; location_type: string; location_name: string }> }>("locations");
    setLocations(listed.locations);
    const records = await api<{ inspections: Array<{ id: string; report_number: string; status: string }> }>("inspections");
    setInspections(records.inspections);
    const audit = await api<{ events: Array<{ action: string; entity_type: string; actor_name: string }> }>("audit");
    setEvents(audit.events);
  }

  useEffect(() => { void load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load.")); }, []);

  async function addLocation(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("locations", { method: "POST", body: JSON.stringify({ locationType: type, locationName: place || `${type} record` }) });
      setPlace("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add the location.");
    }
  }

  async function inviteInspector(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ devLink?: string }>("invites", { method: "POST", body: JSON.stringify({ email: data.get("email"), role: "inspector" }) });
      setInvite(result.devLink || "Invite recorded.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invite failed.");
    }
  }

  if (!session) return <Frame><p>Sign in to see the company record.</p><Link className="btn btn-gold" to="/login">Sign in</Link></Frame>;
  const readonly = session.access !== "full";
  return (
    <Frame>
      <p className="kicker">{company?.name}</p>
      <h1 className="page-title" data-testid="dashboard-title">{readonly ? "Choose a plan" : `${company?.location_word || "Yard"} record`}</h1>
      <p className="lede">{readonly ? "Records are read-only until Team, Projects or Pilot is active." : `${session.plan} plan is active.`}</p>
      {readonly ? <Link className="btn btn-gold" to="/choose-plan" data-testid="choose-plan">Choose a plan</Link> : null}
      {error ? <div className="errors">{error}</div> : null}
      <h2 className="section-label">Locations</h2>
      {locations.map((location) => <p key={location.id}>{location.location_type} · {location.location_name}</p>)}
      {readonly ? null : (
        <form className="stack" onSubmit={(event) => void addLocation(event)}>
          <label className="field"><span>Type</span>
            <select className="select" value={type} onChange={(event) => setType(event.target.value)} data-testid="paid-location-type">
              {LOCATION_PRESETS.map((preset) => <option key={preset}>{preset}</option>)}
            </select>
          </label>
          <input className="input" value={place} placeholder="Factory record - Durban Plant 2" data-testid="paid-location-name" onChange={(event) => setPlace(event.target.value)} />
          <button className="btn btn-navy" type="submit" data-testid="add-location">Save location</button>
        </form>
      )}
      <h2 className="section-label">Inspections</h2>
      {inspections.map((inspection) => <p key={inspection.id}>{inspection.report_number} · {inspection.status}</p>)}
      {readonly ? null : <Link className="btn btn-gold" to="/inspect" data-testid="new-paid-inspection">New inspection</Link>}
      {(session.role === "owner" || session.role === "admin") && !readonly ? (
        <form className="stack" onSubmit={(event) => void inviteInspector(event)}>
          <h2 className="section-label">Invite an inspector</h2>
          <input className="input" name="email" type="email" required data-testid="invite-email" placeholder="inspector@example.com" />
          <button className="btn btn-navy" type="submit" data-testid="invite-send">Send invite</button>
          {invite ? <p data-testid="invite-link">{invite}</p> : null}
        </form>
      ) : null}
      <h2 className="section-label">Audit</h2>
      {events.slice(0, 6).map((event, index) => <p key={index}>{event.actor_name} {event.action} {event.entity_type}</p>)}
      {session.role === "owner" ? <div className="btn-row"><a className="btn btn-ghost" href="/api/export">Export company data</a><Link className="btn btn-ghost" to="/privacy">Privacy</Link>{session.plan === "projects" ? <a className="btn btn-ghost" href="/api/export/databook">Databook</a> : null}<CancelButton onDone={() => void load()} /></div> : null}
    </Frame>
  );
}

function CancelButton({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  async function cancel() {
    const result = await api<{ url?: string }>("billing/cancel", { method: "POST", body: "{}" });
    if (result.url) window.location.href = result.url;
    setOpen(false);
    onDone();
  }
  return open ? <button className="btn btn-ghost" type="button" data-testid="confirm-cancel" onClick={() => void cancel()}>Confirm cancel</button> : <button className="btn btn-ghost" type="button" data-testid="cancel-plan" onClick={() => setOpen(true)}>Cancel plan</button>;
}

function Inspect() {
  const type = INSPECTION_TYPES[0] as InspectionType;
  const [reference, setReference] = useState("WJ-1");
  const [area, setArea] = useState("Bay 1");
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [report, setReport] = useState("");
  async function save(online: boolean) {
    const payload = {
      id: crypto.randomUUID(),
      typeId: type.id,
      reference,
      area,
      status: "submitted",
      inspectorName: "Inspector",
      inspectionDate: new Date().toISOString().slice(0, 10),
      inspectorSignature: "data:image/png;base64,abc",
      responses: type.items.map((item) => ({ itemId: item.id, verdict: verdicts[item.id] || "pass", comment: verdicts[item.id] === "fail" ? "Found on site." : "", severity: item.defaultSeverity, priority: "High", photoIds: [] })),
    };
    const send = async () => api<{ reportNumber?: string }>("inspections", { method: "POST", body: JSON.stringify(payload) });
    try {
      if (!online) throw new Error("offline");
      const saved = await send();
      setReport(saved.reportNumber || "Saved");
      setNote("");
    } catch {
      const queue = JSON.parse(localStorage.getItem("slam-sync") || "[]") as unknown[];
      queue.push(payload);
      localStorage.setItem("slam-sync", JSON.stringify(queue));
      setNote("Saved on this device. It will sync when you are back online.");
    }
  }
  async function syncNow() {
    const queue = JSON.parse(localStorage.getItem("slam-sync") || "[]") as unknown[];
    for (const payload of queue) {
      await api("inspections", { method: "POST", body: JSON.stringify(payload) });
    }
    localStorage.removeItem("slam-sync");
    setNote("Synced.");
  }
  async function pdf() {
    const inspection = {
      id: "local",
      reportNumber: report || "INS-DRAFT",
      projectId: "local",
      typeId: type.id,
      status: "submitted",
      reference,
      area,
      documentRef: "",
      inspectorName: "Inspector",
      managerName: "",
      inspectionDate: new Date().toISOString().slice(0, 10),
      responses: type.items.map((item) => ({ itemId: item.id, verdict: (verdicts[item.id] || "pass") as "pass" | "fail" | "na", comment: "", severity: item.defaultSeverity, priority: "High" as const, photoIds: [] })),
      inspectorSignature: null,
      managerSignature: null,
      submittedAt: new Date().toISOString(),
      ncrIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } satisfies Inspection;
    const project = {
      id: "local",
      code: "SITE",
      name: reference,
      clientId: "",
      client: "Client",
      locationType: "Factory",
      locationName: "Factory record",
      location: area,
      contract: "",
      sector: "",
      scope: "",
      createdAt: "",
      pinned: false,
    } satisfies Project;
    const branding = { companyName: "Company", address: "", inspectorName: "Inspector", signature: null, design: "classic", logo: null, locationWord: "Factory" } satisfies Branding;
    const blob = await buildReportPdf({ inspection, project, type, ncrs: [] as Ncr[], photos: [], branding, assignees: [] as Assignee[], demo: false });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Slam-Witness-report.pdf";
    link.click();
  }
  return (
    <Frame>
      <h1 className="page-title">{type.shortName}</h1>
      <label className="field"><span>Reference</span><input className="input" value={reference} onChange={(event) => setReference(event.target.value)} data-testid="paid-reference" /></label>
      <label className="field"><span>Area</span><input className="input" value={area} onChange={(event) => setArea(event.target.value)} /></label>
      {type.items.slice(0, 3).map((item) => (
        <div className="check" key={item.id}>
          <strong>{item.title}</strong>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={() => setVerdicts({ ...verdicts, [item.id]: "pass" })}>Pass</button>
            <button type="button" className="btn btn-ghost" data-testid={`fail-${item.id}`} onClick={() => setVerdicts({ ...verdicts, [item.id]: "fail" })}>Fail</button>
          </div>
        </div>
      ))}
      {note ? <p data-testid="sync-note">{note}</p> : null}
      <div className="btn-row">
        <button className="btn btn-gold" type="button" data-testid="save-online" onClick={() => void save(true)}>Save</button>
        <button className="btn btn-navy" type="button" data-testid="save-offline" onClick={() => void save(false)}>Save offline</button>
        <button className="btn btn-ghost" type="button" data-testid="sync-now" onClick={() => void syncNow()}>Sync</button>
        <button className="btn btn-ghost" type="button" data-testid="paid-pdf" onClick={() => void pdf()}>PDF</button>
      </div>
    </Frame>
  );
}

function Privacy() {
  return (
    <Frame>
      <h1 className="page-title">Privacy notice</h1>
      <div className="banner"><h2>Owner: replace this placeholder</h2><p>Write the company privacy notice here before real customer data is collected. This page is a placeholder.</p></div>
      <p>The company owner can export all company data and delete the account from the records screen.</p>
    </Frame>
  );
}

function DeleteAccount() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await api("account/delete", { method: "POST", body: JSON.stringify({ confirm: name }) });
      window.location.href = "/";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete.");
    }
  }
  return (
    <Frame>
      <h1 className="page-title">Delete the company</h1>
      <form onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Type the company name</span><input className="input" value={name} onChange={(event) => setName(event.target.value)} data-testid="delete-name" /></label>
        {error ? <div className="errors">{error}</div> : null}
        <button className="btn btn-navy" type="submit">Delete account</button>
      </form>
    </Frame>
  );
}

export function ProductApp() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/login" element={<Login />} />
      <Route path="/forgot" element={<Forgot />} />
      <Route path="/reset" element={<Reset />} />
      <Route path="/join" element={<Join />} />
      <Route path="/choose-plan" element={<ChoosePlan />} />
      <Route path="/checkout" element={<Checkout />} />
      <Route path="/app" element={<Dashboard />} />
      <Route path="/inspect" element={<Inspect />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/delete" element={<DeleteAccount />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  );
}
