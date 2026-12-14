'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const data = path.join(__dirname, '..', 'data');
const key = fs.readFileSync(path.join(data, 'staff-key.txt'), 'utf8').trim();
if (!key) throw new Error('data/staff-key.txt is empty.');
const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(key, salt, 64, { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
fs.writeFileSync(path.join(data, 'staff-key.hash'), `${salt.toString('hex')}:${hash.toString('hex')}\n`);
console.log('Wrote data/staff-key.hash');
