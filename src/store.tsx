import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addPhoto as addPhotoRecord,
  closeNcr as closeNcrRecord,
  createDraft as createDraftRecord,
  deleteDraft as deleteDraftRecord,
  loadYard,
  removePhoto as removePhotoRecord,
  resetYard,
  submitInspection as submitInspectionRecord,
  updateDraft,
  type SubmitResult,
  type StoredPhoto,
} from "./db";
import { createQueue } from "./queue";
import type { DraftInput, Inspection, Ncr } from "./types";

interface YardApi {
  ready: boolean;
  error: string | null;
  inspections: Inspection[];
  ncrs: Ncr[];
  reload: () => Promise<void>;
  reset: () => Promise<void>;
  createDraft: (input: DraftInput) => Promise<Inspection>;
  saveDraft: (inspection: Inspection) => Promise<void>;
  removeDraft: (id: string) => Promise<void>;
  addPhoto: (inspectionId: string, itemId: string, blob: Blob, name: string) => Promise<StoredPhoto>;
  removePhoto: (inspectionId: string, photoId: string) => Promise<void>;
  submit: (inspection: Inspection) => Promise<SubmitResult>;
  closeNcr: (id: string, note: string) => Promise<void>;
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
  const queue = useRef(createQueue());
  const pause = useRef(false);
  const epoch = useRef(0);
  const seals = useRef(new Set<string>());

  const applyYard = useCallback((yard: { inspections: Inspection[]; ncrs: Ncr[] }) => {
    setInspections(yard.inspections);
    setNcrs(yard.ncrs);
    setError(null);
    setReady(true);
  }, []);

  const reload = useCallback(async () => {
    try {
      applyYard(await loadYard());
    } catch (caught) {
      setError(message(caught, "The yard record could not be opened."));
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
        setError(message(caught, "The yard record could not be opened."));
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

  const closeNcr = useCallback(async (id: string, note: string) => {
    const closed = await closeNcrRecord(id, note);
    setNcrs((prev) => prev.map((ncr) => (ncr.id === closed.id ? closed : ncr)));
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
      reload,
      reset,
      createDraft,
      saveDraft,
      removeDraft,
      addPhoto,
      removePhoto,
      submit,
      closeNcr,
    }),
    [ready, error, inspections, ncrs, reload, reset, createDraft, saveDraft, removeDraft, addPhoto, removePhoto, submit, closeNcr],
  );

  return <YardContext.Provider value={api}>{children}</YardContext.Provider>;
}

export function useYard(): YardApi {
  const yard = useContext(YardContext);
  if (!yard) throw new Error("The yard record is not available.");
  return yard;
}
