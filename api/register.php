<?php
require __DIR__ . '/lib.php'; dn_post_only(); dn_session(); dn_check_csrf();
if (!dn_rate('reg', 8, 600)) dn_json(['error' => 'Muitas tentativas. Aguarde alguns minutos.'], 429);
$in = dn_input(); $name = dn_clean_name((string)($in['name'] ?? '')); $email = dn_norm_email((string)($in['email'] ?? '')); $pass = (string)($in['password'] ?? '');
if (dn_len($name) < 2) dn_json(['error' => 'Informe o seu nome (mínimo 2 letras).'], 422);
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 120) dn_json(['error' => 'E-mail inválido.'], 422);
if (strlen($pass) < 6 || strlen($pass) > 100) dn_json(['error' => 'A senha precisa ter de 6 a 100 caracteres.'], 422);
$u = dn_create_user($name, $email, $pass); if (!$u) dn_json(['error' => 'Este e-mail já está cadastrado. Use "Entrar".'], 409);
session_regenerate_id(true); $_SESSION['email'] = $email; $_SESSION['csrf'] = bin2hex(random_bytes(16)); $_SESSION['npcs'] = dn_new_npcs();
dn_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
