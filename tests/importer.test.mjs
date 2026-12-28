/** The importer's reading and planning, on words made up for these tests. No book text belongs here. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { whichBook } from "../scripts/importer/book.mjs";
import { entriesFromJson } from "../scripts/importer/json.mjs";
import { Held, linked, numbersOf, packOf, pathOf, review, setNumber, simpleItem, toDocument } from "../scripts/importer/plan.mjs";
import { pictureFor } from "../scripts/importer/pictures.mjs";
import { readText } from "../scripts/importer/read.mjs";
import { idFor } from "../scripts/importer/text.mjs";

const HOMEBREW = `# My Homebrew

## Weapons

| Name | Tech Level | Type | Damage | Qualities | Coin | Rarity |
|---|---|---|---|---|---|---|
| Glass Hammer | 2 | Melee | Crushed 3 | Breaker, Loud | 5 | 3 |
| Fog Bow | 1 | Ranged | Pierced 2 | Quiet | 3 | 2 |

### GLASS HAMMER
A hammer of green glass that hums.

LANTERN MOTH
Personal Threat 2
Defeat: 1 injury
Might 6 Quickness 11 Insight 8 Resolve 7
Move 3 Fight 1 Sneak 2 Talk N/A Operate N/A Study 1 Survive 2
Special Abilities: Glow: The moth lights a zone.
Weapons: Dust (ranged): Blinded 2, Quiet

SLEEP
Complexity: 3
Machines that see it rest for a minute.

| D20 | Weather |
|---|---|
| 1-10 | Rain |
| 11-20 | Dust storm, with wind |
`;
const read = () => readText(HOMEBREW, { title: "moth.md" }), of = (r, type, name) => r.entries.find(e => (e.type === type) && (!name || (e.name === name)));
const icon = (name, type) => `${name || type}.svg`;

test("a table of weapons and the text about one of them become one weapon", () => {
  const w = of(read(), "weapon", "Glass Hammer");
  assert.equal(w.system.stock.techLevel, 2);
  assert.equal(w.system.stock.coin, 5);
  assert.equal(w.system.stock.rarity, 3);
  assert.deepEqual(w.system.damage.map(d => [d.mode, d.injury, d.rating]), [["melee", "Crushed", 3]]);
  assert.match(w.system.description, /green glass/);
});
test("a stat block becomes a major NPC, and N/A stays empty", () => {
  const n = of(read(), "npc");
  assert.equal(n.system.tier, "major");
  assert.equal(n.system.attributes.quickness.value, 11);
  assert.equal(n.system.skills.move.value, 3);
  assert.equal(n.system.skills.talk.value, null);
  assert.ok(n.items.some(i => i.name === "Glow"));
});
test("a GLIF and a roll table are recognized", () => {
  const r = read();
  assert.equal(of(r, "glif").system.complexity, 3);
  assert.deepEqual(of(r, "table").results.map(x => x.range), [[1, 10], [11, 20]]);
});

test("books are known by file name, by the title inside, or get a code of their own", () => {
  assert.equal(whichBook("Broken_Steppes v2.pdf", []).code, "BS");
  assert.equal(whichBook(["scan0001.pdf", "Player's Guide"], []).code, "PG");
  assert.deepEqual(whichBook("the glass valley.pdf", []), { code: "TGV", name: "The Glass Valley", known: false });
});

test("JSON files give their documents, whatever they are wrapped in, and name what they are not", () => {
  const r = entriesFromJson(JSON.stringify({ all: [{ name: "Kettle", type: "gear", _id: "x", system: {} }, { name: "Odd", type: "spell" }] }));
  assert.deepEqual(r.entries.map(e => [e.kind, e.type, e.name]), [["Item", "gear", "Kettle"]]);
  assert.match(r.warnings[0].message, /Odd/);
  assert.equal(entriesFromJson("{ not json").entries.length, 0);
});

test("review ticks what is new and leaves what is there", () => {
  const r = read(), hammer = of(r, "weapon", "Glass Hammer");
  const held = new Held([
    { uuid: "a", id: "a", type: "weapon", name: "Glass Hammers", book: r.book.code, importId: "", place: "packs", where: "Equipment" },
    { uuid: "b", id: "b", type: "glif", name: "Sleep", book: r.book.code, importId: of(r, "glif").importId, place: "system", where: "GLIFs" },
    { uuid: "c", id: "c", type: "weapon", name: "Fog Bow", book: "XX", importId: "XX-weapon-fog-bow", place: "packs", where: "Equipment" }
  ]);
  const rows = review(r.entries, r.book, held, "packs"), row = e => rows.find(x => x.entry === e);
  assert.deepEqual([row(hammer).state, row(hammer).on], ["here", false]);
  assert.deepEqual([row(of(r, "glif")).state, row(of(r, "glif")).on], ["elsewhere", false]);
  assert.deepEqual([row(of(r, "weapon", "Fog Bow")).state, row(of(r, "weapon", "Fog Bow")).on, row(of(r, "weapon", "Fog Bow")).like.uuid], ["new", true, "c"]);
});
test("names match without an article, a plural or a chapter's number", () => {
  const held = new Held([{ uuid: "a", type: "journal", name: "The Long Way", book: "X", place: "packs" }]);
  assert.equal(held.find({ type: "journal", name: "Adventure 2: Long Ways", importId: "" }, "X", "packs").uuid, "a");
});

test("links become real where the target is known and plain words where it is not", () => {
  assert.equal(linked("See @REF[a]{Moth} and @REF[b]{Hammer}.", id => id === "a" ? "Item.x" : null), "See @UUID[Item.x]{Moth} and Hammer.");
});
test("documents carry their source, and results point at what they name", () => {
  const entry = { kind: "RollTable", type: "table", name: "Finds", page: "3", folder: [], importId: "X-table-finds", notes: [], formula: "1d20", description: "", results: [{ range: [1, 5], name: "Moth", link: "@REF[a]" }, { range: [6, 20], name: "Dust", link: "@REF[b]" }] };
  const doc = toDocument({ entry, book: "X" }, { id: idFor(entry.importId), uuidOf: id => id === "a" ? "Item.x" : null, icon });
  assert.deepEqual(doc.results.map(r => [r.type, r.documentUuid, r.weight]), [["document", "Item.x", 5], ["text", undefined, 15]]);
  assert.equal(doc.flags.dreamsandmachines.source.importId, "X-table-finds");
  assert.match(doc._id, /^[A-Za-z0-9]{16}$/);
});
test("an NPC's notes reach the GM, and its items have ids that stay the same", () => {
  const r = read(), row = { entry: of(r, "npc"), book: "X" }, how = { id: "x", uuidOf: () => null, icon };
  const a = toDocument(row, how), b = toDocument(row, how);
  assert.deepEqual(a.items.map(i => i._id), b.items.map(i => i._id));
  if ( row.entry.notes.length ) assert.ok(a.system.gmNotes.includes(row.entry.notes[0]));
  assert.equal(a.prototypeToken.actorLink, false);
});
test("folders go by book, then kind", () => {
  const entry = { type: "weapon", folder: ["Weapons", "Military"] };
  assert.deepEqual(pathOf(entry, "My Book"), ["My Book", "Weapons", "Military"]);
  assert.deepEqual(pathOf({ type: "npc", folder: ["Creatures"] }, "My Book", { kindName: "NPCs" }), ["My Book", "NPCs", "Creatures"]);
  assert.equal(packOf("armor"), "dnm-equipment");
  assert.equal(packOf("character"), null);
});

test("numbers can be corrected before they are written", () => {
  const n = of(read(), "npc");
  assert.equal(numbersOf(n).find(x => x.path === "attributes.might.value").value, 6);
  setNumber(n, "attributes.might.value", 9);
  setNumber(n, "personalThreat.max", 4);
  assert.equal(n.system.attributes.might.value, 9);
  assert.deepEqual([n.system.personalThreat.max, n.system.personalThreat.value], [4, 4]);
});
test("what a sheet names but no compendium holds becomes a simple item, without live markup", () => {
  const i = simpleItem({ type: "weapon", name: "Prod", cells: { name: "Prod", type: "Melee", damage: "Stunned 2" }, text: "<img src=x>" });
  assert.deepEqual([i.system.damage[0].injury, i.system.damage[0].rating], ["Stunned", 2]);
  assert.ok(!i.system.description.includes("<img"));
});
test("pictures follow the name", () => {
  assert.equal(pictureFor("weapon", "Fog Bow"), "smoke-bomb");
  assert.equal(pictureFor("npc", "Someone"), "person");
  assert.equal(pictureFor("glif", "Sleep"), "");
});
