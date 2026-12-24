import { parseReportText } from "@/lib/email-marketing/workbench/report-parser";
export async function readReport(
  file: File,
  progress: (message: string) => void,
) {
  const base = "/email-report-assets";
  let worker:
    | Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>>
    | undefined;
  async function ocr(image: File | HTMLCanvasElement) {
    if (!worker) {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("eng", 1, {
        workerPath: base + "/worker.min.js",
        corePath: base,
        langPath: base,
        workerBlobURL: false,
        logger: (m) =>
          progress(`${m.status} · ${Math.round(m.progress * 100)}%`),
      });
    }
    return (await worker.recognize(image)).data.text;
  }
  let text = "",
    preview = "";
  try {
    if (file.type === "application/pdf") {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = base + "/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        useSystemFonts: true,
      });
      try {
        const pdf = await task.promise;
        if (pdf.numPages > 10)
          throw Error("Please upload a report of 10 pages or fewer");
        for (let n = 1; n <= pdf.numPages; n++) {
          progress(`Reading PDF page ${n} of ${pdf.numPages}`);
          const page = await pdf.getPage(n),
            content = await page.getTextContent();
          let pageText = content.items
            .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : ""))
            .join("");
          if (n === 1 || pageText.trim().length < 40) {
            const raw = page.getViewport({ scale: 1 });
            const scale = Math.min(2, 2500 / Math.max(raw.width, raw.height));
            const viewport = page.getViewport({ scale }),
              canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            await page.render({ canvas, viewport }).promise;
            if (n === 1) preview = canvas.toDataURL("image/png");
            if (pageText.trim().length < 40) pageText = await ocr(canvas);
          }
          text += "\n" + pageText;
        }
      } finally {
        await task.destroy();
      }
    } else {
      const bitmap = await createImageBitmap(file);
      const pixels = bitmap.width * bitmap.height;
      bitmap.close();
      if (pixels > 20_000_000)
        throw Error("Use an image smaller than 20 megapixels");
      text = await ocr(file);
    }
    return { ...parseReportText(text), text, preview };
  } finally {
    if (worker) await worker.terminate();
  }
}
