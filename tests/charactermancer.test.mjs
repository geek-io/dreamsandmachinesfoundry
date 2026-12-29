import test from "node:test";
import assert from "node:assert/strict";
import { abilitiesOf, actorData, archetypesFor, blankDraft, build, equipmentGroups, growthOffers, makeCatalog, mayTake, normalizeDraft, originWeapon, spendGrowth, talentGives } from "../scripts/rules/charactermancer.mjs";

// Everything here is invented: no names or text from the books.
const mod = (spirit = 0, supply = 0, techLevel = 0) => ({ spirit, supply, techLevel });
const g = (name, choose = "") => ({ uuid: `u.${name}`, name, choose });
const E = (type, name, system = {}, more = {}) => ({ uuid: `u.${name}`, type, name, img: "", system: { description: "", modifiers: mod(), ...system }, ...more });
const talent = (name, system = {}) => E("talent", name, { group: "archetype", from: "Baker", requires: "", ranks: { value: 1, max: 1 }, ...system });
const weapon = (name, category, techLevel, mode = "ranged") => E("weapon", name, { category, damage: [{ mode }], qualities: [], stock: { techLevel, batch: 1 } });
const archetype = (name, system = {}) => E("archetype", name, {
  tier: "core", truth: name, attributeSpread: { first: 3, second: 2, third: 1 }, attributeOptions: ["might", "quickness", "insight"], skillSpread: { first: 2, second: 1, third: 1 }, skillOptions: ["move", "fight", "talk"],
  coin: 0, growthCost: 3, requires: { origin: "" }, notFirst: false, talentList: [], equipmentChoices: [], modifiers: mod(1, 1, 1), ...system
});

const cat = makeCatalog([
  E("origin", "Hill Folk", { truth: "Hill Folk", attributes: { resolve: 1 }, skills: { survive: 1 }, currency: "coin", modifiers: mod(2, 0, 1), grants: [g("Sure Feet")], choices: [{ kind: "attributes", count: 1, amount: 1, options: ["might", "insight"] }] }),
  E("origin", "Lantern Kin", { truth: "Lantern Kin", currency: "scards", modifiers: mod(0, 0, 1), grants: [g("Many Friends", "pick 1"), g("Night Signs", "pick 1")], choices: [], description: "One of the character's weapons must be a Lantern Pole." }),
  archetype("Baker", { coin: 6, talentList: [g("Warm Bread", "pick 1"), g("Big Bags", "pick 1")], equipmentChoices: [
    { label: "Oven mitt", grants: [g("Oven Mitt")] }, { label: "A Whistle and 3 coin, or 6 coin", grants: [g("Whistle")] }, { label: "One hand-made ranged weapon", grants: [] },
    { label: "Old Kettle, Good Kettle, or Machine Kettle", grants: [g("Old Kettle"), g("Good Kettle"), g("Machine Kettle")] }, { label: "2 complete patterns and 1 pattern fragments", grants: [] }
  ] }),
  archetype("Stargazer", { tier: "advanced", growthCost: 2 }), archetype("Pole Bearer", { tier: "advanced", growthCost: 3, requires: { origin: "Lantern Kin" } }),
  archetype("Mayor", { tier: "settlement", talentList: [g("Loud Voice", "pick 1"), g("Town Hall", "later")] }),
  E("temperament", "Grumpy", { truth: "Grumpy", attribute: "might", freeAttributes: 1, skillOptions: ["sneak", "study"], bondKind: "rivalry", exhaustion: "angry" }),
  E("temperament", "Merry", { truth: "", attribute: "resolve", freeAttributes: 1, skillOptions: ["talk", "move"], bondKind: "supportive", exhaustion: "tired" }),
  talent("Sure Feet", { group: "origin", from: "Hill Folk" }), talent("Many Friends", { group: "origin", from: "Lantern Kin", description: "<p>You receive one additional bond with someone.</p>" }), talent("Night Signs", { group: "origin", from: "Lantern Kin", description: "<p>You know two GLIFs.</p>" }),
  talent("Warm Bread"), talent("Big Bags", { modifiers: mod(0, 3), description: "You begin the game with +4 coin. You possess a Rolling Pin." }), talent("Town Hall", { group: "settlement", from: "Mayor" }), talent("Loud Voice", { group: "settlement", from: "Mayor" }),
  talent("Quick Nap", { group: "general", from: "" }), talent("Sulk", { group: "general", from: "", requires: "Grumpy" }), talent("Never Sulk", { group: "general", from: "", requires: "Not with Sulk" }), talent("Star Chart", { from: "Stargazer" }),
  weapon("Sling", "handmade", 1), weapon("Rail Sling", "handmade", 5), weapon("Club", "handmade", 1, "melee"), weapon("Lantern Pole", "conduit", 4), weapon("Glow Bow", "conduit", 1),
  ...["Oven Mitt", "Whistle", "Rolling Pin"].map(n => E("gear", n, { stock: { techLevel: 0, batch: 1 } })), ...[["Old Kettle", 1], ["Good Kettle", 2], ["Machine Kettle", 6]].map(([n, techLevel]) => E("gear", n, { stock: { techLevel, batch: 1 } })),
  E("glif", "Open", { complexity: 1 }), E("glif", "Shut", { complexity: 2 }), E("glif", "Fold", { complexity: 3 }),
  ...["Lamp", "Pump", "Bell"].map(n => E("pattern", n, { kind: "atoma", fragments: { found: 0, needed: 3 } }))
]);
const u = name => cat.list.find(e => e.name === name).uuid, e = name => cat.get(u(name));

const full = (over = {}) => ({
  ...blankDraft(), name: "Wren", short: "a", long: "b", players: 4, origin: u("Hill Folk"), archetype: u("Baker"), temperament: u("Grumpy"), originAttributes: ["insight"], attributeOrder: ["might", "quickness", "insight"], bestSkill: "fight",
  freeAttributes: ["resolve"], temperamentSkill: "study", archetypeTalents: [u("Warm Bread")], gear: { 1: "money:6 coin", 2: u("Sling"), 3: u("Good Kettle") }, patterns: [u("Lamp"), u("Pump")], fragments: [u("Bell")],
  bonds: [{ uuid: "", name: "Ash", kind: "supportive", note: "" }, { uuid: "", name: "Fern", kind: "supportive", note: "" }], ...over
});

test("every choice adds to the numbers, and a full draft is ready", () => {
  const b = build(cat, full());
  assert.deepEqual(b.open, []);
  assert.equal(b.ready, true);
  assert.deepEqual(b.attributes, { might: 10, quickness: 8, insight: 8, resolve: 8 });
  assert.deepEqual(b.skills, { move: 2, fight: 3, sneak: 1, talk: 2, operate: 1, study: 2, survive: 2 });
  assert.equal(b.spirit.max, 4 + 2 + 1);
  assert.equal(b.supply.max, 1 + 1);
  assert.equal(b.techLevel.value, 2);
  assert.deepEqual(b.money, { coin: 8, scards: 0 });
  assert.deepEqual(b.gear.map(x => x.name), ["Oven Mitt", "Sling", "Good Kettle"]);
  assert.deepEqual(b.parts.might.map(p => p.value), [6, 3, 1]);
});

test("an empty draft asks for everything and breaks nothing", () => {
  const b = build(cat, blankDraft()), codes = b.open.map(o => o.code);
  for ( const code of ["origin", "archetype", "temperament", "name", "bonds"] ) assert.ok(codes.includes(code), code);
  assert.equal(b.ready, false);
  assert.equal(b.attributes.might, 6);
});

test("goals and bonds may wait, choices may not", () => {
  const b = build(cat, full({ short: "", bonds: [] }));
  assert.equal(b.ready, true);
  assert.deepEqual(b.open.map(o => o.code).sort(), ["bonds", "goals"]);
  assert.equal(build(cat, full({ archetypeTalents: [] })).ready, false);
});

test("picks that are not on offer are ignored", () => {
  const b = build(cat, full({ originAttributes: ["quickness"], archetypeTalents: [u("Star Chart")], gear: { 1: "nothing", 2: u("Rail Sling"), 3: u("Machine Kettle") } }));
  assert.deepEqual(b.choice.originAttributes.picked, []);
  assert.deepEqual(b.archetypeTalents, []);
  // The mitt, and the one weapon within reach: with a single option there is nothing to pick.
  assert.deepEqual(b.gear.map(x => x.name), ["Oven Mitt", "Sling"]);
});

test("the first bond is the temperament's kind, and the group's size sets the number", () => {
  const b = build(cat, full());
  assert.deepEqual(b.bonds.map(x => x.kind), ["rivalry", "supportive"]);
  assert.equal(build(cat, full({ players: 2 })).bondsDue, 1);
  assert.equal(build(cat, full({ origin: u("Lantern Kin"), originTalents: [u("Many Friends")], players: 6 })).bondsDue, 4);
});

test("equipment lines: money instead of a thing, weapons of a kind, and the Tech Level", () => {
  const at = techLevel => equipmentGroups(cat, { origin: e("Hill Folk"), archetype: e("Baker"), techLevel });
  const { groups, coin } = at(2);
  assert.equal(coin, 0);
  assert.deepEqual(groups[1].options.map(o => [o.name, o.coin]), [["Whistle", 3], ["6 coin", 6]]);
  assert.deepEqual(groups[2].options.map(o => o.name), ["Sling"]);
  assert.deepEqual(groups[3].options.map(o => o.name), ["Old Kettle", "Good Kettle"]);
  assert.equal(groups[3].beyond, 1);
  assert.deepEqual([groups[4].complete, groups[4].fragments], [2, 1]);
  assert.equal(at(5).groups[2].options.length, 2);
});

test("an origin with its own weapon and its own money", () => {
  assert.equal(originWeapon(e("Lantern Kin")), "Lantern Pole");
  const draft = full({ origin: u("Lantern Kin"), originAttributes: [], originTalents: [u("Many Friends")] }), b = build(cat, draft);
  assert.ok(b.kit.groups[2].options.some(o => o.name === "Lantern Pole"), "above the Tech Level, but it is theirs");
  assert.ok(b.open.some(o => o.code === "originWeapon"));
  assert.deepEqual(b.money, { coin: 0, scards: 8 });
  assert.equal(build(cat, { ...draft, gear: { ...draft.gear, 2: u("Lantern Pole") } }).ready, true);
});

test("what a talent gives is read from its text", () => {
  assert.deepEqual([talentGives(e("Many Friends")).bonds, talentGives(e("Big Bags")).coin, talentGives(e("Big Bags")).items], [1, 4, ["Rolling Pin"]]);
  const b = build(cat, full({ archetypeTalents: [u("Big Bags")] }));
  assert.equal(b.money.coin, 12);
  assert.equal(b.supply.max, 5);
  assert.ok(b.gear.some(x => x.name === "Rolling Pin"));
});

test("two GLIFs of complexity 3 between them", () => {
  const with2 = glifs => build(cat, full({ origin: u("Lantern Kin"), originAttributes: [], originTalents: [u("Night Signs")], glifs: glifs.map(u) })).startGlifs.map(x => x.name);
  assert.deepEqual(with2(["Open", "Shut"]), ["Open", "Shut"]);
  assert.deepEqual(with2(["Fold", "Open"]), ["Open"]);
});

test("archetypes: advanced ones need growth, some need an origin, settlement ones come later", () => {
  const names = (origin, growth) => archetypesFor(cat, e(origin), growth).open.map(a => a.name);
  assert.deepEqual(names("Hill Folk", 0), ["Baker"]);
  assert.deepEqual(names("Hill Folk", 3), ["Baker", "Stargazer"]);
  assert.deepEqual(names("Lantern Kin", 3), ["Baker", "Stargazer", "Pole Bearer"]);
  assert.equal(archetypesFor(cat, e("Lantern Kin"), 0).shut.length, 2);
});

test("talents ask for a temperament, an archetype, or the absence of another talent", () => {
  const who = { origin: e("Hill Folk"), temperament: e("Grumpy"), archetypes: [e("Baker")], talents: [e("Warm Bread")] };
  const may = (name, more) => mayTake(cat, e(name), { ...who, ...more });
  assert.deepEqual(["Quick Nap", "Sulk", "Never Sulk", "Big Bags", "Star Chart", "Warm Bread", "Many Friends"].map(n => may(n)), [true, true, true, true, false, false, false]);
  assert.equal(may("Sulk", { temperament: e("Merry") }), false);
  assert.equal(may("Never Sulk", { talents: [e("Sulk")] }), false);
});

test("growth is spent in order: a talent makes the next one dearer, and a new archetype opens its talents", () => {
  const { ungrown } = build(cat, full()), buy = (what, name) => ({ what, key: name ? u(name) : "", uuid: "", name: "", kind: "supportive", note: "", text: "x", pick: "", replaces: -1 });
  const s = spendGrowth(cat, ungrown, 10, [buy("talent", "Quick Nap"), buy("talent", "Star Chart"), buy("archetype", "Stargazer"), buy("talent", "Star Chart"), { ...buy("attribute"), key: "might" }, buy("bond")]);
  // The origin's own ability is not counted as a talent.
  assert.deepEqual(s.rows.map(r => r.cost), [1, 0, 2, 2, 3, 2]);
  assert.deepEqual(s.rows.map(r => r.wrong), [false, true, false, false, false, false]);
  assert.equal(s.left, 0);
  assert.equal(s.now.attributes.might, 11);
  assert.equal(ungrown.attributes.might, 10);
  assert.equal(spendGrowth(cat, ungrown, 1, [buy("bond")]).rows[0].wrong, true);
});

test("what cannot rise further is not on offer, and what is too dear says so", () => {
  const { ungrown } = build(cat, full()), offers = growthOffers(cat, { ...ungrown, techLevel: 6, attributes: { might: 16, quickness: 9, insight: 12, resolve: 8 }, skills: { ...ungrown.skills, move: 6 } }, 2);
  const at = (what, key) => offers.find(o => (o.what === what) && (!key || (o.key === key)));
  assert.equal(at("techLevel"), undefined);
  assert.equal(at("attribute", "might"), undefined);
  assert.equal(at("skill", "move"), undefined);
  assert.equal(at("attribute", "quickness").affordable, true);
  assert.equal(at("attribute", "insight").affordable, false);
});

test("a settlement archetype brings one of its special abilities, which cannot be bought alone", () => {
  const { ungrown } = build(cat, full()), archetype = { what: "archetype", key: u("Mayor"), pick: u("Loud Voice") };
  assert.deepEqual(abilitiesOf(cat, e("Mayor")).map(a => a.name), ["Loud Voice"]);
  const s = spendGrowth(cat, ungrown, 10, [archetype]);
  assert.ok(s.now.talents.includes(e("Loud Voice")));
  const names = growthOffers(cat, { ...s.now, talents: ungrown.talents }, 10).filter(o => o.what === "talent").map(o => o.entry.name);
  assert.ok(names.includes("Town Hall") && !names.includes("Loud Voice"));
});

test("a bond, a truth or an ability that was bought must be said", () => {
  const codes = buys => build(cat, full({ growth: 9, buys })).open.map(o => o.code);
  assert.deepEqual(codes([{ what: "bond", name: "" }, { what: "truth", text: " ", replaces: -1 }, { what: "archetype", key: u("Mayor"), pick: "" }]), ["bondName", "truthText", "abilityPick"]);
  assert.deepEqual(codes([{ what: "bond", name: "Ash" }, { what: "truth", text: "Hums" }, { what: "archetype", key: u("Mayor"), pick: u("Loud Voice") }]), []);
});

test("starting as an advanced archetype is paid from the growth", () => {
  const b = build(cat, full({ archetype: u("Stargazer"), growth: 5, buys: [{ what: "techLevel", key: "" }], gear: {} }));
  assert.deepEqual([b.price, b.grown.left, b.techLevel.value], [2, 1, 3]);
  assert.ok(build(cat, full({ archetype: u("Stargazer"), growth: 1 })).open.some(o => o.code === "archetypePrice"));
  assert.ok(build(cat, full({ growth: 11 })).open.some(o => o.code === "tooMuch"));
});

test("the finished actor carries everything the draft added up to", () => {
  const draft = full({ growth: 3, buys: [{ what: "attribute", key: "resolve", text: "" }], truths: ["Afraid of geese", " "] }), b = build(cat, draft);
  const data = actorData(draft, b, { item: (x, system) => ({ name: x.name, type: x.type, system }), truthLabel: "growth", growthLabel: r => r.buy.key, plainItem: name => ({ name, type: "gear" }) });
  assert.equal(data.system.attributes.resolve.value, 9);
  assert.equal(data.system.spirit.value, b.spirit.max);
  assert.deepEqual(data.system.growth, { value: 1, spent: 2, log: [{ what: "resolve", cost: 2, note: "" }] });
  assert.deepEqual(data.system.truths.map(t => t.text), ["Afraid of geese"]);
  assert.equal(data.items.find(i => i.name === "Baker").system.primary, true);
  assert.deepEqual(data.items.filter(i => i.type === "pattern").map(i => i.system.fragments.found), [3, 3, 1]);
  assert.deepEqual(data.system.bonds.map(x => x.name), ["Ash", "Fern"]);
});

test("a draft from a chat card is cleaned before it is used", () => {
  const d = normalizeDraft({ name: "x".repeat(999), attributeOrder: ["might", "constructor", 4], gear: { 1: "a", __proto__x: "b", "2": 7 }, buys: [{ what: "everything" }, { what: "bond", kind: "evil" }], truths: [1, "ok"], growth: "-4", extra: true });
  assert.equal(d.name.length, 300);
  assert.deepEqual(d.attributeOrder, ["might", "", ""]);
  assert.deepEqual(d.gear, { 1: "a" });
  assert.deepEqual(d.buys.map(b => [b.what, b.kind]), [["bond", "supportive"]]);
  assert.deepEqual([d.truths, d.growth, "extra" in d], [["ok"], 0, false]);
  assert.deepEqual(normalizeDraft(null), blankDraft());
});

test("the GM's own copy of an entry comes before the compendium's, and old links still find it", () => {
  const mine = E("talent", "Warm Bread", { from: "Baker" }, { uuid: "Item.mine" }), both = makeCatalog([mine, E("talent", "Warm Bread", { from: "Baker" }, { uuid: "Compendium.x" })]);
  assert.equal(both.list.length, 1);
  assert.equal(both.get("Compendium.x"), mine);
});
