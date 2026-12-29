/** GLIFs, nanogram and item patterns, hazards, settlement structures and every table that is rolled on. */
import { entry, ref, textOf } from "./book.mjs?v=0.1.7";
import { isActions } from "./cards.mjs?v=0.1.7";
import { key, plain, toHtml } from "./layout.mjs?v=0.1.7";
import { ATTRIBUTES, distance, note, number, numbers, titleCase } from "./text.mjs?v=0.1.7";

const OLD_NAMES = { brawn: "might", will: "resolve" };

export function readWorld(book, { equipment = [] } = {}) {
  const tables = readTables(book, equipment);
  const known = patterns(book);
  for ( const t of tables.tables ) for ( const r of t.results ) if ( !r.link && /pattern/i.test(t.name) ) { const p = known.find(e => key(e.name) === key(r.name)); if ( p ) r.link = ref(p).replace(/\{.*$/, ""); }
  return [...glifs(book), ...known, ...tables.items, ...hazards(book), ...structures(book, tables.tables), ...tables.tables];
}

function glifs(book) {
  const out = [];
  for ( const s of book.sections ) {
    const text = textOf(s), first = plain(text[0] ?? "").match(/^Complexity\s*:\s*(\d)/i);
    if ( !first || !s.title ) continue;
    const rest = text.map(t => t.replace(/^(?:<b>)?\s*Complexity\s*:?\s*(?:<\/b>)?\s*:?\s*\d\s*/i, "")).filter(t => plain(t));
    out.push(entry(book, "Item", "glif", book.speller.name(s.title), s.n, ["GLIFs", `Complexity ${first[1]}`], { system: { description: toHtml(rest), complexity: Number(first[1]), navigation: /navigation GLIF/i.test(plain(rest.join(" "))), combination: [] } }));
  }
  return out;
}

function patterns(book) {
  const out = [];
  for ( const s of book.sections ) {
    const m = s.title.match(/^(.+?)\s*\[(\w+)\]$/), text = textOf(s), t = plain(text[0] ?? "");
    if ( !m || !/nanogram pattern/i.test(t) ) continue;
    const test = t.match(/\b(\w+) \((\w+)\) Test/i), attribute = test?.[1].toLowerCase() ?? "";
    out.push(entry(book, "Item", "pattern", titleCase(m[1]), s.n, ["Nanogram patterns", titleCase(m[2].toUpperCase())], { system: {
      description: toHtml(text), kind: "nanogram", difficulty: number(t.match(/Difficulty (\d)/i)?.[1]) ?? 1, nanogram: { kind: m[2].toLowerCase(), attribute: OLD_NAMES[attribute] ?? (ATTRIBUTES.includes(attribute) ? attribute : ""), skill: test?.[2].toLowerCase() ?? "" }, fragments: { found: 0, needed: 2 }
    } }));
  }
  return out;
}

/** Things a gamemaster pays Threat for, printed as a list of "Name cost N Threat". */
function hazards(book) {
  const out = [], seen = new Set(), at = book.sections.filter(s => /environmental effects|environmental and narrative|hazards?$/i.test(s.title));
  for ( const s of at ) for ( const html of textOf(s) ) {
    const m = html.match(/^•\s*(?:An? |The )?<b>([^<]{4,40})<\/b>/);
    if ( !m || !/\bthreat\b/i.test(html) ) continue;
    const name = plain(m[1]).replace(/[:.]$/, ""), t = plain(html), words = { one: 1, two: 2, three: 3, four: 4 }, cost = t.match(/(?:cost(?:s|ing)?(?: at least)?|spend(?:ing)?|by spending) (one|two|three|four|\d) Threat/i)?.[1].toLowerCase();
    if ( seen.has(key(name)) ) continue;
    seen.add(key(name));
    out.push(entry(book, "Item", "hazard", name, s.n, [], { system: {
      description: toHtml([html.replace(/^•\s*/, "")]), threatCost: cost ? (words[cost] ?? Number(cost)) : (/hazard/i.test(name) ? 1 : 0), test: { attribute: "", skill: "", difficulty: 1 },
      damage: { label: "", mode: "ranged", injury: "", rating: /hazard/i.test(name) ? 1 : 0, count: 1, special: "" }, truth: ""
    } }));
  }
  return out;
}

/* -------------------------------------------- */

const cell = (row, k) => (row[k] ?? []).map(plain).join(" ").trim();
const blank = v => /^[-–—]?$/.test(v ?? "") ? "" : v;

function structures(book, tables) {
  const out = [], listed = new Map();
  for ( const s of book.sections ) for ( const t of s.blocks ) if ( (t.kind === "table") && t.columns.some(c => c.key === "scale") ) for ( const row of t.rows ) listed.set(key(cell(row, "name")), row);
  for ( const s of book.sections ) {
    const box = Object.assign({}, ...s.blocks.filter(b => b.kind === "box").map(b => b.values));
    if ( !("time" in box) || !("tech" in box) ) continue;
    // The first row of labels may stand with the heading above.
    const before = book.sections[s.at - 1], over = before?.blocks.find(b => (b.kind === "box") && ("scale" in b.values) && !("time" in b.values))?.values ?? {};
    const own = { ...over, ...box }, name = titleCase(s.title), row = listed.get(key(s.title)), notes = [], sub = s.size > 13;
    // Several structures of one kind share the text, the events and the improvements of the heading above them.
    const page = book.sections.filter(q => q.n === s.n), kind = sub ? page.find(q => (q.size < s.size) && textOf(q).length) ?? s : s;
    const scale = number(row ? cell(row, "scale") : own.scale) ?? number(own.scale) ?? 1, tech = number(row ? cell(row, "tech") : own.tech) ?? number(own.tech) ?? 1;
    if ( row && (number(own.scale) !== null) && (scale !== number(own.scale)) ) notes.push(`The table prints scale ${scale}, the structure's own entry ${own.scale}.`);
    const improvements = page.flatMap(q => q.blocks).filter(b => (b.kind === "table") && b.columns.some(c => c.key === "quest")).flatMap(t => t.rows).map(r => ({ name: cell(r, "name"), text: "", quest: cell(r, "quest"), reward: cell(r, "reward"), rpCost: 0, coinCost: 0, built: false }));
    const rp = number(row ? cell(row, "rp") : own.rp) ?? number(own.rp), coin = number(own.coinCost), events = tables.find(t => (t.at === s.n) && /event/i.test(t.name));
    const time = (row && cell(row, "time")) || own.time;
    out.push(entry(book, "Item", "structure", name, s.n, kind === s ? [] : [book.speller.name(kind.title)], { notes, system: {
      description: toHtml(textOf(kind)) + note(...notes), techLevel: tech, scale, buildTime: time.toLowerCase(), requires: blank((row && cell(row, "requires")) || own.requires), rpOverride: (rp === null) || (rp === tech * scale) ? null : rp,
      coinOverride: (coin === null) || (coin === tech * 3) ? null : coin, progress: 0, improvements, eventTable: events ? ref(events).replace(/\{.*$/, "") : ""
    } }));
  }
  return out;
}

/* -------------------------------------------- */
/*  Tables to roll on                           */
/* -------------------------------------------- */

const PLAIN_LABEL = /^(RESULTS?|OUTCOME|DESCRIPTION|IMPACT|ITEM|EFFECT|ACTION|RESOURCE|ROOM|.*\bDESCRIPTION|CREATURE.*|RECOVERED ITEM)$/;

/** What a table is called: its last column says it, or the heading above it. */
function titleOf(book, page, table, section) {
  const label = table.columns.filter(c => c.key !== "roll").map(c => c.label), only = label.length === 1 ? label[0] : "";
  const event = only.match(/^MINOR EVENT:?\s*(.*)$/), clean = t => book.speller.name(t).replace(/^Tag:\s*/i, "").replace(/\s+(Table|Options|Subtypes)$/i, "").replace(/(Encounter)$/, "$1s").replace(/\s+/g, " ");
  if ( event ) return `${event[1] ? titleCase(event[1]) : clean(section.title)} Events`;
  if ( only && !PLAIN_LABEL.test(only) ) return titleCase(only).replace(/ Table$/, "");
  const above = page.blocks.filter(b => (b.kind === "head") && (b.y < table.y) && (Math.abs(b.x - table.x) < 70)).sort((a, b) => b.y - a.y)[0];
  const name = clean((above ?? section).text ?? section.title);
  // Under a heading that is about more than the table, the column's own word helps.
  const word = titleCase((label.find(l => /[A-Z]{4}/.test(l) && !/^(DESCRIPTION|RESULTS?|ITEM|EFFECT|ENCOUNTER DESCRIPTION)$/.test(l)) ?? "").replace(/\s*\(.*$/, ""));
  return word && !key(name).includes(key(word)) ? `${name}: ${word}` : name;
}

const short = html => {
  const t = plain(html);
  if ( t.length <= 70 ) return t.replace(/\.$/, "");
  return t.match(/^(.{12,70}?)(?:[.:;?!](?! ?\d)|(?= \((?:see|p))|, (?:but|and|which|while)| — )/)?.[1] ?? `${t.slice(0, 70).replace(/\s+\S*$/, "")}…`;
};

function readTables(book, equipment) {
  const tables = [], items = [], names = new Map();
  let open = null;
  for ( const s of book.sections ) for ( const t of s.blocks ) {
    if ( (t.kind !== "table") || !t.columns.some(c => c.key === "roll") || isActions(t) && testsIn(t) ) continue;
    const rows = t.rows.map(row => {
      const n = numbers(plain((row.roll ?? []).join(" ")).replace(/[–—]/g, "-")), more = /\+|or more/.test(plain((row.roll ?? []).join(" ")));
      if ( !n.length ) return null;
      const cells = t.columns.filter(c => c.key !== "roll").map(c => ({ label: c.label, list: row[c.key] ?? [] })).filter(c => c.list.length);
      if ( !cells.length ) return null;
      const lead = cells[0].list, rest = cells.slice(1), name = short(lead[0]);
      let description = (lead.length > 1) || (plain(lead[0]).replace(/\.$/, "") !== name) ? toHtml(lead) : "";
      if ( rest.length === 1 ) description = `${description}${toHtml(rest[0].list)}`;
      else for ( const c of rest ) description += `<h4>${titleCase(c.label)}</h4>${toHtml(c.list)}`;
      return { range: [n[0], more ? 30 : (n[1] ?? n[0])], name, description };
    }).filter(Boolean);
    if ( rows.length < 2 && !open ) continue;
    const labels = t.columns.map(c => c.label).join("|");
    // The same table goes on over the page.
    if ( open && (open.labels === labels) && (rows[0]?.range[0] === open.e.results.at(-1).range[1] + 1) ) { open.e.results.push(...rows); continue; }
    if ( (rows[0]?.range[0] !== 1) || (rows.length < 2) ) continue;
    const page = book.pages.find(p => p.n === t.n);
    let name = titleOf(book, page, t, s);
    names.set(name, (names.get(name) ?? 0) + 1);
    if ( names.get(name) > 1 ) name += ` ${names.get(name)}`;
    const e = entry(book, "RollTable", "table", name, t.n, [folderOf(name, s)], { formula: "1d20", description: "", results: rows, at: t.n });
    tables.push(e);
    open = { labels, e };
    // The tables of an Atoma: every row is a pattern for a thing.
    const atoma = name.match(/^(Domestic|Industrial|Security|Military) Atoma/i)?.[1];
    if ( atoma ) for ( const r of rows ) linkRow(book, r, atoma, equipment, items, t.n);
  }
  // A table that leads to other tables: "Domestic Atoma" to "Domestic Atoma Patterns". And results that are entries.
  for ( const t of tables ) for ( const r of t.results ) if ( !r.link ) {
    const next = tables.find(q => (q !== t) && (key(r.name).length > 6) && key(q.name).startsWith(key(r.name)));
    if ( next ) r.link = ref(next).replace(/\{.*$/, "");
  }
  for ( const t of tables ) if ( Math.max(...t.results.map(r => r.range[1])) > 20 ) t.description ||= "<p>The table goes past 20, because the book adds something to the roll.</p>";
  return { tables, items };
}
const testsIn = t => t.rows.some(r => new RegExp(`\\b(${ATTRIBUTES.join("|")}) ?\\(`, "i").test(plain((r.text ?? []).join(" ")))) && t.rows.filter(r => /attack|threat|test/i.test(plain((r.text ?? []).join(" ")))).length > t.rows.length / 2;
const folderOf = (name, s) => {
  const t = `${name} ${s.title}`;
  if ( /atoma|nanogram/i.test(t) ) return "Weaving";
  if ( / Events$/.test(name) || /settlement|underlying/i.test(t) ) return "Settlement";
  if ( /loot|recovered|resource|bounty/i.test(t) ) return "Loot";
  if ( /encounter|creature/i.test(t) ) return "Encounters";
  return "Events";
};

const MADE = { Domestic: "Any Atoma can make it.", Industrial: "An Industrial, Security, or Military Atoma can make it.", Security: "A Security or Military Atoma can make it.", Military: "Only a Military Atoma can make it." };
function linkRow(book, r, kind, equipment, items, n) {
  const name = r.name.replace(/\(Tech Level (\d)\)/i, "(TL$1)").replace(/\s*\(Roll .*$/i, ""), bare = t => key(t.replace(/\s*\(TL\d\)$/, "")).replace(/s$/, "");
  let found = equipment.filter(e => (key(e.name) === key(name)) || (bare(e.name) === bare(name) && (!/\(TL\d\)$/.test(name) || !/\(TL\d\)$/.test(e.name)))), made = [];
  if ( !found.length ) found = equipment.filter(e => (key(name).length > 6) && (distance(bare(e.name), bare(name), 1) <= 1)).slice(0, 1);
  kind = titleCase(kind.toUpperCase());
  for ( const e of found ) {
    const p = entry(book, "Item", "pattern", e.name, n, ["Item patterns", `${kind} Atoma`], { system: {
      description: `<p>The words and gestures that make an Atoma produce ${ref(e)}. ${MADE[kind]}</p>`, kind: "item", difficulty: e.system.stock.techLevel, atoma: kind.toLowerCase(), resultUuid: ref(e).replace(/\{.*$/, ""), fragments: { found: 0, needed: 2 }
    } });
    if ( !items.some(i => i.importId === p.importId) ) items.push(p);
    made.push(p);
  }
  if ( made.length === 1 ) { r.link = ref(made[0]).replace(/\{.*$/, ""); r.name = made[0].name; }
  else if ( made.length > 1 ) r.description = `<p>${made.map(m => ref(m)).join(" or ")}</p>`;
}
