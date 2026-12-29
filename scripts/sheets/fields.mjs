/**
 * The fields each item type shows, and the fields the actor sheets lay out the same way.
 * A field is {path, kind}. Its label and tooltip are DNM.Field.<key> and DNM.FieldTip.<key>; the key is the last part of the
 * path unless `key` says otherwise.
 */
import * as C from "../config.mjs?v=0.1.9";
import { choices, loc } from "../util.mjs?v=0.1.9";

const num = (path, key, extra) => ({ path, kind: "number", key, ...extra });
const txt = (path, key, extra) => ({ path, kind: "text", key, ...extra });
/** Text that can run to several lines, and grows to show them. */
const long = (path, key) => ({ path, kind: "long", key });
/** A pointer to something in the world or a compendium: shown by its name once it finds it. */
const link = (path, key) => ({ path, kind: "link", key });
const chk = (path, key) => ({ path, kind: "check", key });
const sel = (path, keys, prefix, key) => ({ path, kind: "select", keys, prefix, key });
const words = (path, key) => ({ path, kind: "strings", key, wide: true });
const rows = (path, columns, extra = {}) => ({ path, kind: "rows", columns, wide: true, ...extra });
const grants = (path, key) => ({ path, kind: "grants", key, wide: true });
const quals = set => ({ path: "qualities", kind: "qualities", set, wide: true });
const keyed = (path, keys, prefix, key, leaf = "") => ({ path, kind: "keyed", keys, prefix, key, leaf, wide: true });

const ATTR = ["", ...C.ATTRIBUTES], SKILL = ["", ...C.SKILLS];
const MODS = { title: "modifiers", fields: [num("modifiers.spirit", "modSpirit"), num("modifiers.supply", "modSupply"), num("modifiers.techLevel", "modTech")] };
const RULES = { title: "rules", fields: [rows("rules", [sel("key", C.RULE_KEYS, "RuleName", "ruleKey"), num("value", "ruleValue", { step: "any" }), txt("when", "ruleWhen")])] };
const STOCK = { title: "stock", fields: [
  sel("category", ["", ...C.CATEGORIES], "Category"), num("stock.techLevel"), num("stock.quantity"), num("stock.rarity"), num("stock.coin"), num("stock.scards"),
  num("stock.supplyCost"), num("stock.batch"), chk("stock.foundOnly"), chk("stock.equipped")
] };
const POWER = { title: "power", fields: [sel("power.recharge", C.RECHARGES, "Recharge"), chk("power.charged"), chk("power.canDischarge"), txt("power.note", "powerNote")] };
const DAMAGE = [sel("mode", C.DAMAGE_MODES, "Mode"), txt("label", "damageLabel"), txt("injury"), num("rating"), num("count", "damageCount"), txt("special"), words("qualities", "damageQualities")];
const TRUTHS = { title: "truths", fields: [rows("truths", [txt("text", "truthText"), sel("kind", C.TRUTH_KINDS, "TruthKind", "truthKind"), sel("effect", ["", ...C.TRUTH_EFFECTS], "Truth", "truthEffect"), chk("temporary")])] };
const GOALS = { title: "goals", fields: [txt("goals.short", "goalShort", { wide: true }), txt("goals.long", "goalLong", { wide: true })] };

export const ITEM_FIELDS = {
  origin: [
    { fields: [txt("truth", undefined, { wide: true }), sel("supplyKind", C.SUPPLY_KINDS, "SupplyKind"), sel("currency", ["coin", "scards"], "Currency"), chk("conduitOnly")] },
    { title: "bonuses", fields: [keyed("attributes", C.ATTRIBUTES, "Attribute", "attributeBonus"), keyed("skills", C.SKILLS, "Skill", "skillBonus")] }, MODS,
    { title: "gives", fields: [grants("grants"), rows("choices", [sel("kind", ["attributes", "skills", "talents"], "ChoiceKind", "choiceKind"), num("count", "choiceCount"), num("amount", "choiceAmount"), words("options", "choiceOptions")])] }
  ],
  archetype: [
    { fields: [txt("truth", undefined, { wide: true }), sel("tier", C.ARCHETYPE_TIERS, "ArchetypeTier", "archetypeTier"), num("coin", "startCoin"), num("growthCost"), chk("primary"), chk("notFirst"), txt("goal", undefined, { wide: true })] },
    { title: "spreads", fields: [
      num("attributeSpread.first", "attributeFirst"), num("attributeSpread.second", "attributeSecond"), num("attributeSpread.third", "attributeThird"), words("attributeOptions"),
      num("skillSpread.first", "skillFirst"), num("skillSpread.second", "skillSecond"), num("skillSpread.third", "skillThird"), words("skillOptions")] },
    MODS,
    { title: "gives", fields: [grants("talentList")] },
    { title: "requires", fields: [txt("requires.origin", "requiresOrigin"), txt("requires.archetype", "requiresArchetype"), num("settlementModifiers.spirit", "settlementSpirit"), num("settlementModifiers.rp", "settlementRp")] }
  ],
  temperament: [{ fields: [
    txt("truth", undefined, { wide: true }), sel("attribute", ATTR, "Attribute", "fixedAttribute"), num("freeAttributes"), sel("bondKind", C.BOND_KINDS, "Bond"), sel("exhaustion", C.EXHAUSTION, "ExhaustionName"),
    words("skillOptions"), txt("drive", undefined, { wide: true }), txt("attitude", undefined, { wide: true })] }],
  talent: [
    { fields: [sel("group", C.TALENT_GROUPS, "TalentGroup"), txt("from"), txt("requires", "requiresText"), num("ranks.value", "rank"), num("ranks.max", "rankMax"),
      num("cost.spirit", "costSpirit"), num("cost.momentum", "costMomentum"), num("cost.threat", "costThreat"), num("uses.value", "usesLeft"), num("uses.max", "usesMax"),
      sel("uses.per", ["", "scene", "session", ...C.RESTS], "Per", "usesPer"), chk("hidden"), chk("wireWrap"), chk("vehicle", "vehicleTalent")] }, MODS, RULES],
  ability: [{ fields: [num("cost.threat", "costThreat"), num("cost.momentum", "costMomentum")] }, RULES],
  action: [
    { fields: [sel("attribute", ATTR, "Attribute"), sel("skill", SKILL, "Skill"), num("difficulty"), num("cost", "costThreat"), num("range.from", "rangeFrom"), num("range.to", "rangeTo")] },
    { title: "damage", fields: [rows("damage", DAMAGE)] }, { title: "qualities", fields: [quals("weapon")] }],
  weapon: [{ title: "damage", fields: [rows("damage", DAMAGE), txt("ammoFor"), chk("loaded")] }, { title: "qualities", fields: [quals("weapon")] }, STOCK, POWER],
  armor: [{ title: "protection", fields: [num("protection.value", "protection"), num("protection.breaker", "protectionBreaker"), chk("sacrificed")] }, { title: "qualities", fields: [quals("armor")] }, MODS, STOCK, POWER],
  gear: [
    { fields: [sel("kind", C.GEAR_KINDS, "GearKind", "gearKind"), num("uses.value", "usesLeft"), num("uses.max", "usesMax"), txt("price"), chk("implanted"), chk("fromSupply")] },
    { title: "helps", fields: [sel("helps.attribute", ATTR, "Attribute", "helpsAttribute"), sel("helps.skill", SKILL, "Skill", "helpsSkill"), txt("helps.note", "helpsNote", { wide: true })] }, MODS, STOCK, POWER],
  glif: [{ fields: [num("complexity"), chk("navigation"), words("combination")] }],
  pattern: [
    { fields: [sel("kind", ["item", "nanogram"], "PatternKind", "patternKind"), num("difficulty"), txt("atoma"), num("fragments.found", "fragmentsFound"), num("fragments.needed", "fragmentsNeeded")] },
    { title: "nanogram", fields: [txt("nanogram.kind", "nanogramKind"), sel("nanogram.attribute", ATTR, "Attribute"), sel("nanogram.skill", SKILL, "Skill"), txt("words", undefined, { wide: true }), txt("gestures", undefined, { wide: true })] }],
  injury: [{ fields: [num("rating", "injuryRating"), sel("state", ["untreated", "treated"], "InjuryState", "injuryState"), num("bedsDone"), num("untreatedBeds"), chk("delayed"), chk("deadly"), chk("nonLethal")] }],
  structure: [
    { fields: [num("techLevel", "structureTech"), num("scale"), txt("buildTime"), txt("requires", "requiresText"), num("rpOverride"), num("coinOverride"), num("progress"), link("eventTable")] },
    { title: "improvements", fields: [rows("improvements", [txt("name", "improvementName"), long("text", "improvementText"), long("quest"), long("reward"), num("rpCost"), num("coinCost"), chk("built")])] }],
  hazard: [
    { fields: [num("threatCost"), sel("test.attribute", ATTR, "Attribute"), sel("test.skill", SKILL, "Skill"), num("test.difficulty", "difficulty"), txt("truth", undefined, { wide: true })] },
    { title: "damage", fields: [sel("damage.mode", C.DAMAGE_MODES, "Mode"), txt("damage.injury", "injury"), num("damage.rating", "rating"), num("damage.count", "damageCount"), txt("damage.special", "special")] }]
};

export const ACTOR_FIELDS = {
  // What the NPC and vehicle sheets do not show on their first page.
  npc: [
    { title: "npcBase", fields: [num("injuriesToDefeat.max", "injuriesMax"), num("personalThreat.max", "personalThreatMax"), num("protection.value", "protection"), num("protection.breaker", "protectionBreaker"), txt("group.leader", "groupLeader"), txt("injuriesToDefeat.note", "injuriesNote", { wide: true })] },
    { title: "price", fields: [num("price.coin", "coin"), num("price.scards", "scards"), num("price.rarity", "rarity")] }],
  vehicle: [
    { title: "qualities", fields: [quals("vehicle")] },
    { title: "price", fields: [num("stock.techLevel"), num("stock.coin"), num("stock.scards"), num("stock.rarity"), num("drawnBy")] }],
  settlement: [
    { fields: [sel("tier", ["outpost", "village"], "SettlementTier", "settlementTier"), num("techLevel", "structureTech"), num("spirit.value", "settlementSpiritNow"), num("spirit.max", "settlementSpiritMax"), num("rp.value", "rpNow"), num("rp.max", "rpMax"), words("issues")] },
    GOALS, TRUTHS]
};

/* -------------------------------------------- */

const get = foundry.utils.getProperty;
const keyOf = f => f.key ?? f.path.split(".").at(-1);
const labels = f => ({ label: loc(`Field.${keyOf(f)}`), tip: loc(`FieldTip.${keyOf(f)}`) });

/** One field with its value, ready for the template. */
function prepare(field, source, name, disabled) {
  const value = field.path ? get(source, field.path) : source;
  const out = { ...field, ...labels(field), name, value, disabled, is: { [field.kind]: true } };
  if ( field.kind === "select" ) out.options = Object.entries(choices(field.keys, field.prefix)).map(([v, label]) => ({ value: v, label, selected: v === value }));
  if ( field.kind === "link" ) {
    let target = null;
    try { target = value ? fromUuidSync(value) : null; } catch { /* Not a pointer at all: it stays plain text. */ }
    out.is = target ? { link: true } : { text: true };
    out.linked = target?.name;
  }
  if ( field.kind === "strings" ) { out.value = (value ?? []).join(", "); out.is = { text: true }; }
  if ( field.kind === "keyed" ) out.cells = field.keys.map(k => ({ label: loc(`${field.prefix}.${k}`), name: `${name}.${k}${field.leaf}`, value: get(value, `${k}${field.leaf}`) }));
  if ( field.kind === "rows" ) {
    out.heads = field.columns.map(c => labels(c));
    out.rows = (value ?? []).map((row, index) => ({ index, cells: field.columns.map(c => prepare(c, row, `${name}.${index}.${c.path}`, disabled)) }));
  }
  if ( field.kind === "grants" ) out.rows = (value ?? []).map((g, index) => ({ ...g, index, choose: { name: `${name}.${index}.choose`, value: g.choose } }));
  if ( field.kind === "qualities" ) {
    const have = value ?? [], known = C.QUALITIES[field.set];
    out.chips = Object.entries(known).map(([key, q]) => {
      const now = have.find(h => h.key === key);
      return { key, label: loc(`Quality.${key}.name`), tip: loc(`Quality.${key}.tip`), on: !!now, number: q.number, value: now?.value ?? 1 };
    });
    out.others = have.filter(h => !(h.key in known)).map(h => h.key).join(", ");
  }
  return out;
}

export function prepareSections(sections, system, disabled) {
  return sections.map(s => ({ title: s.title ? loc(`Section.${s.title}`) : "", fields: s.fields.map(f => prepare(f, system, `system.${f.path}`, disabled)) }));
}

const split = text => String(text ?? "").split(",").map(w => w.trim()).filter(Boolean);

/** Turn what the form sends back into the shapes the data keeps: rows to arrays, word lists to arrays, ticks to qualities. */
export function collect(sections, source, data) {
  for ( const field of sections.flatMap(s => s.fields) ) {
    const path = `system.${field.path}`, sent = get(data, path);
    if ( field.kind === "strings" && (typeof sent === "string") ) foundry.utils.setProperty(data, path, split(sent));
    if ( ["rows", "grants"].includes(field.kind) && sent && !Array.isArray(sent) ) {
      const before = get(source, field.path) ?? [];
      const list = before.map((row, i) => foundry.utils.mergeObject(foundry.utils.deepClone(row), sent[i] ?? {}));
      for ( const c of field.columns ?? [] ) if ( c.kind === "strings" ) for ( const row of list ) if ( typeof row[c.path] === "string" ) row[c.path] = split(row[c.path]);
      foundry.utils.setProperty(data, path, list);
    }
    if ( (field.kind === "qualities") && data.quality ) {
      const list = Object.entries(data.quality).filter(([, on]) => on).map(([key]) => ({ key, value: data.qualityNumber?.[key] ?? null }));
      for ( const key of split(data.qualityOther) ) list.push({ key, value: null });
      foundry.utils.setProperty(data, path, list);
      delete data.quality; delete data.qualityNumber; delete data.qualityOther;
    }
  }
  return data;
}
