import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Link } from "../paths";
import { PriorityBadge } from "../components/Priority";
import { Page, useTitle } from "../components/Shell";
import { INSPECTION_TYPES, typeById } from "../catalog";
import { toInspectionCsv, toNcrCsv } from "../csv";
import { downloadText } from "../download";
import { fileStamp, formatDate, formatTimestamp, todayInput } from "../format";
import { compressImage } from "../images";
import { locationTypeOf, locationWord } from "../location";
import { filterInspections, filterNcrs, isOverdue, outcomeLabel } from "../logic";
import { useYard } from "../store";
import { PRIORITIES, type InspectionQuery, type NcrQuery } from "../types";

export function Registers() {
  const { tab } = useParams();
  const ncrTab = tab === "ncrs";
  useTitle(ncrTab ? "NCR register" : "Inspection register");
  const { inspections, ncrs, projects, assignees, branding, closeNcrs } = useYard();
  const word = locationWord(branding);
  const [inspectionQuery, setInspectionQuery] = useState<InspectionQuery>({ q: "", projectId: "", typeId: "", outcome: "" });
  const [ncrQuery, setNcrQuery] = useState<NcrQuery>({ q: "", projectId: "", status: "", severity: "", priority: "", sort: "status" });
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  const inspectionRows = useMemo(
    () => filterInspections(inspections, inspectionQuery, projects, INSPECTION_TYPES),
    [inspections, inspectionQuery, projects],
  );
  const ncrRows = useMemo(() => filterNcrs(ncrs, ncrQuery, projects), [ncrs, ncrQuery, projects]);

  function exportCsv() {
    const stamp = fileStamp();
    if (ncrTab) downloadText(toNcrCsv(ncrRows, projects, assignees), `slam-witness-ncrs-${stamp}.csv`);
    else downloadText(toInspectionCsv(inspectionRows, ncrs, projects), `slam-witness-inspections-${stamp}.csv`);
  }

  return (
    <Page>
      <p className="kicker">Registers</p>
      <h1 className="page-title">{ncrTab ? "NCR register" : "Inspection register"}</h1>
      <p className="lede">Submitted inspections and the non-conformances raised from them.</p>
      <hr className="gold-rule" />
      <div className="reg-tabs" role="tablist">
        <Link to="/registers" role="tab" className={ncrTab ? undefined : "active"} data-testid="tab-inspections">Inspections</Link>
        <Link to="/registers/ncrs" role="tab" className={ncrTab ? "active" : undefined} data-testid="tab-ncrs">NCRs</Link>
      </div>
      {ncrTab ? (
        <div className="filters">
          <label className="field">
            <span>Search</span>
            <input className="input" data-testid="register-search" value={ncrQuery.q} placeholder="Number, description, report" onChange={(event) => setNcrQuery({ ...ncrQuery, q: event.target.value })} />
          </label>
          <label className="field">
            <span>Project</span>
            <select className="select" value={ncrQuery.projectId} onChange={(event) => setNcrQuery({ ...ncrQuery, projectId: event.target.value })}>
              <option value="">All projects</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.code} · {locationTypeOf(project, word)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select className="select" data-testid="ncr-status" value={ncrQuery.status} onChange={(event) => setNcrQuery({ ...ncrQuery, status: event.target.value as NcrQuery["status"] })}>
              <option value="">All</option>
              <option value="Open">Open</option>
              <option value="Closed">Closed</option>
            </select>
          </label>
          <label className="field">
            <span>Severity</span>
            <select className="select" value={ncrQuery.severity} onChange={(event) => setNcrQuery({ ...ncrQuery, severity: event.target.value as NcrQuery["severity"] })}>
              <option value="">All</option>
              <option>Minor</option>
              <option>Major</option>
              <option>Critical</option>
            </select>
          </label>
          <label className="field">
            <span>Priority</span>
            <select className="select" data-testid="ncr-priority" value={ncrQuery.priority ?? ""} onChange={(event) => setNcrQuery({ ...ncrQuery, priority: event.target.value as NcrQuery["priority"] })}>
              <option value="">All</option>
              {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Sort</span>
            <select className="select" data-testid="ncr-sort" value={ncrQuery.sort ?? "status"} onChange={(event) => setNcrQuery({ ...ncrQuery, sort: event.target.value as NcrQuery["sort"] })}>
              <option value="status">Open first</option>
              <option value="priority">Priority</option>
              <option value="due">Due date</option>
              <option value="number">Number</option>
            </select>
          </label>
          <button type="button" className="btn btn-navy" data-testid="export-register" onClick={exportCsv}>Export CSV</button>
        </div>
      ) : (
        <div className="filters">
          <label className="field">
            <span>Search</span>
            <input className="input" data-testid="register-search" value={inspectionQuery.q} placeholder="Report, joint, inspector" onChange={(event) => setInspectionQuery({ ...inspectionQuery, q: event.target.value })} />
          </label>
          <label className="field">
            <span>Project</span>
            <select className="select" value={inspectionQuery.projectId} onChange={(event) => setInspectionQuery({ ...inspectionQuery, projectId: event.target.value })}>
              <option value="">All projects</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.code} · {locationTypeOf(project, word)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Type</span>
            <select className="select" value={inspectionQuery.typeId} onChange={(event) => setInspectionQuery({ ...inspectionQuery, typeId: event.target.value })}>
              <option value="">All types</option>
              {INSPECTION_TYPES.map((type) => <option key={type.id} value={type.id}>{type.shortName}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Result</span>
            <select className="select" value={inspectionQuery.outcome} onChange={(event) => setInspectionQuery({ ...inspectionQuery, outcome: event.target.value as InspectionQuery["outcome"] })}>
              <option value="">All</option>
              <option value="fail">Has a fail</option>
              <option value="accepted">Accepted</option>
            </select>
          </label>
          <button type="button" className="btn btn-navy" data-testid="export-register" onClick={exportCsv}>Export CSV</button>
        </div>
      )}
      {ncrTab && selected.length > 0 ? (
        <form
          className="bulk-close"
          onSubmit={(event) => {
            event.preventDefault();
            setClosing(true);
            setCloseError(null);
            void closeNcrs(selected, note, photo)
              .then(() => {
                setSelected([]);
                setNote("");
                setPhoto(null);
              })
              .catch((caught: unknown) => {
                setCloseError(caught instanceof Error ? caught.message : "Those NCRs could not be closed.");
              })
              .finally(() => setClosing(false));
          }}
        >
          <p className="kicker">Close {selected.length} selected</p>
          <label className="field">
            <span>Close-out note</span>
            <textarea className="textarea" data-testid="bulk-close-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
          </label>
          <label className="field">
            <span>Close-out photo</span>
            <input className="input" type="file" accept="image/*" data-testid="bulk-close-photo" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) {
                setPhoto(null);
                return;
              }
              void compressImage(file).then(setPhoto).catch((caught: unknown) => {
                setCloseError(caught instanceof Error ? caught.message : "The photo could not be read.");
              });
            }} />
          </label>
          {closeError ? <div className="errors">{closeError}</div> : null}
          <button type="submit" className="btn btn-navy" data-testid="bulk-close" disabled={closing}>{closing ? "Closing" : "Close selected"}</button>
        </form>
      ) : null}
      {ncrTab ? (
        <NcrTable
          rows={ncrRows}
          selected={selected}
          onToggle={(id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}
        />
      ) : <InspectionTable rows={inspectionRows} />}
    </Page>
  );
}

function InspectionTable({ rows }: { rows: ReturnType<typeof filterInspections> }) {
  const { projects } = useYard();
  if (rows.length === 0) return <p className="empty">No records match.</p>;
  return (
    <>
      <div className="reg-cards">
        {rows.map((inspection) => {
          const project = projects.find((entry) => entry.id === inspection.projectId);
          const type = typeById(inspection.typeId);
          const failed = outcomeLabel(inspection) !== "Accepted";
          return (
            <article className="insp-card" key={inspection.id}>
              <div className="card-top">
                <Link to={`/inspections/${inspection.id}`}>{inspection.reportNumber}</Link>
                <span className={failed ? "pill pill-fail" : "pill pill-accepted"}>{outcomeLabel(inspection)}</span>
              </div>
              <p className="clamp">{project?.name}. {type?.shortName}. {inspection.reference}.</p>
              <div className="meta-row">
                <span>{formatDate(inspection.inspectionDate)}</span>
                <span>{inspection.inspectorName}</span>
              </div>
            </article>
          );
        })}
      </div>
      <div className="table-wrap">
        <table className="reg-table">
          <thead>
            <tr>
              <th>Report</th>
              <th>Date</th>
              <th>Project</th>
              <th>Type</th>
              <th>Reference</th>
              <th>Inspector</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((inspection) => {
              const project = projects.find((entry) => entry.id === inspection.projectId);
              const type = typeById(inspection.typeId);
              const failed = outcomeLabel(inspection) !== "Accepted";
              return (
                <tr key={inspection.id}>
                  <td><Link to={`/inspections/${inspection.id}`}>{inspection.reportNumber}</Link></td>
                  <td>{formatDate(inspection.inspectionDate)}</td>
                  <td>{project?.code}</td>
                  <td>{type?.shortName}</td>
                  <td>{inspection.reference}</td>
                  <td>{inspection.inspectorName}</td>
                  <td><span className={failed ? "pill pill-fail" : "pill pill-accepted"}>{outcomeLabel(inspection)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function NcrTable({
  rows,
  selected,
  onToggle,
}: {
  rows: ReturnType<typeof filterNcrs>;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const { projects, assignees } = useYard();
  const today = todayInput();
  if (rows.length === 0) return <p className="empty">No records match.</p>;
  return (
    <>
      <div className="reg-cards" data-testid="ncr-register">
        {rows.map((ncr) => {
          const project = projects.find((entry) => entry.id === ncr.projectId);
          const assignee = assignees.find((entry) => entry.id === ncr.assigneeId);
          const overdue = isOverdue(ncr, today);
          return (
            <article className="ncr-card" key={ncr.id}>
              <div className="card-top">
                {ncr.status === "Open" ? (
                  <label className="checkline">
                    <input type="checkbox" checked={selected.includes(ncr.id)} aria-label={`Select ${ncr.number}`} onChange={() => onToggle(ncr.id)} />
                  </label>
                ) : null}
                <Link to={`/ncrs/${ncr.id}`}>{ncr.number}</Link>
                <span className={ncr.status === "Open" ? "pill pill-open" : "pill pill-closed"}>{ncr.status}</span>
              </div>
              <p className="clamp">{ncr.description}</p>
              <div className="meta-row">
                <PriorityBadge priority={ncr.priority} />
                <span className={`pill pill-${ncr.severity.toLowerCase()}`}>{ncr.severity}</span>
                <span>{project?.code}</span>
                <span className={overdue ? "is-overdue" : undefined}>{ncr.dueDate ? formatDate(ncr.dueDate) : formatTimestamp(ncr.raisedAt)}</span>
                {assignee ? <span>{assignee.name}</span> : null}
              </div>
            </article>
          );
        })}
      </div>
      <div className="table-wrap" data-testid="ncr-register-table">
        <table className="reg-table">
          <thead>
            <tr>
              <th>NCR</th>
              <th>Status</th>
              <th>Severity</th>
              <th>Priority</th>
              <th>Due</th>
              <th>Raised</th>
              <th>Project</th>
              <th>Item</th>
              <th>Description</th>
              <th>Report</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((ncr) => {
              const project = projects.find((entry) => entry.id === ncr.projectId);
              const overdue = isOverdue(ncr, today);
              return (
                <tr key={ncr.id}>
                  <td><Link to={`/ncrs/${ncr.id}`}>{ncr.number}</Link></td>
                  <td><span className={ncr.status === "Open" ? "pill pill-open" : "pill pill-closed"}>{ncr.status}</span></td>
                  <td><span className={`pill pill-${ncr.severity.toLowerCase()}`}>{ncr.severity}</span></td>
                  <td><PriorityBadge priority={ncr.priority} /></td>
                  <td className={overdue ? "is-overdue" : undefined}>{ncr.dueDate ? formatDate(ncr.dueDate) : ""}</td>
                  <td>{formatTimestamp(ncr.raisedAt)}</td>
                  <td>{project?.code}</td>
                  <td>{ncr.itemCode}</td>
                  <td>{ncr.description}</td>
                  <td><Link to={`/inspections/${ncr.inspectionId}`}>{ncr.reportNumber}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
