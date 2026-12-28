/** Injury, rest and healing (Player's Guide 78-80, 87-88). No Foundry globals. */

const REST = { breather: 2, break: 4, bed: 6 };
const ORDER = ["breather", "break", "bed"];

/** Spirit that avoids one Injury. Protection lowers it, to 1 at least. */
export function avoidCost({ rating, protection = 0, breakerProtection = 0, breaker = false }) {
  return Math.max(1, rating - (breaker ? breakerProtection : protection));
}

export const restSpirit = (rest, { extra = 0 } = {}) => Math.max(0, (REST[rest] ?? 0) + extra);

/** The most of a rest's Spirit that can go to a friend instead. */
export const shareLimit = spirit => Math.floor(spirit / 2);

/** Does this rest recharge an item with that recharge time? */
export function recharges(rest, recharge) {
  const needed = ORDER.indexOf(recharge);
  return (needed >= 0) && (ORDER.indexOf(rest) >= needed);
}

/** One Bed rest for an Injury. A full day in bed counts as two for one that is treated. */
export function healInjury({ rating, state, bedsDone = 0, untreatedBeds = 0 }, { fullDay = false } = {}) {
  if ( state !== "treated" ) return { rating: rating + 1, untreatedBeds: untreatedBeds + 1, healed: false, threat: 1 };
  const done = bedsDone + (fullDay ? 2 : 1);
  return { rating, bedsDone: done, healed: done >= rating * 2, threat: 0 };
}

/** The treated Injury a new one re-opens: the one with the highest rating. */
export function reopenTarget(injuries) {
  return injuries.filter(i => i.state === "treated").sort((a, b) => b.rating - a.rating)[0]?.id ?? null;
}

export const firstAidDifficulty = (rating, kit = 0) => (kit >= rating ? 1 : rating);
