'use strict';

// Parses (never runs) the files of a push update, before they're sent (core/PushUpdate.js):
//   node --experimental-vm-modules syntaxCheck.js   with [{ name, file, module }] on stdin → prints [{ name, error }]

const fs = require('fs');
const vm = require('vm');

let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  const bad = [];
  for (const { name, file, module } of JSON.parse(input)) {
    try {
      const code = fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '').replace(/^#!.*/, '');
      if (module) new vm.SourceTextModule(code, { identifier: name }); // eslint-disable-line no-new
      else vm.compileFunction(code, ['exports', 'require', 'module', '__filename', '__dirname']);
    } catch (err) {
      bad.push({ name, error: err.message });
    }
  }
  process.stdout.write(JSON.stringify(bad));
});
