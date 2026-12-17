'use strict';
// تعمیر خودکار خطاهای کلاس «missing rubika» (TS2739/TS2741) با کلون‌کردن مقدار bale
const fs = require('fs');
const path = require('path');
const sandbox = process.argv[2];
const beLog = process.argv[3];
const feLog = process.argv[4];
const errRe = /^(.+?)\((\d+),(\d+)\): error TS(2739|2741):(.*)$/;
const files = new Map();
function collect(logPath, tag) {
  if (!logPath || !fs.existsSync(logPath)) return;
  const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
  for (const ln of lines) {
    const m = errRe.exec(ln);
    if (!m) continue;
    if (!/rubika/i.test(m[5])) continue;
    const f = m[1].trim();
    if (!files.has(f)) files.set(f, []);
    files.get(f).push(Number(m[2]));
  }
}
collect(beLog, 'be');
collect(feLog, 'fe');
if (!files.size) { console.log('AUTOFIX: خطای قابل تعمیر یافت نشد'); process.exit(2); }
function cloneValue(s, start) {
  let d = 0, inStr = null, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{' || ch === '(' || ch === '[') d++;
    else if (ch === '}' || ch === ')' || ch === ']') {
      if (d === 0) return { end: i, value: s.slice(start, i) };
      d--;
    } else if ((ch === ',' || ch === '\n') && d === 0) {
      return { end: i, value: s.slice(start, i) };
    }
  }
  return { end: s.length, value: s.slice(start) };
}
let fixed = 0;
for (const [relFile, errLines] of files) {
  const fp = path.isAbsolute(relFile) ? relFile : path.join(sandbox, relFile);
  if (!fs.existsSync(fp)) continue;
  const c = fs.readFileSync(fp, 'utf8');
  if (/rubika\s*:/.test(c)) { continue; }
  const bm = c.match(/(\n[ \t]*)bale\s*:\s*/);
  if (!bm) continue;
  const valStart = bm.index + bm[0].length;
  const cl = cloneValue(c, valStart);
  if (!cl.value.trim()) continue;
  let insertAt = cl.end;
  if (c[insertAt] === ',') insertAt += 1;
  const indent = bm[1] || '\n  ';
  const insert = indent.replace('\n', '') + 'rubika: ' + cl.value.trim() + ',';
  const out = c.slice(0, insertAt) + '\n' + indent.replace(/^\n/, '') + 'rubika: ' + cl.value.trim() + ',' + c.slice(insertAt);
  fs.writeFileSync(fp, out);
  fixed++;
  console.log('AUTOFIX: ' + relFile + ' → rubika کلون شد از bale (خط‌های خطا: ' + errLines.join(',') + ')');
}
console.log('AUTOFIX: ' + fixed + ' فایل تعمیر شد');
process.exit(fixed > 0 ? 0 : 2);
