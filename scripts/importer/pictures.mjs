/** Which picture an imported entry gets: by words in its name, else by its kind. Free of Foundry. The pictures ship in assets/icons. */
const BY_NAME = {
  weapon: [
    [/fog|gloom/i, "smoke-bomb"], [/glue|slick|bombs? \(tangle|snare/i, "unlit-bomb"], [/mines?/i, "land-mine"], [/grenade launcher|salvo|seeking/i, "rocket"],
    [/singularity projector|dark matter|gravity lance/i, "ray-gun"], [/bombs|shard/i, "unlit-bomb"], [/grenade/i, "grenade"], [/flamethrower/i, "flamethrower"],
    [/mortar|bombard/i, "mortar"], [/platform/i, "minigun"], [/crossbow|arcbalest/i, "crossbow"], [/^bow/i, "bow-arrow"], [/bomb sling|sling/i, "slingshot"],
    [/javelin/i, "thrown-spear"], [/throwing|poisoned|knife/i, "plain-dagger"], [/talons/i, "claws"], [/glove/i, "fist"], [/scepter|rod|prod/i, "lightning-saber"],
    [/electrospear|electrospear\)/i, "trident"], [/spear/i, "spear-hook"], [/staff/i, "bo"], [/club/i, "mace-head"], [/electrosaber|thermal blade/i, "energy-sword"],
    [/sword/i, "broadsword"], [/arc|spark/i, "tesla-coil"], [/beamer|pulser|repulser|laser/i, "laser-gun"],
    [/bite|jaws|fangs|maw|teeth|mandible|beak|sting|cuts/i, "fangs"], [/claw/i, "claws"], [/spit|spore|thorn|root|branch/i, "carnivorous-plant"],
    [/tusk|skull|hooves|casque|tail|squeeze|flapping/i, "paw-print"], [/discharge|pulse/i, "tesla-coil"], [/dagger|blade/i, "plain-dagger"],
    [/pitchfork|implements|trident/i, "trident"], [/cane/i, "bo"], [/rocks|bolas/i, "slingshot"], [/drill/i, "gears"],
    [/repeater|blaster|carbine|tangler/i, "bolter-gun"]
  ],
  gear: [
    [/vehicle components/i, "gears"], [/food and (rest|lodging)|stabling/i, "bed"], [/river/i, "sailboat"], [/laborer|guardian/i, "shaking-hands"],
    [/repairs/i, "hammer-nails"], [/first aid|medic|trauma|automed|medkit/i, "first-aid-kit"], [/food/i, "cooking-pot"], [/binocular|surveillance/i, "binoculars"],
    [/lens|gloom-eyes|scanner/i, "cyber-eye"], [/communicator|hub|relay|whisper/i, "walkie-talkie"], [/data|diode/i, "processor"], [/illuminator/i, "flashlight"],
    [/charger|generator|capacitor/i, "power-generator"], [/rope|climbing|grappler/i, "rope-coil"], [/stylus/i, "scroll-unfurled"],
    [/toolkit|cutter|bolt|bypass|rip key|demolitions|assembler/i, "toolbox"], [/cloak/i, "cloak"], [/restraint/i, "handcuffs"],
    [/barricade|pavise|alloyskin/i, "shield"], [/fire supp/i, "syringe"], [/nanogram|projector/i, "holosphere"], [/survival|nanotent/i, "camping-tent"],
    [/breathing|respirator/i, "gas-mask"], [/kinesis|haptics/i, "bracer"], [/grav/i, "materials-science"], [/bicycle|spinner|stump/i, "mecha-head"],
    [/saddle/i, "saddle"], [/spider rig/i, "spider-bot"], [/hazard rig/i, "kevlar-vest"], [/boost/i, "robot-leg"], [/talons/i, "claws"]
  ],
  armor: [
    [/suit/i, "astronaut-helmet"], [/rescue|protective gear/i, "armor-vest"], [/clothing|wraps|weave|vestments|mantle/i, "robe"],
    [/light armor|combat armor|salvage|scout|harness/i, "leather-armor"], [/juggernaut|heavy/i, "kevlar"]
  ],
  npc: [
    [/wolf/i, "wolf-head"], [/horse|barg/i, "horse-head"], [/charger|flat top/i, "bull"], [/manylegs|soldier magpie.x/i, "spider-face"],
    [/magpie|jadewing/i, "eagle-emblem"], [/wasp|hornet/i, "bee"], [/snake|worm|dragator/i, "snake"], [/akriti|flora|snapper/i, "carnivorous-plant"],
    [/prowlcat|snarlback|criptid|tormented/i, "feline"], [/shuffletail|koazaara/i, "paw-print"], [/pods|cultivator|scuttler/i, "spider-bot"],
    [/waker|mech|rig|gorgon/i, "robot-golem"], [/loci|genius|nano|nanite|fragment|stalker/i, "holosphere"], [/thrall|exe1138|founder|dark city/i, "cowled"]
  ],
  vehicle: [
    [/cart|wagon/i, "old-wagon"], [/barge|skimboat/i, "sailboat"], [/bike|groundwheel|trike|skimmer/i, "scooter"], [/apc/i, "apc"],
    [/truck|expeditionary|recreational|sled|transport/i, "truck"]
  ],
  structure: [
    [/armorer/i, "anvil"], [/walls/i, "stone-wall"], [/barricades/i, "wooden-fence"], [/watchtower/i, "watchtower"], [/farm/i, "barn"], [/garage/i, "truck"],
    [/guard post/i, "police-badge"], [/hunting/i, "campfire"], [/kitchens/i, "cooking-pot"], [/market/i, "shop"], [/medical/i, "hospital-cross"],
    [/depot/i, "warehouse"], [/docks/i, "sailboat"], [/waystop/i, "bed"], [/weaponsmith/i, "hammer-nails"]
  ],
  table: [
    [/action/i, "robot-golem"], [/event/i, "village"], [/pattern|atoma/i, "processor"]
  ]
};
const BY_KIND = { npc: "person", table: "rolling-dices" };

/** @returns {string}  the picture's file name without its ending, or "" for the kind's usual one */
export const pictureFor = (type, name) => BY_NAME[type]?.find(([words]) => words.test(name))?.[1] ?? BY_KIND[type] ?? "";
