import test from "node:test";
import assert from "node:assert/strict";
import * as B from "../scripts/rules/browse.mjs";

const weapon = (name, more = {}, where = {}) => B.describe({
  name, type: "weapon", system: { source: { book: "PG", page: "140" }, category: "military", stock: { techLevel: 2, coin: 5, rarity: 3 }, qualities: [{ key: "loud" }], damage: [{ mode: "ranged", injury: "Pierced", rating: 2, qualities: ["breaker"] }], ...more }
}, { documentName: "Item", uuid: `Compendium.x.${name}`, path: ["Player's Guide", "Weapons"], origin: "Equipment", ...where });
const filter = more => ({ ...B.emptyFilters(), ...more });

test("an entry says what it can be filtered by", () => {
  const e = weapon("Rail Gun");
  assert.deepEqual(e.qualities, ["loud", "breaker"]);
  assert.deepEqual([e.shelf, e.levels.tech, e.levels.rarity, e.price, e.currency, e.gm], ["weapon", 2, 3, 5, "coin", false]);
  assert.deepEqual([e.picks.category, e.picks.mode, e.picks.section], [["military"], ["ranged"], []]);
});

test("kinds the browser has no shelf for are left out", () => {
  assert.equal(B.describe({ name: "Ilka", type: "character" }, { documentName: "Actor", uuid: "Actor.a" }), null);
  assert.equal(B.describe({ name: "Falling" }, { documentName: "JournalEntryPage", uuid: "p", journal: "Dangers" }).shelf, "journal");
});

test("search ignores case, accents and curly quotes, and wants every word", () => {
  const e = weapon("Éclair’s Lance");
  assert.ok(B.matches(e, filter({ words: "eclair's LANCE" })));
  assert.ok(B.matches(e, filter({ words: "lance pierced" })));
  assert.ok(!B.matches(e, filter({ words: "lance bow" })));
});

test("the text is searched only when asked, and the hit is quoted", () => {
  const e = B.addText(weapon("Bow"), "<p>Made of <b>river</b> wood &amp; old wire.</p>");
  assert.ok(!B.matches(e, filter({ words: "river" })));
  assert.ok(B.matches(e, filter({ words: "river", inText: true })));
  assert.equal(B.snippet(e, "bow river"), "Made of river wood & old wire.");
  assert.equal(B.snippet(e, "bow"), "");
});

test("numbers, price, qualities and lists narrow together", () => {
  const e = weapon("Rail Gun");
  assert.ok(B.matches(e, filter({ levels: { tech: [1, 2] }, coin: 5, qualities: ["loud", "breaker"], picks: { mode: "ranged" } })));
  assert.ok(!B.matches(e, filter({ levels: { tech: [3] } })));
  assert.ok(!B.matches(e, filter({ coin: 4 })));
  assert.ok(!B.matches(e, filter({ qualities: ["loud", "quiet"] })));
  assert.ok(!B.matches(e, filter({ picks: { mode: "melee" } })));
  assert.ok(!B.matches(weapon("Relic", { stock: { coin: null } }), filter({ coin: 99 })), "no price is not a low price");
  assert.equal(weapon("Hook", { stock: { coin: null, scards: 4 } }).price, 4);
});

test("a shelf offers only what its entries differ in, and hidden filters are dropped", () => {
  const offer = B.offers([weapon("A"), weapon("B", { stock: { techLevel: 4, coin: 5, rarity: 3 } })]);
  assert.deepEqual([Object.keys(offer.levels), Object.keys(offer.picks), offer.coin], [["tech"], [], false]);
  const f = B.trim(filter({ levels: { tech: [2], rarity: [3] }, coin: 3, picks: { from: "Tech" }, qualities: ["quiet", "loud"] }), offer);
  assert.deepEqual([f.levels, f.coin, f.picks, f.qualities], [{ tech: [2] }, null, {}, ["loud"]]);
});

test("a copy in the world hides behind its original", () => {
  const original = weapon("Bow"), copy = { ...weapon("Bow", {}, { uuid: "Item.b", origin: "" }), copyOf: original.uuid }, own = weapon("Club", {}, { uuid: "Item.c", origin: "" });
  const all = [original, copy, own];
  assert.deepEqual(B.withoutCopies(all, filter()), [original, own]);
  assert.deepEqual(B.withoutCopies(all, filter({ place: "world" })).filter(e => B.matches(e, filter({ place: "world" }))), [copy, own]);
});

test("sorting puts what has no value last, both ways", () => {
  const list = [weapon("C", { stock: { coin: 1 } }), weapon("B", { stock: {} }), weapon("A", { stock: { coin: 9 } })], names = sort => B.sortEntries(list, sort).map(e => e.name).join("");
  assert.equal(names({ by: "name" }), "ABC");
  assert.equal(names({ by: "price" }), "CAB");
  assert.equal(names({ by: "price", down: true }), "ACB");
});

test("things named after the search come before things that mention it, and pages after things", () => {
  const page = B.addText(B.describe({ name: "Bow Making" }, { documentName: "JournalEntryPage", uuid: "p" }), ""), text = B.addText(weapon("Arrow"), "for a bow"), bow = weapon("Long Bow");
  const f = filter({ words: "bow", inText: true });
  assert.deepEqual(B.nearestFirst(B.sortEntries([page, text, bow]), f).map(e => e.name), ["Long Bow", "Bow Making", "Arrow"]);
  assert.deepEqual(B.sortEntries([weapon("10. Pier"), weapon("2. Gate")]).map(e => e.name), ["2. Gate", "10. Pier"]);
});
