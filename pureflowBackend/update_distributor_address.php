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
$street   = trim($data['street'] ?? '');
$city     = trim($data['city'] ?? '');
$province = trim($data['province'] ?? '');
$zip_code = trim($data['zip_code'] ?? '');
$latitude = isset($data['latitude']) ? floatval($data['latitude']) : null;
$longitude= isset($data['longitude']) ? floatval($data['longitude']) : null;

if ($distributor_id <= 0) {
  echo json_encode(['success' => false, 'error' => 'Distributor ID is required']);
  exit;
}

try {
  // Update shop table with address information
  $addrStr = trim(implode(', ', array_filter([$street, $city, $province, $zip_code])));
  if (empty($addrStr) && !empty($data['location'] ?? '')) {
    $addrStr = trim($data['location']);
  }
  
  $check = $pdo->prepare('SELECT shop_id FROM shop WHERE distributor_id = ? LIMIT 1');
  $check->execute([$distributor_id]);
  if ($check->fetch()) {
    // Update existing shop
    $upd = $pdo->prepare('UPDATE shop SET location = COALESCE(NULLIF(?, ""), location), latitude = COALESCE(?, latitude), longitude = COALESCE(?, longitude) WHERE distributor_id = ?');
    $upd->execute([$addrStr, $latitude, $longitude, $distributor_id]);
  } else {
    // Create shop if it doesn't exist (with minimal required fields)
    $latVal = $latitude !== null ? $latitude : 0.0;
    $lonVal = $longitude !== null ? $longitude : 0.0;
    $ins = $pdo->prepare('INSERT INTO shop (distributor_id, name, location, latitude, longitude, created_at) VALUES (?, ?, ?, ?, ?, NOW())');
    $shopName = 'Shop ' . $distributor_id; // Default name
    $ins->execute([$distributor_id, $shopName, $addrStr, $latVal, $lonVal]);
  }

  echo json_encode(['success' => true]);
} catch (PDOException $e) {
  echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>


