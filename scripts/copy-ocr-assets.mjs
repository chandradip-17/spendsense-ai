// Copies the OCR worker, WASM core and English language data into /public so
// receipt scanning works without a CDN. Runs before `dev` and `build`.
import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const out = join(root, "public", "tesseract");

const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
  ...["lstm", "simd-lstm", "relaxedsimd-lstm"].map((v) => [
    `tesseract.js-core/tesseract-core-${v}.wasm.js`,
    `core/tesseract-core-${v}.wasm.js`,
  ]),
];

const size = (path) => stat(path).then((s) => s.size, () => -1);

try {
  for (const [from, to] of files) {
    const source = join(modules, from);
    const target = join(out, to);
    if ((await size(source)) === (await size(target))) continue;
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
  }
} catch (error) {
  console.warn(`[ocr] Could not copy OCR assets: ${error.message}. The scanner will fall back to manual entry.`);
}
