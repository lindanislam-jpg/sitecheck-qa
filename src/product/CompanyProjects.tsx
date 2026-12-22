import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CameraActions } from "../components/CameraActions";
import { MarkupPad } from "../components/MarkupPad";
import { chosenLocationType, emptyProjectDraft, ProjectFields, type ProjectDraft } from "../components/ProjectFields";

type ClientRow = { id: string; name: string };
type ProjectRow = {
  id: string;
  name: string;
  code: string;
  client_id: string;
  client: string;
  location_type: string;
  location_name: string;
  address: string;
  start_date: string;
  assignee_name: string;
  status: string;
};
type PhotoRow = { id: string; name: string; caption: string; item_id: string; taken_at: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(body.error || "The request failed.");
  return body;
}

function queuePhoto(payload: Record<string, string>) {
  const queue = JSON.parse(localStorage.getItem("slam-photo-sync") || "[]") as Record<string, string>[];
  queue.push(payload);
  localStorage.setItem("slam-photo-sync", JSON.stringify(queue));
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}

export async function attachInspectionPhoto(inspectionId: string, itemId: string, blob: Blob): Promise<void> {
  const content = await blobToBase64(blob);
  await sendPhoto({ inspectionId, itemId, content, name: "photo.jpg", takenAt: new Date().toISOString(), caption: "" });
}

async function sendPhoto(payload: Record<string, string>): Promise<void> {
  if (!navigator.onLine) {
    queuePhoto(payload);
    throw new Error("Saved on this device. It will sync when you are back online.");
  }
  try {
    await api("photos", { method: "POST", body: JSON.stringify(payload) });
  } catch {
    queuePhoto(payload);
    throw new Error("Saved on this device. It will sync when you are back online.");
  }
}

export async function flushPhotoQueue(): Promise<number> {
  const queue = JSON.parse(localStorage.getItem("slam-photo-sync") || "[]") as Record<string, string>[];
  const left: Record<string, string>[] = [];
  for (const payload of queue) {
    try {
      await api("photos", { method: "POST", body: JSON.stringify(payload) });
    } catch {
      left.push(payload);
    }
  }
  localStorage.setItem("slam-photo-sync", JSON.stringify(left));
  return queue.length - left.length;
}

function FrameBits({ children }: { children: ReactNode }) {
  return <div className="stack">{children}</div>;
}

export function ProjectSummary() {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void api<{ projects: ProjectRow[] }>("projects").then((result) => {
      setProjects(result.projects);
      setReady(true);
    }).catch(() => setReady(true));
  }, []);
  if (!ready) return null;
  const open = projects.filter((project) => project.status !== "archived");
  if (open.length === 0) {
    return (
      <article className="draft-card">
        <h2>No projects yet</h2>
        <p>Start a project, then add inspections and witness points.</p>
        <Link className="btn btn-gold" to="/projects/new" data-testid="start-first-project">Start your first project</Link>
      </article>
    );
  }
  return (
    <section>
      <h2 className="section-label">Projects</h2>
      {open.slice(0, 5).map((project) => (
        <p key={project.id}><Link className="text-link" to={`/projects/${project.id}`}>{project.name}</Link> · {project.code}</p>
      ))}
      <p><Link className="text-link" to="/projects">All projects</Link></p>
    </section>
  );
}

export function ProjectList() {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<{ projects: ProjectRow[] }>("projects").then((result) => setProjects(result.projects)).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : "Could not load projects.");
    });
  }, []);
  const open = projects.filter((project) => project.status !== "archived");
  const closed = projects.filter((project) => project.status === "archived");
  return (
    <FrameBits>
      <p className="kicker">Projects</p>
      <h1 className="page-title">Projects</h1>
      <Link className="btn btn-gold" to="/projects/new" data-testid="new-project">+ New project</Link>
      {error ? <div className="errors">{error}</div> : null}
      {open.length === 0 ? (
        <article className="draft-card">
          <h2>No projects yet</h2>
          <p>Start a project, then add inspections and witness points.</p>
          <Link className="btn btn-gold" to="/projects/new" data-testid="start-first-project">Start your first project</Link>
        </article>
      ) : open.map((project) => (
        <p key={project.id}><Link className="text-link" to={`/projects/${project.id}`}>{project.name}</Link><br />{project.code} · {project.client}</p>
      ))}
      {closed.length > 0 ? <h2 className="section-label">Closed</h2> : null}
      {closed.map((project) => <p key={project.id}><Link className="text-link" to={`/projects/${project.id}`}>{project.name}</Link> · Closed</p>)}
    </FrameBits>
  );
}

export function ProjectEditor({ mode }: { mode: "create" | "edit" }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ProjectDraft>(emptyProjectDraft());
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<{ clients: ClientRow[] }>("clients").then((result) => setClients(result.clients)).catch(() => undefined);
    if (mode !== "edit") return;
    void api<{ projects: ProjectRow[] }>("projects").then((result) => {
      const project = result.projects.find((entry) => entry.id === id);
      if (!project) return;
      setDraft({
        ...emptyProjectDraft(project.location_type || "Yard"),
        name: project.name,
        clientId: project.client_id || "",
        locationType: project.location_type || "Yard",
        locationName: project.location_name,
        address: project.address,
        code: project.code,
        startDate: project.start_date,
        assigneeName: project.assignee_name,
      });
    }).catch(() => undefined);
  }, [id, mode]);

  async function save() {
    setError("");
    try {
      const locationType = chosenLocationType(draft);
      if (draft.name.trim().length < 2) throw new Error("Enter the project name.");
      if (locationType.length < 2 || draft.locationName.trim().length < 2) throw new Error("Choose a location type and name.");
      let clientId = draft.clientId;
      if (draft.newClient.trim().length >= 2) {
        const created = await api<{ id: string }>("clients", { method: "POST", body: JSON.stringify({ name: draft.newClient }) });
        clientId = created.id;
      }
      if (!clientId) throw new Error("Choose a client, or add one.");
      const body = {
        name: draft.name,
        clientId,
        code: draft.code,
        locationType,
        locationName: draft.locationName,
        address: draft.address,
        startDate: draft.startDate,
        assigneeName: draft.assigneeName,
      };
      if (mode === "create") {
        const created = await api<{ id: string }>("projects", { method: "POST", body: JSON.stringify(body) });
        navigate(`/projects/${created.id}`);
      } else {
        await api(`projects/${id}`, { method: "PATCH", body: JSON.stringify(body) });
        navigate(`/projects/${id}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The project could not be saved.");
    }
  }

  return (
    <FrameBits>
      <p className="kicker">{mode === "create" ? "New project" : "Edit project"}</p>
      <h1 className="page-title">{mode === "create" ? "New project" : "Edit project"}</h1>
      <p className="lede">Name the job, the client and the place. You can add inspections after it is saved.</p>
      <ProjectFields
        draft={draft}
        clients={clients}
        assignees={[]}
        error={error}
        submitLabel={mode === "create" ? "Save project" : "Save changes"}
        onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        onSubmit={() => void save()}
      />
    </FrameBits>
  );
}

export function ProjectHome() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectRow | null>(null);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [markup, setMarkup] = useState<Blob | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const listed = await api<{ projects: ProjectRow[] }>("projects");
    setProjects(listed.projects);
    setProject(listed.projects.find((entry) => entry.id === id) ?? null);
    const shots = await api<{ photos: PhotoRow[] }>(`photos?projectId=${encodeURIComponent(id)}`);
    setPhotos(shots.photos);
  }

  useEffect(() => {
    void flushPhotoQueue().catch(() => undefined);
    void load().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not load the project."));
  }, [id]);

  if (!project && !error) return <p>Loading the project.</p>;
  if (!project) return <h1 className="page-title">Project not found</h1>;
  const open = projects.filter((entry) => entry.status !== "archived");
  const closed = project.status === "archived";

  async function store(blob: Blob) {
    setMarkup(blob);
  }

  async function keep(blob: Blob) {
    try {
      const content = await blobToBase64(blob);
      await sendPhoto({
        projectId: project!.id,
        itemId: "project",
        content,
        name: "photo.jpg",
        takenAt: new Date().toISOString(),
        caption: "",
      });
      setNote("");
      setMarkup(null);
      await load();
    } catch (caught) {
      setMarkup(null);
      setNote(caught instanceof Error ? caught.message : "The photo could not be stored.");
      await load().catch(() => undefined);
    }
  }

  return (
    <FrameBits>
      {markup ? <MarkupPad blob={markup} onCancel={() => setMarkup(null)} onSave={(blob) => void keep(blob)} /> : null}
      <p className="kicker">{closed ? "Closed" : "Project"} · {project.code}</p>
      <h1 className="page-title" data-testid="project-title">{project.name}</h1>
      <p className="lede">{project.client}. {project.location_type} · {project.location_name}.</p>
      <label className="field">
        <span>Switch project</span>
        <select className="select" data-testid="switch-project" value={project.id} onChange={(event) => navigate(`/projects/${event.target.value}`)}>
          {(open.length ? open : [project]).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <div className="btn-row">
        <Link className="btn btn-gold" to="/inspect">New inspection</Link>
        <Link className="btn btn-navy" to={`/projects/${project.id}/edit`}>Edit</Link>
        <button type="button" className="btn btn-ghost" data-testid="archive-project" onClick={() => void api(`projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ status: closed ? "active" : "archived" }) }).then(() => load())}>
          {closed ? "Reopen" : "Close project"}
        </button>
      </div>
      <h2 className="section-label">Photos</h2>
      <CameraActions testId="project" onPhoto={store} />
      {note ? <p data-testid="photo-note">{note}</p> : null}
      {error ? <div className="errors">{error}</div> : null}
      <div className="photo-grid">
        {photos.map((photo) => (
          <PaidThumb key={photo.id} photo={photo} onChange={() => void load()} />
        ))}
      </div>
    </FrameBits>
  );
}

function PaidThumb({ photo, onChange }: { photo: PhotoRow; onChange: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let cancel = false;
    void api<{ content: string }>(`photos/${photo.id}`).then((row) => {
      if (!cancel) setUrl(`data:image/jpeg;base64,${row.content}`);
    }).catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [photo.id]);
  return (
    <article className="photo-card">
      {url ? <img className="thumb" src={url} alt="" /> : null}
      <p className="muted">{photo.taken_at ? new Date(photo.taken_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</p>
      <input className="input" placeholder="Caption" defaultValue={photo.caption || ""} onBlur={(event) => void api(`photos/${photo.id}`, { method: "PATCH", body: JSON.stringify({ caption: event.target.value }) })} />
      <button type="button" className="btn btn-ghost" onClick={() => void api(`photos/${photo.id}`, { method: "DELETE" }).then(onChange)}>Delete</button>
    </article>
  );
}
