'use strict';

const fs = require('fs');
const path = require('path');
const Owner = require('../server/core/Owner');
const DeviceKey = require('../server/core/DeviceKey');
const { CloudDb, loadConfig } = require('../server/core/CloudDb');

const fail = (msg) => { console.error(msg); process.exit(1); };
const replace = process.argv.includes('--replace');
const label = String(process.env.BULLIS_DEVICE_LABEL || 'owner device').slice(0, 40);

async function main() {
  const owner = Owner.files(process.env);
  if (!Owner.matches(owner.key, owner.hash)) fail('This is not the owner\'s computer (data/owner.key does not match). Nothing was changed.');
  const cfg = loadConfig(process.env);
  if (cfg.off === 'test') fail('Cloud accounts are off because test data files are set, but no BULLIS_CLOUD_FILE is. Nothing was changed.');
  if (cfg.off) fail('Cloud accounts are not set up on this computer (README: "Cloud accounts"). Nothing was changed.');
  if (cfg.error) fail(`Cloud accounts are not set up: ${cfg.error} Nothing was changed.`);

  const db = new CloudDb(cfg);
  const f = DeviceKey.files(process.env);
  const { data: existing, etag } = await db.getTagged(DeviceKey.RECORD);
  const oldKey = DeviceKey.readPrivate(f.key);

  if (existing && !replace) fail('A device is already registered. To replace it, run this again with --replace on the computer that has the current key. Nothing was changed.');
  if (existing && replace) {
    if (!oldKey) fail('No current key is on this computer, so the registration cannot be replaced from here. Nothing was changed.');
    if (DeviceKey.publicOf(oldKey).fp !== existing.fp) fail('The key on this computer is not the registered one. Nothing was changed.');
  }
  if (!existing && replace) fail('Nothing is registered yet; run it without --replace. Nothing was changed.');

  const key = existing ? DeviceKey.generate() : oldKey || DeviceKey.generate();
  const { record } = DeviceKey.record({ key, label, prevKey: existing ? oldKey : null });
  const fresh = !oldKey || existing;

  if (fresh) {
    fs.mkdirSync(path.dirname(f.key), { recursive: true });
    DeviceKey.writePrivate(`${f.key}.next`, key);
  }
  let saved;
  try { saved = await db.putIf(DeviceKey.RECORD, record, etag); } catch (err) {
    if (fresh) fs.rmSync(`${f.key}.next`, { force: true });
    fail(`Could not reach the database: ${err.message}. Nothing was changed.`);
  }
  if (!saved) {
    if (fresh) fs.rmSync(`${f.key}.next`, { force: true });
    fail('The registration changed while this ran. Nothing was changed; try again.');
  }
  if (fresh) {
    if (existing && fs.existsSync(f.key)) fs.renameSync(f.key, `${f.key}.previous`);
    fs.renameSync(`${f.key}.next`, f.key);
    fs.chmodSync(f.key, 0o600);
  }
  fs.mkdirSync(path.dirname(f.pin), { recursive: true });
  fs.writeFileSync(f.pin, DeviceKey.pinText(record));
  console.log(`${existing ? 'Replaced' : 'Registered'} this computer as the developer device. Restart the server, then Push update so other servers accept it.`);
}

main().catch((err) => fail(`Failed: ${err.message}`));
