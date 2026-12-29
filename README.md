# Dreams and Machines for Foundry VTT

A Foundry VTT v14 game system for *Dreams and Machines*, with sheets for characters, NPCs, Wakers and vehicles, a character creator, a compendium browser, an importer for your own books, and the 2d20 rules from the Player's Guide and the Gamemaster's Guide.

- System by: Modiphius Entertainment
- Built off of [Dreams and Machines](https://www.dreamsandmachines.com) published by Modiphius Entertainment
- Foundry development by: Geek IO Dev Team
- [Geek IO Discord](https://geek-io.net/discord)
- Icons: [RPG-Awesome](https://github.com/nagoshiashumari/Rpg-Awesome) by Daniela Howe and Ivan Montiel ([BSD 2-Clause Simplified](LICENSES/BSD-2-Clause-RPG-Awesome.md); font/CSS notices included), and [Game-icons.net](https://game-icons.net) by Lorc, Delapouite, Skoll, Sbed, Carl Olsen, Andy Meneely, Caro Asercion, DarkZaitzev, Lord Berandas and Lucas ([CC-BY-3.0](LICENSES/CC-BY-3.0.txt)), recoloured. [Icon credits](assets/icons/ATTRIBUTION.md).
- Fonts: [Saira Extra Condensed](https://github.com/Omnibus-Type/Saira) by Omnibus-Type, [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) by Patrick Wagesreiter and [EB Garamond](https://github.com/octaviopardo/EBGaramond12) by The EB Garamond Project Authors, under the SIL Open Font License 1.1 ([texts](LICENSES)).
- Reading PDFs: [PDF.js](https://github.com/mozilla/pdf.js) by Mozilla ([Apache 2.0](vendor/pdfjs/LICENSE)), with its OpenJPEG, JBIG2 and QCMS decoders ([licenses](vendor/pdfjs/wasm)).
- Reading pictures: [Tesseract.js](https://github.com/naptha/tesseract.js) and [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) with its English language data ([Apache 2.0](vendor/tesseract/LICENSE)).

All my work is always free, but a little bit of help is always appreciated!  
<a href="https://patreon.com/geekioshow"><img src="assets/Patreon-Logo.png" alt="All my work is always free, but a little bit of help is always appreciated" width="240"></a>

# v 0.1.9

- Character creator and growth window: the tooltips on attributes, skills, Spirit, Supply and Tech Level now tell you something. They say what the number is for, how good it is, what it does when you roll, and which of your choices it comes from.
- The buttons that raise an attribute or a skill say what it is for as well, so you can choose without looking it up.

# v 0.1.8

- New character creator: click "Make a character" at the top of the Actors sidebar. Nine steps take you from origin to a finished character: origin, archetype, temperament, talents, equipment, bonds, name and goals, growth, and handing it in.
- Every step only shows what you qualify for. Each entry can be read right there, and your character fills in beside it as you choose. Hold the pointer over a number to see what it is made of.
- Nothing is saved until you press "Save to chat". That puts the draft on a chat card only you and the GM can see, and either of you can open it again from there.
- When everything is settled, send it to the GM. The GM can change it, send it back with a note, or approve it. Only then does the character appear in the Actors tab, with its talents, gear, coin and bonds in place.
- Approving also gives the other half of each bond to the character it is with, and makes the vehicle if a talent gives you one.
- The GM can let new characters start with growth. With enough of it, advanced archetypes open up too.
- Growth on the character sheet has a new window. It lists the talents, GLIFs and archetypes you qualify for with their text and price. Pick several things, see what they change, then pay for all of them at once.
- Special abilities from your origin no longer make new talents more expensive.
- A second archetype no longer adds its Spirit, Supply and Tech Level. It brings its truth, its goal and its talents, as the book says.
- Deep Pockets now adds its 3 Supply. If the talent is already on a sheet, drag it in again.
- It works with your own books as well: whatever you import or write yourself shows up in the creator.

# v 0.1.7

- Ten general talents from Emerta Valo were filed under the Tech archetype. They now sit with the general talents, so anyone can find them: Adventurous, Fight for Each Other, Get Up!, Go to Ground, Just a Scratch, Navigator, Quick Survey, Ransack, Specialized, and Spray and Pray.
- The Tech Level 2 Survival Kit no longer recharges on a Break. Only the Tech Level 3 one is powered.
- The Mech-Spinner now says that it does not recharge.
- Copies already on a sheet or in a world stay as they were. Drag the entry in again to get the corrected one.

# v 0.1.6

- New importer: fill the compendiums from your own books. Click "Import a book" at the top of the Compendium, Items or Actors sidebar, drop in a PDF, and it sorts out what is what. It is for the GM.
- It reads PDFs, scans, photos of pages, pasted text, Markdown and JSON, several at once. Everything is read in your own browser and no file is sent anywhere.
- From a rulebook it takes origins, archetypes, temperaments, talents, weapons, armor, gear, GLIFs, patterns, vehicles, structures, NPCs, Waker parts, hazards and roll tables. The chapters and adventures become journals, with links to everything they mention.
- A filled-in character sheet becomes a player character. Its talents and gear are taken from your compendiums when they are there.
- You look everything over before it is written: tick what you want, correct a name or a number, and read each entry on a card. Things the book disagrees with itself about are pointed out.
- It knows what you already have. Those entries start unticked, and ticking one replaces it without breaking the links to it.
- Choose where things go: compendiums of this world, which are safe when the system updates, the system's own compendiums, or straight into the world's tabs.
- Homebrew and other books work too. Anything with stat blocks, tables or headings like the ones in the rulebooks is recognized, and the rest is kept as journal pages.
- Scans and photos are read with text recognition. It takes about ten seconds a page and can misread a number, so check those entries before you bring them in.
- Maps are not imported.
- Wakers now also find their size and function parts in imported compendiums.

# v 0.1.5

- New compendium browser: every compendium and everything in your world in one window you can search. Open it with "Browse the books" at the top of the Compendium, Items or Actors sidebar.
- Search by name, injury or truth. Tick "Search the text too" to look inside descriptions, roll table results and every page of the rules.
- Filter by book, Tech Level, rarity, price, category, qualities, archetype and more. Each kind of entry shows only the filters that fit it.
- Click an entry to read it on a card at the side. Double-click it to open it, or drag it to a sheet, the sidebar or the map.
- "Give to" puts an item straight on your character, or on the token you have selected. It follows the same rules as dropping it there, and no coin is paid.
- "Find one" buttons on the character, NPC and vehicle sheets open the browser at the right kind, ready to give what you pick to that sheet.
- Players see only the compendiums the GM has opened to them. NPCs, hazards, roll tables, maps and rules stay with the GM.
- Without book content installed, the browser lists the items and actors made in your world.

# v 0.1.4

- Compendiums for all five books: 13 of them, sorted by book, then by kind, then A to Z.
- For players: origins, archetypes and temperaments, talents, equipment, GLIFs and patterns, vehicles, and settlement structures. Drag them onto a sheet and they work.
- For the GM: 77 NPCs ready to drop on a map, NPC abilities and Waker parts, hazards, a settlement, 63 roll tables, 22 maps, and the rules chapters with 13 adventures.
- The compendiums hold text and maps from the books, so they are not in the public download. The system works without them, and the lists are simply empty.
- Change a Waker's size and its attributes, skills, Personal Threat, injuries, Protection, truths and abilities all follow. Change its function and it gets that function's action table. Anything you added yourself stays.
- Pins on the maps open the right page of the book. Players don't see those pins until the GM imports and shares the journal.
- New armor qualities: Camo, Charge, Interface, Stealth and Wire. Camo and Interface let 1 Spirit reroll two dice, on Sneak and on Operate. Weapons get Wire, and vehicles get Road Speed.
- A weapon with several ways to hit can now have qualities on just one of them, such as Breaker only on its armor-piercing rounds.
- Structure sheets show their quests and rewards in full and link to their event table.
- Where a book disagrees with itself, the value from the table is used and the entry says so.
- Dozens of new item, NPC and vehicle pictures from Game-icons.net.

# v 0.1.3

- NPCs have their own sheet, in the GM's plum, with everything needed at the table on one page. Vehicles have theirs too. Both come in light and dark.
- Normal NPCs show two pairs of numbers, one for what they are good at and one for anything else. Click a pair to roll with it.
- Change a normal NPC to Major or Waker and it gets all four attributes, all seven skills, Personal Threat and more injuries to start from. Empty a number to make it N/A.
- Roll for an action: the GM rolls a d20 in secret, and the action it picks lights up on the sheet, ready to roll.
- NPCs pay with their Personal Threat first and the GM's Threat after that. NPCs on the characters' side add to Threat instead.
- Groups act together: the others roll helper dice, a group is harder to hit, and each injury takes one of them out.
- A Waker's condition (damaged, decrepit, intact or sheltered) changes its numbers by itself.
- Vehicles: drop characters or NPCs on the sheet to put them aboard, then choose who drives and who shoots. The roll window ticks what makes it harder, such as injuries, Cumbersome, or driving and shooting at once.
- Drive, Ram, fire mounted weapons, take hits and repair from the vehicle sheet. Resilient points pay for a hit before the pilot does, and a wreck hurts everyone aboard.
- A player at the wheel or the guns can use those buttons with only Observer permission on the vehicle. Ammunition and charge are counted by themselves only when the player owns it.
- Someone with Limited permission sees only the picture, the name and the description of an NPC or a vehicle.
- People who may only look at a character sheet can now turn its pages.
- Major NPCs made in 0.1.2: an attribute or skill left empty now means N/A, so fill in the ones they should have.
- Settlements keep their plain sheet for now.

# v 0.1.2

- Dark mode. Character sheets, item sheets, NPC, vehicle and settlement sheets and their dialogs turn to night paper when Foundry is dark.
- It follows Foundry's own setting: Configure Settings, User Interface, Theme and Color Scheme, Applications. Each player chooses their own. Foundry starts out dark, so pick Light there to keep the light paper.
- One sheet can differ from the rest through Configure Sheet in its title bar.
- The names of the tabs that are not open are a touch darker on light paper, so they read more easily.
- The roll window, chat cards and the Momentum and Threat panel were dark already and look the same in both modes.

# v 0.1.1

- First playable version.
- Character sheet with four pages: Survivor, Gear, Talents and Journal. Maximum Spirit, Supply and Tech Level are worked out for you, and clicking one shows from what.
- Roll window for every test: click an attribute, a skill, a weapon or a tool. It covers bought dice, truths, helpers, talents, tech above your level, discharging powered items, contests and hidden Difficulties, and it shows the cost before you roll.
- The chat card counts successes and complications, and its buttons spend Momentum, reroll dice, save to the group, buy off complications and take the hit.
- A panel everyone can see keeps the group's Momentum, the Threat and the truths of the scene. The GM can call for a test, end the scene or start a session from it.
- Resting, taking a hit, Adrenaline Rush, exhaustion, using Supply and spending growth each have their own window.
- Sheets for all 14 item types, and plain sheets for NPCs, vehicles and settlements until their own arrive.
- Tooltips on every control and value, with the page in the Player's Guide.
- No book content is included. Compendiums come later.
