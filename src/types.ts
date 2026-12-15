export type Verdict = "pass" | "fail" | "na";

export type Severity = "Minor" | "Major" | "Critical";

export type NcrStatus = "Open" | "Closed";

export interface CheckItem {
  id: string;
  code: string;
  title: string;
  guidance: string;
  defaultSeverity: Severity;
}

export interface InspectionType {
  id: string;
  name: string;
  shortName: string;
  summary: string;
  standard: string;
  referenceLabel: string;
  referencePlaceholder: string;
  areaPlaceholder: string;
  documentLabel: string;
  documentPlaceholder: string;
  items: CheckItem[];
}

export interface Project {
  id: string;
  code: string;
  name: string;
  client: string;
  location: string;
  contract: string;
  sector: string;
  scope: string;
}

export interface Response {
  itemId: string;
  verdict: Verdict | null;
  comment: string;
  severity: Severity;
  photoIds: string[];
}

export interface Inspection {
  id: string;
  reportNumber: string;
  projectId: string;
  typeId: string;
  status: "draft" | "submitted";
  reference: string;
  area: string;
  documentRef: string;
  inspectorName: string;
  managerName: string;
  inspectionDate: string;
  responses: Response[];
  inspectorSignature: string | null;
  managerSignature: string | null;
  submittedAt: string | null;
  ncrIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Ncr {
  id: string;
  number: string;
  inspectionId: string;
  reportNumber: string;
  projectId: string;
  itemId: string;
  itemCode: string;
  itemTitle: string;
  description: string;
  severity: Severity;
  status: NcrStatus;
  raisedAt: string;
  closedAt: string | null;
  closeNote: string;
}

export interface PhotoRecord {
  id: string;
  inspectionId: string;
  itemId: string;
  name: string;
  createdAt: string;
  blob: Blob;
}

export interface Counters {
  id: "counters";
  year: number;
  nextReport: number;
  nextNcr: number;
}

export interface DraftInput {
  projectId: string;
  typeId: string;
  reference: string;
  area: string;
  documentRef: string;
  inspectorName: string;
  managerName: string;
  inspectionDate: string;
}

export interface Tally {
  pass: number;
  fail: number;
  na: number;
  open: number;
  total: number;
}

export interface InspectionQuery {
  q: string;
  projectId: string;
  typeId: string;
  outcome: "" | "fail" | "accepted";
}

export interface NcrQuery {
  q: string;
  projectId: string;
  status: "" | NcrStatus;
  severity: "" | Severity;
}
