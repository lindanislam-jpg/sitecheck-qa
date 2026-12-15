import { Link } from "react-router-dom";
import { projectById, typeById } from "../catalog";
import { formatDate } from "../format";
import { outcomeLabel, summarize } from "../logic";
import { useYard } from "../store";
import { Page, useTitle } from "../components/Shell";

export function Dashboard() {
  useTitle("Overview");
  const { inspections, ncrs, removeDraft } = useYard();
  const summary = summarize(inspections, ncrs, new Date());
  const drafts = inspections
    .filter((inspection) => inspection.status === "draft")
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const open = ncrs
    .filter((ncr) => ncr.status === "Open")
    .sort((a, b) => (a.raisedAt < b.raisedAt ? 1 : -1));
  const week = inspections
    .filter((inspection) => inspection.status === "submitted" && summarize([inspection], [], new Date()).inspectionsThisWeek === 1)
    .sort((a, b) => (a.inspectionDate < b.inspectionDate ? 1 : -1));
  const breakdown = [
    summary.openCritical ? `${summary.openCritical} critical` : "",
    summary.openMajor ? `${summary.openMajor} major` : "",
    summary.openMinor ? `${summary.openMinor} minor` : "",
  ].filter(Boolean).join(", ");

  return (
    <Page>
      <p className="kicker">Overview</p>
      <h1 className="page-title">Yard record</h1>
      <p className="lede">Harth fabrication yard and the Lowbar workshop. Records stay in this browser.</p>
      <hr className="gold-rule" />
      <div className="btn-row">
        <Link className="btn btn-gold" to="/inspect/new" data-testid="start-inspection">Start inspection</Link>
      </div>
      {drafts.map((draft) => {
        const project = projectById(draft.projectId);
        const type = typeById(draft.typeId);
        return (
          <article className="draft-card" key={draft.id}>
            <p className="kicker">In progress</p>
            <strong>{draft.reportNumber}</strong>
            <p className="lede">{project?.code} · {type?.shortName} · {draft.reference || "No reference yet"}</p>
            <div className="btn-row">
              <Link className="btn btn-navy" to={`/inspect/${draft.id}`}>Continue</Link>
              <button type="button" className="btn btn-ghost" onClick={() => void removeDraft(draft.id)}>Discard</button>
            </div>
          </article>
        );
      })}
      <section className="stats" aria-label="Yard totals">
        <article className="stat accent">
          <strong className="stat-value">{summary.openNcrs}</strong>
          <span className="stat-label">Open NCRs</span>
          <span className="stat-note">{breakdown || "None open"}</span>
        </article>
        <article className="stat">
          <strong className="stat-value">{summary.inspectionsThisWeek}</strong>
          <span className="stat-label">Inspections this week</span>
        </article>
        <article className="stat">
          <strong className="stat-value">{summary.acceptance === null ? "—" : `${summary.acceptance}%`}</strong>
          <span className="stat-label">Items accepted</span>
        </article>
        <article className="stat">
          <strong className="stat-value">{summary.submitted}</strong>
          <span className="stat-label">Submitted records</span>
        </article>
      </section>
      <div className="split">
        <section className="panel">
          <h2>Open non-conformances</h2>
          {open.length === 0 ? <p className="empty">No open non-conformances.</p> : null}
          {open.slice(0, 5).map((ncr) => {
            const project = projectById(ncr.projectId);
            return (
              <Link className="panel-link" to={`/ncrs/${ncr.id}`} key={ncr.id}>
                <strong>{ncr.number} · {ncr.severity}</strong>
                <span>{project?.code} · {formatDate(ncr.raisedAt.slice(0, 10))}</span>
              </Link>
            );
          })}
          <Link className="panel-link" to="/registers/ncrs"><strong>NCR register</strong></Link>
        </section>
        <section className="panel">
          <h2>This week</h2>
          {week.length === 0 ? <p className="empty">No inspections submitted this week.</p> : null}
          {week.map((inspection) => {
            const project = projectById(inspection.projectId);
            const type = typeById(inspection.typeId);
            return (
              <Link className="panel-link" to={`/inspections/${inspection.id}`} key={inspection.id}>
                <strong>{inspection.reportNumber} · {outcomeLabel(inspection)}</strong>
                <span>{project?.code} · {type?.shortName} · {inspection.reference}</span>
              </Link>
            );
          })}
          <Link className="panel-link" to="/registers"><strong>Inspection register</strong></Link>
        </section>
      </div>
    </Page>
  );
}
