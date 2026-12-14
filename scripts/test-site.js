'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let site = null;

module.exports = () => {
  if (site) return site;
  if (!fs.existsSync(path.join(ROOT, 'server', 'lock.json'))) { site = ROOT; return site; }
  site = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-site-')));
  for (const d of ['server', 'public', 'launcher', 'scripts']) fs.cpSync(path.join(ROOT, d), path.join(site, d), { recursive: true });
  fs.rmSync(path.join(site, 'server', 'lock.json'));
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(site, 'package.json'));
  fs.mkdirSync(path.join(site, 'data'));
  for (const f of ['banned-words.txt', 'custom-words.txt', 'profanity.txt']) fs.copyFileSync(path.join(ROOT, 'data', f), path.join(site, 'data', f));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(site, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const made = site;
  process.on('exit', () => fs.rmSync(made, { recursive: true, force: true }));
  return site;
};
