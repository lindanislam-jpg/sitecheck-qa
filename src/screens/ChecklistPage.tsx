import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Link, Navigate, useNavigate } from "../paths";
import { typeById } from "../catalog";
import { MarkupPad } from "../components/MarkupPad";
import { PriorityPicker } from "../components/Priority";
import { Page, useTitle } from "../components/Shell";
import { listPhotos } from "../db";
import { compressImage, samplePhoto } from "../images";
import { tally } from "../logic";
import { useYard } from "../store";
import type { Inspection, PhotoRecord, Priority, Response, Severity, Verdict } from "../types";

function Thumb({ photo, onRemove }: { photo: PhotoRecord; onRemove: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(photo.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo.id, photo.blob]);
  return (
    <span className="thumb-wrap">
      {url ? <img className="thumb" src={url} alt="" /> : null}
      <button type="button" className="thumb-remove" aria-label="Remove photo" onClick={onRemove}>×</button>
    </span>
  );
}

export function ChecklistPage() {
  useTitle("Checklist");
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { inspections, projects, saveDraft, addPhoto, removePhoto } = useYard();
  const saved = inspections.find((inspection) => inspection.id === id);
  const [draft, setDraft] = useState<Inspection | null>(saved ?? null);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [saveLabel, setSaveLabel] = useState("Saved");
  const [itemError, setItemError] = useState<Record<string, string>>({});
  const removed = useRef(new Set<string>());
  const targetItem = useRef<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [markup, setMarkup] = useState<{ itemId: string; blob: Blob; name: string } | null>(null);

  useEffect(() => {
    let cancel = false;
    void listPhotos(id).then((rows) => {
      if (cancel) return;
      setPhotos((current) => {
        const map = new Map(current.map((photo) => [photo.id, photo]));
        for (const photo of rows) {
          if (!removed.current.has(photo.id)) map.set(photo.id, photo);
        }
        return [...map.values()].filter((photo) => !removed.current.has(photo.id));
      });
    });
    return () => {
      cancel = true;
    };
  }, [id]);

  const latest = useRef(draft);
  latest.current = draft;
  useEffect(() => {
    if (!draft || draft.status !== "draft") return;
    const timer = window.setTimeout(() => {
      const current = latest.current;
      if (!current || current.status !== "draft") return;
      setSaveLabel("Saving");
      void saveDraft(current).then(() => setSaveLabel("Saved")).catch(() => setSaveLabel("Not saved"));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, saveDraft]);

  if (!saved || !draft) {
    return (
      <Page narrow>
        <h1 className="page-title">Record not found</h1>
        <Link className="text-link" to="/">Back to overview</Link>
      </Page>
    );
  }
  if (saved.status === "submitted") return <Navigate to={`/inspections/${saved.id}`} replace />;

  const project = projects.find((entry) => entry.id === draft.projectId);
  const type = typeById(draft.typeId);
  if (!project || !type) return <Page narrow><h1 className="page-title">Record not found</h1></Page>;

  const counts = tally(draft);
  const answered = counts.pass + counts.fail + counts.na;

  function update(itemId: string, partial: Partial<Response>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            responses: current.responses.map((response) =>
              response.itemId === itemId ? { ...response, ...partial } : response,
            ),
          }
        : current,
    );
  }

  async function onFile(file: File | undefined) {
    const itemId = targetItem.current;
    if (!file || !itemId) return;
    setItemError((current) => ({ ...current, [itemId]: "" }));
    try {
      const blob = await compressImage(file);
      setMarkup({ itemId, blob, name: file.name || "photo.jpg" });
    } catch (caught) {
      setItemError((current) => ({
        ...current,
        [itemId]: caught instanceof Error ? caught.message : "The photo could not be stored.",
      }));
    }
  }

  async function useSample(itemId: string) {
    setItemError((current) => ({ ...current, [itemId]: "" }));
    try {
      const blob = await samplePhoto();
      setMarkup({ itemId, blob, name: "weld-toe.jpg" });
    } catch (caught) {
      setItemError((current) => ({
        ...current,
        [itemId]: caught instanceof Error ? caught.message : "The sample photo could not be stored.",
      }));
    }
  }

  async function saveMarkup(blob: Blob) {
    if (!markup || !draft) return;
    const itemId = markup.itemId;
    try {
      const stored = await addPhoto(draft.id, itemId, blob, markup.name);
      setDraft((current) =>
        current
          ? {
              ...current,
              responses: current.responses.map((response) =>
                response.itemId === itemId
                  ? { ...response, photoIds: [...response.photoIds, stored.photo.id] }
                  : response,
              ),
            }
          : current,
      );
      setPhotos((current) => [...current, stored.photo]);
      setMarkup(null);
    } catch (caught) {
      setMarkup(null);
      setItemError((current) => ({
        ...current,
        [itemId]: caught instanceof Error ? caught.message : "The photo could not be stored.",
      }));
    }
  }

  async function goReview() {
    try {
      await saveDraft(draft!);
      navigate(`/inspect/${draft!.id}/review`);
    } catch {
      setSaveLabel("Not saved");
    }
  }

  return (
    <Page narrow barred>
      {markup ? <MarkupPad blob={markup.blob} onCancel={() => setMarkup(null)} onSave={(blob) => void saveMarkup(blob)} /> : null}
      <p className="kicker">{draft.reportNumber}</p>
      <h1 className="page-title">{type.shortName}</h1>
      <p className="lede">{project.name}. {draft.reference || "No reference"} · {draft.area || "No area"}</p>
      <p className="lede">{type.standard}</p>
      <Link className="btn-text" to={`/inspect/${draft.id}/details`}>Edit details</Link>
      <div className="progress-head">
        <strong>{answered} of {counts.total} answered</strong>
        <span className="save-state">{saveLabel}</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-bar" style={{ width: `${counts.total ? (answered / counts.total) * 100 : 0}%` }} />
      </div>
      <div data-testid="checklist">
        {type.items.map((item) => {
          const response = draft.responses.find((entry) => entry.itemId === item.id);
          const verdict = response?.verdict ?? null;
          const itemPhotos = photos.filter((photo) => photo.itemId === item.id);
          return (
            <article
              key={item.id}
              id={`item-${item.id}`}
              className={`check${verdict ? ` is-${verdict === "na" ? "na" : verdict}` : ""}`}
              data-open={verdict ? "false" : "true"}
            >
              <span className="code">{item.code}</span>
              <h3>{item.title}</h3>
              <p className="guidance">{item.guidance}</p>
              <div className="seg" role="radiogroup" aria-label={`Result for ${item.title}`}>
                {(["pass", "fail", "na"] as Verdict[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={verdict === option}
                    className={option === "pass" ? "is-pass" : option === "fail" ? "is-fail" : "is-na"}
                    data-testid={`verdict-${item.id}-${option}`}
                    onClick={() =>
                      update(item.id, {
                        verdict: option,
                        priority: option === "fail" && (response?.priority ?? "N/A") === "N/A" ? "Medium" : response?.priority,
                      })
                    }
                  >
                    {option === "na" ? "N/A" : option === "pass" ? "Pass" : "Fail"}
                  </button>
                ))}
              </div>
              {verdict === "fail" ? (
                <>
                  <div className="sev" role="radiogroup" aria-label={`Severity for ${item.title}`}>
                    {(["Minor", "Major", "Critical"] as Severity[]).map((severity) => (
                      <button
                        key={severity}
                        type="button"
                        role="radio"
                        aria-checked={(response?.severity ?? item.defaultSeverity) === severity}
                        data-testid={`severity-${item.id}-${severity}`}
                        onClick={() => update(item.id, { severity })}
                      >
                        {severity}
                      </button>
                    ))}
                  </div>
                  <PriorityPicker
                    value={response?.priority ?? "Medium"}
                    label={`Priority for ${item.title}`}
                    onChange={(priority: Priority) => update(item.id, { priority })}
                  />
                  <p className="ncr-hint">Submitting will raise an NCR at this severity and priority.</p>
                </>
              ) : null}
              <label className="field">
                <span>{verdict === "fail" ? "What was found" : "Comment"}</span>
                <textarea
                  className="textarea"
                  data-testid={`comment-${item.id}`}
                  maxLength={1000}
                  value={response?.comment ?? ""}
                  onChange={(event) => update(item.id, { comment: event.target.value })}
                />
              </label>
              {itemPhotos.length > 0 ? (
                <div className="photos">
                  {itemPhotos.map((photo) => (
                    <Thumb
                      key={photo.id}
                      photo={photo}
                      onRemove={() => {
                        removed.current.add(photo.id);
                        setPhotos((current) => current.filter((entry) => entry.id !== photo.id));
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                responses: current.responses.map((entry) =>
                                  entry.itemId === item.id
                                    ? { ...entry, photoIds: entry.photoIds.filter((photoId) => photoId !== photo.id) }
                                    : entry,
                                ),
                              }
                            : current,
                        );
                        void removePhoto(draft.id, photo.id);
                      }}
                    />
                  ))}
                </div>
              ) : null}
              <div className="photo-actions">
                <button
                  type="button"
                  data-testid={`camera-${item.id}`}
                  onClick={() => {
                    targetItem.current = item.id;
                    if (cameraRef.current) cameraRef.current.value = "";
                    cameraRef.current?.click();
                  }}
                >
                  Camera
                </button>
                <button
                  type="button"
                  data-testid={`upload-${item.id}`}
                  onClick={() => {
                    targetItem.current = item.id;
                    if (fileRef.current) fileRef.current.value = "";
                    fileRef.current?.click();
                  }}
                >
                  Upload
                </button>
                <button type="button" data-testid={`sample-photo-${item.id}`} onClick={() => void useSample(item.id)}>
                  Sample
                </button>
              </div>
              {itemError[item.id] ? <p className="item-error">{itemError[item.id]}</p> : null}
            </article>
          );
        })}
      </div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <div className="actionbar">
        <div className="actionbar-inner">
          <div className="actionbar-copy">
            <strong>{counts.open === 0 ? "Ready to review" : `${counts.open} still open`}</strong>
            <span>{counts.fail > 0 ? `${counts.fail} will raise an NCR` : "Pass, fail or N/A on each line"}</span>
          </div>
          <button type="button" className="btn btn-gold" data-testid="review-inspection" onClick={() => void goReview()}>
            Review
          </button>
        </div>
      </div>
    </Page>
  );
}
