<?php
require __DIR__ . '/lib.php'; header('Cache-Control: public, max-age=30');
$rows = [];
foreach (glob(dn_data_dir() . '/users/*.json') ?: [] as $f) {
    $u = json_decode((string)file_get_contents($f), true);
    if (!is_array($u) || empty($u['stats']) || (int)($u['stats']['na_acc_rounds'] ?? 0) < 5) continue;
    $s = $u['stats'];
    $rows[] = ['name' => (string)$u['name'], 'accuracy' => round($s['na_acc_sum'] / $s['na_acc_rounds'], 1), 'rounds' => (int)$s['na_rounds'], 'matches' => (int)$s['match_wins']];
}
usort($rows, fn($a, $b) => [$b['accuracy'], $b['matches']] <=> [$a['accuracy'], $a['matches']]);
dn_json(['ranking' => array_slice($rows, 0, 20)]);
