/**
 * What the whole table shares: Momentum, Threat and the scene's truths (Player's Guide 75-76, 81-82, 92).
 * The numbers are world settings, which only a GM can write. A player's change is a query to the active GM's client,
 * which checks it and applies it. Changes wait in line so two at once cannot spend the same point.
 */
import { SYSTEM_ID } from "./config.mjs?v=0.1.4";
import { MOMENTUM_MAX } from "./rules/economy.mjs?v=0.1.4";
import { warn } from "./util.mjs?v=0.1.4";

const Q = name => `${SYSTEM_ID}.${name}`;
let line = Promise.resolve();
const inLine = job => (line = line.then(job, job));

export const Pools = {
  get momentum() { return game.settings.get(SYSTEM_ID, "momentum"); },
  get threat() { return game.settings.get(SYSTEM_ID, "threat"); },

  /** Truths of the active scene, or of the table when no scene is active. */
  get truths() {
    return game.scenes.active?.getFlag(SYSTEM_ID, "truths") ?? (game.scenes.active ? [] : game.settings.get(SYSTEM_ID, "truths"));
  },

  /**
   * Add to the pools, or take from them with negative numbers. Both change or neither does.
   * @returns {Promise<boolean>}  False when it could not be done; the user has been told why.
   */
  async change({ momentum = 0, threat = 0 }) {
    if ( !momentum && !threat ) return true;
    const answer = await askGM("pools", { momentum, threat });
    if ( answer === null ) return false;
    if ( !answer.ok ) warn(`Pools.${answer.why}`);
    return answer.ok;
  },

  /** Give Spirit to a character this user may not own. */
  giveSpirit: (uuid, amount, extra = {}) => askGM("spirit", { uuid, amount, ...extra }),
  /** Tell the defender's card how much Momentum the contest left them. */
  award: (messageId, won) => askGM("award", { messageId, won }),
  addTruth: truth => askGM("truth", { truth }),

  async setTruths(truths) {
    const scene = game.scenes.active;
    return scene ? scene.setFlag(SYSTEM_ID, "truths", truths) : game.settings.set(SYSTEM_ID, "truths", truths);
  }
};

/** Run a job on the active GM's client, which may be this one. Null when no GM is here to do it. */
async function askGM(name, data) {
  const gm = game.users.activeGM;
  if ( !gm ) return warn("Pools.noGM");
  if ( gm.isSelf ) return HANDLERS[name](data, { user: game.user });
  if ( !game.user.hasPermission("QUERY_USER") ) return warn("Pools.noPermission");
  try { return await gm.query(Q(name), data, { timeout: 10000 }); }
  catch (error) { console.error(error); return warn("Pools.noAnswer"); }
}

const whole = n => Math.trunc(Number(n) || 0);

const HANDLERS = {
  pools: (data, { user }) => inLine(async () => {
    const momentum = whole(data.momentum), threat = whole(data.threat);
    if ( (threat < 0) && !user.isGM ) return { ok: false, why: "threatIsGM" };
    if ( Pools.momentum + momentum < 0 ) return { ok: false, why: "shortMomentum" };
    if ( Pools.threat + threat < 0 ) return { ok: false, why: "shortThreat" };
    if ( momentum ) await game.settings.set(SYSTEM_ID, "momentum", Math.min(MOMENTUM_MAX, Pools.momentum + momentum));
    if ( threat ) await game.settings.set(SYSTEM_ID, "threat", Pools.threat + threat);
    return { ok: true };
  }),

  spirit: (data, { user }) => inLine(async () => {
    const actor = await fromUuid(data.uuid);
    if ( (actor?.type !== "character") || (!actor.hasPlayerOwner && !user.isGM) ) return { ok: false };
    await actor.gainSpirit(Math.max(0, Math.min(9, whole(data.amount))), { endExhaustion: !!data.endExhaustion });
    return { ok: true };
  }),

  award: (data, { user }) => inLine(async () => {
    const message = game.messages.get(data.messageId);
    const roll = message?.getFlag(SYSTEM_ID, "roll");
    // Only the person who answered this contest can say how it came out.
    const answered = game.messages.some(m => (m.getFlag(SYSTEM_ID, "roll")?.contestOf === message?.id) && (m.author.id === user.id));
    if ( !roll || (roll.difficulty !== null) || !(answered || user.isGM) ) return { ok: false };
    await message.setFlag(SYSTEM_ID, "roll.won", Math.max(0, whole(data.won)));
    return { ok: true };
  }),

  truth: data => inLine(async () => {
    const text = String(data.truth?.text ?? "").trim().slice(0, 200);
    if ( !text ) return { ok: false };
    await Pools.setTruths([...Pools.truths, { text, temporary: !!data.truth.temporary, origin: String(data.truth.origin ?? "") }]);
    return { ok: true };
  })
};

/** Settings and queries. Call in init. */
export function registerPools(refresh) {
  const world = (key, type, initial) => game.settings.register(SYSTEM_ID, key, { scope: "world", config: false, type, default: initial, onChange: refresh });
  world("momentum", Number, 0);
  world("threat", Number, 0);
  world("truths", Array, []);
  for ( const [name, handler] of Object.entries(HANDLERS) ) CONFIG.queries[Q(name)] = handler;
}
