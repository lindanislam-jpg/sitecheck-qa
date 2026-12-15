import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Link } from "../paths";
import { PriorityBadge, PriorityPicker } from "../components/Priority";
import { Page, useTitle } from "../components/Shell";
import { readPhoto } from "../db";
import { formatDate, formatTimestamp, todayInput } from "../format";
import { compressImage } from "../images";
import { isOverdue } from "../logic";
import { useYard } from "../store";
import type { PhotoRecord, Priority } from "../types";

export function NcrDetail() {
  const { id = "" } = useParams();
  const { ncrs, projects, assignees, closeNcr, updateNcr } = useYard();
  const ncr = ncrs.find((item) => item.id === id);
  useTitle(ncr?.number ?? "NCR");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [closedPhoto, setClosedPhoto] = useState<PhotoRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const project = ncr ? projects.find((item) => item.id === ncr.projectId) : undefined;
  const assignee = ncr ? assignees.find((item) => item.id === ncr.assigneeId) : undefined;
  const overdue = ncr ? isOverdue(ncr, todayInput()) : false;

  useEffect(() => {
    if (!ncr?.closePhotoId) {
      setClosedPhoto(null);
      return;
    }
    let cancel = false;
    void readPhoto(ncr.closePhotoId).then((row) => {
      if (!cancel) setClosedPhoto(row ?? null);
    });
    return () => {
      cancel = true;
    };
  }, [ncr?.closePhotoId]);

  if (!ncr || !project) {
    return (
      <Page narrow>
        <h1 className="page-title">NCR not found</h1>
        <Link className="text-link" to="/registers/ncrs">Back to the register</Link>
      </Page>
    );
  }

  async function change(patch: { priority?: Priority; assigneeId?: string | null; dueDate?: string | null }) {
    if (!ncr) return;
    setError(null);
    try {
      await updateNcr(ncr.id, patch);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The NCR could not be updated.");
    }
  }

  async function close() {
    if (!ncr) return;
    setBusy(true);
    setError(null);
    try {
      await closeNcr(ncr.id, note, photo);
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
        <PriorityBadge priority={ncr.priority} />
      </div>
      <hr className="gold-rule" />
      <p>{ncr.description}</p>
      <dl className="detail-list">
        <div><dt>Project</dt><dd>{project.name}</dd></div>
        <div><dt>Client</dt><dd>{project.client}</dd></div>
        <div><dt>Item</dt><dd>{ncr.itemCode} {ncr.itemTitle}</dd></div>
        <div><dt>Raised</dt><dd>{formatTimestamp(ncr.raisedAt)}</dd></div>
        <div>
          <dt>Due</dt>
          <dd className={overdue ? "is-overdue" : undefined}>
            {ncr.dueDate ? formatDate(ncr.dueDate) : "No due date"}
            {overdue ? " · Overdue" : ""}
          </dd>
        </div>
        <div>
          <dt>Assignee</dt>
          <dd>
            {assignee ? `${assignee.name}, ${assignee.company}` : "Unassigned"}
            {assignee ? <span className="muted"> · {assignee.role} · {assignee.email} · {assignee.phone}</span> : null}
          </dd>
        </div>
        <div><dt>Inspection</dt><dd><Link className="text-link" to={`/inspections/${ncr.inspectionId}`}>{ncr.reportNumber}</Link></dd></div>
      </dl>
      {ncr.status === "Open" ? (
        <>
          <h2 className="section-label">Priority</h2>
          <PriorityPicker value={ncr.priority} label="NCR priority" onChange={(priority) => void change({ priority })} />
          <label className="field">
            <span>Assignee</span>
            <select
              className="select"
              data-testid="ncr-assignee"
              value={ncr.assigneeId ?? ""}
              onChange={(event) => void change({ assigneeId: event.target.value || null })}
            >
              <option value="">Unassigned</option>
              {assignees.map((person) => (
                <option key={person.id} value={person.id}>{person.name} · {person.company}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Due date</span>
            <input
              className="input"
              type="date"
              data-testid="ncr-due"
              value={ncr.dueDate ?? ""}
              onChange={(event) => void change({ dueDate: event.target.value || null })}
            />
          </label>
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
            <label className="field">
              <span>Close-out photo</span>
              <input
                className="input"
                type="file"
                accept="image/*"
                data-testid="close-photo"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) {
                    setPhoto(null);
                    setPhotoName("");
                    return;
                  }
                  void compressImage(file).then((blob) => {
                    setPhoto(blob);
                    setPhotoName(file.name);
                  }).catch((caught: unknown) => {
                    setError(caught instanceof Error ? caught.message : "The photo could not be read.");
                  });
                }}
              />
              {photoName ? <span className="muted">{photoName}</span> : null}
            </label>
            {error ? <div className="errors">{error}</div> : null}
            <div className="btn-row">
              <button type="submit" className="btn btn-navy" data-testid="close-ncr" disabled={busy}>
                {busy ? "Closing" : "Close NCR"}
              </button>
            </div>
          </form>
        </>
      ) : (
        <article className="record">
          <p className="kicker">Close-out</p>
          <p>{ncr.closeNote}</p>
          <p className="muted">{ncr.closedAt ? formatTimestamp(ncr.closedAt) : ""}</p>
          {closedPhoto ? <CloseStill photo={closedPhoto} /> : null}
        </article>
      )}
      {ncr.status === "Open" ? null : error ? <div className="errors">{error}</div> : null}
    </Page>
  );
}

function CloseStill({ photo }: { photo: PhotoRecord }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(photo.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  return url ? <img className="thumb" src={url} alt="Close-out photo" /> : null;
}
