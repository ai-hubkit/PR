<?php
/**
 * POSTYAR temporary read-only source bridge.
 * Install as: /home/postyarh/public_html/postyar-read-bridge.php
 * Remove immediately after the review is complete.
 */
declare(strict_types=1);

const BRIDGE_TOKEN = 't2JENKW1C6av4RSOSVsyujpi0gBEGxqycsV6tGoHWFfIBjQk';
const PROJECT_ROOT = '/home/postyarh/postelrobbal';
const MAX_FILE_BYTES = 524288; // 512 KiB
const MAX_LIST_ITEMS = 300;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('Content-Security-Policy: default-src \'none\'; frame-ancestors \'none\'');

function respond(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    respond(405, ['error' => 'method_not_allowed']);
}

$provided = (string)($_GET['key'] ?? '');
if ($provided === '' || !hash_equals(BRIDGE_TOKEN, $provided)) {
    respond(404, ['error' => 'not_found']);
}

$allowedRoots = [
    'app/src',
    'frontend/src',
    'database/migrations',
    'workers',
    'scheduler',
    'api',
    'scripts',
];
$allowedRootFiles = [
    'app/package.json', 'app/package-lock.json', 'app/tsconfig.json', 'app/tsconfig.build.json',
    'frontend/package.json', 'frontend/package-lock.json', 'frontend/tsconfig.json', 'frontend/vite.config.ts',
    'api/package.json', 'api/package-lock.json', 'api/app.js',
    'README.md', 'CHANGELOG.md', 'package.json',
];
$allowedExtensions = ['php','js','cjs','mjs','ts','tsx','jsx','json','sql','md','txt','yml','yaml','toml','sh','css','html'];
$blockedNames = [
    '.env', '.env.local', '.env.production', '.git', 'node_modules', '.frontend-deps',
    'dist', 'build', 'coverage', 'logs', 'private', 'run', 'uploads', 'storage',
    'secrets', 'certs', 'certificates', 'keys', 'tmp', 'cache',
];

$action = (string)($_GET['action'] ?? '');
$relative = trim((string)($_GET['path'] ?? ''), '/');
if (str_contains($relative, "\0") || str_contains($relative, '\\')) respond(400, ['error' => 'invalid_path']);
$parts = $relative === '' ? [] : explode('/', $relative);
foreach ($parts as $part) {
    if ($part === '' || $part === '.' || $part === '..' || in_array(strtolower($part), $blockedNames, true)) {
        respond(403, ['error' => 'path_not_allowed']);
    }
}

function pathAllowed(string $rel, array $roots, array $rootFiles): bool {
    if ($rel === '') return true;
    if (in_array($rel, $rootFiles, true)) return true;
    foreach ($roots as $root) {
        if ($rel === $root || str_starts_with($rel, $root . '/')) return true;
    }
    return false;
}

// Permit listing only ancestor directories needed to navigate to an allowlisted root.
// This does not permit reading files or listing unrelated sibling directories.
function directoryTraversalAllowed(string $rel, array $roots): bool {
    if ($rel === '') return true;
    foreach ($roots as $root) {
        if ($rel === $root || str_starts_with($root, $rel . '/')) return true;
    }
    return false;
}

if (!pathAllowed($relative, $allowedRoots, $allowedRootFiles) && !directoryTraversalAllowed($relative, $allowedRoots)) {
    respond(403, ['error' => 'path_not_allowed']);
}

$base = realpath(PROJECT_ROOT);
if ($base === false || !is_dir($base)) respond(500, ['error' => 'bridge_root_unavailable']);
$target = $base . ($relative === '' ? '' : DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relative));

// Reject symlinks in every requested path component, including the final file.
$cursor = $base;
foreach ($parts as $part) {
    $cursor .= DIRECTORY_SEPARATOR . $part;
    if (is_link($cursor)) respond(403, ['error' => 'symlink_not_allowed']);
}
$resolved = realpath($target);
if ($resolved === false || !($resolved === $base || str_starts_with($resolved, $base . DIRECTORY_SEPARATOR))) {
    respond(404, ['error' => 'not_found']);
}

if ($action === 'list') {
    if (!is_dir($resolved)) respond(400, ['error' => 'not_a_directory']);
    $items = [];
    $entries = @scandir($resolved);
    if ($entries === false) respond(403, ['error' => 'directory_unreadable']);
    foreach ($entries as $name) {
        if ($name === '.' || $name === '..' || in_array(strtolower($name), $blockedNames, true) || str_starts_with($name, '.')) continue;
        $childRel = ($relative === '' ? '' : $relative . '/') . $name;
        $child = $resolved . DIRECTORY_SEPARATOR . $name;
        if (is_link($child)) continue;
        $isDir = is_dir($child);
        if ($isDir) {
            if (!directoryTraversalAllowed($childRel, $allowedRoots)) continue;
        } else {
            if (!pathAllowed($childRel, $allowedRoots, $allowedRootFiles)) continue;
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            if (!in_array($ext, $allowedExtensions, true)) continue;
        }
        $items[] = ['name' => $name, 'path' => $childRel, 'type' => $isDir ? 'directory' : 'file', 'size' => $isDir ? null : (int)filesize($child)];
        if (count($items) >= MAX_LIST_ITEMS) break;
    }
    respond(200, ['path' => $relative, 'items' => $items, 'truncated' => count($items) >= MAX_LIST_ITEMS]);
}

if ($action === 'read') {
    if (!is_file($resolved) || !is_readable($resolved)) respond(404, ['error' => 'not_found']);
    $ext = strtolower(pathinfo($resolved, PATHINFO_EXTENSION));
    if (!in_array($ext, $allowedExtensions, true)) respond(403, ['error' => 'file_type_not_allowed']);
    $size = filesize($resolved);
    if ($size === false || $size > MAX_FILE_BYTES) respond(413, ['error' => 'file_too_large', 'max_bytes' => MAX_FILE_BYTES]);
    $content = file_get_contents($resolved);
    if ($content === false) respond(403, ['error' => 'file_unreadable']);
    respond(200, ['path' => $relative, 'size' => $size, 'sha256' => hash('sha256', $content), 'content' => $content]);
}

respond(400, ['error' => 'invalid_action', 'supported_actions' => ['list', 'read']]);
