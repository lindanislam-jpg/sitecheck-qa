import { Link } from "../paths";
import { typeById } from "../catalog";
import { PriorityBadge } from "../components/Priority";
import { formatDate, todayInput } from "../format";
import { locationLabel, locationWord, recordTitle } from "../location";
import { isOverdue, outcomeLabel, summarize } from "../logic";
import { activeProjects } from "./ProjectsPage";
import { useYard } from "../store";
import { Page, useTitle } from "../components/Shell";

export function Dashboard() {
  useTitle("Overview");
  const { inspections, ncrs, projects, branding, removeDraft } = useYard();
  const word = locationWord(branding);
  const openProjects = activeProjects(projects);
  const places = [...new Set(openProjects.map((project) => locationLabel(project, word)).filter(Boolean))];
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
      <h1 className="page-title">{recordTitle(word)}</h1>
      <p className="lede">{places.length ? `${places.join(" · ")}. ` : ""}Records stay in this browser.</p>
      <hr className="gold-rule" />
      <div className="btn-row">
        <Link className="btn btn-gold" to="/projects/new" data-testid="new-project">+ New project</Link>
        <Link className="btn btn-navy" to="/inspect/new" data-testid="start-inspection">Start inspection</Link>
      </div>
      {openProjects.length === 0 ? (
        <article className="draft-card">
          <h2>No projects yet</h2>
          <p>Start a project, then add inspections and witness points.</p>
          <Link className="btn btn-gold" to="/projects/new" data-testid="start-first-project">Start your first project</Link>
        </article>
      ) : (
        <section className="panel">
          <h2>Projects</h2>
          {openProjects.slice(0, 5).map((project) => (
            <Link className="panel-link" to={`/projects/${project.id}`} key={project.id}>
              <strong>{project.name}</strong>
              <span>{project.code} · {project.client}</span>
            </Link>
          ))}
          <Link className="panel-link" to="/projects"><strong>All projects</strong></Link>
        </section>
      )}
      {drafts.map((draft) => {
        const project = projects.find((entry) => entry.id === draft.projectId);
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
      <section className="stats" aria-label={`${recordTitle(word)} totals`}>
        <article className="stat accent">
          <strong className="stat-value">{summary.openNcrs}</strong>
          <span className="stat-label">Open NCRs</span>
          <span className="stat-note">{breakdown || "None open"}</span>
        </article>
        <article className="stat">
          <strong className={`stat-value${summary.overdueNcrs > 0 ? " is-overdue" : ""}`}>{summary.overdueNcrs}</strong>
          <span className="stat-label">Overdue</span>
        </article>
        <article className="stat">
          <strong className="stat-value">{summary.closedNcrs}</strong>
          <span className="stat-label">Closed</span>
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
            const project = projects.find((entry) => entry.id === ncr.projectId);
            const overdue = isOverdue(ncr, todayInput());
            return (
              <Link className="panel-link" to={`/ncrs/${ncr.id}`} key={ncr.id}>
                <strong>{ncr.number} · {ncr.severity}</strong>
                <span>
                  <PriorityBadge priority={ncr.priority} /> {project?.code}
                  {" · "}
                  <span className={overdue ? "is-overdue" : undefined}>{ncr.dueDate ? formatDate(ncr.dueDate) : formatDate(ncr.raisedAt.slice(0, 10))}</span>
                </span>
              </Link>
            );
          })}
          <Link className="panel-link" to="/registers/ncrs"><strong>NCR register</strong></Link>
        </section>
        <section className="panel">
          <h2>This week</h2>
          {week.length === 0 ? <p className="empty">No inspections submitted this week.</p> : null}
          {week.map((inspection) => {
            const project = projects.find((entry) => entry.id === inspection.projectId);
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
