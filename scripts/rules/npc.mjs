/** NPCs: Threat of their own, groups, Waker condition and action tables (Gamemaster's Guide 126-131, 160-168). No Foundry globals. */

/** What a Waker's state of repair does to its numbers (GM 168). `range` is the complication range it always rolls with. */
export const CONDITIONS = {
  damaged: { range: 3, injuries: -1, protection: -2, threat: -2 },
  decrepit: { range: 2, injuries: -1, protection: -2, threat: 0 },
  intact: { range: 1, injuries: 0, protection: 0, threat: 0 },
  sheltered: { range: 1, injuries: 0, protection: 0, threat: 2 }
};

/** What each size of Waker is built with (GM 161-163), before its condition. */
const size = (threat, injuries, protection, attributes, skills) => ({
  threat, injuries, protection: { value: protection, breaker: protection / 2 },
  attributes: Object.fromEntries(["might", "quickness", "insight", "resolve"].map((k, i) => [k, attributes[i]])),
  skills: Object.fromEntries(["move", "fight", "sneak", "talk", "operate", "study", "survive"].map((k, i) => [k, skills[i]]))
});
export const WAKER_SIZES = {
  small: size(3, 2, 4, [10, 12, 8, 6], [4, 2, 2, 1, 3, 3, 1]),
  medium: size(5, 3, 6, [12, 8, 6, 10], [3, 4, 1, 1, 3, 2, 2]),
  large: size(7, 4, 8, [14, 6, 10, 12], [2, 4, 1, 1, 3, 2, 3])
};

/** The changes that rebuild a Waker at another size. Its Personal Threat starts full; injuries it has suffered stay. */
export function rebuild(sizeKey, condition) {
  const s = WAKER_SIZES[sizeKey], wrap = scores => Object.fromEntries(Object.entries(scores).map(([k, value]) => [k, { value }]));
  return {
    attributes: wrap(s.attributes), skills: wrap(s.skills), protection: { ...s.protection }, injuriesToDefeat: { max: s.injuries },
    personalThreat: { max: s.threat, value: Math.max(0, s.threat + (CONDITIONS[condition] ?? CONDITIONS.intact).threat) }
  };
}

/**
 * Which of a Waker's parts to take off and which to put on when its size or function changes.
 * A part the book gives carries {size} or {function}; anything without one was added by hand and is never touched.
 * @param {"size"|"function"} kind
 * @param {string} key                                 The new size or function.
 * @param {{id: string, name: string, type: string, part: object|null, ranged: boolean}[]} own   What the Waker has now.
 * @param {{name: string, type: string, part: object}[]} parts                                   Every part there is.
 * @returns {{remove: string[], add: object[], kept: boolean}}  `kept` says it has an action table of its own, so none was added.
 */
export function swapParts(kind, key, own, parts) {
  const remove = own.filter(i => i.part?.[kind]).map(i => i.id), left = own.filter(i => !i.part?.[kind]);
  const kept = (kind === "function") && left.some(i => i.ranged);
  const add = kept ? [] : parts.filter(p => (p.part?.[kind] === key) && !left.some(i => (i.type === p.type) && (i.name === p.name)));
  return { remove, add, kept };
}

/** A Waker's working numbers. The Breaker number keeps its share of the ordinary one. */
export function applyCondition(condition, { injuries, protection, breaker, threat }) {
  const c = CONDITIONS[condition] ?? CONDITIONS.intact;
  const worn = Math.max(0, protection + c.protection);
  return {
    range: c.range, injuries: Math.max(1, injuries + c.injuries), protection: worn,
    breaker: protection ? Math.floor(breaker * worn / protection) : breaker, threat: Math.max(0, threat + c.threat)
  };
}

/**
 * Where an NPC's Threat comes from: its own first, then the GM's pool. One that helps the characters adds the rest to the pool instead (GM 126-127).
 * @returns {{personal: number, pool: number}|null}  `pool` is the change to the GM's Threat. Null when there is not enough.
 */
export function splitThreat(cost, { personal = 0, pool = 0, allied = false } = {}) {
  const own = Math.min(Math.max(0, cost), personal), rest = Math.max(0, cost) - own;
  if ( !allied && (rest > pool) ) return null;
  return { personal: own, pool: allied ? rest : 0 - rest };
}

/** How much harder a group that can defend itself is to attack (GM 128). */
export const groupDefense = size => Math.floor(Math.max(1, size) / 2);

/** Who is left of a group after some are taken out, and how many of those injuries land on the last one. */
export function groupLoss(size, hits) {
  const lost = Math.min(size - 1, hits);
  return { size: size - lost, lost, injuries: hits - lost };
}

/** The numbers a normal NPC gets when it becomes a major one (GM 129). Only blanks are filled. */
export function promote({ attributes, skills, base, truths = 1, injuries = 1, threat = 0 }) {
  const fill = (scores, value) => Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, v ?? value]));
  const blank = [...Object.values(attributes), ...Object.values(skills)].every(v => v === null);
  return {
    attributes: blank ? fill(attributes, base.attributeValue) : attributes, skills: blank ? fill(skills, base.skillValue) : skills,
    injuries: injuries > 1 ? injuries : Math.max(1, truths) + 1, threat: threat || 3
  };
}

/** The action a d20 picks from a table, or null when no range holds that number. */
export const pickAction = (actions, roll) => actions.find(a => (a.from !== null) && (roll >= a.from) && (roll <= (a.to ?? a.from))) ?? null;
