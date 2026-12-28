/** Shapes several data types share. Each is defined once, here. */
import * as C from "../config.mjs?v=0.1.4";

const f = foundry.data.fields;

export const num = (initial = 0, options = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...options });
export const maybe = (options = {}) => new f.NumberField({ required: true, nullable: true, integer: true, initial: null, ...options });
export const str = (initial = "") => new f.StringField({ required: true, blank: true, initial });
export const pick = (choices, initial = choices[0]) => new f.StringField({ required: true, blank: choices.includes(""), choices, initial });
export const bool = (initial = false) => new f.BooleanField({ initial });
export const html = () => new f.HTMLField({ required: true, blank: true, initial: "" });
export const group = fields => new f.SchemaField(fields);
export const list = field => new f.ArrayField(field);
export const strings = () => list(new f.StringField({ required: true, blank: true }));

export const attributeKey = () => pick(["", ...C.ATTRIBUTES], "");
export const skillKey = () => pick(["", ...C.SKILLS], "");

export const source = () => group({ book: str(), page: str(), importId: str() });

export const truth = () => group({
  text: str(), kind: pick(C.TRUTH_KINDS, "personal"), effect: pick(["", ...C.TRUTH_EFFECTS], ""),
  count: num(1, { min: 1 }), origin: str(), temporary: bool()
});

/** `qualities` are the ones only this way of hitting has, on top of the weapon's own. */
export const damage = () => group({
  label: str(), mode: pick(C.DAMAGE_MODES), injury: str(), rating: num(1, { min: 0, max: 6 }), count: num(1, { min: 1 }), special: str(), qualities: strings()
});

/** An unknown key is kept as it is and shown as text. */
export const qualities = () => list(group({ key: str(), value: maybe() }));

export const stock = () => group({
  techLevel: num(0, { min: 0, max: 7 }), coin: maybe({ min: 0 }), scards: maybe({ min: 0 }), rarity: maybe({ min: 1, max: 8 }),
  supplyCost: maybe({ min: 0 }), batch: num(1, { min: 1 }), foundOnly: bool(), quantity: num(1, { min: 0 }), equipped: bool()
});

export const power = () => group({ recharge: pick(C.RECHARGES), charged: bool(true), canDischarge: bool(true), note: str() });
export const protection = () => group({ value: num(0, { min: 0 }), breaker: num(0, { min: 0 }) });
export const modifiers = () => group({ spirit: num(), supply: num(), techLevel: num() });
export const grants = () => list(group({ uuid: str(), name: str(), choose: str() }));
export const pool = (value = 0, max = 0) => group({ value: num(value, { min: 0 }), max: num(max, { min: 0 }) });
export const helps = () => group({ attribute: attributeKey(), skill: skillKey(), note: str() });
export const rules = () => list(group({
  key: pick(C.RULE_KEYS), value: new f.NumberField({ required: true, nullable: false, initial: 1 }), when: str()
}));

/** One field for each key of a list, e.g. every attribute. */
export const keyed = (keys, make) => group(Object.fromEntries(keys.map(k => [k, make()])));
