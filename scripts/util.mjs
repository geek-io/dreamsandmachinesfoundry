/** Small helpers for the windows. */
import { QUALITIES, SYSTEM_ID } from "./config.mjs?v=0.1.9";

export const loc = (key, data) => data ? game.i18n.format(`DNM.${key}`, data) : game.i18n.localize(`DNM.${key}`);
loc.has = key => game.i18n.has(`DNM.${key}`);
export const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
export const template = path => `systems/${SYSTEM_ID}/templates/${path}.hbs`;
export const warn = (key, data) => { ui.notifications.warn(loc(key, data)); return null; };
/** Choices for a select: a key list and the part of the language file that names them. */
export const choices = (keys, prefix) => Object.fromEntries(keys.map(k => [k, k === "" ? loc("None") : loc(`${prefix}.${k}`)]));

/** Characters players control, other than one of them. */
export const party = except => game.actors.filter(a => (a.type === "character") && a.hasPlayerOwner && (a.uuid !== except?.uuid));

/** A window of ours with buttons. Buttons may carry a `tip`. Resolves to the clicked button's value, or null when it is closed. */
export async function ask({ title, content, buttons, material = "paper", width = 420, render }) {
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title }, classes: ["dnm", `dnm-${material}`, "dnm-dialog"], position: { width }, content, buttons,
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog.element ?? dialog;
      for ( const { action, tip } of buttons ) if ( tip ) root.querySelector(`.form-footer [data-action="${action}"]`).dataset.tooltip = tip;
      render?.(root);
    }
  });
  return answer ?? null;
}

/** The values in a dialog's form, dotted names expanded. */
export const formValues = button => foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(button.form).object);

/** Text with its links and rolls made live. */
export const enrich = (text, relativeTo) => foundry.applications.ux.TextEditor.implementation.enrichHTML(text ?? "", { relativeTo, secrets: relativeTo.isOwner });

/** The parts of a weapon or an action that say what it does. */
export function attackParts({ damage, qualities }, set) {
  const named = key => (key in QUALITIES[set]) ? loc(`Quality.${key}.name`) : key;
  const quality = q => (q.key in QUALITIES[set]) ? { name: loc(`Quality.${q.key}.name`) + (q.value ? ` ${q.value}` : ""), tip: loc(`Quality.${q.key}.tip`) } : { name: q.key, tip: loc("Quality.other") };
  return {
    damage: damage?.map(d => ({ mode: loc(`Mode.${d.mode}`), text: `${d.injury || loc("Injury.unnamed")} ${d.rating}${d.count > 1 ? ` ×${d.count}` : ""}${(d.special || d.qualities?.length) ? ` (${[...(d.qualities ?? []).map(named), d.special].filter(Boolean).join(", ")})` : ""}` })),
    qualities: (qualities ?? []).map(quality)
  };
}
