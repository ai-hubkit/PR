'use strict';
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const blocksDir = process.argv[3];
const read = (f) => fs.readFileSync(f, 'utf8');
const rb = (n) => read(path.join(blocksDir, n)).replace(/\r/g, '').replace(/\n+$/, '');

const FILES = {
  sys: 'app/src/modules/admin/system-settings.service.ts',
  obs: 'app/src/modules/channels/official-bot.service.ts',
  crt: 'app/src/modules/channels/channel.routes.ts',
  adr: 'app/src/modules/admin/admin.routes.ts',
  fe: 'frontend/src/pages/admin/AdminSettingsOfficialBots.tsx',
};

const OPS = [
  { name: 'sys:platforms-const', file: FILES.sys, type: 'regex',
    re: /const OFFICIAL_BOT_SETTING_PLATFORMS = \[\s*'telegram'\s*,\s*'bale'\s*\] as const;/,
    replacement: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;",
    already: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;" },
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
  { name: 'crt:bindings-enum', file: FILES.crt, type: 'find',
    find: "      platform: z.enum(['telegram', 'bale']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    replacement: "      platform: z.enum(['telegram', 'bale', 'rubika']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    already: "      platform: z.enum(['telegram', 'bale', 'rubika'])," },
  { name: 'adr:webhook-whitelist', file: FILES.adr, type: 'find',
    find: "    const platform = p === 'telegram' || p === 'bale' ? p : null;",
    replacement: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;",
    already: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;" },
  { name: 'schema:bindings-enum', file: null, type: 'glob-bindings-enum', dir: 'app/src',
    already: "mysqlEnum('platform', ['telegram', 'bale', 'rubika']" },
  { name: 'obs:api-base-map', file: FILES.obs, type: 'insert-before-next-re',
    re: /Record<OfficialWebhookPlatform,\s*string>\s*=\s*\{/,
    insertion: "  rubika: 'https://botapi.rubika.ir',\n",
    already: "rubika: 'https://botapi.rubika.ir'" },
  { name: 'fe:admin-page', file: FILES.fe, type: 'write', block: 'AdminSettingsOfficialBots.fe.tsx' },
];

const results = [];
const modified = new Map();
for (const op of OPS) {
  if (op.type === 'glob-bindings-enum') {
    const baseDir = path.join(root, op.dir);
    if (!fs.existsSync(baseDir)) { results.push({ name: op.name, status: 'FAIL', msg: 'dir missing: ' + baseDir }); continue; }
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (/\.(ts|tsx)$/.test(e.name)) files.push(path.join(d, e.name)); } };
    walk(baseDir);
    const reEnum = /mysqlEnum\((['"])platform\1,\s*\[\s*(['"])telegram\2,\s*\2bale\2\s*\]/;
    let touched = 0, already = 0; const names = [];
    for (const f of files) {
      const c = modified.has(f) ? modified.get(f) : read(f);
      if (op.already && c.indexOf(op.already) !== -1) { already++; continue; }
      if (reEnum.test(c)) {
        modified.set(f, c.replace(reEnum, (m, q1, q2) => 'mysqlEnum(' + q1 + 'platform' + q1 + ', [' + q2 + 'telegram' + q2 + ', ' + q2 + 'bale' + q2 + ', ' + q2 + 'rubika' + q2 + ']'));
        touched++; names.push(path.relative(root, f));
      }
    }
    if (touched === 0 && already === 0) results.push({ name: op.name, status: 'FAIL', msg: 'ENUM pattern not found in ' + files.length + ' file(s) under ' + op.dir });
    else results.push({ name: op.name, status: 'APPLIED', msg: touched + ' file(s)' + (already ? ' (' + already + ' already)' : '') + (names.length ? ': ' + names.join(', ') : '') });
    continue;
  }
  const fp = path.join(root, op.file);
  if (!fs.existsSync(fp)) { results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue; }
  let src = modified.has(fp) ? modified.get(fp) : read(fp);
  let next = src;
  try {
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
      if (src.indexOf(blockText.split('\n')[0]) !== -1 && src.indexOf(op.already) !== -1) {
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
    }
  } catch (e) {
    results.push({ name: op.name, status: 'FAIL', msg: String((e && e.message) || e) });
  }
  if (next !== src) modified.set(fp, next);
}

const failed = results.filter((r) => r.status === 'FAIL');
for (const r of results) {
  console.log(r.status.padEnd(7) + ' ' + r.name + (r.msg ? ' — ' + r.msg : ''));
}
if (failed.length) {
  console.log('PATCH ABORTED — هیچ فایلی نوشته نشد (' + failed.length + ' fail)');
  process.exit(1);
}
for (const [fp, content] of modified) fs.writeFileSync(fp, content);
console.log('PATCHED: ' + modified.size + ' file(s) at ' + root);
