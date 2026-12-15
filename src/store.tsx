import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addPhoto as addPhotoRecord,
  closeNcrs as closeNcrsRecord,
  createAssignee as createAssigneeRecord,
  createClient as createClientRecord,
  createDraft as createDraftRecord,
  addProjectPhoto as addProjectPhotoRecord,
  createProject as createProjectRecord,
  deleteStoredPhoto,
  updatePhotoCaption as updatePhotoCaptionRecord,
  updateProject as updateProjectRecord,
  deleteDraft as deleteDraftRecord,
  loadYard,
  removePhoto as removePhotoRecord,
  resetYard,
  saveBranding as saveBrandingRecord,
  submitInspection as submitInspectionRecord,
  toggleProjectPin,
  updateDraft,
  updateNcr as updateNcrRecord,
  type SubmitResult,
  type StoredPhoto,
} from "./db";
import { createQueue } from "./queue";
import type { Assignee, Branding, Client, Directory, DraftInput, Inspection, Ncr, PhotoRecord, Priority, Project } from "./types";
import { DEFAULT_BRANDING } from "./catalog";

const EMPTY_DIRECTORY: Directory = {
  clients: [],
  projects: [],
  assignees: [],
  branding: DEFAULT_BRANDING,
};

interface YardApi {
  ready: boolean;
  error: string | null;
  inspections: Inspection[];
  ncrs: Ncr[];
  clients: Client[];
  projects: Project[];
  assignees: Assignee[];
  branding: Branding;
  reload: () => Promise<void>;
  reset: () => Promise<void>;
  createDraft: (input: DraftInput) => Promise<Inspection>;
  saveDraft: (inspection: Inspection) => Promise<void>;
  removeDraft: (id: string) => Promise<void>;
  addPhoto: (inspectionId: string, itemId: string, blob: Blob, name: string) => Promise<StoredPhoto>;
  removePhoto: (inspectionId: string, photoId: string) => Promise<void>;
  submit: (inspection: Inspection) => Promise<SubmitResult>;
  updateNcr: (id: string, patch: { priority?: Priority; assigneeId?: string | null; dueDate?: string | null }) => Promise<void>;
  closeNcr: (id: string, note: string, photo?: Blob | null) => Promise<void>;
  closeNcrs: (ids: string[], note: string, photo?: Blob | null) => Promise<void>;
  createClient: (name: string) => Promise<Client>;
  createProject: (input: { clientId: string; name: string; code: string; location: string; locationType: string; locationName: string; startDate?: string; assigneeName?: string }) => Promise<Project>;
  updateProject: (projectId: string, patch: Partial<Pick<Project, "name" | "code" | "clientId" | "location" | "locationType" | "locationName" | "startDate" | "assigneeName" | "status">>) => Promise<Project>;
  addProjectPhoto: (projectId: string, blob: Blob, name: string) => Promise<PhotoRecord>;
  updatePhotoCaption: (photoId: string, caption: string) => Promise<void>;
  deleteProjectPhoto: (photoId: string) => Promise<void>;
  togglePin: (projectId: string) => Promise<void>;
  createAssignee: (input: Omit<Assignee, "id">) => Promise<Assignee>;
  saveBranding: (branding: Branding) => Promise<void>;
}

const YardContext = createContext<YardApi | null>(null);

function replaceInspection(prev: Inspection[], next: Inspection): Inspection[] {
  const index = prev.findIndex((item) => item.id === next.id);
  if (index === -1) return [next, ...prev];
  const copy = prev.slice();
  copy[index] = next;
  return copy;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function YardProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [ncrs, setNcrs] = useState<Ncr[]>([]);
  const [directory, setDirectory] = useState<Directory>(EMPTY_DIRECTORY);
  const queue = useRef(createQueue());
  const pause = useRef(false);
  const epoch = useRef(0);
  const seals = useRef(new Set<string>());

  const applyYard = useCallback((yard: { inspections: Inspection[]; ncrs: Ncr[]; directory: Directory }) => {
    setInspections(yard.inspections);
    setNcrs(yard.ncrs);
    setDirectory(yard.directory);
    setError(null);
    setReady(true);
  }, []);

  const reload = useCallback(async () => {
    try {
      applyYard(await loadYard());
    } catch (caught) {
      setError(message(caught, "The record could not be opened."));
      setReady(true);
    }
  }, [applyYard]);

  useEffect(() => {
    let cancel = false;
    loadYard()
      .then((yard) => {
        if (!cancel) applyYard(yard);
      })
      .catch((caught: unknown) => {
        if (cancel) return;
        setError(message(caught, "The record could not be opened."));
        setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [applyYard]);

  const run = useCallback((id: string, task: () => Promise<unknown>) => {
    const ticket = epoch.current;
    return queue.current.enqueue(id, async () => {
      if (pause.current || ticket !== epoch.current) {
        throw new Error("The demo was reset. Start again.");
      }
      return task();
    });
  }, []);

  const createDraft = useCallback(async (input: DraftInput) => {
    const inspection = await createDraftRecord(input);
    setInspections((prev) => replaceInspection(prev, inspection));
    return inspection;
  }, []);

  const saveDraft = useCallback(
    (inspection: Inspection) =>
      run(inspection.id, async () => {
        if (seals.current.has(inspection.id)) return;
        const saved = await updateDraft(inspection);
        setInspections((prev) => replaceInspection(prev, saved));
      }).then(() => undefined),
    [run],
  );

  const removeDraft = useCallback(
    (id: string) =>
      run(id, async () => {
        await deleteDraftRecord(id);
        setInspections((prev) => prev.filter((item) => item.id !== id));
      }).then(() => undefined),
    [run],
  );

  const addPhoto = useCallback(
    (inspectionId: string, itemId: string, blob: Blob, name: string) =>
      run(inspectionId, async () => {
        if (seals.current.has(inspectionId)) throw new Error("This inspection is already submitted.");
        const stored = (await addPhotoRecord(inspectionId, itemId, blob, name)) as StoredPhoto;
        setInspections((prev) => replaceInspection(prev, stored.inspection));
        return stored;
      }) as Promise<StoredPhoto>,
    [run],
  );

  const removePhoto = useCallback(
    (inspectionId: string, photoId: string) =>
      run(inspectionId, async () => {
        const inspection = await removePhotoRecord(inspectionId, photoId);
        setInspections((prev) => replaceInspection(prev, inspection));
      }).then(() => undefined),
    [run],
  );

  const submit = useCallback(
    (inspection: Inspection) =>
      run(inspection.id, async () => {
        if (seals.current.has(inspection.id)) throw new Error("This inspection is already submitted.");
        seals.current.add(inspection.id);
        const submitted = await submitInspectionRecord(inspection);
        setInspections((prev) => replaceInspection(prev, submitted.inspection));
        setNcrs((prev) => [...submitted.ncrs, ...prev]);
        return submitted;
      }) as Promise<SubmitResult>,
    [run],
  );

  const updateNcr = useCallback(async (id: string, patch: { priority?: Priority; assigneeId?: string | null; dueDate?: string | null }) => {
    const next = await updateNcrRecord(id, patch);
    setNcrs((prev) => prev.map((ncr) => (ncr.id === next.id ? next : ncr)));
  }, []);

  const closeNcrs = useCallback(async (ids: string[], note: string, photo?: Blob | null) => {
    const closed = await closeNcrsRecord(ids, note, photo);
    const byId = new Map(closed.map((ncr) => [ncr.id, ncr]));
    setNcrs((prev) => prev.map((ncr) => byId.get(ncr.id) ?? ncr));
  }, []);

  const closeNcr = useCallback(async (id: string, note: string, photo?: Blob | null) => {
    await closeNcrs([id], note, photo);
  }, [closeNcrs]);

  const createClient = useCallback(async (name: string) => {
    const saved = await createClientRecord(name);
    setDirectory(saved.directory);
    return saved.client;
  }, []);

  const createProject = useCallback(async (input: { clientId: string; name: string; code: string; location: string; locationType: string; locationName: string; startDate?: string; assigneeName?: string }) => {
    const saved = await createProjectRecord(input);
    setDirectory(saved.directory);
    return saved.project;
  }, []);

  const updateProject = useCallback(async (projectId: string, patch: Partial<Pick<Project, "name" | "code" | "clientId" | "location" | "locationType" | "locationName" | "startDate" | "assigneeName" | "status">>) => {
    const saved = await updateProjectRecord(projectId, patch);
    setDirectory(saved.directory);
    return saved.project;
  }, []);

  const addProjectPhoto = useCallback(async (projectId: string, blob: Blob, name: string) => {
    return addProjectPhotoRecord(projectId, blob, name);
  }, []);

  const updatePhotoCaption = useCallback(async (photoId: string, caption: string) => {
    await updatePhotoCaptionRecord(photoId, caption);
  }, []);

  const deleteProjectPhoto = useCallback(async (photoId: string) => {
    await deleteStoredPhoto(photoId);
  }, []);

  const togglePin = useCallback(async (projectId: string) => {
    setDirectory(await toggleProjectPin(projectId));
  }, []);

  const createAssignee = useCallback(async (input: Omit<Assignee, "id">) => {
    const saved = await createAssigneeRecord(input);
    setDirectory(saved.directory);
    return saved.assignee;
  }, []);

  const saveBranding = useCallback(async (branding: Branding) => {
    setDirectory(await saveBrandingRecord(branding));
  }, []);

  const reset = useCallback(async () => {
    pause.current = true;
    epoch.current += 1;
    seals.current.clear();
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    await queue.current.settled();
    try {
      applyYard(await resetYard());
    } finally {
      pause.current = false;
    }
  }, [applyYard]);

  const api = useMemo<YardApi>(
    () => ({
      ready,
      error,
      inspections,
      ncrs,
      clients: directory.clients,
      projects: directory.projects,
      assignees: directory.assignees,
      branding: directory.branding,
      reload,
      reset,
      createDraft,
      saveDraft,
      removeDraft,
      addPhoto,
      removePhoto,
      submit,
      updateNcr,
      closeNcr,
      closeNcrs,
      createClient,
      createProject,
      updateProject,
      addProjectPhoto,
      updatePhotoCaption,
      deleteProjectPhoto,
      togglePin,
      createAssignee,
      saveBranding,
    }),
    [
      ready,
      error,
      inspections,
      ncrs,
      directory,
      reload,
      reset,
      createDraft,
      saveDraft,
      removeDraft,
      addPhoto,
      removePhoto,
      submit,
      updateNcr,
      closeNcr,
      closeNcrs,
      createClient,
      createProject,
      updateProject,
      addProjectPhoto,
      updatePhotoCaption,
      deleteProjectPhoto,
      togglePin,
      createAssignee,
      saveBranding,
    ],
  );

  return <YardContext.Provider value={api}>{children}</YardContext.Provider>;
}

export function useYard(): YardApi {
  const yard = useContext(YardContext);
  if (!yard) throw new Error("The record is not available.");
  return yard;
}
