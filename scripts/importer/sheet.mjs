/**
 * The game's printed character sheet, filled in on screen, on paper or by hand. Free of Foundry.
 * The labels that are found say how the page lies, and then every box of the sheet is known, also on a photo.
 */
import { plain } from "./layout.mjs?v=0.1.9";
import { ATTRIBUTES, number, numbers, SKILLS, slug, titleCase, safe } from "./text.mjs?v=0.1.9";

/** Where the labels stand on the sheet: the middle of the word and its baseline, in points on a Letter page. */
const FRONT = {
  NAME: [63, 63], ATTRIBUTES: [167, 100], QUICKNESS: [134, 118], MIGHT: [67, 118], INSIGHT: [200, 118], RESOLVE: [267, 118], SKILLS: [63, 183], FIGHT: [63, 197], MOVE: [63, 240], OPERATE: [63, 282], SNEAK: [63, 325], STUDY: [63, 367], SURVIVE: [63, 410],
  TALK: [63, 453], "CHARACTER TRUTHS": [202, 183], ORIGIN: [120, 197], ARCHETYPE: [127, 211], TEMPERAMENT: [132, 309], GOALS: [202, 337], "SHORT-TERM": [129, 351], "LONG-TERM": [127, 445], TALENTS: [445, 183], HARMS: [237, 519], BONDS: [97, 519],
  ATTITUDE: [491, 637], "ARCHETYPE GOAL": [121, 637], EXHAUSTION: [306, 637], "TECH LEVEL": [411, 122], "SUPPLY POINTS": [480, 122], GROWTH: [550, 122], COIN: [411, 101], PRONOUNS: [341, 63], "SPIRIT POOL": [341, 101], "CURR.": [327, 119], MAX: [356, 119]
};
const BACK = { EQUIPMENT: [306, 62], WEAPONS: [306, 440], NAME: [49, 453], TECH: [175, 453], TYPE: [244, 453], DAMAGE: [319, 453], QUALITIES: [391, 453] };
/** The boxes to write in: left, top, right, bottom. */
const FRONT_BOXES = {
  name: [84, 48, 304, 72], pronouns: [378, 48, 445, 72], might: [32, 121, 101, 160], quickness: [101, 121, 167, 160], insight: [167, 121, 234, 160], resolve: [234, 121, 304, 160], spirit: [308, 121, 341, 160], spiritMax: [341, 121, 374, 160],
  coin: [441, 88, 582, 111], techLevel: [378, 124, 444, 160], supply: [446, 124, 514, 160], growth: [516, 124, 582, 160], fight: [32, 200, 96, 231], move: [32, 243, 96, 273], operate: [32, 285, 96, 316], sneak: [32, 328, 96, 358],
  study: [32, 371, 96, 401], survive: [32, 413, 96, 443], talk: [32, 456, 96, 488], origin: [132, 184, 304, 201], archetype: [147, 201, 304, 215], truths: [102, 215, 304, 300], temperament: [157, 300, 304, 316], short: [102, 342, 304, 428],
  long: [102, 436, 304, 488], talents: [308, 187, 582, 584], bonds: [30, 523, 164, 584], harms: [168, 523, 304, 584], goal: [30, 641, 212, 732], exhaustion: [216, 641, 396, 732], attitude: [400, 641, 582, 732]
};
const BACK_BOXES = { equipment: [30, 66, 582, 418], weapons: [30, 457, 582, 732] };
const WEAPON_COLUMNS = [["name", 30, 162], ["tech", 162, 231], ["type", 231, 301], ["damage", 301, 370], ["qualities", 370, 582]];

const word = t => plain(t).toUpperCase().replace(/\s+/g, " ").replace(/[:.]$/, "").replace(/^CURR$/, "CURR.").trim();

/** The labels of one side that a page shows, and how to get from the page to the sheet. */
function match(page, side) {
  const pairs = [], own = new Set();
  for ( const r of page.runs ) {
    const at = side[word(r.t)];
    if ( at ) pairs.push({ r, x: r.x + r.w / 2, y: r.y, to: at });
  }
  if ( pairs.length < 4 ) return null;
  // The straight line that fits most labels, along each side.
  const fit = i => {
    let best = null;
    for ( const p of pairs ) for ( const q of pairs ) {
      const from = i ? q.y - p.y : q.x - p.x, to = q.to[i] - p.to[i];
      if ( Math.abs(to) < 80 || !from ) continue;
      const k = to / from, add = p.to[i] - k * (i ? p.y : p.x);
      if ( k <= 0 ) continue;
      const near = pairs.filter(o => Math.abs((i ? o.y : o.x) * k + add - o.to[i]) < 9);
      if ( !best || (near.length > best.near.length) ) best = { k, add, near };
    }
    return best;
  };
  const x = fit(0), y = fit(1);
  if ( !x || !y ) return null;
  const good = pairs.filter(p => x.near.includes(p) && y.near.includes(p));
  for ( const p of good ) own.add(p.r);
  return { good, own, x: v => v * x.k + x.add, y: v => v * y.k + y.add };
}

/** Everything written in each box, line by line. */
function boxesOf(page, how, boxes) {
  const out = Object.fromEntries(Object.keys(boxes).map(k => [k, []]));
  for ( const r of page.runs ) {
    if ( how.own.has(r) || !r.t.trim() || /MODIPHIUS|PHOTOCOPY/i.test(r.t) ) continue;
    const x = how.x(r.x + Math.min(r.w / 2, 40)), y = how.y(r.y - (r.s ?? 8) * .3), left = how.x(r.x);
    const hit = Object.entries(boxes).find(([, [a, b, c, d]]) => (x >= a) && (x < c) && (y >= b) && (y < d));
    if ( hit ) out[hit[0]].push({ t: r.t.trim(), x: left, y: how.y(r.y) });
  }
  for ( const [k, list] of Object.entries(out) ) {
    const rows = [];
    for ( const r of list.sort((a, b) => a.y - b.y) ) (rows.at(-1) && (r.y - rows.at(-1)[0].y < 5)) ? rows.at(-1).push(r) : rows.push([r]);
    out[k] = rows.map(row => row.sort((a, b) => a.x - b.x));
  }
  return out;
}
const lines = rows => (rows ?? []).map(r => r.map(c => c.t).join(" ").replace(/^[•*\-–]\s*/, "").trim()).filter(Boolean);
const joined = rows => lines(rows).join(" ").trim();
/** A list with one thing on each line, or parted by commas or semicolons. */
const listed = rows => lines(rows).flatMap(l => l.split(/\s*[;,]\s*(?![^(]*\))/)).filter(Boolean);
const natural = t => titleCase(t).replace(/[’‘]/g, "'");

const clamp = (n, low, high, other) => n === null ? other : Math.max(low, Math.min(high, n));

/** Characters on these pages: { entries, used: Set(page numbers) } */
export function readSheets(pages) {
  const used = new Set(), entries = [];
  for ( const [i, page] of pages.entries() ) {
    const front = match(page, FRONT);
    if ( !front || (front.good.length < 12) ) continue;
    used.add(page.n);
    const v = boxesOf(page, front, FRONT_BOXES), next = pages[i + 1], back = next && match(next, BACK);
    const more = back && (back.good.length >= 5) ? boxesOf(next, back, BACK_BOXES) : null;
    if ( more ) used.add(next.n);
    const name = joined(v.name), scores = ATTRIBUTES.map(a => number(joined(v[a])));
    // An empty sheet, as it stands at the back of the book.
    if ( !name && scores.every(s => s === null) ) continue;
    entries.push(character(v, more, page.n));
  }
  return { entries, used };
}

function character(v, back, n) {
  const truth = (text, origin = "") => ({ text, kind: "personal", effect: "", count: 1, origin, temporary: false }), notes = [];
  const attributes = {}, skills = {};
  for ( const a of ATTRIBUTES ) { const s = number(joined(v[a])); attributes[a] = { value: clamp(s, 1, 16, 6) }; if ( s === null ) notes.push(`${titleCase(a.toUpperCase())} could not be read.`); }
  for ( const k of SKILLS ) { const s = number(joined(v[k])); skills[k] = { value: clamp(s, 1, 6, 1) }; if ( s === null ) notes.push(`${titleCase(k.toUpperCase())} could not be read.`); }
  const wants = [], want = (type, name, more = {}) => { const t = natural(name.replace(/[.:]$/, "")); if ( t && !/^(none|n\/?a|-+)$/i.test(t) ) wants.push({ type, name: t, ...more }); };
  for ( const type of ["origin", "archetype", "temperament"] ) for ( const t of joined(v[type]).split(/\s*[/,]\s*/) ) if ( t ) want(type, t);
  // "Name: what it does" keeps the name; a line that is a sentence belongs to the talent above it.
  for ( const l of lines(v.talents) ) {
    const m = l.match(/^(.{3,40}?)(?::| [–—-] )\s*(.*)$/), last = wants.at(-1);
    if ( m ) want("talent", m[1], { text: m[2] });
    else if ( (last?.type === "talent") && ((l.length > 42) || /^[a-z]/.test(l) || /[.!]$/.test(l)) ) last.text = `${last.text ?? ""} ${l}`.trim();
    else for ( const t of l.split(/\s*[;,]\s*/) ) want("talent", t);
  }
  for ( const row of back?.weapons ?? [] ) {
    const cells = Object.fromEntries(WEAPON_COLUMNS.map(([k, a, b]) => [k, row.filter(c => (c.x >= a) && (c.x < b)).map(c => c.t).join(" ").trim()]));
    if ( cells.name ) want("weapon", cells.name, { cells });
  }
  for ( const t of listed(back?.equipment) ) {
    const m = t.match(/^(\d+)\s*x?\s+(.*)$/i) ?? t.match(/^(.*?)\s*[x×]\s*(\d+)$/i), count = m ? (/^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]]) : [1, t];
    want("gear", count[1], { quantity: count[0] });
  }
  for ( const t of listed(v.harms) ) { const m = t.match(/^(.*?)\s+(\d)$/); want("injury", m ? m[1] : t, { rating: m ? Number(m[2]) : 1 }); }
  const spirit = numbers(joined(v.spirit)), most = number(joined(v.spiritMax)), exhaustion = joined(v.exhaustion), extra = [["Archetype goal", joined(v.goal)], ["Attitude", joined(v.attitude)]].filter(e => e[1]);
  const name = natural(joined(v.name)) || "Unnamed character";
  return {
    kind: "Actor", type: "character", name, page: String(n), folder: ["Characters"], importId: `character-${slug(name)}`, notes, wants, sheet: { spirit: most, supply: number(joined(v.supply)), techLevel: number(joined(v.techLevel)) },
    system: {
      pronouns: joined(v.pronouns), attributes, skills, spirit: { value: spirit[0] ?? most ?? 3, bonus: 0 }, supply: { value: number(joined(v.supply)) ?? 1, bonus: 0 }, techLevel: { bonus: 0 }, coin: number(joined(v.coin)) ?? 0,
      growth: { value: clamp(number(joined(v.growth)), 0, 10, 0), spent: 0, log: [] }, truths: listed(v.truths).map(t => truth(t)), goals: { short: joined(v.short), long: joined(v.long) },
      bonds: lines(v.bonds).map(t => ({ name: t.split(/\s*[:(–—]\s*/)[0], uuid: "", kind: "supportive", note: t.replace(/^[^:(–—]*[:(–—]?\s*/, "").replace(/\)$/, ""), departed: "", attribute: 0, skill: 0 })),
      biography: [...extra, exhaustion && ["Exhaustion", exhaustion]].filter(Boolean).map(([a, b]) => `<p><b>${a}:</b> ${safe(b)}</p>`).join("")
    }
  };
}
