'use strict';

const fs = require('fs');
const vm = require('vm');

let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  const bad = [];
  for (const { name, file, module } of JSON.parse(input)) {
    try {
      const code = fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '').replace(/^#!.*/, '');
      if (module) new vm.SourceTextModule(code, { identifier: name });
      else vm.compileFunction(code, ['exports', 'require', 'module', '__filename', '__dirname']);
    } catch (err) {
      bad.push({ name, error: err.message });
    }
  }
  process.stdout.write(JSON.stringify(bad));
});
