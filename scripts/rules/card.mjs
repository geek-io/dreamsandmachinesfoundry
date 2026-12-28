/** What a roll's chat card shows and offers, worked out from the saved roll (Player's Guide 72-76, 85, 135). No Foundry globals. */
import { resolve } from "./dice.mjs?v=0.1.6";
import { ledger, splitPayment, secondWindCost, saveToGroup } from "./economy.mjs?v=0.1.6";

/** The choices Momentum pays for. `repeat`: more than once. `attack`: attacks only. `won`: the defender who wins a contest. */
const SPENDS = [
  { key: "damage", cost: 1, repeat: true, attack: true },
  { key: "target", cost: 2, repeat: true, attack: true },
  { key: "counter", cost: 2, won: true },
  { key: "secondWind", steps: [1, 2, 3] },
  { key: "truth", cost: 2 },
  { key: "question", cost: 1, repeat: true },
  { key: "time", cost: 2 },
  { key: "followUp", cost: 2 }
];

/**
 * @param {object} state  The roll as saved on its chat message.
 * @param {{group?: number}} [pools]  Momentum the group has saved.
 */
export function tally(state, { group = 0 } = {}) {
  const contest = state.difficulty === null;
  const result = resolve({
    dice: state.dice.map(d => d.value), attribute: state.attribute.value, skill: state.skill.value, difficulty: state.difficulty,
    complicationRange: state.range, assist: state.assist, autoFail: state.autoFail, atCost: state.atCost, successShift: state.successShift
  });
  const won = contest ? (state.won ?? 0) : 0;
  const winner = contest ? won > 0 : (result.passed && !result.atCost);
  const left = winner
    ? ledger({ momentum: contest ? won : result.momentum, bonusMomentum: contest ? 0 : state.bonusMomentum, spends: state.spends, saved: state.saved })
    : { bonus: 0, own: 0 };

  // An NPC on the characters' side shares their Momentum. The GM's NPCs turn theirs into Threat (PG 82, GM 127).
  const foe = state.npc && !state.allied;
  const purse = { ...left, group: foe ? 0 : group };
  const count = key => state.spends.filter(s => s.key === key).length;
  const options = !winner ? [] : SPENDS.filter(s => {
    if ( s.attack && !state.attack ) return false;
    if ( s.won && !contest ) return false;
    if ( (s.key === "followUp") && state.isFollowUp ) return false;
    return !((s.key === "secondWind") && state.npc);
  }).map(s => {
    const cost = (s.key === "target") && state.attack.burst ? 1 : s.cost;
    const row = { key: s.key, cost, count: count(s.key) };
    row.taken = !s.repeat && (row.count > 0);
    if ( s.steps ) {
      row.steps = s.steps.map(n => ({ n, cost: secondWindCost(n), pay: splitPayment(secondWindCost(n), purse) }));
      row.allyOnly = !!state.exhausted;
    }
    else row.pay = splitPayment(cost, purse);
    return row;
  });

  const damage = state.attack && winner && !contest ? {
    injury: state.attack.injury, rating: state.attack.rating + count("damage"), count: state.attack.count + (state.attack.discharged ? 1 : 0)
  } : null;

  return {
    result, left, options, damage, winner, contest,
    complications: Math.max(0, result.complications - (state.boughtOff ?? 0)),
    canSave: foe ? left.own : saveToGroup(left.own, group).saved
  };
}
