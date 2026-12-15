import { jsPDF } from "jspdf";
import { formatDate, localDate } from "./format";
import { locationLabel, locationTypeOf } from "./location";
import { isOverdue, isSignature, tally } from "./logic";
import type { Assignee, Branding, Inspection, InspectionType, Ncr, Priority, Project } from "./types";

type RGB = [number, number, number];

const NAVY: RGB = [20, 33, 61];
const GOLD: RGB = [252, 163, 17];
const INK: RGB = [26, 35, 51];
const MUTED: RGB = [94, 107, 125];
const LINE: RGB = [227, 231, 238];
const PAPER: RGB = [246, 247, 250];
const WHITE: RGB = [255, 255, 255];
const PASS: RGB = [15, 122, 74];
const PASS_BG: RGB = [231, 246, 238];
const FAIL: RGB = [180, 35, 24];
const FAIL_BG: RGB = [253, 236, 235];
const HIGH: RGB = [154, 52, 18];
const LOW: RGB = [29, 79, 145];

const MARGIN = 14;
const WIDTH = 182;
const BOTTOM = 276;

export interface ReportPhoto {
  itemId: string;
  blob: Blob;
  caption?: string;
}

interface EmbeddedPhoto {
  itemId: string;
  dataUrl: string;
  format: "PNG" | "JPEG";
  width: number;
  height: number;
  caption?: string;
}

function pdfSafe(value: string): string {
  return value
    .replace(/[\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\u0000-\u00ff]/g, "");
}

function leading(size: number): number {
  return size * 0.3528 * 1.35;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return `data:${blob.type || "image/jpeg"};base64,${btoa(binary)}`;
}

function imageFormat(dataUrl: string): "PNG" | "JPEG" {
  return dataUrl.startsWith("data:image/png") ? "PNG" : "JPEG";
}

function brandProducer(bytes: Uint8Array): Uint8Array {
  const original = `jsPDF ${jsPDF.version}`;
  const label = "Witness".padEnd(original.length, " ").slice(0, original.length);
  const from = new TextEncoder().encode(`/Producer (${original})`);
  const to = new TextEncoder().encode(`/Producer (${label})`);
  if (from.length !== to.length) return bytes;
  const copy = bytes.slice();
  for (let index = 0; index <= copy.length - from.length; index += 1) {
    let match = true;
    for (let offset = 0; offset < from.length; offset += 1) {
      if (copy[index + offset] !== from[offset]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    copy.set(to, index);
    index += from.length - 1;
  }
  return copy;
}

function priorityColor(priority: Priority): RGB {
  if (priority === "Immediate") return FAIL;
  if (priority === "High") return HIGH;
  if (priority === "Medium") return GOLD;
  if (priority === "Low") return LOW;
  return MUTED;
}

export async function buildReportPdf(input: {
  inspection: Inspection;
  project: Project;
  type: InspectionType;
  ncrs: Ncr[];
  photos: ReportPhoto[];
  branding: Branding;
  assignees: Assignee[];
  demo?: boolean;
}): Promise<Blob> {
  const { inspection, project, type, ncrs, branding, assignees } = input;
  const demo = input.demo === true;
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `${inspection.reportNumber} ${type.name}`,
    subject: project.name,
    author: pdfSafe(inspection.inspectorName) || "Slam Witness",
    creator: "Slam Witness",
    keywords: "inspection, NCR, QA",
  });

  const embedded: EmbeddedPhoto[] = [];
  for (const photo of input.photos) {
    try {
      const dataUrl = await blobToDataUrl(photo.blob);
      const props = doc.getImageProperties(dataUrl);
      embedded.push({
        itemId: photo.itemId,
        dataUrl,
        format: imageFormat(dataUrl),
        width: props.width,
        height: props.height,
        caption: photo.caption,
      });
    } catch {
      /* skip a photo that cannot be embedded */
    }
  }

  let y = 0;

  const fill = (color: RGB) => doc.setFillColor(color[0], color[1], color[2]);
  const draw = (color: RGB) => doc.setDrawColor(color[0], color[1], color[2]);
  const ink = (color: RGB) => doc.setTextColor(color[0], color[1], color[2]);

  let logo: { dataUrl: string; format: "PNG" | "JPEG"; width: number; height: number } | null = null;
  if (branding.logo) {
    try {
      const dataUrl = await blobToDataUrl(branding.logo);
      const props = doc.getImageProperties(dataUrl);
      logo = { dataUrl, format: imageFormat(dataUrl), width: props.width, height: props.height };
    } catch {
      logo = null;
    }
  }

  const placeLogo = (x: number, y: number, maxH: number) => {
    if (!logo) return 0;
    let height = maxH;
    let width = height * (logo.width / Math.max(logo.height, 1));
    if (width > 28) {
      width = 28;
      height = width * (logo.height / Math.max(logo.width, 1));
    }
    try {
      doc.addImage(logo.dataUrl, logo.format, x, y, width, height);
      return width;
    } catch {
      return 0;
    }
  };

  const drawBar = (): number => {
    const company = pdfSafe(branding.companyName);
    const address = pdfSafe(branding.address);
    if (branding.design === "modern") {
      fill(GOLD);
      doc.rect(0, 0, 210, 3.2, "F");
      const logoW = placeLogo(MARGIN, 8, 14);
      const textX = MARGIN + (logoW ? logoW + 4 : 0);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      ink(NAVY);
      doc.text(company || "Slam Witness", textX, 14);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      ink(MUTED);
      if (address) doc.text(address, textX, 19);
      ink(GOLD);
      doc.setFont("helvetica", "bold");
      doc.text("Slam Witness", textX, 24);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      ink(NAVY);
      doc.text(pdfSafe(inspection.reportNumber), 210 - MARGIN, 14, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      ink(MUTED);
      doc.text(pdfSafe(project.code), 210 - MARGIN, 19, { align: "right" });
      fill(GOLD);
      doc.rect(MARGIN, 28, 28, 1.2, "F");
      return 36;
    }
    if (branding.design === "compact") {
      fill(NAVY);
      doc.rect(0, 0, 210, 16, "F");
      const logoW = placeLogo(6, 3, 10);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      ink(WHITE);
      const title = company || "Slam Witness";
      doc.text(title, 8 + (logoW ? logoW + 2 : 0), 7);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      ink(GOLD);
      doc.text(address || "INSPECTION REPORT", 8 + (logoW ? logoW + 2 : 0), 12);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      ink(WHITE);
      doc.text(pdfSafe(inspection.reportNumber), 210 - MARGIN, 8, { align: "right" });
      doc.setFontSize(7);
      ink(GOLD);
      doc.text(pdfSafe(project.code), 210 - MARGIN, 12.5, { align: "right" });
      return 22;
    }
    fill(NAVY);
    doc.rect(0, 0, 210, 28, "F");
    fill(GOLD);
    doc.rect(0, 28, 210, 1.5, "F");
    const logoW = placeLogo(8, 6, 16);
    const textX = MARGIN + (logoW ? Math.max(0, logoW - 4) : 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    ink(WHITE);
    doc.text("Slam", textX, 11);
    const wordmark = doc.getTextWidth("Slam");
    ink(GOLD);
    doc.text("Witness", textX + wordmark + 1.6, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(WHITE);
    doc.text(company || "INSPECTION REPORT", textX, 17);
    if (address) doc.text(address, textX, 22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(pdfSafe(inspection.reportNumber), 210 - MARGIN, 11, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(pdfSafe(project.code), 210 - MARGIN, 17, { align: "right" });
    return 36;
  };

  const nextPage = () => {
    doc.addPage();
    y = drawBar();
  };

  const need = (height: number) => {
    if (y + height > BOTTOM) nextPage();
  };

  const section = (title: string) => {
    need(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    ink(NAVY);
    doc.text(title, MARGIN, y + 5);
    fill(GOLD);
    doc.rect(MARGIN, y + 7.5, 16, 1.1, "F");
    y += 14;
  };

  y = drawBar();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink([146, 96, 8]);
  doc.text(pdfSafe(project.client).toUpperCase(), MARGIN, y);
  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  ink(NAVY);
  const titleLines = doc.splitTextToSize(pdfSafe(type.name), WIDTH) as string[];
  doc.text(titleLines, MARGIN, y);
  y += titleLines.length * leading(16) + 1;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(MUTED);
  const standardLines = doc.splitTextToSize(pdfSafe(type.standard), WIDTH) as string[];
  doc.text(standardLines, MARGIN, y);
  y += standardLines.length * leading(9) + 4;

  const cells: Array<{ label: string; value: string }> = [
    { label: "Project", value: project.name },
    { label: "Client", value: project.client },
    { label: locationTypeOf(project, branding.locationWord), value: [locationLabel(project, branding.locationWord), project.location].filter(Boolean).join(" · ") },
    { label: "Area", value: inspection.area },
    { label: type.referenceLabel, value: inspection.reference },
    { label: type.documentLabel, value: inspection.documentRef || "Not recorded" },
    { label: "Inspector", value: inspection.inspectorName },
    { label: "Date", value: formatDate(inspection.inspectionDate) },
    { label: "QA/QC manager", value: inspection.managerName || "Not recorded" },
    { label: "Contract", value: project.contract },
  ];

  const gap = 3;
  const colW = (WIDTH - gap) / 2;
  for (let index = 0; index < cells.length; index += 2) {
    const row = cells.slice(index, index + 2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    const heights = row.map((cell) => {
      const lines = doc.splitTextToSize(pdfSafe(cell.value) || "-", colW - 6) as string[];
      return Math.max(15, 8 + lines.length * leading(10));
    });
    const height = Math.max(...heights);
    need(height + gap);
    row.forEach((cell, cellIndex) => {
      const x = MARGIN + cellIndex * (colW + gap);
      fill(PAPER);
      draw(LINE);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, y, colW, height, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      ink(MUTED);
      doc.text(pdfSafe(cell.label).toUpperCase(), x + 3, y + 5);
      doc.setFontSize(10);
      ink(NAVY);
      const lines = doc.splitTextToSize(pdfSafe(cell.value) || "-", colW - 6) as string[];
      doc.text(lines, x + 3, y + 10);
    });
    y += height + gap;
  }

  const counts = tally(inspection);
  const band = 11;
  need(band + 6);
  y += 2;
  fill(counts.fail > 0 ? FAIL_BG : PASS_BG);
  doc.roundedRect(MARGIN, y, WIDTH, band, 1.2, 1.2, "F");
  fill(counts.fail > 0 ? FAIL : PASS);
  doc.rect(MARGIN, y, 2.2, band, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  ink(counts.fail > 0 ? FAIL : PASS);
  const verdict =
    counts.fail > 0
      ? `${counts.fail} non-conformance${counts.fail === 1 ? "" : "s"} raised`
      : "Accepted. No non-conformance raised.";
  doc.text(verdict, MARGIN + 6, y + 7);
  doc.setFont("helvetica", "normal");
  ink(INK);
  doc.text(`${counts.pass} pass    ${counts.fail} fail    ${counts.na} n/a`, MARGIN + WIDTH - 3, y + 7, { align: "right" });
  y += band + 6;

  section("Checklist");

  const codeW = 64;
  const resultW = 24;
  const commentX = MARGIN + codeW + resultW;
  const commentW = WIDTH - codeW - resultW;

  const tableHeader = () => {
    const height = 7;
    fill(NAVY);
    doc.rect(MARGIN, y, WIDTH, height, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(WHITE);
    doc.text("CHECK", MARGIN + 2, y + 4.7);
    doc.text("RESULT", MARGIN + codeW + 2, y + 4.7);
    doc.text("COMMENT", commentX + 2, y + 4.7);
    y += height;
  };

  const rowNeed = (height: number) => {
    if (y + height > BOTTOM) {
      nextPage();
      tableHeader();
    }
  };

  tableHeader();
  type.items.forEach((item, itemIndex) => {
    const response = inspection.responses.find((entry) => entry.itemId === item.id);
    const verdictText = response?.verdict === "pass" ? "PASS" : response?.verdict === "fail" ? "FAIL" : response?.verdict === "na" ? "N/A" : "-";
    const comment = response?.comment.trim() ?? "";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    const titleLines = doc.splitTextToSize(pdfSafe(item.title), codeW - 6) as string[];
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const commentLines = comment ? (doc.splitTextToSize(pdfSafe(comment), commentW - 4) as string[]) : [""];
    const lineH = 4.1;
    const body = Math.max(4 + titleLines.length * lineH, commentLines.length * lineH);
    const height = Math.max(10, body + 4);
    rowNeed(height);
    if (response?.verdict === "fail") {
      fill(FAIL_BG);
      doc.rect(MARGIN, y, WIDTH, height, "F");
    } else if (itemIndex % 2 === 0) {
      fill(PAPER);
      doc.rect(MARGIN, y, WIDTH, height, "F");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    ink(MUTED);
    doc.text(item.code, MARGIN + 2, y + 4.2);
    doc.setFontSize(9);
    ink(NAVY);
    doc.text(titleLines, MARGIN + 2, y + 8.4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const resultColor = response?.verdict === "pass" ? PASS : response?.verdict === "fail" ? FAIL : MUTED;
    ink(resultColor);
    doc.text(verdictText, MARGIN + codeW + resultW / 2, y + height / 2 + 1, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    ink(INK);
    if (comment) doc.text(commentLines, commentX + 2, y + 4.6);
    draw(LINE);
    doc.setLineWidth(0.15);
    doc.line(MARGIN, y + height, MARGIN + WIDTH, y + height);
    y += height;
  });

  y += 4;
  if (embedded.length > 0) {
    section("Photographs");
    for (const item of type.items) {
      const shots = embedded.filter((photo) => photo.itemId === item.id);
      shots.forEach((photo, shotIndex) => {
        const maxW = 120;
        const maxH = 74;
        let imageW = maxW;
        let imageH = (maxW * photo.height) / Math.max(photo.width, 1);
        if (imageH > maxH) {
          imageH = maxH;
          imageW = (maxH * photo.width) / Math.max(photo.height, 1);
        }
        const block = imageH + 8;
        need(block + 2);
        try {
          doc.addImage(photo.dataUrl, photo.format, MARGIN, y, imageW, imageH);
          draw(LINE);
          doc.setLineWidth(0.2);
          doc.rect(MARGIN, y, imageW, imageH, "S");
        } catch {
          return;
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        ink(MUTED);
        const caption = shots.length > 1 ? `${item.code}  ${item.title}  (${shotIndex + 1})` : `${item.code}  ${item.title}`;
        const note = photo.caption ? `${caption} · ${photo.caption}` : caption;
        doc.text(pdfSafe(note), MARGIN, y + imageH + 4.5);
        y += block;
      });
    }
    const projectShots = embedded.filter((photo) => photo.itemId === "project");
    projectShots.forEach((photo, shotIndex) => {
      const maxW = 120;
      const maxH = 74;
      let imageW = maxW;
      let imageH = (maxW * photo.height) / Math.max(photo.width, 1);
      if (imageH > maxH) {
        imageH = maxH;
        imageW = (maxH * photo.width) / Math.max(photo.height, 1);
      }
      const block = imageH + 8;
      need(block + 2);
      try {
        doc.addImage(photo.dataUrl, photo.format, MARGIN, y, imageW, imageH);
      } catch {
        return;
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      ink(MUTED);
      const label = photo.caption ? `Project · ${photo.caption}` : `Project photo ${shotIndex + 1}`;
      doc.text(pdfSafe(label), MARGIN, y + imageH + 4.5);
      y += block;
    });
  }

  y += 2;
  section("Non-conformances");
  if (ncrs.length === 0) {
    need(8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    ink(INK);
    doc.text("None raised.", MARGIN, y + 4);
    y += 10;
  } else {
    for (const ncr of ncrs) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      const assignee = assignees.find((entry) => entry.id === ncr.assigneeId);
      const overdue = isOverdue(ncr, localDate(new Date()));
      const meta = `${ncr.priority} · ${assignee ? assignee.name : "Unassigned"}${ncr.dueDate ? ` · due ${formatDate(ncr.dueDate)}` : ""}${overdue ? " · OVERDUE" : ""}`;
      const description = doc.splitTextToSize(pdfSafe(ncr.description), WIDTH - 10) as string[];
      const closeLines =
        ncr.status === "Closed" && ncr.closeNote
          ? (doc.splitTextToSize(pdfSafe(`Close-out: ${ncr.closeNote}`), WIDTH - 10) as string[])
          : [];
      const closeShot = embedded.find((photo) => photo.itemId === `close:${ncr.id}`);
      const photoH = closeShot ? 32 : 0;
      const height = 18 + description.length * 4.3 + (closeLines.length ? closeLines.length * 4.3 + 2 : 0) + photoH;
      need(height + 3);
      draw(LINE);
      doc.setLineWidth(0.25);
      doc.roundedRect(MARGIN, y, WIDTH, height, 1.4, 1.4, "S");
      const accent = priorityColor(ncr.priority);
      fill(accent);
      doc.rect(MARGIN, y, 2.2, height, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      ink(NAVY);
      doc.text(ncr.number, MARGIN + 6, y + 6);
      doc.setFontSize(8);
      ink(ncr.status === "Open" ? FAIL : PASS);
      doc.text(ncr.status.toUpperCase(), MARGIN + WIDTH - 4, y + 6, { align: "right" });
      doc.setFont("helvetica", "bold");
      ink(accent);
      doc.text(pdfSafe(meta), MARGIN + 6, y + 11);
      doc.setFont("helvetica", "bold");
      ink(INK);
      doc.text(`${ncr.severity.toUpperCase()} / ${ncr.itemCode}`, MARGIN + 6, y + 16);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      ink(INK);
      doc.text(description, MARGIN + 6, y + 21);
      let cursor = y + 21 + description.length * 4.3;
      if (closeLines.length > 0) {
        ink(MUTED);
        doc.text(closeLines, MARGIN + 6, cursor);
        cursor += closeLines.length * 4.3;
      }
      if (closeShot) {
        try {
          doc.addImage(closeShot.dataUrl, closeShot.format, MARGIN + 6, cursor, 28, 24);
        } catch {
          /* close-out photo stays on the record */
        }
      }
      y += height + 3;
    }
  }

  y += 2;
  const statement = doc.splitTextToSize(
    "The inspection was carried out against the documents named in this report. Checklist results and non-conformances are as recorded.",
    WIDTH,
  ) as string[];
  const statementH = statement.length * leading(9) + 4;
  if (y + 14 + statementH + 44 > BOTTOM) nextPage();
  section("Sign-off");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(INK);
  doc.text(statement, MARGIN, y);
  y += statementH;

  const boxW = (WIDTH - 6) / 2;
  const boxH = 44;
  const boxes = [
    {
      role: "Inspector",
      name: inspection.inspectorName,
      signature: isSignature(inspection.inspectorSignature) ? inspection.inspectorSignature : branding.signature,
      when: formatDate(inspection.inspectionDate),
    },
    {
      role: "QA/QC manager",
      name: inspection.managerName,
      signature: inspection.managerSignature,
      when: inspection.managerSignature ? formatDate(inspection.inspectionDate) : "",
    },
  ];
  boxes.forEach((box, index) => {
    const x = MARGIN + index * (boxW + 6);
    draw(NAVY);
    doc.setLineWidth(0.35);
    doc.rect(x, y, boxW, boxH, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(MUTED);
    doc.text(box.role.toUpperCase(), x + 4, y + 6);
    if (isSignature(box.signature)) {
      try {
        const props = doc.getImageProperties(box.signature);
        let imageW = boxW - 10;
        let imageH = imageW * (props.height / Math.max(props.width, 1));
        if (imageH > 16) {
          imageH = 16;
          imageW = 16 * (props.width / Math.max(props.height, 1));
        }
        doc.addImage(box.signature, imageFormat(box.signature), x + 4, y + 9, imageW, imageH);
      } catch {
        /* signature line remains */
      }
    }
    draw(NAVY);
    doc.setLineWidth(0.3);
    doc.line(x + 4, y + 28, x + boxW - 4, y + 28);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    ink(NAVY);
    doc.text(pdfSafe(box.name) || "-", x + 4, y + 34);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(MUTED);
    if (box.when) doc.text(box.when, x + 4, y + 39);
  });
  y += boxH;

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    if (demo) {
      doc.saveGraphicsState();
      doc.setGState(doc.GState({ opacity: 0.16 }));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(26);
      ink(NAVY);
      doc.text("DEMO - NOT FOR ISSUE", 105, 160, { align: "center", angle: 32 });
      doc.restoreGraphicsState();
    }
    draw(GOLD);
    doc.setLineWidth(0.4);
    doc.line(MARGIN, 284, 210 - MARGIN, 284);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(MUTED);
    doc.text(pdfSafe(branding.companyName) || "Slam Witness", MARGIN, 289);
    doc.text("Uncontrolled when printed", 105, 289, { align: "center" });
    doc.text(`Page ${page} of ${pages}`, 210 - MARGIN, 289, { align: "right" });
  }

  const raw = new Uint8Array(doc.output("arraybuffer"));
  const branded = brandProducer(raw);
  const copy = new ArrayBuffer(branded.byteLength);
  new Uint8Array(copy).set(branded);
  return new Blob([copy], { type: "application/pdf" });
}

export function reportFilename(inspection: Inspection, project: Project): string {
  return `Slam-Witness-${inspection.reportNumber}-${project.code}.pdf`;
}
