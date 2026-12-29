/** Dreams and Machines for Foundry VTT v14. Registers everything; the work is in the files it imports. */
import { DNM, SYSTEM_ID, VERSION } from "./config.mjs?v=0.1.9";
import { ACTOR_MODELS } from "./data/actors.mjs?v=0.1.9";
import { ITEM_MODELS } from "./data/items.mjs?v=0.1.9";
import { DnmActor } from "./documents/actor.mjs?v=0.1.9";
import { DnmItem } from "./documents/item.mjs?v=0.1.9";
import { Pools, registerPools } from "./pools.mjs?v=0.1.9";
import { callForTest, openRoll, performRoll, refreshCards, registerCards } from "./rolls.mjs?v=0.1.9";
import { DnmNote } from "./canvas/note.mjs?v=0.1.9";
import { CompendiumBrowser, registerBrowser } from "./apps/browser.mjs?v=0.1.9";
import { Importer, registerImporter } from "./apps/importer.mjs?v=0.1.9";
import { Charactermancer, registerCharactermancer } from "./apps/charactermancer.mjs?v=0.1.9";
import { GrowthWindow } from "./apps/growth.mjs?v=0.1.9";
import { registerCatalog } from "./catalog.mjs?v=0.1.9";
import { drawPanel, registerPanel, setupPanel } from "./apps/panel.mjs?v=0.1.9";
import { CharacterSheet } from "./sheets/character.mjs?v=0.1.9";
import { NpcSheet } from "./sheets/npc.mjs?v=0.1.9";
import { VehicleSheet } from "./sheets/vehicle.mjs?v=0.1.9";
import { PARTIALS } from "./sheets/actor-base.mjs?v=0.1.9";
import { PlainActorSheet } from "./sheets/plain-actor.mjs?v=0.1.9";
import { DnmItemSheet } from "./sheets/item.mjs?v=0.1.9";
import { template } from "./util.mjs?v=0.1.9";

Hooks.once("init", () => {
  console.log(`Dreams and Machines | version ${VERSION}`);
  CONFIG.DNM = DNM;
  /** For macros and for the windows later versions add. */
  game.dnm = { config: DNM, pools: Pools, roll: openRoll, performRoll, callForTest, browse: (filters, actor) => CompendiumBrowser.open(filters, actor), import: () => Importer.open(), create: () => Charactermancer.create(), grow: actor => GrowthWindow.open(actor) };

  CONFIG.Actor.documentClass = DnmActor;
  CONFIG.Item.documentClass = DnmItem;
  CONFIG.Note.objectClass = DnmNote;
  Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
  Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
  CONFIG.Actor.trackableAttributes = {
    character: { bar: ["spirit", "supply"], value: ["coin"] }, npc: { bar: ["personalThreat", "injuriesToDefeat"], value: [] },
    vehicle: { bar: ["injuriesToDefeat"], value: ["speed"] }, settlement: { bar: ["spirit", "rp"], value: [] }
  };

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, CharacterSheet, { types: ["character"], makeDefault: true, label: "DNM.SheetName.character" });
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, NpcSheet, { types: ["npc"], makeDefault: true, label: "DNM.SheetName.npc" });
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, VehicleSheet, { types: ["vehicle"], makeDefault: true, label: "DNM.SheetName.vehicle" });
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, PlainActorSheet, { types: ["settlement"], makeDefault: true, label: "DNM.SheetName.plain" });
  DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, DnmItemSheet, { makeDefault: true, label: "DNM.SheetName.item" });

  registerPools(() => { drawPanel(); refreshCards(); });
  registerPanel();
  registerCards();
  registerBrowser();
  registerImporter();
  registerCatalog();
  registerCharactermancer();
  game.settings.register(SYSTEM_ID, "adrenalineAlways", {
    name: "DNM.Setting.adrenalineAlways.name", hint: "DNM.Setting.adrenalineAlways.hint", scope: "world", config: true, type: Boolean, default: false
  });

  foundry.applications.handlebars.loadTemplates([...PARTIALS, template("parts/stepper")]);
});

Hooks.once("ready", setupPanel);

// Scene truths live on the scene, so the panel follows the scene.
Hooks.on("updateScene", (scene, changes) => {
  if ( ("active" in changes) || foundry.utils.hasProperty(changes, `flags.${SYSTEM_ID}`) ) drawPanel();
});
