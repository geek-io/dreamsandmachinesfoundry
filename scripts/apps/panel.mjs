/** Momentum, Threat and the scene's truths, always in view. Drag it by its top edge. */
import { SYSTEM_ID } from "../config.mjs?v=0.1.5";
import { Pools } from "../pools.mjs?v=0.1.5";
import { MOMENTUM_MAX } from "../rules/economy.mjs?v=0.1.5";
import { loc, template } from "../util.mjs?v=0.1.5";
import { callForTest, askTruth, openRoll } from "../rolls.mjs?v=0.1.5";
import { endScene, startSession } from "./dialogs.mjs?v=0.1.5";

let box = null;

const ACTIONS = {
  momentum: button => Pools.change({ momentum: Number(button.dataset.delta) }),
  threat: button => Pools.change({ threat: Number(button.dataset.delta) }),
  fold: async () => { await game.settings.set(SYSTEM_ID, "panel", { ...game.settings.get(SYSTEM_ID, "panel"), folded: !game.settings.get(SYSTEM_ID, "panel").folded }); return drawPanel(); },
  roll: () => openRoll(null),
  call: callForTest,
  session: startSession,
  endScene,
  addTruth: async () => { const text = await askTruth(); if ( text ) await Pools.addTruth({ text }); },
  removeTruth: button => Pools.setTruths(Pools.truths.toSpliced(Number(button.dataset.index), 1)),
  keepTruth: button => Pools.setTruths(Pools.truths.map((t, i) => i === Number(button.dataset.index) ? { ...t, temporary: !t.temporary } : t))
};

/** Call in init. */
export function registerPanel() {
  game.settings.register(SYSTEM_ID, "panel", { scope: "client", config: false, type: Object, default: {} });
}

/** Call in ready. */
export async function setupPanel() {
  box = document.createElement("section");
  box.id = "dnm-pools";
  box.className = "dnm dnm-light";
  box.setAttribute("aria-label", loc("Panel.name"));
  document.body.append(box);
  box.addEventListener("click", event => {
    const button = event.target.closest("[data-dnm]");
    if ( button ) ACTIONS[button.dataset.dnm]?.(button);
  });
  box.addEventListener("pointerdown", drag);
  await drawPanel();
}

function drag(event) {
  if ( !event.target.closest(".dnm-grip") || event.target.closest("button") ) return;
  event.preventDefault();
  const from = box.getBoundingClientRect(), dx = event.clientX - from.left, dy = event.clientY - from.top;
  const move = e => place({ left: e.clientX - dx, top: e.clientY - dy });
  const up = () => {
    window.removeEventListener("pointermove", move);
    const { left, top } = box.getBoundingClientRect();
    game.settings.set(SYSTEM_ID, "panel", { ...game.settings.get(SYSTEM_ID, "panel"), left, top });
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up, { once: true });
}

/** Keep the panel on the screen, wherever it was left. */
function place({ left, top }) {
  const { width, height } = box.getBoundingClientRect();
  Object.assign(box.style, {
    left: `${Math.max(0, Math.min(window.innerWidth - width, left))}px`, top: `${Math.max(0, Math.min(window.innerHeight - height, top))}px`, bottom: "auto"
  });
}

export async function drawPanel() {
  if ( !box ) return;
  const at = game.settings.get(SYSTEM_ID, "panel");
  const focus = document.activeElement?.closest("#dnm-pools") ? document.activeElement.id : null;
  box.classList.toggle("folded", !!at.folded);
  box.innerHTML = await foundry.applications.handlebars.renderTemplate(template("apps/panel"), {
    momentum: Pools.momentum, threat: Pools.threat, isGM: game.user.isGM, folded: at.folded,
    pips: Array.from({ length: MOMENTUM_MAX }, (_, i) => i < Pools.momentum), full: Pools.momentum >= MOMENTUM_MAX,
    truths: Pools.truths.map((t, index) => ({ ...t, index }))
  });
  if ( focus ) document.getElementById(focus)?.focus();
  if ( Number.isFinite(at.left) && Number.isFinite(at.top) ) place(at);
}
