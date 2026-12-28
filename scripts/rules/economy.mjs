/** Momentum, Threat and Supply (Player's Guide 75-76, 81-82, 133). No Foundry globals. */

export const MOMENTUM_MAX = 6;
const BACK = { 1: 1, 2: 3, 3: 6 };

/** The price of 1, 2 or 3 Spirit, in Momentum for a Second Wind or in Threat for an Adrenaline Rush. */
export const secondWindCost = spirit => BACK[spirit] ?? null;

/** Where a price comes from: bonus Momentum first (it cannot be kept), then the test's own, the group's, and Threat. */
export function splitPayment(cost, { bonus = 0, own = 0, group = 0 } = {}) {
  let left = cost;
  const take = have => { const n = Math.min(left, Math.max(0, have)); left -= n; return n; };
  return { bonus: take(bonus), own: take(own), group: take(group), threat: left };
}

/** Momentum a test still has after what was spent and saved. */
export function ledger({ momentum = 0, bonusMomentum = 0, spends = [], saved = 0 }) {
  const paid = key => spends.reduce((n, s) => n + (s.paid?.[key] ?? 0), 0);
  return { bonus: Math.max(0, bonusMomentum - paid("bonus")), own: Math.max(0, momentum - paid("own") - saved) };
}

export function saveToGroup(own, group, max = MOMENTUM_MAX) {
  const saved = Math.max(0, Math.min(own, max - group));
  return { saved, lost: own - saved };
}

export const startingThreat = players => players * 2;

/** After a day or more of downtime Supply goes back to its usual value; anything above it becomes coin. */
export function supplyRefill({ value, max }) {
  return { value: max, coin: Math.max(0, value - max) };
}
