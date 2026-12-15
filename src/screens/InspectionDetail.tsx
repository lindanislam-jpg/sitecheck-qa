import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Link } from "../paths";
import { typeById } from "../catalog";
import { PriorityBadge } from "../components/Priority";
import { Page, useTitle } from "../components/Shell";
import { listPhotos } from "../db";
import { formatDate } from "../format";
import { locationLabel, locationTypeOf, locationWord } from "../location";
import { isSignature, tally } from "../logic";
import { downloadInspectionReport, shareInspectionReport } from "../report";
import { useYard } from "../store";
import type { PhotoRecord } from "../types";

function Still({ photo }: { photo: PhotoRecord }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(photo.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo.id, photo.blob]);
  return url ? <img className="thumb" src={url} alt="" /> : null;
}

export function InspectionDetail() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { inspections, ncrs, projects, branding } = useYard();
  const inspection = inspections.find((item) => item.id === id);
  const project = inspection ? projects.find((item) => item.id === inspection.projectId) : undefined;
  const type = inspection ? typeById(inspection.typeId) : undefined;
  useTitle(inspection?.reportNumber ?? "Inspection");
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const justSubmitted = params.get("submitted") === "1";
  const linked = useMemo(
    () => ncrs.filter((ncr) => ncr.inspectionId === id).sort((a, b) => a.number.localeCompare(b.number)),
    [ncrs, id],
  );

  useEffect(() => {
    let cancel = false;
    void listPhotos(id).then((rows) => {
      if (!cancel) setPhotos(rows);
    });
    return () => {
      cancel = true;
    };
  }, [id]);

  const failCount = inspection ? tally(inspection).fail : 0;
  useEffect(() => {
    if (!justSubmitted || !inspection) return;
    if (failCount > 0 && linked.length === 0) return;
    const key = `sitecheck-downloaded:${inspection.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    setBusy(true);
    void downloadInspectionReport(inspection, linked)
      .catch((caught: unknown) => {
        sessionStorage.removeItem(key);
        setError(caught instanceof Error ? caught.message : "The PDF could not be prepared.");
      })
      .finally(() => setBusy(false));
  }, [justSubmitted, inspection, failCount, linked]);

  if (!inspection || !project || !type) {
    return (
      <Page narrow>
        <h1 className="page-title">Record not found</h1>
        <Link className="text-link" to="/registers">Back to the register</Link>
      </Page>
    );
  }

  const counts = tally(inspection);

  async function share() {
    if (!inspection) return;
    setBusy(true);
    setError(null);
    setShareNote(null);
    try {
      const result = await shareInspectionReport(inspection, linked);
      if (result === "downloaded") setShareNote("Sharing is not available in this browser, so the PDF was downloaded.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The PDF could not be shared.");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setError(null);
    try {
      await downloadInspectionReport(inspection!, linked);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The PDF could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page narrow>
      {justSubmitted ? (
        <div className="banner" data-testid="submitted-banner">
          <h2>Report submitted</h2>
          <p>
            {inspection.reportNumber}
            {linked.length > 0
              ? `. ${linked.length} non-conformance${linked.length === 1 ? "" : "s"} raised: ${linked.map((ncr) => ncr.number).join(", ")}.`
              : ". No non-conformance raised."}
          </p>
        </div>
      ) : null}
      <p className="kicker">{inspection.reportNumber}</p>
      <h1 className="page-title">{type.name}</h1>
      <p className="lede">{project.name}. {inspection.reference}. {formatDate(inspection.inspectionDate)}.</p>
      <hr className="gold-rule" />
      <div className="meta-row" style={{ marginTop: 14 }}>
        <span className="pill pill-pass">{counts.pass} pass</span>
        <span className="pill pill-fail">{counts.fail} fail</span>
        <span className="pill pill-na">{counts.na} N/A</span>
      </div>
      <dl className="detail-list">
        <div><dt>Client</dt><dd>{project.client}</dd></div>
        <div><dt>{locationTypeOf(project, locationWord(branding))}</dt><dd>{locationLabel(project, locationWord(branding))}</dd></div>
        <div><dt>Address</dt><dd>{project.location || "Not recorded"}</dd></div>
        <div><dt>Area</dt><dd>{inspection.area}</dd></div>
        <div><dt>{type.documentLabel}</dt><dd>{inspection.documentRef || "Not recorded"}</dd></div>
        <div><dt>Inspector</dt><dd>{inspection.inspectorName}</dd></div>
        <div><dt>QA/QC manager</dt><dd>{inspection.managerName || "Not recorded"}</dd></div>
      </dl>
      <div className="btn-row">
        <button type="button" className="btn btn-gold" data-testid="share-pdf" onClick={() => void share()} disabled={busy}>
          {busy ? "Preparing PDF" : "Share"}
        </button>
        <button type="button" className="btn btn-navy" data-testid="download-pdf" onClick={() => void download()} disabled={busy}>
          Download PDF
        </button>
        <Link className="btn btn-ghost" to="/registers/ncrs">NCR register</Link>
      </div>
      {shareNote ? <p className="lede">{shareNote}</p> : null}
      {error ? <div className="errors">{error}</div> : null}
      <h2 className="section-label">Checklist</h2>
      {type.items.map((item) => {
        const response = inspection.responses.find((entry) => entry.itemId === item.id);
        const ncr = linked.find((entry) => entry.itemId === item.id);
        const verdict = response?.verdict;
        return (
          <div className="line-result" key={item.id}>
            <span className="code">{item.code}</span>
            <div>
              <strong>{item.title}</strong>
              {response?.comment ? <p className="guidance">{response.comment}</p> : null}
              {ncr ? <Link className="text-link" to={`/ncrs/${ncr.id}`}>{ncr.number}</Link> : null}
              {verdict === "fail" && response ? <PriorityBadge priority={response.priority} /> : null}
              <div className="photos">{photos.filter((photo) => photo.itemId === item.id).map((photo) => <Still key={photo.id} photo={photo} />)}</div>
            </div>
            <span className={verdict === "fail" ? "pill pill-fail" : verdict === "pass" ? "pill pill-pass" : "pill pill-na"}>
              {verdict === "pass" ? "Pass" : verdict === "fail" ? "Fail" : verdict === "na" ? "N/A" : "—"}
            </span>
          </div>
        );
      })}
      <h2 className="section-label">Signatures</h2>
      <div className="signs">
        <div>
          <p className="sign-role">Inspector · {inspection.inspectorName}</p>
          {isSignature(inspection.inspectorSignature) ? <img className="sign-preview" alt="Inspector signature" src={inspection.inspectorSignature} /> : <p className="muted">No signature on this record.</p>}
        </div>
        <div>
          <p className="sign-role">QA/QC manager · {inspection.managerName || "Not named"}</p>
          {isSignature(inspection.managerSignature) ? <img className="sign-preview" alt="QA/QC manager signature" src={inspection.managerSignature} /> : <p className="muted">Not signed.</p>}
        </div>
      </div>
    </Page>
  );
}
