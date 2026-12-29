/** Pasted or typed text, and Markdown, set out as pages so that every parser can read it like a book. Free of Foundry. */
import { ATTRIBUTES, SKILLS } from "./text.mjs?v=0.1.9";

const CARD = new RegExp(`^(PERSONAL THREAT|PERSONAL|DEFEAT|${ATTRIBUTES.join("|")}|${SKILLS.join("|")}|SPECIAL ABILITIES|SPECIAL|WEAPONS|ACTIONS|DEFAULT|TECH LEVEL|TECH|COIN|RARITY|TRUTHS|SCALE|PROTECTION|COVER|SPEED|PASSENGERS|QUALITIES)\\s*(?::|\\s(?=[\\d+–-])|$)\\s*(.*)$`, "i");
const BOX = /^(CATEGORY|TECH LEVEL|SUPPLY POINT COST|SUPPLY POINT|COIN COST|COIN|COST|RARITY|S-?CARDS|PROTECTION|REQUIREMENTS?|SCALE|BUILD TIME|RP COST)\s*:\s*(.{1,36})$/i;
const HEAD = [0, 30, 21, 12, 10];

/** **bold** and *italic* as runs in the right face. */
function runs(line, x, y, s) {
  const out = [];
  for ( const m of line.matchAll(/\*\*(.+?)\*\*|(?<!\w)[*_](.+?)[*_](?!\w)|((?:(?!\*\*|(?<!\w)[*_]\S).)+)/g) ) {
    const t = m[1] ?? m[2] ?? m[3];
    if ( !t.trim() ) continue;
    out.push({ t, x, y, w: t.length * s * .42, s, f: m[1] ? "Text-Bold" : m[2] ? "Text-Italic" : "Text-Regular", a: 0 });
    x += t.length * s * .42;
  }
  return out;
}
const capitals = t => /[A-Z]{3}/.test(t) && (t === t.toUpperCase()) && (t.length < 70);
/** A short line on its own above a paragraph or a block of values is its heading, also when it isn't in capitals. */
const titled = (t, before, next) => (t.length < 48) && /^[A-Z“"']/.test(t) && !/[.,;:!?]$/.test(t) && !before && next && (BOX.test(next) || CARD.test(next) || /^Complexity\s*:/i.test(next));

export function pagesFromText(text) {
  const pages = [];
  for ( const [i, part] of text.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").split("\f").entries() ) {
    const lines = part.split("\n").map(l => l.trimEnd()), page = { n: i + 1, w: 600, h: 1e7, runs: [], given: [] };
    let y = 60, j = 0;
    const put = (line, s, more = {}) => { for ( const r of runs(line, 60, y, s) ) page.runs.push({ ...r, ...more }); };
    while ( j < lines.length ) {
      const line = lines[j].trim(), mark = line.match(/^(#{1,4})\s+(.*?)#*$/), next = lines.slice(j + 1).find(l => l.trim())?.trim();
      if ( !line ) { y += 30; j++; continue; }
      const head = mark?.[2] ?? line, isHead = mark || capitals(line) && !CARD.test(line) && !BOX.test(line) || titled(line, lines[j - 1]?.trim(), next);
      if ( isHead ) {
        const card = readCard(lines, j + 1, head);
        if ( card ) { page.given.push({ ...card.card, n: page.n }); j = card.next; y += 30; continue; }
        y += 40;
        page.runs.push({ t: head.replace(/\*+/g, "").toUpperCase(), x: 60, y, w: head.length * 6, s: mark ? HEAD[mark[1].length] : 12, f: "Text-Bold", a: 0 });
        y += 40; j++; continue;
      }
      if ( /^\|.*\|$/.test(line) || (line.split("\t").length > 2) ) { j = table(lines, j, page, () => (y += 14)); y += 30; continue; }
      const box = line.match(BOX);
      if ( box ) {
        // The label over its value, as the books print it.
        page.runs.push({ t: box[1].toUpperCase(), x: 400, y, w: 60, s: 9, f: "Text-Bold", a: 0 }, { t: box[2].trim(), x: 400, y: y + 12, w: 60, s: 9, f: "Text-Regular", a: 0 });
        y += 30; j++; continue;
      }
      put(line.replace(/^[-*]\s+(?=\S)/, "• "), 10.5);
      y += /^\w[\w ]{2,20}:\s*\S{1,3}$/.test(line) ? 30 : 14; j++;
    }
    pages.push(page);
  }
  return pages;
}

/** Lines like "Might 8", "Fight: 3" and "Weapons: …" under a name are a card. */
function readCard(lines, from, name) {
  const values = {}, order = [];
  let open = null, j = from, blank = 0;
  for ( ; j < lines.length; j++ ) {
    const line = lines[j].trim();
    if ( !line ) { if ( ++blank > 1 && order.length ) break; continue; }
    blank = 0;
    // Several short ones on a line: "Might 9 Quickness 8 Insight 7 Resolve 7".
    const many = [...line.matchAll(new RegExp(`\\b(${[...ATTRIBUTES, ...SKILLS, "defeat", "default", "rarity", "coin"].join("|")})\\s*:?\\s*(\\d+(?:[+/]\\d*)?|N/A|[–-])(?=\\s|,|;|\\||$)`, "gi"))];
    if ( many.length > 1 ) { for ( const m of many ) { open = m[1].toUpperCase(); values[open] = m[2]; order.push(open); } open = null; continue; }
    const m = line.match(CARD);
    if ( m ) { open = m[1].toUpperCase(); if ( open === "PERSONAL THREAT" ) open = "PERSONAL"; values[open] = m[2]; order.push(open); continue; }
    if ( /^#/.test(line) || capitals(line) ) { if ( order.length ) break; return null; }
    if ( !open ) { if ( order.length ) break; if ( j - from > 4 ) return null; values["MAJOR TRUTHS"] = `${values["MAJOR TRUTHS"] ?? ""}\n${line}`.trim(); continue; }
    values[open] = `${values[open]}\n${line}`.trim();
  }
  const own = order.filter(o => [...ATTRIBUTES, ...SKILLS].includes(o.toLowerCase())).length;
  const isCar = ["SPEED", "SCALE", "PASSENGERS"].filter(k => k in values).length === 3;
  return (own >= 3) || (("DEFAULT" in values) && ("DEFEAT" in values)) || isCar ? { card: { name: name.replace(/[#*]+/g, "").trim().toUpperCase(), values, order }, next: j } : null;
}

function table(lines, j, page, step) {
  const rows = [];
  for ( ; j < lines.length; j++ ) {
    const line = lines[j].trim();
    if ( !(/^\|.*\|$/.test(line) || line.split("\t").length > 1) ) break;
    if ( /^\|[\s:|-]+\|$/.test(line) ) continue;
    rows.push(line.startsWith("|") ? line.slice(1, -1).split("|").map(c => c.trim()) : line.split("\t").map(c => c.trim()));
  }
  // Wide steps between the columns keep every cell in its own.
  const wide = 4000;
  rows.forEach((row, i) => {
    const y = step() + 20 * i;
    row.forEach((c, k) => { if ( c ) page.runs.push({ t: i ? c.replace(/\*+/g, "") : c.replace(/\*+/g, "").toUpperCase(), x: 60 + k * wide, y, w: Math.max(12, Math.min(c.length * 4, wide - 60)), s: 10, f: i ? "Text-Regular" : "Text-Bold", a: 0 }); });
  });
  for ( let i = 1; i < rows.length * 2; i++ ) step();
  return j;
}
