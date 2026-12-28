import test from "node:test";
import assert from "node:assert/strict";
import { growthCost, growthOptions, bondCount, addGrowth, derive } from "../scripts/rules/creation.mjs";

test("growth prices follow the book", () => {
  assert.equal(growthCost("spirit"), 1);
  assert.equal(growthCost("supply"), 1);
  assert.equal(growthCost("bond"), 2);
  assert.equal(growthCost("techLevel"), 2);
  assert.equal(growthCost("skill"), 2);
  assert.equal(growthCost("attribute", { value: 9 }), 2);
  assert.equal(growthCost("attribute", { value: 10 }), 3);
  assert.equal(growthCost("archetype", { tier: "core" }), 3);
  assert.equal(growthCost("archetype", { tier: "advanced" }), 2);
  assert.equal(growthCost("talent", { known: 4 }), 4);
  assert.equal(growthCost("truth"), 3);
  assert.equal(growthCost("glif", { complexity: 3 }), 3);
});

test("what cannot rise further, or cannot be paid for, is not on offer", () => {
  const list = growthOptions({ growth: 2, techLevel: 6, talentsKnown: 1, attributes: { might: 16, quickness: 9, insight: 12 }, skills: { move: 6, fight: 5 } });
  const ok = id => list.find(o => o.id === id)?.available;
  assert.equal(ok("techLevel"), false);
  assert.equal(ok("attribute.might"), false);
  assert.equal(ok("attribute.quickness"), true);
  assert.equal(ok("attribute.insight"), false);
  assert.equal(ok("skill.move"), false);
  assert.equal(ok("skill.fight"), true);
  assert.equal(ok("truth"), false);
});

test("no more than ten growth is held", () => {
  assert.equal(addGrowth(9, 3), 10);
  assert.equal(addGrowth(4, 1), 5);
});

test("the number of bonds follows the size of the group", () => {
  assert.deepEqual([2, 3, 4, 5, 6, 8].map(bondCount), [1, 1, 2, 2, 3, 3]);
});

const who = { resolve: 9, operate: 2 };
test("Spirit is half of Resolve rounded up, Supply is Operate, plus what items give", () => {
  const d = derive({ ...who, spiritBonus: 1, items: [
    { name: "Everan", type: "origin", modifiers: { spirit: 1, supply: 1, techLevel: 2 } },
    { name: "Tech", type: "archetype", modifiers: { spirit: 0, supply: 2, techLevel: 1 } } ] });
  assert.deepEqual([d.spirit.max, d.supply.max, d.techLevel.value], [7, 5, 3]);
  assert.deepEqual(d.spirit.parts, [{ label: "base", value: 5 }, { label: "Everan", value: 1 }, { label: "bonus", value: 1 }]);
});

test("Handy armor adds two Supply only while it is worn", () => {
  const armor = { name: "Light Armor", type: "armor", qualities: ["handy"], modifiers: {} };
  assert.equal(derive({ ...who, items: [{ ...armor, equipped: true }] }).supply.max, 4);
  assert.equal(derive({ ...who, items: [{ ...armor, equipped: false }] }).supply.max, 2);
});

test("gear modifiers count while equipped, and Tech Level stays between 0 and 7", () => {
  const rig = { name: "Rig", type: "gear", modifiers: { techLevel: 9 } };
  assert.equal(derive({ ...who, items: [{ ...rig, equipped: true }] }).techLevel.value, 7);
  assert.equal(derive({ ...who, items: [{ ...rig, equipped: false }] }).techLevel.value, 0);
});
