/**
 * Set the version everywhere it is written: node tools/version.mjs 0.1.2
 * It goes in system.json, config.mjs, the entry file's name and every import, so no browser keeps an old file.
 * With no number it checks that they all agree.
 */
import { readFileSync, writeFileSync, readdirSync, renameSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
const wanted = process.argv[2] ?? manifest.version;
if ( !/^\d+\.\d+\.\d+$/.test(wanted) ) throw new Error("Give a version like 0.1.2");
const check = !process.argv[2], wrong = [];

const put = (file, text) => {
  const path = join(root, file), before = readFileSync(path, "utf8");
  if ( before === text ) return;
  if ( check ) wrong.push(file);
  else writeFileSync(path, text);
};
const walk = dir => readdirSync(join(root, dir)).flatMap(name => {
  const path = `${dir}/${name}`;
  return statSync(join(root, path)).isDirectory() ? walk(path) : (name.endsWith(".mjs") ? [path] : []);
});

const old = readdirSync(join(root, "scripts")).find(n => /^entry-.*\.mjs$/.test(n)), entry = `entry-${wanted}.mjs`;
if ( old !== entry ) { if ( check ) wrong.push(old); else renameSync(join(root, "scripts", old), join(root, "scripts", entry)); }

for ( const file of walk("scripts") ) {
  let text = readFileSync(join(root, file), "utf8").replace(/((?:from|import)\s+")(\.[^"?]+\.mjs)(?:\?v=[\d.]+)?"/g, `$1$2?v=${wanted}"`);
  if ( file === "scripts/config.mjs" ) text = text.replace(/VERSION = "[\d.]+"/, `VERSION = "${wanted}"`);
  put(file, text);
}
Object.assign(manifest, { version: wanted, esmodules: [`scripts/${entry}`], download: `${manifest.url}/releases/download/v${wanted}/${manifest.id}-${wanted}.zip` });
put("system.json", `${JSON.stringify(manifest, null, 2)}\n`);

if ( wrong.length ) { console.error(`Not at ${wanted}: ${wrong.join(", ")}`); process.exit(1); }
console.log(`${check ? "Everything is" : "Set"} at ${wanted}`);
