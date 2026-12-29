/** Words: names in natural spelling, ids, notes, and the small readers every parser shares. Free of Foundry. */
import { key, mend, plain, toHtml } from "./layout.mjs?v=0.1.9";

const SMALL = new Set(["of", "the", "a", "an", "and", "in", "to", "for", "or", "on", "at", "with", "from", "into", "as", "by", "vs"]);
const FIXED = /^(AI|APC|EMP|GLIFs?|NPCs?|PCs?|GM|TL|II|III|IV|VI|2D20|D20|RP|[A-Z]+\d[\w./]*)$/i;

/** Title case for a heading set in capitals. Text in mixed case stays as it is. */
export function titleCase(text) {
  const t = plain(text).replace(/\s+:/g, ":").replace(/[\s:]+$/, "");
  if ( (t !== t.toUpperCase()) || !/[A-Z]/.test(t) ) return t;
  const words = t.split(" ");
  return words.map((w, i) => {
    const bare = w.replace(/[^\w]/g, "");
    if ( /['’]S$/.test(w) && FIXED.test(bare.slice(0, -1)) && !/^(PC|NPC|GLIF)S$/.test(bare) ) return w.replace(/S$/, "s");
    if ( FIXED.test(bare) ) return w.replace(/(GLIF|NPC|PC)S\b/, "$1s");
    if ( i && SMALL.has(bare.toLowerCase()) && !/[:—–-]$/.test(words[i - 1]) ) return w.toLowerCase();
    return w.toLowerCase().replace(/(^|[-/(“"—])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  }).join(" ");
}

/**
 * Finds how a book spells a name in its running text, because headings print it in capitals and may lose their spaces.
 * It works on the letters alone, so "SETTLEMEN T" still finds "Settlement".
 */
export class Speller {
  constructor(texts) {
    const letters = [], at = [];
    this.text = texts.map(plain).filter(t => /[a-z]/.test(t)).join(" ¶ ");
    for ( let i = 0; i < this.text.length; i++ ) {
      const c = this.text[i].toLowerCase();
      if ( /[a-z0-9]/.test(c) ) { letters.push(c); at.push(i); }
      else if ( c > "\u007f" ) for ( const d of key(c) ) { letters.push(d); at.push(i); }
    }
    this.letters = letters.join("");
    this.at = at;
    this.known = new Map();
    this.words = new Map();
    for ( const w of this.text.toLowerCase().match(/[\p{L}]+/gu) ?? [] ) this.words.set(w, (this.words.get(w) ?? 0) + 1);
  }

  /** "HISTORYANDLORE" with its spaces back: a word the book never uses, but that is made of words it does use. */
  spaced(heading) {
    const has = t => { const n = this.words.get(t) ?? 0; return n > (t.length < 3 ? 40 : t.length < 4 ? 4 : 0) ? Math.log(n + 1) : 0; };
    const parts = plain(heading).replace(/,(?=\p{Lu})/gu, ", ").split(/(\s*[:,;–—]\s*)/);
    if ( parts.length > 1 ) return parts.map((p, i) => i % 2 ? p : this.spaced(p)).join("");
    const text = parts[0], odd = text.split(/\s+/).filter(w => /^\p{L}+$/u.test(w) && !this.words.has(w.toLowerCase()));
    // "MA JORNPCS": the space itself stands in the wrong place, so begin again from the letters alone.
    if ( odd.length && /^[\p{Lu}\s]+$/u.test(text) && / /.test(text) ) {
      const whole = this.spaced(text.replace(/\s+/g, ""));
      if ( / /.test(whole) || this.words.has(whole.toLowerCase()) ) return whole;
    }
    return text.replace(/\p{L}{5,}/gu, word => {
      const w = word.toLowerCase();
      if ( this.words.has(w) || (word !== word.toUpperCase()) ) return word;
      // The fewest pieces, and among those the commonest words.
      const best = [{ list: [], score: 0 }];
      for ( let j = 1; j <= w.length; j++ ) for ( let i = 0; i < j; i++ ) {
        const worth = best[i] && ((j - i > 1) || (w[i] === "a")) && has(w.slice(i, j));
        if ( !worth ) continue;
        const list = [...best[i].list, word.slice(i, j)], score = best[i].score + worth;
        if ( !best[j] || (list.length < best[j].list.length) || ((list.length === best[j].list.length) && (score > best[j].score)) ) best[j] = { list, score };
      }
      return best[w.length]?.list.length < 6 ? best[w.length].list.join(" ") : word;
    });
  }

  /** The commonest spelling with capitals, or null. */
  find(name) {
    const k = key(name);
    if ( k.length < 3 ) return null;
    if ( this.known.has(k) ) return this.known.get(k);
    const seen = new Map();
    for ( let i = this.letters.indexOf(k), n = 0; (i >= 0) && (n < 400); i = this.letters.indexOf(k, i + 1), n++ ) {
      const a = this.at[i], b = this.at[i + k.length - 1] + 1, form = this.text.slice(a, b);
      if ( /[\p{L}\d]/u.test(this.text[a - 1] ?? " ") || /[\p{L}\d]/u.test(this.text[b] ?? " ") || /[¶.!?;:]/.test(form) ) continue;
      const words = form.split(/[\s-]+/);
      if ( words.some((w, j) => !/^[\W]*[\p{Lu}\d]/u.test(w) && !(j && SMALL.has(w))) || ((form === form.toUpperCase()) && !FIXED.test(form)) ) continue;
      if ( (words.length > 1) && words.some(w => (w.length > 4) && (w === w.toUpperCase()) && /[A-Z]{5}/.test(w)) ) continue;
      seen.set(form, (seen.get(form) ?? 0) + 1);
    }
    const best = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    this.known.set(k, best);
    return best;
  }

  /** A name for an entry from its heading, with plain apostrophes so that it can be typed into a search. */
  name(heading) { return this.#name(heading).replace(/[’‘]/g, "'").replace(/\b(GLIF|Spark|Hunter)- (?=[A-Z])/g, "$1-").replace(/\s+/g, " ") + (plain(heading).match(/[!?]$/)?.[0] ?? ""); }

  #name(heading) {
    const t = plain(heading).replace(/^[•*\s]+|[\s:*!?]+$/g, "");
    if ( t !== t.toUpperCase() ) return t;
    const m = t.match(/^(.*?)\s*(\([^)]*\))$/);
    if ( m && !this.find(t) ) return `${this.#name(m[1])} ${titleCase(m[2])}`;
    return this.find(t) ?? titleCase(t);
  }
}

export const slug = text => plain(text).normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Plain words made safe to stand in HTML. */
export const safe = text => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const note = (...lines) => lines.filter(Boolean).map(l => `<p class="dnm-note-line"><em>${l}</em></p>`).join("");
export const number = text => { const m = String(text ?? "").match(/\d+/); return m ? Number(m[0]) : null; };
export const numbers = text => (String(text ?? "").match(/\d+/g) ?? []).map(Number);

export const ATTRIBUTES = ["might", "quickness", "insight", "resolve"];
export const SKILLS = ["move", "fight", "sneak", "talk", "operate", "study", "survive"];
/** The words of a list that a text names, in the text's order. */
export const named = (text, list) => list.map(w => [w, String(text ?? "").search(new RegExp(`\\b${w}\\b`, "i"))]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([w]) => w);

/** Bulleted "Label: text" lines apart from the paragraphs around them. */
export function bullets(list) {
  const found = {}, intro = [], rest = [];
  for ( const html of mend(list) ) {
    const m = html.match(/^•\s*<b>(.+?):?\s*<\/b>\s*:?\s*(.*)$/) ?? html.match(/^•\s*([A-Z][\w ]{2,24}):\s*(.*)$/);
    if ( m ) found[key(m[1])] ??= { label: plain(m[1]).replace(/:$/, ""), html: m[2].trim(), text: plain(m[2]) };
    else if ( Object.keys(found).length ) rest.push(html);
    else intro.push(html);
  }
  return { found, intro, rest, html: toHtml(intro) + toHtml(Object.values(found).map(f => `• <b>${f.label}:</b> ${f.html}`)) + toHtml(rest) };
}

const A62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** A document id that is always the same for the same words, so links between entries survive a second import. */
export function idFor(...parts) {
  const text = parts.join("|");
  let a = 0x811c9dc5, b = 0x9e3779b9, c = 0xdeadbeef, d = 0x41c6ce57;
  for ( let i = 0; i < text.length; i++ ) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193); b = Math.imul(b ^ ch, 0x85ebca6b); c = Math.imul(c ^ ch, 0xc2b2ae35); d = Math.imul(d ^ ch, 0x27d4eb2f);
    a ^= d >>> 13; b ^= a >>> 15; c ^= b >>> 16; d ^= c >>> 14;
  }
  let out = "";
  const state = [a, b, c, d];
  for ( let i = 0; i < 16; i++ ) {
    const k = i % 4;
    state[k] = Math.imul(state[k] ^ (state[k] >>> 15), 0x2c1b3c6d + i) ^ state[(k + 1) % 4];
    out += A62[(state[k] >>> 0) % 62];
  }
  return out;
}

/** How many letters differ between two words, up to a limit. */
export function distance(a, b, limit = 3) {
  if ( Math.abs(a.length - b.length) > limit ) return limit + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for ( let i = 1; i <= a.length; i++ ) {
    const next = [i];
    for ( let j = 1; j <= b.length; j++ ) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
