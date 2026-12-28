import test from "node:test";
import assert from "node:assert/strict";
import { avoidCost, restSpirit, shareLimit, recharges, healInjury, reopenTarget, firstAidDifficulty } from "../scripts/rules/harm.mjs";

test("Protection lowers the price of avoiding an Injury, to one at least", () => {
  assert.equal(avoidCost({ rating: 4, protection: 2, breakerProtection: 1 }), 2);
  assert.equal(avoidCost({ rating: 4, protection: 2, breakerProtection: 1, breaker: true }), 3);
  assert.equal(avoidCost({ rating: 1, protection: 5 }), 1);
});

test("the three rests give 2, 4 and 6 Spirit", () => {
  assert.deepEqual(["breather", "break", "bed"].map(r => restSpirit(r)), [2, 4, 6]);
  assert.equal(restSpirit("break", { extra: 2 }), 6);
});

test("half of a rest, rounded down, can be given away", () => {
  assert.equal(shareLimit(6), 3);
  assert.equal(shareLimit(5), 2);
});

test("a longer rest recharges what a shorter one would, and never a special item", () => {
  assert.equal(recharges("break", "breather"), true);
  assert.equal(recharges("breather", "bed"), false);
  assert.equal(recharges("bed", "special"), false);
  assert.equal(recharges("bed", "none"), false);
});

test("a treated Injury heals after twice its rating in Bed rests", () => {
  assert.deepEqual(healInjury({ rating: 2, state: "treated", bedsDone: 2 }), { rating: 2, bedsDone: 3, healed: false, threat: 0 });
  assert.equal(healInjury({ rating: 2, state: "treated", bedsDone: 3 }).healed, true);
  assert.equal(healInjury({ rating: 2, state: "treated", bedsDone: 2 }, { fullDay: true }).healed, true);
});

test("an untreated Injury gets worse each Bed rest and adds a Threat", () => {
  assert.deepEqual(healInjury({ rating: 2, state: "untreated", untreatedBeds: 0 }, { fullDay: true }), { rating: 3, untreatedBeds: 1, healed: false, threat: 1 });
});

test("a new Injury re-opens the worst treated one", () => {
  const list = [{ id: "a", rating: 2, state: "treated" }, { id: "b", rating: 4, state: "untreated" }, { id: "c", rating: 3, state: "treated" }];
  assert.equal(reopenTarget(list), "c");
  assert.equal(reopenTarget([list[1]]), null);
});

test("first aid is as hard as the rating, or 1 with a kit that can treat it", () => {
  assert.equal(firstAidDifficulty(4), 4);
  assert.equal(firstAidDifficulty(3, 3), 1);
  assert.equal(firstAidDifficulty(4, 3), 4);
});
