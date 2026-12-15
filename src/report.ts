import { projectById, typeById } from "./catalog";
import { listPhotos } from "./db";
import { downloadBlob } from "./download";
import type { Inspection, Ncr } from "./types";

export async function downloadInspectionReport(inspection: Inspection, ncrs: Ncr[]): Promise<void> {
  const project = projectById(inspection.projectId);
  const type = typeById(inspection.typeId);
  if (!project || !type) throw new Error("This record is missing its project.");
  const photos = await listPhotos(inspection.id);
  const { buildReportPdf, reportFilename } = await import("./pdf");
  const blob = await buildReportPdf({
    inspection,
    project,
    type,
    ncrs: ncrs
      .filter((ncr) => ncr.inspectionId === inspection.id)
      .sort((a, b) => a.number.localeCompare(b.number)),
    photos,
  });
  downloadBlob(blob, reportFilename(inspection, project));
}
