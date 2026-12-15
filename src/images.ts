const MAX_EDGE = 1600;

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
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This photo could not be read. Try another one.");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.72);
  });
  if (!blob) throw new Error("This photo could not be stored. Try another one.");
  return blob;
}

export async function samplePhoto(): Promise<Blob> {
  const response = await fetch("/samples/weld-toe.jpg");
  if (!response.ok) throw new Error("The sample photo is not available.");
  return compressImage(await response.blob());
}
