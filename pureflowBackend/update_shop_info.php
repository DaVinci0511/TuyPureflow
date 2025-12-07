<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
  $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
  $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
  echo json_encode(['success' => false, 'error' => 'Database connection failed']);
  exit;
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
  echo json_encode(['success' => false, 'error' => 'Invalid JSON body']);
  exit;
}

$distributor_id = intval($data['distributor_id'] ?? 0);
$shop_name      = trim($data['shop_name'] ?? $data['business_name'] ?? '');
$location       = trim($data['location'] ?? $data['address'] ?? '');
$contact_number = trim($data['contact_number'] ?? $data['phone'] ?? '');
$open_time      = trim($data['open_time'] ?? '');
$close_time     = trim($data['close_time'] ?? '');
$logo_path      = trim($data['logo_image_path'] ?? '');
$logo_base64    = $data['logo_image_base64'] ?? null;

if ($distributor_id <= 0 || $shop_name === '') {
  echo json_encode(['success' => false, 'error' => 'Distributor ID and shop name are required']);
  exit;
}

$logo_blob = null;
if ($logo_base64) {
  if (strpos($logo_base64, ',') !== false) {
    $logo_base64 = explode(',', $logo_base64, 2)[1];
  }
  $decoded = base64_decode($logo_base64, true);
  if ($decoded !== false) {
    $logo_blob = $decoded;
  }
}

try {
  $check = $pdo->prepare('SELECT shop_id FROM shop WHERE distributor_id = ?');
  $check->execute([$distributor_id]);
  if ($check->fetch()) {
    $sql = 'UPDATE shop SET name = ?, location = ?, contact_number = ?, open_time = COALESCE(?, open_time), close_time = COALESCE(?, close_time), logo_image_path = COALESCE(?, logo_image_path)'
      . ($logo_blob !== null ? ', logo_image = ? ' : ' ')
      . 'WHERE distributor_id = ?';
    $params = [$shop_name, $location, $contact_number, $open_time ?: null, $close_time ?: null, $logo_path ?: null];
    if ($logo_blob !== null) {
      $params[] = $logo_blob;
    }
    $params[] = $distributor_id;
    $upd = $pdo->prepare($sql);
    $upd->execute($params);
  } else {
    $ins = $pdo->prepare('INSERT INTO shop (distributor_id, name, location, contact_number, open_time, close_time, logo_image_path, logo_image, average_rating, created_at) VALUES (?,?,?,?,?,?,?,?,0,NOW())');
    $ins->execute([$distributor_id, $shop_name, $location, $contact_number, $open_time ?: '08:00:00', $close_time ?: '17:00:00', $logo_path ?: null, $logo_blob]);
  }
  echo json_encode(['success' => true, 'message' => 'Shop information updated successfully']);
} catch (PDOException $e) {
  echo json_encode(['success' => false, 'error' => 'Database error']);
} 
