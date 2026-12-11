import "server-only";

import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ensurePdfWorker } from "@/data/pdf-text";

// Render only the requested physical page. Never hand a storage credential to a client.
export async function renderLibraryPage(bytes: Uint8Array, number: number) {
  await ensurePdfWorker();
  const task = getDocument({
    data: new Uint8Array(bytes), isEvalSupported: false,
    maxImageSize: 24_000_000, stopAtErrors: true,
  });
  try {
    const pdf = await task.promise;
    if (number > pdf.numPages) return null;
    const page = await pdf.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const longest = Math.max(size.width, size.height);
    if (!Number.isFinite(longest) || longest <= 0) return null;
    const viewport = page.getViewport({ scale: 1800 / longest });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const canvasContext = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    await page.render({ canvasContext, viewport }).promise;
    const jpeg = await canvas.encode("jpeg", 88);
    if (jpeg.length > 2_500_000) throw new Error("Page exceeds image limit");
    return { pages: pdf.numPages, data: jpeg.toString("base64") };
  } finally {
    await task.destroy();
  }
}
