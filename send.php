<?php
/*
 * Обработчик формы заявки: пересылает заявку вам в Telegram.
 * 1. Создайте бота у @BotFather и вставьте его токен ниже.
 * 2. Напишите своему боту /start, затем откройте
 *    https://api.telegram.org/bot<ТОКЕН>/getUpdates — там будет ваш chat id.
 * 3. В config.js укажите formEndpoint: 'send.php'
 */
$BOT_TOKEN = 'ВСТАВЬТЕ_ТОКЕН_БОТА';
$CHAT_ID   = 'ВСТАВЬТЕ_CHAT_ID';

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo '{"ok":false}'; exit; }

$data = json_decode(file_get_contents('php://input'), true);
$text = trim($data['text'] ?? '');
if ($text === '' || mb_strlen($text) > 3000) { http_response_code(400); echo '{"ok":false}'; exit; }

$ch = curl_init("https://api.telegram.org/bot{$BOT_TOKEN}/sendMessage");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POSTFIELDS => ['chat_id' => $CHAT_ID, 'text' => "📩 " . $text],
  CURLOPT_TIMEOUT => 10,
]);
$res = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($code === 200) { echo '{"ok":true}'; } else { http_response_code(502); echo '{"ok":false}'; }
