/** Turns one page of an open PDF into plain runs of text. Works with any PDF.js, so it can be tried outside Foundry too. */

const bare = text => text.replace(/\s+/g, "");
const round = n => Math.round(n * 10) / 10;

/** Headings are set letter by letter ("E M P  B O W"). True when that is how a run arrived. */
function isSpread(text) {
  const parts = text.trim().split(/\s+/);
  return parts.length > 1 && parts.filter(p => p.length === 1).length / parts.length > .6;
}

/** The characters as the page draws them, with only the spaces that were typed. */
function drawnText(js, ops) {
  let drawn = "";
  ops.fnArray.forEach((fn, i) => {
    if ( ![js.OPS.showText, js.OPS.showSpacedText].includes(fn) ) return;
    for ( const glyph of ops.argsArray[i][0] ?? [] ) if ( typeof glyph?.unicode === "string" ) drawn += glyph.unicode;
    drawn += "\n";
  });
  return drawn;
}

/** Finds a spread-out heading in what was drawn and gives it its word spaces back. */
function tightener(drawn) {
  let letters = "";
  const at = [];
  for ( let i = 0; i < drawn.length; i++ ) if ( /\S/.test(drawn[i]) ) { letters += drawn[i]; at.push(i); }
  return text => {
    const wanted = bare(text), found = letters.indexOf(wanted);
    return found < 0 ? wanted : drawn.slice(at[found], at[found + wanted.length - 1] + 1).replace(/\n/g, "").replace(/\s+/g, " ");
  };
}

/**
 * @param {object} js     the PDF.js library
 * @param {object} page   a page of an open PDF
 * @returns {Promise<{n: number, w: number, h: number, runs: object[], picture: number}>}  runs carry t(ext), x, y (baseline), w(idth), s(ize), f(ont) and a(ngle in degrees)
 */
export async function readPage(js, page) {
  const ops = await page.getOperatorList(), content = await page.getTextContent(), view = page.getViewport({ scale: 1 });
  const tighten = tightener(drawnText(js, ops)), fonts = {}, seen = new Set(), runs = [];
  const fontOf = id => {
    if ( !(id in fonts) ) { try { fonts[id] = (page.commonObjs.get(id)?.name ?? "").replace(/^.*\+/, ""); } catch { fonts[id] = ""; } }
    return fonts[id];
  };
  for ( const item of content.items ) {
    if ( !item.str?.trim() ) continue;
    const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
    const run = {
      t: isSpread(item.str) ? tighten(item.str) : item.str, x: round(x), y: round(y), w: round(item.width),
      s: round(Math.hypot(item.transform[2], item.transform[3])), f: fontOf(item.fontName), a: round(Math.atan2(item.transform[1], item.transform[0]) * -180 / Math.PI)
    };
    // Shadowed lettering is drawn twice in one place.
    const mark = `${run.t}|${Math.round(run.x)}|${Math.round(run.y)}`;
    if ( seen.has(mark) ) continue;
    seen.add(mark);
    runs.push(run);
  }
  // What was typed into the fields of a form, such as a character sheet, isn't part of the page's own text.
  for ( const a of await page.getAnnotations?.() ?? [] ) {
    const value = Array.isArray(a.fieldValue) ? a.fieldValue.join(", ") : a.fieldValue;
    if ( (a.subtype !== "Widget") || (typeof value !== "string") || !value.trim() || (a.checkBox || a.radioButton || a.pushButton) ) continue;
    const [x, bottom] = view.convertToViewportPoint(a.rect[0], a.rect[1]), [, top] = view.convertToViewportPoint(a.rect[2], a.rect[3]), lines = value.split(/\r?\n|\r/);
    const step = lines.length > 1 ? Math.min(14, (bottom - top) / lines.length) : 0;
    lines.forEach((t, i) => { if ( t.trim() ) runs.push({ t: t.trim(), x: round(x + 2), y: round(lines.length > 1 ? top + 11 + i * step : (bottom + top) / 2 + 3), w: round(Math.min(t.length * 4.5, a.rect[2] - a.rect[0])), s: 9, f: "Field", a: 0 }); });
  }
  return { n: page.pageNumber, w: view.width, h: view.height, runs };
}
