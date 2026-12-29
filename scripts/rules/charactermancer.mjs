/** The character creator's rules: what each choice gives, what is still open and what growth buys (Player's Guide 91-129). No Foundry globals. */
import { ATTRIBUTES, SKILLS } from "../config.mjs?v=0.1.9";
import { GROWTH_MAX, bondCount, derive, growthCost } from "./creation.mjs?v=0.1.9";

export const STEPS = ["origin", "archetype", "temperament", "talents", "equipment", "bonds", "finish", "growth", "review"];
export const START_COIN = 2;
const START = { attribute: 6, skill: 1 }, TOP = { attribute: 16, skill: 6, techLevel: 6 };

const plain = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
const key = name => plain(name).toLowerCase();
const base = name => key(name).replace(/\s*\([^)]*\)/g, "");
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const names = (text, list) => list.filter(n => n && new RegExp(`(^|[^\\w])${escape(key(n))}($|[^\\w])`).test(key(text)));
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3 };
const numberIn = text => WORDS[text?.toLowerCase()] ?? (Number(text) || 0);

/* -------------------------------------------- */
/*  The catalog                                 */
/* -------------------------------------------- */

/**
 * Everything there is to choose from. Entries come best first: a second one of the same name is only another way to find the first.
 * @param {{uuid, type, name, img, system, copyOf?}[]} entries
 */
export function makeCatalog(entries) {
  const kept = new Map(), byUuid = new Map();
  for ( const e of entries ) {
    const id = `${e.type}|${key(e.name)}|${e.type === "talent" ? key(e.system.from) : ""}`;
    if ( !kept.has(id) ) kept.set(id, e);
    for ( const uuid of [e.uuid, e.copyOf] ) if ( uuid && !byUuid.has(uuid) ) byUuid.set(uuid, kept.get(id));
  }
  const list = [...kept.values()].sort((a, b) => a.name.localeCompare(b.name));
  const find = (types, name) => list.find(e => types.includes(e.type) && (key(e.name) === key(name)));
  return {
    list, of: type => list.filter(e => e.type === type), get: uuid => byUuid.get(uuid) ?? null, find,
    /** An entry another one points at. A link that leads nowhere is followed by its name. */
    follow: (grant, types) => byUuid.get(grant.uuid) ?? find(types, grant.name) ?? null
  };
}

/* -------------------------------------------- */
/*  The draft                                   */
/* -------------------------------------------- */

export const blankDraft = () => ({
  name: "", pronouns: "", img: "", biography: "", short: "", long: "", truths: [],
  origin: "", archetype: "", temperament: "", originAttributes: [], originSkills: [], originTalents: [],
  attributeOrder: ["", "", ""], bestSkill: "", freeAttributes: [], temperamentSkill: "", archetypeTalents: [], glifs: [],
  gear: {}, patterns: [], fragments: [], vehicle: "", players: 0, bonds: [], growth: 0, buys: []
});

/** A draft comes back from a chat message, which its player could have written by hand. Keep only what has the right shape. */
export function normalizeDraft(raw) {
  const out = blankDraft(), text = (v, max = 300) => (typeof v === "string" ? v.slice(0, max) : ""), whole = (v, max) => Math.max(0, Math.min(max, Math.trunc(Number(v)) || 0));
  if ( !raw || (typeof raw !== "object") ) return out;
  for ( const [k, blank] of Object.entries(out) ) {
    const v = raw[k];
    if ( typeof blank === "string" ) out[k] = text(v, k === "biography" ? 20000 : 300);
    else if ( typeof blank === "number" ) out[k] = whole(v, k === "players" ? 12 : 200);
    else if ( Array.isArray(blank) && Array.isArray(v) && !["bonds", "buys", "attributeOrder"].includes(k) ) out[k] = v.slice(0, 40).filter(x => typeof x === "string").map(x => text(x));
  }
  out.attributeOrder = [0, 1, 2].map(i => ATTRIBUTES.includes(raw.attributeOrder?.[i]) ? raw.attributeOrder[i] : "");
  if ( raw.gear && (typeof raw.gear === "object") ) for ( const [k, v] of Object.entries(raw.gear) ) if ( /^\d{1,2}$/.test(k) && (typeof v === "string") ) out.gear[k] = text(v);
  const bond = b => ({ uuid: text(b?.uuid), name: text(b?.name), kind: b?.kind === "rivalry" ? "rivalry" : "supportive", note: text(b?.note) });
  if ( Array.isArray(raw.bonds) ) out.bonds = raw.bonds.slice(0, 12).map(bond);
  if ( Array.isArray(raw.buys) ) out.buys = raw.buys.slice(0, 200).filter(b => BUYS.includes(b?.what)).map(b => ({ ...bond(b), what: b.what, key: text(b.key), text: text(b.text), pick: text(b.pick), replaces: Number.isInteger(b.replaces) ? b.replaces : -1 }));
  return out;
}

/* -------------------------------------------- */
/*  Reading what the entries say                */
/* -------------------------------------------- */

/** What a talent or special ability gives at the start, taken from its own words so imported and homemade ones work too. */
export function talentGives(entry) {
  const t = plain(entry?.system.description), out = { bonds: 0, coin: 0, glifs: null, items: [], vehicles: [], nanograms: /learn and use nanogram/i.test(t) };
  const bonds = t.match(/\b(one|two|an?|\d) additional bonds?\b/i), coin = t.match(/\bbegin the game with \+?(\d+) coin/i);
  if ( bonds ) out.bonds = numberIn(bonds[1]);
  if ( coin ) out.coin = Number(coin[1]);
  if ( /\bknow two GLIFs\b/i.test(t) ) out.glifs = { count: 2, total: 3 };
  else if ( /\blearn a single GLIF\b/i.test(t) ) out.glifs = { count: 1, total: 1 };
  const vehicles = t.match(/\bpossess a vehicle: ([^.]+)\./i);
  if ( vehicles ) out.vehicles = vehicles[1].split(/,\s*(?:or\s+)?|\s+or\s+/).map(v => v.replace(/^an?\s+/i, "").trim()).filter(Boolean);
  for ( const [, name] of t.matchAll(/\byou (?:possess|carry|own) an? ([\w -]+?)(?=[,.])/gi) ) out.items.push(name);
  return out;
}

/** "One of the character's weapons must be an Electrospear": the weapon an origin insists on. */
export const originWeapon = origin => plain(origin?.system.description).match(/weapons must be an? ([\w -]+?)\./i)?.[1] ?? "";

const pickCount = (list, fallback = 1) => { for ( const g of list ) { const n = Number(g.choose?.match(/\d+/)?.[0]); if ( n ) return n; } return fallback; };
/** Sort grants into those everyone gets and those to choose from. */
function sortGrants(cat, grants, types) {
  const now = (grants ?? []).filter(g => g.choose !== "later"), picks = now.filter(g => g.choose);
  const follow = list => list.map(g => cat.follow(g, types)).filter(Boolean);
  return { fixed: follow(now.filter(g => !g.choose)), options: follow(picks), count: picks.length ? pickCount(picks) : 0 };
}

/** May this character take this talent? `who` = { origin, temperament, archetypes, talents }, all entries. */
export function mayTake(cat, talent, who) {
  const s = talent.system, held = list => list.filter(Boolean).map(e => key(e.name));
  if ( who.talents.some(t => t.uuid === talent.uuid) && ((s.ranks?.max ?? 1) < 2) ) return false;
  if ( s.group === "archetype" && !held(who.archetypes).includes(key(s.from)) ) return false;
  if ( s.group === "settlement" && !held(who.archetypes).includes(key(s.from)) ) return false;
  if ( s.group === "origin" ) return false;
  if ( /^not with/i.test(s.requires ?? "") ) return !names(s.requires, who.talents.map(t => t.name)).length;
  // One book says "Fixed" where the game's temperament is Stubborn.
  const text = `${s.requires ?? ""} ${s.group === "general" ? s.from ?? "" : ""}`.replace(/\bFixed\b/gi, "Stubborn");
  const fits = (type, mine) => { const asked = names(text, cat.of(type).map(e => e.name)); return !asked.length || asked.some(n => held(mine).includes(key(n))); };
  return fits("temperament", [who.temperament]) && fits("origin", [who.origin]) && fits("archetype", who.archetypes);
}

/** Archetypes a new character can start with, given the growth the GM allows, and how many more there would be with enough of it. */
export function archetypesFor(cat, origin, growth) {
  const fits = a => !a.system.requires?.origin || (key(a.system.requires.origin) === key(origin?.name));
  const all = cat.of("archetype").filter(a => !a.system.notFirst && (a.system.tier !== "settlement") && fits(a));
  const price = a => a.system.tier === "advanced" ? a.system.growthCost : 0;
  return { open: all.filter(a => price(a) <= growth).sort((a, b) => price(a) - price(b)), shut: all.filter(a => price(a) > growth), price };
}

/* -------------------------------------------- */
/*  Equipment                                   */
/* -------------------------------------------- */

const CATEGORY_WORDS = { handmade: /hand-?made/i, security: /security/i, military: /military/i, conduit: /conduit/i };
const techOf = e => e?.system.stock?.techLevel ?? 0;

/**
 * The archetype's equipment as groups to choose from. The label is the book's own line and the grants are the things it names;
 * weapons "of a kind", money and things without an entry are read from the label.
 */
export function equipmentGroups(cat, { origin, archetype, techLevel, talents = [], vehicle = false }) {
  const must = originWeapon(origin), conduit = origin?.system.currency === "scards", flat = archetype?.system.coin ?? 0, nanograms = talents.some(t => talentGives(t).nanograms);
  let paid = false;
  const groups = (archetype?.system.equipmentChoices ?? []).map((g, index) => {
    const label = plain(g.label), out = { index, label, kind: "pick", options: [] };
    const complete = label.match(/(\d+) complete/i), pieces = label.match(/(\d+) pattern fragments/i);
    if ( complete || pieces ) return { ...out, kind: "patterns", complete: Number(complete?.[1] ?? 0), fragments: Number(pieces?.[1] ?? 0), options: cat.of("pattern").filter(p => nanograms || (p.system.kind !== "nanogram")).map(entry => ({ key: entry.uuid, name: entry.name, entry })) };
    const things = (g.grants ?? []).map(x => cat.follow(x, ["weapon", "armor", "gear"])).filter(Boolean);
    if ( !things.length && /\bweapons?\b/i.test(label) ) {
      const kinds = Object.keys(CATEGORY_WORDS).filter(k => CATEGORY_WORDS[k].test(label)), mode = label.match(/\b(ranged|melee)\b/i)?.[1].toLowerCase();
      if ( conduit && kinds.length && !kinds.includes("conduit") ) kinds.push("conduit");
      const fits = w => (!kinds.length || kinds.includes(w.system.category)) && !w.system.ammoFor && !w.system.stock.foundOnly && (!mode || w.system.damage.some(d => d.mode === mode));
      return { ...out, kind: "weapon", options: cat.of("weapon").filter(w => fits(w) && ((techOf(w) <= techLevel) || (key(w.name) === key(must)))).map(entry => ({ key: entry.uuid, name: entry.name, entry })) };
    }
    // "Communicator and 3 coin, or 6 coin": each way out may be a thing, money, or both.
    const ways = label.replace(/\s*\([^)]*\)/g, "").split(/,?\s+or\s+|,\s+/i).map(w => w.trim()).filter(Boolean);
    const money = w => { const m = w.match(/\+?(\d+)\s*(coin|scards?)\b/i); return m ? { [/^s/i.test(m[2]) ? "scards" : "coin"]: Number(m[1]) } : {}; };
    const only = ways.filter(w => /^\+?\d+\s*(coin|scards?)$/i.test(w)), extra = name => money(ways.find(w => !only.includes(w) && key(w).includes(base(name))) ?? "");
    const share = only.length && flat && !paid;
    if ( share ) paid = true;
    for ( const entry of things ) out.options.push({ key: entry.uuid, name: entry.name, entry, ...(share ? { coin: flat } : {}), ...extra(entry.name) });
    const known = new Set(things.map(e => base(e.name)));
    if ( ways.length > known.size + only.length ) {
      for ( const w of ways.filter(x => !only.includes(x) && ![...known].some(n => key(x).includes(n))) ) {
        const name = w.replace(/^(an?|one|the)\s+/i, "").replace(/^./, c => c.toUpperCase()), entry = cat.find(["gear", "armor", "weapon"], name);
        out.options.push({ key: entry?.uuid ?? `text:${name}`, name, entry });
      }
    }
    for ( const w of only ) out.options.push({ key: `money:${key(w)}`, name: w, ...money(w) });
    // The Tech Level only limits a choice, not what everyone of the archetype gets (PG 104).
    if ( out.options.length > 1 ) {
      const open = out.options.filter(o => techOf(o.entry) <= techLevel);
      if ( open.length ) { out.beyond = out.options.length - open.length; out.options = open; }
      else out.aboveTech = true;
    }
    if ( vehicle && out.options.some(o => /^(bicycle|climbing)/i.test(o.name)) ) return { ...out, kind: "replaced", options: [] };
    return out;
  });
  return { groups, coin: paid ? 0 : flat, must };
}

/* -------------------------------------------- */
/*  Growth                                      */
/* -------------------------------------------- */

export const BUYS = ["attribute", "skill", "spirit", "supply", "techLevel", "talent", "glif", "bond", "truth", "archetype"];

/** Talents that count when the next one is priced. What an origin gives is a special ability, not a talent. */
export const countsAsTalent = t => t.system.group !== "origin";

/**
 * Spend growth on a character, one thing after the other, since each may change the price of the next.
 * `who` = { attributes, skills, techLevel, origin, temperament, archetypes, talents, glifs }. It is not changed.
 */
export function spendGrowth(cat, who, budget, buys) {
  const now = { ...who, attributes: { ...who.attributes }, skills: { ...who.skills }, archetypes: [...who.archetypes], talents: [...who.talents], glifs: [...who.glifs], spirit: 0, supply: 0, tech: 0, bonds: [], truths: [] };
  let left = budget;
  const rows = [];
  buys.forEach((buy, index) => {
    const offer = growthOffers(cat, now, Infinity).find(o => (o.what === buy.what) && (!o.key || (o.key === buy.key)));
    if ( !offer ) return rows.push({ index, buy, cost: 0, wrong: true, name: cat.get(buy.key)?.name ?? "" });
    left -= offer.cost;
    rows.push({ index, buy, cost: offer.cost, wrong: left < 0, name: offer.entry?.name ?? "", value: offer.value });
    const { what } = buy;
    if ( what === "attribute" ) now.attributes[buy.key] += 1;
    if ( what === "skill" ) now.skills[buy.key] += 1;
    if ( what === "spirit" ) now.spirit += 1;
    if ( what === "supply" ) now.supply += 1;
    if ( what === "techLevel" ) { now.tech += 1; now.techLevel += 1; }
    if ( what === "talent" ) now.talents.push(offer.entry);
    if ( what === "glif" ) now.glifs.push(offer.entry);
    if ( what === "bond" ) now.bonds.push(buy);
    if ( what === "truth" ) now.truths.push(buy);
    if ( what === "archetype" ) {
      now.archetypes.push(offer.entry);
      const pick = abilitiesOf(cat, offer.entry).find(a => a.uuid === buy.pick);
      if ( pick ) now.talents.push(pick);
    }
  });
  return { now, rows, left, spent: budget - left };
}

/** What still has to be written or picked for the things bought. */
export function unsaid(cat, rows) {
  const codes = [];
  for ( const { buy, wrong } of rows ) {
    if ( wrong ) continue;
    if ( (buy.what === "truth") && !buy.text?.trim() && !(buy.replaces >= 0) ) codes.push("truthText");
    if ( (buy.what === "bond") && !buy.name?.trim() ) codes.push("bondName");
    if ( buy.what === "archetype" ) { const some = abilitiesOf(cat, cat.get(buy.key)); if ( some.length && !some.some(a => a.uuid === buy.pick) ) codes.push("abilityPick"); }
  }
  return codes;
}

/** The special abilities a settlement archetype lets its new member choose from (BS 94-97). */
export const abilitiesOf = (cat, archetype) => archetype.system.tier === "settlement" ? sortGrants(cat, archetype.system.talentList, ["talent"]).options : [];

/** Everything this character qualifies for, with its price. */
export function growthOffers(cat, who, budget) {
  const out = [], add = (what, args = {}, more = {}) => { const cost = more.cost ?? growthCost(what, args); out.push({ what, cost, affordable: cost <= budget, value: args.value, ...more }); };
  for ( const k of ATTRIBUTES ) if ( who.attributes[k] < TOP.attribute ) add("attribute", { value: who.attributes[k] }, { key: k });
  for ( const k of SKILLS ) if ( who.skills[k] < TOP.skill ) add("skill", { value: who.skills[k] }, { key: k });
  add("spirit"); add("supply");
  if ( who.techLevel < TOP.techLevel ) add("techLevel", { value: who.techLevel });
  add("bond"); add("truth");
  const known = who.talents.filter(countsAsTalent).length;
  for ( const t of cat.of("talent") ) if ( mayTake(cat, t, who) && !isAbility(cat, t) ) add("talent", { known }, { key: t.uuid, entry: t });
  if ( who.talents.some(t => talentGives(t).glifs) ) for ( const g of cat.of("glif") ) if ( !who.glifs.some(x => x.uuid === g.uuid) ) add("glif", { complexity: g.system.complexity }, { key: g.uuid, entry: g });
  const fits = a => !a.system.requires?.origin || (key(a.system.requires.origin) === key(who.origin?.name));
  for ( const a of cat.of("archetype") ) if ( fits(a) && !who.archetypes.some(x => x.uuid === a.uuid) ) add("archetype", {}, { key: a.uuid, entry: a, cost: a.system.growthCost });
  return out;
}
/** A settlement archetype's special ability comes with the archetype and is never bought by itself. */
const isAbility = (cat, t) => (t.system.group === "settlement") && cat.of("archetype").some(a => a.system.talentList?.some(g => g.choose && (g.choose !== "later") && (key(g.name) === key(t.name))));

/* -------------------------------------------- */
/*  Putting it together                         */
/* -------------------------------------------- */

/** Work out the whole character from its draft, and list what is still open. */
export function build(cat, draft) {
  const entry = (uuid, type) => { const e = cat.get(uuid); return e?.type === type ? e : null; };
  const origin = entry(draft.origin, "origin"), archetype = entry(draft.archetype, "archetype"), temperament = entry(draft.temperament, "temperament");
  const open = [], miss = (step, code, data = {}, soft = false) => open.push({ step, code, data, soft });
  const only = (picked, options, count) => [...new Set(picked)].filter(k => options.includes(k)).slice(0, count);

  // Attributes and skills, with where each point comes from.
  const parts = Object.fromEntries([...ATTRIBUTES.map(k => [k, [{ label: "start", value: START.attribute }]]), ...SKILLS.map(k => [k, [{ label: "start", value: START.skill }]])]);
  const raise = (k, value, label) => { if ( value && parts[k] ) parts[k].push({ label, value }); };
  const choice = {};
  for ( const kind of ["attributes", "skills"] ) {
    const c = origin?.system.choices?.find(x => x.kind === kind), field = kind === "attributes" ? "originAttributes" : "originSkills";
    choice[field] = { options: c?.options ?? [], count: c?.count ?? 0, amount: amountOf(origin, c), picked: c ? only(draft[field], c.options, c.count) : [] };
    if ( origin ) for ( const [k, v] of Object.entries(origin.system[kind] ?? {}) ) raise(k, v, origin.name);
    for ( const k of choice[field].picked ) raise(k, choice[field].amount, origin.name);
    if ( choice[field].picked.length < choice[field].count ) miss("origin", field, { n: choice[field].count - choice[field].picked.length });
  }
  if ( !origin ) miss("origin", "origin");

  const spread = archetype ? Object.values(archetype.system.attributeSpread) : [], order = draft.attributeOrder.map(k => archetype?.system.attributeOptions.includes(k) ? k : "");
  if ( archetype ) {
    order.forEach((k, i) => k && raise(k, spread[i], archetype.name));
    if ( order.some((k, i) => !k && spread[i]) ) miss("archetype", "attributeOrder");
    const { first, second, third } = archetype.system.skillSpread, rest = [second, third], best = archetype.system.skillOptions.includes(draft.bestSkill) ? draft.bestSkill : "";
    if ( best ) archetype.system.skillOptions.forEach(k => raise(k, k === best ? first : rest.shift(), archetype.name));
    else if ( first ) miss("archetype", "bestSkill");
    if ( archetype.system.requires?.origin && (key(archetype.system.requires.origin) !== key(origin?.name)) ) miss("archetype", "needsOrigin", { origin: archetype.system.requires.origin });
  }
  else miss("archetype", "archetype");

  const free = temperament ? ATTRIBUTES.filter(k => k !== temperament.system.attribute) : [], freeAttributes = temperament ? only(draft.freeAttributes, free, temperament.system.freeAttributes) : [];
  if ( temperament ) {
    raise(temperament.system.attribute, 1, temperament.name);
    for ( const k of freeAttributes ) raise(k, 1, temperament.name);
    if ( freeAttributes.length < temperament.system.freeAttributes ) miss("temperament", "freeAttributes");
    if ( temperament.system.skillOptions.includes(draft.temperamentSkill) ) raise(draft.temperamentSkill, 1, temperament.name);
    else if ( temperament.system.skillOptions.length ) miss("temperament", "temperamentSkill");
  }
  else miss("temperament", "temperament");

  // Special abilities and the first talent.
  const abilities = sortGrants(cat, origin?.system.grants, ["talent"]), first = sortGrants(cat, archetype?.system.talentList, ["talent"]);
  const who = { origin, temperament, archetypes: [archetype], talents: abilities.fixed };
  if ( archetype ) {
    const listed = new Set([...first.fixed, ...first.options].map(t => t.uuid));
    first.options = [...first.options, ...cat.of("talent").filter(t => (t.system.group === "archetype") && !listed.has(t.uuid) && mayTake(cat, t, who))];
  }
  const chosen = (picked, from) => only(picked, from.options.map(t => t.uuid), from.count).map(u => cat.get(u));
  const originTalents = chosen(draft.originTalents, abilities), archetypeTalents = chosen(draft.archetypeTalents, first);
  if ( originTalents.length < Math.min(abilities.count, abilities.options.length) ) miss("talents", "originTalents", { n: abilities.count - originTalents.length });
  if ( archetypeTalents.length < Math.min(first.count, first.options.length) ) miss("talents", "archetypeTalents", { n: first.count - archetypeTalents.length });
  const started = [...abilities.fixed, ...originTalents, ...first.fixed, ...archetypeTalents];
  const gives = started.map(talentGives), sum = k => gives.reduce((n, g) => n + g[k], 0);

  const lore = gives.find(g => g.glifs)?.glifs ?? null, glifs = [];
  if ( lore ) {
    for ( const u of [...new Set(draft.glifs)] ) {
      const g = entry(u, "glif");
      if ( g && (glifs.length < lore.count) && (glifs.reduce((n, x) => n + x.system.complexity, g.system.complexity) + (lore.count - glifs.length - 1) <= lore.total) ) glifs.push(g);
    }
    if ( glifs.length < lore.count ) miss("talents", "glifs", { n: lore.count - glifs.length });
  }

  // Growth comes before the gear, because it may raise the Tech Level.
  const total = k => parts[k].reduce((n, p) => n + p.value, 0), numbers = list => Object.fromEntries(list.map(k => [k, total(k)]));
  const price = archetype?.system.tier === "advanced" ? archetype.system.growthCost : 0;
  if ( price > draft.growth ) miss("growth", "archetypePrice", { n: price, name: archetype.name });
  const sources = [origin, archetype, ...started].filter(Boolean), techBase = sources.reduce((n, e) => n + (e.system.modifiers?.techLevel ?? 0), 0);
  const ungrown = { attributes: numbers(ATTRIBUTES), skills: numbers(SKILLS), techLevel: techBase, origin, temperament, archetypes: [archetype].filter(Boolean), talents: started, glifs };
  const grown = spendGrowth(cat, ungrown, draft.growth - price, draft.buys);
  if ( grown.rows.some(r => r.wrong) ) miss("growth", grown.left < 0 ? "overspent" : "wrongBuy");
  if ( grown.left > GROWTH_MAX ) miss("growth", "tooMuch", { n: GROWTH_MAX });
  for ( const code of unsaid(cat, grown.rows) ) miss("growth", code);

  // Equipment.
  const kit = equipmentGroups(cat, { origin, archetype, techLevel: grown.now.techLevel, talents: started, vehicle: gives.some(g => g.vehicles.length) }), gear = [], money = { coin: START_COIN + kit.coin + sum("coin"), scards: 0 };
  const patterns = { complete: [], fragments: [] };
  for ( const g of kit.groups ) {
    if ( g.kind === "replaced" ) continue;
    if ( g.kind === "patterns" ) {
      const all = g.options.map(o => o.key);
      if ( g.complete ) patterns.complete = only(draft.patterns, all, g.complete).map(cat.get);
      if ( g.fragments ) patterns.fragments = only(draft.fragments, all.filter(u => !draft.patterns.includes(u)), g.fragments).map(cat.get);
      if ( (patterns.complete.length < g.complete) || (g.fragments && (patterns.fragments.length < g.fragments)) ) miss("equipment", "patterns", {}, !g.options.length);
      continue;
    }
    g.chosen = g.options.length === 1 ? g.options[0] : g.options.find(o => o.key === draft.gear[g.index]) ?? null;
    if ( !g.chosen ) { miss("equipment", g.options.length ? "gear" : "noGear", { what: g.label }, !g.options.length); continue; }
    money.coin += g.chosen.coin ?? 0;
    money.scards += g.chosen.scards ?? 0;
    if ( g.chosen.entry || g.chosen.key.startsWith("text:") ) gear.push({ entry: g.chosen.entry ?? null, name: g.chosen.name });
  }
  if ( kit.must && kit.groups.some(g => g.kind === "weapon") && !gear.some(g => key(g.name) === key(kit.must)) ) miss("equipment", "originWeapon", { origin: origin.name, weapon: kit.must });
  for ( const name of gives.flatMap(g => g.items) ) { const e = cat.find(["gear"], name); if ( e && !gear.some(g => g.entry === e) ) gear.push({ entry: e, name: e.name, given: true }); }
  if ( origin?.system.currency === "scards" ) { money.scards += money.coin; money.coin = 0; }

  const vehicles = gives.flatMap(g => g.vehicles), vehicle = vehicles.includes(draft.vehicle) ? draft.vehicle : "";
  if ( vehicles.length && !vehicle ) miss("equipment", "vehicle");

  // Bonds: the first is of the kind the temperament names (PG 117).
  const bondsDue = bondCount(draft.players || 2) + sum("bonds"), kind = temperament?.system.bondKind ?? null;
  const bonds = Array.from({ length: bondsDue }, (_, i) => ({ uuid: "", name: "", kind: kind ?? "supportive", note: "", ...draft.bonds[i], ...(!i && kind ? { kind } : {}) }));
  const unnamed = bonds.filter(b => !b.name).length;
  if ( unnamed ) miss("bonds", "bonds", { n: unnamed }, true);

  if ( !draft.name.trim() ) miss("finish", "name");
  if ( !draft.short.trim() || !draft.long.trim() ) miss("finish", "goals", {}, true);

  const attributes = grown.now.attributes, skills = grown.now.skills;
  for ( const [k, list] of Object.entries(parts) ) { const more = (attributes[k] ?? skills[k]) - total(k); if ( more ) list.push({ label: "growth", value: more }); }
  const talents = grown.now.talents, worn = gear.filter(g => g.entry).map(g => ({ name: g.name, type: g.entry.type, modifiers: g.entry.system.modifiers, equipped: ["weapon", "armor"].includes(g.entry.type), qualities: (g.entry.system.qualities ?? []).map(q => q.key) }));
  const made = derive({
    resolve: attributes.resolve, operate: skills.operate, spiritBonus: grown.now.spirit, supplyBonus: grown.now.supply, techBonus: grown.now.tech,
    items: [...[origin, archetype, ...talents].filter(Boolean).map(e => ({ name: e.name, type: e.type, primary: e === archetype, modifiers: e.system.modifiers })), ...worn]
  });
  const truths = [origin, ...grown.now.archetypes, temperament].filter(e => e?.system.truth).map(e => e.system.truth);
  return {
    origin, archetype, temperament, choice, order, spread, free, freeAttributes, parts, attributes, skills, ...made,
    abilities, first, originTalents, archetypeTalents, talents, lore, glifs: grown.now.glifs, startGlifs: glifs, kit, gear, patterns, money, vehicles, vehicle, bonds, bondsDue, bondKind: kind,
    truths, ownTruths: draft.truths.filter(t => t.trim()), ungrown, grown, price, open, ready: !open.some(o => !o.soft)
  };
}

/** How much an origin's own choice adds. Spears raise one attribute straight to 8 (PG 100). */
function amountOf(origin, choice) {
  if ( !choice ) return 0;
  if ( choice.amount > 1 ) return choice.amount;
  const to = choice.kind === "attributes" ? Number(plain(origin.system.description).match(/increase (?:the chosen attribute|both|it) to (\d+)/i)?.[1]) : 0;
  return to > START.attribute ? to - START.attribute : 1;
}

/** The finished character as actor data. `item` turns an entry into item data. */
export function actorData(draft, b, { item, truthLabel, growthLabel, plainItem }) {
  const items = [], add = (entry, system = {}) => items.push(item(entry, system));
  add(b.origin);
  b.grown.now.archetypes.forEach(a => add(a, { primary: a === b.archetype }));
  add(b.temperament);
  b.talents.forEach(t => add(t));
  for ( const g of b.gear ) {
    if ( !g.entry ) { items.push(plainItem(g.name)); continue; }
    const stock = g.entry.system.stock ?? {};
    add(g.entry, { stock: { ...stock, quantity: stock.batch || 1, equipped: ["weapon", "armor"].includes(g.entry.type) } });
  }
  b.glifs.forEach(g => add(g));
  b.patterns.complete.forEach(p => add(p, { fragments: { ...p.system.fragments, found: p.system.fragments.needed } }));
  b.patterns.fragments.forEach(p => add(p, { fragments: { ...p.system.fragments, found: 1 } }));
  const wrap = o => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }])), own = b.ownTruths.map(text => ({ text, kind: "personal" }));
  const bond = ({ name, uuid, kind, note }) => ({ name, uuid, kind, note });
  return {
    name: draft.name.trim(), type: "character", img: draft.img || undefined, items,
    system: {
      pronouns: draft.pronouns, attributes: wrap(b.attributes), skills: wrap(b.skills),
      spirit: { value: b.spirit.max, bonus: b.grown.now.spirit }, supply: { value: b.supply.max, bonus: b.grown.now.supply }, techLevel: { bonus: b.grown.now.tech },
      coin: b.money.coin, scards: b.money.scards, exhaustion: { active: false, type: b.temperament?.system.exhaustion },
      growth: {
        value: Math.max(0, Math.min(GROWTH_MAX, b.grown.left)), spent: b.price + b.grown.spent,
        log: [...(b.price ? [{ what: b.archetype.name, cost: b.price, note: "" }] : []), ...b.grown.rows.map(r => ({ what: growthLabel(r), cost: r.cost, note: "" }))]
      },
      truths: [...own, ...b.grown.now.truths.map(t => ({ text: t.text, kind: "personal", origin: truthLabel }))],
      goals: { short: draft.short, long: draft.long }, bonds: [...b.bonds, ...b.grown.now.bonds].filter(x => x.name).map(bond), biography: draft.biography
    }
  };
}
