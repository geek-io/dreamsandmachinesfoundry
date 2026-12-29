/** The tilted, hand-lettered cards: people, creatures, machines and vehicles, with the action tables printed beside them. */
import { entry, textOf } from "./book.mjs?v=0.1.7";
import { damage, power, qualities, stock } from "./equipment.mjs?v=0.1.7";
import { key, plain, toHtml } from "./layout.mjs?v=0.1.7";
import { ATTRIBUTES, distance, number, numbers, SKILLS, titleCase } from "./text.mjs?v=0.1.7";

const LABEL = /^(PERSONAL( THREAT)?|DEFEAT|MIGHT|QUICKNESS|INSIGHT|RESOLVE|MOVE|FIGHT|SNEAK|TALK|OPERATE|STUDY|SURVIVE|SPECIAL( ABILITIES)?|WEAPONS|ACTIONS|DEFAULT|TECH( LEVEL)?|COIN|RARITY|TRUTHS|SCALE|PROTECTION|COVER|SPEED|PASSENGERS|QUALITIES)$/;
const STENCIL = /Burnaby|Stencil/i;

/* -------------------------------------------- */
/*  Reading a card                              */
/* -------------------------------------------- */

/** All cards of a page: { name, values: { LABEL: "text\nby line" }, order: [labels], n } */
export function readCards(page) {
  if ( page.given?.length ) return page.given;
  const keep = page.cards.filter((r, i, all) => !all.some((o, j) => (o !== r) && (o.f === r.f) && (Math.abs(o.a - r.a) < 1) && (o.x - 1.5 <= r.x) && (r.x + r.w <= o.x + o.w + 1.5) && (Math.abs(along(o, r)) < 3)
    && o.t.includes(r.t.trim()) && ((o.t.trim().length > r.t.trim().length) || ((o.t.trim() === r.t.trim()) && (j < i)))));
  const cards = [];
  let card = null;
  for ( const r of keep ) {
    const t = r.t.trim(), label = STENCIL.test(r.f) || (page.photo && LABEL.test(t.replace(/:$/, "")));
    if ( !t ) continue;
    if ( !label && !strip(card) && (r.s >= 15) && /[A-Za-z]{3}/.test(t) && (t === t.toUpperCase()) && !/INJUR|N\/A/.test(t) ) {
      if ( card && !card.labels.length ) card.name += ` ${t}`;
      else cards.push(card = { name: t, n: page.n, labels: [], hand: [] });
      continue;
    }
    if ( card ) (label ? card.labels : card.hand).push(r);
  }
  return cards.filter(c => c.labels.length).map(upright);
}

/** Has the card so far only the strip with its threat? Large words are its truths then, not a new name. */
const strip = card => !!card?.labels.length && card.labels.every(l => /^(PERSONAL|DEFEAT)/.test(l.t.trim()));
/** How far apart two runs are across the direction they are written in. */
function along(o, r) { const a = o.a * Math.PI / 180; return (r.y - o.y) * Math.cos(a) - (r.x - o.x) * Math.sin(a); }

function upright(card) {
  const a = card.labels[0].a * Math.PI / 180, turn = r => ({ t: r.t.trim(), x: r.x * Math.cos(a) + r.y * Math.sin(a), y: r.y * Math.cos(a) - r.x * Math.sin(a) });
  const labels = card.labels.map(r => ({ ...turn(r), t: r.t.trim().replace(/\s*:$/, "") })), cells = new Map(labels.map(l => [l, []]));
  // The truths of a major foe stand in words between its threat and its Attributes, over the whole width.
  const might = labels.find(l => l.t === "MIGHT"), truths = [];
  for ( const h of card.hand.map(turn) ) {
    if ( might && (h.y < might.y + 2) && /[a-z]{2}/i.test(h.t) && !/injur/i.test(h.t) ) { truths.push(h); continue; }
    let best = null;
    for ( const l of labels ) {
      if ( h.y < l.y + 4 ) continue;
      const right = Math.min(...labels.filter(m => (Math.abs(m.y - l.y) < 8) && (m.x > l.x + 3)).map(m => m.x), 9999);
      if ( (h.x >= l.x - 24) && (h.x < right - 14) && (!best || (l.y > best.y + 4)) ) best = l;
    }
    if ( best ) cells.get(best).push(h);
  }
  const values = truths.length ? { "MAJOR TRUTHS": linesOf(truths) } : {};
  for ( const [l, list] of cells ) values[values[l.t] ? `${l.t} 2` : l.t] = linesOf(list);
  return { name: card.name.replace(/\s+/g, " ").trim(), n: card.n, values, order: labels.map(l => l.t) };
}
function linesOf(list) {
  const rows = [];
  for ( const h of [...list].sort((a, b) => a.y - b.y) ) (rows.at(-1) && (Math.abs(rows.at(-1)[0].y - h.y) < 5)) ? rows.at(-1).push(h) : rows.push([h]);
  return rows.map(r => r.sort((a, b) => a.x - b.x).map(h => h.t).join(" ")).join("\n");
}

/* -------------------------------------------- */
/*  What the cards say                          */
/* -------------------------------------------- */

const joined = text => text.replace(/\u00a0/g, " ").replace(/(\w)- ?\n([a-z])/g, "$1-$2").replace(/\n/g, " ").replace(/\s+/g, " ").replace(/ ([,.;:)])/g, "$1").trim();
const none = text => !text || /^none\.?$/i.test(text.trim());

/** "Name: text" paragraphs. */
function entries(text) {
  if ( none(text) ) return [];
  const out = [];
  for ( const raw of text.replace(/\((group) ?\n ?only\)/gi, "($1 only)").split("\n") ) {
    // "Armor Plating Protection 8" lost its colon.
    let line = raw.replace(/^(\*?Armou?r[ \w]*?) (Protection \d)/, "$1: $2");
    // A name over two lines: "Suppressive" and "Fire: …".
    const last = out.at(-1)?.lines, half = last?.at(-1) ?? "";
    if ( /^[A-Z][\w’'-]*:/.test(line) && !/^Personal/.test(line) && /^[A-Z][\w’' -]{2,30}$/.test(half) && ((last.length === 1) || /[.!?)]\s*$/.test(last.at(-2) ?? "")) ) { last.pop(); line = `${half} ${line}`; }
    const m = line.match(/^(\*?[A-Z][\w’'\-, ]*?(?:: [A-Z]\w+)?(?: \([\w ]+\))?) ?:\s*(.*)$/), before = out.at(-1)?.lines.at(-1) ?? "";
    // The word before a colon is only a name when the sentence above it is finished.
    if ( m && (m[1].length < 48) && !/^(Threat|Spirit|Momentum)$/.test(m[1]) && (!out.length || !before || (m[1] === "Personal Threat") || /[.!?)\d]\s*$/.test(before) || /^[A-Z][\w’'-]+$/.test(m[1])) ) out.push({ name: m[1].replace(/^\*/, ""), lines: [m[2]] });
    else if ( out.length ) out.at(-1).lines.push(line);
    else out.push(/^[A-Z][\w’' -]{2,30}$/.test(line) ? { name: "", lines: [line] } : { name: line, lines: [] });
  }
  return out.filter(e => e.name || e.lines.length).map(e => ({ name: (e.name || e.lines.shift()).trim(), text: joined(e.lines.join("\n")) }));
}
const sentence = text => {
  let t = text[0] ? text[0].toUpperCase() + text.slice(1) : "";
  if ( (t.match(/\(/g) ?? []).length > (t.match(/\)/g) ?? []).length ) t += ")";
  return `<p>${t.replace(/&(?!\w+;)/g, "&amp;")}${t && !/[.!?)]$/.test(t) ? "." : ""}</p>`;
};
const threatCost = text => Number(text.match(/spends? (?:its action[^.]*?)?(\d)(?! ?(?:-|, ?\d|,? or)) Threat/i)?.[1] ?? text.match(/cost of (\d) Threat/)?.[1] ?? 0);

const ability = (name, text) => ({ name, type: "ability", system: { description: sentence(text), cost: { threat: 0, momentum: 0 }, rules: [] } });
const action = (name, description, more = {}) => ({ name, type: "action", system: { description, range: { from: null, to: null }, attribute: "", skill: "", difficulty: 1, damage: [], qualities: [], cost: 0, ...more } });

const DISTANT = /bow|pulser|repeater|javelin|bolas|rocks|spit|laser|spores|thrower|pulse|cannon|gun|rifle/i;
/** "Snapping Jaws (melee): Crushed 4, Breaker Claws (melee): …" as weapons. */
function weapons(text, equipment) {
  if ( none(text) ) return [];
  const t = joined(text).replace(/(\w)(melee|ranged)\)/g, "($2)").replace(/melee\s*\/\s*ranged/gi, "melee/ranged").replace(/Electro-\s*spear/gi, "Electrospear").replace(/Long-\s+ranged/gi, "Long-ranged");
  const heads = [...t.matchAll(/(?:^|(?<=[\s,.\])]))([A-Z][\w’'-]*(?:[ -](?:of|the|and|[A-Z(])[\w’'-]*)*)(?: ?\((melee|ranged|melee\/ranged)\))?: ?(?=[A-Z])/g)].filter(m => !/^(Threat|Spirit)$/.test(m[1]));
  return heads.map((m, i) => {
    // The name must not swallow the qualities of the weapon before it.
    const name = m[1].replace(/^(?:(?:Powered|Quiet|Scary|Breaker|Burst|Loud|Heavy|Long[- ][Rr]anged?|Non-[Ll]ethal)\s+)+(?=[A-Z])/, "").trim(), extra = m[1].slice(0, m[1].length - name.length);
    return { name, mode: m[2], body: t.slice(m.index + m[0].length, heads[i + 1]?.index ?? t.length).trim(), extra };
  }).map((w, i, all) => weapon(w.name, w.mode, all[i + 1]?.extra ? `${w.body} ${all[i + 1].extra}` : w.body, equipment));
}
function weapon(name, mode, body, equipment) {
  let text = body.replace(/[\s.,]+$/, ""), special = "";
  const stop = text.search(/\. /);
  if ( stop > 0 ) { special = `${text.slice(stop + 2).replace(/\.$/, "")}.`; text = text.slice(0, stop); }
  const parts = text.split(/,\s*/), modes = mode === "melee/ranged" ? ["melee", "ranged"] : [mode ?? (DISTANT.test(name) ? "ranged" : "melee")];
  // "Breaker 3": a quality stands where the Injury should be.
  const odd = parts[0].match(/^(Breaker|Burst|Scary|Quiet) (\d)$/i);
  if ( odd ) { parts[0] = `Injured ${odd[2]}`; parts.push(odd[1]); }
  const list = modes.flatMap(m => parts[0].split(/\s+or\s+/).map(p => damage(m, p, { special })));
  for ( const d of list ) if ( list.length > 1 ) d.label = modes.length > 1 ? titleCase(d.mode.toUpperCase()) : d.injury;
  const known = equipment.find(e => (e.type === "weapon") && (key(e.name) === key(name))), powered = parts.slice(1).some(p => /^powered/i.test(p));
  const st = { ...stock(known?.system.stock.techLevel ?? 0, null, null), equipped: true };
  return { name, type: "weapon", system: {
    description: special ? sentence(special) : "", category: known?.system.category ?? "", stock: st, damage: list, ammoFor: "", loaded: true,
    power: powered ? power(known && (known.system.power.recharge !== "none") ? known.system.power.recharge : "special", known ? "" : "Recharges by the Recharge action, or as the GM decides.") : power(null),
    qualities: qualities(parts.slice(1).filter(p => !/^powered/i.test(p)).join(", ")).list
  } };
}

/** Protection printed as an ability: "Armored: Protection 2 (reduced to 1 vs Breaker attacks)". */
function protection(list) {
  for ( const { name, text } of list ) {
    const m = text.match(/Protect(?:ion|ed)(?: of)? (\d)/i);
    if ( !m || !/armou?r|carapace|hide|nano-insides|shell|plating/i.test(name) ) continue;
    const value = Number(m[1]), rest = text.slice(m.index + m[0].length), q = rest.match(/(\d) (?:vs|against)|(?:to|reduced to|Protection) (\d)|\((\d)/);
    if ( /does not affect/i.test(text) ) return { value, breaker: value };
    return { value, breaker: q ? Number(q[1] ?? q[2] ?? q[3]) : Math.floor(value / 2) };
  }
  return { value: 0, breaker: 0 };
}

/* -------------------------------------------- */
/*  Action tables                               */
/* -------------------------------------------- */

const range = text => { const n = numbers(plain(text).replace(/[–—]/g, "-")); return n.length ? { from: n[0], to: n[1] ?? n[0] } : null; };
export const isActions = t => t.rows.every(r => plain((r.action ?? []).join(" ")).length < 40) && t.columns.some(c => c.key === "action") && t.columns.some(c => c.key === "roll") && t.columns.some(c => c.key === "text");

/** The rows of an ACTION / D20 ROLL / DESCRIPTION table as action items. */
export function actionsOf(table) {
  return table.rows.map(row => {
    const name = titleCase(plain((row.action ?? []).join(" ")).toUpperCase() === plain((row.action ?? []).join(" ")) ? plain(row.action.join(" ")) : plain((row.action ?? []).join(" ")));
    const html = (row.text ?? []).join(" "), t = plain(html), test = new RegExp(`\\b(${ATTRIBUTES.join("|")}) ?\\((\\w+)\\)`, "gi");
    let at = t.match(new RegExp(`\\b(${ATTRIBUTES.join("|")}) ?\\((\\w+)\\): \\d+ \\(\\d\\)`, "i"));
    // The test the machine makes, not the one its target makes against it.
    if ( !at ) for ( const m of t.matchAll(test) ) if ( !/(must (?:pass|test|succeed)|opposed by|against the target|contested by|vs the target)[^.]{0,40}$/.test(t.slice(0, m.index)) ) { at = m; break; }
    const list = [], qs = [];
    for ( const m of t.matchAll(/(?:([A-Z][\w\- ’]+): )?(Melee|Ranged)(?: [Aa]ttack)?[,;] ([^.]*)/g) ) for ( const part of m[3].split(",").map(p => p.trim()) ) {
      const q = part.match(/^([A-Za-z -]+?) (\d)(?: \[x(\d)\])?$/);
      if ( q ) list.push(damage(m[2].toLowerCase(), `${q[1][0].toUpperCase()}${q[1].slice(1)}${q[3] ? ` [x${q[3]}]` : ""} ${q[2]}`, { label: (m[1] ?? "").replace(/^.*\) /, "").trim() }));
      else if ( part ) qs.push(...qualities(part).list);
    }
    const skill = at ? at[2].toLowerCase().replace(/^survival$/, "survive") : "", hard = at ? t.match(/Difficulty (?:of )?(\d)/) : null;
    return action(name[0] ? name[0].toUpperCase() + name.slice(1) : "?", toHtml([html]), {
      range: range((row.roll ?? []).join(" ")) ?? { from: null, to: null }, attribute: at ? at[1].toLowerCase() : "", skill: SKILLS.includes(skill) ? skill : "", difficulty: hard ? Number(hard[1]) : 1, damage: list, qualities: qs,
      cost: /^(?:[^.]*\. )?Spend 1 Threat to make/.test(t) ? threatCost(t) : 0
    });
  });
}

/* -------------------------------------------- */
/*  People, creatures and machines              */
/* -------------------------------------------- */

const blank = list => Object.fromEntries(list.map(k => [k, { value: null }]));
const truth = (text, kind = "personal") => ({ text, kind, effect: "", count: 1, origin: "", temporary: false });
const SIZES = { small: "small", medium: "medium", large: "large" };
const FUNCTIONS = { industrial: "industrial", civilsecurity: "civilSecurity", militarycombat: "militaryCombat", militarysupport: "militarySupport" };
const FUNCTION_NAME = { industrial: "Industrial", civilSecurity: "Civil Security", militaryCombat: "Military Combat", militarySupport: "Military Support" };

/** Where a card belongs: by the chapter it stands in, or by what it says about itself. */
const NATURAL = /\b(bite|claws?|jaws?|fangs?|tusks?|sting(er)?|horns?|hooves|teeth|beak|tail|maw|spit|thorns?|talons?|mandibles?|spores?|vines?|roots?|casque|skull)\b/i;
function group(name, items, values, above) {
  const all = Object.values(values).join(" "), arms = items.filter(i => i.type === "weapon").map(i => i.name);
  if ( /thrall/i.test(name) ) return "Thralls";
  if ( /\bmech\b|waker|gorgon|excavator|drilling/i.test(name) ) return "Wakers and mechs";
  if ( /nanogram|loci\b|genius|nano-?(?:wisp|geist)|nanite/i.test(name) || /incorporeal|nanogram/i.test(all) ) return "Nanograms";
  if ( arms.some(a => NATURAL.test(a)) || /creatures?|animals?|beasts?|fauna|flora/i.test(above) || /beast|creature|predator|\bmount\b/i.test(all) ) return "Creatures";
  if ( /thralls?\b/i.test(above) ) return "Thralls";
  if ( /robots?\b|drones?\b/i.test(`${name} ${above}`) ) return "Robots";
  return "People";
}

/** The text printed about a card: the section with its name, or the first paragraphs that speak of it. */
function about(book, name, n) {
  const k = key(name), one = k.replace(/^(bandof|groupof)|group$/g, "").replace(/s$/, ""), near = s => (s.n >= n - 2) && (s.n <= n + 1), rich = s => textOf(s).map(plain).join("").length > 60;
  const sorted = list => list.sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n)), bare = s => key(s.title).replace(/statsandstrategy$/, "").replace(/^the/, "").replace(/s$/, "");
  const fits = sorted(book.sections.filter(s => s.title && near(s) && [k.replace(/^the/, "").replace(/s$/, ""), one].includes(bare(s)) && rich(s)))[0] ?? sorted(book.sections.filter(s => s.title && near(s) && (one.length > 4) && key(s.title).includes(one) && rich(s)))[0];
  if ( fits ) return { list: textOf(fits), section: fits };
  const blocks = book.pages.filter(p => (p.n >= n - 1) && (p.n <= n + 1)).flatMap(p => p.blocks).filter(b => (b.kind === "text") && (b.text.length > 80));
  const word = key(name.split(/\s+/).sort((a, b) => b.length - a.length)[0]);
  const said = [one, word].map(w => blocks.filter(b => key(b.text).includes(w)).slice(0, 2)).find(l => l.length) ?? [];
  return { list: said.map(b => b.html), section: null };
}

export function readCast(book, { equipment = [] } = {}) {
  const out = [], sizes = {}, functions = {}, cards = book.pages.flatMap(readCards);
  // The threat and defeat numbers of a major foe stand on a strip of their own, above the card.
  for ( let i = 0; i < cards.length; i++ ) {
    const c = cards[i], next = cards[i + 1], has = (q, ...ls) => q && ls.some(l => Object.keys(q.values).some(k => k.startsWith(l)));
    if ( has(c, "PERSONAL") && !has(c, "MIGHT") && has(next, "MIGHT") && !has(next, "PERSONAL") ) { next.values = { ...c.values, ...next.values }; next.name = c.name; cards.splice(i, 1); }
  }
  const tables = book.sections.flatMap(s => s.blocks.filter(b => (b.kind === "table") && isActions(b)).map(t => ({ t, s, taken: false })));
  for ( const s of tables ) {
    const f = FUNCTIONS[key(s.s.title)];
    if ( f && s.s.above.some(a => /waker/i.test(a.title)) ) { functions[f] = { items: actionsOf(s.t), text: textOf(s.s), n: s.t.n }; s.taken = true; }
  }
  const seen = new Map(), majors = cards.filter(q => "MIGHT" in q.values);
  cards.forEach((c, i) => {
    const v = c.values;
    if ( "SPEED" in v || "PASSENGERS" in v ) { out.push(vehicle(book, c)); return; }
    const find = start => Object.keys(v).find(k => k.startsWith(start)), special = v[find("SPECIAL")] ?? "", list = entries(special);
    const size = c.name.match(/^(SMALL|MEDIUM|LARGE) WAKER$/i)?.[1].toLowerCase();
    const major = find("MIGHT") !== undefined, abilities = list.filter(e => !/^Personal Threat$/i.test(e.name));
    const system = {
      tier: major ? "major" : "normal", role: "enemy", truths: [], primary: { attributeValue: 9, skillValue: 2 }, default: { attributeValue: 8, skillValue: 1 }, attributes: blank(ATTRIBUTES), skills: blank(SKILLS),
      personalThreat: { value: 0, max: 0 }, injuriesToDefeat: { value: 0, max: 1, note: "" }, protection: protection(list), group: { size: 1, leader: "" }, waker: { size: "small", function: "industrial", condition: "intact" }, price: { coin: null, scards: null, rarity: null }, gmNotes: ""
    };
    const notes = c.unread ? ["Some of its numbers could not be read from the picture and stand at 0. Compare it with the page."] : [];
    let threat = number(list.find(e => /^Personal Threat$/i.test(e.name))?.text) ?? 0;
    if ( major ) {
      const n = numbers(v[find("PERSONAL")]), d = numbers(v[find("DEFEAT")]);
      threat = n[0] ?? 0;
      system.injuriesToDefeat.max = d[0] ?? n[1] ?? 1;
      for ( const a of ATTRIBUTES ) system.attributes[a].value = number(v[a.toUpperCase()]);
      for ( const s of SKILLS ) system.skills[s].value = number(v[s.toUpperCase()]);
      const loose = (v["MAJOR TRUTHS"] ?? "").split("\n").map(l => l.trim()).filter(Boolean), whole = loose.join(" ");
      system.truths = (/,| [-–] /.test(whole) ? whole.split(/,\s*(?=\p{L})| [-–] /u) : loose).map(t => truth(titleCase(t.trim()))).filter(t => t.text);
    } else {
      const lines = c.order.filter(l => !/^(DEFAULT|WEAPONS|ACTIONS|SPECIAL)/.test(l)), own = lines.join(" "), p = lines.flatMap(l => numbers(v[l])), q = numbers(v.DEFAULT);
      const [a, s, da, ds] = [...p.slice(0, 2), ...(q.length ? q : p.slice(2))];
      system.primary = { attributeValue: a ?? 9, skillValue: s ?? 2 };
      system.default = { attributeValue: da ?? 8, skillValue: ds ?? 1 };
      if ( own ) system.truths = [truth(titleCase(own))];
    }
    system.personalThreat = { value: threat, max: threat };
    const items = abilities.map(e => ability(e.name, e.text));
    if ( !major ) {
      items.push(...weapons(v[find("WEAPONS")], equipment));
      items.push(...entries(v[find("ACTIONS")]).map(e => action(e.name, sentence(e.text), { cost: threatCost(e.text) })));
    }
    if ( size ) { sizes[size] = { system, items, n: c.n, name: c.name }; return; }
    let name = book.speller.name(c.name);
    // The action table of a major foe: the first free one from here to the next major card.
    if ( major ) {
      const next = cards.slice(i + 1).find(q => "MIGHT" in q.values)?.n ?? Infinity;
      const mine = q => !q.taken && (q.t.n >= c.n - 1) && (q.t.n <= c.n + 10) && key(q.s.title).includes(key(name).replace(/^the/, ""));
      const t = tables.find(mine) ?? tables.find(q => !q.taken && (q.t.n >= c.n - 1) && (q.t.n <= Math.min(next, c.n + 4)) && !majors.some(m => (m !== c) && key(q.s.title).includes(key(m.name).replace(/^the/, ""))));
      if ( t ) { t.taken = true; items.push(...actionsOf(t.t)); }
      else notes.push("No action table was found for it.");
    }
    if ( /\bgroup\b|\bband of\b/i.test(name) ) { system.group.size = 4; notes.push("The book gives no number for the group. It starts at four; change it to fit the scene."); }
    const { list: told, section } = about(book, name, c.n), above = section ? [section, ...section.above].map(s => s.title).join(" ") : book.sections.filter(s => s.n <= c.n && s.title).at(-1)?.above.map(s => s.title).join(" ") ?? "";
    system.description = toHtml(told.map(h => h.replace(/^<b>(.*)<\/b>$/, "$1")));
    const e = entry(book, "Actor", "npc", name, c.n, [group(name, items, v, above)], { system, items, notes });
    // The same card printed twice: the one that stands under its own heading is the real one, not an example.
    const own = section && key(section.title).startsWith(key(name).slice(0, 5)) && (section.n === c.n), old = seen.get(e.importId);
    if ( old && (old.own || !own) ) return;
    if ( old ) out.splice(out.indexOf(old.e), 1);
    seen.set(e.importId, { e, own });
    out.push(e);
  });
  out.push(...wakers(book, sizes, functions), ...shared(book));
  return out;
}

/** The machines the book builds from a size and a function, and the parts they are made of. */
function wakers(book, sizes, functions) {
  const out = [], part = (item, n, folder, flag, suffix) => {
    const e = entry(book, "Item", item.type, item.name, n, ["Wakers", folder], { system: structuredClone(item.system), flags: { waker: flag } });
    e.importId += `-waker-${suffix}`;
    out.push(e);
  };
  for ( const [size, s] of Object.entries(sizes) ) {
    const truths = s.system.truths.map(t => t.text);
    for ( const t of s.system.truths ) t.origin = "waker";
    s.items.forEach((item, i) => part(item, s.n, `Size: ${titleCase(size.toUpperCase())}`, { size, ...(i ? {} : { truths }) }, size));
  }
  for ( const [f, g] of Object.entries(functions) ) for ( const item of g.items ) part(item, g.n, `Function: ${FUNCTION_NAME[f]}`, { function: f }, key(FUNCTION_NAME[f]) === f.toLowerCase() ? FUNCTION_NAME[f].toLowerCase().replace(" ", "-") : f);
  const at = book.sections.find(s => /^wakercondition$/.test(key(s.title)));
  if ( at ) for ( const s of book.sections.filter(q => q.above.includes(at) || q === at) ) {
    const k = key(s.title);
    if ( ["intact", "damaged", "decrepit", "sheltered"].includes(k) ) part(ability(titleCase(s.title), plain(textOf(s).join(" "))), s.n, "Condition", { condition: k }, "");
  }
  for ( const e of out ) e.importId = e.importId.replace(/-$/, "");
  for ( const [size, s] of Object.entries(sizes) ) for ( const [f, g] of Object.entries(functions) ) {
    const system = structuredClone(s.system);
    Object.assign(system, { tier: "waker", waker: { size, function: f, condition: "intact" } });
    system.description = toHtml([...textOf(book.sections.find(q => (key(q.title) === size) && q.above.some(a => /waker/i.test(a.title))) ?? { blocks: [] }), ...g.text]);
    const name = `${titleCase(size.toUpperCase())} ${FUNCTION_NAME[f]} Waker`, items = [...s.items.map(i => [i, { size }]), ...g.items.map(i => [i, { function: f }])].map(([i, waker]) => ({ ...structuredClone(i), flags: { waker } }));
    out.push(entry(book, "Actor", "npc", name, Math.min(s.n, g.n), ["Wakers and mechs"], { system, items, notes: ["Put together from the size and function the book prints. Change either on its sheet and the rest follows."] }));
  }
  return out;
}

/** Abilities and actions that many cards share: their own chapter of headings. */
function shared(book) {
  const out = [];
  for ( const s of book.sections ) {
    const over = s.above.map(a => key(a.title)), kind = over[0] === "specialabilities" ? "ability" : over[0] === "actions" ? "action" : null;
    if ( !kind || (s.size > 13) || !over.some(k => /npc|nonplayer/.test(k)) ) continue;
    const list = textOf(s), t = plain(list.join(" "));
    if ( !list.length ) continue;
    const item = ability(book.speller.name(s.title), "");
    item.system.description = toHtml(list);
    const incorporeal = /^incorporeal$/i.test(item.name) || (kind === "ability");
    if ( !incorporeal ) {
      const at = t.match(new RegExp(`\\b(${ATTRIBUTES.join("|")}) ?\\((${SKILLS.join("|")})\\)`, "i")), attack = t.match(/makes? an? (melee|ranged) attack/i);
      item.type = "action";
      item.system = action("", item.system.description, { attribute: at?.[1].toLowerCase() ?? (attack ? (/melee/i.test(attack[1]) ? "might" : "quickness") : ""), skill: at?.[2].toLowerCase() ?? (attack ? "fight" : ""), difficulty: Number(t.match(/Difficulty (?:of )?(\d)/)?.[1] ?? 1), cost: threatCost(t) }).system;
    }
    out.push(entry(book, "Item", item.type, item.name, s.n, ["Shared", item.type === "action" ? "Actions" : "Abilities"], { system: item.system }));
  }
  return out;
}

/* -------------------------------------------- */
/*  Vehicles                                    */
/* -------------------------------------------- */

const VEHICLE = { cumbersome: "cumbersome", highperformance: "highPerformance", hover: "hover", resilient: "resilient", rugged: "rugged", roadspeed: "roadSpeed", singleseat: "singleSeat", tough: "tough" };

function vehicle(book, c) {
  const get = start => { const k = Object.keys(c.values).find(l => l.startsWith(start)); return k ? c.values[k] : ""; };
  const cover = joined(get("COVER")).toLowerCase().match(/^(\w+)\s*(\d+)?/), guard = numbers(get("PROTECTION")), name = book.speller.name(c.name);
  // The first line, and the next while a comma asks for it. What follows is a note scribbled on the card.
  const lines = get("QUALITIES").split("\n");
  let quality = lines.shift() ?? "";
  while ( /,\s*$/.test(quality) && lines.length ) quality += ` ${lines.shift()}`;
  const list = joined(quality).split(",").map(q => q.trim().match(/^([A-Za-z -]+?)\s*(\d+)?\.?$/)).filter(Boolean).map(m => ({ key: VEHICLE[key(m[1])] ?? m[1], value: m[2] ? Number(m[2]) : null })).filter(q => !/^none$/i.test(q.key));
  const k = key(c.name), section = book.sections.filter(s => (s.size > 11) && (s.size < 15) && (Math.abs(s.n - c.n) < 3)).find(s => key(s.title.replace(/\(.*/, "")) === k) ?? book.sections.find(s => (Math.abs(s.n - c.n) < 3) && (distance(key(s.title), k, 2) <= 1));
  const said = section ? textOf(section) : about(book, name, c.n).list, animals = plain(said.join(" ")).match(/\b(?:drawn|pulled) by (?:an? |one |a single )?(two|pair)?/i);
  // "Ranged, Plasma Burn [x2] 4." under the name of a mounted gun.
  const gun = get("WEAPONS").match(/^(.+)\n(Melee|Ranged),\s*([^.]+)\.?\s*([\s\S]*)$/i);
  const items = gun ? [weapon(gun[1].trim(), gun[2].toLowerCase(), `${joined(gun[3])}, ${joined(gun[4]).replace(/Powered \((\w+)\)/, "Powered")}`, [])] : [];
  if ( gun ) { items[0].system.power = power(gun[4].match(/Powered \((\w+)\)/)?.[1].toLowerCase() ?? null); items[0].system.category = "military"; }
  return entry(book, "Actor", "vehicle", name, section?.n ?? c.n, animals ? ["Animal-drawn"] : [], { items, system: {
    description: toHtml(said), stock: stock(number(get("TECH")), number(get("COIN")), number(get("RARITY"))), truths: get("TRUTHS") ? [truth(joined(get("TRUTHS")), "equipment")] : [], speed: number(get("SPEED")) ?? 1, scale: number(get("SCALE")) ?? 1,
    protection: { value: guard[0] ?? 0, breaker: guard[1] ?? 0 }, cover: { type: cover?.[1] ?? "exposed", value: Number(cover?.[2] ?? 0) }, passengers: number(get("PASSENGERS").replace(/(\d) (\d)/, "$1$2")) ?? 0, qualities: list, drawnBy: animals ? (animals[1] ? 2 : 1) : 0, gmNotes: ""
  } });
}
