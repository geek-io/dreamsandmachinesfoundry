/**
 * Build the compendium packs from packs-src/*.json into packs/.
 * Neither folder is in the public repository: they hold text from the rulebooks.
 *
 *   npm install --no-save classic-level
 *   node tools/build-packs.mjs [pack name ...]
 *
 * A source file is { name, label, type, entries }. An entry is a Foundry document whose `folder` is a path of folder names.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { ClassicLevel } = createRequire(process.env.PACK_MODULES ? join(process.env.PACK_MODULES, "x.js") : import.meta.url)("classic-level");
const system = JSON.parse(await readFile(join(root, "system.json"), "utf8"));

/** Where each kind of document lives in the database, and what is stored inside it. */
const COLLECTION = { Item: "items", Actor: "actors", RollTable: "tables", JournalEntry: "journal", Scene: "scenes" };
const INSIDE = { items: ["effects"], actors: ["items", "effects"], tables: ["results"], journal: ["pages", "categories"], scenes: ["levels", "notes"], "actors.items": ["effects"] };
/** Chapters and scenes keep the order of the book; everything else is A to Z. */
const IN_ORDER = new Set(["dnm-rules", "dnm-scenes"]);

const now = Date.now();
const stats = () => ({ coreVersion: system.compatibility.verified, systemId: system.id, systemVersion: system.version, createdTime: now, modifiedTime: now, lastModifiedBy: null, compendiumSource: null, duplicateSource: null });
/** The same name always gives the same id, so links to a folder survive a rebuild. */
const idFor = text => createHash("sha256").update(text).digest("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);

function check(doc, where) {
  if ( !/^[A-Za-z0-9]{16}$/.test(doc._id ?? "") ) throw new Error(`${where}: "${doc.name}" has no valid id (${doc._id})`);
}

/** Write a document, and everything inside it under keys of its own. */
function put(batch, seen, collection, doc, ids) {
  check(doc, collection);
  const key = `!${collection}!${[...ids, doc._id].join(".")}`;
  if ( seen.has(key) ) throw new Error(`${key} is used twice ("${doc.name}")`);
  seen.add(key);
  const row = { ...doc, _stats: stats() };
  for ( const name of INSIDE[collection] ?? [] ) {
    const children = doc[name] ?? [];
    for ( const child of children ) put(batch, seen, `${collection}.${name}`, child, [...ids, doc._id]);
    row[name] = children.map(c => c._id);
  }
  batch.push({ type: "put", key, value: row });
}

async function build(file) {
  const { name, type, entries } = JSON.parse(await readFile(join(root, "packs-src", file), "utf8"));
  if ( !system.packs.some(p => (p.name === name) && (p.type === type)) ) throw new Error(`${name} is not declared in system.json`);
  const batch = [], seen = new Set(), folders = new Map(), sorting = IN_ORDER.has(name) ? "m" : "a";
  const folderFor = path => {
    if ( !path.length ) return null;
    const key = path.join("/");
    if ( !folders.has(key) ) {
      const parent = folderFor(path.slice(0, -1));
      folders.set(key, { _id: idFor(`${name}/${key}`), name: path.at(-1), type, folder: parent, sorting, sort: (folders.size + 1) * 1000, color: null, description: "", flags: {} });
    }
    return folders.get(key)._id;
  };
  entries.forEach((entry, i) => {
    const doc = { ...entry, folder: folderFor(entry.folder ?? []), sort: (i + 1) * 1000, ownership: { default: 0 }, flags: entry.flags ?? {} };
    put(batch, seen, COLLECTION[type], doc, []);
  });
  for ( const folder of folders.values() ) put(batch, seen, "folders", folder, []);

  const out = join(root, "packs", name);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const db = new ClassicLevel(out, { keyEncoding: "utf8", valueEncoding: "json" });
  await db.batch(batch);
  // Settle everything into finished table files, so the folder can be copied while nothing is open.
  await db.compactRange("!", "~");
  await db.close();
  // LevelDB makes these again when it opens the pack.
  for ( const file of await readdir(out) ) if ( ["LOCK", "LOG"].includes(file) || (file.endsWith(".log") && !(await stat(join(out, file))).size) ) await rm(join(out, file));
  return `${name}: ${entries.length} entries, ${folders.size} folders`;
}

const only = process.argv.slice(2);
const files = (await readdir(join(root, "packs-src"))).filter(f => f.endsWith(".json") && (!only.length || only.includes(f.slice(0, -5))));
for ( const line of await Promise.all(files.map(build)) ) console.log(line);
