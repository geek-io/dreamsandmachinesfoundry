/** Small helpers for the windows. */
import { SYSTEM_ID } from "./config.mjs?v=0.1.2";

export const loc = (key, data) => data ? game.i18n.format(`DNM.${key}`, data) : game.i18n.localize(`DNM.${key}`);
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
