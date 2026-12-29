/** What a character is made of: origins, archetypes, temperaments and talents. */
import { entry, ref, textOf, under } from "./book.mjs?v=0.1.9";
import { key, plain, toHtml } from "./layout.mjs?v=0.1.9";
import { ATTRIBUTES, bullets, named, number, SKILLS } from "./text.mjs?v=0.1.9";

const TALENT = /^(.+?)\s*\[\s*(?:(.+?)\s+)?TALENT\s*\]?$/i, ABILITY = /^SPECIAL ABILITY\s*:\s*(.+)$/i;
const PREFIX = /^(new origin|advanced archetype|settlement ?archetype|new archetype)s?:?/i;
const CORE = ["fixer", "gatherer", "grabber", "guardian", "mediator", "tech"];
const plus = text => Number(String(text ?? "").match(/\+\s*(\d)/)?.[1] ?? 0);
const zero = list => Object.fromEntries(list.map(k => [k, 0]));
/** A heading without its kind: "ADVANCED ARCHETYPE: READER" is READER. Headings may have lost or gained spaces. */
const bare = title => title.includes(":") && PREFIX.test(key(title.split(":")[0]).replace(/^(new|advanced|settlement)/, "$1 ")) ? title.slice(title.indexOf(":") + 1).trim() : title;
const truthIn = f => plain(f?.html?.match(/<i>(.+?)<\/i>/)?.[1] ?? f?.text.match(/Truth[:\s]+(.+)$/)?.[1] ?? f?.text.match(/the (\w+) Truth/i)?.[1] ?? "").replace(/^[\s.“”"']+|[\s.“”"']+$/g, "");

function peopleOf(book) {
  const out = [];
  for ( const s of book.sections ) {
    if ( !s.title || (s.blocks.length < 3) || !s.blocks.some(b => /^•/.test(b.text ?? "")) ) continue;
    const b = bullets(textOf(s)), f = b.found;
    if ( f.attributes && f.skills && f.drive && f.exhaustion ) out.push({ s, b, kind: "temperament" });
    else if ( f.truth && f.attributes && f.skills && f.specialabilities && /\d.*\d/.test(f.attributes.text) ) out.push({ s, b, kind: "origin" });
    else if ( f.truth && f.attributes && f.skills && f.talent ) out.push({ s, b, kind: "archetype" });
    else if ( f.truth && f.specialability && f.settlementspirit ) out.push({ s, b, kind: "settlement" });
    else if ( f.truth && /settlementarch/.test(key(s.title)) ) out.push({ s, b, kind: "settlement" });
  }
  return out;
}

export function readPeople(book, { equipment = [] } = {}) {
  const people = peopleOf(book), owners = new Map(people.filter(p => p.kind !== "temperament").map(p => [p.s, p])), out = [], talents = [];
  for ( const p of people ) p.name = book.speller.name(bare(p.s.title));
  const conduits = people.some(p => p.kind === "origin" && /conduit/i.test(p.name));
  for ( const s of book.sections ) {
    const m = s.title.match(TALENT), a = s.title.match(ABILITY);
    if ( (!m && !a) || (s.size > 15) ) continue;
    const owner = s.above.map(x => owners.get(x)).find(Boolean), over = s.above[0]?.title ?? "", tag = m?.[2] ?? "", text = textOf(s), said = plain(text.join(" "));
    let group = "general", from = "", folder = ["General talents"];
    const only = /conduit/i.test(over) && !owner;
    if ( owner ) {
      group = owner.kind; from = owner.name;
      folder = [{ origin: "Origin talents", settlement: "Settlement talents" }[group] ?? "Archetype talents", from];
    } else {
      const who = tag && CORE.includes(key(tag)) ? tag : tag ? "" : CORE.includes(key(over)) ? over : "";
      if ( who ) { group = "archetype"; from = CORE.map(c => c[0].toUpperCase() + c.slice(1)).find(c => key(c) === key(who)); folder = ["Archetype talents", from]; }
      else if ( tag && !/^general$/i.test(tag) ) from = /vehicle/i.test(tag) ? "Vehicle" : `${book.speller.name(tag)} temperament`;
      if ( only ) { folder = ["Conduit talents", from || "General"]; from ||= "Conduit"; }
    }
    const need = said.match(/You must have (?:one of )?the ([^.]+?) temperaments?|You may only select this talent if you are an? ([^.]+)\.|You may not select this talent if you have ([^.]+)\./);
    const requires = need ? (need[3] ? `Not with ${need[3]}` : need[1] ?? need[2]).replace("Fixed", "Stubborn") : "";
    const system = { description: toHtml(text), group, from, requires };
    const per = said.match(/\bonce per (?:game )?(scene|session)/i);
    if ( per ) system.uses = { value: 1, max: 1, per: per[1].toLowerCase() };
    if ( /This is a wire wrap talent/i.test(said) ) system.wireWrap = true;
    const more = said.match(/base number of Supply Points is increased by \+?(\d+)/i);
    if ( more ) system.modifiers = { spirit: 0, supply: Number(more[1]), techLevel: 0 };
    if ( /^vehicle$/i.test(tag) ) system.vehicle = true;
    const e = entry(book, "Item", "talent", book.speller.name((m ?? a)[1]), s.n, folder, { system });
    e.owner = owner; e.ability = !!a;
    talents.push(e);
  }
  // Two talents of one name get their owner into the id.
  const count = new Map();
  for ( const t of talents ) count.set(t.importId, (count.get(t.importId) ?? 0) + 1);
  for ( const t of talents ) if ( count.get(t.importId) > 1 && t.system.from ) t.importId += `-${key(t.system.from)}`;
  for ( const p of people ) {
    const own = talents.filter(t => t.owner === p), f = p.b.found, description = p.b.html;
    if ( p.kind === "temperament" ) {
      out.push(entry(book, "Item", "temperament", p.name, p.s.n, ["Temperaments"], { system: {
        description, truth: "", attribute: named(f.attributes.text, ATTRIBUTES)[0] ?? "might", freeAttributes: 1, skillOptions: named(f.skills.text, SKILLS), bondKind: /rival/i.test(f.bonds?.text ?? "") ? "rivalry" : "supportive",
        drive: f.drive.text, exhaustion: plain(f.exhaustion.html.match(/<i>(.+?)<\/i>/)?.[1] ?? f.exhaustion.text.match(/\b(hopeless|dazed|weary|frustrated|angry|afraid|exhausted)\b/i)?.[1] ?? "").toLowerCase().replace(/[.,]$/, ""), attitude: f.attitude?.text ?? ""
      } }));
    }
    else if ( p.kind === "origin" ) out.push(origin(book, p, own));
    else out.push(archetype(book, p, own, equipment, conduits));
  }
  return [...out, ...talents];
}

/** Which of the owner's talents a sentence gives outright, and how many of the others may be picked. */
function choose(text, own) {
  const t = plain(text), cut = t.search(/\b(either|any (?:one|two|three)|(?:one|two|three) of|choose|begin with one)\b/i), k = key(cut < 0 ? t : t.slice(0, cut));
  const listed = own.filter(e => key(t).includes(key(e.name))), fixed = listed.filter(e => k.includes(key(e.name)));
  const picks = listed.filter(e => !fixed.includes(e)), n = /\b(any two|two of)\b/i.test(t) ? 2 : 1;
  return { fixed, picks, n, listed };
}
const grant = (e, pick = "") => ({ uuid: ref(e), name: e.name, choose: pick });

function origin(book, p, own) {
  const f = p.b.found, value = (text, list, base) => Object.fromEntries(list.map(k => [k, Math.max(0, (Number(text.match(new RegExp(`${k}\\s*(\\d+)`, "i"))?.[1] ?? base)) - base)]));
  const choices = [], pick = (text, list, kind) => {
    const later = text.split(/(?<=\.)\s+/).slice(1).join(" ");
    if ( !later ) return;
    const options = named(later, list), n = /\btwo\b/i.test(later) ? 2 : 1;
    if ( /\b(pick|select|choose|increase)\b/i.test(later) ) choices.push({ kind, count: n, options: options.length ? options : list });
  };
  pick(f.attributes.text, ATTRIBUTES, "attributes");
  pick(f.skills.text, SKILLS, "skills");
  const { fixed, picks, n } = choose(f.specialabilities.text, own);
  if ( picks.length ) choices.push({ kind: "talents", count: n, options: picks.map(e => e.name) });
  const supply = f.supplypoints?.text ?? "";
  return entry(book, "Item", "origin", p.name, p.s.n, ["Origins"], { system: {
    description: p.b.html, truth: truthIn(f.truth), attributes: value(f.attributes.text, ATTRIBUTES, 6), skills: value(f.skills.text, SKILLS, 1),
    modifiers: { spirit: plus(f.spirit?.text), supply: plus(supply), techLevel: number(f.techlevel?.text.match(/Tech Level of (\d)/i)?.[1]) ?? 1 },
    supplyKind: /only be used to create natural/i.test(supply) ? "natural" : /only be used to produce/i.test(supply) ? "technological" : "any",
    currency: /conduit/i.test(p.name) ? "scards" : "coin", grants: own.map(e => grant(e, fixed.includes(e) ? "" : `pick ${n}`)), choices, conduitOnly: false
  } });
}

function archetype(book, p, own, equipment, conduits) {
  const f = p.b.found, title = key(p.s.title), tier = p.kind === "settlement" ? "settlement" : /^advancedarch/.test(title) ? "advanced" : "core", all = plain(textOf(p.s).join(" "));
  const system = { description: p.b.html, tier, truth: truthIn(f.truth) };
  if ( tier === "settlement" ) Object.assign(system, {
    attributeSpread: { first: 0, second: 0, third: 0 }, skillSpread: { first: 0, second: 0, third: 0 }, attributeOptions: [], skillOptions: [], notFirst: true, growthCost: number(all.match(/spend (\d) growth/i)?.[1]) ?? 3,
    talentList: own.map(e => grant(e, e.ability ? "pick 1" : "later"))
  });
  else {
    const { fixed, listed, n } = choose(f.talent.text, own), gear = f.equipment ? kit(f.equipment.text, equipment) : { groups: [], coin: 0 };
    const cost = `${all} ${p.s.above.flatMap(a => textOf(a)).map(plain).join(" ")}`.match(/(?:cost|spend)s? (\d) growth/i);
    Object.assign(system, {
      attributeOptions: named(f.attributes.text.split(/,?\s*add \+?2/i)[0], ATTRIBUTES), skillOptions: named(f.skills.text, SKILLS),
      modifiers: { spirit: plus(f.spirit?.text), supply: plus(f.supplypoints?.text), techLevel: plus(f.techlevel?.text) }, coin: gear.coin, goal: f.goals?.text ?? "",
      growthCost: tier === "advanced" ? number(cost?.[1]) ?? (conduits ? 3 : 2) : 3, talentList: listed.map(e => grant(e, fixed.includes(e) ? "" : `pick ${n}`)), equipmentChoices: gear.groups
    });
    if ( conduits ) system.requires = { origin: "Conduit", archetype: "" };
  }
  return entry(book, "Item", "archetype", p.name, p.s.n, ["Archetypes", { core: "Core", advanced: "Advanced", settlement: "Settlement" }[tier]], { system });
}

/** Starting equipment: "Protective Clothing (TL2 or TL3) or Covert Cloak, Toolkit (any TL), 3 coin" as groups to pick from. */
function kit(text, equipment) {
  let coin = 0;
  const groups = [];
  // "Communicator and +3 coin, or 6 coin": the coin beside the thing is what everyone gets here.
  const extra = plain(text).match(/ and \+(\d+) coin, or \d+ coin/i);
  if ( extra ) coin += Number(extra[1]);
  const parts = plain(extra ? text.replace(/ and \+\d+ coin, or/i, " or") : text).replace(/\.$/, "").replace(/\bTL (\d)/g, "TL$1").replace(/(Hand-Made|Security|Conduit), (Security|Military)/gi, "$1¸ $2").replace(/, or /g, " or ").split(/,(?![^()]*\))\s*(?:and\s+)?/).filter(Boolean);
  for ( const raw of parts ) {
    const label = raw.replace(/¸/g, ",").trim(), money = label.match(/^\+?(\d+) (coin|scards)$/i);
    if ( money && (money[2].toLowerCase() === "coin") ) { coin += Number(money[1]); continue; }
    const grants = [], seen = new Set();
    for ( const option of label.split(/\s+or\s+(?![^()]*\))/i) ) {
      const base = key(option.replace(/\([^)]*\)/g, "").replace(/^(one|a|an|two)\s+/i, "").replace(/\s+implant$/i, "")).replace(/sceptre/, "scepter").replace(/heavyprotectiveclothing/, "heavyprotectivegear");
      if ( base.length < 4 ) continue;
      const levels = [...option.matchAll(/(?:TL|or |, ?)(\d)/gi)].map(m => m[1]);
      for ( const e of equipment ) {
        if ( (key(e.name.replace(/\s*\(TL\d\)$/, "")) !== base) || seen.has(e.importId) ) continue;
        const tl = e.name.match(/\(TL(\d)\)$/)?.[1];
        if ( tl && levels.length && !levels.includes(tl) ) continue;
        seen.add(e.importId); grants.push(e);
      }
    }
    groups.push({ label: label[0].toUpperCase() + label.slice(1), grants: grants.map(e => grant(e, grants.length > 1 ? "pick 1" : "")) });
  }
  return { groups, coin };
}
