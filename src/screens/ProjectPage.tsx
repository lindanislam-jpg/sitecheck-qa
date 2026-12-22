import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Link, useNavigate } from "../paths";
import { CameraActions } from "../components/CameraActions";
import { MarkupPad } from "../components/MarkupPad";
import { Page, useTitle } from "../components/Shell";
import { listPhotos } from "../db";
import { formatDate } from "../format";
import { locationLabel, locationTypeOf, locationWord } from "../location";
import { activeProjects } from "./ProjectsPage";
import { useYard } from "../store";
import type { PhotoRecord } from "../types";

function Thumb({ photo }: { photo: PhotoRecord }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(photo.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo.id, photo.blob]);
  return url ? <img className="thumb" src={url} alt="" /> : null;
}

export function ProjectPage() {
  useTitle("Project");
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { projects, inspections, branding, updateProject, addProjectPhoto, updatePhotoCaption, deleteProjectPhoto } = useYard();
  const project = projects.find((entry) => entry.id === id);
  const word = locationWord(branding);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [markup, setMarkup] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const open = activeProjects(projects);

  async function refresh() {
    if (!project) return;
    setPhotos(await listPhotos(`project:${project.id}`));
  }

  useEffect(() => {
    void refresh();
  }, [id]);

  if (!project) return <Page narrow><h1 className="page-title">Project not found</h1></Page>;

  const records = inspections.filter((inspection) => inspection.projectId === project.id);
  const closed = project.status === "archived";

  async function savePhoto(blob: Blob, name: string) {
    setError("");
    setMarkup(blob);
    await Promise.resolve(name);
  }

  async function storeMarkup(blob: Blob) {
    try {
      const photo = await addProjectPhoto(project!.id, blob, "photo.jpg");
      setPhotos((current) => [...current, photo]);
      setMarkup(null);
    } catch (caught) {
      setMarkup(null);
      setError(caught instanceof Error ? caught.message : "The photo could not be stored.");
    }
  }

  return (
    <Page narrow>
      {markup ? <MarkupPad blob={markup} onCancel={() => setMarkup(null)} onSave={(blob) => void storeMarkup(blob)} /> : null}
      <p className="kicker">{closed ? "Closed" : "Project"} · {project.code}</p>
      <h1 className="page-title" data-testid="project-title">{project.name}</h1>
      <p className="lede">{project.client}. {locationTypeOf(project, word)} · {locationLabel(project, word)}.</p>
      {project.location ? <p className="lede">{project.location}</p> : null}
      {project.assigneeName ? <p className="lede">Inspector: {project.assigneeName}</p> : null}
      {project.startDate ? <p className="lede">Starts {formatDate(project.startDate)}</p> : null}
      <label className="field">
        <span>Switch project</span>
        <select className="select" data-testid="switch-project" value={project.id} onChange={(event) => navigate(`/projects/${event.target.value}`)}>
          {open.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          {closed ? <option value={project.id}>{project.name}</option> : null}
        </select>
      </label>
      <div className="btn-row">
        <Link className="btn btn-gold" to={`/inspect/new?project=${project.id}`} data-testid="project-inspect">New inspection</Link>
        <Link className="btn btn-navy" to={`/projects/${project.id}/edit`}>Edit</Link>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="archive-project"
          onClick={() => void updateProject(project.id, { status: closed ? "active" : "archived" })}
        >
          {closed ? "Reopen" : "Close project"}
        </button>
      </div>
      <h2 className="section-label">Photos</h2>
      <CameraActions testId="project" onPhoto={savePhoto} />
      {error ? <div className="errors">{error}</div> : null}
      <div className="photo-grid">
        {photos.map((photo) => (
          <article className="photo-card" key={photo.id}>
            <Thumb photo={photo} />
            <p className="muted">{new Date(photo.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
            <input
              className="input"
              placeholder="Caption"
              defaultValue={photo.caption || ""}
              data-testid={`caption-${photo.id}`}
              onBlur={(event) => void updatePhotoCaption(photo.id, event.target.value)}
            />
            <button type="button" className="btn btn-ghost" onClick={() => void deleteProjectPhoto(photo.id).then(() => setPhotos((current) => current.filter((item) => item.id !== photo.id)))}>Delete</button>
          </article>
        ))}
      </div>
      <h2 className="section-label">Inspections</h2>
      {records.length === 0 ? <p className="empty">No inspections on this project yet.</p> : null}
      {records.map((inspection) => (
        <Link className="panel-link" to={inspection.status === "draft" ? `/inspect/${inspection.id}` : `/inspections/${inspection.id}`} key={inspection.id}>
          <strong>{inspection.reportNumber}</strong>
          <span>{inspection.status} · {inspection.reference || "No reference"}</span>
        </Link>
      ))}
    </Page>
  );
}
