/** Rolling the dice, and the chat card that spends what they earn. The rules themselves are in rules/. */
import { SYSTEM_ID, ATTRIBUTES, SKILLS } from "./config.mjs?v=0.1.2";
import { Pools } from "./pools.mjs?v=0.1.2";
import { tally } from "./rules/card.mjs?v=0.1.2";
import { buildTest, poolSize, rerollLimit, scoreDie, isComplication } from "./rules/dice.mjs?v=0.1.2";
import { ask, choices, esc, formValues, loc, party, template, warn } from "./util.mjs?v=0.1.2";
import { RollWindow } from "./apps/roll-window.mjs?v=0.1.2";
import { takeHit } from "./apps/dialogs.mjs?v=0.1.2";

const { renderTemplate } = foundry.applications.handlebars;

/** The actor a click means when the card does not say: the selected token, then the user's own character. */
export function myActor() {
  const token = canvas.ready ? canvas.tokens.controlled.find(t => t.actor?.canRoll)?.actor : null;
  return token ?? (game.user.character?.canRoll ? game.user.character : null) ?? game.actors.find(a => a.canRoll && a.hasPlayerOwner && a.isOwner) ?? null;
}

/** Turn what the roll window holds into the numbers of the test. Used for its preview and for the roll. */
export function compose(actor, test) {
  const npc = actor.type === "npc";
  const item = actor.items.get(test.itemId) ?? null;
  const talents = Object.entries(test.talents).filter(([, on]) => on).map(([id]) => actor.items.get(id)).filter(Boolean);
  const truths = Object.values(test.truths).filter(t => t.effect);
  const modifiers = truths.map(t => ({ difficulty: t.effect === "easier" ? -1 : 1, count: t.count }));
  if ( test.unbraced && item?.hasQuality("heavy") ) modifiers.push({ difficulty: 1 });
  if ( test.isFollowUp ) modifiers.push({ difficulty: 1 });
  const built = buildTest({
    attribute: test.attribute, difficulty: test.mode === "defend" ? null : test.difficulty, range: test.range,
    techLevel: npc ? 99 : actor.system.techLevel.value, item, trained: test.trained,
    exhaustion: npc ? null : actor.system.exhaustion, modifiers, rules: talents.flatMap(t => t.system.rules), helpers: test.helpers.length
  });
  const sum = key => talents.reduce((n, t) => n + (t.system.cost?.[key] ?? 0), 0);
  const dice = poolSize(test.bought, built.freeDice);
  return { ...built, npc, item, talents, truths, dice, spirit: test.bought + sum("spirit"), threat: built.threat + sum("threat"), bonusMomentum: built.bonusMomentum + test.extraMomentum };
}

/** Open the roll window. */
export function openRoll(actor, test = {}) {
  actor ??= myActor();
  if ( !actor ) return warn("Roll.noActor");
  if ( !actor.isOwner ) return warn("Roll.notYours");
  return new RollWindow(actor, test).render({ force: true });
}

/** Pay for the test, roll it and post its card. Returns the message, or null when it could not be paid for. */
export async function performRoll(actor, test) {
  const c = compose(actor, test);
  const npc = c.npc;
  if ( c.item && !c.item.usable ) return warn("Roll.unusable", { item: c.item.name });
  if ( !npc && (actor.system.spirit.value < c.spirit) ) return warn("Spirit.short", { need: c.spirit, have: actor.system.spirit.value });
  // An NPC spends Threat wherever a character would spend Spirit or add to Threat (PG 82).
  if ( !(await Pools.change({ threat: npc ? -(c.spirit + c.threat) : c.threat })) ) return null;
  const exhausted = !npc && actor.system.exhaustion.active;
  if ( !npc && c.spirit ) await actor.spendSpirit(c.spirit);

  const discharged = !!(test.discharge && c.item?.system.power?.canDischarge);
  const roll = await new Roll(`${discharged ? c.dice - 1 : c.dice}d20`).evaluate();
  const dice = roll.dice[0].results.map(r => ({ value: r.result }));
  if ( discharged ) dice.unshift({ value: 1, set: true });
  const rolls = [roll], assist = [];
  for ( const helper of test.helpers ) {
    const friend = await fromUuid(helper.uuid);
    if ( !friend ) continue;
    const one = await new Roll("1d20").evaluate();
    rolls.push(one);
    assist.push({ uuid: friend.uuid, name: friend.name, value: one.total, attribute: friend.score("attribute", helper.attribute), skill: friend.score("skill", helper.skill), label: `${loc(`Attribute.${helper.attribute}`)} + ${loc(`Skill.${helper.skill}`)}` });
  }

  const item = c.item;
  const profile = item?.system.damage?.[test.damageIndex] ?? item?.system.damage?.[0];
  const attack = item && ["weapon", "action"].includes(item.type) && profile && (test.mode !== "defend") ? {
    injury: profile.injury, rating: profile.rating, count: profile.count, special: profile.special, discharged,
    burst: item.hasQuality("burst"), breaker: item.hasQuality("breaker"), nonLethal: item.hasQuality("nonLethal")
  } : null;
  const worn = actor.items.some(i => (i.type === "armor") && i.system.equipped && i.hasQuality("mobile"));
  const state = {
    actorUuid: actor.uuid, npc, exhausted,
    attribute: { key: test.attribute, value: actor.score("attribute", test.attribute) }, skill: { key: test.skill, value: actor.score("skill", test.skill) },
    difficulty: c.difficulty, range: c.range, successShift: c.successShift, autoFail: c.autoFail, atCost: false, hidden: test.hidden,
    dice, assist, bonusMomentum: c.bonusMomentum + (discharged && !attack ? 2 : 0), spends: [], saved: 0, boughtOff: 0,
    freeRerolls: c.freeRerolls, rerollAtOnce: rerollLimit({ skill: test.skill, mobile: worn }), rerollsLeft: 0,
    item: item ? { name: item.name, uuid: item.uuid } : null, attack, targets: attack ? Array.from(game.user.targets, t => t.actor?.uuid).filter(Boolean) : [],
    talents: c.talents.map(t => ({ name: t.name, uuid: t.uuid })), truths: c.truths.map(t => ({ text: t.text, effect: t.effect })),
    isFollowUp: test.isFollowUp, contestOf: test.contestOf ?? null, note: test.note ?? "", spiritSpent: c.spirit, threatAdded: c.threat
  };

  const updates = [];
  if ( item ) {
    if ( discharged ) updates.push({ _id: item.id, "system.power.charged": false });
    if ( item.system.stock && item.hasQuality("ammo") ) updates.push({ _id: item.id, "system.stock.quantity": Math.max(0, item.system.stock.quantity - 1) });
  }
  for ( const t of c.talents ) if ( t.system.uses?.max ) updates.push({ _id: t.id, "system.uses.value": Math.max(0, t.system.uses.value - 1) });
  if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);

  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), rolls, flags: { [SYSTEM_ID]: { roll: state } },
    content: `<p>${esc(`${loc(`Attribute.${test.attribute}`)} + ${loc(`Skill.${test.skill}`)}: ${dice.map(d => d.value).join(", ")}`)}</p>`
  }, { messageMode: game.settings.get("core", "messageMode") });
  await settleContest(message);
  return message;
}

/* -------------------------------------------- */
/*  The card                                    */
/* -------------------------------------------- */

const stateOf = message => message.getFlag(SYSTEM_ID, "roll");
const mine = message => message.isAuthor || game.user.isGM;
const rollName = s => `${loc(`Attribute.${s.attribute.key}`)} ${s.attribute.value}, ${loc(`Skill.${s.skill.key}`)} ${s.skill.value}`;

/** Which pocket a price comes from, in words. */
function payText(pay, npc) {
  const parts = [];
  const own = pay.bonus + pay.own;
  if ( own ) parts.push(loc("Card.pay.own", { n: own }));
  if ( pay.group ) parts.push(loc("Card.pay.group", { n: pay.group }));
  if ( pay.threat ) parts.push(loc(npc ? "Card.pay.npcThreat" : "Card.pay.threat", { n: pay.threat }));
  return parts.join(", ");
}

async function drawCard(message) {
  const s = stateOf(message);
  const t = tally(s, { group: Pools.momentum });
  const { result } = t;
  const range = s.range;
  const face = (d, a, k) => {
    const score = scoreDie(d.value, a, k), bad = isComplication(d.value, range);
    return { ...d, score, bad, cls: [`s${score}`, bad ? "bad" : "", d.set ? "set" : ""].join(" "), tip: loc(d.set ? "Card.dieSet" : `Card.die${score}`) + (bad ? ` ${loc("Card.dieBad")}` : "") };
  };
  const secret = s.hidden && !game.user.isGM;
  const count = n => loc(n === 1 ? "Card.success" : "Card.successes", { n });
  const against = s.difficulty === null ? "" : (secret ? loc("Card.hiddenAgainst") : loc("Card.against", { n: s.difficulty }));
  const locked = t.contest && (s.won !== undefined);
  return renderTemplate(template("chat/roll"), {
    s, t, secret, mine: mine(message), isGM: game.user.isGM, title: rollName(s),
    dice: s.dice.map((d, i) => ({ ...face(d, s.attribute.value, s.skill.value), index: i })),
    assist: s.assist.map((d, i) => ({ ...face(d, d.attribute, d.skill), index: i, name: d.name, label: d.label })),
    verdict: t.contest ? (s.won === undefined ? "contest" : (s.won ? "passed" : "failed")) : (result.passed ? (result.atCost ? "cost" : "passed") : "failed"),
    verdictText: loc(`Card.verdict.${t.contest ? (s.won === undefined ? "contest" : (s.won ? "held" : "beaten")) : (result.passed ? (result.atCost ? "cost" : "passed") : "failed")}`),
    line: `${count(result.successes)}${against ? ` ${against}` : ""}.`,
    range: 21 - range, truths: s.truths.map(x => ({ ...x, label: loc(`Truth.${x.effect}`) })),
    canReroll: !locked,
    rerollTip: loc(s.rerollsLeft > 0 ? "Card.rerollMore" : (s.freeRerolls > 0 ? "Card.rerollFree" : (s.npc ? "Card.rerollThreat" : "Card.reroll"))),
    rows: t.options.map(o => ({
      ...o, label: loc(`Spend.${o.key}.label`), tip: loc(`Spend.${o.key}.tip`), price: o.pay ? payText(o.pay, s.npc) : "", threat: o.pay?.threat > 0,
      undo: (o.count > 0) && ["question", "damage", "target", "time"].includes(o.key),
      steps: o.steps?.map(x => ({ n: x.n, tip: loc("Spend.secondWind.step", { n: x.n, price: payText(x.pay, s.npc) }), threat: x.pay.threat > 0 }))
    })),
    left: t.left.own + t.left.bonus, bonusLeft: t.left.bonus, complications: t.complications, canSave: t.canSave,
    saveLabel: loc(s.npc ? "Card.saveThreat" : "Card.save"), saveTip: loc(s.npc ? "Card.saveThreatTip" : "Card.saveTip"),
    buyTip: loc(s.npc ? "Card.buyOffNpcTip" : "Card.buyOffTip"), buyPrice: loc(s.npc ? "Card.pay.npcThreat" : "Card.pay.threat", { n: 2 }),
    canCost: game.user.isGM && !t.contest && !result.passed, canAnswer: t.contest && (s.won === undefined),
    damage: s.counter ?? t.damage
  });
}

/** Save a change to a roll and settle the contest it answers, if any. */
async function change(message, changes) {
  await message.update({ flags: { [SYSTEM_ID]: { roll: changes } } });
  await settleContest(message);
}

/** Tell the defender's card how far the attack fell short (PG 72). */
async function settleContest(message) {
  const s = message && stateOf(message);
  if ( !s?.contestOf ) return;
  const { result } = tally(s);
  await Pools.award(s.contestOf, result.passed ? 0 : result.shortBy);
}

const ACTIONS = {
  /** Roll one die again for 1 Spirit, or free when a talent or Mobile armor allows it. */
  async reroll(message, button) {
    const s = foundry.utils.deepClone(stateOf(message));
    const helper = button.dataset.assist !== undefined;
    const die = helper ? s.assist[Number(button.dataset.assist)] : s.dice[Number(button.dataset.die)];
    if ( !die ) return;
    const actor = await fromUuid(helper ? die.uuid : s.actorUuid);
    if ( !helper && (s.rerollsLeft > 0) ) s.rerollsLeft--;
    else if ( !helper && (s.freeRerolls > 0) ) s.freeRerolls--;
    else {
      if ( s.npc ? !(await Pools.change({ threat: -1 })) : !(actor?.isOwner ? await actor.spendSpirit(1) : warn("Roll.notYours")) ) return;
      if ( !helper ) s.rerollsLeft = (s.rerollAtOnce ?? 1) - 1;
    }
    const roll = await new Roll("1d20").evaluate();
    Object.assign(die, { value: roll.total, rerolled: true, set: false });
    await message.update({ rolls: [...message.rolls, roll], flags: { [SYSTEM_ID]: { roll: { dice: s.dice, assist: s.assist, rerollsLeft: s.rerollsLeft, freeRerolls: s.freeRerolls } } } });
    await settleContest(message);
  },

  async spend(message, button) {
    const key = button.dataset.key, n = Number(button.dataset.n) || 0;
    const s = stateOf(message);
    const actor = await fromUuid(s.actorUuid);
    const extra = {};
    let after = null;
    if ( key === "secondWind" ) {
      const to = await pickAlly(actor, s.exhausted);
      if ( !to ) return;
      const bond = (to.uuid !== actor.uuid) && actor.system.bonds?.some(b => (b.uuid === to.uuid) && (b.kind === "supportive") && !b.departed);
      extra.note = to.name;
      after = () => Pools.giveSpirit(to.uuid, n + (bond ? 1 : 0));
    }
    if ( key === "truth" ) {
      const text = await askTruth();
      if ( !text ) return;
      extra.note = text;
      after = () => Pools.addTruth({ text, origin: actor?.name });
    }
    if ( key === "counter" ) {
      const counter = await pickCounter(actor);
      if ( !counter ) return;
      extra.counter = counter;
    }
    if ( key === "followUp" ) after = () => openRoll(actor, { isFollowUp: true });

    // Price it again now: the pools may have moved while a window was open.
    const option = tally(stateOf(message), { group: Pools.momentum }).options.find(o => o.key === key);
    if ( !option || option.taken ) return;
    const pay = n ? option.steps.find(x => x.n === n).pay : option.pay;
    if ( !(await Pools.change({ momentum: -pay.group, threat: s.npc ? -pay.threat : pay.threat })) ) return;
    const changes = { spends: [...stateOf(message).spends, { key, n, paid: pay, note: extra.note ?? "" }] };
    if ( extra.counter ) changes.counter = extra.counter;
    await change(message, changes);
    await after?.();
  },

  /** Take back the last of a repeatable choice, such as a question the GM could not answer (PG 76). */
  async undo(message, button) {
    const s = stateOf(message);
    const at = s.spends.findLastIndex(x => x.key === button.dataset.key);
    if ( at < 0 ) return;
    const { paid } = s.spends[at];
    if ( paid.threat && !game.user.isGM && !s.npc ) return warn("Card.undoThreat");
    if ( !(await Pools.change({ momentum: paid.group, threat: s.npc ? paid.threat : -paid.threat })) ) return;
    await change(message, { spends: s.spends.toSpliced(at, 1) });
  },

  async save(message) {
    const s = stateOf(message);
    const { canSave } = tally(s, { group: Pools.momentum });
    if ( !canSave || !(await Pools.change(s.npc ? { threat: canSave } : { momentum: canSave })) ) return;
    await change(message, { saved: s.saved + canSave });
  },

  async buyOff(message) {
    const s = stateOf(message);
    if ( await Pools.change({ threat: s.npc ? -2 : 2 }) ) await change(message, { boughtOff: s.boughtOff + 1 });
  },

  atCost: message => change(message, { atCost: true }),

  answer(message) {
    const s = stateOf(message);
    return openRoll(null, { contestOf: message.id, difficulty: tally(s).result.successes });
  },

  async hit(message) {
    const s = stateOf(message), t = tally(s);
    const damage = s.counter ?? t.damage;
    const targets = (await Promise.all(s.targets.map(u => fromUuid(u)))).filter(a => a?.isOwner);
    const actor = targets[0] ?? myActor();
    if ( !actor ) return warn("Roll.noActor");
    return takeHit(actor, { ...damage, breaker: s.attack?.breaker, nonLethal: s.attack?.nonLethal });
  }
};
/** Anyone at the table may answer a contest or take a hit; the rest belongs to the roller and the GM. */
const OPEN = new Set(["answer", "hit"]);

async function pickAlly(actor, exhausted) {
  const friends = party(actor);
  if ( !friends.length ) return exhausted ? warn("Spend.secondWind.exhausted") : actor;
  const list = exhausted ? friends : [actor, ...friends];
  const options = list.map(a => `<option value="${esc(a.uuid)}">${esc(a.name)}</option>`).join("");
  const uuid = await ask({
    title: loc("Spend.secondWind.label"), material: "light", width: 360,
    content: `<label class="dnm-row" data-tooltip="${esc(loc("Spend.secondWind.whoTip"))}"><span>${esc(loc("Spend.secondWind.who"))}</span><select name="uuid" autofocus>${options}</select></label>`,
    buttons: [{ action: "ok", label: loc("Spend.secondWind.give"), tip: loc("Spend.secondWind.giveTip"), icon: "ra ra-health", default: true, callback: (e, b) => b.form.elements.uuid.value }]
  });
  return uuid ? fromUuid(uuid) : null;
}

export async function askTruth() {
  const text = await ask({
    title: loc("Spend.truth.label"), material: "light", width: 420,
    content: `<label class="dnm-row" data-tooltip="${esc(loc("Spend.truth.textTip"))}"><span>${esc(loc("Spend.truth.text"))}</span><input type="text" name="text" maxlength="200" autofocus></label>`,
    buttons: [{ action: "ok", label: loc("Spend.truth.make"), tip: loc("Spend.truth.makeTip"), icon: "ra ra-quill-ink", default: true, callback: (e, b) => b.form.elements.text.value.trim() }]
  });
  return text || null;
}

async function pickCounter(actor) {
  const profiles = actor.items.filter(i => ["weapon", "action"].includes(i.type) && i.usable).flatMap(i => i.system.damage.map(d => ({ item: i, ...d })));
  if ( !profiles.length ) return warn("Spend.counter.noWeapon");
  const options = profiles.map((p, i) => `<option value="${i}">${esc(`${p.item.name}: ${p.injury} ${p.rating}`)}</option>`).join("");
  const at = await ask({
    title: loc("Spend.counter.label"), material: "light", width: 380,
    content: `<label class="dnm-row" data-tooltip="${esc(loc("Spend.counter.withTip"))}"><span>${esc(loc("Spend.counter.with"))}</span><select name="at" autofocus>${options}</select></label>`,
    buttons: [{ action: "ok", label: loc("Spend.counter.strike"), tip: loc("Spend.counter.strikeTip"), icon: "ra ra-crossed-swords", default: true, callback: (e, b) => Number(b.form.elements.at.value) }]
  });
  const p = profiles[at];
  return p ? { injury: p.injury, rating: p.rating, count: p.count } : null;
}

/* -------------------------------------------- */
/*  Calling for a test                          */
/* -------------------------------------------- */

/** The GM asks the table for a test: a card whose button opens the roll window, already filled in. */
export async function callForTest() {
  const select = (name, keys, prefix) => `<label class="dnm-row" data-tooltip="${esc(loc(`Call.${name}Tip`))}"><span>${esc(loc(`Call.${name}`))}</span><select name="${name}">${Object.entries(choices(keys, prefix)).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>`;
  const number = (name, value, min, max) => `<label class="dnm-row" data-tooltip="${esc(loc(`Call.${name}Tip`))}"><span>${esc(loc(`Call.${name}`))}</span><input type="number" name="${name}" value="${value}" min="${min}" max="${max}"></label>`;
  const data = await ask({
    title: loc("Call.title"), material: "light", width: 400,
    content: `<label class="dnm-row" data-tooltip="${esc(loc("Call.noteTip"))}"><span>${esc(loc("Call.note"))}</span><input type="text" name="note" maxlength="160" autofocus></label>
      ${select("attribute", ATTRIBUTES, "Attribute")}${select("skill", SKILLS, "Skill")}${number("difficulty", 1, 0, 9)}${number("range", 1, 1, 5)}
      <label class="dnm-row check" data-tooltip="${esc(loc("Call.hiddenTip"))}"><span>${esc(loc("Call.hidden"))}</span><input type="checkbox" name="hidden"></label>`,
    buttons: [{ action: "ok", label: loc("Call.post"), tip: loc("Call.postTip"), icon: "ra ra-speech-bubble", default: true, callback: (e, b) => formValues(b) }]
  });
  if ( !data ) return null;
  return ChatMessage.create({ content: `<p>${esc(data.note || loc("Call.title"))}</p>`, flags: { [SYSTEM_ID]: { request: data } } });
}

const drawRequest = message => {
  const r = message.getFlag(SYSTEM_ID, "request");
  const secret = r.hidden && !game.user.isGM;
  return renderTemplate(template("chat/request"), { r, name: `${loc(`Attribute.${r.attribute}`)} + ${loc(`Skill.${r.skill}`)}`, difficulty: secret ? loc("Card.hiddenDifficulty") : loc("Card.difficulty", { n: r.difficulty }) });
};

/** Draw our cards and listen to their buttons. Call once, in init. */
export function registerCards() {
  Hooks.on("renderChatMessageHTML", async (message, html) => {
    const roll = stateOf(message), request = message.getFlag(SYSTEM_ID, "request");
    if ( (!roll && !request) || !message.isContentVisible ) return;
    html.classList.add("dnm", "dnm-light", "dnm-card");
    const body = html.querySelector(".message-content");
    body.innerHTML = await (roll ? drawCard(message) : drawRequest(message));
    if ( request ) {
      body.querySelector("[data-dnm=open]")?.addEventListener("click", () => openRoll(null, { ...request }));
      return;
    }
    for ( const button of body.querySelectorAll("[data-dnm]") ) {
      const name = button.dataset.dnm;
      if ( !OPEN.has(name) && !mine(message) ) { button.disabled = true; continue; }
      button.addEventListener("click", async () => {
        // One click at a time: the card is drawn again when the change arrives.
        if ( body.dataset.busy ) return;
        body.dataset.busy = "1";
        try { await ACTIONS[name](message, button); }
        finally { delete body.dataset.busy; }
      });
    }
  });
}

/** The group's Momentum changes what every recent card can offer. */
export function refreshCards() {
  for ( const message of game.messages.contents.slice(-12) ) if ( stateOf(message) ) ui.chat.updateMessage(message);
}
