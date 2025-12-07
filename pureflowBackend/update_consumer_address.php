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

$consumer_id = intval($data['consumer_id'] ?? 0);
$street   = trim($data['street'] ?? '');
$city     = trim($data['city'] ?? '');
$region   = trim($data['region'] ?? $data['province'] ?? '');
$zip_code = trim($data['zip_code'] ?? '');
$latitude = isset($data['latitude']) ? floatval($data['latitude']) : null;
$longitude= isset($data['longitude']) ? floatval($data['longitude']) : null;

if ($consumer_id <= 0) {
  echo json_encode(['success' => false, 'error' => 'Consumer ID is required']);
  exit;
}

try {
  // NOTE: Use correct table name: address (not consumer_address)
  $check = $pdo->prepare('SELECT address_id FROM address WHERE consumer_id = ? LIMIT 1');
  $check->execute([$consumer_id]);
  if ($check->fetch(PDO::FETCH_ASSOC)) {
    // Update by consumer_id to avoid address_id mismatches
    $upd = $pdo->prepare('UPDATE address SET street=COALESCE(NULLIF(?, ""), street), city=COALESCE(NULLIF(?, ""), city), region=COALESCE(NULLIF(?, ""), region), zip_code=COALESCE(NULLIF(?, ""), zip_code), latitude=COALESCE(?, latitude), longitude=COALESCE(?, longitude) WHERE consumer_id = ?');
    $upd->execute([$street, $city, $region, $zip_code, $latitude, $longitude, $consumer_id]);
    if ($upd->rowCount() === 0) {
      // If nothing changed (e.g., same values or no row matched), try insert
      $latVal = $latitude !== null ? $latitude : 0.0;
      $lonVal = $longitude !== null ? $longitude : 0.0;
      $ins2 = $pdo->prepare('INSERT INTO address (consumer_id, street, city, region, zip_code, latitude, longitude) VALUES (?,?,?,?,?,?,?)');
      $ins2->execute([$consumer_id, $street, $city, $region, $zip_code, $latVal, $lonVal]);
    }
  } else {
    $latVal = $latitude !== null ? $latitude : 0.0;
    $lonVal = $longitude !== null ? $longitude : 0.0;
    $ins = $pdo->prepare('INSERT INTO address (consumer_id, street, city, region, zip_code, latitude, longitude) VALUES (?,?,?,?,?,?,?)');
    $ins->execute([$consumer_id, $street, $city, $region, $zip_code, $latVal, $lonVal]);
  }

  echo json_encode(['success' => true]);
} catch (PDOException $e) {
  echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>


