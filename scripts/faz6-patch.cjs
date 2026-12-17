'use strict';
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const blocksDir = process.argv[3];
const assetsDir = process.argv[4];
const read = (f) => fs.readFileSync(f, 'utf8');
const rb = (n) => read(path.join(blocksDir, n)).replace(/\r/g, '').replace(/\n+$/, '');
const ra = (n) => read(path.join(assetsDir, n)).replace(/\r/g, '');

const FILES = {
  sys: 'app/src/modules/admin/system-settings.service.ts',
  obs: 'app/src/modules/channels/official-bot.service.ts',
  crt: 'app/src/modules/channels/channel.routes.ts',
  adr: 'app/src/modules/admin/admin.routes.ts',
  feadmin: 'frontend/src/pages/admin/AdminSettingsOfficialBots.tsx',
  woo: 'frontend/src/pages/dashboard/WooCommerce.tsx',
  lay: 'frontend/src/layouts/AdminLayout.tsx',
  chs: 'frontend/src/pages/dashboard/Channels.tsx',
};

function insertAfterImports(c, snippet) {
  const lines = c.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i++) { if (/^\s*import\s/.test(lines[i])) last = i; }
  lines.splice(last >= 0 ? last + 1 : 0, 0, snippet);
  return lines.join('\n');
}
function depthClose(c, openIdx) {
  let d = 0;
  for (let i = openIdx; i < c.length; i++) {
    if (c[i] === '{') d++;
    else if (c[i] === '}') { d--; if (d === 0) return i; }
  }
  return -1;
}
function routerVarOf(c) {
  const m = c.match(/\b([A-Za-z_$][\w$]*)\s*\.\s*(?:get|post|put|delete|patch)\s*\(/);
  return m ? m[1] : null;
}
function middlewareOf(c) {
  const m = c.match(/\.\s*(?:get|post|put|delete|patch)\s*\(\s*['"][^'"]+['"]\s*,\s*([A-Za-z_$][\w$.]*)\s*,/);
  return m ? m[1] : null;
}
function relImport(fromFile, toFile) {
  let s = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
  if (!/^\.\.?\//.test(s)) s = './' + s;
  return s.replace(/\.(tsx|ts)$/, '');
}
// mount: import + درج <Comp /> بعد از اولین <div> پس از return (منطق اثبات‌شدهٔ v6.1)
function feMount(src, targetPath, compName, assetName) {
  if (new RegExp('<' + compName + '\\b').test(src)) return { src: src, status: 'SKIP' };
  const importLine = "import " + compName + " from '" + relImport(targetPath, path.join('frontend/src/components', compName + '.tsx')) + "';";
  let c = insertAfterImports(src, importLine);
  const dm = c.match(/export default function\s+([A-Za-z0-9_$]+)/);
  if (!dm) return { error: 'export default function not found' };
  const di = c.indexOf(dm[0]);
  const after = c.slice(di);
  const rm = after.match(/return\s*\(/);
  if (!rm) return { error: 'return not found' };
  const ri = di + after.indexOf(rm[0]);
  const seg = c.slice(ri);
  const el = seg.match(/<div\b[^>]*>/);
  if (!el) return { error: 'first div not found' };
  const ei = ri + seg.indexOf(el[0]) + el[0].length;
  c = c.slice(0, ei) + '\n      <' + compName + ' />' + c.slice(ei);
  return { src: c, extraFile: { path: path.join('frontend/src/components', compName + '.tsx'), content: ra(assetName) + '\n' } };
}

const OPS = [
  // ---------- faz5: عملیات‌های اثبات‌شده (همه روی ساختار واقعی MATCH شدند) ----------
  { name: 'sys:platforms-const', file: FILES.sys, type: 'regex',
    re: /const OFFICIAL_BOT_SETTING_PLATFORMS = \[\s*'telegram'\s*,\s*'bale'\s*\] as const;/,
    replacement: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;",
    already: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;" },
  { name: 'sys:settings-shim', file: FILES.sys, type: 'settings-shim' },
  { name: 'sys:get-rubika', file: FILES.sys, type: 'find',
    find: "    bale: officialPlatformDto(stored, 'bale'),\n    webhookSecretSet: typeof stored.webhookSecretEnc === 'string' && (stored.webhookSecretEnc as string).length > 0,",
    replacement: "    bale: officialPlatformDto(stored, 'bale'),\n    rubika: officialPlatformDto(stored, 'rubika'),\n    webhookSecretSet: typeof stored.webhookSecretEnc === 'string' && (stored.webhookSecretEnc as string).length > 0,",
    already: "    rubika: officialPlatformDto(stored, 'rubika')," },
  { name: 'sys:env-token', file: FILES.sys, type: 'find',
    find: "const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
    replacement: "const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'bale' ? env.OFFICIAL_BOT_BALE_TOKEN : null;",
    already: "platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'bale' ? env.OFFICIAL_BOT_BALE_TOKEN : null;" },
  { name: 'sys:env-username', file: FILES.sys, type: 'find',
    find: "const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
    replacement: "const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'bale' ? env.OFFICIAL_BOT_BALE_USERNAME : null;",
    already: "platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'bale' ? env.OFFICIAL_BOT_BALE_USERNAME : null;" },
  { name: 'obs:platform-type', file: FILES.obs, type: 'find',
    find: "export type OfficialBotPlatform = 'telegram' | 'bale';\nconst SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale'];",
    replacement: "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';\nconst SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika'];",
    already: "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';" },
  { name: 'obs:err-message', file: FILES.obs, type: 'find',
    find: "throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی فقط برای تلگرام و بله در دسترس است.'));",
    replacement: "throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است.'));",
    already: "اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است." },
  { name: 'obs:rubika-extractor', file: FILES.obs, type: 'insert-before',
    anchor: 'export function extractCode(text: string): string | null {',
    block: 'rubika-extractor.block.ts', gap: '\n\n',
    already: 'export function extractRubikaUpdate' },
  { name: 'obs:rubika-handle-branch', file: FILES.obs, type: 'insert-before',
    anchor: '  const privateMessage = extractPrivateMessage(body);',
    block: 'rubika-handle-branch.block.ts', gap: '\n',
    already: 'const rubikaUpdate = extractRubikaUpdate(body);' },
  { name: 'obs:webhook-platform-type', file: FILES.obs, type: 'find',
    find: "type OfficialWebhookPlatform = 'telegram' | 'bale';",
    replacement: "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';",
    already: "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';" },
  { name: 'obs:register-rubika', file: FILES.obs, type: 'insert-after',
    anchor: "  const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;",
    block: 'rubika-register-branch.block.ts', gap: '\n',
    already: 'const rubikaWebhookUrl = base' },
  { name: 'obs:api-base-map', file: FILES.obs, type: 'insert-before-next-re',
    re: /Record<OfficialWebhookPlatform,\s*string>\s*=\s*\{/,
    insertion: "  rubika: 'https://botapi.rubika.ir',\n",
    already: "rubika: 'https://botapi.rubika.ir'" },
  { name: 'crt:bindings-enum', file: FILES.crt, type: 'find',
    find: "      platform: z.enum(['telegram', 'bale']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    replacement: "      platform: z.enum(['telegram', 'bale', 'rubika']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    already: "      platform: z.enum(['telegram', 'bale', 'rubika'])," },
  { name: 'adr:webhook-whitelist', file: FILES.adr, type: 'find',
    find: "    const platform = p === 'telegram' || p === 'bale' ? p : null;",
    replacement: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;",
    already: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;" },
  // ---------- ریشهٔ شکست faz5: بررسی SCOPED به بلاک جدول official_bot_bindings ----------
  { name: 'schema:bindings-enum', type: 'schema-bindings-scoped', dir: 'app/src' },
  // ---------- faz6: افزونهٔ وردپرس + مسیر دانلود ----------
  { name: 'be:wp-plugin-asset', type: 'write-asset', out: 'app/src/assets/postyar-wordpress-plugin.php', asset: 'postyar-wordpress-plugin.php' },
  { name: 'be:plugin-download-route', file: FILES.adr, type: 'insert-download-route' },
  // ---------- faz6: صفحهٔ ادمین (بازنویسی faz5 با روبیکا) + کارت‌ها ----------
  { name: 'fe:admin-page', file: FILES.feadmin, type: 'write', block: 'AdminSettingsOfficialBots.fe.tsx' },
  { name: 'fe:plugin-card', file: FILES.woo, type: 'fe-mount', comp: 'PluginDownloadCard', asset: 'PluginDownloadCard.tsx', skipRe: 'PluginDownloadCard' },
  { name: 'fe:tour', file: FILES.lay, type: 'fe-mount', comp: 'OnboardingTour', asset: 'OnboardingTour.tsx', skipRe: 'OnboardingTour|onboarding' },
  { name: 'fe:channels-card', file: FILES.chs, type: 'fe-mount', comp: 'OtherChannelsCard', asset: 'OtherChannelsCard.tsx', skipRe: 'OtherChannelsCard|eitaa' },
  { name: 'fe:rubika-card', file: FILES.chs, type: 'fe-mount', comp: 'RubikaConnectCard', asset: 'RubikaConnectCard.tsx', skipRe: 'rubika', optional: true },
];

const results = [];
const modified = new Map();
const written = new Map();

function getSrc(fp) { return modified.has(fp) ? modified.get(fp) : read(fp); }

for (const op of OPS) {
  try {
    if (op.type === 'schema-bindings-scoped') {
      const baseDir = path.join(root, op.dir);
      if (!fs.existsSync(baseDir)) { results.push({ name: op.name, status: 'FAIL', msg: 'dir missing: ' + baseDir }); continue; }
      const files = [];
      const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (/\.(ts|tsx)$/.test(e.name)) files.push(path.join(d, e.name)); } };
      walk(baseDir);
      let done = false;
      for (const f of files) {
        const c = getSrc(f);
        if (c.indexOf('official_bot_bindings') === -1) continue;
        const ti = c.indexOf("'official_bot_bindings'") !== -1 ? c.indexOf("'official_bot_bindings'") : c.indexOf('"official_bot_bindings"');
        if (ti === -1) continue;
        const blockEnd = c.indexOf('});', ti);
        if (blockEnd === -1) { results.push({ name: op.name, status: 'FAIL', msg: 'table block end not found in ' + path.relative(root, f) }); done = true; break; }
        const block = c.slice(ti, blockEnd);
        const em = block.match(/mysqlEnum\(\s*(['"])platform\1\s*,\s*\[([^\]]*)\]/);
        if (!em) { results.push({ name: op.name, status: 'FAIL', msg: 'platform enum not found in official_bot_bindings block (' + path.relative(root, f) + ')' }); done = true; break; }
        if (/rubika/.test(em[2])) { results.push({ name: op.name, status: 'SKIP', msg: 'enum already has rubika (' + path.relative(root, f) + ')' }); done = true; break; }
        const q = em[1];
        const items = em[2].split(',').map((s) => s.trim()).filter(Boolean);
        const itemsQ = items.every((s) => /^['"]/.test(s)) ? q : q;
        const items2 = items.map((s) => (/^['"].*['"]$/.test(s) ? s : itemsQ + s + itemsQ));
        const widened = "mysqlEnum(" + q + "platform" + q + ", [" + items2.join(', ') + ", " + q + "rubika" + q + "]";
        const absStart = ti + em.index;
        modified.set(f, c.slice(0, absStart) + widened + c.slice(absStart + em[0].length));
        results.push({ name: op.name, status: 'APPLIED', msg: path.relative(root, f) + ' → enum + rubika (scoped)' });
        done = true;
        break;
      }
      if (!done) results.push({ name: op.name, status: 'FAIL', msg: 'official_bot_bindings table not found under ' + op.dir });
      continue;
    }
    if (op.type === 'write-asset') {
      const fp = path.join(root, op.out);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      written.set(fp, ra(op.asset));
      results.push({ name: op.name, status: 'APPLIED', msg: op.out });
      continue;
    }
    if (op.type === 'settings-shim') {
      const fp = path.join(root, op.file);
      if (!fs.existsSync(fp)) { results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue; }
      const src = getSrc(fp);
      const im = src.match(/(?:export\s+)?interface\s+OfficialBotsSettingsPatch[^{;]*\{/);
      if (im) {
        const bi = src.indexOf(im[0]) + im[0].length - 1;
        const end = depthClose(src, bi);
        if (end === -1) { results.push({ name: op.name, status: 'FAIL', msg: 'interface block end not found' }); continue; }
        const block = src.slice(bi, end);
        if (/rubika/.test(block)) { results.push({ name: op.name, status: 'SKIP', msg: 'interface already has rubika' }); continue; }
        // کلون نوعِ عضو همتا (bale یا هر عضو دیگر) برای rubika
        let insertLine = null;
        const lines = block.split('\n');
        let anchorLine = -1;
        for (let i = 0; i < lines.length; i++) {
          if (/^\s*(?:readonly\s+)?bale\s*[?]?\s*:/.test(lines[i])) { anchorLine = i; break; }
        }
        if (anchorLine === -1) {
          for (let i = 0; i < lines.length; i++) {
            if (/^\s*(?:readonly\s+)?[A-Za-z_$][\w$]*\s*[?]?\s*:/.test(lines[i])) { anchorLine = i; break; }
          }
        }
        if (anchorLine >= 0) {
          const line = lines[anchorLine];
          const indent = (line.match(/^\s*/) || [''])[0];
          const colon = line.indexOf(':');
          // پایان عضو: اولین ';' در سطح عمق صفر بعد از ':'
          const blockFromColon = block.slice(block.indexOf(line) + colon);
          let d = 0, endIdx = -1;
          for (let i = 0; i < blockFromColon.length; i++) {
            const ch = blockFromColon[i];
            if (ch === '{' || ch === '(' || ch === '[') d++;
            else if (ch === '}' || ch === ')' || ch === ']') { if (d > 0) d--; }
            else if (ch === ';' && d === 0) { endIdx = i; break; }
          }
          const typeText = endIdx >= 0 ? blockFromColon.slice(1, endIdx).trim() : '';
          insertLine = indent + 'rubika?: ' + (typeText || 'any') + ';';
          lines.splice(anchorLine + 1, 0, insertLine);
          const newBlock = lines.join('\n');
          modified.set(fp, src.slice(0, bi) + newBlock + src.slice(end));
          results.push({ name: op.name, status: 'APPLIED', msg: 'interface +rubika?: ' + (typeText.slice(0, 40) || 'any') });
          continue;
        }
        results.push({ name: op.name, status: 'FAIL', msg: 'no member line found in interface' });
        continue;
      }
      const tm = src.match(/(?:export\s+)?type\s+OfficialBotsSettingsPatch\s*=/);
      if (tm) {
        const start = src.indexOf(tm[0]) + tm[0].length;
        let d = 0, end = -1;
        for (let i = start; i < src.length; i++) {
          const ch = src[i];
          if (ch === '{' || ch === '(' || ch === '[') d++;
          else if (ch === '}' || ch === ')' || ch === ']') { if (d > 0) d--; }
          else if (ch === ';' && d === 0) { end = i; break; }
        }
        if (end === -1) { results.push({ name: op.name, status: 'FAIL', msg: 'type alias end not found' }); continue; }
        if (/rubika/.test(src.slice(start, end))) { results.push({ name: op.name, status: 'SKIP', msg: 'type already has rubika' }); continue; }
        const rhs = src.slice(start, end).trim();
        const EXTRA = ' & { rubika?: any; eitaa?: any; whatsapp?: any }';
        modified.set(fp, src.slice(0, start) + ' (' + rhs + ')' + EXTRA + ' ' + src.slice(end));
        results.push({ name: op.name, status: 'APPLIED', msg: 'type alias & {rubika,eitaa,whatsapp}' });
        continue;
      }
      results.push({ name: op.name, status: 'FAIL', msg: 'OfficialBotsSettingsPatch definition (interface/type) not found' });
      continue;
    }
    if (op.type === 'insert-download-route') {
      const fp = path.join(root, op.file);
      if (!fs.existsSync(fp)) { results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue; }
      let src = getSrc(fp);
      if (src.indexOf('/wordpress-plugin/download') !== -1) { results.push({ name: op.name, status: 'SKIP', msg: 'route already present' }); continue; }
      const v = routerVarOf(src);
      if (!v) { results.push({ name: op.name, status: 'FAIL', msg: 'router variable not found' }); continue; }
      const route = [
        '// faz6: دانلود افزونهٔ وردپرس/ووکامرس (فقط اشتراک فعال)',
        "ROUTER.get('/wordpress-plugin/download', __MID__, async (req: any, res: any) => {",
        '  try {',
        "    const plan = String(((req as any).user && (req as any).user.plan) || ((req as any).tenant && (req as any).tenant.plan) || '').toLowerCase();",
        "    if (plan === 'free' || plan === 'none' || plan === 'expired' || plan === 'trial_ended') {",
        "      return res.status(403).json({ success: false, message: 'دانلود افزونه تنها برای اشتراک فعال در دسترس است.' });",
        '    }',
        '    const candidates = [',
        "      pathMod.join(process.cwd(), 'src', 'assets', 'postyar-wordpress-plugin.php'),",
        "      pathMod.join(process.cwd(), 'dist', 'assets', 'postyar-wordpress-plugin.php'),",
        "      pathMod.join(process.cwd(), 'assets', 'postyar-wordpress-plugin.php')",
        '    ];',
        "    let found = '';",
        "    for (const p of candidates) { try { if (fsMod.existsSync(p)) { found = p; break; } } catch (err) { void err; } }",
        "    if (!found) { return res.status(404).json({ success: false, message: 'فایل افزونه یافت نشد.' }); }",
        '    const buf = fsMod.readFileSync(found);',
        "    res.header('content-type', 'application/octet-stream');",
        '    res.header(\'content-disposition\', \'attachment; filename="postyar-connect.php"\');',
        '    res.send(buf);',
        '  } catch (err) {',
        '    void err;',
        "    res.status(500).json({ success: false, message: 'خطای داخلی در دانلود افزونه' });",
        '  }',
        '});'
      ].join('\n');
      const re = new RegExp('\\b' + v + '\\s*\\.\\s*(?:get|post|put|delete|patch)\\s*\\(');
      const mid = middlewareOf(src);
      const code2 = (mid ? route.replace(/ROUTER\./g, v + '.').replace(/__MID__/g, mid) : route.replace(/ROUTER\./g, v + '.').replace(/__MID__, /g, ''));
      let cc = src;
      if (!/import\s+\*\s+as\s+fsMod|import\s+fs\s+from/.test(cc)) cc = insertAfterImports(cc, "import * as fsMod from 'fs';");
      if (!/import\s+\*\s+as\s+pathMod|import\s+\*\s+as\s+path\s+from/.test(cc)) cc = insertAfterImports(cc, "import * as pathMod from 'path';");
      const m2 = cc.match(re);
      if (!m2) { results.push({ name: op.name, status: 'FAIL', msg: 'first route not found' }); continue; }
      const at2 = cc.indexOf(m2[0]);
      const ls2 = cc.lastIndexOf('\n', at2) + 1;
      modified.set(fp, cc.slice(0, ls2) + code2 + '\n' + cc.slice(ls2));
      results.push({ name: op.name, status: 'APPLIED', msg: 'download route (router: ' + v + (mid ? ', middleware: ' + mid : '') + ')' });
      continue;
    }
    if (op.type === 'fe-mount') {
      const fp = path.join(root, op.file);
      if (!fs.existsSync(fp)) {
        if (op.optional) { results.push({ name: op.name, status: 'SKIP', msg: 'target file missing' }); continue; }
        results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue;
      }
      const src = getSrc(fp);
      if (new RegExp(op.skipRe, 'i').test(src)) { results.push({ name: op.name, status: 'SKIP', msg: 'target already covers it (skipRe: ' + op.skipRe + ')' }); continue; }
      const r = feMount(src, op.file, op.comp, op.asset);
      if (r.error) {
        if (op.optional) { results.push({ name: op.name, status: 'SKIP', msg: r.error }); continue; }
        results.push({ name: op.name, status: 'FAIL', msg: r.error }); continue;
      }
      modified.set(fp, r.src);
      if (r.extraFile) written.set(path.join(root, r.extraFile.path), r.extraFile.content);
      results.push({ name: op.name, status: 'APPLIED', msg: op.comp + ' mounted' });
      continue;
    }
    // ---------- انواع faz5 ----------
    const fp = path.join(root, op.file);
    if (!fs.existsSync(fp)) { results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue; }
    const src = getSrc(fp);
    let next = src;
    if (op.type === 'write') {
      next = rb(op.block) + '\n';
      results.push({ name: op.name, status: 'APPLIED' });
    } else if (op.type === 'find') {
      if (src.indexOf(op.find) !== -1) {
        next = src.split(op.find).join(op.replacement);
        results.push({ name: op.name, status: 'APPLIED' });
      } else if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        results.push({ name: op.name, status: 'FAIL', msg: 'anchor not found' });
      }
    } else if (op.type === 'regex') {
      if (op.re.test(src)) {
        next = src.replace(op.re, op.replacement);
        results.push({ name: op.name, status: 'APPLIED' });
      } else if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        results.push({ name: op.name, status: 'FAIL', msg: 'regex anchor not found' });
      }
    } else if (op.type === 'insert-before-next-re') {
      if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        const m = op.re.exec(src);
        if (!m) {
          results.push({ name: op.name, status: 'FAIL', msg: 'Record<OfficialWebhookPlatform, string> map not found' });
        } else {
          const closeIdx = src.indexOf('};', m.index);
          if (closeIdx === -1) results.push({ name: op.name, status: 'FAIL', msg: 'closing }; not found after map' });
          else {
            next = src.slice(0, closeIdx) + op.insertion + src.slice(closeIdx);
            results.push({ name: op.name, status: 'APPLIED' });
          }
        }
      }
    } else if (op.type === 'insert-before' || op.type === 'insert-after') {
      const blockText = rb(op.block);
      if (src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        const c = src.split(op.anchor).length - 1;
        if (c !== 1) { results.push({ name: op.name, status: 'FAIL', msg: 'anchor count=' + c }); }
        else {
          next = op.type === 'insert-before'
            ? src.replace(op.anchor, blockText + op.gap + op.anchor)
            : src.replace(op.anchor, op.anchor + op.gap + blockText);
          results.push({ name: op.name, status: 'APPLIED' });
        }
      }
    } else {
      results.push({ name: op.name, status: 'FAIL', msg: 'unknown op type ' + op.type });
    }
    if (next !== src) modified.set(fp, next);
  } catch (e) {
    results.push({ name: op.name, status: 'FAIL', msg: String((e && e.message) || e) });
  }
}

const failed = results.filter((r) => r.status === 'FAIL');
for (const r of results) {
  console.log(r.status.padEnd(7) + ' ' + r.name + (r.msg ? ' — ' + r.msg : ''));
}
if (failed.length) {
  console.log('PATCH ABORTED — هیچ فایلی نوشته نشد (' + failed.length + ' fail)');
  process.exit(1);
}
for (const [fp, content] of modified) { fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, content); }
for (const [fp, content] of written) { fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, content); }
console.log('PATCHED: ' + (modified.size + written.size) + ' file(s) at ' + root);
