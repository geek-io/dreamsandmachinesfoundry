/** Weapons, armor, tools, rigs, implants, saddles and services: a row of a table, joined with the entry printed about it. */
import { entry, textOf } from "./book.mjs?v=0.1.6";
import { key, plain, toHtml } from "./layout.mjs?v=0.1.6";
import { ATTRIBUTES, distance, note, number, numbers, SKILLS } from "./text.mjs?v=0.1.6";

const CATEGORY = { handmade: "handmade", homemade: "handmade", domestic: "domestic", commercial: "commercial", industrial: "industrial", security: "security", military: "military", miscellany: "miscellaneous", miscellaneous: "miscellaneous", conduit: "conduit", animal: "animal", service: "service" };
const CATEGORY_NAME = { handmade: "Hand-Made" };
const QUALITY = { ammo: "ammo", breaker: "breaker", burst: "burst", heavy: "heavy", longranged: "longRanged", longrange: "longRanged", loud: "loud", mine: "mine", nonlethal: "nonLethal", quiet: "quiet", silent: "quiet", scary: "scary", bulky: "bulky", mobile: "mobile", handy: "handy", environment: "environment", camo: "camo", charge: "charge", interface: "interface", stealth: "stealth", wire: "wire" };
const FOLDER = { service: ["Services"], rig: ["Rigs"], implant: ["Implants"] };
const REST = /recharg(?:es?|ing)[^.]{0,30}?\b(Breather|Break|Bed)\b|requires an? (Breather|Break|Bed) rest to recharge/i;

export const titled = c => CATEGORY_NAME[c] ?? (c ? c[0].toUpperCase() + c.slice(1) : "Other");
export const categoryIn = text => Object.entries(CATEGORY).find(([word]) => key(text).includes(word))?.[1] ?? "";
export const power = (recharge, text = "", canDischarge = true) => ({ recharge: recharge || "none", charged: true, canDischarge, note: text });
export const stock = (techLevel, coin, rarity, { supply = null, scards = null, batch = 1 } = {}) => ({ techLevel: techLevel ?? 0, coin, scards, rarity, supplyCost: supply, batch, foundOnly: false, quantity: batch, equipped: false });

/** "Ammo, Powered (Break), Quiet" as qualities and the rest a powered thing needs. */
export function qualities(text) {
  const list = [];
  let recharge = null;
  for ( const word of plain(text).split(/,(?![^()]*\))/).map(w => w.trim()) ) {
    const m = word.match(/^(?:Powered|Burn)\s*\((\w+)\)$/i);
    if ( m ) { recharge = m[1].toLowerCase(); continue; }
    const k = key(word);
    if ( k ) list.push({ key: QUALITY[k] ?? word, value: null });
  }
  return { list, recharge };
}

/** "Shocked [x2] 4" as one damage profile. Words without a rating stay as a note. */
export function damage(mode, text, { label = "", special = "", only = [] } = {}) {
  const t = plain(text).replace(/\s*\[\s*x\s*(\d)\s*\]/i, " [x$1]");
  const m = t.match(/^([A-Za-z -]+?)(?: \[x(\d)\])? (\d)(?: \[x(\d)\])?$/);
  return { label, mode, injury: m ? m[1] : "", rating: m ? Number(m[3]) : 0, count: m ? Number(m[2] ?? m[4] ?? 1) : 1, special: special || (m ? "" : t), qualities: only };
}

const modesOf = text => { const t = plain(text).toLowerCase(), out = ["melee", "ranged", "mine"].filter(m => t.includes(m)); return out.length ? out : ["ranged"]; };

/** All damage profiles of a table cell: "Burned 2 or Stunned 2 (Non-Lethal)", or a list of warheads. */
function profiles(cell, type) {
  const parts = cell.flatMap(p => plain(p).split(/\s+or\s+|;\s*|(?<=\d\)?),\s*|(?<=\d)\s+(?=[A-Z])/)).map(t => t.trim()).filter(Boolean);
  const out = [];
  for ( const part of parts.length ? parts : [""] ) {
    const named = part.match(/^([^:]{3,30}):\s*(.+)$/), only = part.match(/\(([^)]+)\)\s*$/);
    let text = (named?.[2] ?? part);
    const qs = only ? qualities(only[1]).list.map(q => q.key) : [];
    if ( only ) text = text.replace(only[0], "").trim();
    for ( const mode of modesOf(type) ) out.push(damage(mode, text, { label: named?.[1] ?? "", only: qs }));
  }
  if ( out.length > modesOf(type).length ) for ( const d of out ) d.label ||= d.injury;
  return out;
}

/** The entries printed with a box or among them, by name. */
function describe(book) {
  const map = new Map();
  for ( const s of book.sections ) {
    if ( (s.size < 11) || (s.size > 15) || !s.title ) continue;
    const boxes = s.blocks.filter(b => b.kind === "box").map(b => b.values), text = textOf(s);
    if ( !boxes.length && !text.length ) continue;
    const k = key(s.title), old = map.get(k);
    if ( old && old.boxes.length >= boxes.length && old.text.length ) continue;
    map.set(k, { k, title: s.title, n: s.n, boxes, text, section: s });
  }
  return map;
}

const single = k => k.replace(/s$/, "");
/** The printed entry that a row of a table belongs to, with what the row adds to its name. */
function match(book, map, row) {
  const name = plain(row).replace(/\s*\(\d+\)$/, "").replace(/^Hire\/Pay:/i, "Hire:").replace(/^(.+?) [-–] (.+)$/, "$1 ($2)").trim(), k = key(name);
  const whole = map.get(k) ?? map.get(`${k}s`) ?? map.get(single(k));
  if ( whole ) return { found: whole, extra: "", name };
  // "Bow (Blast Heads)" stands under BOW, "Bomb (Tangle)" under BOMBS.
  const base = name.match(/^(.+?)\s*\((.+)\)$/);
  if ( base ) {
    const b = key(base[1]), hit = map.get(b) ?? map.get(`${b}s`) ?? map.get(single(b));
    if ( hit ) return { found: hit, extra: base[2], name };
  }
  let best = null;
  for ( const e of map.values() ) if ( e.boxes.length && k.startsWith(single(e.k)) && (e.k.length > 4) && (!best || (e.k.length > best.k.length)) ) best = e;
  if ( best ) {
    const words = name.split(" ");
    let i = 0;
    while ( (i < words.length) && single(best.k).startsWith(key(words.slice(0, i + 1).join(" "))) ) i++;
    return { found: best, extra: words.slice(i).join(" "), name };
  }
  // A misprint, or a letter misread from a photo.
  for ( const e of map.values() ) if ( e.boxes.length && (k.length > 6) && (distance(single(k), single(e.k), 2) <= (k.length > 11 ? 2 : 1)) ) return { found: e, extra: "", name };
  // The table prints the name short.
  const long = [...map.values()].filter(e => e.boxes.length && (k.length > 6) && e.k.startsWith(k));
  if ( long.length === 1 ) return { found: long[0], extra: "", name };
  // Named inside another entry's text, as the second kind of the same thing.
  for ( const e of map.values() ) if ( e.boxes.length && e.text.some(t => key(t).includes(k)) && (key(name.split(" ")[0]) === e.k.slice(0, key(name.split(" ")[0]).length)) ) return { found: e, extra: name, name };
  return { found: null, extra: "", name };
}

const cell = (row, k) => (row[k] ?? []).map(plain).join(" ").trim();
const price = v => (v === undefined || !/\d/.test(v)) ? null : number(v);

/** What the table and the entry's own box disagree about. The table wins; the reader gets a note. */
function clashes(box, { tech, rarity, cost, category }, conduit) {
  const out = [];
  if ( !box ) return out;
  const own = conduit ? price(box.scards) : price(box.coin), levels = numbers(box.tech);
  if ( levels.length && (tech !== null) && !levels.includes(tech) ) out.push(`The table prints Tech Level ${tech}, the item's own entry ${box.tech}.`);
  if ( (price(box.rarity) !== null) && (rarity !== null) && !numbers(box.rarity).includes(rarity) ) out.push(`The table prints rarity ${rarity}, the item's own entry ${box.rarity}.`);
  if ( (own !== null) && (own !== 0) && (cost !== null) && !numbers(conduit ? box.scards : box.coin).includes(cost) ) out.push(`The table prints a cost of ${cost}, the item's own entry ${own}.`);
  if ( category && box.category && (categoryIn(category) !== categoryIn(box.category)) ) out.push(`The table lists it as ${category}, the item's own entry as ${box.category}.`);
  return out;
}

/** An entry that prints a price of 0 is not for sale: it can only be found. */
function foundOnly(s, box, notes, conduit) {
  if ( !box || (price(conduit ? box.scards : box.coin) !== 0) ) return;
  notes.push(`Found only: its entry gives no price, so it is not for sale.${s.coin ? ` The table prints ${s.coin} coin.` : ""}`);
  s.foundOnly = true;
  s.coin = null;
}

/** How a powered thing recharges, from its text. Sentences about another Tech Level are left aside. */
function rechargeIn(list, tech) {
  const all = plain(list.join(" ")).replace(/(low|muscle|self)[- ]?powered/gi, "");
  if ( /\bunpowered\b/i.test(all) && !/\bpowered\b/i.test(all.replace(/\bunpowered\b/gi, "")) ) return power(null);
  if ( !/\bpowered\b|\brecharges? after\b/i.test(all) ) return power(null);
  const about = all.split(/(?<=[.!?])\s+/).map(t => ({ t, levels: [...t.matchAll(/(?:Tech Levels?|TL) ?(\d)(?: and (\d))?/gi)].flatMap(m => [m[1], m[2]].filter(Boolean).map(Number)) }));
  const levelled = about.some(s => s.levels.length && /powered/i.test(s.t));
  const t = (levelled && tech !== null ? about.filter(s => s.levels.includes(tech)) : about).map(s => s.t).join(" ");
  if ( !/\bpowered\b|\brecharges? after\b/i.test(t) ) return power(null);
  const m = t.match(REST), fixed = /(?:cannot|can't|can’t) be discharged(?! normally)/i.test(t);
  if ( m ) return power((m[1] ?? m[2]).toLowerCase(), fixed ? "It cannot be discharged." : "", !fixed);
  if ( fixed ) return power("break", "It cannot be discharged.", false);
  if ( /(?:does|do) not recharge/i.test(t) ) return power("special", "It does not recharge.");
  return power("special", "The book gives no recharge time.");
}

function helps(text) {
  const m = plain(text.join(" ")).match(new RegExp(`\\b(${ATTRIBUTES.join("|")})\\s*\\((${SKILLS.join("|")})\\)`, "i"));
  if ( m ) return { attribute: m[1].toLowerCase(), skill: m[2].toLowerCase(), note: "" };
  const s = plain(text.join(" ")).match(new RegExp(`\\b(${SKILLS.join("|")}) (?:skill )?tests?\\b`, "i"));
  return { attribute: "", skill: s ? s[1].toLowerCase() : "", note: "" };
}
/** One weapon with several warheads, printed as a row for each: "Launcher - Concussion", "Launcher - Fusion". */
function joinHeads(rows) {
  for ( let i = 0; i < rows.length; i++ ) {
    const same = rows.filter(q => q.m.found && (q.m.found === rows[i].m.found) && q.m.extra && /\w [-–] \w/.test(cell(q.row, "name")));
    if ( same.length < 2 ) continue;
    const lists = same.map(q => qualities(cell(q.row, "qualities")).list.map(x => x.key)), shared = lists[0].filter(k => lists.every(l => l.includes(k)));
    const first = same[0];
    first.heads = same.map((q, j) => ({ label: q.m.extra, text: cell(q.row, "damage"), type: cell(q.row, "type"), only: lists[j].filter(k => !shared.includes(k)) }));
    first.shared = shared;
    first.m = { ...first.m, extra: "" };
    for ( const q of same.slice(1) ) rows.splice(rows.indexOf(q), 1);
  }
}
const usedUp = text => /\b(single[- ]use|used up|consumed|one use|can be used once)\b/i.test(plain(text.join(" ")));
/** Sentences that only point at a table. */
const pointers = html => html.replace(/(^|[.!?]\s+)(?:The )?profiles? for [^.]*?(?:table|section)[^.]*\.\s*/gi, "$1").trim();

export function readEquipment(book) {
  const map = describe(book), out = [], used = new Set(), seen = new Map();
  const add = (type, name, n, folder, system, notes) => {
    const e = entry(book, "Item", type, name, n, folder, { system });
    if ( seen.has(e.importId) ) return seen.get(e.importId);
    system.description += note(...notes);
    e.notes = notes;
    seen.set(e.importId, e); out.push(e);
    return e;
  };
  for ( const s of book.sections ) for ( const table of s.blocks.filter(b => b.kind === "table") ) {
    const has = k => table.columns.some(c => c.key === k);
    if ( !has("name") || !(has("rarity") || has("cost")) || has("quest") || has("scale") ) continue;
    const what = has("damage") ? "weapon" : has("protection") ? "armor" : "gear", heading = `${s.title} ${s.above.map(a => a.title).join(" ")}`;
    const rows = [];
    for ( const row of table.rows ) if ( /[A-Za-z]{3}/.test(cell(row, "name")) ) rows.push({ row, m: match(book, map, cell(row, "name")) });
    joinHeads(rows);
    const readService = (row, m) => {
      const level = cell(row, "name").match(/Tech Level (\d)/i), cost = cell(row, "cost"), name = m.found ? book.speller.name(m.found.title).replace(/^Hire:\s*/i, "") : m.name;
      const extra = level && /^Tech Level \d$/i.test(m.extra) ? `TL${level[1]}` : m.extra.replace(/,\s*Tech Level \d/i, "");
      if ( m.found ) used.add(m.found.k);
      const st = stock(level ? Number(level[1]) : 0, number(cost), number(cell(row, "rarity")));
      const per = cost.replace(/^\d+\s*/, "").toLowerCase();
      add("gear", extra ? `${name} (${extra})` : name, m.found?.n ?? table.n, ["Services"], { description: toHtml(m.found?.text ?? []), category: "service", kind: "service", stock: st, power: power(null), price: `${number(cost)}${per ? ` ${per}` : ""} coin` }, []);
    };
    for ( const { row, m, heads, shared } of rows ) {
      const { found, extra } = m, boxes = found?.boxes ?? [], techs = numbers(cell(row, "tech")), costs = numbers(cell(row, "cost")), rarities = numbers(cell(row, "rarity"));
      const conduit = /conduit/i.test(`${boxes[0]?.category ?? ""} ${cell(row, "category")}`) || (/conduit/i.test(s.title) && !boxes[0]?.category) || boxes.some(b => price(b.scards) !== null && price(b.coin) === null);
      const twins = rows.filter(q => key(q.m.name) === key(m.name)).length > 1, many = twins || (techs.length > 1);
      if ( found ) used.add(found.k);
      let base = found ? book.speller.name(found.title) : book.speller.name(m.name);
      const service = /\bservices?\b/i.test(heading) && (what === "gear") && !has("category");
      if ( service ) { readService(row, m); continue; }
      if ( extra && ((what !== "gear") || rows.filter(q => q.m.found === found).length > 1) ) base += ` (${key(extra).startsWith(single(found.k).slice(0, 6)) ? extra.split(" ").slice(1).join(" ") || extra : extra})`.replace(/\b([a-z])/g, c => c.toUpperCase());
      (techs.length ? techs : [null]).forEach((tech, i) => {
        const box = boxes.find(b => numbers(b.tech).includes(tech)) ?? boxes[0], notes = [], rarity = rarities[i] ?? rarities[0] ?? price(box?.rarity);
        const listed = what === "weapon" ? null : cell(row, "category"), category = categoryIn(listed || box?.category || "") || categoryIn(s.title) || categoryIn(heading);
        const { list: every, recharge } = qualities(cell(row, "qualities")), list = every.filter(q => (!shared || shared.includes(q.key)) && !/\bonly\)$/.test(q.key));
        const cost = costs[i] ?? costs[0] ?? null, own = box ? price(conduit ? box.scards : box.coin) : null, value = cost ?? own;
        const variant = extra && list.some(q => q.key === "ammo") && !/bomb/i.test(base);
        if ( !variant ) notes.push(...clashes(box, { tech, rarity, cost, category: listed }, conduit));
        if ( /\(3\)/.test(cell(row, "name")) && (what === "weapon") && !list.some(q => q.key === "ammo") ) { list.push({ key: "ammo", value: null }); notes.push("The table leaves out Ammo, but sells it in threes like everything else that is used up."); }
        const text = (found?.text ?? []).map(pointers), batch = (list.some(q => q.key === "ammo") || /\(3\)/.test(cell(row, "name")) || /\bbatch(?:es)? of (?:3|three)\b/i.test(plain(text.join(" ")))) && (what === "weapon") ? 3 : 1;
        const st = stock(tech, conduit ? null : value, rarity, { supply: price(box?.supply), scards: conduit ? value : price(box?.scards), batch });
        if ( variant ) { st.coin = st.scards = st.supplyCost = null; notes.push("The book gives no separate price for this ammunition."); }
        else foundOnly(st, box, notes, conduit);
        if ( !found ) notes.push("The book prints no entry of its own for this, only the row in the table.");
        const name = many ? `${base} (TL${tech})` : base, system = { description: toHtml(text), category, stock: st };
        if ( what === "gear" ) {
          const pow = rechargeIn(text, tech), kind = (usedUp(text) || /\bfood\b|\brations?\b/i.test(base)) && (pow.recharge === "none") && !techs[1] && !twins ? "consumable" : kindOf(`${heading} ${found?.section.above.map(a => a.title).join(" ") ?? ""}`, base, listed);
          if ( kind === "service" ) system.price = /\d/.test(box?.coin ?? "") ? box.coin.replace(/^(\d+)/, box.scards ? "$1 coin or scards" : "$1 coin") : "";
          add("gear", name, found?.n ?? table.n, FOLDER[kind] ?? ["Gear", titled(category)], { ...system, kind, power: pow, helps: helps(text) }, notes);
          return;
        }
        let pw = recharge, told = plain(text.join(" ")).match(REST);
        told = (told?.[1] ?? told?.[2])?.toLowerCase();
        if ( pw && told && (pw !== "special") && (pw !== told) ) notes.push(`The table prints a recharge on a ${pw[0].toUpperCase()}${pw.slice(1)}, the text on a ${told[0].toUpperCase()}${told.slice(1)}.`);
        if ( !pw && told && (what === "weapon") ) { pw = told; notes.push(`The table leaves out Powered. The text says it recharges after a ${told[0].toUpperCase()}${told.slice(1)} rest.`); }
        system.power = power(pw, pw === "special" ? "Needs its own power source: see the description." : "");
        system.qualities = list;
        if ( what === "armor" ) system.protection = { value: number(cell(row, "protection")) ?? 0, breaker: number(cell(row, "protection2")) ?? 0 };
        else {
          let type = cell(row, "type");
          if ( list.some(q => q.key === "mine") && !/mine/i.test(type) ) { notes.push(`The table prints it as ${type}; it is placed like every other mine.`); type = "Mine"; }
          system.damage = heads ? heads.flatMap(h => modesOf(h.type).map(mode => damage(mode, h.text, { label: h.label, only: h.only }))) : profiles(row.damage ?? [], type);
          // "Non-Lethal (Stunned only)" belongs to one of the profiles.
          for ( const q of every ) {
            const only = q.key.match(/^(.+?)\s*\((\w+) only\)$/);
            if ( only ) for ( const d of system.damage ) if ( key(d.injury) === key(only[2]) ) d.qualities = [...d.qualities, ...qualities(only[1]).list.map(x => x.key)];
          }
          system.ammoFor = variant ? book.speller.name(found.title) : "";
          system.loaded = true;
        }
        add(what, name, found?.n ?? table.n, [what === "weapon" ? "Weapons" : "Armor", titled(category)], system, notes);
      });
    }
  }
  // Entries with a price box that no table lists.
  for ( const e of map.values() ) {
    const boxes = e.boxes.filter(b => ("rarity" in b) || ("coin" in b) || ("scards" in b)).filter(b => !("scale" in b));
    if ( used.has(e.k) || !boxes.length ) continue;
    const heading = e.section.above.map(a => a.title).join(" "), kind = kindOf(heading, e.title, e.boxes[0]?.category);
    const sorts = boxes.length > 1 ? boxes : splitLevels(boxes[0]);
    for ( const box of sorts ) {
      const tech = price(box.tech), conduit = price(box.scards) !== null && (/conduit/i.test(box.category ?? "") || (price(box.coin) === null)), notes = [];
      const st = stock(tech, conduit ? null : price(box.coin), price(box.rarity), { supply: price(box.supply), scards: price(box.scards) });
      foundOnly(st, box, notes, conduit);
      const base = book.speller.name(e.title), name = (sorts.length > 1) && (new Set(sorts.map(b => b.tech)).size > 1) ? `${base} (TL${tech})` : base, category = kind === "service" ? "service" : categoryIn(box.category ?? "") || (kind === "saddle" ? "handmade" : "");
      const folder = FOLDER[kind] ?? ["Gear", titled(category)];
      const system = { description: toHtml(e.text), category, kind, stock: st, power: kind === "service" ? power(null) : rechargeIn(e.text, tech) };
      if ( kind === "service" ) system.price = /\d/.test(box.coin ?? "") ? box.coin.replace(/^(\d+)/, box.scards ? "$1 coin or scards" : "$1 coin") : "";
      add("gear", name, e.n, folder, system, notes);
    }
  }
  return out;
}

function kindOf(heading, name, category = "") {
  if ( /service/i.test(category) ) return "service";
  if ( /saddle|harness/i.test(name) ) return "saddle";
  if ( /\bimplant/i.test(heading) ) return "implant";
  if ( /\brigs?\b/i.test(heading) || /\brig$/i.test(name) ) return "rig";
  if ( /\bservices?\b|hirelings?/i.test(heading) ) return "service";
  return "tool";
}

/** One box for two Tech Levels: "2 or 3" with a price for each. */
function splitLevels(box) {
  const techs = numbers(box.tech);
  if ( techs.length < 2 ) return [box];
  const nth = (v, i) => { const l = numbers(v); return l.length ? String(l[i] ?? l[0]) : v; };
  return techs.map((t, i) => ({ ...box, tech: String(t), coin: nth(box.coin, i), scards: nth(box.scards, i), rarity: nth(box.rarity, i) }));
}
