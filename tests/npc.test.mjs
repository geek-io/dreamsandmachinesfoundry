import test from "node:test";
import assert from "node:assert/strict";
import { applyCondition, groupDefense, groupLoss, pickAction, promote, rebuild, splitThreat, swapParts, WAKER_SIZES } from "../scripts/rules/npc.mjs";

const base = { injuries: 3, protection: 6, breaker: 3, threat: 5 };

test("an intact Waker keeps its numbers", () => {
  assert.deepEqual(applyCondition("intact", base), { range: 1, ...base });
});

test("wear takes an Injury and 2 Protection, and widens complications", () => {
  assert.deepEqual(applyCondition("decrepit", base), { range: 2, injuries: 2, protection: 4, breaker: 2, threat: 5 });
  assert.deepEqual(applyCondition("damaged", base), { range: 3, injuries: 2, protection: 4, breaker: 2, threat: 3 });
});

test("a sheltered Waker has 2 more Personal Threat", () => assert.equal(applyCondition("sheltered", base).threat, 7));

test("condition never takes a number below its floor", () => {
  assert.deepEqual(applyCondition("damaged", { injuries: 1, protection: 1, breaker: 0, threat: 1 }), { range: 3, injuries: 1, protection: 0, breaker: 0, threat: 0 });
  assert.equal(applyCondition("damaged", { injuries: 1, protection: 0, breaker: 0, threat: 0 }).breaker, 0);
});

test("an NPC spends its own Threat before the GM's", () => {
  assert.deepEqual(splitThreat(3, { personal: 2, pool: 5 }), { personal: 2, pool: -1 });
  assert.deepEqual(splitThreat(2, { personal: 4, pool: 0 }), { personal: 2, pool: 0 });
  assert.equal(splitThreat(3, { personal: 1, pool: 1 }), null);
});

test("an ally adds to Threat instead, after its own runs out", () => {
  assert.deepEqual(splitThreat(3, { personal: 1, pool: 0, allied: true }), { personal: 1, pool: 2 });
});

test("a group is 1 harder to attack for every 2 in it", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(groupDefense), [0, 1, 1, 2, 2]);
});

test("each hit takes one out of a group, and the last one is injured", () => {
  assert.deepEqual(groupLoss(4, 1), { size: 3, lost: 1, injuries: 0 });
  assert.deepEqual(groupLoss(2, 3), { size: 1, lost: 1, injuries: 2 });
  assert.deepEqual(groupLoss(1, 1), { size: 1, lost: 0, injuries: 1 });
});

test("promoting fills blanks and leaves written numbers alone", () => {
  const made = promote({ attributes: { might: null }, skills: { move: null }, base: { attributeValue: 8, skillValue: 1 }, truths: 2 });
  assert.deepEqual(made, { attributes: { might: 8 }, skills: { move: 1 }, injuries: 3, threat: 3 });
  const kept = promote({ attributes: { might: 12, insight: null }, skills: { move: null }, base: { attributeValue: 8, skillValue: 1 }, injuries: 4, threat: 5 });
  assert.deepEqual(kept, { attributes: { might: 12, insight: null }, skills: { move: null }, injuries: 4, threat: 5 });
});

test("a d20 picks the action whose range holds it", () => {
  const actions = [{ id: "a", from: 1, to: 5 }, { id: "b", from: 6, to: null }, { id: "c", from: null, to: null }];
  assert.equal(pickAction(actions, 5).id, "a");
  assert.equal(pickAction(actions, 6).id, "b");
  assert.equal(pickAction(actions, 7), null);
});

test("a rebuilt Waker takes the numbers of its size, and its condition changes how full its Threat starts", () => {
  const large = rebuild("large", "sheltered");
  assert.equal(large.attributes.might.value, 14);
  assert.deepEqual(large.protection, { value: 8, breaker: 4 });
  assert.deepEqual(large.personalThreat, { max: 7, value: 9 });
  assert.equal(rebuild("small", "damaged").personalThreat.value, 1);
  assert.ok(Object.values(WAKER_SIZES).every(s => (Object.keys(s.attributes).length === 4) && (Object.keys(s.skills).length === 7)));
});

const parts = [
  { type: "ability", name: "Slow", part: { size: "large" } }, { type: "ability", name: "Quick", part: { size: "small" } },
  { type: "action", name: "Dig", part: { function: "industrial" } }, { type: "action", name: "Shoot", part: { function: "militaryCombat" } }
];

test("a new size swaps the parts of the old one and leaves everything else", () => {
  const own = [{ id: "a", type: "ability", name: "Quick", part: { size: "small" } }, { id: "b", type: "action", name: "Dig", part: { function: "industrial" }, ranged: true }, { id: "c", type: "ability", name: "Mine", part: null }];
  const { remove, add } = swapParts("size", "large", own, parts);
  assert.deepEqual(remove, ["a"]);
  assert.deepEqual(add.map(p => p.name), ["Slow"]);
});

test("a new function brings no second action table to a Waker that has its own", () => {
  const written = { id: "x", type: "action", name: "Sing", part: null, ranged: true };
  assert.deepEqual(swapParts("function", "militaryCombat", [written], parts), { remove: [], add: [], kept: true });
  assert.deepEqual(swapParts("function", "militaryCombat", [{ ...written, ranged: false }], parts).add.map(p => p.name), ["Shoot"]);
});

test("a part it already has by hand is not added twice", () => {
  assert.deepEqual(swapParts("size", "large", [{ id: "s", type: "ability", name: "Slow", part: null }], parts).add, []);
});
