<?php
/* DOMINÓ2 — utilidades do servidor (contas em arquivos JSON, sessão, CSRF, limite de tentativas). */
declare(strict_types=1);
const DN_MAX_BODY = 40000;
function dn_data_dir(): string { $d = getenv('DN_DATA_DIR') ?: dirname(__DIR__) . '/data'; foreach ([$d, "$d/users", "$d/rate"] as $x) if (!is_dir($x)) @mkdir($x, 0775, true); return $d; }
function dn_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name('DOMINO2SESS');
    // pasta própria: na pasta compartilhada do servidor, a limpeza de outros sites apagava as sessões paradas por ~25 min
    $sd = dn_data_dir() . '/sessions';
    if (!is_dir($sd)) @mkdir($sd, 0700, true);
    if (is_dir($sd) && is_writable($sd)) {
        // a hospedagem fixa a pasta de sessões e outros sites a limpam em ~25 min: o tratador abaixo grava na pasta do jogo e só ele a limpa
        session_set_save_handler(new class($sd) extends SessionHandler {
            private string $dir;
            public function __construct(string $d) { $this->dir = $d; }
            public function open(string $path, string $name): bool { return parent::open($this->dir, $name); }
            public function gc(int $max_lifetime): int|false { return parent::gc(60 * 60 * 24 * 60); }
        }, true);
    }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 60, 'path' => rtrim(dirname(dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/api/x.php'))), '/') . '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => $https]);
    @ini_set('session.gc_maxlifetime', (string)(60 * 60 * 24 * 60));
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
function dn_json($data, int $code = 200): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function dn_input(): array { $raw = file_get_contents('php://input', false, null, 0, DN_MAX_BODY + 1); if ($raw === false || strlen($raw) > DN_MAX_BODY) dn_json(['error' => 'Requisição grande demais.'], 413); $j = json_decode($raw, true); return is_array($j) ? $j : []; }
function dn_post_only(): void { if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') dn_json(['error' => 'Método não permitido.'], 405); }
function dn_check_csrf(): void { $t = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''; if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], (string)$t)) dn_json(['error' => 'Sessão expirada. Recarregue a página.'], 403); }
function dn_norm_email(string $e): string { return strtolower(trim($e)); }
function dn_user_path(string $email): string { return dn_data_dir() . '/users/' . md5(dn_norm_email($email)) . '.json'; }
function dn_read_user(string $email): ?array { $p = dn_user_path($email); if (!is_file($p)) return null; $j = json_decode((string)file_get_contents($p), true); return is_array($j) ? $j : null; }
/** Lê, altera e grava a conta com trava de arquivo. $fn recebe &$u e devolve o resultado. */
function dn_with_user(string $email, callable $fn) {
    $p = dn_user_path($email); if (!is_file($p)) return null; $fp = fopen($p, 'c+'); if (!$fp) return null; flock($fp, LOCK_EX);
    $u = json_decode((string)stream_get_contents($fp), true); if (!is_array($u)) { flock($fp, LOCK_UN); fclose($fp); return null; }
    $r = $fn($u); ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($u, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); fflush($fp); flock($fp, LOCK_UN); fclose($fp); return $r;
}
function dn_create_user(string $name, string $email, ?string $password, string $via = 'senha'): ?array {
    $email = dn_norm_email($email); $p = dn_user_path($email); if (is_file($p)) return null;
    $u = ['id' => bin2hex(random_bytes(6)), 'name' => $name, 'email' => $email, 'pass' => $password === null ? null : password_hash($password, PASSWORD_DEFAULT), 'via' => $via, 'created_at' => time(),
        'stats' => dn_empty_stats(), 'prefs' => ['level' => 3, 'speed' => 'normal', 'coach' => true, 'colors' => true, 'sound' => true], 'game' => null];
    $fp = fopen($p, 'x'); if (!$fp) return null; fwrite($fp, json_encode($u, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); fclose($fp); return $u;
}
function dn_empty_stats(): array { $l = []; for ($i = 1; $i <= 4; $i++) $l[(string)$i] = ['rw' => 0, 'rl' => 0, 'mw' => 0, 'ml' => 0]; return ['matches' => 0, 'match_wins' => 0, 'rounds' => 0, 'round_wins' => 0, 'decisions' => 0, 'errors' => 0, 'acc_sum' => 0.0, 'acc_rounds' => 0, 'na_rounds' => 0, 'na_round_wins' => 0, 'na_acc_sum' => 0.0, 'na_acc_rounds' => 0, 'by_level' => $l, 'last_round_at' => 0]; }
function dn_public_user(array $u): array { return ['name' => $u['name'], 'email' => $u['email'], 'stats' => $u['stats'] ?? dn_empty_stats(), 'prefs' => $u['prefs'] ?? [], 'game' => $u['game'] ?? null]; }
/** Três nomes de adversários/parceiro, sorteados a cada entrada no sistema. */
function dn_new_npcs(): array {
    $pool = ['Marta','Paulo','Lia','Carlos','Helena','Rafael','Beatriz','Jorge','Sônia','Marcos','Tânia','Otávio','Cláudia','Renato','Dalva','Sérgio','Vera','Hélio','Neusa','Fábio','Iara','Lucas','Elaine','Wagner','Rosa','Tiago','Alice','Davi','Nair','Caio','Gisele','Bento','Luzia','Moacir','Célia','Ênio','Dora','Ney','Zélia','Álvaro'];
    shuffle($pool); $out = [];
    foreach (array_slice($pool, 0, 3) as $n) $out[] = ['name' => $n, 'ini' => implode('', array_slice(preg_split('//u', $n, -1, PREG_SPLIT_NO_EMPTY), 0, 2))];
    return $out;
}
function dn_config(): array { $p = dn_data_dir() . '/config.json'; $j = is_file($p) ? json_decode((string)file_get_contents($p), true) : null; return is_array($j) ? $j : []; }
function dn_ip(): string { return (string)($_SERVER['REMOTE_ADDR'] ?? '0'); }
/** Limite de tentativas por IP: $max em $window segundos. Devolve false se estourou. */
function dn_rate(string $bucket, int $max, int $window): bool {
    $f = dn_data_dir() . '/rate/' . md5($bucket . '|' . dn_ip()) . '.json'; $now = time(); $a = [];
    if (is_file($f)) { $j = json_decode((string)file_get_contents($f), true); if (is_array($j)) $a = array_values(array_filter($j, fn($t) => $t > $now - $window)); }
    if (count($a) >= $max) return false; $a[] = $now; @file_put_contents($f, json_encode($a), LOCK_EX); return true;
}
function dn_len(string $s): int { return (int)preg_match_all('/./us', $s); }
function dn_clean_name(string $n): string { $n = trim((string)preg_replace('/\s+/u', ' ', strip_tags($n))); if (dn_len($n) > 30) { preg_match_all('/./us', $n, $m); $n = implode('', array_slice($m[0], 0, 30)); } return $n; }

/** Só a conta do administrador (data/config.json -> admin_email) acessa o caderno dos NPCs e modera sugestões. */
function dn_is_admin(): bool { $c = dn_config(); return !empty($_SESSION['email']) && !empty($c['admin_email']) && hash_equals(dn_norm_email((string)$c['admin_email']), dn_norm_email((string)$_SESSION['email'])); }
