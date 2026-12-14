'use strict';

const fs = require('fs');
const path = require('path');
const Owner = require('../server/core/Owner');

const { KEY_FILE, HASH_FILE } = Owner;

if (fs.existsSync(HASH_FILE) && !Owner.matches(KEY_FILE, HASH_FILE)) {
  console.error('There is already an owner, and it isn\'t this computer. Nothing was changed.');
  process.exit(1);
}
Owner.make(KEY_FILE, HASH_FILE);
console.log(`Wrote ${path.relative(process.cwd(), KEY_FILE)} (keep it on this computer) and ${path.relative(process.cwd(), HASH_FILE)}.`);
