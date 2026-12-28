/** The sheet's smaller windows: resting, being hit, Adrenaline Rush, Supply, growth, and the GM's session and scene buttons. */
import { SYSTEM_ID, RESTS, EXHAUSTION } from "../config.mjs?v=0.1.4";
import { Pools } from "../pools.mjs?v=0.1.4";
import { WRECK, repairDifficulty } from "../rules/vehicle.mjs?v=0.1.4";
import { restSpirit, shareLimit } from "../rules/harm.mjs?v=0.1.4";
import { MOMENTUM_MAX, startingThreat, supplyRefill } from "../rules/economy.mjs?v=0.1.4";
import { addGrowth, growthOptions } from "../rules/creation.mjs?v=0.1.4";
import { ask, esc, formValues, loc, party, warn } from "../util.mjs?v=0.1.4";

/* One row of a form: a label, its field and one tooltip for both. */
const row = (key, field, cls = "") => `<label class="dnm-row ${cls}" data-tooltip="${esc(loc(`${key}Tip`))}"><span>${esc(loc(key))}</span>${field}</label>`;
const number = (key, name, value, { min = 0, max = 99, focus = false } = {}) => row(key, `<input type="number" name="${name}" value="${value}" min="${min}" max="${max}"${focus ? " autofocus" : ""}>`);
const text = (key, name, value = "", focus = false) => row(key, `<input type="text" name="${name}" value="${esc(value)}"${focus ? " autofocus" : ""}>`);
const check = (key, name, on = false) => row(key, `<input type="checkbox" name="${name}"${on ? " checked" : ""}>`, "check");
const select = (key, name, options, value) => row(key, `<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`);
const line = (key, data) => `<p>${esc(loc(key, data))}</p>`;
const submit = (label, icon) => ({ action: "ok", label: loc(label), tip: loc(`${label}Tip`), icon, default: true, callback: (event, button) => formValues(button) });

/** Breather, Break or Bed (PG 78-80). */
export async function rest(actor) {
  const friends = party(actor);
  const radios = RESTS.map((r, i) => `<label data-tooltip="${esc(loc(`Rest.${r}Tip`))}"><input type="radio" name="rest" value="${r}"${i ? "" : " checked autofocus"}><b>${esc(loc(`Rest.${r}`))}</b><i>+${restSpirit(r)}</i></label>`).join("");
  const data = await ask({
    title: loc("Rest.title", { name: actor.name }), width: 440,
    content: `<fieldset class="dnm-choice">${radios}</fieldset>${number("Rest.extra", "extra", 0, { min: -6, max: 6 })}${check("Rest.fullDay", "fullDay")}
      ${friends.length ? select("Rest.share", "to", [["", loc("Rest.nobody")], ...friends.map(f => [f.uuid, f.name])], "") + number("Rest.amount", "amount", 1, { min: 0, max: 6 }) : ""}`,
    buttons: [submit("Rest.do", "ra ra-campfire")]
  });
  if ( !data ) return;
  const fullDay = data.fullDay && (data.rest === "bed");
  const total = restSpirit(data.rest, { extra: Number(data.extra) || 0 });
  const given = data.to ? Math.min(shareLimit(total), Math.max(0, Number(data.amount) || 0)) : 0;
  if ( given ) {
    const bond = actor.system.bonds.some(b => (b.uuid === data.to) && (b.kind === "supportive") && !b.departed);
    if ( !(await Pools.giveSpirit(data.to, given + (bond ? 1 : 0))) ) return;
  }
  await actor.gainSpirit(total - given, { endExhaustion: true });
  const done = await actor.recover(data.rest, { fullDay });
  if ( fullDay ) {
    const { value, coin } = supplyRefill(actor.system.supply);
    await actor.update({ "system.supply.value": value, "system.coin": actor.system.coin + coin });
  }
  await actor.report("Rest.done", { rest: loc(`Rest.${data.rest}`), spirit: total - given }, given ? "Rest.shared" : (done.healed ? "Rest.healed" : (done.threat ? "Rest.worse" : null)));
}

/** An attack or hazard gets through: take the Injury, pay Spirit, or give up the armor (PG 87). */
export async function takeHit(actor, hit = null) {
  if ( !hit ) {
    hit = await ask({
      title: loc("Hit.title", { name: actor.name }), width: 400,
      content: `${text("Hit.injury", "injury", "", true)}${number("Hit.rating", "rating", 1, { min: 0, max: 20 })}${number("Hit.count", "count", 1, { min: 1, max: 9 })}${check("Hit.breaker", "breaker")}${check("Hit.nonLethal", "nonLethal")}`,
      buttons: [submit("Hit.next", "ra ra-burst-blob")]
    });
    if ( !hit ) return;
  }
  const name = hit.injury || loc("Injury.unnamed"), count = Math.max(1, hit.count || 1);
  for ( let i = 1; i <= count; i++ ) {
    const cost = actor.avoidCost(hit.rating, hit.breaker), means = actor.avoidMeans(cost), { kind, have } = means;
    const armor = actor.type !== "character" ? null : actor.items.find(x => (x.type === "armor") && x.system.equipped && !x.system.sacrificed);
    const buttons = [{ action: "take", label: loc("Hit.take"), tip: loc(kind === "spirit" ? "Hit.takeTip" : "Hit.takeOtherTip"), icon: "ra ra-broken-bone" }];
    if ( means.can ) buttons.unshift({ action: "pay", label: loc(`Hit.payBy.${kind}`, { n: cost }), tip: loc("Hit.payTip"), icon: "ra ra-player-dodge", default: true });
    else if ( (kind === "spirit") && have ) buttons.unshift({ action: "delay", label: loc("Hit.delay", { n: have }), tip: loc("Hit.delayTip"), icon: "ra ra-hourglass", default: true });
    if ( armor ) buttons.push({ action: "armor", label: loc("Hit.armor", { name: armor.name }), tip: loc("Hit.armorTip"), icon: "ra ra-broken-shield" });
    const p = actor.protection;
    const answer = await ask({
      title: loc("Hit.title", { name: actor.name }), width: 460,
      content: `<p class="dnm-lead">${esc(name)} ${hit.rating}${count > 1 ? ` <small>${esc(loc("Hit.of", { i, count }))}</small>` : ""}</p>${line(`Hit.explainBy.${kind}`, { cost, have, protection: hit.breaker ? p.breaker : p.value, pilot: means.pilot?.name ?? loc("Vehicle.nobody") })}`,
      buttons
    });
    if ( !answer ) return;
    if ( answer === "take" ) {
      const group = actor.hasPairs && (actor.system.group.size > 1), standing = !actor.system.defeated;
      await actor.takeInjury({ name, rating: hit.rating, nonLethal: !!hit.nonLethal });
      const down = (actor.type === "vehicle") && standing && actor.system.defeated;
      await actor.report(group ? "Hit.lostOne" : "Hit.took", { injury: name, rating: hit.rating, left: actor.system.group?.size }, down ? "Vehicle.wrecked" : null);
      if ( down ) { await shakeCrew(actor); return; }
    }
    if ( answer === "pay" ) {
      if ( !(await actor.payToAvoid(cost)) ) return;
      await actor.report(`Hit.paidBy.${kind}`, { injury: name, n: cost });
    }
    if ( answer === "delay" ) {
      if ( !(await actor.spendSpirit(have)) ) return;
      await actor.takeInjury({ name, rating: hit.rating, nonLethal: !!hit.nonLethal, delayed: true });
      await actor.report("Hit.delayed", { injury: name, n: have });
    }
    if ( answer === "armor" ) {
      await armor.update({ "system.sacrificed": true, "system.equipped": false });
      await actor.update({ "system.defeated": true });
      await actor.report("Hit.lostArmor", { injury: name, armor: armor.name });
    }
  }
}

/** Everyone aboard a wrecked vehicle is hurt with it (PG 174). */
async function shakeCrew(vehicle) {
  for ( const { uuid } of vehicle.system.crew ) {
    const actor = await fromUuid(uuid);
    if ( actor?.isOwner ) await takeHit(actor, { injury: loc("Vehicle.shaken"), ...WRECK });
  }
}

/** Mending one of a vehicle's injuries: Insight and Operate, and Supply equal to its Tech Level (PG 175). The one who mends pays and rolls. */
export async function repair(vehicle, mender, roll) {
  const need = vehicle.system.stock.techLevel, pays = mender.type === "character", difficulty = repairDifficulty(vehicle.system.qualities);
  if ( pays && (mender.system.supply.value < need) ) return warn("Vehicle.noSupply", { name: mender.name, need, have: mender.system.supply.value });
  const go = await ask({
    title: loc("Vehicle.repairTitle", { name: vehicle.name }), content: line(pays ? "Vehicle.repairText" : "Vehicle.repairFree", { name: mender.name, need, difficulty }),
    buttons: [{ action: "yes", label: loc("Vehicle.repairDo"), tip: loc("Vehicle.repairDoTip"), icon: "ra ra-wrench", default: true }]
  });
  if ( !go ) return null;
  if ( pays && need ) await mender.update({ "system.supply.value": mender.system.supply.value - need });
  return roll(mender, { attribute: "insight", skill: "operate", difficulty, note: loc("Vehicle.repairNote", { name: vehicle.name }) });
}

/** How far it came decides how hard it rams (PG 174). */
export async function ram(vehicle) {
  const data = await ask({
    title: loc("Vehicle.ramTitle", { name: vehicle.name }), content: `${line("Vehicle.ramText")}${number("Vehicle.zones", "zones", vehicle.system.speed, { min: 1, max: 20, focus: true })}`,
    buttons: [submit("Vehicle.ramDo", "ra ra-crush")]
  });
  return data ? Math.max(1, Number(data.zones) || 1) : null;
}

/** Spirit now, trouble later (PG 77, 82). */
export async function adrenaline(actor) {
  const n = await ask({
    title: loc("Adrenaline.title"), material: "light", width: 380, content: line("Adrenaline.text"),
    buttons: [1, 2, 3].map(n => ({ action: `s${n}`, label: loc("Adrenaline.gain", { n, threat: [1, 3, 6][n - 1] }), tip: loc("Adrenaline.gainTip"), callback: () => n }))
  });
  if ( n ) await actor.adrenaline(n);
}

/** Pull something useful out of the bag. It lasts until the scene ends (PG 133). */
export async function useSupply(actor) {
  const { supply, techLevel } = actor.system;
  const most = Math.min(supply.value, techLevel.value);
  if ( most < 1 ) return warn(supply.value ? "Supply.noTech" : "Supply.empty");
  const data = await ask({
    title: loc("Supply.title"), width: 420,
    content: `${line("Supply.text", { max: most })}${text("Supply.name", "name", "", true)}${number("Supply.cost", "cost", 1, { min: 1, max: most })}`,
    buttons: [submit("Supply.make", "ra ra-wrench")]
  });
  if ( !data ) return;
  const cost = Math.max(1, Math.min(most, Number(data.cost) || 1)), name = data.name?.trim() || loc("Supply.unnamed");
  await actor.update({ "system.supply.value": supply.value - cost });
  await actor.createEmbeddedDocuments("Item", [{ type: "gear", name, system: { fromSupply: true, kind: "tool", stock: { techLevel: Math.min(7, cost), equipped: true } } }]);
  await actor.report("Supply.done", { item: name, n: cost });
}

/** What an exhausted character can do about it: say which kind it is, or have a friend help (PG 80). */
export async function exhaustion(actor) {
  const s = actor.system, usual = actor.items.find(i => i.type === "temperament")?.system.exhaustion ?? s.exhaustion.type;
  if ( !s.exhaustion.active ) {
    const sure = await ask({ title: loc("Exhaustion.title"), content: line("Exhaustion.start"), buttons: [{ action: "yes", label: loc("Exhaustion.begin"), tip: loc("Exhaustion.beginTip"), icon: "ra ra-player-despair" }] });
    if ( sure ) await actor.update({ "system.exhaustion": { active: true, type: usual } });
    return;
  }
  const friends = party(actor);
  const answer = await ask({
    title: loc("Exhaustion.title"), width: 460,
    content: `${line("Exhaustion.text")}${select("Exhaustion.type", "type", EXHAUSTION.map(e => [e, `${loc(`Exhaustion.${e}.name`)}: ${loc(`Exhaustion.${e}.short`)}`]), s.exhaustion.type)}
      ${friends.length ? select("Exhaustion.friend", "friend", friends.map(f => [f.uuid, f.name]), friends[0].uuid) : ""}`,
    buttons: [
      { action: "type", label: loc("Exhaustion.setType"), tip: loc("Exhaustion.setTypeTip"), icon: "ra ra-player-despair", callback: (e, b) => ({ type: b.form.elements.type.value }) },
      { action: "help", label: loc("Exhaustion.help"), tip: loc("Exhaustion.helpTip"), icon: "ra ra-health", default: true, callback: (e, b) => ({ friend: b.form.elements.friend?.value ?? "", help: true }) },
      { action: "over", label: loc("Exhaustion.over"), tip: loc("Exhaustion.overTip"), icon: "ra ra-sunbeams", callback: () => ({ over: true }) }
    ]
  });
  if ( !answer ) return;
  if ( answer.over ) return actor.update({ "system.exhaustion.active": false });
  if ( answer.help ) {
    const friend = answer.friend ? await fromUuid(answer.friend) : null;
    const spirit = friend?.system.bonds.some(b => (b.uuid === actor.uuid) && (b.kind === "supportive") && !b.departed) ? 2 : 1;
    await actor.gainSpirit(spirit, { endExhaustion: true });
    return actor.report("Exhaustion.helped", { n: spirit, friend: friend?.name ?? loc("Exhaustion.someone") });
  }
  if ( answer.type === s.exhaustion.type ) return;
  // Any kind but the temperament's own adds 1 to Threat (PG 116-117).
  if ( (answer.type !== usual) && !(await Pools.change({ threat: 1 })) ) return;
  await actor.update({ "system.exhaustion.type": answer.type });
}

/** Spirit, Supply and Tech Level are worked out. This shows from what, and takes the part that is not on an item. */
export async function adjust(actor, key) {
  const { parts, bonus } = actor.system[key];
  const total = key === "techLevel" ? actor.system[key].value : actor.system[key].max;
  const known = { base: loc(`Adjust.${key}.base`), bonus: loc("Adjust.bonusPart") };
  const list = parts.map(p => `<li><span>${esc(known[p.label] ?? p.label)}</span><b>${p.value > 0 ? "+" : ""}${p.value}</b></li>`).join("");
  const data = await ask({
    title: loc(`Adjust.${key}.title`), width: 380,
    content: `<ul class="dnm-sum">${list}<li class="total"><span>${esc(loc("Adjust.total"))}</span><b>${total}</b></li></ul>${number("Adjust.bonus", "bonus", bonus, { min: -20, max: 20, focus: true })}`,
    buttons: [submit("Adjust.save", "ra ra-quill-ink")]
  });
  if ( data ) await actor.update({ [`system.${key}.bonus`]: Math.trunc(Number(data.bonus) || 0) });
}

/** Growth: gain it, or turn it into something (PG 118-119). */
export async function growth(actor) {
  const s = actor.system;
  const options = growthOptions({
    growth: s.growth.value, techLevel: s.techLevel.value, talentsKnown: actor.items.filter(i => i.type === "talent").length,
    attributes: Object.fromEntries(Object.entries(s.attributes).map(([k, v]) => [k, v.value])), skills: Object.fromEntries(Object.entries(s.skills).map(([k, v]) => [k, v.value]))
  });
  const label = o => {
    const [kind, key] = o.id.split(".");
    return key ? `${loc(`${kind === "attribute" ? "Attribute" : "Skill"}.${key}`)} ${o.value + 1}` : loc(`Growth.${kind}`);
  };
  const buttons = options.map(o => `<label class="${o.available ? "" : "off"}" data-tooltip="${esc(loc(o.capped ? "Growth.capped" : `Growth.${o.what}Tip`))}"><input type="radio" name="id" value="${o.id}"${o.available ? "" : " disabled"}><b>${esc(label(o))}</b><i>${o.cost}</i></label>`).join("");
  const answer = await ask({
    title: loc("Growth.title", { name: actor.name }), width: 520,
    content: `${line("Growth.text", { n: s.growth.value })}<fieldset class="dnm-choice grid">${buttons}</fieldset>${number("Growth.gain", "gain", 1, { min: 1, max: 10 })}`,
    buttons: [
      { action: "gain", label: loc("Growth.doGain"), tip: loc("Growth.doGainTip"), icon: "ra ra-sprout", callback: (e, b) => ({ gain: Number(b.form.elements.gain.value) || 0 }) },
      { action: "buy", label: loc("Growth.buy"), tip: loc("Growth.buyTip"), icon: "ra ra-sprout-emblem", default: true, callback: (e, b) => ({ id: b.form.elements.id.value }) }
    ]
  });
  if ( !answer ) return;
  if ( answer.gain ) return actor.update({ "system.growth.value": addGrowth(s.growth.value, answer.gain) });
  const option = options.find(o => o.id === answer.id);
  if ( !option ) return warn("Growth.pick");
  const updates = {
    "system.growth.value": s.growth.value - option.cost, "system.growth.spent": s.growth.spent + option.cost,
    "system.growth.log": [...s.growth.log, { what: label(option), cost: option.cost, note: "" }]
  };
  const [kind, key] = option.id.split(".");
  if ( key ) updates[`system.${kind}s.${key}.value`] = option.value + 1;
  if ( ["spirit", "supply", "techLevel"].includes(kind) ) updates[`system.${kind}.bonus`] = s[kind].bonus + 1;
  if ( kind === "bond" ) updates["system.bonds"] = [...s.bonds, { name: loc("Growth.newBond") }];
  if ( kind === "truth" ) updates["system.truths"] = [...s.truths, { text: loc("Growth.newTruth") }];
  await actor.update(updates);
  if ( ["talent", "archetype"].includes(kind) ) {
    const [item] = await actor.createEmbeddedDocuments("Item", [{ type: kind, name: loc(`Growth.new.${kind}`) }]);
    item.sheet.render({ force: true });
  }
}

/* -------------------------------------------- */
/*  For the GM                                  */
/* -------------------------------------------- */

/** Threat starts at 2 for each player character (PG 81). */
export async function startSession() {
  const data = await ask({
    title: loc("Session.title"), material: "light", width: 380,
    content: `${line("Session.text")}${number("Session.threat", "threat", startingThreat(party().length), { focus: true })}${number("Session.momentum", "momentum", 0, { max: MOMENTUM_MAX })}`,
    buttons: [submit("Session.start", "ra ra-sunbeams")]
  });
  if ( data ) await Pools.change({ threat: (Number(data.threat) || 0) - Pools.threat, momentum: Math.min(MOMENTUM_MAX, Number(data.momentum) || 0) - Pools.momentum });
}

/** Everything the end of a scene changes, shown first and then done at once (PG 76, 87, 133). */
export async function endScene() {
  const cast = game.actors.filter(a => ["character", "npc", "vehicle"].includes(a.type));
  const plan = [];
  if ( Pools.momentum ) plan.push([loc("EndScene.momentum"), () => Pools.change({ momentum: -1 })]);
  const scene = Pools.truths, lasting = scene.filter(t => !t.temporary);
  if ( lasting.length < scene.length ) plan.push([loc("EndScene.truths", { n: scene.length - lasting.length }), () => Pools.setTruths(lasting)]);
  for ( const actor of cast ) {
    const items = actor.items.contents, who = { name: actor.name };
    const delayed = items.filter(i => (i.type === "injury") && i.system.delayed && !i.system.nonLethal);
    const gone = items.filter(i => i.system.fromSupply || ((i.type === "injury") && i.system.nonLethal));
    const truths = actor.system.truths.filter(t => !t.temporary);
    const updates = {};
    if ( delayed.length ) plan.push([loc("EndScene.delayed", { ...who, injuries: delayed.map(i => i.name).join(", ") }), async () => {
      const worst = actor.injuries.filter(i => i.state === "treated").sort((a, b) => b.rating - a.rating)[0];
      await actor.updateEmbeddedDocuments("Item", [...delayed.map(i => ({ _id: i.id, "system.delayed": false })), ...(worst ? [{ _id: worst.id, "system.state": "untreated", "system.bedsDone": 0 }] : [])]);
    }]);
    if ( gone.length ) plan.push([loc("EndScene.gone", { ...who, items: gone.map(i => i.name).join(", ") }), () => actor.deleteEmbeddedDocuments("Item", gone.map(i => i.id))]);
    if ( truths.length < actor.system.truths.length ) updates["system.truths"] = truths;
    if ( (actor.type === "character") && actor.system.defeated ) { updates["system.defeated"] = false; plan.push([loc("EndScene.defeated", who), null]); }
    if ( actor.getFlag(SYSTEM_ID, "adrenaline") ) updates[`flags.${SYSTEM_ID}.adrenaline`] = false;
    if ( !foundry.utils.isEmpty(updates) ) plan.push([updates["system.truths"] ? loc("EndScene.ownTruths", who) : null, () => actor.update(updates)]);
  }
  const shown = plan.map(([label]) => label).filter(Boolean);
  const go = await ask({
    title: loc("EndScene.title"), material: "light", width: 440,
    content: shown.length ? `${line("EndScene.text")}<ul class="dnm-plan">${shown.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : line("EndScene.nothing"),
    buttons: [{ action: "ok", label: loc("EndScene.do"), tip: loc("EndScene.doTip"), icon: "ra ra-hourglass", default: true }]
  });
  if ( go ) for ( const [, run] of plan ) await run?.();
}
