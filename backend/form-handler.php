<?php
/**
 * Hoffman Kalírna — poptávkový formulář (PHP 8.1+)
 * Přeposílá poptávku i s přílohami na e-mail.
 */

declare(strict_types=1);

// ── Konfigurace ────────────────────────────────────────────────────────────
const RECIPIENT    = 'zhkalirna@seznam.cz';
const FROM_ADDR    = 'ZMEN_ME'; // e-mail na vaší doméně, např. noreply@vase-domena.cz
const FROM_NAME    = 'Hoffman Kalírna — web';
const MAX_FILES    = 5;
const MAX_TOTAL_MB = 15;        // musí se vejít do limitů v souboru .user.ini
const ALLOWED_EXT  = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'dwg', 'dxf', 'step', 'stp', 'doc', 'docx'];

// ── Pomocné funkce ─────────────────────────────────────────────────────────
function respond_error(string $msg, int $code = 422): never {
    http_response_code($code);
    exit(json_encode(['ok' => false, 'error' => $msg]));
}

// Jednořádková hodnota bez řídicích znaků (brání podvržení hlaviček e-mailu)
function field(string $key, string $label = ''): string {
    $val = $_POST[$key] ?? '';
    $val = is_string($val) ? trim(preg_replace('/[\x00-\x1F\x7F]+/', ' ', $val)) : '';
    if ($val === '' && $label !== '') {
        respond_error("Vyplňte pole {$label}.");
    }
    return $val;
}

function encode_header(string $val): string {
    return mb_encode_mimeheader($val, 'UTF-8', 'B', "\r\n");
}

// ── Základní kontroly ──────────────────────────────────────────────────────
header('Content-Type: application/json; charset=utf-8');
mb_internal_encoding('UTF-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST'
    || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') {
    respond_error('Neplatný požadavek.', 405);
}

if (!filter_var(FROM_ADDR, FILTER_VALIDATE_EMAIL)) {
    error_log('[HoffmanKalirna] Není nastavena adresa FROM_ADDR.');
    respond_error('Formulář zatím není v provozu. Zavolejte nám, prosím.', 503);
}

// Při překročení post_max_size dorazí prázdný formulář
if (!$_POST) {
    respond_error('Přílohy jsou příliš velké (celkem max. ' . MAX_TOTAL_MB . ' MB).', 413);
}

// Skryté pole vyplní jen robot: tichý OK, aby nic netušil
if (!empty($_POST['website'])) {
    exit(json_encode(['ok' => true]));
}

// ── Vstupy ─────────────────────────────────────────────────────────────────
$jmeno    = field('jmeno', 'Jméno');
$telefon  = field('telefon', 'Telefon');
$email    = field('email', 'E-mail');
$sluzba   = field('sluzba', 'Co potřebujete');
$popis    = is_string($_POST['popis'] ?? null) ? trim($_POST['popis']) : '';

if ($popis === '') {
    respond_error('Vyplňte pole Popis zakázky.');
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond_error('Neplatná e-mailová adresa.');
}
if (empty($_POST['gdpr'])) {
    respond_error('Chybí souhlas se zpracováním údajů.');
}

// ── Přílohy ────────────────────────────────────────────────────────────────
$attachments = [];
$total = 0;
foreach ((array) ($_FILES['prilohy']['error'] ?? []) as $i => $error) {
    if ($error === UPLOAD_ERR_NO_FILE) {
        continue;
    }
    $name = basename(preg_replace('/[\x00-\x1F\x7F"\\\\]+/', '_', $_FILES['prilohy']['name'][$i]));
    if ($error !== UPLOAD_ERR_OK) {
        respond_error("Soubor {$name} se nepodařilo nahrát (kód {$error}).");
    }
    if (!in_array(strtolower(pathinfo($name, PATHINFO_EXTENSION)), ALLOWED_EXT, true)) {
        respond_error("Soubor {$name} má nepodporovaný formát.");
    }
    $total += $_FILES['prilohy']['size'][$i];
    $attachments[$i] = $name;
}
if (count($attachments) > MAX_FILES) {
    respond_error('Přiložit jde nejvýš ' . MAX_FILES . ' souborů.');
}
if ($total > MAX_TOTAL_MB * 1_048_576) {
    respond_error('Přílohy jsou příliš velké (celkem max. ' . MAX_TOTAL_MB . ' MB).', 413);
}

// ── Sestavení e-mailu ──────────────────────────────────────────────────────
$body = implode("\r\n", [
    'Jméno:       ' . $jmeno,
    'Firma:       ' . (field('firma') ?: '—'),
    'Telefon:     ' . $telefon,
    'E-mail:      ' . $email,
    '',
    'Služba:      ' . $sluzba,
    'Materiál:    ' . (field('material') ?: '—'),
    'Počet kusů:  ' . (field('kusy') ?: '—'),
    'Příloh:      ' . count($attachments),
    '',
    'Popis zakázky:',
    $popis,
    '',
    'Odesláno: ' . date('d.m.Y H:i:s'),
    'IP:       ' . ($_SERVER['REMOTE_ADDR'] ?? '?'),
]);

$boundary = 'HoffmanKalirna_' . bin2hex(random_bytes(8));

$headers = implode("\r\n", [
    'From: ' . encode_header(FROM_NAME) . ' <' . FROM_ADDR . '>',
    'Reply-To: ' . $email,
    'MIME-Version: 1.0',
    "Content-Type: multipart/mixed; boundary=\"{$boundary}\"",
]);

$mail  = "--{$boundary}\r\n";
$mail .= "Content-Type: text/plain; charset=UTF-8\r\n";
$mail .= "Content-Transfer-Encoding: base64\r\n\r\n";
$mail .= chunk_split(base64_encode($body));

foreach ($attachments as $i => $name) {
    $mail .= "--{$boundary}\r\n";
    $mail .= "Content-Type: application/octet-stream\r\n";
    $mail .= "Content-Transfer-Encoding: base64\r\n";
    $mail .= "Content-Disposition: attachment; filename=\"priloha-{$i}." . pathinfo($name, PATHINFO_EXTENSION)
        . "\"; filename*=UTF-8''" . rawurlencode($name) . "\r\n\r\n";
    $mail .= chunk_split(base64_encode(file_get_contents($_FILES['prilohy']['tmp_name'][$i])));
}
$mail .= "--{$boundary}--\r\n";

// ── Odeslání ───────────────────────────────────────────────────────────────
if (!mail(RECIPIENT, encode_header("Nová poptávka: {$sluzba}, {$jmeno}"), $mail, $headers)) {
    error_log('[HoffmanKalirna] mail() selhalo — ' . date('c'));
    respond_error('E-mail se nepodařilo odeslat. Zkuste to znovu, nebo zavolejte.', 500);
}

exit(json_encode(['ok' => true]));
