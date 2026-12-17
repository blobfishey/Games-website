'use strict';

const crypto = require('crypto');
const fs = require('fs');
const readline = require('readline');
const Owner = require('../server/core/Owner');
const T = require('../server/core/DeveloperTrust');
const W = require('../server/core/WebAuthn');
const { CloudDb, loadConfig } = require('../server/core/CloudDb');

const USAGE = `Developer passkeys (run on the owner's computer only):
  node scripts/enroll-developer.js code <site address>     make a one-time setup code, e.g. https://games.lehn.dev or http://localhost:3000
  node scripts/enroll-developer.js add [--label name] [--days N]   certify a passkey (paste the text the site showed)
  node scripts/enroll-developer.js list                    show every certified passkey
  node scripts/enroll-developer.js revoke <id start | site address>   remove passkeys
  node scripts/enroll-developer.js new-root                replace a lost or leaked root key (then Push update)`;

const fail = (msg) => { console.error(msg); process.exit(1); };
const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name) => { const i = args.indexOf(name); return i > 0 ? args[i + 1] : undefined; };
const env = process.env;
const f = T.files(env);

function readIssued() {
  try { const v = JSON.parse(fs.readFileSync(f.issued, 'utf8')); return v && typeof v === 'object' && v.codes ? v : { codes: {} }; } catch { return { codes: {} }; }
}

function cloud() {
  const cfg = loadConfig(env);
  if (cfg.off || cfg.error) return null;
  return new CloudDb(cfg);
}

function rootPair({ allowMissing = false } = {}) {
  const pin = T.readPin(f.pin);
  const key = T.readPrivate(f.root);
  if (!key) {
    if (allowMissing) return { pin, key: null };
    fail(`No root key on this computer (${f.root}). If it is lost, run "new-root". Nothing was changed.`);
  }
  if (!pin || T.publicOf(key).fp !== pin.fp) {
    if (allowMissing) return { pin, key: null };
    fail('The root key here does not match server/developer.pin. Nothing was changed.');
  }
  return { pin, key };
}

async function current(pin, db) {
  const sets = [T.readSetFile(f.set)];
  let etag = null;
  if (db) {
    try { const r = await db.getTagged(T.RECORD); sets.push(r.data); etag = r.etag; } catch (err) { fail(`Could not reach the database: ${err.message}. Nothing was changed.`); }
  }
  let best = null;
  for (const s of sets) { const b = pin ? T.verifySet(pin, s) : null; if (b && (!best || b.serial > best.serial)) best = b; }
  const issued = readIssued();
  const floor = Math.max(best ? best.serial : 0, Number(issued.serial) || 0);
  return { best, etag, floor };
}

async function publish(key, creds, { db, etag, floor }) {
  const record = T.makeSet(key, { serial: floor + 1, creds });
  T.writeJson(f.set, record);
  const issued = readIssued();
  issued.serial = record.serial;
  T.writeJson(f.issued, issued, 0o600);
  if (!db) return { record, cloud: false };
  let saved;
  try { saved = await db.putIf(T.RECORD, record, etag || 'null_etag'); } catch (err) {
    console.error(`Saved ${f.set}, but could not reach the database (${err.message}): Push update to deliver it.`);
    return { record, cloud: false };
  }
  if (!saved) fail(`Saved ${f.set}, but the database copy changed while this ran. Run the same command again.`);
  return { record, cloud: true };
}

function done(out, extra = '') {
  const where = out.cloud ? 'Every server with cloud accounts picks it up within a minute; Push update too so servers without them get it.' : 'Push update so other servers get it.';
  console.log(`Set #${out.record.serial} saved (${out.record.creds.length} passkey${out.record.creds.length === 1 ? '' : 's'}). ${extra}${where}`);
}

function ask(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    if (prompt) process.stdout.write(prompt);
    let text = '';
    rl.on('line', (l) => { text += l.trim(); if (/\.[A-Za-z0-9_-]{86}$/.test(text)) rl.close(); });
    rl.on('close', () => resolve(text));
  });
}

async function code() {
  const origin = args[1];
  const rpId = W.rpIdFor(origin || '');
  if (!rpId) fail('Give the site\'s exact address: https://name (no path), or http://localhost:PORT. IP addresses and plain http other than localhost cannot use passkeys.');
  if (/\.trycloudflare\.com$/i.test(rpId)) console.error('Note: a quick-tunnel address changes every run, so this passkey stops working when the tunnel restarts.');
  const { key } = rootPair();
  const text = T.makeCode(key, { origin });
  const body = T.readCode(T.publicFrom(T.publicOf(key).pub), text);
  const issued = readIssued();
  for (const [id, c] of Object.entries(issued.codes)) if (!(c.exp > Date.now() - 24 * 3600_000)) delete issued.codes[id];
  issued.codes[body.id] = { origin, exp: body.exp };
  T.writeJson(f.issued, issued, 0o600);
  console.log(`Setup code for ${origin} (one use, 30 minutes):\n\n${text}\n\nOn that site: Staff panel > Dashboard > Developer > "Set up a passkey", paste it, then run "node scripts/enroll-developer.js add" here.`);
}

async function add() {
  const { pin, key } = rootPair();
  const text = args.find((a) => a.startsWith('BDR2.')) || await ask('Paste the text the site showed, then press Enter:\n');
  const req = T.readRequest(text);
  if (!req) fail('That text is not a valid passkey request (or it was changed). Nothing was changed.');
  const b = req.body;
  const c = T.readCode(pin, b.code, { skew: 24 * 3600_000 });
  if (!c) fail('The request carries no valid setup code from this computer, or it is over a day old. Nothing was changed.');
  const issued = readIssued();
  const mine = issued.codes[c.id];
  if (!mine || mine.origin !== c.origin) fail('That setup code was not made on this computer. Nothing was changed.');
  if (mine.used) fail('That setup code was already used. Make a new one. Nothing was changed.');
  if (b.origin !== c.origin) fail(`The request is for ${b.origin}, but the code was made for ${c.origin}. Nothing was changed.`);
  const cd = (() => { try { return JSON.parse(Buffer.from(String(b.cd), 'base64url').toString('utf8')); } catch { return null; } })();
  const reg = cd && W.verifyRegistration({ clientDataJSON: b.cd, attestationObject: b.ao }, { challenge: String(cd.challenge), origin: b.origin });
  if (!reg || !b.cred || reg.id !== b.cred.id || reg.spki !== b.cred.spki || reg.alg !== b.cred.alg || reg.rpId !== b.rpId) fail('The passkey data inside the request does not check out. Nothing was changed.');
  const server = req.server;
  const local = T.serverKey(f.server, { create: false });
  const here = Boolean(local && local.fp === server.fp);
  if (reg.rpId === 'localhost' && !here) fail('A localhost passkey can only be certified for this computer\'s own server, and this request came from a different one. Nothing was changed.');
  const label = String(flag('--label') || (here ? 'owner (this computer)' : reg.rpId)).slice(0, 60);
  const days = Number(flag('--days'));
  const db = cloud();
  const now = await current(pin, db);
  const creds = (now.best ? now.best.creds : []).filter((x) => x.id !== reg.id);
  creds.push({
    id: reg.id, spki: reg.spki, alg: reg.alg, origin: reg.origin, rpId: reg.rpId, server: server.fp, issuedAt: Date.now(), label,
    ...(days > 0 ? { expires: Date.now() + Math.round(days * 86400_000) } : {}),
  });
  if (creds.length > T.MAX_CREDS) fail(`More than ${T.MAX_CREDS} passkeys: revoke some first. Nothing was changed.`);
  const out = await publish(key, creds, { db, ...now });
  const after = readIssued();
  after.codes[c.id] = { ...mine, used: Date.now() };
  T.writeJson(f.issued, after, 0o600);
  console.log(`Certified passkey ${reg.id.slice(0, 12)}… for ${reg.origin} on server ${server.fp.slice(0, 12)}…${here ? ' (this computer)' : ''}.`);
  done(out, 'Now press "Prove it\'s me" on that site: if it fails, someone else\'s passkey was certified, so revoke it. ');
}

async function list() {
  const { pin } = rootPair({ allowMissing: true });
  if (!pin) fail('server/developer.pin is missing or damaged.');
  const now = await current(pin, cloud());
  if (!now.best) { console.log('No certified passkeys.'); return; }
  console.log(`Set #${now.best.serial}, issued ${new Date(now.best.issuedAt).toISOString()}:`);
  for (const c of now.best.creds) {
    console.log(`  ${c.id.slice(0, 12)}…  ${c.origin}  server ${c.server.slice(0, 12)}…  "${c.label || ''}"  ${new Date(c.issuedAt).toISOString().slice(0, 10)}${c.expires ? `  expires ${new Date(c.expires).toISOString().slice(0, 10)}` : ''}`);
  }
}

async function revoke() {
  const what = args[1];
  if (!what) fail(USAGE);
  const { pin, key } = rootPair();
  const db = cloud();
  const now = await current(pin, db);
  const creds = now.best ? now.best.creds : [];
  const keep = creds.filter((c) => !(c.id.startsWith(what) || c.origin === what));
  if (keep.length === creds.length) fail('No passkey matched. Nothing was changed.');
  done(await publish(key, keep, { db, ...now }), `Removed ${creds.length - keep.length}. `);
}

async function newRoot() {
  if (!args.includes('--yes')) fail('This replaces the root key: every server needs the new server/developer.pin (Push update) before it trusts anything signed after this. Run again with --yes.');
  const pin = T.readPin(f.pin);
  const db = cloud();
  const now = pin ? await current(pin, db) : { best: null, etag: null, floor: Number(readIssued().serial) || 0 };
  if (db && !pin) {
    try { now.etag = (await db.getTagged(T.RECORD)).etag; } catch (err) { fail(`Could not reach the database: ${err.message}. Nothing was changed.`); }
  }
  const key = crypto.generateKeyPairSync('ed25519').privateKey;
  if (fs.existsSync(f.root)) fs.renameSync(f.root, `${f.root}.previous`);
  T.writePrivate(f.root, key);
  fs.writeFileSync(f.pin, T.pinText(T.publicOf(key)));
  const keepOld = args.includes('--keep');
  const out = await publish(key, keepOld && now.best ? now.best.creds : [], { db, ...now });
  done(out, `New root key saved; server/developer.pin rewritten. ${keepOld ? 'Existing passkeys were re-signed. ' : 'All passkeys were dropped: enroll them again. '}`);
}

async function main() {
  if (!Owner.isOwner(env)) fail('This is not the owner\'s computer (data/owner.key does not match). Nothing was changed.');
  const cfg = loadConfig(env);
  if (cfg.off === 'test') fail('Test data files are set but no BULLIS_CLOUD_FILE is. Nothing was changed.');
  if (cfg.error) fail(`Cloud accounts are set up wrongly: ${cfg.error} Nothing was changed.`);
  const fn = { code, add, list, revoke, 'new-root': newRoot }[cmd];
  if (!fn) fail(USAGE);
  await fn();
}

main().catch((err) => fail(`Failed: ${err.message}`));
