export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadText(text: string, filename: string): void {
  downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), filename);
}

export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: blob.type || "application/pdf" });
  const payload = { files: [file], title, text: title };
  const canShare = typeof navigator.share === "function"
    && typeof navigator.canShare === "function"
    && navigator.canShare(payload);
  if (!canShare) {
    downloadBlob(blob, filename);
    return "downloaded";
  }
  try {
    await navigator.share(payload);
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    throw error;
  }
}
