const MAX_EDGE = 1600;
const MAX_BYTES = 1_100_000;

async function renderJpeg(bitmap: ImageBitmap, edge: number, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function compressImage(file: Blob): Promise<Blob> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("That photo is too large. Use one under 20 MB.");
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Choose a photo.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo could not be read. Try another one.");
  }
  let edge = MAX_EDGE;
  let quality = 0.72;
  let blob = await renderJpeg(bitmap, edge, quality);
  while (blob && blob.size > MAX_BYTES && (quality > 0.46 || edge > 800)) {
    if (quality > 0.46) quality -= 0.1;
    else edge = Math.round(edge * 0.8);
    blob = await renderJpeg(bitmap, edge, quality);
  }
  bitmap.close();
  if (!blob) throw new Error("This photo could not be stored. Try another one.");
  if (blob.size > 1_300_000) throw new Error("That photo is still too large after compressing. Try another one.");
  return blob;
}

export async function samplePhoto(): Promise<Blob> {
  const response = await fetch("/samples/weld-toe.jpg");
  if (!response.ok) throw new Error("The sample photo is not available.");
  return compressImage(await response.blob());
}
