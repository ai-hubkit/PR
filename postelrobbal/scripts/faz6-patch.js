'use strict';
const fs = require('fs');
const path = require('path');

const BE = process.env.FAZ6_BE || '';
const FE = process.env.FAZ6_FE || '';
const ASSETS = process.env.FAZ6_ASSETS || '';

const FILES = [];
const OPS = [];
function say(s) { console.log(s); OPS.push(s); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function wr(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
function relOf(f, root) { try { return path.relative(root, f).split(path.sep).join('/'); } catch (e) { return f; } }
function rootOf(f) {
  if (FE && (f === FE || f.startsWith(FE + path.sep))) return ['fe', FE];
  if (BE && (f === BE || f.startsWith(BE + path.sep))) return ['be', BE];
  return ['ext', ''];
}
function markFile(f) { const k = rootOf(f); if (k[0] !== 'ext') markRel(k[0], relOf(f, k[1])); }
function markRel(kind, rp) { const line = kind + '|' + rp; if (FILES.indexOf(line) === -1) FILES.push(line); }
function walk(root) {
  const out = [];
  (function w(d) {
    let es = [];
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === 'dist' || e.name === '.next' || e.name === 'logs' || e.name === 'sandbox' || e.name === '.git') continue;
        w(p);
      } else out.push(p);
    }
  })(root);
  return out;
}
function tsFiles(root) { return walk(root).filter(function (f) { return /\.(ts|tsx)$/.test(f) && !/(spec|test)\./.test(f); }); }
function insertAfterImports(c, snippet) {
  const lines = c.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i++) { if (/^\s*import\s/.test(lines[i])) last = i; }
  lines.splice(last >= 0 ? last + 1 : 0, 0, snippet);
  return lines.join('\n');
}
function classAppend(c, classNameRe, methods, idemToken) {
  if (c.indexOf(idemToken) !== -1) return c;
  const cm = c.match(classNameRe);
  if (!cm) return null;
  const ci = c.indexOf(cm[0]);
  const bi = c.indexOf('{', ci);
  if (bi < 0) return null;
  let d = 0, end = -1;
  for (let i = bi; i < c.length; i++) {
    if (c[i] === '{') d++;
    else if (c[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  if (end < 0) return null;
  return c.slice(0, end) + '\n' + methods + '\n' + c.slice(end);
}
function depthClose(c, openIdx) {
  let d = 0;
  for (let i = openIdx; i < c.length; i++) {
    if (c[i] === '{') d++;
    else if (c[i] === '}') { d--; if (d === 0) return i; }
  }
  return -1;
}
function enclosingMethod(before, pos) {
  const re = /async\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)\s*(?::\s*[^{;]+)?\{/g;
  let last = null, m;
  while ((m = re.exec(before)) !== null) { if (m.index < pos) last = { m: m, idx: m.index }; }
  return last;
}
function expandArrays(c) {
  let n = 0;
  const out = c.replace(/\[([^\[\]\n]{2,140})\]/g, function (m, inner) {
    const items = inner.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (items.length < 2 || items.length > 4) return m;
    const isPlat = items.every(function (s) { return /^['"](telegram|bale|rubika)['"]$/.test(s); });
    if (!isPlat) return m;
    const have = items.map(function (s) { return s.slice(1, -1); });
    if (have.indexOf('eitaa') !== -1 && have.indexOf('whatsapp') !== -1) return m;
    const q = items[0][0];
    const add = ['rubika', 'eitaa', 'whatsapp'].filter(function (x) { return have.indexOf(x) === -1; })
      .map(function (x) { return q + x + q; }).join(', ');
    n++;
    return '[' + items.join(', ') + ', ' + add + ']';
  });
  return { out: out, n: n };
}
function expandUnions(c) {
  let n = 0;
  const out = c.replace(/(['"])telegram\1((?:\s*\|\s*['"](?:bale|rubika)\1)+)/g, function (m, _q1, _q2, offset) {
    const tail = c.slice(offset + m.length, offset + m.length + 120);
    const tailEnd = tail.search(/[\n;]/);
    const sameLine = tailEnd >= 0 ? tail.slice(0, tailEnd) : tail;
    if (/eitaa|whatsapp/.test(sameLine)) return m;
    n++;
    return m + " | 'eitaa' | 'whatsapp'";
  });
  return { out: out, n: n };
}

// ============================ BACKEND OPS ============================

function opSettingsShim() {
  const files = tsFiles(BE).filter(function (f) { const c = rd(f); return c && c.indexOf('OfficialBotsSettingsPatch') !== -1; });
  if (!files.length) { say('SKIP    be:settings-shim — هیچ فایلی OfficialBotsSettingsPatch ندارد'); return; }
  const EXTRA = ' & { rubika?: any; eitaa?: any; whatsapp?: any }';
  let doneType = false, doneIface = false, alreadyShimmed = false;
  for (const f of files) {
    const c = rd(f);
    if (c.indexOf('rubika?: any') !== -1) { alreadyShimmed = true; continue; }
    const tm = c.match(/(?:export\s+)?type\s+OfficialBotsSettingsPatch\s*=/);
    if (tm && !doneType) {
      const start = c.indexOf(tm[0]) + tm[0].length;
      let d = 0, end = -1;
      for (let i = start; i < c.length; i++) {
        const ch = c[i];
        if (ch === '{' || ch === '(' || ch === '[') d++;
        else if (ch === '}' || ch === ')' || ch === ']') { if (d > 0) d--; }
        else if (ch === ';' && d === 0) { end = i; break; }
      }
      if (end < 0) { say('MISS    be:settings-shim — پایان type یافت نشد (' + relOf(f, BE) + ')'); continue; }
      const rhs = c.slice(start, end).trim();
      const out = c.slice(0, start) + ' (' + rhs + ')' + EXTRA + ' ' + c.slice(end);
      wr(f, out); markFile(f);
      say('APPLIED be:settings-shim — type alias: OfficialBotsSettingsPatch = (' + rhs.slice(0, 60) + (rhs.length > 60 ? '…' : '') + ') & {rubika,eitaa,whatsapp}');
      doneType = true; continue;
    }
    const im = c.match(/(?:export\s+)?interface\s+OfficialBotsSettingsPatch\s*\{/);
    if (im && !doneIface) {
      const bi = c.indexOf(im[0]) + im[0].length;
      const end = depthClose(c, bi - 1);
      if (end < 0) { say('MISS    be:settings-shim — پایان interface یافت نشد'); continue; }
      const members = '\n  rubika?: any;\n  eitaa?: any;\n  whatsapp?: any;';
      wr(f, c.slice(0, end) + members + c.slice(end)); markFile(f);
      say('APPLIED be:settings-shim — interface: +rubika/eitaa/whatsapp (' + relOf(f, BE) + ')');
      doneIface = true; continue;
    }
  }
  if (!doneType && !doneIface) {
    if (alreadyShimmed) say('SKIP    be:settings-shim — قبلاً اعمال (rubika/eitaa/whatsapp موجود)');
    else say('MISS    be:settings-shim — تعریف type/interface یافت نشد (فقط استفاده‌ها) — به dump مراجعه کنید');
  }
}

function opExpandBe() {
  let files = 0, arrays = 0, unions = 0;
  for (const f of tsFiles(BE)) {
    const c = rd(f);
    const a = expandArrays(c);
    const u = expandArrays ? expandUnions(a.out) : { out: a.out, n: 0 };
    if (a.n + u.n > 0) {
      wr(f, u.out); markFile(f);
      files++; arrays += a.n; unions += u.n;
      say('  faz6: پلتفرم‌ها گسترش یافت — ' + relOf(f, BE) + ' (آرایه: ' + a.n + ', union: ' + u.n + ')');
    }
  }
  say(files > 0 ? 'APPLIED be:expand-platforms — ' + files + ' فایل، ' + arrays + ' آرایه، ' + unions + ' union' : 'SKIP    be:expand-platforms — چیزی برای گسترش نبود');
}

function opOfficialTypes() {
  const f = path.join(BE, 'src/modules/channels/official-bot.service.ts');
  const c = rd(f);
  if (!c) { say('MISS    be:official-types — فایل سرویس یافت نشد'); return; }
  const CANON = "type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika' | 'eitaa' | 'whatsapp';";
  const CANON2 = "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika' | 'eitaa' | 'whatsapp';";
  let out = c, added = [];
  if (/OfficialBotPlatform/.test(out) && !/type\s+OfficialBotPlatform\s*=/.test(out)) {
    out = insertAfterImports(out, '\n' + CANON + '\n'); added.push('OfficialBotPlatform(جدید)');
  } else if (/type\s+OfficialBotPlatform\s*=/.test(out) && !/rubika/.test(out.match(/type\s+OfficialBotPlatform\s*=[^;]*;/)[0])) {
    out = out.replace(/type\s+OfficialBotPlatform\s*=[^;]*;/, CANON); added.push('OfficialBotPlatform(گسترش)');
  }
  if (/OfficialWebhookPlatform/.test(out) && !/type\s+OfficialWebhookPlatform\s*=/.test(out)) {
    out = insertAfterImports(out, '\n' + CANON2 + '\n'); added.push('OfficialWebhookPlatform(جدید)');
  } else if (/type\s+OfficialWebhookPlatform\s*=/.test(out) && !/rubika/.test(out.match(/type\s+OfficialWebhookPlatform\s*=[^;]*;/)[0])) {
    out = out.replace(/type\s+OfficialWebhookPlatform\s*=[^;]*;/, CANON2); added.push('OfficialWebhookPlatform(گسترش)');
  }
  if (added.length) { wr(f, out); markFile(f); say('APPLIED be:official-types — ' + added.join(' + ')); }
  else say('SKIP    be:official-types — نوع‌ها موجود و کامل‌اند');
}

function opApiBase() {
  const f = path.join(BE, 'src/modules/channels/official-bot.service.ts');
  const c = rd(f);
  if (!c || c.indexOf('OFFICIAL_WEBHOOK_API_BASE') === -1) { say('MISS    be:api-base-map — OFFICIAL_WEBHOOK_API_BASE یافت نشد'); return; }
  const si = c.indexOf('OFFICIAL_WEBHOOK_API_BASE');
  const bi = c.indexOf('{', si);
  if (bi < 0) { say('MISS    be:api-base-map — آکولاد یافت نشد'); return; }
  const end = depthClose(c, bi);
  if (end < 0) { say('MISS    be:api-base-map — پایان آبجکت یافت نشد'); return; }
  const seg = c.slice(bi, end);
  const need = [];
  if (!/rubika\s*:/.test(seg)) need.push("  rubika: 'https://botapi.rubika.ir/v3/',");
  if (!/eitaa\s*:/.test(seg)) need.push("  eitaa: 'https://eitaayar.ir/api/',");
  if (!/whatsapp\s*:/.test(seg)) need.push("  whatsapp: 'https://graph.facebook.com/v19.0/',");
  if (!need.length) { say('SKIP    be:api-base-map — همهٔ کلیدها موجود'); return; }
  wr(f, c.slice(0, end) + '\n' + need.join('\n') + c.slice(end)); markFile(f);
  say('APPLIED be:api-base-map — ' + need.length + ' کلید (rubika/eitaa/whatsapp)');
}

function opServiceExtra() {
  const f = path.join(BE, 'src/modules/channels/official-bot.service.ts');
  const c = rd(f);
  if (!c) { say('MISS    be:service-extra — فایل یافت نشد'); return; }
  if (c.indexOf('processOfficialRubikaUpdate') !== -1) { say('SKIP    be:service-extra — قبلاً اعمال'); return; }
  const cm = c.match(/export\s+class\s+([A-Za-z0-9_$]*)/);
  const className = cm ? cm[1] : 'OfficialBotService';
  const M = [
    '  // ---- faz6: پشتیبانی رسمی روبیکا / ایتا / واتساپ (خودکفا و کم‌تأثیر) ----',
    '  private faz6Env(k: string): string {',
    '    const v = (process as any).env ? (process as any).env[k] : \'\';',
    '    return v ? String(v) : \'\';',
    '  }',
    "  private faz6RubikaBase(): string { return 'https://botapi.rubika.ir/v3/'; }",
    "  private faz6EitaaBase(): string { return 'https://eitaayar.ir/api/'; }",
    "  private faz6WhatsappBase(): string { return 'https://graph.facebook.com/v19.0/'; }",
    '  private async faz6HttpJson(url: string, payload: any): Promise<any> {',
    '    const f: any = (globalThis as any).fetch;',
    "    if (typeof f !== 'function') return { status: 0, ok: false, json: null, error: 'no-fetch' };",
    '    try {',
    "      const res = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });",
    '      const j = await res.json().catch(function () { return null; });',
    '      return { status: res.status, ok: res.ok, json: j };',
    '    } catch (err) {',
    "      return { status: 0, ok: false, json: null, error: err && err.message ? err.message : String(err) };",
    '    }',
    '  }',
    '  async faz6SendRubika(chatId: string, text: string): Promise<void> {',
    "    const token = this.faz6Env('RUBIKA_OFFICIAL_BOT_TOKEN');",
    '    if (!token || !chatId) return;',
    "    await this.faz6HttpJson(this.faz6RubikaBase() + token + '/sendMessage', { chat_id: chatId, text: text });",
    '  }',
    '  async faz6SendEitaa(chatId: string, text: string): Promise<void> {',
    "    const token = this.faz6Env('EITAA_OFFICIAL_BOT_TOKEN');",
    '    if (!token || !chatId) return;',
    "    await this.faz6HttpJson(this.faz6EitaaBase() + token + '/sendMessage', { chat_id: chatId, text: text });",
    '  }',
    '  async faz6SendWhatsapp(to: string, text: string): Promise<void> {',
    "    const pid = this.faz6Env('WHATSAPP_PHONE_NUMBER_ID');",
    "    const token = this.faz6Env('WHATSAPP_ACCESS_TOKEN');",
    '    if (!pid || !token || !to) return;',
    "    await this.faz6HttpJson(this.faz6WhatsappBase() + pid + '/messages?access_token=' + token, { messaging_product: 'whatsapp', to: to, type: 'text', text: { body: text } });",
    '  }',
    '  faz6ChatId(body: any): string {',
    '    try {',
    '      const u = body || {};',
    "      return String(u.chat_id || u.object_guid || (u.update && u.update.chat_id) || (u.object_data && u.object_data.object_guid) || '');",
    '    } catch (err) { void err; return \'\'; }',
    '  }',
    '  faz6TextOf(body: any): string {',
    '    try {',
    '      const u = body || {};',
    '      const cands = [',
    '        u.update && u.update.message && u.update.message.text,',
    '        u.object_data && u.object_data.text,',
    '        u.message && u.message.text,',
    '        u.text,',
    "        u.data && typeof u.data === 'string' ? u.data : ''",
    '      ];',
    "      return cands.filter(function (x: any) { return typeof x === 'string'; }).join(' ');",
    '    } catch (err) { void err; return \'\'; }',
    '  }',
    '  faz6ExtractCode(body: any): string {',
    '    const t = this.faz6TextOf(body);',
    '    const m = t.match(/([A-Za-z0-9_-]{6,64})/);',
    "    return m ? m[1] : '';",
    '  }',
    '  faz6WhatsappMessage(body: any): { from: string; text: string } {',
    '    try {',
    '      const entries = (body && body.entry) || [];',
    '      for (const en of entries) {',
    '        for (const ch of (en && en.changes) || []) {',
    '          const val = ch && ch.value;',
    '          const msgs = val && val.messages;',
    '          if (msgs && msgs.length) {',
    '            const m0 = msgs[0];',
    "            const text = (m0 && m0.text && m0.text.body) || '';",
    "            const from = (m0 && m0.from) || '';",
    '            return { from: String(from), text: String(text) };',
    '          }',
    '        }',
    '      }',
    '    } catch (err) { void err; }',
    "    return { from: '', text: '' };",
    '  }',
    '  async faz6CompleteBinding(platform: string, code: string, chatId: string, tenantId: string): Promise<boolean> {',
    '    const anyThis: any = this;',
    '    let names: string[] = [];',
    "    try { names = Object.getOwnPropertyNames(Object.getPrototypeOf(anyThis) || {}); } catch (err) { void err; names = []; }",
    '    const scored = names',
    "      .filter(function (n: string) { return typeof anyThis[n] === 'function'; })",
    '      .filter(function (n: string) { return /bind|connect|link|consume|activate/i.test(n); })',
    '      .sort(function (a: string, b: string) {',
    '        const score = function (s: string) { return /official|binding|code/i.test(s) ? 0 : 1; };',
    '        return score(a) - score(b);',
    '      });',
    '    const argsets: any[][] = [',
    '      [platform, code, chatId, tenantId],',
    '      [code, chatId, tenantId],',
    '      [code, chatId],',
    '      [code],',
    '      [platform, code]',
    '    ];',
    '    for (const nm of scored) {',
    '      const fn = anyThis[nm];',
    "      if (typeof fn !== 'function' || fn.length > 4) continue;",
    '      for (const args of argsets) {',
    '        if (fn.length > 0 && args.length !== fn.length) continue;',
    '        try {',
    '          await fn.apply(anyThis, args);',
    '          console.log(\'[postyar:faz6] binding via method:\', nm);',
    '          return true;',
    '        } catch (err) { void err; }',
    '      }',
    '    }',
    "    console.log('[postyar:faz6] no binding method matched; candidates:', JSON.stringify(scored));",
    '    return false;',
    '  }',
    '  async processOfficialRubikaUpdate(tenantId: string, body: unknown): Promise<void> {',
    '    const b: any = body as any;',
    '    const chatId = this.faz6ChatId(b);',
    '    const code = this.faz6ExtractCode(b);',
    '    if (!code) {',
    "      await this.faz6SendRubika(chatId, 'برای اتصال، کد اتصال را از داشبورد پست‌یار دریافت و ارسال کنید.');",
    '      return;',
    '    }',
    "    const ok = await this.faz6CompleteBinding('rubika', code, chatId, String(tenantId || ''));",
    "    await this.faz6SendRubika(chatId, ok ? 'اتصال با موفقیت انجام شد. به پست‌یار خوش آمدید.' : 'کد نامعتبر است یا منقضی شده است.');",
    '  }',
    '  async processOfficialEitaaUpdate(tenantId: string, body: unknown): Promise<void> {',
    '    const b: any = body as any;',
    '    const chatId = this.faz6ChatId(b);',
    '    const code = this.faz6ExtractCode(b);',
    '    if (!code) {',
    "      await this.faz6SendEitaa(chatId, 'برای اتصال، کد اتصال را از داشبورد پست‌یار دریافت و ارسال کنید.');",
    '      return;',
    '    }',
    "    const ok = await this.faz6CompleteBinding('eitaa', code, chatId, String(tenantId || ''));",
    "    await this.faz6SendEitaa(chatId, ok ? 'اتصال با موفقیت انجام شد. به پست‌یار خوش آمدید.' : 'کد نامعتبر است یا منقضی شده است.');",
    '  }',
    '  async processOfficialWhatsappUpdate(tenantId: string, body: unknown): Promise<void> {',
    '    const b: any = body as any;',
    '    const msg = this.faz6WhatsappMessage(b);',
    '    if (!msg.from) return;',
    "    const code = (msg.text.match(/([A-Za-z0-9_-]{6,64})/) || [])[1] || '';",
    '    if (!code) {',
    "      await this.faz6SendWhatsapp(msg.from, 'برای اتصال، کد اتصال را از داشبورد پست‌یار ارسال کنید.');",
    '      return;',
    '    }',
    "    const ok = await this.faz6CompleteBinding('whatsapp', code, msg.from, String(tenantId || ''));",
    "    await this.faz6SendWhatsapp(msg.from, ok ? 'اتصال با موفقیت انجام شد. به پست‌یار خوش آمدید.' : 'کد نامعتبر است یا منقضی شده است.');",
    '  }'
  ].join('\n');
  const out = classAppend(c, new RegExp('export\\s+class\\s+' + className + '\\b'), M, 'processOfficialRubikaUpdate');
  if (!out) { say('MISS    be:service-extra — کلاس ' + className + ' یافت نشد'); return; }
  wr(f, out); markFile(f);
  say('APPLIED be:service-extra — متدهای روبیکا/ایتا/واتساپ به کلاس ' + className + ' افزوده شد');
}

function opHandleBranches() {
  const f = path.join(BE, 'src/modules/channels/official-bot.service.ts');
  const c = rd(f);
  if (!c) { say('MISS    be:handle-branches — فایل یافت نشد'); return; }
  if (c.indexOf('this.processOfficialRubikaUpdate(') !== -1) { say('SKIP    be:handle-branches — قبلاً اعمال'); return; }
  const m = c.match(/(\w+)\s*===\s*['"]bale['"]/);
  if (!m) { say('MISS    be:handle-branches — شاخهٔ bale یافت نشد'); return; }
  const pvar = m[1];
  const idx = c.indexOf(m[0]);
  const pre = c.slice(Math.max(0, idx - 80), idx);
  if (/case\s*$/.test(pre.trim())) { say('MISS    be:handle-branches — ساختار switch/case است؛ نیازمند بررسی دستی (dump)'); return; }
  const em = enclosingMethod(c.slice(0, idx), idx);
  if (!em) { say('MISS    be:handle-branches — متد احاطه‌کننده یافت نشد'); return; }
  const params = em.m[2];
  const methodStart = em.idx;
  const methodBody = c.slice(methodStart, idx);
  let tenantExpr = '';
  const tM = methodBody.match(/(tenantId|tenant_id|tenantUUID)/);
  if (tM) tenantExpr = tM[1];
  if (!tenantExpr) {
    const pM = params.split(',').map(function (s) { return s.trim(); }).filter(function (p) { return /tenant/i.test(p); });
    if (pM.length) tenantExpr = pM[0].split(':')[0].trim();
  }
  const ps = params.split(',').map(function (s) { return s.trim(); }).filter(Boolean).map(function (p) { return p.split(':')[0].trim(); });
  const bP = ps.filter(function (p) { return /body|payload|update|dto/i.test(p); });
  const bodyExpr = bP.length ? bP[0] : '';
  if (!tenantExpr || !bodyExpr) {
    say('MISS    be:handle-branches — نام tenant/body شناسایی نشد (tenant="' + tenantExpr + '", body="' + bodyExpr + '") — dump را ببینید');
    return;
  }
  const openIdx = c.indexOf('{', idx);
  const end = depthClose(c, openIdx);
  if (end < 0) { say('MISS    be:handle-branches — پایان شاخهٔ bale یافت نشد'); return; }
  const insert =
    " else if (" + pvar + " === 'rubika') {\n" +
    '      await this.processOfficialRubikaUpdate(String((' + tenantExpr + ' as any) ?? \'\'), (' + bodyExpr + ' as any));\n' +
    "    } else if (" + pvar + " === 'eitaa') {\n" +
    '      await this.processOfficialEitaaUpdate(String((' + tenantExpr + ' as any) ?? \'\'), (' + bodyExpr + ' as any));\n' +
    "    } else if (" + pvar + " === 'whatsapp') {\n" +
    '      await this.processOfficialWhatsappUpdate(String((' + tenantExpr + ' as any) ?? \'\'), (' + bodyExpr + ' as any));\n' +
    '    }';
  wr(f, c.slice(0, end + 1) + insert + c.slice(end + 1)); markFile(f);
  say('APPLIED be:handle-branches — شاخه‌های rubika/eitaa/whatsapp (tenant=' + tenantExpr + ', body=' + bodyExpr + ')');
}

function opRegisterBranches() {
  const f = path.join(BE, 'src/modules/channels/official-bot.service.ts');
  const c = rd(f);
  if (!c) { say('MISS    be:register-branches — فایل یافت نشد'); return; }
  if (c.indexOf('updateBotEndpoints') !== -1) { say('SKIP    be:register-branches — قبلاً اعمال'); return; }
  const re = /async\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)\s*(?::\s*[^{;]+)?\{/g;
  let target = null, mm;
  while ((mm = re.exec(c)) !== null) {
    const openIdx = c.indexOf('{', mm.index + mm[0].length - 1);
    const end = depthClose(c, openIdx);
    if (end < 0) continue;
    const body = c.slice(mm.index, end);
    if (body.indexOf('setWebhook') !== -1 && body.indexOf('bale') !== -1) { target = { start: mm.index, open: openIdx, end: end, body: body, m: mm }; break; }
  }
  if (!target) { say('MISS    be:register-branches — متد ثبت وب‌هوک (شامل setWebhook + bale) یافت نشد'); return; }
  const pvm = target.body.match(/(\w+)\s*===\s*['"]bale['"]/);
  const pvar = pvm ? pvm[1] : null;
  if (!pvar) { say('MISS    be:register-branches — متغیر پلتفرم در متد ثبت یافت نشد'); return; }
  const B =
    '\n    // ---- faz6: ثبت وب‌هوک روبیکا / ایتا / واتساپ ----\n' +
    "    if (" + pvar + " === 'rubika') {\n" +
    "      const token = this.faz6Env('RUBIKA_OFFICIAL_BOT_TOKEN');\n" +
    "      const base = process.env.PUBLIC_BASE_URL || process.env.APP_URL || process.env.BASE_URL || process.env.PUBLIC_URL || '';\n" +
    '      if (token && base) {\n' +
    "        const url = String(base).replace(/\\/+$/, '') + '/webhooks/official/rubika';\n" +
    "        const r = await this.faz6HttpJson(this.faz6RubikaBase() + token + '/updateBotEndpoints', { url: url, type: 'IncomingUpdate' });\n" +
    "        console.log('[postyar:faz6] rubika webhook register:', JSON.stringify(r).slice(0, 300));\n" +
    '      }\n' +
    '    }\n' +
    "    if (" + pvar + " === 'eitaa') {\n" +
    "      const token = this.faz6Env('EITAA_OFFICIAL_BOT_TOKEN');\n" +
    "      const base = process.env.PUBLIC_BASE_URL || process.env.APP_URL || process.env.BASE_URL || process.env.PUBLIC_URL || '';\n" +
    '      if (token && base) {\n' +
    "        const url = String(base).replace(/\\/+$/, '') + '/webhooks/official/eitaa';\n" +
    "        const r = await this.faz6HttpJson(this.faz6EitaaBase() + token + '/setWebhook', { url: url });\n" +
    "        console.log('[postyar:faz6] eitaa webhook register:', JSON.stringify(r).slice(0, 300));\n" +
    '      }\n' +
    '    }\n' +
    "    if (" + pvar + " === 'whatsapp') {\n" +
    "      const base = process.env.PUBLIC_BASE_URL || process.env.APP_URL || process.env.BASE_URL || process.env.PUBLIC_URL || '';\n" +
    "      console.log('[postyar:faz6] whatsapp webhook: ثبت در پنل Meta انجام می‌شود. Callback:', String(base).replace(/\\/+$/, '') + '/webhooks/official/whatsapp');\n" +
    '    }';
  wr(f, c.slice(0, target.end) + B + c.slice(target.end)); markFile(f);
  say('APPLIED be:register-branches — متد ' + target.m[1] + ' (rubika=updateBotEndpoints، eitaa=setWebhook، whatsapp=راهنما)');
}

function opWebhookDropFix() {
  const candidates = [path.join(BE, 'src/modules/channels/bot.routes.ts')];
  try {
    for (const f of tsFiles(BE)) { if (candidates.indexOf(f) === -1 && /webhook/.test(rd(f) || '')) candidates.push(f); }
  } catch (e) { void e; }
  for (const f of candidates) {
    const c = rd(f);
    if (!c) continue;
    if (/\['telegram','bale','rubika','eitaa','whatsapp'\]\.includes\(/.test(c)) { say('SKIP    be:webhook-drop-fix — قبلاً اصلاح شده'); return; }
    const re = /if\s*\(\s*(\w+)\s*!==\s*(['"])telegram\2\s*&&\s*\1\s*!==\s*(['"])bale\3\s*\)\s*(return[^;\n]*;?)/;
    const m = c.match(re);
    if (!m) continue;
    const out = c.replace(re, function (mm, v, _q1, _q2, ret) {
      return "if (!['telegram','bale','rubika','eitaa','whatsapp'].includes(" + v + ")) " + ret;
    });
    wr(f, out); markFile(f);
    say('APPLIED be:webhook-drop-fix — به‌روزرسانی‌های روبیکا/ایتا/واتساپ دیگر نادیده گرفته نمی‌شوند (' + relOf(f, BE) + ')');
    return;
  }
  say('MISS    be:webhook-drop-fix — الگوی «platform !== telegram && platform !== bale» یافت نشد (شاید قبلاً اصلاح شده)');
}

function routerVarOf(c) {
  const m = c.match(/\b([A-Za-z_$][\w$]*)\s*\.\s*(get|post|put|delete|patch)\s*\(/);
  return m ? m[1] : null;
}
function middlewareOf(c) {
  const m = c.match(/\.\s*(?:get|post|put|delete|patch)\s*\(\s*['"][^'"]+['"]\s*,\s*([A-Za-z_$][\w$.]*)\s*,/);
  return m ? m[1] : null;
}
function insertBeforeFirstRoute(f, code, label) {
  const c = rd(f);
  if (!c) { say('MISS    ' + label + ' — فایل یافت نشد'); return false; }
  const v = routerVarOf(c);
  if (!v) { say('MISS    ' + label + ' — روتر یافت نشد'); return false; }
  const marker = label === 'be:routes-official-info' ? '/official/info' : code.slice(10, 40);
  if (c.indexOf(marker) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); return false; }
  const re = new RegExp('\\b' + v + '\\s*\\.\\s*(?:get|post|put|delete|patch)\\s*\\(');
  const m = c.match(re);
  if (!m) { say('MISS    ' + label + ' — اولین مسیر یافت نشد'); return false; }
  const at = c.indexOf(m[0]);
  const lineStart = c.lastIndexOf('\n', at) + 1;
  const mid = middlewareOf(c);
  const code2 = mid
    ? code.replace(/ROUTER\./g, v + '.').replace(/__MID__/g, mid)
    : code.replace(/ROUTER\./g, v + '.').replace(/, __MID__/g, '');
  wr(f, c.slice(0, lineStart) + code2 + '\n' + c.slice(lineStart)); markFile(f);
  say('APPLIED ' + label + ' — مسیر افزوده شد (روتر: ' + v + (mid ? ', middleware: ' + mid : ', بدون middleware یافت‌شده'));
  return true;
}

function opOfficialInfo() {
  const f = path.join(BE, 'src/modules/channels/bot.routes.ts');
  const code = [
    "// faz6: اطلاعات عمومی ربات‌های رسمی (بدون اطلاعات حساس)",
    "ROUTER.get('/official/info', __MID__, async (req: any, res: any) => {",
    '  res.send({ ok: true, data: {',
    "    rubika: { username: process.env.RUBIKA_OFFICIAL_BOT_USERNAME || '' },",
    "    eitaa: { username: process.env.EITAA_OFFICIAL_BOT_USERNAME || '' },",
    '    whatsapp: { connected: !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) },',
    '  } });',
    '});'
  ].join('\n');
  insertBeforeFirstRoute(f, code, 'be:routes-official-info');
}

function opAdminStatus() {
  const f = path.join(BE, 'src/modules/admin/admin.routes.ts');
  if (!rd(f)) {
    const alt = tsFiles(BE).filter(function (x) { return /admin\.routes\.ts$/.test(x); })[0];
    if (!alt) { say('MISS    be:admin-status — admin.routes.ts یافت نشد'); return; }
    return opAdminOn(alt);
  }
  return opAdminOn(f);
}
function opAdminOn(f) {
  const status = [
    '// faz6: وضعیت ربات‌های رسمی برای پنل ادمین',
    "ROUTER.get('/official-bots/status', __MID__, async (req: any, res: any) => {",
    '  void req;',
    '  const envMap: Record<string, string[]> = {',
    "    telegram: ['TELEGRAM_OFFICIAL_BOT_TOKEN'],",
    "    bale: ['BALE_OFFICIAL_BOT_TOKEN'],",
    "    rubika: ['RUBIKA_OFFICIAL_BOT_TOKEN', 'RUBIKA_OFFICIAL_BOT_USERNAME'],",
    "    eitaa: ['EITAA_OFFICIAL_BOT_TOKEN', 'EITAA_OFFICIAL_BOT_USERNAME'],",
    "    whatsapp: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN']",
    '  };',
    '  const platforms: Record<string, { configured: boolean; keys: string[] }> = {};',
    '  for (const p of Object.keys(envMap)) {',
    '    const keys = envMap[p];',
    '    platforms[p] = { configured: keys.every(function (k) { return !!process.env[k]; }), keys: keys };',
    '  }',
    '  res.send({ ok: true, data: { platforms: platforms } });',
    '});',
    '',
    '// faz6: دانلود افزونهٔ وردپرس (فقط اشتراک فعال)',
    "ROUTER.get('/wordpress-plugin/download', __MID__, async (req: any, res: any) => {",
    '  try {',
    "    const plan = String(((req as any).user && (req as any).user.plan) || ((req as any).tenant && (req as any).tenant.plan) || '').toLowerCase();",
    "    if (plan === 'free' || plan === 'none' || plan === 'expired' || plan === 'trial_ended') {",
    "      return res.status(403).send({ ok: false, message: 'دانلود افزونه تنها برای اشتراک فعال در دسترس است.' });",
    '    }',
    '    const candidates = [',
    "      pathMod.join(process.cwd(), 'src', 'assets', 'postyar-wordpress-plugin.php'),",
    "      pathMod.join(process.cwd(), 'dist', 'assets', 'postyar-wordpress-plugin.php')",
    '    ];',
    '    let found = \'\';',
    '    for (const p of candidates) { try { if (fsMod.existsSync(p)) { found = p; break; } } catch (err) { void err; } }',
    "    if (!found) { return res.status(404).send({ ok: false, message: 'فایل افزونه یافت نشد.' }); }",
    '    const buf = fsMod.readFileSync(found);',
    "    res.header('content-type', 'application/octet-stream');",
    "    res.header('content-disposition', 'attachment; filename=\"postyar-connect.php\"');",
    '    res.send(buf);',
    '  } catch (err) {',
    "    res.status(500).send({ ok: false, message: 'خطای داخلی در دانلود افزونه' });",
    '  }',
    '});'
  ].join('\n');
  const c = rd(f);
  if (!c) { say('MISS    be:admin-routes — فایل یافت نشد'); return; }
  if (c.indexOf('/official-bots/status') !== -1) { say('SKIP    be:admin-routes — قبلاً اعمال'); return; }
  const v = routerVarOf(c);
  if (!v) { say('MISS    be:admin-routes — روتر یافت نشد'); return; }
  const re = new RegExp('\\b' + v + '\\s*\\.\\s*(?:get|post|put|delete|patch)\\s*\\(');
  const m = c.match(re);
  if (!m) { say('MISS    be:admin-routes — اولین مسیر یافت نشد'); return; }
  const at = c.indexOf(m[0]);
  const lineStart = c.lastIndexOf('\n', at) + 1;
  const mid = middlewareOf(c);
  let code2 = mid
    ? status.replace(/ROUTER\./g, v + '.').replace(/__MID__/g, mid)
    : status.replace(/ROUTER\./g, v + '.').replace(/, __MID__/g, '');
  // ایمپورت fs/path در صورت نبود
  let cc = c;
  if (!/import\s+\*\s+as\s+fsMod|import\s+fs\s+from|const\s+fs\b.*require\(['"]fs['"]\)/.test(cc)) {
    cc = insertAfterImports(cc, "import * as fsMod from 'fs';");
  }
  if (!/import\s+\*\s+as\s+pathMod|import\s+\*\s+as\s+path\s+from|const\s+path\b.*require\(['"]path['"]\)/.test(cc)) {
    cc = insertAfterImports(cc, "import * as pathMod from 'path';");
  }
  // مختصات پس از درج ایمپورت‌ها ممکن است جابه‌جا شود — دوباره پیدا کن
  const m2 = cc.match(re);
  const at2 = m2 ? cc.indexOf(m2[0]) : at;
  const ls2 = cc.lastIndexOf('\n', at2) + 1;
  wr(f, cc.slice(0, ls2) + code2 + '\n' + cc.slice(ls2)); markFile(f);
  say('APPLIED be:admin-routes — status + download (روتر: ' + v + (mid ? ', middleware: ' + mid : '') + ')');
}

function opAssetCopy() {
  const src = path.join(ASSETS, 'postyar-wordpress-plugin.php');
  const dir = tsFiles(BE).length ? path.join(BE, 'src', 'assets') : path.join(BE, 'src', 'assets');
  const dst = path.join(dir, 'postyar-wordpress-plugin.php');
  try {
    wr(dst, fs.readFileSync(src, 'utf8'));
    markRel('be', relOf(dst, BE));
    say('APPLIED be:wp-plugin-asset — src/assets/postyar-wordpress-plugin.php');
  } catch (e) { void e; say('MISS    be:wp-plugin-asset — asset یافت نشد'); }
}

function opSettingsColumns() {
  const schemaFile = tsFiles(BE).filter(function (f) { const c = rd(f); return c && c.indexOf('official_bot_bindings') !== -1; })[0];
  if (!schemaFile) { say('MISS    be:settings-columns — فایل اسکیما یافت نشد'); return; }
  const c = rd(schemaFile);
  const nameM = c.match(/official_bots?_settings/);
  if (!nameM) { say('SKIP    be:settings-columns — جدول تنظیمات در اسکیما نیست'); return; }
  const tname = nameM[0];
  const si = c.indexOf(tname);
  const regionEnd = c.indexOf('});', si);
  const region = c.slice(si, regionEnd > 0 ? regionEnd : si + 3000);
  if (/rubika/i.test(region)) { say('SKIP    be:settings-columns — ستون‌های روبیکا موجود'); return; }
  // ستون‌های bale را پیدا کن و همتایان را بساز
  const lineRe = /(\w*[bB]ale\w*)\s*:\s*(\w+)\(\s*(['"])([^'"]+)\3\s*,\s*\{([^}]*)\}\)/g;
  let m, clones = [], lastEnd = -1, lastIndent = '    ';
  while ((m = lineRe.exec(region)) !== null) {
    lastEnd = si + m.index + m[0].length;
    const ls = region.lastIndexOf('\n', m.index) + 1;
    lastIndent = (region.slice(ls).match(/^[ \t]*/) || [''])[0];
    const camel = m[1];
    const qq = m[3];
    const mk = function (p) {
      const camelName = camel.replace(/[bB]ale/, function (x) { return x[0] === 'B' ? p[0].toUpperCase() + p.slice(1) : p; });
      const snake = m[4].replace(/bale/, p);
      return camelName + ': ' + m[2] + '(' + qq + snake + qq + ', {' + m[5] + '})';
    };
    clones.push(mk('rubika'), mk('eitaa'), mk('whatsapp'));
  }
  if (!clones.length) { say('MISS    be:settings-columns — ستون bale الگو یافت نشد'); return; }
  let insertAt = lastEnd;
  let insertText;
  if (c[lastEnd] === ',') {
    // ستون آخرِ اصلی کامای پایانی دارد: بعد از کاما درج می‌کنیم
    insertAt = lastEnd + 1;
    insertText = '\n' + lastIndent + clones.join(',\n' + lastIndent);
  } else {
    // ستون آخرِ اصلی کاما ندارد: کاما را قبل از درج به همان خط اضافه می‌کنیم
    insertText = ',\n' + lastIndent + clones.join(',\n' + lastIndent);
  }
  const out = c.slice(0, insertAt) + insertText + c.slice(insertAt);
  wr(schemaFile, out); markFile(schemaFile);
  // فهرست ستون‌ها برای ALTER
  const colsFile = process.env.FAZ6_COLUMNS || '';
  if (colsFile) {
    const lines = [];
    for (const cl of clones) {
      const sm = cl.match(/(\w+):\s*\w+\('([^']+)'/);
      if (sm) lines.push(tname + '|' + sm[2] + '|VARCHAR(255)');
    }
    fs.writeFileSync(colsFile, lines.join('\n'));
  }
  say('APPLIED be:settings-columns — ' + clones.length + ' ستون به جدول ' + tname + ' (drizzle) افزوده شد');
}

function opEmitTables() {
  const schemaFile = tsFiles(BE).filter(function (f) { const c = rd(f); return c && c.indexOf('official_bot_bindings') !== -1; })[0];
  if (!schemaFile) return;
  const c = rd(schemaFile);
  const re = /mysqlTable\(\s*(['"])([^'"]+)\1/g;
  const tables = [];
  let m;
  while ((m = re.exec(c)) !== null) {
    const blockEnd = c.indexOf('});', m.index);
    const seg = c.slice(m.index, blockEnd > 0 ? blockEnd : m.index + 4000);
    const em = seg.match(/platform\s*:\s*\w*[eE]num\(\s*['"]platform['"]\s*,\s*\[([^\]]*)\]/);
    if (em && /eitaa/.test(em[1])) tables.push(m[2]);
  }
  const tf = process.env.FAZ6_TABLES || '';
  if (tf) fs.writeFileSync(tf, tables.join('\n'));
  say(tables.length ? 'APPLIED be:emit-tables — جداول enum-گسترش‌یافته: ' + tables.join(', ') : 'MISS    be:emit-tables — جدولی با enum گسترش‌یافته یافت نشد');
}

opSettingsShim();
opExpandBe();
opOfficialTypes();
opApiBase();
opServiceExtra();
opHandleBranches();
opRegisterBranches();
opWebhookDropFix();
opOfficialInfo();
opAdminStatus();
opAssetCopy();
opSettingsColumns();
opEmitTables();

// ============================ FRONTEND OPS ============================
function wooFileFn() { return walk(FE).filter(function (f) { return /WooCommerce\.tsx$/.test(f); })[0] || null; }
function layoutFileFn() {
  const a = walk(FE).filter(function (f) { return /AdminLayout\.tsx$/.test(f); })[0];
  if (a) return a;
  return walk(FE).filter(function (f) { return /(^|\/)Layout\.tsx$/.test(f); })[0] || null;
}
function appFileFn() { return walk(FE).filter(function (f) { return /(^|\/)App\.tsx$/.test(f); })[0] || null; }
function relSpec(fromFile, dst) {
  if (!dst) return '';
  let s = path.relative(path.dirname(fromFile), dst).split(path.sep).join('/');
  if (!/^\.\.?\//.test(s)) s = './' + s;
  return s.replace(/\.tsx$/, '');
}

function finalize() {
  const ff = process.env.FAZ6_FILES || '';
  const of = process.env.FAZ6_OPS || '';
  if (ff) fs.writeFileSync(ff, FILES.join('\n') + '\n');
  if (of) fs.writeFileSync(of, OPS.join('\n') + '\n');
  say('--- faz6: پایان عملیات وصله — ' + FILES.length + ' فایل در لیست اعمال ---');
}

function opFeComponents() {
  const made = {};
  const cdir = path.join(FE, 'src', 'components');
  const jobs = [['RubikaConnectCard.tsx', 'RubikaConnectCard'], ['PluginDownloadCard.tsx', 'PluginDownloadCard'], ['OnboardingTour.tsx', 'OnboardingTour']];
  for (const j of jobs) {
    const dst = path.join(cdir, j[0]);
    try {
      wr(dst, fs.readFileSync(path.join(ASSETS, j[0]), 'utf8'));
      markRel('fe', relOf(dst, FE));
      made[j[1]] = dst;
      say('APPLIED fe:component — src/components/' + j[0]);
    } catch (err) { void err; say('MISS    fe:component — ' + j[0]); }
  }
  return made;
}

function opFePage() {
  const w = wooFileFn();
  const dir = w ? path.dirname(w) : path.join(FE, 'src', 'pages', 'admin');
  const dst = path.join(dir, 'OfficialBotsPage.tsx');
  try {
    wr(dst, fs.readFileSync(path.join(ASSETS, 'OfficialBotsPage.tsx'), 'utf8'));
    markRel('fe', relOf(dst, FE));
    say('APPLIED fe:official-bots-page — ' + relOf(dst, FE));
    return dst;
  } catch (err) { void err; say('MISS    fe:official-bots-page'); return null; }
}

function opFeRoute(obpPath) {
  const f = appFileFn();
  if (!f || !obpPath) { say('MISS    fe:app-route — App.tsx یا صفحهٔ جدید یافت نشد'); return; }
  const c0 = rd(f);
  if (!c0) { say('MISS    fe:app-route — App.tsx خوانده نشد'); return; }
  if (c0.indexOf('/admin/official-bots') !== -1) { say('SKIP    fe:app-route — قبلاً اعمال'); return; }
  // نسخهٔ react-router برای fallback
  let rr6 = true;
  try {
    const pkg = JSON.parse(rd(path.join(FE, 'package.json')) || '{}');
    const v = (pkg.dependencies && (pkg.dependencies['react-router-dom'] || pkg.dependencies['react-router'])) || '';
    rr6 = !/^["^~]?5\./.test(String(v));
  } catch (err) { void err; }
  const im = c0.match(/import\s+(\w+)\s+from\s+['"]([^'"]*WooCommerce[^'"]*)['"]\s*;/);
  const spec = relSpec(f, obpPath);
  let out = im
    ? c0.replace(im[0], im[0] + "\nimport OfficialBotsPage from '" + spec + "';")
    : insertAfterImports(c0, "import OfficialBotsPage from '" + spec + "';");
  let routeLineIdx = -1, routeLineSrc = '';
  if (im) {
    const alias = im[1];
    const lines = out.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('<' + alias) !== -1 && /Route\b/.test(lines[i])) { routeLineIdx = i; routeLineSrc = lines[i]; break; }
    }
  }
  if (routeLineIdx >= 0) {
    const alias = im[1];
    const mine = routeLineSrc
      .replace(/path\s*=\s*(["'])[^"']*\1/, 'path="/admin/official-bots"')
      .replace(new RegExp('\\b' + alias + '\\b', 'g'), 'OfficialBotsPage');
    const lines = out.split('\n');
    lines.splice(routeLineIdx + 1, 0, mine);
    out = lines.join('\n');
    say('  faz6: مسیر با شبیه‌سازی مسیر ووکامرس ثبت شد');
  } else {
    const lines = out.split('\n');
    let lastRoute = -1;
    for (let i = 0; i < lines.length; i++) { if (/<Route\b/.test(lines[i])) lastRoute = i; }
    if (lastRoute < 0) { say('MISS    fe:app-route — هیچ Route یافت نشد'); return; }
    const frag = rr6
      ? '<Route path="/admin/official-bots" element={<OfficialBotsPage />} />'
      : '<Route path="/admin/official-bots" component={OfficialBotsPage} />';
    lines.splice(lastRoute + 1, 0, '        ' + frag);
    out = lines.join('\n');
    say('  faz6: مسیر به‌صورت مستقل ثبت شد (react-router ' + (rr6 ? 'v6' : 'v5') + ')');
  }
  wr(f, out); markFile(f);
  say('APPLIED fe:app-route — /admin/official-bots در App.tsx ثبت شد');
}

function opFeSidebar() {
  const f = layoutFileFn();
  if (!f) { say('MISS    fe:sidebar-link — Layout یافت نشد'); return; }
  const c = rd(f);
  if (!c) { say('MISS    fe:sidebar-link — Layout خوانده نشد'); return; }
  if (c.indexOf('/admin/official-bots') !== -1) { say('SKIP    fe:sidebar-link — قبلاً اعمال'); return; }
  const lines = c.split('\n');
  let wi = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/WooCommerce|ووکامرس/.test(lines[i])) { wi = i; break; }
  }
  if (wi < 0) { say('MISS    fe:sidebar-link — آیتم ووکامرس یافت نشد'); return; }
  const line = lines[wi];
  if (/name\s*:|label\s*:|title\s*:/.test(line) && /path\s*:|to\s*:|href\s*:/.test(line)) {
    let mine = line.replace(/(['"])[^'"]*admin\/woocommerce[^'"]*\1/i, "'/admin/official-bots'");
    mine = mine.replace(/(['"])([^'"]*[\u0600-\u06FF][^'"]*)\1/, "'ربات‌های رسمی'");
    lines.splice(wi + 1, 0, mine);
    say('  faz6: آیتم منو با شبیه‌سازی ساختار داده‌ای افزوده شد');
  } else {
    const Comp = /NavLink/.test(c) ? 'NavLink' : (/(^|[^A-Za-z])Link\b/.test(c) ? 'Link' : 'a');
    const toAttr = Comp === 'a' ? 'href="/admin/official-bots"' : 'to="/admin/official-bots"';
    const cm2 = line.match(/className=\{?["']([^"']+)["']/);
    const cls = cm2 ? ' className="' + cm2[1] + '"' : '';
    lines.splice(wi + 1, 0, '        <' + Comp + ' ' + toAttr + cls + '><span>ربات‌های رسمی</span></' + Comp + '>');
    say('  faz6: آیتم منو به‌صورت JSX افزوده شد (' + Comp + ')');
  }
  wr(f, lines.join('\n')); markFile(f);
  say('APPLIED fe:sidebar-link — ' + relOf(f, FE));
}

function opFeChannels() {
  const targets = [];
  for (const f of tsFiles(FE)) {
    const c = rd(f);
    if (c && c.indexOf('rubika') !== -1 && c.indexOf('bale') !== -1 && c.indexOf('telegram') !== -1) targets.push(f);
  }
  if (!targets.length) { say('MISS    fe:channels-expand — فایل کانال‌ها (شامل rubika+bale+telegram) یافت نشد'); return null; }
  let primary = null;
  for (const f of targets) {
    const a = expandArrays(rd(f));
    if (a.n > 0) {
      wr(f, a.out); markFile(f);
      say('  faz6: آرایهٔ پلتفرم گسترش یافت — ' + relOf(f, FE));
      if (!primary || /channel/i.test(f)) primary = f;
    }
  }
  if (!primary) {
    primary = targets.filter(function (f) { return /channel/i.test(f); })[0] || targets[0];
    say('SKIP    fe:channels-expand — آرایهٔ قابل‌گسترش نبود؛ فایل مبنا: ' + relOf(primary, FE));
  } else {
    say('APPLIED fe:channels-expand');
  }
  return primary;
}

function mountAfterFirstContainer(f, comp, label, importSpec) {
  let c = rd(f);
  if (!c) { say('MISS    ' + label + ' — فایل خوانده نشد'); return false; }
  if (c.indexOf('<' + comp) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); return false; }
  if (!importSpec) { say('MISS    ' + label + ' — مسیر import نامشخص'); return false; }
  c = insertAfterImports(c, "import " + comp + " from '" + importSpec + "';");
  const dm = c.match(/export default function\s+([A-Za-z0-9_$]+)/);
  if (!dm) { say('MISS    ' + label + ' — export default یافت نشد'); return false; }
  const di = c.indexOf(dm[0]);
  const after = c.slice(di);
  const rm = after.match(/return\s*\(/);
  if (!rm) { say('MISS    ' + label + ' — return یافت نشد'); return false; }
  const ri = di + after.indexOf(rm[0]);
  const seg = c.slice(ri);
  const el = seg.match(/<div\b[^>]*>/);
  if (!el) { say('MISS    ' + label + ' — اولین div یافت نشد'); return false; }
  const ei = ri + seg.indexOf(el[0]) + el[0].length;
  wr(f, c.slice(0, ei) + '\n      <' + comp + ' />' + c.slice(ei));
  markFile(f);
  say('APPLIED ' + label + ' — ' + relOf(f, FE));
  return true;
}

(function runFrontend() {
  if (!FE || !fs.existsSync(FE)) {
    say('SKIP    fe:* — فرانت‌اند یافت نشد (FRONTEND_DIR خالی)');
    finalize();
    return;
  }
  const made = opFeComponents();
  const obp = opFePage();
  opFeRoute(obp);
  opFeSidebar();
  const ch = opFeChannels();
  if (ch) {
    mountAfterFirstContainer(ch, 'RubikaConnectCard', 'fe:rubika-card-mount', relSpec(ch, made['RubikaConnectCard']));
  }
  const woo = wooFileFn();
  if (woo) {
    mountAfterFirstContainer(woo, 'PluginDownloadCard', 'fe:plugin-card-mount', relSpec(woo, made['PluginDownloadCard']));
  }
  const lay = layoutFileFn();
  if (lay) {
    mountAfterFirstContainer(lay, 'OnboardingTour', 'fe:tour-mount', relSpec(lay, made['OnboardingTour']));
  }
  finalize();
})();
