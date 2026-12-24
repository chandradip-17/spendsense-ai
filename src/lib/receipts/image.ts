async function draw(file: Blob, longest: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency, so clear areas would otherwise turn black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export async function makeThumbnail(file: Blob): Promise<string | null> {
  try {
    const url = (await draw(file, 320)).toDataURL("image/jpeg", 0.7);
    return url.length < 200_000 ? url : null;
  } catch {
    return null;
  }
}

/** A readable copy small enough to store. Drawing it again also drops the photo's location data. */
export async function shrinkReceipt(file: Blob): Promise<Blob> {
  const canvas = await draw(file, 1600);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image"))), "image/jpeg", 0.8));
}
