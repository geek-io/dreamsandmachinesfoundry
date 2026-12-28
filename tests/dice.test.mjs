import test from "node:test";
import assert from "node:assert/strict";
import { scoreDie, isComplication, resolve, poolSize, buildTest, rerollLimit } from "../scripts/rules/dice.mjs";

test("a die at or under the skill scores two, at or under the attribute one", () => {
  assert.equal(scoreDie(4, 12, 4), 2);
  assert.equal(scoreDie(5, 12, 4), 1);
  assert.equal(scoreDie(12, 12, 4), 1);
  assert.equal(scoreDie(13, 12, 4), 0);
});

test("a wider complication range counts lower numbers, and stops at five", () => {
  assert.equal(isComplication(20, 1), true);
  assert.equal(isComplication(19, 1), false);
  assert.equal(isComplication(19, 2), true);
  assert.equal(isComplication(16, 9), true);
  assert.equal(isComplication(15, 9), false);
});

test("the sample roll from the plan: 3, 9, 7 and 20 against 12 and 4 is four successes", () => {
  const r = resolve({ dice: [3, 9, 7, 20], attribute: 12, skill: 4, difficulty: 2 });
  assert.deepEqual(r, { successes: 4, momentum: 2, complications: 1, passed: true, shortBy: 0, atCost: false });
});

test("too few successes fail, with no Momentum, and say how short they were", () => {
  const r = resolve({ dice: [18, 11], attribute: 12, skill: 2, difficulty: 3 });
  assert.equal(r.passed, false);
  assert.equal(r.momentum, 0);
  assert.equal(r.shortBy, 2);
});

test("Difficulty 0 turns every success into Momentum", () => {
  const r = resolve({ dice: [18, 11], attribute: 12, skill: 2, difficulty: 0 });
  assert.equal(r.passed, true);
  assert.equal(r.momentum, 1);
});

test("a helper counts only when the leader scored", () => {
  const helper = [{ value: 2, attribute: 10, skill: 3 }];
  assert.equal(resolve({ dice: [18, 19], attribute: 8, skill: 1, difficulty: 1, assist: helper }).successes, 0);
  assert.equal(resolve({ dice: [8, 19], attribute: 8, skill: 1, difficulty: 1, assist: helper }).successes, 3);
});

test("a helper's 20 is a complication even when the leader scored nothing", () => {
  assert.equal(resolve({ dice: [18, 19], attribute: 8, skill: 1, difficulty: 1, assist: [{ value: 20, attribute: 9, skill: 2 }] }).complications, 1);
});

test("a shut-down attribute fails whatever the dice say, unless the Difficulty is 0", () => {
  assert.equal(resolve({ dice: [1, 1], attribute: 12, skill: 4, difficulty: 1, autoFail: true }).passed, false);
  assert.equal(resolve({ dice: [1, 1], attribute: 12, skill: 4, difficulty: 0, autoFail: true }).passed, true);
});

test("success at a cost passes with one more complication and no Momentum", () => {
  const r = resolve({ dice: [18, 19], attribute: 8, skill: 1, difficulty: 1, atCost: true });
  assert.deepEqual([r.passed, r.momentum, r.complications, r.atCost], [true, 0, 1, true]);
});

test("a defender in a contest has successes and no result of their own", () => {
  const r = resolve({ dice: [3, 9], attribute: 12, skill: 4, difficulty: null });
  assert.deepEqual([r.successes, r.passed, r.momentum], [3, null, 0]);
});

test("the pool starts at two dice and stops at five", () => {
  assert.equal(poolSize(0), 2);
  assert.equal(poolSize(3), 5);
  assert.equal(poolSize(3, 1), 5);
  assert.equal(poolSize(1, 1), 4);
});

test("Mobile armor lets a Move reroll take two dice", () => {
  assert.equal(rerollLimit({ skill: "move", worn: ["mobile", "scary"] }), 2);
  assert.equal(rerollLimit({ skill: "fight", worn: ["mobile", "camo"] }), 1);
  assert.equal(rerollLimit({ skill: "move" }), 1);
  assert.equal(rerollLimit({ skill: "sneak", worn: ["camo"] }), 2);
  assert.equal(rerollLimit({ skill: "operate", worn: ["interface"] }), 2);
});

const base = { attribute: "quickness", skill: "operate", difficulty: 1, range: 1, techLevel: 3 };

test("an item above your Tech Level adds one Difficulty and the gap to Threat", () => {
  const t = buildTest({ ...base, item: { techLevel: 5 } });
  assert.deepEqual([t.difficulty, t.threat], [2, 2]);
});

test("instruction removes the Difficulty but not the Threat", () => {
  const t = buildTest({ ...base, item: { techLevel: 5 }, trained: true });
  assert.deepEqual([t.difficulty, t.threat], [1, 2]);
});

test("Adaptable halves the Threat, rounding up", () => {
  assert.equal(buildTest({ ...base, item: { techLevel: 6 }, rules: [{ key: "ignoreTech", value: 0.5 }] }).threat, 2);
});

test("exhaustion shuts one attribute down and makes the others harder", () => {
  const shut = buildTest({ ...base, exhaustion: { active: true, type: "breathless" } });
  assert.deepEqual([shut.autoFail, shut.difficulty], [true, 1]);
  const other = buildTest({ ...base, exhaustion: { active: true, type: "weary" } });
  assert.deepEqual([other.autoFail, other.difficulty], [false, 2]);
});

test("truths, modifiers and rules move Difficulty and range, never below their floor", () => {
  const t = buildTest({ ...base, modifiers: [{ difficulty: -1 }, { difficulty: -1, count: 2 }], rules: [{ key: "complicationRange", value: 1 }] });
  assert.deepEqual([t.difficulty, t.range], [0, 2]);
  assert.equal(buildTest({ ...base, range: 5, rules: [{ key: "complicationRange", value: 3 }] }).range, 5);
});

test("each helper after the first widens the complication range", () => {
  assert.equal(buildTest({ ...base, helpers: 1 }).range, 1);
  assert.equal(buildTest({ ...base, helpers: 3 }).range, 3);
});

test("in a contest the defender's modifiers become successes, not Difficulty", () => {
  const t = buildTest({ ...base, difficulty: null, modifiers: [{ difficulty: 1 }], exhaustion: { active: true, type: "weary" } });
  assert.equal(t.difficulty, null);
  assert.equal(t.successShift, -2);
});

test("a defender's shift moves the total but not below zero", () => {
  assert.equal(resolve({ dice: [3, 9], attribute: 12, skill: 4, difficulty: null, successShift: -1 }).successes, 2);
  assert.equal(resolve({ dice: [19, 19], attribute: 12, skill: 4, difficulty: null, successShift: -1 }).successes, 0);
});

test("a defender with a shut-down attribute scores nothing", () => {
  assert.equal(resolve({ dice: [3, 9], attribute: 12, skill: 4, difficulty: null, autoFail: true }).successes, 0);
});
