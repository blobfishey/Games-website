#!/usr/bin/env node
'use strict';

/**
 * npm run cloud:check — is this computer set up for cloud-linked accounts (README, "Cloud accounts")? Signs in with the
 * key, writes a tiny test value, reads it back and deletes it. Touches no account, and never prints the key.
 */
const crypto = require('crypto');
const { CloudDb, loadConfig } = require('../server/core/CloudDb');

const HELP = {
  key: 'Download a new key: Firebase console → ⚙️ Project settings → Service accounts → Generate new private key.',
  token: 'Usual reasons: this computer\'s clock is wrong (set it to automatic), or the key was deleted in the console (make a new one, and give it to your friend too).',
  denied: 'The key has to come from the same Firebase project as the database.',
  url: 'Copy the address at the top of the Realtime Database page in the Firebase console into "databaseURL" (it looks like https://your-project-default-rtdb.firebaseio.com).',
  network: 'Check the internet connection (some school networks block it), and the spelling of "databaseURL".',
  data: 'Try again in a minute. If it keeps happening, look at status.firebase.google.com.',
};

async function main() {
  const cfg = loadConfig();
  if (cfg.off === 'test') return 'Cloud accounts are off because test data files are set (BULLIS_…_FILE).';
  if (cfg.off) return 'Not set up yet: there\'s no data/cloud.json. See README, "Cloud accounts".';
  if (cfg.error) return `Not set up: ${cfg.error}`;
  console.log(`Database: ${new URL(cfg.databaseURL).host}`);
  const db = new CloudDb(cfg);
  const where = `check/${crypto.randomBytes(6).toString('hex')}`;
  try {
    await db.token();
    console.log('✅ The key works.');
    const value = crypto.randomBytes(8).toString('hex');
    await db.put(where, value);
    if (await db.get(where) !== value) return '❌ What was read back isn\'t what was written.';
    await db.remove(where);
    console.log('✅ Writing and reading work.\n\nAll good: start the server with npm start.');
    return null;
  } catch (err) {
    if (err.name !== 'CloudError') throw err;
    return `❌ ${err.message}\n   ${HELP[err.code] || ''}`;
  }
}

main().then((problem) => {
  if (problem) { console.log(problem); process.exit(1); }
});
