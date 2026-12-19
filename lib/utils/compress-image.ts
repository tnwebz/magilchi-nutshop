/**
 * Compresses and resizes any uploaded image file in the browser so it fits
 * within the target size range (~200–300 KB max) before uploading to Supabase Storage.
 * Zero external dependencies — uses native Canvas API.
 */
export async function compressImageToTarget(
  file: File,
  maxBytes = 290 * 1024, // ~290 KB ceiling (sweet spot 200–300 KB)
  minQuality = 0.45
): Promise<File> {
  // If already small enough (<= 300 KB), keep as-is
  if (file.size <= 300 * 1024 && file.type.startsWith("image/")) {
    return file;
  }

  const bitmap = await loadImage(file);
  let maxDim = 1600;
  let quality = 0.86;
  const outputType = "image/webp";

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  let bestBlob: Blob | null = null;

  for (let pass = 0; pass < 10; pass++) {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, outputType, quality);
    bestBlob = blob;

    if (blob.size <= maxBytes) {
      break;
    }

    // First reduce quality smoothly; if still too large, reduce dimensions
    if (quality > minQuality + 0.08) {
      quality = Math.max(minQuality, quality - 0.1);
    } else {
      maxDim = Math.max(480, Math.round(maxDim * 0.8));
      quality = 0.78;
    }
  }

  // Fallback to JPEG if WebP encoding isn't supported or produced empty blob
  const finalBlob = bestBlob && bestBlob.size > 0
    ? bestBlob
    : await canvasToBlob(canvas, "image/jpeg", 0.75);

  const ext = finalBlob.type === "image/webp" ? "webp" : "jpg";
  const baseName = file.name.replace(/\.[^/.]+$/, "") || "product";

  return new File([finalBlob], `${baseName}.${ext}`, {
    type: finalBlob.type,
    lastModified: Date.now(),
  });
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image file"));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to compress image"));
      },
      type,
      quality
    );
  });
}
