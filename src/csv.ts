import { projectById, typeById } from "./catalog";
import { formatDate, formatTimestamp } from "./format";
import { tally } from "./logic";
import type { Inspection, Ncr } from "./types";

function cell(value: string | number): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function line(values: Array<string | number>): string {
  return values.map(cell).join(",");
}

export function toInspectionCsv(inspections: Inspection[], ncrs: Ncr[]): string {
  const header = [
    "Report number",
    "Date",
    "Project",
    "Client",
    "Location",
    "Type",
    "Reference",
    "Area",
    "Document",
    "Inspector",
    "QA/QC manager",
    "Pass",
    "Fail",
    "N/A",
    "NCR numbers",
    "Result",
  ];
  const rows = inspections.map((inspection) => {
    const project = projectById(inspection.projectId);
    const type = typeById(inspection.typeId);
    const counts = tally(inspection);
    const numbers = new Map(ncrs.map((ncr) => [ncr.id, ncr.number]));
    const ncrNumbers = inspection.ncrIds.map((id) => numbers.get(id) ?? id).join("; ");
    return line([
      inspection.reportNumber,
      formatDate(inspection.inspectionDate),
      project?.name ?? inspection.projectId,
      project?.client ?? "",
      project?.location ?? "",
      type?.name ?? inspection.typeId,
      inspection.reference,
      inspection.area,
      inspection.documentRef,
      inspection.inspectorName,
      inspection.managerName,
      counts.pass,
      counts.fail,
      counts.na,
      ncrNumbers,
      counts.fail > 0 ? "Fail" : "Accepted",
    ]);
  });
  return `\uFEFF${[line(header), ...rows].join("\r\n")}\r\n`;
}

export function toNcrCsv(ncrs: Ncr[]): string {
  const header = [
    "NCR number",
    "Status",
    "Severity",
    "Date raised",
    "Date closed",
    "Project",
    "Client",
    "Inspection report",
    "Item",
    "Description",
    "Close-out",
  ];
  const rows = ncrs.map((ncr) => {
    const project = projectById(ncr.projectId);
    return line([
      ncr.number,
      ncr.status,
      ncr.severity,
      formatTimestamp(ncr.raisedAt),
      ncr.closedAt ? formatTimestamp(ncr.closedAt) : "",
      project?.name ?? ncr.projectId,
      project?.client ?? "",
      ncr.reportNumber,
      `${ncr.itemCode} ${ncr.itemTitle}`,
      ncr.description,
      ncr.closeNote,
    ]);
  });
  return `\uFEFF${[line(header), ...rows].join("\r\n")}\r\n`;
}
