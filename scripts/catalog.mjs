/** Everything a character can be made of, read once from the world and the open compendiums, and read again when something changes. */
import { makeCatalog } from "./rules/charactermancer.mjs?v=0.1.9";

const TYPES = ["origin", "archetype", "temperament", "talent", "weapon", "armor", "gear", "glif", "pattern"];
let held = null;

const entryOf = doc => ({ uuid: doc.uuid, type: doc.type, name: doc.name, img: doc.img, system: doc.system.toObject(), copyOf: doc._stats.compendiumSource });

async function read() {
  const packs = game.packs.filter(p => (p.documentName === "Item") && p.visible), own = p => p.metadata.packageType === "world" ? 0 : 1;
  const docs = await Promise.all(packs.sort((a, b) => own(a) - own(b)).map(async p => {
    if ( !p.index.some(i => TYPES.includes(i.type)) ) return [];
    try { return await p.getDocuments({ type__in: TYPES }); }
    catch ( err ) { console.warn(`Dreams and Machines | could not read ${p.collection}`, err); return []; }
  }));
  const world = game.items.filter(i => i.testUserPermission(game.user, "OBSERVER"));
  return makeCatalog([...world, ...docs.flat()].filter(d => TYPES.includes(d.type)).map(entryOf));
}

/** What the GM changed in the world comes before the world's compendiums, and those before the system's. */
export const loadCatalog = () => held ??= read();

/** A vehicle by its name, from the world or a compendium. */
export async function findVehicle(name) {
  const same = d => (d.type === "vehicle") && (d.name.toLowerCase() === name.toLowerCase());
  const here = game.actors.find(a => same(a) && a.testUserPermission(game.user, "OBSERVER"));
  if ( here ) return here;
  for ( const pack of game.packs.filter(p => (p.documentName === "Actor") && p.visible) ) {
    const row = pack.index.find(same);
    if ( row ) return pack.getDocument(row._id);
  }
  return null;
}

/** Call in init. */
export function registerCatalog() {
  const forget = () => { held = null; };
  Hooks.on("updateCompendium", forget);
  for ( const what of ["create", "update", "delete"] ) Hooks.on(`${what}Item`, item => { if ( !(item.parent instanceof Actor) ) forget(); });
}
