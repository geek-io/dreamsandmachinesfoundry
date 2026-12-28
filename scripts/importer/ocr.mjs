/** Reads scans and photos with the Tesseract that comes with the system. Everything runs in this browser; no picture is sent anywhere. */
import { cardRuns, cardSpots, digits, hasTable, nameBox, numberBoxes, pageFromOcr, placeCards, together, withName, withNumbers } from "./ocr-page.mjs?v=0.1.6";

const WIDTH = 2550;
/** Tesseract's ways of looking at a page: whole lines and columns, one block, or every scrap of text on its own. */
const LOOK = { page: "3", block: "6", word: "8", line: "7", scraps: "11" };

export async function openOcr() {
  const vendor = new URL("../../vendor/tesseract/", import.meta.url), { default: Tesseract } = await import(new URL("tesseract.esm.min.js", vendor).href);
  const worker = await Tesseract.createWorker("eng", 1, {
    workerPath: new URL("worker.min.js", vendor).href, corePath: new URL("tesseract-core-simd-lstm.wasm.js", vendor).href, langPath: vendor.href.replace(/\/$/, ""), gzip: true, cacheMethod: "none"
  });
  const look = async (canvas, mode, only = "") => {
    await worker.setParameters({ tessedit_pageseg_mode: LOOK[mode], tessedit_char_whitelist: only });
    return (await worker.recognize(canvas, {}, { blocks: true, text: false })).data.blocks ?? [];
  };
  return {
    /** @returns {Promise<object[]>}  one page, or two when the picture shows an open book */
    async read(source, n = 1) {
      const pages = [];
      for ( const canvas of halves(source) ) pages.push(await readOne(look, canvas, n + pages.length));
      return pages;
    },
    close: () => worker.terminate()
  };
}

async function readOne(look, canvas, n) {
  const small = scaled(canvas, 2 / 3), first = await look(canvas, "scraps"), blocks = together(first, await look(small, hasTable(first) ? "block" : "page"), 1.5);
  const page = pageFromOcr(blocks, { n, w: canvas.width, h: canvas.height }), cards = [];
  for ( const spot of cardSpots(blocks) ) {
    // Turn the card upright on a canvas of its own, large enough for its lettering.
    const zoom = Math.min(2, 1000 / spot.half), own = blank(spot.half * 2.3 * zoom, (spot.top + spot.bottom) * zoom), g = own.getContext("2d");
    g.scale(zoom, zoom);
    g.translate(spot.half * .16, spot.top);
    g.rotate(-spot.angle * Math.PI / 180);
    g.translate(-spot.x, -spot.y);
    g.drawImage(canvas, 0, 0);
    let runs = cardRuns(together(await look(own, "scraps"), await look(own, "page")));
    const title = nameBox(runs, spot.half * 2 * zoom);
    if ( title ) runs = withName(runs, title, await look(inked(own, title, 1 / zoom), "block"));
    const boxes = numberBoxes(runs), values = [];
    for ( const b of boxes ) {
      const cell = inked(own, b, .5 * 2 / zoom);
      let value = "";
      for ( const mode of ["block", "word", "line"] ) if ( !value ) value = digits(await look(cell, mode, "0123456789")).slice(0, 2);
      values.push(value);
    }
    runs = withNumbers(runs, boxes, values);
    cards.push({ spot, runs, zoom, unread: values.some(v => !v) });
  }
  return cards.length ? placeCards(page, cards, page.w / canvas.width) : page;
}

function blank(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const g = canvas.getContext("2d");
  g.fillStyle = "#f4f4f4";
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}
/** Only the darkest strokes of a box: its number, without the coloured frame around it. */
function inked(source, { x, y, w, h }, by) {
  const cell = blank(w * by + 60, h * by + 60), g = cell.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.drawImage(source, x, y, w, h, 30, 30, w * by, h * by);
  const image = g.getImageData(0, 0, cell.width, cell.height), d = image.data, light = i => (d[i] * .3) + (d[i + 1] * .59) + (d[i + 2] * .11);
  let dark = 255;
  for ( let i = 0; i < d.length; i += 4 ) dark = Math.min(dark, light(i));
  let left = cell.width, right = 0, top = cell.height, bottom = 0;
  for ( let i = 0; i < d.length; i += 4 ) {
    const ink = light(i) < Math.min(dark + 38, 110), px = (i / 4) % cell.width, py = Math.floor(i / 4 / cell.width);
    d[i] = d[i + 1] = d[i + 2] = ink ? 0 : 255;
    if ( ink ) { left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py); }
  }
  g.putImageData(image, 0, 0);
  if ( right <= left ) return cell;
  // A lone sign is recognised best with little empty space around it.
  const close = blank(right - left + 70, bottom - top + 70);
  close.getContext("2d").drawImage(cell, left - 35, top - 35, close.width, close.height, 0, 0, close.width, close.height);
  return close;
}
function scaled(source, by) {
  const canvas = blank(source.width * by, source.height * by), g = canvas.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A picture wider than it is high shows two pages side by side. Every page comes to the width the reading works best at. */
function halves(source) {
  const spread = source.width > source.height * 1.15, w = spread ? source.width / 2 : source.width;
  return Array.from({ length: spread ? 2 : 1 }, (_, i) => {
    const canvas = blank(WIDTH, source.height * WIDTH / w), g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(source, i * w, 0, w, source.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  });
}

/** An image file, turned the way the camera held it. */
export async function pictureOf(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }), canvas = blank(bitmap.width, bitmap.height);
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}
