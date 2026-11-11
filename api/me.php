<?php
require __DIR__ . '/lib.php'; dn_session();
$out = ['logged' => false, 'csrf' => $_SESSION['csrf']];
if (!empty($_SESSION['email'])) {
    $u = dn_read_user($_SESSION['email']);
    if ($u) { if (empty($_SESSION['npcs'])) $_SESSION['npcs'] = dn_new_npcs(); $out['logged'] = true; $out['user'] = dn_public_user($u); $out['npcs'] = $_SESSION['npcs']; $out['admin'] = dn_is_admin(); }
    else unset($_SESSION['email']);
}
dn_json($out);
