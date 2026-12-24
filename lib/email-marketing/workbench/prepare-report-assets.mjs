import { createRequire } from "node:module";
import { mkdir, copyFile, readdir } from "node:fs/promises";
import path from "node:path";
const require = createRequire(import.meta.url),
  dest = path.resolve("public/email-report-assets");
await mkdir(dest, { recursive: true });
const root = (name) => path.dirname(require.resolve(name + "/package.json"));
await copyFile(
  path.join(root("tesseract.js"), "dist/worker.min.js"),
  path.join(dest, "worker.min.js"),
);
const core = path.dirname(
  createRequire(path.join(root("tesseract.js"), "package.json")).resolve(
    "tesseract.js-core/package.json",
  ),
);
for (const f of await readdir(core))
  if (/\.(?:js|wasm)$/.test(f))
    await copyFile(path.join(core, f), path.join(dest, f));
await copyFile(
  path.join(
    root("@tesseract.js-data/eng"),
    "4.0.0_best_int/eng.traineddata.gz",
  ),
  path.join(dest, "eng.traineddata.gz"),
);
await copyFile(
  path.join(root("pdfjs-dist"), "build/pdf.worker.min.mjs"),
  path.join(dest, "pdf.worker.min.mjs"),
);
console.log("Prepared self-hosted email report readers");
