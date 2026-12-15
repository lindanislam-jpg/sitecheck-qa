import type {
  DraftInput,
  Inspection,
  InspectionQuery,
  InspectionType,
  Ncr,
  NcrQuery,
  Priority,
  Project,
  ProjectSort,
  Response,
  Tally,
} from "./types";
import { localDate } from "./format";

export function formatNcr(sequence: number): string {
  return `NCR-${String(sequence).padStart(4, "0")}`;
}

export function formatReport(year: number, sequence: number): string {
  return `INS-${year}-${String(sequence).padStart(4, "0")}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  const delta = day === 0 ? 6 : day - 1;
  start.setDate(start.getDate() - delta);
  return start;
}

export function inThisWeek(dateStr: string, now: Date): boolean {
  const start = localDate(startOfWeek(now));
  const end = localDate(addDays(startOfWeek(now), 6));
  return dateStr >= start && dateStr <= end;
}

export function atHour(dateStr: string, hour: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return new Date().toISOString();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hour, 20, 0).toISOString();
}

export function tally(inspection: Inspection): Tally {
  const result: Tally = { pass: 0, fail: 0, na: 0, open: 0, total: inspection.responses.length };
  for (const response of inspection.responses) {
    if (response.verdict === "pass") result.pass += 1;
    else if (response.verdict === "fail") result.fail += 1;
    else if (response.verdict === "na") result.na += 1;
    else result.open += 1;
  }
  return result;
}

export function outcomeLabel(inspection: Inspection): string {
  const counts = tally(inspection);
  if (counts.fail > 0) return counts.fail === 1 ? "1 fail" : `${counts.fail} fails`;
  if (counts.open > 0) return "In progress";
  return "Accepted";
}

export function detailErrors(input: DraftInput): string[] {
  const errors: string[] = [];
  if (!input.projectId) errors.push("Choose a project.");
  if (!input.typeId) errors.push("Choose an inspection type.");
  if (input.reference.trim().length < 2) errors.push("Enter the joint or hold-point reference.");
  if (input.area.trim().length < 2) errors.push("Enter the area.");
  if (input.inspectorName.trim().length < 2) errors.push("Enter the inspector.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.inspectionDate)) errors.push("Enter the inspection date.");
  return errors;
}

export function submitBlockers(inspection: Inspection, type: InspectionType): string[] {
  const blockers = detailErrors({
    projectId: inspection.projectId,
    typeId: inspection.typeId,
    reference: inspection.reference,
    area: inspection.area,
    documentRef: inspection.documentRef,
    inspectorName: inspection.inspectorName,
    managerName: inspection.managerName,
    inspectionDate: inspection.inspectionDate,
  });
  for (const item of type.items) {
    const response = inspection.responses.find((entry) => entry.itemId === item.id);
    if (!response || !response.verdict) {
      blockers.push(`${item.code} is not answered.`);
    } else if (response.verdict === "fail" && response.comment.trim().length < 3) {
      blockers.push(`${item.code} needs a description of what was found.`);
    }
  }
  if (!inspection.inspectorSignature || !inspection.inspectorSignature.startsWith("data:image/")) {
    blockers.push("Inspector signature is required.");
  }
  return blockers;
}

export function emptyResponses(type: InspectionType): Response[] {
  return type.items.map((item) => ({
    itemId: item.id,
    verdict: null,
    comment: "",
    severity: item.defaultSeverity,
    priority: "N/A",
    photoIds: [],
  }));
}

const PRIORITY_RANK: Record<Priority, number> = {
  "N/A": 0,
  Low: 1,
  Medium: 2,
  High: 3,
  Immediate: 4,
};

export function priorityRank(priority: Priority): number {
  return PRIORITY_RANK[priority];
}

export function isOverdue(ncr: Ncr, today: string): boolean {
  return ncr.status === "Open" && Boolean(ncr.dueDate) && (ncr.dueDate ?? "") < today;
}

export function sortProjects(projects: Project[], sort: ProjectSort): Project[] {
  return projects.slice().sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "reference") return a.code.localeCompare(b.code);
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

export function findProject(projects: Project[], id: string): Project | undefined {
  return projects.find((project) => project.id === id);
}

export function buildNcrs(
  inspection: Inspection,
  type: InspectionType,
  startNumber: number,
  nowIso: string,
): Ncr[] {
  const failed = type.items.filter((item) => {
    const response = inspection.responses.find((entry) => entry.itemId === item.id);
    return response?.verdict === "fail";
  });
  return failed.map((item, index) => {
    const response = inspection.responses.find((entry) => entry.itemId === item.id);
    const comment = response?.comment.trim() ?? "";
    return {
      id: crypto.randomUUID(),
      number: formatNcr(startNumber + index),
      inspectionId: inspection.id,
      reportNumber: inspection.reportNumber,
      projectId: inspection.projectId,
      itemId: item.id,
      itemCode: item.code,
      itemTitle: item.title,
      description: comment ? `${item.title}. ${comment}` : item.title,
      severity: response?.severity ?? item.defaultSeverity,
      priority: response?.priority ?? "Medium",
      assigneeId: null,
      dueDate: null,
      status: "Open",
      raisedAt: nowIso,
      closedAt: null,
      closeNote: "",
      closePhotoId: null,
    };
  });
}

export function ncrSequence(number: string): number {
  const value = Number(number.replace(/\D/g, ""));
  return Number.isFinite(value) ? value : 0;
}

function includesQuery(query: string, parts: Array<string | null | undefined>): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export function filterInspections(
  inspections: Inspection[],
  query: InspectionQuery,
  projects: Project[],
  types: InspectionType[],
): Inspection[] {
  return inspections
    .filter((inspection) => inspection.status === "submitted")
    .filter((inspection) => {
      if (query.projectId && inspection.projectId !== query.projectId) return false;
      if (query.typeId && inspection.typeId !== query.typeId) return false;
      const counts = tally(inspection);
      if (query.outcome === "fail" && counts.fail === 0) return false;
      if (query.outcome === "accepted" && counts.fail > 0) return false;
      const project = projects.find((entry) => entry.id === inspection.projectId);
      const type = types.find((entry) => entry.id === inspection.typeId);
      return includesQuery(query.q, [
        inspection.reportNumber,
        inspection.reference,
        inspection.area,
        inspection.inspectorName,
        inspection.documentRef,
        project?.name,
        project?.code,
        project?.client,
        project?.locationType,
        project?.locationName,
        project?.location,
        type?.name,
        type?.shortName,
      ]);
    })
    .sort((a, b) => {
      if (a.inspectionDate !== b.inspectionDate) return a.inspectionDate < b.inspectionDate ? 1 : -1;
      return a.reportNumber < b.reportNumber ? 1 : -1;
    });
}

export function filterNcrs(ncrs: Ncr[], query: NcrQuery, projects: Project[]): Ncr[] {
  const sort = query.sort ?? "status";
  return ncrs
    .filter((ncr) => {
      if (query.projectId && ncr.projectId !== query.projectId) return false;
      if (query.status && ncr.status !== query.status) return false;
      if (query.severity && ncr.severity !== query.severity) return false;
      if (query.priority && ncr.priority !== query.priority) return false;
      const project = projects.find((entry) => entry.id === ncr.projectId);
      return includesQuery(query.q, [
        ncr.number,
        ncr.description,
        ncr.itemCode,
        ncr.itemTitle,
        ncr.reportNumber,
        ncr.closeNote,
        ncr.priority,
        project?.name,
        project?.code,
        project?.client,
        project?.locationType,
        project?.locationName,
        project?.location,
      ]);
    })
    .sort((a, b) => {
      if (sort === "priority") {
        const diff = priorityRank(b.priority) - priorityRank(a.priority);
        if (diff !== 0) return diff;
      }
      if (sort === "due") {
        const ad = a.dueDate ?? "9999-99-99";
        const bd = b.dueDate ?? "9999-99-99";
        if (ad !== bd) return ad < bd ? -1 : 1;
      }
      if (sort === "status" && a.status !== b.status) return a.status === "Open" ? -1 : 1;
      return ncrSequence(b.number) - ncrSequence(a.number);
    });
}

export interface YardSummary {
  openNcrs: number;
  overdueNcrs: number;
  closedNcrs: number;
  openMajor: number;
  openMinor: number;
  openCritical: number;
  inspectionsThisWeek: number;
  submitted: number;
  acceptance: number | null;
}

export function summarize(inspections: Inspection[], ncrs: Ncr[], now: Date): YardSummary {
  const today = localDate(now);
  const open = ncrs.filter((ncr) => ncr.status === "Open");
  const submitted = inspections.filter((inspection) => inspection.status === "submitted");
  const week = submitted.filter((inspection) => inThisWeek(inspection.inspectionDate, now));
  let pass = 0;
  let decided = 0;
  for (const inspection of submitted) {
    const counts = tally(inspection);
    pass += counts.pass;
    decided += counts.pass + counts.fail;
  }
  return {
    openNcrs: open.length,
    overdueNcrs: open.filter((ncr) => isOverdue(ncr, today)).length,
    closedNcrs: ncrs.filter((ncr) => ncr.status === "Closed").length,
    openMajor: open.filter((ncr) => ncr.severity === "Major").length,
    openMinor: open.filter((ncr) => ncr.severity === "Minor").length,
    openCritical: open.filter((ncr) => ncr.severity === "Critical").length,
    inspectionsThisWeek: week.length,
    submitted: submitted.length,
    acceptance: decided === 0 ? null : Math.round((pass / decided) * 100),
  };
}

export function applyForm(stored: Inspection, incoming: Inspection): Inspection {
  return {
    ...stored,
    reference: incoming.reference.trim(),
    area: incoming.area.trim(),
    documentRef: incoming.documentRef.trim(),
    inspectorName: incoming.inspectorName.trim(),
    managerName: incoming.managerName.trim(),
    inspectionDate: incoming.inspectionDate,
    inspectorSignature: incoming.inspectorSignature,
    managerSignature: incoming.managerSignature,
    responses: stored.responses.map((storedResponse) => {
      const next = incoming.responses.find((entry) => entry.itemId === storedResponse.itemId);
      if (!next) return storedResponse;
      return {
        ...storedResponse,
        verdict: next.verdict,
        comment: next.comment.slice(0, 1000),
        severity: next.severity,
        priority: next.priority,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function isSignature(value: string | null): value is string {
  return Boolean(value && value.startsWith("data:image/") && value.includes(","));
}
