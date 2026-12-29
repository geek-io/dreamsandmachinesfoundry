/** Turns what the text recognition saw on a picture into a page like the ones PDF.js gives. Free of Foundry. */
import { readCards } from "./cards.mjs?v=0.1.9";

const LABELS = "PERSONAL THREAT|PERSONAL|DEFEAT|MIGHT|QUICKNESS|INSIGHT|RESOLVE|MOVE|FIGHT|SNEAK|TALK|OPERATE|STUDY|SURVIVE|SPECIAL ABILITIES|SPECIAL|WEAPONS|ACTIONS|DEFAULT|TRUTHS|SPEED|PASSENGERS|COVER|SCALE|PROTECTION|QUALITIES|TECH LEVEL|COIN|RARITY";
const LABEL = new RegExp(`^(${LABELS})[:.]?$`);

const ATTRIBUTES = ["MIGHT", "QUICKNESS", "INSIGHT", "RESOLVE"];
const wordsOf = blocks => (blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words.map(w => ({ ...w, line: l })))));
/** Art is full of shapes that look like letters. A word counts when it was read with some certainty and looks like one. */
function sound(w) {
  const t = w.text.trim(), sure = w.confidence;
  if ( /^[•·*«e]$/.test(t) && (w === w.line.words[0]) && (w.line.words.length > 2) ) return sure > 25;
  if ( !/[\p{L}\d]/u.test(t) ) return /^[-–—|]$/.test(t) ? sure > 80 : false;
  if ( /^\d[,.]?$/.test(t) ) return sure > 50;
  if ( t.length === 1 ) return sure > (/[AaI]/.test(t) ? 55 : 88);
  if ( /[^\p{L}\d\s.,;:!?'’"“”()\/&+%\[\]–—-]/u.test(t) ) return sure > 85;
  return sure > (t.length === 2 ? 65 : 48);
}
const tilt = l => (l.baseline && (l.baseline.x1 - l.baseline.x0 > 40)) ? Math.atan2(l.baseline.y1 - l.baseline.y0, l.baseline.x1 - l.baseline.x0) * 180 / Math.PI : 0;

/**
 * Where the lettered cards are: every card has WEAPONS and ACTIONS side by side, and the line between them gives its place, its tilt and its size.
 * @returns {object[]} { x, y: the word WEAPONS, half: the width of half a card, angle: degrees, top, bottom }
 */
export function cardSpots(blocks) {
  const words = wordsOf(blocks).filter(w => w.confidence > 35).map(w => ({ t: w.text.trim().toUpperCase().replace(/[^A-Z]/g, ""), x: w.bbox.x0, y: w.bbox.y0, h: w.bbox.y1 - w.bbox.y0 }));
  const spots = [];
  for ( const a of words.filter(w => w.t === "WEAPONS") ) {
    const b = words.filter(w => (w.t === "ACTIONS") && (w.x > a.x + a.h * 6) && (w.x < a.x + a.h * 28) && (Math.abs(w.y - a.y) < (w.x - a.x) * .16)).sort((p, q) => p.x - q.x)[0];
    if ( !b ) continue;
    const half = Math.hypot(b.x - a.x, b.y - a.y), major = false;
    spots.push({ x: a.x, y: a.y, half, angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, top: half * .85, bottom: half * 2.7, major });
  }
  // The card of a major foe has neither; there the four Attributes stand in a row, each a quarter of the card wide.
  for ( const a of words.filter(w => ATTRIBUTES.includes(w.t)) ) {
    if ( spots.some(s => s.major && s.own.includes(a)) ) continue;
    const row = words.filter(w => ATTRIBUTES.includes(w.t) && (Math.abs(w.y - a.y) < Math.abs(w.x - a.x) * .16 + 2)).sort((p, q) => p.x - q.x), first = row[0], last = row.at(-1), steps = ATTRIBUTES.indexOf(last.t) - ATTRIBUTES.indexOf(first.t);
    if ( (row.length < 2) || (steps < 1) ) continue;
    const dx = (last.x - first.x) / steps, dy = (last.y - first.y) / steps, i = ATTRIBUTES.indexOf(first.t), half = 2 * Math.hypot(dx, dy);
    if ( spots.some(s => !s.major && (Math.abs(s.x - first.x) < s.half) && (s.y > first.y) && (s.y - first.y < s.half * 2)) ) continue;
    spots.push({ x: first.x - i * dx, y: first.y - i * dy, half, angle: Math.atan2(dy, dx) * 180 / Math.PI, top: half * .98, bottom: half * 2.05, major: true, own: row });
  }
  // A card ends where the next one below it begins.
  for ( const s of spots ) for ( const o of spots ) if ( (o !== s) && (o.y > s.y) && (Math.abs(o.x - s.x) < s.half) ) s.bottom = Math.min(s.bottom, o.y - o.top - s.y);
  return spots;
}

/**
 * Two ways of looking at a page miss different things: one sees every cell of a table on its own, the other reads whole lines and with them
 * single numbers and lettering on a coloured ground. What only the second one saw is added to the first.
 */
export function together(blocks, others, scale = 1) {
  const mine = wordsOf(blocks), sure = mine.filter(w => (w.confidence > 40) && sound(w)), lines = new Map();
  for ( const w of wordsOf(others) ) {
    const t = w.text.trim(), one = /^[\d–-]{1,5}\+?$/.test(t);
    if ( w.confidence < (one ? 60 : 72) || (!one && !/[\p{L}]{2}/u.test(t)) || !sound(w) ) continue;
    const grow = b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * scale])), b = grow(w.bbox);
    const same = sure.filter(h => (h.bbox.x0 < b.x1) && (h.bbox.x1 > b.x0) && (h.bbox.y0 < b.y1) && (h.bbox.y1 > b.y0));
    if ( same.length ) {
      // "OMMUNICATOR": the longer reading of one word wins.
      const h = same[0], less = h.text.trim();
      if ( (same.length === 1) && (t.length > less.length) && (t.length < less.length + 4) && (less.length > 3) && t.includes(less) ) { h.text = t; h.bbox = { ...h.bbox, x0: Math.min(h.bbox.x0, b.x0), x1: Math.max(h.bbox.x1, b.x1) }; }
      continue;
    }
    if ( !lines.has(w.line) ) lines.set(w.line, []);
    lines.get(w.line).push({ text: w.text, confidence: w.confidence, bbox: b });
  }
  const more = [...lines].map(([l, words]) => {
    const y1 = Math.max(...words.map(w => w.bbox.y1)), low = l.baseline ? l.baseline.y0 * scale : y1;
    return { words, bbox: words[0].bbox, baseline: { x0: words[0].bbox.x0, x1: words.at(-1).bbox.x1, y0: Math.abs(low - y1) < 14 ? low : y1, y1: Math.abs(low - y1) < 14 ? low : y1 }, rowAttributes: { rowHeight: Math.min((l.rowAttributes?.rowHeight ?? 99) * scale, Math.max(...words.map(w => w.bbox.y1 - w.bbox.y0)) * 1.35) } };
  });
  return more.length ? [...blocks, { paragraphs: [{ lines: more }] }] : blocks;
}

const HEADER = /^(NAME|RARITY|DAMAGE|QUALITIES|D20|TYPE|COIN|CATEGORY|DESCRIPTION|ITEM|COST|TECH ?LEVEL|TECH|QUEST SEED|REWARD|PROTECTION)$/i;
const phrase = new RegExp("NAME|RARITY|DAMAGE|QUALITIES|D20|TYPE|COIN|CATEGORY|DESCRIPTION|ITEM|COST|TECH ?LEVEL|TECH|QUEST SEED|REWARD|PROTECTION", "g");
/** Cells that stand close together are read as one line. The header of the table says where each begins. */
function columned(runs) {
  const cut = (r, at) => {
    const from = r.words[at][1], [a, b] = [r.words.slice(0, at), r.words.slice(at)], piece = (words, x) => ({ ...r, words, t: words.map(w => w[0]).join(" "), x, w: words.at(-1)[2] - x });
    return [piece(a, r.x), piece(b, from)];
  };
  let out = [];
  for ( let r of runs ) {
    // "TECH LEVEL TYPE" is two headers.
    const names = r.t === r.t.toUpperCase() ? r.t.match(phrase) : null;
    if ( (names?.length > 1) && (names.join("").replace(/ /g, "").length === r.t.replace(/\W/g, "").length) ) for ( const name of names.slice(0, -1) ) {
      const n = name.split(" ").length;
      if ( r.words.length > n ) { const [a, b] = cut(r, n); out.push(a); r = b; }
    }
    out.push(r);
  }
  // A column of rolls ("1-6", "7-13") whose own header was not read.
  const rolls = out.filter(r => /^\d{1,2}\s*[-–]\s*\d{1,2}$/.test(r.t)), first = rolls.find(r => /^1\s*[-–]/.test(r.t));
  if ( first && rolls.some(r => (r !== first) && (Math.abs(r.x - first.x) < 14) && (r.y > first.y)) && !out.some(r => /^D20$/i.test(r.t)) ) {
    const beside = out.filter(r => (r.x > first.x) && (r.y < first.y) && (first.y - r.y < 45) && /-Bold$/.test(r.f)).sort((a, b) => b.y - a.y)[0];
    if ( beside ) out.splice(out.indexOf(beside), 0, { ...beside, t: "D20", x: first.x, w: 18, words: [["D20", first.x, first.x + 18]] });
  }
  const heads = out.filter(r => HEADER.test(r.t) && (r.t === r.t.toUpperCase()));
  for ( const h of heads ) {
    const row = heads.filter(o => Math.abs(o.y - h.y) < 6).sort((a, b) => a.x - b.x);
    if ( ((row.length < 3) && !row.some(c => c.t === "D20")) || (row[0] !== h) ) continue;
    for ( const c of row ) c.s = 10;
    for ( const r of out ) if ( (r.y > h.y + 6) && !/-Bold$/.test(r.f) ) r.s = 10.5;
    out = out.flatMap(r => {
      if ( (r.y < h.y + 6) || row.includes(r) || !r.words ) return [r];
      const done = [];
      for ( const c of row.slice(1) ) {
        const at = r.words.findIndex((w, i) => i && (Math.abs(w[1] - c.x) < 12) && (w[1] - r.words[i - 1][2] > 4));
        if ( at > 0 ) { const [a, b] = cut(r, at); done.push(a); r = b; }
      }
      return [...done, r];
    });
  }
  return out;
}

/** Reading order: bands of the page's full width, and the two columns between them one after the other. */
function ordered(runs, width) {
  const at = r => r.y - r.s * .5, rows = list => {
    const out = [];
    for ( const r of [...list].sort((a, b) => at(a) - at(b)) ) (out.at(-1) && (Math.abs(at(out.at(-1)[0]) - at(r)) < 5)) ? out.at(-1).push(r) : out.push([r]);
    return out.flatMap(row => row.sort((a, b) => a.x - b.x));
  };
  const long = runs.filter(r => r.w > 40);
  let best = null;
  for ( let g = width * .36; g < width * .7; g += 4 ) {
    const cross = long.filter(r => (r.x < g - 3) && (r.x + r.w > g + 3)), left = long.filter(r => r.x + r.w <= g + 3).length, right = long.length - cross.length - left;
    const score = cross.length * 2 - Math.min(left, right);
    if ( (Math.min(left, right) > 3) && (!best || (score < best.score)) ) best = { g, score, cross };
  }
  // A table keeps its rows; it is recognised by its header.
  for ( const r of runs ) if ( HEADER.test(r.t.replace(/^[\[({I|]+(?=[a-z])/i, "")) && runs.some(o => (o !== r) && (Math.abs(o.y - r.y) < 5) && HEADER.test(o.t) && (o.t === o.t.toUpperCase())) ) { r.t = r.t.replace(/^[\[({|]+/, "").toUpperCase(); r.f = "Ocr-Bold"; if ( r.s === 10.5 ) r.s = 10; }
  const heads = runs.filter(r => HEADER.test(r.t) && (r.t === r.t.toUpperCase()));
  const wide = heads.some(h => heads.filter(o => Math.abs(o.y - h.y) < 6).length >= 3 && Math.max(...heads.filter(o => Math.abs(o.y - h.y) < 6).map(o => o.x)) - h.x > width * .4);
  if ( !best || wide || (best.cross.length > long.length * .3) ) return rows(runs);
  const out = [], bands = rows(best.cross).map(r => r.y);
  let from = -1;
  const between = (a, b) => runs.filter(r => !best.cross.includes(r) && (r.y > a) && (r.y <= b));
  const columns = list => [...rows(list.filter(r => r.x + r.w / 2 <= best.g)), ...rows(list.filter(r => r.x + r.w / 2 > best.g))];
  for ( const y of bands ) { out.push(...columns(between(from, y - 6)), ...best.cross.filter(r => (r.y === y) && !out.includes(r))); from = y - 6; }
  out.push(...columns(between(from, Infinity)));
  return out;
}

/**
 * @param {object[]} blocks  Tesseract's blocks
 * @param {object} size      { w: pixels, h: pixels, points: width of the page in points }
 */
export function pageFromOcr(blocks, { n = 1, w, h, points = 612, raw = false } = {}) {
  const k = points / w, runs = [], lines = new Map();
  for ( const word of wordsOf(blocks) ) if ( sound(word) ) { if ( !lines.has(word.line) ) lines.set(word.line, []); lines.get(word.line).push(word); }
  for ( const [line, words] of lines ) {
    words.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const height = line.rowAttributes?.rowHeight ?? (line.bbox.y1 - line.bbox.y0), slope = Math.tan(tilt(line) * Math.PI / 180);
    let run = null;
    for ( const word of words ) {
      const t = word.text.trim().replace(/[|]/g, "I"), b = word.bbox, gap = run ? b.x0 - run.x1 : 0;
      if ( run && (gap < Math.max(14, height * .85)) ) { run.t += ` ${t}`; run.words.push([t, b.x0, b.x1]); run.x1 = b.x1; run.y0.push(b.y0); run.y1.push(b.y1); }
      else runs.push(run = { t, words: [[t, b.x0, b.x1]], x0: b.x0, x1: b.x1, y0: [b.y0], y1: [b.y1], base: line.baseline ? line.baseline.y0 + (b.x0 - line.baseline.x0) * slope : b.y1, height });
    }
  }
  const page = { n, w: points, h: h * k, photo: true, runs: runs.map(r => {
    let t = r.t.replace(/^[•·*«]\s+|^e (?=[A-Z])/, "• ").replace(/(\w)’(\w)/g, "$1’$2");
    // "Asmall" and "ACovert": the first word of a line lost its space.
    t = t.replace(/^A(?=(?:[a-z]{4,}|[A-Z][a-z]{3,}) )/, m => /^A(?:rchi|lthou|lway|fter|gain|long|bout|cross|round|ction|rmor|ttack|toma|mong|nother|ncient|lso|bility|ccord|ccess|ppear|nyone|lready|dvanc|rche|ttrib|dditi)/.test(t) ? m : "A ");
    if ( /^\d\)$/.test(t) ) t = `(${t}`;
    const tall = middle(r.y1.map((y, i) => y - r.y0[i])), caps = /[A-Z]{2}/.test(t) && (t === t.toUpperCase());
    return { t, x: r.x0 * k, y: r.base * k, w: (r.x1 - r.x0) * k, s: (caps ? tall / .72 : Math.min(r.height * 1.04, tall * 1.35)) * k, f: caps ? "Ocr-Bold" : "Ocr-Regular", a: 0 };
  }) };
  if ( raw ) return page;
  runs.forEach((r, i) => { page.runs[i].words = r.words.map(([t, a, b]) => [t, a * k, b * k]); });
  // Most of a page is set in one size; small differences come from the reading, not from the type.
  const sizes = page.runs.filter(r => !/-Bold$/.test(r.f) && (r.t.length > 20)).map(r => r.s), body = sizes.length ? middle(sizes) : 10.5;
  for ( const r of page.runs ) {
    // Whatever the picture's scale, the running text of these books is 10.5 points.
    r.s *= 10.5 / body;
    if ( Math.abs(r.s - 10.5) < 1.3 ) r.s = /-Bold$/.test(r.f) ? 10 : 10.5;
    r.s = Math.round(r.s * 10) / 10;
    for ( const key of ["x", "y", "w"] ) r[key] = Math.round(r[key] * 10) / 10;
  }
  page.runs = ordered(columned(page.runs), points).map(({ words, ...r }) => r);
  return page;
}
const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** A hand-lettered 1 with its long upstroke is read as a 4. It is much narrower than one. */
function ones(word) {
  const symbols = word.symbols ?? [];
  if ( !/4/.test(word.text) || (symbols.length !== word.text.trim().length) ) return word;
  return { ...word, text: symbols.map(s => (s.text === "4") && ((s.bbox.x1 - s.bbox.x0) / (s.bbox.y1 - s.bbox.y0) < .66) ? "1" : s.text).join("") };
}
const inCard = blocks => (blocks ?? []).map(b => ({ ...b, paragraphs: b.paragraphs.map(p => ({ ...p, lines: p.lines.map(l => ({ ...l, words: l.words.map(ones) })) })) }));

/** The numbers of a straightened card, from a reading that looked for digits alone. */
export const digits = blocks => wordsOf(inCard(blocks)).map(w => w.text).join("").replace(/\D/g, "");

/** A straightened card as runs; its own small coordinates, in pixels of the picture it was read from. */
export function cardRuns(blocks) {
  const page = pageFromOcr(inCard(blocks), { w: 1000, h: 1000, points: 1000, raw: true });
  return page.runs.filter(r => /[\p{L}\d]/u.test(r.t)).flatMap(split).map(r => ({ ...r, t: r.t.replace(/^(SPECIAL ABILITIES|WEAPONS|ACTIONS|DEFAULT)[:.;]$/, "$1") }));
}

/** Does the page hold a table with a printed header? */
export function hasTable(blocks) {
  const heads = wordsOf(blocks).filter(w => HEADER.test(w.text.trim()) && (w.text === w.text.toUpperCase()));
  return heads.some(h => heads.filter(o => Math.abs(o.bbox.y0 - h.bbox.y0) < 25).length > 2);
}

/** The strip with the name, above the first labels of a straightened card. */
export function nameBox(runs, wide) {
  const labels = runs.filter(r => LABEL.test(r.t.replace(/\W+$/, "")));
  if ( !labels.length ) return null;
  const y = Math.min(...labels.map(r => r.y - r.s * .72)), h = wide * .115;
  return { x: wide * .06, y: Math.max(0, y - h), w: wide * .86, h: Math.min(h, y) - 10 };
}
export function withName(runs, box, blocks) {
  const words = wordsOf(inCard(blocks)).filter(w => (w.confidence > 12) && /[A-Z\d]{2}/.test(w.text)).map(w => w.text.replace(/[^\p{L}\d'’().,&-]/gu, "")), name = words.join(" ").trim();
  const below = runs.filter(r => r.y > box.y + box.h);
  if ( /[A-Z]{3}/.test(name) ) below.push({ t: name.toUpperCase(), x: box.x + 100, y: box.y + box.h * .6, w: 300, s: 40, f: "Ocr-Bold", a: 0 });
  return below;
}

/** The boxes for numbers on a card: { label, x, y, w, h }. A plain foe has two under its truth and two under DEFAULT. */
export function numberBoxes(runs) {
  const find = t => runs.find(r => r.t.replace(/\W+$/, "") === t), weapons = find("WEAPONS"), actions = find("ACTIONS"), normal = find("DEFAULT"), out = [];
  if ( weapons && actions && normal ) {
    const half = actions.x - weapons.x;
    const y = normal.y + 6, h = weapons.y - weapons.s - y - 4;
    if ( h > 20 ) for ( let i = 0; i < 4; i++ ) out.push({ label: i < 2 ? "TRUTH" : "DEFAULT", x: weapons.x - 10 + i * half / 2 + 14, y, w: half / 2 - 28, h });
    return out;
  }
  const threat = runs.find(r => /^PERSONAL/.test(r.t));
  if ( threat ) out.push({ label: "PERSONAL", x: threat.x - 10, y: threat.y + 10, w: threat.w + 40, h: threat.w * .5 });
  const rows = [["MIGHT", "QUICKNESS", "INSIGHT", "RESOLVE"], ["MOVE", "FIGHT", "SNEAK", "TALK", "OPERATE", "STUDY", "SURVIVE"]].map(names => {
    const seen = names.map(t => find(t)), have = seen.map((l, i) => l && [l, i]).filter(Boolean);
    if ( have.length < 2 ) return have.map(h => h[0]);
    // The labels stand at even steps, so one that was not read still has its place.
    const [a, i] = have[0], [b, j] = have.at(-1), dx = (b.x - a.x) / (j - i), dy = (b.y - a.y) / (j - i);
    return names.map((t, k) => { if ( !seen[k] ) runs.push(seen[k] = { ...a, t, x: a.x + (k - i) * dx, y: a.y + (k - i) * dy }); return seen[k]; });
  });
  for ( const row of rows ) for ( const [i, l] of row.entries() ) {
    const under = runs.filter(r => (r.y > l.y + 20) && LABEL.test(r.t)).map(r => r.y - r.s).sort((a, b) => a - b)[0] ?? l.y + 120, width = row[i + 1] ? row[i + 1].x - l.x : (row[i - 1] ? l.x - row[i - 1].x : 200);
    if ( under - l.y > 24 ) out.push({ label: l.t, x: l.x - 2, y: l.y + 6, w: width - 14, h: Math.min(under - l.y - 10, 160) });
  }
  return out;
}

/** The numbers go back in among the runs, each in the middle of its box. */
export function withNumbers(runs, boxes, values) {
  const free = runs.filter(r => !(/^[\d\sIlEe|.]{1,4}$/.test(r.t) && boxes.some(b => (r.x > b.x - 14) && (r.x < b.x + b.w) && (r.y > b.y) && (r.y < b.y + b.h + 20))));
  boxes.forEach((b, i) => { free.push({ t: values[i] || "0", x: b.x + b.w / 2 - 20, y: b.y + b.h * .7, w: 30, s: 40, f: "Ocr-Regular", a: 0 }); });
  return free;
}

/**
 * Puts straightened cards in place of what the first look at the page made of them.
 * @param {object} page     from pageFromOcr
 * @param {object[]} cards  { spot, runs, zoom: pixels of the card's own picture for each pixel of the page's }
 * @param {number} k        points for each pixel of the page
 */
export function placeCards(page, cards, k) {
  let runs = page.runs;
  const given = [];
  for ( const { spot, runs: own, zoom, unread } of cards ) {
    if ( !own.some(r => LABEL.test(r.t)) ) continue;
    // How far down the card goes: to the last of its own lines.
    const top = spot.y - spot.top, end = Math.min(spot.y + spot.bottom, spot.y + Math.max(...own.map(r => r.y)) / zoom - spot.top + 30), slope = Math.tan(spot.angle * Math.PI / 180);
    runs = runs.filter(r => { const x = r.x / k, y = r.y / k - (x - spot.x) * slope; return !((x > spot.x - spot.half * .2) && (x < spot.x + spot.half * 1.95) && (y > top) && (y < end)); });
    // In the books half a card is 120 points wide; the card reader counts in those.
    const f = (spot.major ? 180 : 120) / (spot.half * zoom), first = Math.min(...own.filter(r => LABEL.test(r.t)).map(r => r.y)), strip = own.find(r => (Math.abs(r.y - first) < 14 * zoom) && !LABEL.test(r.t) && capitals(r.t));
    const list = own.map(r => {
      const label = LABEL.test(r.t) || (r === strip), name = !label && (r.y < first - 10) && capitals(r.t);
      return { ...r, t: name || label ? r.t.toUpperCase() : r.t, x: r.x * f, y: r.y * f, w: r.w * f, s: name ? 16 : 10, f: label ? "Ocr-Stencil" : "Ocr-Hand", a: 0 };
    }).sort((p, q) => p.y - q.y || p.x - q.x);
    // Whatever art above the card looked like letters goes, up to its name.
    const at = list.findIndex(r => r.s === 16);
    if ( at < 0 ) list.unshift({ t: "UNNAMED FOE", x: 0, y: 0, w: 60, s: 16, f: "Ocr-Hand", a: 0 });
    given.push(...readCards({ n: page.n, photo: true, cards: at > 0 ? list.slice(at) : list }).map(c => ({ ...c, unread })));
  }
  return { ...page, runs, given: given.length ? given : undefined };
}
const capitals = t => /[A-Z]{3}/.test(t) && (t === t.toUpperCase());
/** "WEAPONS:" and "MIGHT QUICKNESS INSIGHT" as single labels. */
function split(r) {
  const words = r.t.split(" ");
  if ( (words.length < 2) || LABEL.test(r.t.toUpperCase()) || !words.every(w => LABEL.test(w)) ) return [r];
  const each = r.w / r.t.length;
  let at = 0;
  return words.map(w => { const x = r.x + at * each; at += w.length + 1; return { ...r, t: w, x, w: w.length * each }; });
}
