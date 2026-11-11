<?php
/* Caderno de observações dos NPCs: acumula, por estratégia/papel/situação, quantas rodadas a dupla ganhou.
   POST (jogador logado) grava; GET ?view=1 só para o administrador (admin_email em data/config.json). */
require __DIR__ . '/lib.php'; dn_session();
$file = dn_data_dir() . '/learning.json';
function dn_learn_load(string $f): array { $j = is_file($f) ? json_decode((string)file_get_contents($f), true) : null; return is_array($j) ? $j : ['v' => 1, 'rounds' => 0, 'by_level' => new stdClass(), 'stats' => new stdClass(), 'since' => time()]; }

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    if (!dn_is_admin()) dn_json(['error' => 'Acesso restrito.'], 403);
    $d = dn_learn_load($file);
    dn_json(['learning' => $d]);
}
dn_post_only(); dn_check_csrf();
if (empty($_SESSION['email'])) dn_json(['error' => 'Entre na sua conta.'], 401);
if (!dn_rate('learn', 60, 600)) dn_json(['error' => 'Muitos envios.'], 429);
$in = dn_input();
$lvl = (int)($in['level'] ?? 0); $obs = $in['obs'] ?? [];
if ($lvl < 1 || $lvl > 4 || !is_array($obs) || count($obs) > 150) dn_json(['error' => 'Dados inválidos.'], 422);
$clean = [];
foreach ($obs as $o) {
    if (!is_array($o)) continue;
    $k = (string)($o['k'] ?? '');
    if (!preg_match('/^(npc|humano)\|[a-z_]{3,24}\|(mao|pe|neutro)\|(frente|atras|igual)$/', $k)) continue;
    $clean[$k] = ['w' => empty($o['w']) ? 0 : 1, 'p' => max(-400, min(400, (int)($o['p'] ?? 0)))];
}
if (!$clean) dn_json(['ok' => true]);
$fp = fopen($file, 'c+'); if (!$fp) dn_json(['error' => 'Falha ao gravar.'], 500);
flock($fp, LOCK_EX);
$raw = stream_get_contents($fp); $d = json_decode($raw ?: '', true);
if (!is_array($d)) $d = ['v' => 1, 'rounds' => 0, 'by_level' => [], 'stats' => [], 'since' => time()];
$d['rounds'] = (int)$d['rounds'] + 1;
$d['by_level'] = (array)$d['by_level']; $d['by_level'][(string)$lvl] = (int)($d['by_level'][(string)$lvl] ?? 0) + 1;
$d['stats'] = (array)$d['stats'];
foreach ($clean as $k => $v) {
    if (!isset($d['stats'][$k])) { if (count($d['stats']) >= 600) continue; $d['stats'][$k] = ['n' => 0, 'w' => 0, 'p' => 0]; }
    $d['stats'][$k]['n']++; $d['stats'][$k]['w'] += $v['w']; $d['stats'][$k]['p'] += $v['p'];
}
$d['updated'] = time();
ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($d, JSON_UNESCAPED_UNICODE)); fflush($fp); flock($fp, LOCK_UN); fclose($fp);
dn_json(['ok' => true]);
