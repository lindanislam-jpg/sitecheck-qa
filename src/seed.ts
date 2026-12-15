import { ASSIGNEES, CLIENTS, DEFAULT_BRANDING, DEFAULT_MANAGER, PROJECTS, typeById } from "./catalog";
import { localDate } from "./format";
import { atHour, startOfWeek, addDays } from "./logic";
import type { Assignee, Branding, Client, Counters, Inspection, InspectionType, Ncr, Project, Response } from "./types";

export interface SeedData {
  inspections: Inspection[];
  ncrs: Ncr[];
  counters: Counters;
  clients: Client[];
  projects: Project[];
  assignees: Assignee[];
  branding: Branding;
}

function respond(type: InspectionType, overrides: Record<string, Partial<Response>>): Response[] {
  return type.items.map((item) => {
    const extra = overrides[item.id] ?? {};
    return {
      itemId: item.id,
      verdict: extra.verdict ?? "pass",
      comment: extra.comment ?? "",
      severity: extra.severity ?? item.defaultSeverity,
      priority: extra.priority ?? (extra.verdict === "fail" ? "Medium" : "N/A"),
      photoIds: extra.photoIds ?? [],
    };
  });
}

function record(input: {
  id: string;
  reportNumber: string;
  projectId: string;
  type: InspectionType;
  reference: string;
  area: string;
  documentRef: string;
  inspectorName: string;
  inspectionDate: string;
  responses: Response[];
  ncrIds: string[];
  hour: number;
}): Inspection {
  const submittedAt = atHour(input.inspectionDate, input.hour);
  return {
    id: input.id,
    reportNumber: input.reportNumber,
    projectId: input.projectId,
    typeId: input.type.id,
    status: "submitted",
    reference: input.reference,
    area: input.area,
    documentRef: input.documentRef,
    inspectorName: input.inspectorName,
    managerName: DEFAULT_MANAGER,
    inspectionDate: input.inspectionDate,
    responses: input.responses,
    inspectorSignature: null,
    managerSignature: null,
    submittedAt,
    ncrIds: input.ncrIds,
    createdAt: submittedAt,
    updatedAt: submittedAt,
  };
}

export function buildSeed(now: Date): SeedData {
  const weld = typeById("weld-visual");
  const hold = typeById("itp-hold");
  if (!weld || !hold) throw new Error("Inspection types are missing.");

  const year = now.getFullYear();
  const today = localDate(now);
  const monday = startOfWeek(now);
  const yesterday = localDate(addDays(now, -1));
  const mondayStr = localDate(monday);
  const holdDate = yesterday >= mondayStr ? yesterday : today;
  const arcDate = localDate(addDays(monday, -3));
  const galleryDate = localDate(addDays(monday, -5));
  const repairDate = localDate(addDays(monday, -12));
  const repairClosed = localDate(addDays(monday, -8));

  const porosityId = "insp-seed-porosity";
  const galleryId = "insp-seed-gallery";
  const arcId = "insp-seed-arc";
  const holdId = "insp-seed-hold";
  const undercutId = "insp-seed-undercut";

  const inspections: Inspection[] = [
    record({
      id: porosityId,
      reportNumber: `INS-${year}-0118`,
      projectId: "hy220",
      type: weld,
      reference: "WJ-220-09",
      area: "Bay 3, spool SP-220-04",
      documentRef: "HY-220-ISO-009 Rev C / WPS-SMAW-06",
      inspectorName: "Aoife Kernan",
      inspectionDate: repairDate,
      hour: 9,
      ncrIds: ["ncr-seed-porosity"],
      responses: respond(weld, {
        "wvi-02": { comment: "Stamp HK-14. SMAW, position 2F." },
        "wvi-05": {
          verdict: "fail",
          severity: "Major",
          priority: "Medium",
          comment: "Cluster of surface pores at the stop end, about 12 mm across. Outside the visual acceptance level.",
        },
      }),
    }),
    record({
      id: galleryId,
      reportNumber: `INS-${year}-0119`,
      projectId: "lg07",
      type: hold,
      reference: "ITP-LG-02 Hold 1",
      area: "Bay 2, gallery frame line 4",
      documentRef: "ITP-LG-07 Rev 1 / LG-07-GA-002 Rev B",
      inspectorName: "Malik Okonkwo",
      inspectionDate: galleryDate,
      hour: 11,
      ncrIds: [],
      responses: respond(hold, {
        "itp-03": { comment: "Heat numbers on the beams match the MTC pack." },
        "itp-08": { comment: "Released for splice plates." },
      }),
    }),
    record({
      id: arcId,
      reportNumber: `INS-${year}-0120`,
      projectId: "lg07",
      type: weld,
      reference: "WJ-LG-07-03",
      area: "Bay 2, flange on set LG-14",
      documentRef: "LG-07-ISO-003 Rev A / WPS-SMAW-04",
      inspectorName: "Soren Berg",
      inspectionDate: arcDate,
      hour: 14,
      ncrIds: ["ncr-seed-arc"],
      responses: respond(weld, {
        "wvi-08": {
          verdict: "fail",
          severity: "Minor",
          priority: "Low",
          comment: "Arc strikes on the flange about 40 mm from the weld toe. The weld metal is sound. Strikes are not dressed.",
        },
        "wvi-10": {
          verdict: "na",
          comment: "Welder stamp is applied at release. Not required at this visual.",
        },
      }),
    }),
    record({
      id: holdId,
      reportNumber: `INS-${year}-0121`,
      projectId: "hy220",
      type: hold,
      reference: "ITP-04.2 Hold 3",
      area: "Bay 3, module frame grid B-C",
      documentRef: "ITP-HY-220 Rev 2 / HY-220-GA-003 Rev D",
      inspectorName: "Malik Okonkwo",
      inspectionDate: holdDate,
      hour: 10,
      ncrIds: [],
      responses: respond(hold, {
        "itp-03": { comment: "Heat numbers agree with the MTC pack for the frame beams." },
        "itp-06": { comment: "Yard QA present at the hold." },
        "itp-08": { comment: "Frame is set and bolted. Released for deck plate." },
      }),
    }),
    record({
      id: undercutId,
      reportNumber: `INS-${year}-0122`,
      projectId: "hy220",
      type: weld,
      reference: "WJ-220-14",
      area: "Bay 3, spool SP-220-06",
      documentRef: "HY-220-ISO-014 Rev C / WPS-SMAW-06",
      inspectorName: "Aoife Kernan",
      inspectionDate: today,
      hour: 8,
      ncrIds: ["ncr-seed-undercut"],
      responses: respond(weld, {
        "wvi-01": { comment: "ISO-014 Rev C and WPS-SMAW-06 at the bench." },
        "wvi-02": { comment: "Stamp HK-14. SMAW, position 2F." },
        "wvi-04": {
          verdict: "fail",
          severity: "Major",
          priority: "Immediate",
          comment:
            "Continuous undercut along the vertical toe, about 180 mm long, visibly deeper than the Level C limit. The rest of the joint profile is acceptable.",
        },
      }),
    }),
  ];

  const ncrs: Ncr[] = [
    {
      id: "ncr-seed-porosity",
      number: "NCR-0041",
      inspectionId: porosityId,
      reportNumber: `INS-${year}-0118`,
      projectId: "hy220",
      itemId: "wvi-05",
      itemCode: "WVI-05",
      itemTitle: "Surface defects",
      description:
        "Surface defects. Cluster of surface pores at the stop end, about 12 mm across. Outside the visual acceptance level.",
      severity: "Major",
      priority: "Medium",
      assigneeId: "asg-niall",
      dueDate: repairClosed,
      status: "Closed",
      raisedAt: atHour(repairDate, 9),
      closedAt: atHour(repairClosed, 15),
      closeNote: "Ground out and repaired under WJ-220-09R. Re-inspected on the repair and accepted.",
      closePhotoId: null,
    },
    {
      id: "ncr-seed-arc",
      number: "NCR-0042",
      inspectionId: arcId,
      reportNumber: `INS-${year}-0120`,
      projectId: "lg07",
      itemId: "wvi-08",
      itemCode: "WVI-08",
      itemTitle: "Slag, spatter and arc strikes",
      description:
        "Slag, spatter and arc strikes. Arc strikes on the flange about 40 mm from the weld toe. The weld metal is sound. Strikes are not dressed.",
      severity: "Minor",
      priority: "Low",
      assigneeId: "asg-idris",
      dueDate: localDate(addDays(now, 4)),
      status: "Open",
      raisedAt: atHour(arcDate, 14),
      closedAt: null,
      closeNote: "",
      closePhotoId: null,
    },
    {
      id: "ncr-seed-undercut",
      number: "NCR-0043",
      inspectionId: undercutId,
      reportNumber: `INS-${year}-0122`,
      projectId: "hy220",
      itemId: "wvi-04",
      itemCode: "WVI-04",
      itemTitle: "Undercut",
      description:
        "Undercut. Continuous undercut along the vertical toe, about 180 mm long, visibly deeper than the Level C limit. The rest of the joint profile is acceptable.",
      severity: "Major",
      priority: "Immediate",
      assigneeId: "asg-maeve",
      dueDate: localDate(addDays(now, -1)),
      status: "Open",
      raisedAt: atHour(today, 8),
      closedAt: null,
      closeNote: "",
      closePhotoId: null,
    },
  ];

  return {
    inspections,
    ncrs,
    counters: {
      id: "counters",
      year,
      nextReport: 123,
      nextNcr: 44,
    },
    clients: CLIENTS,
    projects: PROJECTS,
    assignees: ASSIGNEES,
    branding: { ...DEFAULT_BRANDING },
  };
}
