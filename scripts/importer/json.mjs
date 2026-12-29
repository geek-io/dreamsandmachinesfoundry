/** Documents that were exported from Foundry as JSON: one, a list, or a map of lists. Free of Foundry. */
import { slug } from "./text.mjs?v=0.1.9";

const ACTORS = ["character", "npc", "vehicle", "settlement"], ITEMS = ["origin", "archetype", "temperament", "talent", "ability", "action", "weapon", "armor", "gear", "glif", "pattern", "injury", "structure", "hazard"];
const LABEL = { npc: "NPCs", glif: "GLIFs", gear: "Gear", armor: "Armor" };

function kindOf(d) {
  if ( !d || (typeof d !== "object") || !d.name ) return null;
  if ( ACTORS.includes(d.type) ) return "Actor";
  if ( ITEMS.includes(d.type) ) return "Item";
  if ( Array.isArray(d.pages) ) return "JournalEntry";
  if ( Array.isArray(d.results) ) return "RollTable";
  return null;
}
const plural = t => LABEL[t] ?? `${t[0].toUpperCase()}${t.slice(1)}s`;

export function entriesFromJson(text, title = "Import") {
  let data;
  try { data = JSON.parse(text); }
  catch ( err ) { return { entries: [], warnings: [{ what: "json", message: err.message }] }; }
  const found = [], other = [], walk = (d, depth) => {
    if ( Array.isArray(d) ) { for ( const e of d ) walk(e, depth + 1); return; }
    const kind = kindOf(d);
    if ( kind ) found.push([kind, d]);
    else if ( d && (typeof d === "object") && (depth < 4) && !d.type ) for ( const v of Object.values(d) ) walk(v, depth + 1);
    else if ( d?.name && d?.type ) other.push(`${d.name} (${d.type})`);
  };
  walk(data, 0);
  const seen = new Set(), entries = found.map(([kind, d]) => {
    const { _id, _stats, folder, ownership, sort, ...doc } = d, source = d.system?.source ?? d.flags?.dreamsandmachines?.source ?? {};
    const type = kind === "JournalEntry" ? "journal" : kind === "RollTable" ? "table" : d.type;
    let importId = source.importId || `JSON-${type}-${slug(d.name)}`;
    while ( seen.has(importId) ) importId += "+";
    seen.add(importId);
    return { kind, type, name: d.name, page: String(source.page ?? ""), book: source.book || "", folder: [type === "character" ? "Characters" : plural(type)], importId, notes: [], doc };
  });
  return { entries, warnings: other.length ? [{ what: "json", message: other.slice(0, 5).join(", ") + (other.length > 5 ? "…" : "") }] : [], title };
}
