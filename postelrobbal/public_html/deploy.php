<?php
/**
 * Postyar Deployment Bridge v1 (one-way: GitHub branch -> host).
 *
 * SECURITY MODEL
 *  - No shell/exec/system calls: nothing arbitrary can run.
 *  - Only files listed in the repo manifest (deploy-manifest.json) are synced,
 *    and only under public_html/ or postelrobbal/.
 *  - Access requires a token stored OUTSIDE the web root (/home/USER/.deploy-token).
 *  - Every run is logged to /home/USER/.deploy-bridge.log (outside web root).
 *  - When the remediation program is finished, DELETE this file and the token file.
 *
 * TOKEN FILE FORMAT (/home/postyarh/.deploy-token, permissions 600):
 *    line 1: your long random secret (required)
 *    line 2: GitHub token (optional; only needed if the repo is private)
 *
 * USAGE
 *    .../deploy.php?mode=status&token=SECRET
 *    .../deploy.php?token=SECRET                          (deploys main)
 *    .../deploy.php?token=SECRET&branch=staging/phase-1-security
 */

error_reporting(0);
header('X-Content-Type-Options: nosniff');

$REPO_OWNER = 'postyarhub';
$REPO_NAME  = 'PostyarHub-Full';
$DEFAULT_BRANCH = 'main';
$ALLOWED_BRANCHES = array(
    'main',
    'staging/phase-1-security',
    'staging/phase-2-quality',
    'staging/phase-3-perf-seo',
    'staging/phase-4-ops',
);
$MANIFEST_PATH   = 'deploy-manifest.json';
$MAX_FILE_BYTES  = 5242880; // 5 MB per file
$HOME_DIR        = dirname(__DIR__);                 // /home/postyarh (outside web root)
$TOKEN_FILE      = $HOME_DIR . '/.deploy-token';
$BACKUP_DIR      = $HOME_DIR . '/.deploy-backups';
$LOG_FILE        = $HOME_DIR . '/.deploy-bridge.log';
$MIN_INTERVAL    = 20;                               // seconds between deploy runs

function respond($payload, $code) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}
function fail($payload, $code) { $payload['ok'] = false; respond($payload, $code); }

function http_get($url, $ghToken) {
    $ch = curl_init($url);
    $headers = array('User-Agent: postyar-deploy-bridge/1');
    if ($ghToken !== '') { $headers[] = 'Authorization: Bearer ' . $ghToken; }
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS      => 3,
        CURLOPT_TIMEOUT        => 45,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_HTTPHEADER     => $headers,
    ));
    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err  = curl_error($ch);
    curl_close($ch);
    if ($body === false) { $body = ''; }
    return array($code, (string)$body, $err);
}

function safe_rel_path($rel) {
    if (!is_string($rel) || $rel === '') return false;
    if (strlen($rel) > 200) return false;
    if (strpos($rel, '..') !== false) return false;
    if (strpos($rel, '\\') !== false) return false;
    $inWeb = (strpos($rel, 'public_html/') === 0);
    $inApp = (strpos($rel, 'postelrobbal/') === 0);
    if (!$inWeb && !$inApp) return false;
    if (substr($rel, -1) === '/') return false;
    return true;
}

function encode_segments($rel) {
    $parts = explode('/', $rel);
    foreach ($parts as $i => $p) { $parts[$i] = rawurlencode($p); }
    return implode('/', $parts);
}

function append_log($logFile, $entry) {
    $line = json_encode($entry, JSON_UNESCAPED_UNICODE) . "\n";
    @file_put_contents($logFile, $line, FILE_APPEND | LOCK_EX);
}

/* ---------- token gate ---------- */
$given = isset($_GET['token']) ? (string)$_GET['token'] : '';
if ($given === '') fail(array('error' => 'forbidden'), 403);
if (!is_file($TOKEN_FILE) || !is_readable($TOKEN_FILE)) fail(array('error' => 'token file missing on host'), 500);
$rawLines = file($TOKEN_FILE, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
$lines = array();
foreach ($rawLines as $l) { $l = trim($l); if ($l !== '') { $lines[] = $l; } }
$access  = isset($lines[0]) ? $lines[0] : '';
$ghToken = isset($lines[1]) ? $lines[1] : '';
if ($access === '' || !hash_equals($access, $given)) fail(array('error' => 'forbidden'), 403);

$mode   = isset($_GET['mode']) ? (string)$_GET['mode'] : 'deploy';
$branch = isset($_GET['branch']) ? (string)$_GET['branch'] : $DEFAULT_BRANCH;
if (!in_array($branch, $ALLOWED_BRANCHES, true)) fail(array('error' => 'branch not allowed', 'branch' => $branch), 400);
$rawBase = 'https://raw.githubusercontent.com/' . $REPO_OWNER . '/' . $REPO_NAME . '/refs/heads/' . $branch . '/';

/* ---------- status mode ---------- */
if ($mode === 'status') {
    list($mcode, , $merr) = http_get($rawBase . $MANIFEST_PATH, $ghToken);
    $ht = $HOME_DIR . '/public_html/.htaccess';
    $df = @disk_free_space($HOME_DIR);
    respond(array(
        'ok' => true,
        'mode' => 'status',
        'php' => PHP_VERSION,
        'curl_ext' => extension_loaded('curl'),
        'github_token_present' => ($ghToken !== ''),
        'default_branch' => $DEFAULT_BRANCH,
        'manifest_http' => $mcode,
        'manifest_err' => ($merr === '' ? null : $merr),
        'htaccess_md5' => (is_file($ht) ? md5_file($ht) : null),
        'writable_home' => is_writable($HOME_DIR),
        'disk_free_mb' => ($df ? (int)($df / 1048576) : null),
        'bridge_version' => '1.0.0',
    ), 200);
}

if ($mode !== 'deploy') fail(array('error' => 'unknown mode'), 400);

/* ---------- simple rate guard ---------- */
$guard = $HOME_DIR . '/.deploy-bridge.last';
$now = time();
if (is_file($guard)) {
    $last = (int)file_get_contents($guard);
    if ($now - $last < $MIN_INTERVAL) fail(array('error' => 'too soon, wait ' . ($MIN_INTERVAL - ($now - $last)) . 's'), 429);
}
@file_put_contents($guard, (string)$now);

/* ---------- fetch manifest ---------- */
list($mcode, $mbody, $merr) = http_get($rawBase . $MANIFEST_PATH, $ghToken);
if ($mcode !== 200) fail(array('error' => 'manifest fetch failed', 'http' => $mcode, 'curl_err' => $merr), 502);
$manifest = json_decode($mbody, true);
if (!is_array($manifest)) fail(array('error' => 'manifest is not valid json'), 502);
$syncList   = (isset($manifest['sync'])   && is_array($manifest['sync']))   ? $manifest['sync']   : array();
$deleteList = (isset($manifest['delete']) && is_array($manifest['delete'])) ? $manifest['delete'] : array();
if (count($syncList) === 0 && count($deleteList) === 0) fail(array('error' => 'manifest has no entries'), 502);

foreach ($syncList as $rel) {
    if (!safe_rel_path($rel)) fail(array('error' => 'manifest rejected unsafe path', 'path' => (is_string($rel) ? $rel : '(non-string)')), 502);
}
foreach ($deleteList as $rel) {
    if (!safe_rel_path($rel)) fail(array('error' => 'manifest rejected unsafe path', 'path' => (is_string($rel) ? $rel : '(non-string)')), 502);
}

/* ---------- fetch all files first (all-or-nothing) ---------- */
$fetched = array();
foreach ($syncList as $rel) {
    list($code, $content, $err) = http_get($rawBase . encode_segments($rel), $ghToken);
    if ($code !== 200) fail(array('error' => 'file fetch failed', 'path' => $rel, 'http' => $code, 'curl_err' => $err), 502);
    if (strlen($content) > $MAX_FILE_BYTES) fail(array('error' => 'file exceeds size limit', 'path' => $rel), 502);
    $fetched[$rel] = $content;
}

/* ---------- write phase with backups ---------- */
if (!is_dir($BACKUP_DIR)) { @mkdir($BACKUP_DIR, 0700, true); }
$stamp = gmdate('Ymd-His');
$written = array(); $backed = array(); $errors = array();
foreach ($fetched as $rel => $content) {
    $target = $HOME_DIR . '/' . $rel;
    $dir = dirname($target);
    if (!is_dir($dir)) { @mkdir($dir, 0700, true); }
    if (is_file($target)) {
        $bdir = $BACKUP_DIR . '/' . $stamp . '/' . dirname($rel);
        if (!is_dir($bdir)) { @mkdir($bdir, 0700, true); }
        if (@copy($target, $bdir . '/' . basename($rel))) { $backed[] = $rel; }
    }
    $tmp = $target . '.tmp-deploy';
    if (@file_put_contents($tmp, $content) === false || !@rename($tmp, $target)) {
        $errors[] = array('path' => $rel, 'error' => 'write failed');
        continue;
    }
    $written[] = $rel;
}

/* ---------- delete phase ---------- */
$deleted = array(); $absent = array();
foreach ($deleteList as $rel) {
    $target = $HOME_DIR . '/' . $rel;
    if (is_file($target)) {
        if (@unlink($target)) { $deleted[] = $rel; } else { $errors[] = array('path' => $rel, 'error' => 'delete failed'); }
    } else {
        $absent[] = $rel;
    }
}

$result = array(
    'ok' => (count($errors) === 0),
    'branch' => $branch,
    'written' => $written,
    'backed_up' => $backed,
    'deleted' => $deleted,
    'already_absent' => $absent,
    'errors' => $errors,
);
append_log($LOG_FILE, array_merge(array('ts' => gmdate('c'), 'event' => 'deploy'), $result));
respond($result, (count($errors) === 0) ? 200 : 207);
