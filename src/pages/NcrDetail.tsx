import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { projectById } from "../catalog";
import { Page, useTitle } from "../components/Shell";
import { formatTimestamp } from "../format";
import { useYard } from "../store";

export function NcrDetail() {
  const { id = "" } = useParams();
  const { ncrs, closeNcr } = useYard();
  const ncr = ncrs.find((item) => item.id === id);
  useTitle(ncr?.number ?? "NCR");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const project = ncr ? projectById(ncr.projectId) : undefined;

  if (!ncr || !project) {
    return (
      <Page narrow>
        <h1 className="page-title">NCR not found</h1>
        <Link className="text-link" to="/registers/ncrs">Back to the register</Link>
      </Page>
    );
  }

  async function close() {
    if (!ncr) return;
    setBusy(true);
    setError(null);
    try {
      await closeNcr(ncr.id, note);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The NCR could not be closed.");
      setBusy(false);
    }
  }

  return (
    <Page narrow>
      <p className="kicker">{project.code} · {ncr.reportNumber}</p>
      <h1 className="page-title">{ncr.number}</h1>
      <div className="meta-row" style={{ marginTop: 10 }}>
        <span className={ncr.status === "Open" ? "pill pill-open" : "pill pill-closed"}>{ncr.status}</span>
        <span className={`pill pill-${ncr.severity.toLowerCase()}`}>{ncr.severity}</span>
      </div>
      <hr className="gold-rule" />
      <p>{ncr.description}</p>
      <dl className="detail-list">
        <div><dt>Project</dt><dd>{project.name}</dd></div>
        <div><dt>Client</dt><dd>{project.client}</dd></div>
        <div><dt>Item</dt><dd>{ncr.itemCode} {ncr.itemTitle}</dd></div>
        <div><dt>Raised</dt><dd>{formatTimestamp(ncr.raisedAt)}</dd></div>
        <div><dt>Inspection</dt><dd><Link className="text-link" to={`/inspections/${ncr.inspectionId}`}>{ncr.reportNumber}</Link></dd></div>
      </dl>
      {ncr.status === "Closed" ? (
        <article className="record">
          <p className="kicker">Close-out</p>
          <p>{ncr.closeNote}</p>
          <p className="muted">{ncr.closedAt ? formatTimestamp(ncr.closedAt) : ""}</p>
        </article>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void close();
          }}
        >
          <label className="field">
            <span>Close-out</span>
            <textarea
              className="textarea"
              data-testid="close-note"
              value={note}
              maxLength={1000}
              placeholder="What was done, and who accepted it"
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {error ? <div className="errors">{error}</div> : null}
          <div className="btn-row">
            <button type="submit" className="btn btn-navy" data-testid="close-ncr" disabled={busy}>
              {busy ? "Closing" : "Close NCR"}
            </button>
          </div>
        </form>
      )}
    </Page>
  );
}
