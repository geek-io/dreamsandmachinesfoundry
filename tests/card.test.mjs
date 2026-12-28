import test from "node:test";
import assert from "node:assert/strict";
import { tally } from "../scripts/rules/card.mjs";

const roll = (extra = {}) => ({
  attribute: { key: "quickness", value: 12 }, skill: { key: "fight", value: 3 }, difficulty: 1, range: 1,
  dice: [{ value: 2 }, { value: 9 }], assist: [], bonusMomentum: 0, spends: [], saved: 0, boughtOff: 0, ...extra
});
const option = (t, key) => t.options.find(o => o.key === key);

test("a passed roll offers what its Momentum can buy, and says how it is paid", () => {
  const t = tally(roll(), { group: 1 });
  assert.equal(t.result.momentum, 2);
  assert.deepEqual(option(t, "truth").pay, { bonus: 0, own: 2, group: 0, threat: 0 });
  assert.deepEqual(option(t, "secondWind").steps.map(s => s.pay), [
    { bonus: 0, own: 1, group: 0, threat: 0 }, { bonus: 0, own: 2, group: 1, threat: 0 }, { bonus: 0, own: 2, group: 1, threat: 3 }
  ]);
});

test("a failed roll offers nothing to buy", () => {
  const t = tally(roll({ difficulty: 5 }), { group: 6 });
  assert.equal(t.result.passed, false);
  assert.deepEqual(t.options, []);
});

test("a success at a cost has no Momentum to spend and one more complication", () => {
  const t = tally(roll({ difficulty: 5, atCost: true }), { group: 6 });
  assert.deepEqual(t.options, []);
  assert.equal(t.complications, 1);
});

test("a choice that can be made once is marked taken, a repeatable one is counted", () => {
  const paid = { bonus: 0, own: 1, group: 0, threat: 0 };
  const t = tally(roll({ spends: [{ key: "truth", paid }, { key: "question", paid }] }), {});
  assert.equal(option(t, "truth").taken, true);
  assert.equal(option(t, "question").taken, false);
  assert.equal(option(t, "question").count, 1);
  assert.equal(t.left.own, 0);
});

test("damage is offered only for an attack and raises every injury", () => {
  assert.equal(option(tally(roll(), {}), "damage"), undefined);
  const paid = { bonus: 0, own: 1, group: 0, threat: 0 };
  const t = tally(roll({ attack: { injury: "Impale", rating: 2, count: 1, discharged: true }, spends: [{ key: "damage", paid }] }), {});
  assert.deepEqual(t.damage, { injury: "Impale", rating: 3, count: 2 });
  assert.equal(option(t, "target").cost, 2);
});

test("Burst makes one more target cost 1", () => {
  const t = tally(roll({ attack: { injury: "Shot", rating: 1, count: 1, burst: true } }), {});
  assert.equal(option(t, "target").cost, 1);
});

test("a follow-up test cannot buy another follow-up", () => {
  assert.equal(option(tally(roll({ isFollowUp: true }), {}), "followUp"), undefined);
});

test("an exhausted character cannot buy Spirit for themselves but can for an ally", () => {
  assert.equal(option(tally(roll({ exhausted: true }), {}), "secondWind").allyOnly, true);
});

test("the defender in a contest has a total, and Momentum only once the attacker falls short", () => {
  const before = tally(roll({ difficulty: null }), {});
  assert.equal(before.result.successes, 3);
  assert.deepEqual(before.options, []);
  const after = tally(roll({ difficulty: null, won: 2 }), {});
  assert.equal(after.left.own, 2);
  assert.equal(option(after, "counter").cost, 2);
});

test("a complication is off the list once it is bought off", () => {
  const t = tally(roll({ dice: [{ value: 2 }, { value: 20 }], boughtOff: 1 }), {});
  assert.equal(t.complications, 0);
});

test("an NPC never draws on the group's Momentum", () => {
  const t = tally(roll({ npc: true }), { group: 6 });
  assert.deepEqual(option(t, "secondWind"), undefined);
  assert.deepEqual(option(t, "followUp").pay, { bonus: 0, own: 2, group: 0, threat: 0 });
});

test("saving offers only Momentum that is not a bonus, up to the room in the pool", () => {
  assert.equal(tally(roll({ bonusMomentum: 2 }), { group: 5 }).canSave, 1);
  assert.equal(tally(roll({ npc: true }), { group: 6 }).canSave, 2);
});
