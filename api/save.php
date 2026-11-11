<?php
/* Partida em andamento, resultado de rodada/partida e preferências. */
require __DIR__ . '/lib.php'; dn_post_only(); dn_session(); dn_check_csrf();
if (empty($_SESSION['email'])) dn_json(['error' => 'Entre na sua conta.'], 401);
$in = dn_input(); $act = (string)($in['action'] ?? '');
$res = dn_with_user($_SESSION['email'], function (array &$u) use ($in, $act) {
    if (!isset($u['stats'])) $u['stats'] = dn_empty_stats();
    switch ($act) {
        case 'save': {
            $g = $in['game'] ?? null; if (!is_array($g)) return ['error' => 'Partida inválida.'];
            if (strlen(json_encode($g)) > 30000) return ['error' => 'Partida grande demais.'];
            $u['game'] = $g; return ['ok' => true];
        }
        case 'clear': $u['game'] = null; return ['ok' => true];
        case 'prefs': {
            $p = $in['prefs'] ?? []; if (!is_array($p)) return ['error' => 'Preferências inválidas.'];
            $lvl = max(1, min(4, (int)($p['level'] ?? 3)));
            $speed = in_array(($p['speed'] ?? ''), ['rapido', 'normal', 'calmo'], true) ? $p['speed'] : 'normal';
            $u['prefs'] = ['level' => $lvl, 'speed' => $speed, 'coach' => !empty($p['coach']), 'colors' => !empty($p['colors']), 'sound' => !empty($p['sound']), 'dbl' => (($p['dbl'] ?? '') === 'cross' ? 'cross' : 'flat'), 'chat' => (in_array(($p['chat'] ?? ''), ['off', 'leve', 'animada'], true) ? $p['chat'] : 'leve')];
            return ['ok' => true];
        }
        case 'round': {
            $lvl = (int)($in['level'] ?? 0); if ($lvl < 1 || $lvl > 4) return ['error' => 'Nível inválido.'];
            $st = &$u['stats']; $now = time();
            if ($now - (int)($st['last_round_at'] ?? 0) < 4) return ['error' => 'Resultado repetido.'];
            $won = !empty($in['won']); $dec = max(0, min(40, (int)($in['decisions'] ?? 0))); $err = max(0, min($dec, (int)($in['errors'] ?? 0)));
            $acc = max(0.0, min(100.0, (float)($in['accuracy'] ?? 0)));
            $st['rounds']++; $st['round_wins'] += $won ? 1 : 0; $st['decisions'] += $dec; $st['errors'] += $err; $st['last_round_at'] = $now;
            if ($dec >= 3) { $st['acc_sum'] += $acc; $st['acc_rounds']++; }
            if (empty($in['aided'])) {
                $st['na_rounds'] = (int)($st['na_rounds'] ?? 0) + 1; $st['na_round_wins'] = (int)($st['na_round_wins'] ?? 0) + ($won ? 1 : 0);
                if ($dec >= 3) { $st['na_acc_sum'] = (float)($st['na_acc_sum'] ?? 0) + $acc; $st['na_acc_rounds'] = (int)($st['na_acc_rounds'] ?? 0) + 1; }
            }
            $st['by_level'][(string)$lvl][$won ? 'rw' : 'rl']++;
            if (!empty($in['matchOver'])) { $st['matches']++; $mw = !empty($in['matchWon']); $st['match_wins'] += $mw ? 1 : 0; $st['by_level'][(string)$lvl][$mw ? 'mw' : 'ml']++; }
            return ['ok' => true, 'stats' => $st];
        }
    }
    return ['error' => 'Ação inválida.'];
});
if ($res === null) dn_json(['error' => 'Falha ao acessar a sua conta.'], 500);
dn_json($res, isset($res['error']) ? 422 : 200);
