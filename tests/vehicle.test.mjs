import test from "node:test";
import assert from "node:assert/strict";
import { handling, limits, repairDifficulty, splitAvoid } from "../scripts/rules/vehicle.mjs";

const q = (key, value = null) => ({ key, value });

test("a vehicle takes its Scale in Injuries, more when Tough, and one at least", () => {
  assert.deepEqual(limits({ scale: 2 }), { injuries: 2, resilient: 0 });
  assert.deepEqual(limits({ scale: 2, qualities: [q("tough", 2), q("resilient", 3)] }), { injuries: 4, resilient: 3 });
  assert.equal(limits({ scale: 0 }).injuries, 1);
  assert.equal(limits({ scale: 1, qualities: [q("tough")] }).injuries, 2);
});

test("Resilient points go first, then the pilot's", () => {
  assert.deepEqual(splitAvoid(3, { resilient: 2, pilot: 4 }), { resilient: 2, pilot: 1 });
  assert.deepEqual(splitAvoid(1, { resilient: 2 }), { resilient: 1, pilot: 0 });
  assert.equal(splitAvoid(4, { resilient: 1, pilot: 2 }), null);
});

test("Cumbersome hinders the pilot, and doing both jobs hinders both", () => {
  assert.deepEqual(handling({ qualities: [q("cumbersome")], role: "pilot", both: true }), ["cumbersome", "splitFocus"]);
  assert.deepEqual(handling({ qualities: [q("cumbersome")], role: "gunner" }), []);
  assert.deepEqual(handling({ qualities: [q("singleSeat")], role: "pilot", both: true }), []);
});

test("Rugged is easier to mend and High Performance harder", () => {
  assert.deepEqual([[], [q("rugged")], [q("highPerformance")], [q("rugged"), q("highPerformance")]].map(repairDifficulty), [2, 1, 3, 2]);
});
