import test from "node:test";
import assert from "node:assert/strict";
import { splitPayment, secondWindCost, ledger, saveToGroup, startingThreat, supplyRefill } from "../scripts/rules/economy.mjs";

test("a price is paid from bonus Momentum, then the test, then the group, then Threat", () => {
  assert.deepEqual(splitPayment(6, { bonus: 1, own: 2, group: 2 }), { bonus: 1, own: 2, group: 2, threat: 1 });
  assert.deepEqual(splitPayment(2, { bonus: 0, own: 3, group: 4 }), { bonus: 0, own: 2, group: 0, threat: 0 });
});

test("Spirit back costs 1, 3 or 6", () => {
  assert.deepEqual([1, 2, 3].map(secondWindCost), [1, 3, 6]);
  assert.equal(secondWindCost(4), null);
});

test("the ledger takes spends and savings off what the test made", () => {
  const l = ledger({ momentum: 4, bonusMomentum: 2, spends: [{ paid: { bonus: 2, own: 1 } }, { paid: { own: 1, group: 3 } }], saved: 1 });
  assert.deepEqual(l, { bonus: 0, own: 1 });
});

test("a reroll that lowers Momentum never leaves a negative balance", () => {
  assert.deepEqual(ledger({ momentum: 0, bonusMomentum: 0, spends: [{ paid: { own: 2 } }] }), { bonus: 0, own: 0 });
});

test("the group keeps six at most", () => {
  assert.deepEqual(saveToGroup(4, 3), { saved: 3, lost: 1 });
  assert.deepEqual(saveToGroup(2, 0), { saved: 2, lost: 0 });
});

test("a session opens with two Threat for each player character", () => {
  assert.equal(startingThreat(4), 8);
});

test("downtime resets Supply and turns the surplus into coin", () => {
  assert.deepEqual(supplyRefill({ value: 1, max: 5 }), { value: 5, coin: 0 });
  assert.deepEqual(supplyRefill({ value: 7, max: 5 }), { value: 5, coin: 2 });
});
