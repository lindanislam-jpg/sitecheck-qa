import { typeById } from "./catalog";
import { listPhotos, readPhoto, readYard, openDb } from "./db";
import { downloadBlob, shareOrDownload } from "./download";
import type { Inspection, Ncr } from "./types";

async function makeReport(inspection: Inspection, ncrs: Ncr[]) {
  const projectList = (await readYard(await openDb())).directory;
  const project = projectList.projects.find((entry) => entry.id === inspection.projectId);
  const type = typeById(inspection.typeId);
  if (!project || !type) throw new Error("This record is missing its project.");
  const photos = await listPhotos(inspection.id);
  const projectPhotos = await listPhotos(`project:${project.id}`);
  for (const photo of projectPhotos) photos.push(photo);
  const linked = ncrs
    .filter((ncr) => ncr.inspectionId === inspection.id)
    .sort((a, b) => a.number.localeCompare(b.number));
  for (const ncr of linked) {
    if (!ncr.closePhotoId) continue;
    const photo = await readPhoto(ncr.closePhotoId);
    if (photo) photos.push({ ...photo, itemId: `close:${ncr.id}` });
  }
  const { buildReportPdf, reportFilename } = await import("./pdf");
  const blob = await buildReportPdf({
    inspection,
    project,
    type,
    ncrs: linked,
    photos,
    branding: projectList.branding,
    assignees: projectList.assignees,
    demo: true,
  });
  return { blob, filename: reportFilename(inspection, project) };
}

export async function downloadInspectionReport(inspection: Inspection, ncrs: Ncr[]): Promise<void> {
  const report = await makeReport(inspection, ncrs);
  downloadBlob(report.blob, report.filename);
}

export async function shareInspectionReport(inspection: Inspection, ncrs: Ncr[]): Promise<"shared" | "downloaded" | "cancelled"> {
  const report = await makeReport(inspection, ncrs);
  return shareOrDownload(report.blob, report.filename, inspection.reportNumber);
}
