/** Dice rules (Player's Guide 62-74, 80, 92, 134). No Foundry globals: this file also runs under Node. */

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const sum = list => list.reduce((total, n) => total + (Number(n) || 0), 0);

export const MAX_DICE = 5;
export const MAX_RANGE = 5;

/** The attribute each kind of exhaustion shuts down (PG 80). */
export const SHUT_DOWN = { weary: "might", breathless: "quickness", confused: "insight", despairing: "resolve" };

/** Successes one die scores: 2 at or under the skill, 1 at or under the attribute. */
export function scoreDie(value, attribute, skill) {
  if ( value <= skill ) return 2;
  return value <= attribute ? 1 : 0;
}

export function isComplication(value, range = 1) {
  return value >= 21 - clamp(range, 1, MAX_RANGE);
}

/** Dice in the pool: two, plus those bought, plus those a talent adds. Never more than five. */
export function poolSize(bought = 0, free = 0) {
  return clamp(2 + bought + free, 1, MAX_DICE);
}

/** Which quality of worn armor doubles the dice one Spirit rerolls, for each skill it helps (PG 149, EV 65). */
export const REROLL_ARMOR = { move: "mobile", sneak: "camo", operate: "interface" };

/** How many dice one point of Spirit rerolls. `worn` lists the qualities of the armor in use. */
export function rerollLimit({ skill, worn = [] }) {
  return (skill in REROLL_ARMOR) && worn.includes(REROLL_ARMOR[skill]) ? 2 : 1;
}

/**
 * Count a roll.
 * @param {object} roll
 * @param {number[]} roll.dice           The leader's dice.
 * @param {number|null} roll.difficulty  Null for the defender in a contest: there is a total but no result.
 * @param {{value: number, attribute: number, skill: number}[]} [roll.assist]  One die for each helper.
 * @param {boolean} [roll.autoFail]      Exhaustion has shut the attribute down.
 * @param {boolean} [roll.atCost]        The GM lets a failure succeed at a cost.
 * @param {number} [roll.successShift]   Successes a contest's circumstances add to the defender's total.
 */
export function resolve({ dice, attribute, skill, difficulty, complicationRange = 1, assist = [], autoFail = false, atCost = false, successShift = 0 }) {
  const lead = sum(dice.map(d => scoreDie(d, attribute, skill)));
  let successes = lead;
  if ( lead > 0 ) successes += sum(assist.map(a => scoreDie(a.value, a.attribute, a.skill)));
  let complications = [...dice, ...assist.map(a => a.value)].filter(d => isComplication(d, complicationRange)).length;

  if ( difficulty === null ) {
    const total = autoFail ? 0 : Math.max(0, successes + successShift);
    return { successes: total, momentum: 0, complications, passed: null, shortBy: 0, atCost: false };
  }
  const made = (successes >= difficulty) && !(autoFail && (difficulty > 0));
  if ( !made && atCost ) complications += 1;
  return {
    successes,
    momentum: made ? successes - difficulty : 0,
    complications,
    passed: made || atCost,
    shortBy: made ? 0 : Math.max(0, difficulty - successes),
    atCost: !made && atCost
  };
}

/**
 * Work out the Difficulty, the complication range and the Threat a test adds before the dice are rolled.
 * @param {object} test
 * @param {{difficulty?: number, range?: number, count?: number}[]} [test.modifiers]  Truths and other circumstances in play.
 * @param {{key: string, value: number}[]} [test.rules]  Automation from the talents ticked for this roll.
 */
export function buildTest({ attribute, difficulty, range = 1, techLevel = 0, item = null, trained = false, exhaustion = null, modifiers = [], rules = [], helpers = 0 }) {
  const rule = key => rules.filter(r => r.key === key);
  const notes = [];
  let shift = sum(modifiers.map(m => (m.difficulty ?? 0) * (m.count ?? 1))) + sum(rule("difficulty").map(r => r.value));
  let wide = range + sum(modifiers.map(m => m.range ?? 0)) + sum(rule("complicationRange").map(r => r.value)) + Math.max(0, helpers - 1);

  let threat = 0;
  const gap = item ? Math.max(0, (item.techLevel ?? 0) - techLevel) : 0;
  if ( gap ) {
    threat = gap;
    for ( const r of rule("ignoreTech") ) threat = Math.ceil(threat * r.value);
    if ( !trained ) shift += 1;
    notes.push({ key: "tech", gap, threat, trained });
  }

  const tired = !!exhaustion?.active;
  const autoFail = tired && (SHUT_DOWN[exhaustion.type] === attribute);
  if ( autoFail ) notes.push({ key: "shutDown", type: exhaustion.type });
  else if ( tired ) { shift += 1; notes.push({ key: "exhausted", type: exhaustion.type }); }

  const contest = difficulty === null;
  return {
    difficulty: contest ? null : Math.max(0, difficulty + shift),
    successShift: contest ? 0 - shift : 0,
    range: clamp(wide, 1, MAX_RANGE),
    threat, autoFail, notes,
    freeDice: sum(rule("bonusDie").map(r => r.value)),
    freeRerolls: sum(rule("reroll").map(r => r.value)),
    bonusMomentum: sum(rule("bonusMomentum").map(r => r.value))
  };
}
