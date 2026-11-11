<?php
require __DIR__ . '/lib.php'; dn_post_only(); dn_session(); dn_check_csrf();
$_SESSION = []; session_regenerate_id(true); $_SESSION['csrf'] = bin2hex(random_bytes(16));
dn_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
