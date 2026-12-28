/** Opens a PDF in the browser with the PDF.js that comes with the system. The file never leaves this computer. */
import { readPage } from "./pdf-page.mjs?v=0.1.6";

let library = null;
async function pdfjs() {
  if ( library ) return library;
  const vendor = new URL("../../vendor/pdfjs/", import.meta.url), js = await import(new URL("pdf.min.mjs", vendor).href);
  js.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", vendor).href;
  return (library = js);
}

/** @returns {Promise<{ total: number, page: Function, picture: Function, close: Function }>} */
export async function openPdf(file) {
  const js = await pdfjs(), wasmUrl = new URL("../../vendor/pdfjs/wasm/", import.meta.url).href;
  const task = js.getDocument({ data: new Uint8Array(await file.arrayBuffer()), fontExtraProperties: true, isEvalSupported: false, enableXfa: false, wasmUrl, verbosity: 0 });
  let pdf;
  try { pdf = await task.promise; }
  catch ( err ) {
    await task.destroy();
    throw Object.assign(new Error(err.message), { code: err.name === "PasswordException" ? "password" : "broken" });
  }
  const { info } = await pdf.getMetadata().catch(() => ({}));
  return {
    total: pdf.numPages,
    /** The title written inside the file, if any. */
    title: info?.Title ?? "",
    async page(n) {
      const page = await pdf.getPage(n);
      try { return await readPage(js, page); }
      finally { page.cleanup(); }
    },
    /** The page as a picture, for pages that are scans. */
    async picture(n, width = 2550) {
      const page = await pdf.getPage(n), scale = width / page.getViewport({ scale: 1 }).width, viewport = page.getViewport({ scale }), canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#fff" }).promise;
      page.cleanup();
      return canvas;
    },
    close: () => task.destroy()
  };
}

/** Too little text for a printed page: a scan, or a full-page picture. */
export const isPicture = page => page.runs.reduce((n, r) => n + r.t.replace(/\s/g, "").length, 0) < 25;

/** "1-10, 15" as page numbers; empty for all. */
export function pageList(text, total) {
  const out = new Set();
  for ( const m of String(text ?? "").matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g) ) for ( let n = Number(m[1]); n <= Math.min(total, Number(m[2] ?? m[1])); n++ ) if ( n > 0 ) out.add(n);
  return out.size ? [...out].sort((a, b) => a - b) : Array.from({ length: total }, (_, i) => i + 1);
}
