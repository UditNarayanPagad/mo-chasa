import { ApiError } from "./session";

// Re-encode in the browser to shrink phone pictures and discard embedded GPS/EXIF data.
export async function uploadProduct(file: File): Promise<string> {
  if (!["image/jpeg", "image/webp", "image/png"].includes(file.type))
    throw new ApiError(415);
  if (file.size > 10 * 1024 * 1024) throw new ApiError(413);
  const source = await createImageBitmap(file).catch(() => null);
  if (!source) throw new ApiError(415);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1024 / Math.max(source.width, source.height));
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  const encode = (quality: number) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
  let photo = await encode(0.83);
  if (photo && photo.size > 524288) photo = await encode(0.62);
  if (!photo || photo.size > 524288) throw new ApiError(413);
  const res = await fetch("/api/image", {
    method: "POST",
    body: photo,
    headers: { "x-mo": "1", "content-type": "image/jpeg" },
    credentials: "same-origin",
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw new ApiError(res.status);
  return (await res.json()).photo;
}
