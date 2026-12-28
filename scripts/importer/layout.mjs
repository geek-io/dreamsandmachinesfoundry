/**
 * Puts the loose runs of a page back into lines, paragraphs, tables and value boxes. Free of Foundry, so it runs in tests.
 * It goes by place and size first and by typeface second, because a photographed page has no typefaces.
 */

const HANDWRITTEN = /SixHands|SignPainter|Marker|Burnaby|Stencil/i;
const BOLD = /bold|demi|black|heavy|medium/i, ITALIC = /-it|ital|obl/i;
const BULLET = /^[•\uf0a7\u0001\ufffd▪■●]\s*/;

export const plain = html => String(html ?? "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
export const key = text => plain(text).normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
const esc = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const isCaps = text => /[A-Z]{2}/.test(text) && text === text.toUpperCase();
/** Does a paragraph end like one, or was it cut by the end of a column? */
export const ends = text => /[.!?:;”"’)…*]$/.test(plain(text));

/* -------------------------------------------- */
/*  Lines                                       */
/* -------------------------------------------- */

function lineOf(runs) {
  let html = "", last = null;
  // Headings are tracked wide, so only a real gap is a space there.
  const space = runs[0].s >= 13 ? runs[0].s * .28 : 1.2;
  for ( const r of runs ) {
    const text = r.t.replace(/\u00a0/g, " ").replace(/--/g, "-");
    if ( last && (r.x - (last.x + last.w) > space) && !/\s$/.test(html) && !/^\s/.test(text) ) html += " ";
    last = r;
    if ( /Wingdings/i.test(r.f) || /^[•\uf0a7\u0001\ufffd]$/.test(text.trim()) ) { html += "• "; continue; }
    let core = esc(text.trim());
    if ( BOLD.test(r.f) ) core = `<b>${core}</b>`;
    if ( ITALIC.test(r.f) ) core = `<i>${core}</i>`;
    html += text.match(/^\s*/)[0] + core + (text.trim() ? text.match(/\s*$/)[0] : "");
  }
  html = html.replace(/<\/([bi])>(\s*)<\1>/g, "$2").replace(/\s+/g, " ").trim();
  const main = runs.reduce((a, b) => b.t.length > a.t.length ? b : a);
  // Some headline faces draw small letters as capitals: "HA nD MADE" is HAND MADE.
  if ( (main.s >= 13) && /[A-Z][a-z]*[A-Z]{2}|[a-z][A-Z]/.test(plain(html).replace(/\s/g, "")) ) html = html.replace(/(<[^>]+>)|([^<]+)/g, (_, tag, words) => tag ?? words.toUpperCase());
  const text = plain(html);
  return { x: runs[0].x, x2: last.x + last.w, y: runs[0].y, s: main.s, f: main.f, bold: runs.every(r => BOLD.test(r.f) || !r.t.trim()), html, text, caps: isCaps(text) };
}

/** The page number printed at the foot or head of the page, or null. */
function printedNumber(page) {
  const edge = page.runs.filter(r => (r.y > page.h * .93) && /^\d{1,3}$/.test(r.t.trim())), outward = r => Math.abs(r.x + r.w / 2 - page.w / 2);
  return edge.length ? Number(edge.reduce((a, b) => outward(b) > outward(a) ? b : a).t) : null;
}

/**
 * @param {object} page   what a reader made of one page: { n, w, h, runs }
 * @returns {{n: number, printed: number|null, w: number, h: number, lines: object[], cards: object[]}}  `cards` are the runs of the tilted, hand-lettered cards
 */
export function readLines(page) {
  const upright = [], cards = [];
  for ( const r of page.runs ) (HANDWRITTEN.test(r.f) || (Math.abs(r.a) > 1.5) ? cards : upright).push(r);
  const lines = [];
  let open = [];
  const close = () => { if ( open.length ) lines.push(lineOf(open)); open = []; };
  for ( const r of upright ) {
    if ( r.y > page.h - 52 ) continue;
    const last = open.at(-1), gap = last ? r.x - (last.x + last.w) : 0;
    if ( !last || (Math.abs(last.y - r.y) > 3.5) || (gap < -3) || (gap > (/^\W$/.test(last.t.trim()) ? 16 : Math.max(8, r.s * .8))) ) close();
    open.push(r);
  }
  close();
  return { n: page.n, printed: printedNumber(page), w: page.w, h: page.h, lines, cards, given: page.given };
}

/* -------------------------------------------- */
/*  Tables                                      */
/* -------------------------------------------- */

/** Words that head the columns of the printed tables, and what each column holds. */
const COLUMNS = [
  [/^NAME$/, "name"], [/^ITEM$/, "name"], [/^ACTION$/, "action"], [/^ENCOUNTER$/, "action"], [/^(1?D20|D20 ROLL|ROLL|D20 RESULT|D20 ROLL RESULT)$/, "roll"], [/^RARITY$/, "rarity"], [/^TECH( LEVEL)?$/, "tech"], [/^LEVEL$/, "tech"],
  [/^TYPE$/, "type"], [/^DAMAGE$/, "damage"], [/^QUALITIES$/, "qualities"], [/^PROTECTION\b/, "protection"], [/^CATEGORY$/, "category"], [/^COST\b/, "cost"], [/^COIN( COST)?$/, "cost"],
  [/^DESCRIPTION$/, "text"], [/^QUEST( SEED)?$/, "quest"], [/^REWARD$/, "reward"], [/^ESCALATION/, "escalation"], [/^DISASTER/, "disaster"], [/^SCALE$/, "scale"], [/^RP( COST)?$/, "rp"], [/^BUILD( TIME)?$/, "time"], [/^REQUIREMENTS?$/, "requires"]
];
const columnOf = text => COLUMNS.find(([re]) => re.test(text))?.[1];
const DIE = /^1?D20$/i, RANGE = /^\d{1,3}(\s*[-–—]\s*\d{1,3}|\s*\+| or more)?$/;

/** Cut the lines of one column into as many neighbouring groups as there are rows, each as near its row's height as can be. */
function deal(lines, heights) {
  const n = heights.length, m = lines.length, y = lines.map(l => l.y);
  const best = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity)), from = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  best[0][0] = 0;
  for ( let i = 1; i <= n; i++ ) for ( let j = 0; j <= m; j++ ) for ( let k = 0; k <= j; k++ ) {
    if ( best[i - 1][k] === Infinity ) continue;
    const cost = best[i - 1][k] + (k === j ? 11 : Math.abs(((y[k] + y[j - 1]) / 2) - heights[i - 1]));
    if ( cost < best[i][j] ) { best[i][j] = cost; from[i][j] = k; }
  }
  const out = [];
  for ( let i = n, j = m; i > 0; i-- ) { out.unshift(lines.slice(from[i][j], j)); j = from[i][j]; }
  return out;
}

/** Lines of one cell as text: a paragraph, or several when bullets or wide gaps part them. */
export function paragraphs(lines) {
  const out = [];
  let last = null;
  for ( const l of lines ) {
    const bullet = /^•/.test(l.html), wide = last && (l.y - last.y > Math.max(17, last.s * 1.75));
    if ( last && !bullet && !(wide && ends(out.at(-1))) ) out[out.length - 1] = glue(out.at(-1), l.html);
    else out.push(l.html);
    last = l;
  }
  return out;
}

/** Two pieces of one sentence, without the hyphen that parted a word. */
export function glue(a, b) {
  const joined = /[a-z]\u00ad(<\/[bi]>)*$/.test(a) ? a.replace(/\u00ad((<\/[bi]>)*)$/, "$1") + b : a + (/[a-z]-(<\/[bi]>)*$/.test(a) ? "" : " ") + b;
  return joined.replace(/<\/([bi])>(\s*)<\1>/g, "$2");
}

/**
 * Find the tables of a page and take their lines out.
 * @returns {object[]} { kind: "table", y, x, columns: [{ key, label }], rows: [{ <column key>: paragraphs[] }], at }
 */
function takeTables(lines, page) {
  const taken = new Set(), tables = [];
  for ( let i = 0; i < lines.length; i++ ) {
    if ( taken.has(i) || !(lines[i].caps || DIE.test(lines[i].text)) || (lines[i].s > 11.5) || /\bTABLE$/.test(lines[i].text) ) continue;
    // The header: neighbours in reading order at (nearly) the same height that name columns.
    const head = [];
    for ( let j = i; j < lines.length && (j < i + 16); j++ ) {
      const l = lines[j], same = Math.abs(l.y - lines[i].y) < 16;
      if ( !same || !(l.caps || DIE.test(l.text)) || (l.s > 11.5) ) break;
      head.push(j);
    }
    const cells = [];
    for ( const j of head ) {
      const l = lines[j], near = cells.find(c => (Math.abs(c.x - l.x) < 12) || ((l.x < c.x2) && (l.x2 > c.x)));
      if ( near ) { near.label += ` ${l.text}`; near.x = Math.min(near.x, l.x); near.x2 = Math.max(near.x2, l.x2); near.y2 = Math.max(near.y2, l.y); near.at.push(j); }
      else {
        // A left-to-right header; a step back to the left starts another table beside it.
        if ( cells.length && (l.x < cells.at(-1).x) ) break;
        if ( cells.length && columnOf(l.text) && (columnOf(l.text) === columnOf(cells[0].label)) ) break;
        cells.push({ x: l.x, x2: l.x2, y: l.y, y2: l.y, label: l.text, s: l.s, at: [j] });
      }
    }
    const known = cells.filter(c => columnOf(c.label));
    const rolls = known.some(c => columnOf(c.label) === "roll");
    if ( (cells.length < 2) || (cells[0].s < 8.6 && !page.photo) || !(rolls || (known.length >= 3)) ) continue;
    const top = Math.max(...cells.map(c => c.y2)), used = cells.flatMap(c => c.at), after = Math.max(...used);
    // Everything below in the same type, up to a heading or a line that is set differently.
    const body = [], left = Math.min(...cells.map(c => c.x)) - 14, next = lines[after + 1];
    if ( !next ) continue;
    const face = (rolls && RANGE.test(next.text) ? lines[after + 2] ?? next : next).f.replace(/-.*/, ""), right = nextTable(lines, after, cells);
    for ( let j = after + 1; j < lines.length; j++ ) {
      const l = lines[j];
      if ( (l.y <= top) || ((l.f.replace(/-.*/, "") !== face) && !(rolls && RANGE.test(l.text))) || (l.s > 11.6) ) break;
      if ( (l.x < left) || (l.x >= right) || (l.caps && l.bold && (l.y - Math.max(top, ...body.map(k => lines[k].y)) > 5) && (columnOf(l.text) || /\bTABLE$/.test(l.text))) ) break;
      body.push(j);
    }
    if ( !body.length ) continue;
    const own = cells.map(c => ({ ...c, key: columnOf(c.label) ?? "text", lines: [] }));
    const seen = {};
    for ( const c of own ) { seen[c.key] = (seen[c.key] ?? 0) + 1; if ( seen[c.key] > 1 ) c.key += seen[c.key]; }
    for ( const j of body ) {
      const l = lines[j], mid = (l.x + l.x2) / 2;
      // Narrow columns are centred under their heading, wide ones start at its left edge.
      let c = own.findLastIndex(q => l.x >= q.x - 9);
      if ( c < 0 ) c = 0;
      if ( c + 1 < own.length && (mid > own[c + 1].x - 2) && (l.x2 - l.x < 60) ) c++;
      // Only a number stands in the column of rolls.
      const die = own.findIndex(q => q.key === "roll");
      if ( (c === die) && !RANGE.test(l.text) ) c = die + 1 < own.length ? die + 1 : die - 1;
      own[c].lines.push(l);
    }
    const guide = own.find(c => c.key === "roll" && c.lines.length) ?? own.filter(c => ["rarity", "tech", "cost", page.photo ? "type" : ""].includes(c.key)).sort((a, b) => b.lines.length - a.lines.length)[0];
    let heights;
    if ( guide ) heights = guide.lines.map(l => l.y);
    else {
      // No column of numbers: a new row starts where the first column leaves a gap.
      heights = [];
      let group = [];
      for ( const l of own[0].lines ) {
        if ( group.length && (l.y - group.at(-1) > 15.5) ) { heights.push((group[0] + group.at(-1)) / 2); group = []; }
        group.push(l.y);
      }
      if ( group.length ) heights.push((group[0] + group.at(-1)) / 2);
    }
    const rows = heights.map(() => ({}));
    for ( const c of own ) deal(c.lines.sort((a, b) => a.y - b.y), heights).forEach((ls, r) => { rows[r][c.key] = paragraphs(ls); });
    mendRows(rows, own.map(c => c.key));
    for ( const j of [...used, ...body] ) taken.add(j);
    tables.push({ kind: "table", n: page.n, x: cells[0].x, y: cells[0].y, columns: own.map(c => ({ key: c.key, label: c.label })), rows, at: i });
  }
  return { tables, taken };
}

/** A row whose second line slipped to the left: "Melee/" above, and "Ranged", "Bleeding 1", "Quiet" from the first column on. */
function mendRows(rows, keys) {
  const type = keys.indexOf("type");
  if ( type < 0 ) return;
  for ( let i = rows.length - 1; i > 0; i-- ) {
    const [a, b] = [rows[i - 1], rows[i]], first = plain(b[keys[0]]?.[0] ?? "");
    if ( !/^(Melee|Ranged|Mine)$/i.test(first) || !/\/$/.test(plain(a[keys[type]]?.[0] ?? "")) ) continue;
    const cells = keys.map(k => b[k]).filter(c => c?.length);
    cells.forEach((c, j) => { const k = keys[type + j]; if ( k ) a[k] = [...(a[k] ?? []), ...c]; });
    rows.splice(i, 1);
  }
}

/** Where a second table standing beside this one begins. */
function nextTable(lines, after, cells) {
  const y = cells[0].y, x = cells.at(-1).x;
  const other = lines.filter((l, j) => (j > after) && l.caps && (Math.abs(l.y - y) < 4) && (l.x > x + 20) && columnOf(l.text));
  return other.length ? Math.min(...other.map(l => l.x)) - 14 : Infinity;
}

/* -------------------------------------------- */
/*  Value boxes                                 */
/* -------------------------------------------- */

const LABELS = {
  "CATEGORY": "category", "TECH LEVEL": "tech", "TECHLEVEL": "tech", "SUPPLY POINT COST": "supply", "SUPPLY POINT": "supply", "SUPPLY COST": "supply", "COIN": "coin", "COST": "coin", "RARITY": "rarity", "SCARDS": "scards", "S-CARDS": "scards", "COIN/SCARDS": "both", "PROTECTION": "protection",
  "REQUIREMENTS": "requires", "REQUIREMENT": "requires", "SCALE": "scale", "BUILD TIME": "time", "RP COST": "rp", "COIN COST": "coinCost"
};

/** Small printed labels with a value under each. A label the box beside or above has already starts another. */
function takeBoxes(lines, taken, page) {
  const boxes = [];
  for ( let i = 0; i < lines.length; i++ ) {
    const label = LABELS[lines[i].text.toUpperCase()];
    if ( taken.has(i) || !label || (lines[i].s > 9.4 && !lines[i].bold) ) continue;
    const l = lines[i], mid = (l.x + l.x2) / 2;
    let value = null;
    lines.forEach((v, j) => {
      const down = v.y - l.y, off = Math.abs((v.x + v.x2) / 2 - mid);
      if ( taken.has(j) || (down < 6) || (down > 26) || (off > (page.photo ? 24 : 45)) || (v.text.length > 36) || LABELS[v.text.toUpperCase()] ) return;
      if ( !value || (off + down * .4 < value.score) ) value = { j, score: off + down * .4, text: v.text };
    });
    if ( !value ) continue;
    let box = boxes.findLast(q => !(label in q.values) && (l.y >= q.y - 3) && (l.y - q.last < 40) && (l.x > q.x - 40) && (l.x < q.x + 135));
    if ( !box ) { box = { kind: "box", at: i, x: l.x, y: l.y, values: {} }; boxes.push(box); }
    box.values[label] = value.text;
    box.last = l.y;
    box.x = Math.min(box.x, l.x);
    taken.add(i); taken.add(value.j);
  }
  for ( const b of boxes ) if ( b.values.both ) { [b.values.coin, b.values.scards] = b.values.both.split("/"); delete b.values.both; }
  return boxes;
}

/* -------------------------------------------- */
/*  Paragraphs                                  */
/* -------------------------------------------- */

const heading = l => (l.s >= 11.5 && (l.caps || l.s >= 15)) || (l.caps && l.bold && (l.text.length > 2));

/**
 * A page in reading order, as blocks: { kind: "head"|"text"|"table"|"box", text, html, s(ize), bold, x, y, n }.
 */
export function readBlocks(page) {
  const { lines, ...rest } = readLines(page);
  const { tables, taken } = takeTables(lines, page), boxes = takeBoxes(lines, taken, page);
  const put = new Map([...tables, ...boxes].map(t => [t.at, t])), blocks = [];
  let last = null;
  lines.forEach((l, i) => {
    if ( put.has(i) ) { blocks.push({ ...put.get(i), n: page.n }); last = null; }
    if ( taken.has(i) ) return;
    const head = heading(l), kind = head ? "head" : "text";
    const down = last ? l.y - last.y : 0, step = l.s * (head ? 1.6 : 1.42) + 1;
    const same = last && (last.b.kind === kind) && (Math.abs(last.s - l.s) < .6) && !/^•/.test(l.html);
    if ( same && (down > -3) && (down < step) && (Math.abs(l.x - last.b.x) < 200) && (l.x < last.b.x2 + 20) ) {
      last.b.html = glue(last.b.html, l.html);
      last.b.text = plain(last.b.html);
      last.b.x2 = Math.max(last.b.x2, l.x2);
    }
    else blocks.push({ kind, n: page.n, html: l.html.replace(BULLET, "• "), text: l.text, s: l.s, bold: l.bold, f: l.f, x: l.x, x2: l.x2, y: l.y });
    last = { b: blocks.at(-1), y: l.y, s: l.s };
  });
  settleBoxes(blocks);
  return { ...rest, blocks };
}

/** A box belongs to the heading it stands under, which is not always the one drawn just before it. Move it there. */
function settleBoxes(blocks) {
  const boxes = blocks.filter(b => b.kind === "box"), heads = blocks.filter(b => (b.kind === "head") && (b.s >= 11.5));
  if ( !boxes.length || !heads.length ) return;
  const edges = [];
  for ( const b of blocks ) if ( ["head", "text"].includes(b.kind) && !b.text.startsWith("•") && !edges.some(e => Math.abs(e - b.x) < 45) ) edges.push(b.x);
  edges.sort((a, b) => a - b);
  const place = b => Math.max(0, edges.findLastIndex(e => b.x >= e - 12)) * 10000 + b.y;
  for ( const box of boxes ) {
    let above = heads.filter(h => place(h) < place(box)).sort((a, b) => place(b) - place(a))[0];
    // On a page of one wide column the boxes stand beside the text, level with its first line.
    if ( !above || (Math.abs(above.x - box.x) > 60) ) above = heads.find(h => (h.x < box.x) && (box.y - h.y > 8) && (box.y - h.y < 32)) ?? above;
    blocks.splice(blocks.indexOf(box), 1);
    if ( !above ) { blocks.unshift(box); continue; }
    let at = blocks.indexOf(above) + 1;
    while ( (at < blocks.length) && (blocks[at].kind !== "head") ) at++;
    blocks.splice(at, 0, box);
  }
  // Boxes print their labels in two rows; the second row may have started a box of its own.
  for ( let i = blocks.length - 1; i > 0; i-- ) {
    const a = blocks[i - 1], b = blocks[i];
    if ( (a.kind !== "box") || (b.kind !== "box") || Object.keys(b.values).some(k => (k in a.values) && (k !== "category")) || (Object.keys(a.values).length + Object.keys(b.values).length > 7) ) continue;
    a.values = { ...b.values, ...a.values };
    blocks.splice(i, 1);
  }
}

/** Put paragraphs together that a column or a page cut in two. */
export function mend(list) {
  const out = [];
  for ( const html of list ) {
    if ( !plain(html) ) continue;
    if ( out.length && !ends(out.at(-1)) && /^[a-z(]/.test(plain(html)) ) out[out.length - 1] = glue(out.at(-1), html);
    else out.push(html);
  }
  return out;
}

const tidy = html => html.replace(/<\/([bi])>(\s*)<\1>/g, "$2").replace(/\u00ad/g, "").replace(/\b(GLIF|Spark|Hunter|Entity)- (?=[A-Z])/g, "$1-").replace(/\s+/g, " ").trim();

/** Paragraphs as HTML: bullets become a list. A piece that is a tag already passes through. */
export function toHtml(list) {
  let out = "", inList = false;
  for ( const raw of mend(list) ) {
    const html = tidy(raw), bullet = html.startsWith("• ");
    if ( bullet !== inList ) { out += bullet ? "<ul>" : "</ul>"; inList = bullet; }
    out += bullet ? `<li>${html.slice(2)}</li>` : /^<(h\d|table|p|ul|blockquote|aside)\b/.test(html) ? html : `<p>${html}</p>`;
  }
  return out + (inList ? "</ul>" : "");
}
