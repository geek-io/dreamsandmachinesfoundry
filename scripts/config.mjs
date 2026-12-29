/** Lists the whole system reads. No Foundry globals: tests and the importer use this file too. */

export const SYSTEM_ID = "dreamsandmachines";
export const VERSION = "0.1.9";

export const ATTRIBUTES = ["might", "quickness", "insight", "resolve"];
export const SKILLS = ["move", "fight", "sneak", "talk", "operate", "study", "survive"];
export const RESTS = ["breather", "break", "bed"];
export const RECHARGES = ["none", "breather", "break", "bed", "special"];
export const EXHAUSTION = ["weary", "breathless", "confused", "despairing"];
export const TRUTH_KINDS = ["location", "situation", "personal", "equipment"];
export const TRUTH_EFFECTS = ["easier", "possible", "harder", "impossible"];
export const CATEGORIES = ["handmade", "domestic", "commercial", "industrial", "security", "military", "miscellaneous", "conduit", "animal", "service"];
export const GEAR_KINDS = ["tool", "consumable", "attachment", "rig", "implant", "saddle", "knowledge", "service", "other"];
export const TIERS = ["normal", "major", "waker"];
export const NPC_ROLES = ["enemy", "ally", "mount", "companion", "resident"];
export const SEATS = ["pilot", "gunner", "passenger"];
export const COVER = ["enclosed", "exposed", "covered", "concealed"];
export const WAKER = {
  size: ["small", "medium", "large"],
  function: ["industrial", "civilSecurity", "militaryCombat", "militarySupport"],
  condition: ["damaged", "decrepit", "intact", "sheltered"]
};
export const BOND_KINDS = ["supportive", "rivalry"];
export const DEPARTED = ["", "retired", "fallen"];
export const DAMAGE_MODES = ["melee", "ranged", "mine"];
export const ARCHETYPE_TIERS = ["core", "advanced", "settlement"];
export const TALENT_GROUPS = ["archetype", "general", "origin", "settlement"];
export const SUPPLY_KINDS = ["any", "natural", "salvage", "technological", "trade"];
export const BOOKS = {
  PG: "Player's Guide", GM: "Gamemaster's Guide", EV: "Emerta Valo", BS: "Broken Steppes", EC: "Echoes of an Ancient Enemy"
};

/** What a talent or ability may do by itself. A talent without rules still shows its text on the roll. */
export const RULE_KEYS = ["bonusDie", "reroll", "bonusMomentum", "difficulty", "complicationRange", "extraSpirit", "protection", "ignoreTech"];

/** Qualities by the item they belong to. `number` marks the ones printed with a number. */
export const QUALITIES = {
  weapon: { ammo: {}, breaker: {}, burst: {}, heavy: {}, longRanged: {}, loud: {}, mine: {}, nonLethal: {}, quiet: {}, scary: {}, wire: {} },
  armor: { bulky: {}, mobile: {}, handy: {}, environment: {}, scary: {}, camo: {}, charge: {}, interface: {}, stealth: {}, wire: {} },
  vehicle: { cumbersome: {}, highPerformance: {}, hover: {}, resilient: { number: true }, roadSpeed: {}, rugged: {}, singleSeat: {}, tough: { number: true } }
};


export const ICONS = {
  character: "cowled", npc: "robot-golem", vehicle: "jeep", settlement: "village",
  origin: "trail", archetype: "compass", temperament: "brain", talent: "embrassed-energy", ability: "lightning-arc",
  action: "bullseye", weapon: "bow-arrow", armor: "breastplate", gear: "knapsack", glif: "circuitry", pattern: "processor",
  injury: "bandage-roll", structure: "guarded-tower", hazard: "hazard-sign"
};
export const iconFor = type => `systems/${SYSTEM_ID}/assets/icons/${ICONS[type]}.svg`;

export const DNM = {
  ATTRIBUTES, SKILLS, RESTS, RECHARGES, EXHAUSTION, TRUTH_KINDS, TRUTH_EFFECTS, CATEGORIES, GEAR_KINDS, TIERS, NPC_ROLES, SEATS, COVER, WAKER,
  BOND_KINDS, DEPARTED, DAMAGE_MODES, ARCHETYPE_TIERS, TALENT_GROUPS, SUPPLY_KINDS, BOOKS, RULE_KEYS, QUALITIES, ICONS,
  weaponQualities: QUALITIES.weapon, armorQualities: QUALITIES.armor, vehicleQualities: QUALITIES.vehicle
};
