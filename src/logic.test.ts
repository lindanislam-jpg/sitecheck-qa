import { describe, expect, it } from "vitest";
import { INSPECTION_TYPES, PROJECTS, typeById } from "./catalog";
import { toInspectionCsv, toNcrCsv } from "./csv";
import {
  buildNcrs,
  detailErrors,
  emptyResponses,
  filterInspections,
  filterNcrs,
  formatNcr,
  formatReport,
  inThisWeek,
  isOverdue,
  sortProjects,
  startOfWeek,
  submitBlockers,
  summarize,
  tally,
} from "./logic";
import { buildSeed } from "./seed";
import type { Inspection, InspectionType, Ncr } from "./types";

const tuesday = new Date(2026, 11, 15, 9, 0, 0);

describe("numbering", () => {
  it("formats NCR and report numbers", () => {
    expect(formatNcr(1)).toBe("NCR-0001");
    expect(formatNcr(43)).toBe("NCR-0043");
    expect(formatReport(2026, 122)).toBe("INS-2026-0122");
  });
});

describe("week", () => {
  it("starts on Monday", () => {
    expect(startOfWeek(tuesday).getDate()).toBe(14);
    expect(inThisWeek("2026-12-15", tuesday)).toBe(true);
    expect(inThisWeek("2026-12-14", tuesday)).toBe(true);
    expect(inThisWeek("2026-12-13", tuesday)).toBe(false);
    expect(inThisWeek("2026-12-20", tuesday)).toBe(true);
    expect(inThisWeek("2026-12-21", tuesday)).toBe(false);
  });

  it("keeps two inspections inside the current week on a Monday", () => {
    const monday = new Date(2026, 11, 14, 9, 0, 0);
    const seed = buildSeed(monday);
    const week = seed.inspections.filter((inspection) => inThisWeek(inspection.inspectionDate, monday));
    expect(week).toHaveLength(2);
  });
});

describe("seed yard", () => {
  const seed = buildSeed(tuesday);

  it("has open and closed non-conformances", () => {
    expect(seed.ncrs.map((ncr) => ncr.number).sort()).toEqual(["NCR-0041", "NCR-0042", "NCR-0043"]);
    expect(seed.ncrs.filter((ncr) => ncr.status === "Open")).toHaveLength(2);
    const undercut = seed.ncrs.find((ncr) => ncr.id === "ncr-seed-undercut");
    expect(undercut?.severity).toBe("Major");
    expect(undercut?.priority).toBe("Immediate");
    expect(undercut?.assigneeId).toBe("asg-maeve");
    expect(undercut && isOverdue(undercut, "2026-12-15")).toBe(true);
    expect(undercut?.description).toContain("Undercut");
    expect(undercut?.description).toContain("180 mm");
  });

  it("counts this week's inspections and open NCRs", () => {
    const summary = summarize(seed.inspections, seed.ncrs, tuesday);
    expect(summary.inspectionsThisWeek).toBe(2);
    expect(summary.openNcrs).toBe(2);
    expect(summary.overdueNcrs).toBe(1);
    expect(summary.closedNcrs).toBe(1);
    expect(summary.openMajor).toBe(1);
    expect(summary.openMinor).toBe(1);
    expect(summary.submitted).toBe(5);
    expect(summary.acceptance).not.toBeNull();
  });
});

describe("non-conformances from a checklist", () => {
  const found = typeById("weld-visual");
  if (!found) throw new Error("missing type");
  const type: InspectionType = found;

  function draft(partial: Partial<Inspection> = {}): Inspection {
    return {
      id: "insp-1",
      reportNumber: "INS-2026-0200",
      projectId: "hy220",
      typeId: type.id,
      status: "draft",
      reference: "WJ-1",
      area: "Bay 3",
      documentRef: "ISO-1",
      inspectorName: "Aoife Kernan",
      managerName: "Ruth Hale",
      inspectionDate: "2026-12-15",
      responses: emptyResponses(type),
      inspectorSignature: "data:image/png;base64,abc",
      managerSignature: null,
      submittedAt: null,
      ncrIds: [],
      createdAt: "2026-12-15T08:00:00.000Z",
      updatedAt: "2026-12-15T08:00:00.000Z",
      ...partial,
    };
  }

  it("raises one NCR per failed line, in checklist order", () => {
    const inspection = draft();
    inspection.responses = inspection.responses.map((response) => {
      if (response.itemId === "wvi-08") {
        return { ...response, verdict: "fail", severity: "Minor", comment: "Arc strikes left undressed." };
      }
      if (response.itemId === "wvi-04") {
        return { ...response, verdict: "fail", severity: "Major", priority: "High", comment: "Undercut along the vertical toe." };
      }
      if (response.itemId === "wvi-10") return { ...response, verdict: "na" };
      return { ...response, verdict: "pass" };
    });
    const ncrs = buildNcrs(inspection, type, 44, "2026-12-15T10:00:00.000Z");
    expect(ncrs.map((ncr) => ncr.number)).toEqual(["NCR-0044", "NCR-0045"]);
    expect(ncrs[0]?.itemId).toBe("wvi-04");
    expect(ncrs[0]?.description).toBe("Undercut. Undercut along the vertical toe.");
    expect(ncrs[0]?.status).toBe("Open");
    expect(ncrs[0]?.priority).toBe("High");
    expect(ncrs[1]?.severity).toBe("Minor");
    expect(tally(inspection)).toMatchObject({ pass: 7, fail: 2, na: 1, open: 0 });
  });

  it("blocks submit until every line and the inspector signature are complete", () => {
    const inspection = draft({ inspectorSignature: null });
    expect(submitBlockers(inspection, type).length).toBeGreaterThan(0);
    inspection.responses = inspection.responses.map((response) =>
      response.itemId === "wvi-04"
        ? { ...response, verdict: "fail", comment: "No" }
        : { ...response, verdict: "pass" },
    );
    inspection.inspectorSignature = "data:image/png;base64,abc";
    expect(submitBlockers(inspection, type)).toContain("WVI-04 needs a description of what was found.");
    const failing = inspection.responses.find((response) => response.itemId === "wvi-04");
    if (failing) failing.comment = "Undercut is over the limit.";
    expect(submitBlockers(inspection, type)).toEqual([]);
  });
});

describe("registers", () => {
  const seed = buildSeed(tuesday);

  it("filters NCRs by project and status", () => {
    const openHarth = filterNcrs(seed.ncrs, { q: "undercut", projectId: "hy220", status: "Open", severity: "" }, PROJECTS);
    expect(openHarth.map((ncr) => ncr.number)).toEqual(["NCR-0043"]);
    const minor = filterNcrs(seed.ncrs, { q: "", projectId: "", status: "", severity: "Minor" }, PROJECTS);
    expect(minor.map((ncr) => ncr.number)).toEqual(["NCR-0042"]);
    const immediate = filterNcrs(seed.ncrs, { q: "", projectId: "", status: "", severity: "", priority: "Immediate", sort: "priority" }, PROJECTS);
    expect(immediate.map((ncr) => ncr.number)).toEqual(["NCR-0043"]);
  });

  it("pins favourites ahead of the date, name and reference sorts", () => {
    expect(sortProjects(PROJECTS, "name").map((project) => project.id)).toEqual(["hy220", "lg07"]);
    const loose = PROJECTS.map((project) => ({ ...project, pinned: false }));
    expect(sortProjects(loose, "name").map((project) => project.code)).toEqual(["HY-220", "LG-07"]);
    expect(sortProjects(loose, "reference").map((project) => project.code)).toEqual(["HY-220", "LG-07"]);
    expect(sortProjects(loose, "date").map((project) => project.id)).toEqual(["lg07", "hy220"]);
  });

  it("filters inspections that contain a fail", () => {
    const failed = filterInspections(
      seed.inspections,
      { q: "", projectId: "", typeId: "weld-visual", outcome: "fail" },
      PROJECTS,
      INSPECTION_TYPES,
    );
    expect(failed.length).toBe(3);
    expect(failed.every((inspection) => tally(inspection).fail > 0)).toBe(true);
  });

  it("exports a CSV that escapes quotes and neutralises formulas", () => {
    const ncr: Ncr = {
      ...seed.ncrs[0]!,
      description: 'He said "reject"',
      closeNote: "=cmd",
    };
    const csv = toNcrCsv([ncr]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"He said ""reject"""');
    expect(csv).toContain("'=cmd");
    const inspections = toInspectionCsv(seed.inspections, seed.ncrs);
    expect(inspections).toContain("NCR-0043");
    expect(inspections).not.toContain("ncr-seed-undercut");
  });
});

describe("details", () => {
  it("requires a project, type, reference and area", () => {
    expect(
      detailErrors({
        projectId: "",
        typeId: "",
        reference: "",
        area: "",
        documentRef: "",
        inspectorName: "Aoife Kernan",
        managerName: "Ruth Hale",
        inspectionDate: "2026-12-15",
      }),
    ).toEqual(["Choose a project.", "Choose an inspection type.", "Enter the joint or hold-point reference.", "Enter the area."]);
  });
});
