"use client";

export interface OcrResult {
  text: string;
  confidence: number;
}

const TIMEOUT_MS = 30_000;

export const loadOcr = () => import("tesseract.js");

/**
 * On-device OCR. The worker, WASM core and language data are served from this
 * app (`/tesseract`), so images never leave the browser and no CDN is needed.
 */
export async function recognize(
  image: Blob,
  onProgress: (fraction: number) => void,
): Promise<OcrResult> {
  const { createWorker, OEM } = await loadOcr();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const workerPromise = createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: "/tesseract/worker.min.js",
    corePath: "/tesseract/core",
    langPath: "/tesseract/lang",
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === "recognizing text") onProgress(0.2 + m.progress * 0.8);
    },
    errorHandler: () => {},
  });
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Text recognition took too long.")), TIMEOUT_MS);
    });
    const worker = await Promise.race([workerPromise, timeout]);
    onProgress(0.2);
    const { data } = await Promise.race([worker.recognize(image), timeout]);
    return { text: data.text, confidence: data.confidence / 100 };
  } finally {
    clearTimeout(timer);
    void workerPromise.then((w) => w.terminate()).catch(() => {});
  }
}
