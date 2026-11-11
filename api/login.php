<?php
require __DIR__ . '/lib.php'; dn_post_only(); dn_session(); dn_check_csrf();
if (!dn_rate('login', 12, 600)) dn_json(['error' => 'Muitas tentativas. Aguarde alguns minutos.'], 429);
$in = dn_input(); $email = dn_norm_email((string)($in['email'] ?? '')); $pass = (string)($in['password'] ?? '');
$u = $email ? dn_read_user($email) : null;
if (!$u || empty($u['pass']) || !password_verify($pass, $u['pass'])) dn_json(['error' => 'E-mail ou senha incorretos.'], 401);
session_regenerate_id(true); $_SESSION['email'] = $email; $_SESSION['csrf'] = bin2hex(random_bytes(16)); $_SESSION['npcs'] = dn_new_npcs();
dn_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
