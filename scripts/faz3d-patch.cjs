'use strict';
const fs = require('fs');
const target = process.argv[2];
const rubikaFile = process.argv[3];
const eitaFile = process.argv[4];

function balance(s) {
  // اختلاف ( باز - بسته ) برای سه جفت؛ برای مقایسهٔ قبل/بعد از پچ
  const pairs = [['(', ')'], ['{', '}'], ['[', ']']];
  return pairs.map(function (p) {
    return (s.split(p[0]).length - 1) - (s.split(p[1]).length - 1);
  }).join(',');
}
function readBlock(f) {
  const s = fs.readFileSync(f, 'utf8').replace(/\r/g, '').replace(/\n+$/, '');
  const pairs = [['(', ')'], ['{', '}'], ['[', ']']];
  for (const p of pairs) {
    if ((s.split(p[0]).length - 1) !== (s.split(p[1]).length - 1)) {
      throw new Error('IMBALANCE ' + p.join('') + ' in ' + f);
    }
  }
  if (s.indexOf('});') === -1) throw new Error('MISSING }); closer in ' + f);
  return s;
}

const rubikaBlock = readBlock(rubikaFile);
const eitaBlock = readBlock(eitaFile);

let src = fs.readFileSync(target, 'utf8');
const before = balance(src);
if (src.indexOf('RUBIKA_GETME_FAILED') !== -1) {
  console.log('SKIP: target already patched');
  process.exit(0);
}

const lines = src.split('\n');
function findBlock(marker) {
  const startIdx = lines.findIndex(function (l) {
    return l.indexOf('app.post') !== -1 && l.indexOf(marker) !== -1;
  });
  if (startIdx === -1) throw new Error('start anchor not found: ' + marker);
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '});') return [startIdx, i];
  }
  throw new Error('end anchor not found for: ' + marker);
}

const rb = findBlock('/rubika-register');
const eb = findBlock('/eita-test');
lines.splice(eb[0], eb[1] - eb[0] + 1, eitaBlock);
lines.splice(rb[0], rb[1] - rb[0] + 1, rubikaBlock);

const joined = lines.join('\n');
if (balance(joined) !== before) {
  throw new Error('PATCH ABORTED: whole-file balance changed (' + before + ' -> ' + balance(joined) + ')');
}
fs.writeFileSync(target, joined);
console.log('PATCHED: ' + target + ' (rubika ' + rubikaBlock.split('\n').length + 'L, eita ' + eitaBlock.split('\n').length + 'L)');
