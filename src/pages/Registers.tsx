import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { INSPECTION_TYPES, PROJECTS, projectById, typeById } from "../catalog";
import { toInspectionCsv, toNcrCsv } from "../csv";
import { downloadText } from "../download";
import { fileStamp, formatDate, formatTimestamp } from "../format";
import { filterInspections, filterNcrs, outcomeLabel } from "../logic";
import { useYard } from "../store";
import { Page, useTitle } from "../components/Shell";
import type { InspectionQuery, NcrQuery } from "../types";

export function Registers() {
  const { tab } = useParams();
  const ncrTab = tab === "ncrs";
  useTitle(ncrTab ? "NCR register" : "Inspection register");
  const { inspections, ncrs } = useYard();
  const [inspectionQuery, setInspectionQuery] = useState<InspectionQuery>({ q: "", projectId: "", typeId: "", outcome: "" });
  const [ncrQuery, setNcrQuery] = useState<NcrQuery>({ q: "", projectId: "", status: "", severity: "" });

  const inspectionRows = useMemo(
    () => filterInspections(inspections, inspectionQuery, PROJECTS, INSPECTION_TYPES),
    [inspections, inspectionQuery],
  );
  const ncrRows = useMemo(() => filterNcrs(ncrs, ncrQuery, PROJECTS), [ncrs, ncrQuery]);

  function exportCsv() {
    const stamp = fileStamp();
    if (ncrTab) downloadText(toNcrCsv(ncrRows), `slam-siteaudit-ncrs-${stamp}.csv`);
    else downloadText(toInspectionCsv(inspectionRows, ncrs), `slam-siteaudit-inspections-${stamp}.csv`);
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
              {PROJECTS.map((project) => <option key={project.id} value={project.id}>{project.code}</option>)}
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
              {PROJECTS.map((project) => <option key={project.id} value={project.id}>{project.code}</option>)}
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
      {ncrTab ? <NcrTable rows={ncrRows} /> : <InspectionTable rows={inspectionRows} />}
    </Page>
  );
}

function InspectionTable({ rows }: { rows: ReturnType<typeof filterInspections> }) {
  if (rows.length === 0) return <p className="empty">No records match.</p>;
  return (
    <>
      <div className="reg-cards">
        {rows.map((inspection) => {
          const project = projectById(inspection.projectId);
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
              const project = projectById(inspection.projectId);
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

function NcrTable({ rows }: { rows: ReturnType<typeof filterNcrs> }) {
  if (rows.length === 0) return <p className="empty">No records match.</p>;
  return (
    <>
      <div className="reg-cards" data-testid="ncr-register">
        {rows.map((ncr) => {
          const project = projectById(ncr.projectId);
          return (
            <article className="ncr-card" key={ncr.id}>
              <div className="card-top">
                <Link to={`/ncrs/${ncr.id}`}>{ncr.number}</Link>
                <span className={ncr.status === "Open" ? "pill pill-open" : "pill pill-closed"}>{ncr.status}</span>
              </div>
              <p className="clamp">{ncr.description}</p>
              <div className="meta-row">
                <span className={`pill pill-${ncr.severity.toLowerCase()}`}>{ncr.severity}</span>
                <span>{project?.code}</span>
                <span>{formatTimestamp(ncr.raisedAt)}</span>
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
              <th>Raised</th>
              <th>Project</th>
              <th>Item</th>
              <th>Description</th>
              <th>Report</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((ncr) => {
              const project = projectById(ncr.projectId);
              return (
                <tr key={ncr.id}>
                  <td><Link to={`/ncrs/${ncr.id}`}>{ncr.number}</Link></td>
                  <td><span className={ncr.status === "Open" ? "pill pill-open" : "pill pill-closed"}>{ncr.status}</span></td>
                  <td><span className={`pill pill-${ncr.severity.toLowerCase()}`}>{ncr.severity}</span></td>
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
