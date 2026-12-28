/** Vehicles: how much they take, how hard they are to drive and to mend (Player's Guide 172-176). No Foundry globals. */

const quality = (qualities, key) => qualities.find(q => q.key === key);
const rank = (qualities, key) => { const q = quality(qualities, key); return q ? (q.value ?? 1) : 0; };

/** Injuries that defeat it, and the points Resilient adds. Even a Scale 0 vehicle takes one. */
export function limits({ scale, qualities = [] }) {
  return { injuries: Math.max(1, scale + rank(qualities, "tough")), resilient: rank(qualities, "resilient") };
}

/** Resilient points are spent before the pilot's own. Null when both together fall short. */
export function splitAvoid(cost, { resilient = 0, pilot = 0 } = {}) {
  const own = Math.min(cost, resilient);
  return cost - own > pilot ? null : { resilient: own, pilot: cost - own };
}

/** What makes driving or shooting from it harder. `role` is the seat of whoever rolls; `both` when one person drives and shoots. */
export function handling({ qualities = [], role, both = false }) {
  const list = [];
  if ( (role === "pilot") && quality(qualities, "cumbersome") ) list.push("cumbersome");
  if ( both && !quality(qualities, "singleSeat") ) list.push("splitFocus");
  return list;
}

export function repairDifficulty(qualities = []) {
  return Math.max(0, 2 - (quality(qualities, "rugged") ? 1 : 0) + (quality(qualities, "highPerformance") ? 1 : 0));
}

/** Everyone aboard is hurt when it is wrecked (PG 174). */
export const WRECK = { rating: 3, breaker: true };
