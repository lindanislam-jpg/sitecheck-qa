import { typeById } from "./catalog";
import { applyForm, buildNcrs, emptyResponses, formatReport, submitBlockers } from "./logic";
import { buildSeed } from "./seed";
import type { Assignee, Branding, Client, Counters, Directory, DraftInput, Inspection, Ncr, PhotoRecord, Priority, Project } from "./types";

const DB_NAME = "sitecheck-qa";
const DB_VERSION = 1;
export const SCHEMA = 3;

interface StateRow {
  id: "state";
  schema: number;
}

export interface YardSnapshot {
  inspections: Inspection[];
  ncrs: Ncr[];
  directory: Directory;
}

export interface StoredPhoto {
  inspection: Inspection;
  photo: PhotoRecord;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function storageError(error: unknown, fallback: string): Error {
  if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")) {
    return new Error("This browser has no room left for more photos. Remove a photo or reset the demo.");
  }
  if (error instanceof Error && error.message) return error;
  return new Error(fallback);
}

export function openDb(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        databasePromise = null;
        reject(new Error("This browser is not keeping site data, so the record cannot be stored."));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "id" });
        if (!db.objectStoreNames.contains("inspections")) db.createObjectStore("inspections", { keyPath: "id" });
        if (!db.objectStoreNames.contains("ncrs")) db.createObjectStore("ncrs", { keyPath: "id" });
        if (!db.objectStoreNames.contains("photos")) {
          const photos = db.createObjectStore("photos", { keyPath: "id" });
          photos.createIndex("inspectionId", "inspectionId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        databasePromise = null;
        reject(storageError(request.error, "This browser could not open the record."));
      };
    });
  }
  return databasePromise;
}

function withTx<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, done: (value: T) => void, fail: (error: Error) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let settled = false;
    let value: T;
    let ready = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };
    tx.oncomplete = () => {
      if (!ready) finish(new Error("The record could not be stored."));
      else finish();
    };
    tx.onerror = (event) => {
      event.preventDefault();
      finish(storageError(tx.error, "The record could not be stored."));
    };
    tx.onabort = () => finish(storageError(tx.error, "The record could not be stored."));
    try {
      run(
        tx,
        (next) => {
          value = next;
          ready = true;
        },
        (error) => {
          ready = true;
          finish(storageError(error, "The record could not be stored."));
          try {
            tx.abort();
          } catch {
            /* already finished */
          }
        },
      );
    } catch (error) {
      finish(storageError(error, "The record could not be stored."));
    }
  });
}

async function readMeta<T>(db: IDBDatabase, id: string): Promise<T | undefined> {
  return withTx(db, ["meta"], "readonly", (tx, done) => {
    const request = tx.objectStore("meta").get(id);
    request.onsuccess = () => done(request.result as T | undefined);
  });
}

interface DirectoryRow extends Directory {
  id: "directory";
}

export async function readYard(db: IDBDatabase): Promise<YardSnapshot> {
  return withTx(db, ["inspections", "ncrs", "meta"], "readonly", (tx, done, fail) => {
    const inspectionsRequest = tx.objectStore("inspections").getAll();
    const ncrsRequest = tx.objectStore("ncrs").getAll();
    const directoryRequest = tx.objectStore("meta").get("directory");
    let inspections: Inspection[] | null = null;
    let ncrs: Ncr[] | null = null;
    let directory: Directory | null = null;
    const publish = () => {
      if (!inspections || !ncrs || !directory) return;
      done({ inspections, ncrs, directory });
    };
    inspectionsRequest.onsuccess = () => {
      inspections = inspectionsRequest.result as Inspection[];
      publish();
    };
    ncrsRequest.onsuccess = () => {
      ncrs = ncrsRequest.result as Ncr[];
      publish();
    };
    directoryRequest.onsuccess = () => {
      const row = directoryRequest.result as DirectoryRow | undefined;
      if (!row) {
        fail(new Error("The record is not ready. Reset the demo and try again."));
        return;
      }
      directory = { clients: row.clients, projects: row.projects, assignees: row.assignees, branding: row.branding };
      publish();
    };
  });
}

async function sampleBlob(): Promise<Blob | null> {
  try {
    const response = await fetch("/samples/weld-toe.jpg");
    if (!response.ok) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

async function paintedMark(): Promise<{ logo: Blob | null; signature: string | null }> {
  if (typeof document === "undefined") return { logo: null, signature: null };
  const logoCanvas = document.createElement("canvas");
  logoCanvas.width = 320;
  logoCanvas.height = 96;
  const logoContext = logoCanvas.getContext("2d");
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 360;
  signCanvas.height = 120;
  const signContext = signCanvas.getContext("2d");
  if (!logoContext || !signContext) return { logo: null, signature: null };
  logoContext.fillStyle = "#14213D";
  logoContext.fillRect(0, 0, 320, 96);
  logoContext.fillStyle = "#FCA311";
  logoContext.fillRect(0, 84, 320, 12);
  logoContext.fillStyle = "#ffffff";
  logoContext.font = "700 36px sans-serif";
  logoContext.fillText("HARTH", 18, 58);
  signContext.fillStyle = "#ffffff";
  signContext.fillRect(0, 0, 360, 120);
  signContext.strokeStyle = "#14213D";
  signContext.lineWidth = 3;
  signContext.lineCap = "round";
  signContext.beginPath();
  signContext.moveTo(24, 72);
  signContext.bezierCurveTo(70, 18, 120, 110, 180, 58);
  signContext.bezierCurveTo(230, 20, 280, 96, 336, 46);
  signContext.stroke();
  const logo = await new Promise<Blob | null>((resolve) => logoCanvas.toBlob(resolve, "image/png"));
  return { logo, signature: signCanvas.toDataURL("image/png") };
}

async function writeSeed(db: IDBDatabase): Promise<void> {
  const seed = buildSeed(new Date());
  const painted = await paintedMark();
  const branding: Branding = {
    ...seed.branding,
    logo: painted.logo,
    signature: painted.signature ?? seed.branding.signature,
  };
  const blob = await sampleBlob();
  const photos: PhotoRecord[] = [];
  if (blob) {
    const inspection = seed.inspections.find((entry) => entry.id === "insp-seed-undercut");
    const response = inspection?.responses.find((entry) => entry.itemId === "wvi-04");
    if (inspection && response) {
      response.photoIds = ["photo-seed-undercut"];
      photos.push({
        id: "photo-seed-undercut",
        inspectionId: inspection.id,
        itemId: "wvi-04",
        name: "weld-toe.jpg",
        createdAt: inspection.submittedAt ?? new Date().toISOString(),
        blob,
      });
    }
  }
  await withTx(db, ["meta", "inspections", "ncrs", "photos"], "readwrite", (tx, done) => {
    tx.objectStore("meta").clear();
    tx.objectStore("inspections").clear();
    tx.objectStore("ncrs").clear();
    tx.objectStore("photos").clear();
    tx.objectStore("meta").put({ id: "state", schema: SCHEMA } satisfies StateRow);
    tx.objectStore("meta").put(seed.counters);
    tx.objectStore("meta").put({
      id: "directory",
      clients: seed.clients,
      projects: seed.projects,
      assignees: seed.assignees,
      branding,
    } satisfies DirectoryRow);
    for (const inspection of seed.inspections) tx.objectStore("inspections").put(inspection);
    for (const ncr of seed.ncrs) tx.objectStore("ncrs").put(ncr);
    for (const photo of photos) tx.objectStore("photos").put(photo);
    done(undefined);
  });
}

export async function loadYard(): Promise<YardSnapshot> {
  const db = await openDb();
  const state = await readMeta<StateRow>(db, "state");
  if (!state || state.schema !== SCHEMA) await writeSeed(db);
  try {
    return await readYard(db);
  } catch {
    await writeSeed(db);
    return readYard(db);
  }
}

export async function resetYard(): Promise<YardSnapshot> {
  const db = await openDb();
  await writeSeed(db);
  return readYard(db);
}

async function putDirectory(directory: Directory): Promise<void> {
  const db = await openDb();
  await withTx(db, ["meta"], "readwrite", (tx, done) => {
    tx.objectStore("meta").put({ ...directory, id: "directory" } satisfies DirectoryRow);
    done(undefined);
  });
}

async function requireDirectory(): Promise<Directory> {
  const db = await openDb();
  const yard = await readYard(db);
  return yard.directory;
}

export async function createClient(name: string): Promise<{ directory: Directory; client: Client }> {
  const trimmed = name.trim();
  if (trimmed.length < 2) throw new Error("Enter the client name.");
  const directory = await requireDirectory();
  const client: Client = { id: crypto.randomUUID(), name: trimmed.slice(0, 80), createdAt: new Date().toISOString() };
  const next = { ...directory, clients: [...directory.clients, client] };
  await putDirectory(next);
  return { directory: next, client };
}

export async function createProject(input: {
  clientId: string;
  name: string;
  code: string;
  location: string;
  locationType: string;
  locationName: string;
  startDate?: string;
  assigneeName?: string;
}): Promise<{ directory: Directory; project: Project }> {
  const directory = await requireDirectory();
  const client = directory.clients.find((entry) => entry.id === input.clientId);
  if (!client) throw new Error("Choose a client.");
  const name = input.name.trim();
  const code = input.code.trim() || `PRJ-${new Date().getFullYear()}-${String(directory.projects.length + 1).padStart(3, "0")}`;
  if (name.length < 2) throw new Error("Enter the project name.");
  const project: Project = {
    id: crypto.randomUUID(),
    code: code.slice(0, 40),
    name: name.slice(0, 80),
    clientId: client.id,
    client: client.name,
    locationType: (input.locationType.trim() || directory.branding.locationWord || "Yard").slice(0, 40),
    locationName: input.locationName.trim().slice(0, 120),
    location: input.location.trim().slice(0, 120),
    contract: "",
    sector: "Project",
    scope: "",
    createdAt: new Date().toISOString(),
    pinned: false,
    startDate: (input.startDate ?? "").trim().slice(0, 20),
    assigneeName: (input.assigneeName ?? "").trim().slice(0, 80),
    status: "active",
  };
  const next = { ...directory, projects: [...directory.projects, project] };
  await putDirectory(next);
  return { directory: next, project };
}

export async function updateProject(
  projectId: string,
  patch: Partial<Pick<Project, "name" | "code" | "clientId" | "location" | "locationType" | "locationName" | "startDate" | "assigneeName" | "status" | "pinned">>,
): Promise<{ directory: Directory; project: Project }> {
  const directory = await requireDirectory();
  const current = directory.projects.find((project) => project.id === projectId);
  if (!current) throw new Error("That project was not found.");
  const client = patch.clientId ? directory.clients.find((entry) => entry.id === patch.clientId) : directory.clients.find((entry) => entry.id === current.clientId);
  if (patch.clientId && !client) throw new Error("Choose a client.");
  const name = (patch.name ?? current.name).trim();
  if (name.length < 2) throw new Error("Enter the project name.");
  const project: Project = {
    ...current,
    ...patch,
    name: name.slice(0, 80),
    code: (patch.code ?? current.code).trim().slice(0, 40) || current.code,
    clientId: client?.id ?? current.clientId,
    client: client?.name ?? current.client,
    locationType: (patch.locationType ?? current.locationType).trim().slice(0, 40),
    locationName: (patch.locationName ?? current.locationName).trim().slice(0, 120),
    location: (patch.location ?? current.location).trim().slice(0, 120),
    startDate: (patch.startDate ?? current.startDate ?? "").trim().slice(0, 20),
    assigneeName: (patch.assigneeName ?? current.assigneeName ?? "").trim().slice(0, 80),
    status: patch.status === "archived" ? "archived" : patch.status === "active" ? "active" : current.status ?? "active",
  };
  const next = { ...directory, projects: directory.projects.map((entry) => (entry.id === projectId ? project : entry)) };
  await putDirectory(next);
  return { directory: next, project };
}

export async function toggleProjectPin(projectId: string): Promise<Directory> {
  const directory = await requireDirectory();
  const next = {
    ...directory,
    projects: directory.projects.map((project) =>
      project.id === projectId ? { ...project, pinned: !project.pinned } : project,
    ),
  };
  await putDirectory(next);
  return next;
}

export async function createAssignee(input: Omit<Assignee, "id">): Promise<{ directory: Directory; assignee: Assignee }> {
  const name = input.name.trim();
  if (name.length < 2) throw new Error("Enter the assignee name.");
  const directory = await requireDirectory();
  const assignee: Assignee = {
    id: crypto.randomUUID(),
    name: name.slice(0, 80),
    company: input.company.trim().slice(0, 80),
    role: input.role.trim().slice(0, 80),
    email: input.email.trim().slice(0, 120),
    phone: input.phone.trim().slice(0, 40),
  };
  const next = { ...directory, assignees: [...directory.assignees, assignee] };
  await putDirectory(next);
  return { directory: next, assignee };
}

export async function saveBranding(branding: Branding): Promise<Directory> {
  const directory = await requireDirectory();
  const next = {
    ...directory,
    branding: {
      companyName: branding.companyName.trim().slice(0, 80),
      address: branding.address.trim().slice(0, 160),
      inspectorName: branding.inspectorName.trim().slice(0, 80),
      signature: branding.signature,
      design: branding.design,
      logo: branding.logo,
      locationWord: (branding.locationWord?.trim() || "Yard").slice(0, 40),
    },
  };
  await putDirectory(next);
  return next;
}

export async function createDraft(input: DraftInput): Promise<Inspection> {
  const type = typeById(input.typeId);
  const db = await openDb();
  const directory = (await readYard(db)).directory;
  const project = directory.projects.find((entry) => entry.id === input.projectId);
  if (!type || !project) throw new Error("Choose a project and an inspection type.");
  const branding = directory.branding;
  return withTx(db, ["meta", "inspections"], "readwrite", (tx, done, fail) => {
    const request = tx.objectStore("meta").get("counters");
    request.onsuccess = () => {
      const counters = request.result as Counters | undefined;
      if (!counters) {
        fail(new Error("The record is not ready. Reset the demo and try again."));
        return;
      }
      const year = new Date().getFullYear();
      const nextReport = counters.year === year ? counters.nextReport : 1;
      const now = new Date().toISOString();
      const inspection: Inspection = {
        id: crypto.randomUUID(),
        reportNumber: formatReport(year, nextReport),
        projectId: input.projectId,
        typeId: input.typeId,
        status: "draft",
        reference: input.reference.trim(),
        area: input.area.trim(),
        documentRef: input.documentRef.trim(),
        inspectorName: input.inspectorName.trim() || branding.inspectorName.trim(),
        managerName: input.managerName.trim(),
        inspectionDate: input.inspectionDate,
        responses: emptyResponses(type),
        inspectorSignature: branding.signature,
        managerSignature: null,
        submittedAt: null,
        ncrIds: [],
        createdAt: now,
        updatedAt: now,
      };
      const nextCounters: Counters = {
        ...counters,
        year,
        nextReport: nextReport + 1,
      };
      tx.objectStore("inspections").put(inspection);
      tx.objectStore("meta").put(nextCounters);
      done(inspection);
    };
  });
}

export async function updateDraft(incoming: Inspection): Promise<Inspection> {
  const db = await openDb();
  return withTx(db, ["inspections"], "readwrite", (tx, done, fail) => {
    const store = tx.objectStore("inspections");
    const request = store.get(incoming.id);
    request.onsuccess = () => {
      const row = request.result as Inspection | undefined;
      if (!row) {
        fail(new Error("Inspection not found."));
        return;
      }
      if (row.status !== "draft") {
        done(row);
        return;
      }
      const next = applyForm(row, incoming);
      store.put(next);
      done(next);
    };
  });
}

export async function deleteDraft(id: string): Promise<void> {
  const db = await openDb();
  await withTx(db, ["inspections", "photos"], "readwrite", (tx, done, fail) => {
    const inspections = tx.objectStore("inspections");
    const request = inspections.get(id);
    request.onsuccess = () => {
      const row = request.result as Inspection | undefined;
      if (!row) {
        done(undefined);
        return;
      }
      if (row.status !== "draft") {
        fail(new Error("A submitted inspection stays on the register."));
        return;
      }
      inspections.delete(id);
      const photos = tx.objectStore("photos");
      const index = photos.index("inspectionId").getAll(id);
      index.onsuccess = () => {
        for (const photo of index.result as PhotoRecord[]) photos.delete(photo.id);
        done(undefined);
      };
    };
  });
}

export async function addPhoto(inspectionId: string, itemId: string, blob: Blob, name: string): Promise<StoredPhoto> {
  const db = await openDb();
  return withTx(db, ["inspections", "photos"], "readwrite", (tx, done, fail) => {
    const inspections = tx.objectStore("inspections");
    const request = inspections.get(inspectionId);
    request.onsuccess = () => {
      const row = request.result as Inspection | undefined;
      if (!row || row.status !== "draft") {
        fail(new Error("Photos can be added before the inspection is submitted."));
        return;
      }
      const response = row.responses.find((entry) => entry.itemId === itemId);
      if (!response) {
        fail(new Error("That checklist line is not on this inspection."));
        return;
      }
      if (response.photoIds.length >= 4) {
        fail(new Error("Four photos per line is the limit."));
        return;
      }
      const photo: PhotoRecord = {
        id: crypto.randomUUID(),
        inspectionId,
        itemId,
        name: name || "photo.jpg",
        createdAt: new Date().toISOString(),
        blob,
      };
      tx.objectStore("photos").put(photo);
      const next: Inspection = {
        ...row,
        updatedAt: photo.createdAt,
        responses: row.responses.map((entry) =>
          entry.itemId === itemId ? { ...entry, photoIds: [...entry.photoIds, photo.id] } : entry,
        ),
      };
      inspections.put(next);
      done({ inspection: next, photo });
    };
  });
}

export async function addProjectPhoto(projectId: string, blob: Blob, name: string, caption = ""): Promise<PhotoRecord> {
  const db = await openDb();
  const existing = await listPhotos(`project:${projectId}`);
  if (existing.length >= 24) throw new Error("Twenty-four photos on a project is the limit.");
  const photo: PhotoRecord = {
    id: crypto.randomUUID(),
    inspectionId: `project:${projectId}`,
    itemId: "project",
    name: name || "photo.jpg",
    createdAt: new Date().toISOString(),
    blob,
    caption: caption.slice(0, 200),
  };
  await withTx(db, ["photos"], "readwrite", (tx, done) => {
    tx.objectStore("photos").put(photo);
    done(photo);
  });
  return photo;
}

export async function updatePhotoCaption(photoId: string, caption: string): Promise<void> {
  const db = await openDb();
  await withTx(db, ["photos"], "readwrite", (tx, done, fail) => {
    const photos = tx.objectStore("photos");
    const request = photos.get(photoId);
    request.onsuccess = () => {
      const photo = request.result as PhotoRecord | undefined;
      if (!photo) {
        fail(new Error("That photo was not found."));
        return;
      }
      photos.put({ ...photo, caption: caption.trim().slice(0, 200) });
      done(undefined);
    };
  });
}

export async function deleteStoredPhoto(photoId: string): Promise<void> {
  const db = await openDb();
  await withTx(db, ["photos"], "readwrite", (tx, done) => {
    tx.objectStore("photos").delete(photoId);
    done(undefined);
  });
}

export async function removePhoto(inspectionId: string, photoId: string): Promise<Inspection> {
  const db = await openDb();
  return withTx(db, ["inspections", "photos"], "readwrite", (tx, done, fail) => {
    const inspections = tx.objectStore("inspections");
    const photos = tx.objectStore("photos");
    const inspectionRequest = inspections.get(inspectionId);
    const photoRequest = photos.get(photoId);
    let inspection: Inspection | undefined;
    let photo: PhotoRecord | undefined;
    let pending = 2;
    const ready = () => {
      pending -= 1;
      if (pending > 0) return;
      if (!inspection || inspection.status !== "draft") {
        fail(new Error("Photos can be removed before the inspection is submitted."));
        return;
      }
      if (photo) photos.delete(photoId);
      const next: Inspection = {
        ...inspection,
        updatedAt: new Date().toISOString(),
        responses: inspection.responses.map((entry) => ({
          ...entry,
          photoIds: entry.photoIds.filter((id) => id !== photoId),
        })),
      };
      inspections.put(next);
      done(next);
    };
    inspectionRequest.onsuccess = () => {
      inspection = inspectionRequest.result as Inspection | undefined;
      ready();
    };
    photoRequest.onsuccess = () => {
      photo = photoRequest.result as PhotoRecord | undefined;
      ready();
    };
  });
}

export async function listPhotos(inspectionId: string): Promise<PhotoRecord[]> {
  const db = await openDb();
  return withTx(db, ["photos"], "readonly", (tx, done) => {
    const request = tx.objectStore("photos").index("inspectionId").getAll(inspectionId);
    request.onsuccess = () => {
      const photos = (request.result as PhotoRecord[]).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      done(photos);
    };
  });
}

export interface SubmitResult {
  inspection: Inspection;
  ncrs: Ncr[];
}

export async function submitInspection(incoming: Inspection): Promise<SubmitResult> {
  const type = typeById(incoming.typeId);
  if (!type) throw new Error("This inspection type is not available.");
  const db = await openDb();
  return withTx(db, ["inspections", "ncrs", "meta"], "readwrite", (tx, done, fail) => {
    const inspections = tx.objectStore("inspections");
    const request = inspections.get(incoming.id);
    request.onsuccess = () => {
      const row = request.result as Inspection | undefined;
      if (!row) {
        fail(new Error("Inspection not found."));
        return;
      }
      if (row.status !== "draft") {
        fail(new Error("This inspection is already submitted."));
        return;
      }
      const merged = applyForm(row, incoming);
      const blockers = submitBlockers(merged, type);
      if (blockers.length > 0) {
        fail(new Error(blockers[0] ?? "The inspection is not complete."));
        return;
      }
      const meta = tx.objectStore("meta");
      const countersRequest = meta.get("counters");
      countersRequest.onsuccess = () => {
        const counters = countersRequest.result as Counters | undefined;
        if (!counters) {
          fail(new Error("The record is not ready. Reset the demo and try again."));
          return;
        }
        const now = new Date().toISOString();
        const ncrs = buildNcrs(merged, type, counters.nextNcr, now);
        const ncrStore = tx.objectStore("ncrs");
        for (const ncr of ncrs) ncrStore.put(ncr);
        const inspection: Inspection = {
          ...merged,
          status: "submitted",
          submittedAt: now,
          ncrIds: ncrs.map((ncr) => ncr.id),
          updatedAt: now,
        };
        inspections.put(inspection);
        meta.put({ ...counters, id: "counters", nextNcr: counters.nextNcr + ncrs.length } satisfies Counters);
        done({ inspection, ncrs });
      };
    };
  });
}

export async function readPhoto(id: string): Promise<PhotoRecord | undefined> {
  const db = await openDb();
  return withTx(db, ["photos"], "readonly", (tx, done) => {
    const request = tx.objectStore("photos").get(id);
    request.onsuccess = () => done(request.result as PhotoRecord | undefined);
  });
}

export async function updateNcr(
  id: string,
  patch: { priority?: Priority; assigneeId?: string | null; dueDate?: string | null },
): Promise<Ncr> {
  const db = await openDb();
  return withTx(db, ["ncrs"], "readwrite", (tx, done, fail) => {
    const store = tx.objectStore("ncrs");
    const request = store.get(id);
    request.onsuccess = () => {
      const row = request.result as Ncr | undefined;
      if (!row) {
        fail(new Error("NCR not found."));
        return;
      }
      const due = patch.dueDate === undefined ? row.dueDate : patch.dueDate;
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
        fail(new Error("Enter a due date."));
        return;
      }
      const next: Ncr = {
        ...row,
        priority: patch.priority ?? row.priority,
        assigneeId: patch.assigneeId === undefined ? row.assigneeId : patch.assigneeId,
        dueDate: due || null,
      };
      store.put(next);
      done(next);
    };
  });
}

export async function closeNcrs(ids: string[], note: string, photo?: Blob | null): Promise<Ncr[]> {
  const trimmed = note.trim();
  if (trimmed.length < 3) throw new Error("Enter how the non-conformance was closed.");
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error("Choose at least one open NCR.");
  const db = await openDb();
  return withTx(db, ["ncrs", "photos"], "readwrite", (tx, done, fail) => {
    const store = tx.objectStore("ncrs");
    const photos = tx.objectStore("photos");
    const now = new Date().toISOString();
    const closed: Ncr[] = [];
    let pending = unique.length;
    for (const id of unique) {
      const request = store.get(id);
      request.onsuccess = () => {
        const row = request.result as Ncr | undefined;
        if (!row) {
          fail(new Error("NCR not found."));
          return;
        }
        if (row.status === "Closed") {
          closed.push(row);
        } else {
          const closePhotoId = photo ? crypto.randomUUID() : row.closePhotoId;
          if (photo && closePhotoId) {
            const record: PhotoRecord = {
              id: closePhotoId,
              inspectionId: `ncr:${row.id}`,
              itemId: "close",
              name: "close-out.jpg",
              createdAt: now,
              blob: photo,
            };
            photos.put(record);
          }
          const next: Ncr = {
            ...row,
            status: "Closed",
            closedAt: now,
            closeNote: trimmed.slice(0, 1000),
            closePhotoId,
          };
          store.put(next);
          closed.push(next);
        }
        pending -= 1;
        if (pending === 0) done(closed);
      };
    }
  });
}

export async function closeNcr(id: string, note: string, photo?: Blob | null): Promise<Ncr> {
  const closed = await closeNcrs([id], note, photo);
  const row = closed[0];
  if (!row) throw new Error("NCR not found.");
  return row;
}
