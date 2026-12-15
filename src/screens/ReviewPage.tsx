import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Link, Navigate, useNavigate } from "../paths";
import { typeById } from "../catalog";
import { PriorityBadge } from "../components/Priority";
import { Page, useTitle } from "../components/Shell";
import { SignaturePad } from "../components/SignaturePad";
import { submitBlockers, tally } from "../logic";
import { useYard } from "../store";
import type { Inspection } from "../types";

export function ReviewPage() {
  useTitle("Review");
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { inspections, projects, saveDraft, submit } = useYard();
  const saved = inspections.find((inspection) => inspection.id === id);
  const [draft, setDraft] = useState<Inspection | null>(saved ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!draft || draft.status !== "draft") return;
    const timer = window.setTimeout(() => {
      void saveDraft(draft);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, saveDraft]);

  if (!saved || !draft) {
    return <Page narrow><h1 className="page-title">Record not found</h1></Page>;
  }
  if (saved.status === "submitted" && !leaving.current) return <Navigate to={`/inspections/${saved.id}`} replace />;

  const project = projects.find((entry) => entry.id === draft.projectId);
  const type = typeById(draft.typeId);
  if (!project || !type) return <Page narrow><h1 className="page-title">Record not found</h1></Page>;

  const counts = tally(draft);
  const blockers = submitBlockers(draft, type);
  const fails = type.items.filter((item) => draft.responses.find((response) => response.itemId === item.id)?.verdict === "fail");

  async function send() {
    if (!draft || !type) return;
    if (blockers.length > 0) {
      document.getElementById("submit-errors")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    setError(null);
    leaving.current = true;
    try {
      await saveDraft(draft);
      await submit(draft);
      navigate(`/inspections/${draft.id}?submitted=1`, { replace: true });
    } catch (caught) {
      leaving.current = false;
      setError(caught instanceof Error ? caught.message : "The inspection could not be submitted.");
      setBusy(false);
    }
  }

  return (
    <Page narrow barred>
      <p className="kicker">{draft.reportNumber}</p>
      <h1 className="page-title">Review and sign</h1>
      <p className="lede">{project.name}. {type.name}. {draft.reference}.</p>
      <hr className="gold-rule" />
      <div className="meta-row" style={{ marginTop: 14 }}>
        <span className="pill pill-pass">{counts.pass} pass</span>
        <span className="pill pill-fail">{counts.fail} fail</span>
        <span className="pill pill-na">{counts.na} N/A</span>
      </div>
      <h2 className="section-label">Non-conformances</h2>
      {fails.length === 0 ? <p>No non-conformance will be raised.</p> : (
        <div className="stack">
          {fails.map((item) => {
            const response = draft.responses.find((entry) => entry.itemId === item.id);
            return (
              <article className="ncr-card" key={item.id}>
                <div className="card-top">
                  <strong>{item.code} {item.title}</strong>
                  <span className={`pill pill-${(response?.severity ?? "Major").toLowerCase()}`}>{response?.severity}</span>
                  {response ? <PriorityBadge priority={response.priority} /> : null}
                </div>
                <p className="clamp">{response?.comment}</p>
                <Link className="text-link" to={`/inspect/${draft.id}#item-${item.id}`}>Edit this line</Link>
              </article>
            );
          })}
        </div>
      )}
      <h2 className="section-label">Sign-off</h2>
      <p className="lede">{draft.inspectorName} signs as inspector. {draft.managerName || "The QA/QC manager"} can sign now or later.</p>
      <Link className="btn-text" to={`/inspect/${draft.id}/details`}>Edit names</Link>
      {blockers.length > 0 ? (
        <div className="errors" id="submit-errors">
          <ul>{blockers.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      ) : null}
      {error ? <div className="errors">{error}</div> : null}
      <div className="signs" style={{ marginTop: 12 }}>
        <div>
          <p className="sign-role">Inspector · {draft.inspectorName}</p>
          <SignaturePad
            testId="signature-inspector"
            value={draft.inspectorSignature}
            onChange={(inspectorSignature) => setDraft((current) => current ? { ...current, inspectorSignature } : current)}
          />
        </div>
        <div>
          <p className="sign-role">QA/QC manager · {draft.managerName || "Not named"}</p>
          <SignaturePad
            testId="signature-manager"
            value={draft.managerSignature}
            onChange={(managerSignature) => setDraft((current) => current ? { ...current, managerSignature } : current)}
          />
        </div>
      </div>
      <div className="actionbar">
        <div className="actionbar-inner">
          <div className="actionbar-copy">
            <strong>{blockers[0] ?? "Ready to submit"}</strong>
            <span>{draft.reportNumber}</span>
          </div>
          <button type="button" className="btn btn-gold" data-testid="submit-inspection" onClick={() => void send()} disabled={busy}>
            {busy ? "Submitting" : "Submit"}
          </button>
        </div>
      </div>
    </Page>
  );
}
