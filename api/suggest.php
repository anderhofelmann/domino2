<?php
/* Sugestões dos jogadores ("discordo do treinador"). Qualquer jogador logado envia; só o administrador vê e modera. */
require __DIR__ . '/lib.php'; dn_session();
$file = dn_data_dir() . '/suggestions.json';
function dn_sug_load(string $f): array { $j = is_file($f) ? json_decode((string)file_get_contents($f), true) : null; return is_array($j) ? $j : []; }

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    if (!dn_is_admin()) dn_json(['error' => 'Acesso restrito.'], 403);
    $l = dn_sug_load($file); usort($l, fn($a, $b) => $b['at'] <=> $a['at']);
    dn_json(['suggestions' => $l]);
}
dn_post_only(); dn_check_csrf();
if (empty($_SESSION['email'])) dn_json(['error' => 'Entre na sua conta.'], 401);
$in = dn_input(); $act = (string)($in['action'] ?? 'send');

function dn_ids($a, int $max): ?array { if (!is_array($a) || count($a) > $max) return null; $o = []; foreach ($a as $x) { if (!is_int($x) && !ctype_digit((string)$x)) return null; $x = (int)$x; if ($x < 0 || $x > 27) return null; $o[] = $x; } return $o; }

if ($act === 'moderate') {
    if (!dn_is_admin()) dn_json(['error' => 'Acesso restrito.'], 403);
    $id = (string)($in['id'] ?? ''); $st = (string)($in['status'] ?? ''); $note = trim(substr((string)($in['note'] ?? ''), 0, 600));
    if (!preg_match('/^[a-f0-9]{10}$/', $id) || !in_array($st, ['novo', 'aprovada', 'ignorada', 'regra'], true)) dn_json(['error' => 'Dados inválidos.'], 422);
    $fp = fopen($file, 'c+'); flock($fp, LOCK_EX); $l = json_decode(stream_get_contents($fp) ?: '', true); if (!is_array($l)) $l = [];
    $ok = false; foreach ($l as &$it) if ($it['id'] === $id) { $it['status'] = $st; $it['note'] = $note; $it['moderated_at'] = time(); $ok = true; } unset($it);
    ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($l, JSON_UNESCAPED_UNICODE)); fflush($fp); flock($fp, LOCK_UN); fclose($fp);
    dn_json($ok ? ['ok' => true] : ['error' => 'Sugestão não encontrada.'], $ok ? 200 : 404);
}
if ($act !== 'send') dn_json(['error' => 'Ação inválida.'], 400);
if (!dn_rate('sug', 15, 3600)) dn_json(['error' => 'Muitas sugestões em pouco tempo. Tente mais tarde.'], 429);

$reason = trim((string)preg_replace('/\s+/u', ' ', strip_tags((string)($in['reason'] ?? ''))));
if (dn_len($reason) < 10) dn_json(['error' => 'Explique o motivo em pelo menos 10 letras.'], 422);
if (dn_len($reason) > 500) { preg_match_all('/./us', $reason, $mm); $reason = implode('', array_slice($mm[0], 0, 500)); }
$hand = dn_ids($in['hand'] ?? null, 7); if (!$hand) dn_json(['error' => 'Dados inválidos.'], 422);
$alt = $in['alt'] ?? null; if (!is_array($alt) || !isset($alt['id']) || !in_array(($alt['side'] ?? ''), ['l', 'r', 'c'], true) || !in_array((int)$alt['id'], $hand, true)) dn_json(['error' => 'Jogada alternativa inválida.'], 422);
$log = $in['log'] ?? []; if (!is_array($log) || count($log) > 110) dn_json(['error' => 'Dados inválidos.'], 422);
$cl = []; foreach ($log as $e) { if (!is_array($e) || count($e) < 2 || count($e) > 3) dn_json(['error' => 'Dados inválidos.'], 422); $s = (int)$e[0]; if ($s < 0 || $s > 3) dn_json(['error' => 'Dados inválidos.'], 422); $row = [$s, (int)$e[1]]; if (($e[1] ?? 0) >= 0) { $row[] = in_array(($e[2] ?? ''), ['l', 'r', 'c'], true) ? $e[2] : 'c'; } $cl[] = $row; }
$counts = $in['counts'] ?? []; $cc = []; if (is_array($counts) && count($counts) === 4) foreach ($counts as $x) $cc[] = max(0, min(7, (int)$x));
$coach = $in['coach'] ?? []; $top = [];
if (is_array($coach) && is_array($coach['top'] ?? null)) foreach (array_slice($coach['top'], 0, 4) as $t) { if (!is_array($t)) continue; $texts = []; foreach (array_slice((array)($t['texts'] ?? []), 0, 3) as $x) $texts[] = substr(strip_tags((string)$x), 0, 220); $top[] = ['id' => (int)($t['id'] ?? 0), 'side' => in_array(($t['side'] ?? ''), ['l', 'r', 'c'], true) ? $t['side'] : 'c', 'v' => round((float)($t['v'] ?? 0), 2), 'texts' => $texts]; }
$u = dn_read_user($_SESSION['email']);
$item = ['id' => bin2hex(random_bytes(5)), 'at' => time(), 'user' => $u ? substr((string)$u['name'], 0, 40) : 'jogador', 'uid' => $u['id'] ?? '', 'level' => max(1, min(4, (int)($in['level'] ?? 3))),
    'role' => in_array(($in['role'] ?? ''), ['mao', 'pe', 'neutro'], true) ? $in['role'] : 'neutro', 'sit' => in_array(($in['sit'] ?? ''), ['frente', 'atras', 'igual'], true) ? $in['sit'] : 'igual',
    'counts' => $cc, 'hand' => $hand, 'ends' => [max(-1, min(6, (int)(($in['ends'][0] ?? -1)))), max(-1, min(6, (int)(($in['ends'][1] ?? -1))))], 'mustId' => isset($in['mustId']) && $in['mustId'] !== null ? (int)$in['mustId'] : null,
    'log' => $cl, 'coach' => ['top' => $top], 'alt' => ['id' => (int)$alt['id'], 'side' => $alt['side']], 'reason' => $reason, 'status' => 'novo', 'note' => ''];
$fp = fopen($file, 'c+'); if (!$fp) dn_json(['error' => 'Falha ao gravar.'], 500);
flock($fp, LOCK_EX); $l = json_decode(stream_get_contents($fp) ?: '', true); if (!is_array($l)) $l = [];
if (count($l) >= 3000) { flock($fp, LOCK_UN); fclose($fp); dn_json(['error' => 'Banco de sugestões cheio no momento.'], 503); }
$l[] = $item; ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($l, JSON_UNESCAPED_UNICODE)); fflush($fp); flock($fp, LOCK_UN); fclose($fp);
dn_json(['ok' => true]);
