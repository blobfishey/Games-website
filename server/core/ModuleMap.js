'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SKIP = new Set(['node_modules', '.git']);
const TTL_MS = 5000;

class ModuleMap {
  constructor(publicDir) {
    this.dir = publicDir;
    this.seen = new Map();
    this.map = {};
    this.at = 0;
  }

  walk(dir, out) {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (SKIP.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) this.walk(full, out);
      else if (/\.m?js$/i.test(e.name)) out.push(full);
    }
  }

  hash(file) {
    let st;
    try { st = fs.statSync(file); } catch { return null; }
    const prev = this.seen.get(file);
    if (prev && prev.mtime === st.mtimeMs && prev.size === st.size) return prev.hash;
    let hash = null;
    try { hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10); } catch { return null; }
    this.seen.set(file, { mtime: st.mtimeMs, size: st.size, hash });
    return hash;
  }

  imports() {
    if (Date.now() - this.at < TTL_MS) return this.map;
    const files = [];
    this.walk(this.dir, files);
    const imports = {};
    for (const f of files) {
      const h = this.hash(f);
      if (!h) continue;
      const url = `/${path.relative(this.dir, f).split(path.sep).join('/')}`;
      imports[url] = `${url}?v=${h}`;
    }
    this.map = imports;
    this.at = Date.now();
    return imports;
  }

  apply(html) {
    const imports = this.imports();
    const entry = imports['/js/app.js'];
    let out = html.replace('<head>', `<head>\n  <script type="importmap">${JSON.stringify({ imports })}</script>`);
    if (entry) out = out.replace('src="/js/app.js"', `src="${entry}"`);
    return out;
  }
}

module.exports = ModuleMap;
