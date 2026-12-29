/** What a character's numbers add up to, and what growth buys (Player's Guide 91, 117-119). No Foundry globals. */

export const GROWTH_MAX = 10;
export const TECH_MAX = 7;

export function growthCost(what, { value = 0, tier = "core", known = 0, complexity = 1 } = {}) {
  switch ( what ) {
    case "spirit": case "supply": return 1;
    case "bond": case "techLevel": case "skill": return 2;
    case "attribute": return value >= 10 ? 3 : 2;
    case "archetype": return tier === "advanced" ? 2 : 3;
    case "talent": return known;
    case "truth": return 3;
    case "glif": return complexity;
    default: return null;
  }
}

export const addGrowth = (now, gained) => Math.min(GROWTH_MAX, now + gained);

export const bondCount = players => (players >= 6 ? 3 : (players >= 4 ? 2 : 1));

/**
 * Maximum Spirit, maximum Supply and Tech Level, with the parts each is made of.
 * Origins, talents and the first archetype always count; a later archetype brings its truth, goal and talents, but not its numbers (PG 119).
 * Gear and armor count while equipped.
 */
export function derive({ resolve, operate, spiritBonus = 0, supplyBonus = 0, techBonus = 0, items = [] }) {
  const own = items.filter(i => i.type === "archetype"), first = own.find(i => i.primary) ?? own[0];
  const worn = items.filter(i => i.type === "archetype" ? i === first : (!["weapon", "armor", "gear"].includes(i.type) || i.equipped));
  const build = (base, key, bonus, extra = () => 0) => {
    const parts = base === null ? [] : [{ label: "base", value: base }];
    for ( const item of worn ) {
      const value = (item.modifiers?.[key] ?? 0) + extra(item);
      if ( value ) parts.push({ label: item.name, value });
    }
    if ( bonus ) parts.push({ label: "bonus", value: bonus });
    return { parts, total: parts.reduce((n, p) => n + p.value, 0) };
  };
  const spirit = build(Math.ceil(resolve / 2), "spirit", spiritBonus);
  const supply = build(operate, "supply", supplyBonus, i => (i.type === "armor") && i.qualities?.includes("handy") ? 2 : 0);
  const tech = build(null, "techLevel", techBonus);
  return {
    spirit: { max: Math.max(1, spirit.total), parts: spirit.parts },
    supply: { max: Math.max(0, supply.total), parts: supply.parts },
    techLevel: { value: Math.max(0, Math.min(TECH_MAX, tech.total)), parts: tech.parts }
  };
}
