<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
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

$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : 0;
if ($distributor_id <= 0) {
  echo json_encode(['success' => false, 'error' => 'Invalid distributor_id']);
  exit;
}

try {
  // Get address from shop table
  $stmt = $pdo->prepare('SELECT location, latitude, longitude FROM shop WHERE distributor_id = ? LIMIT 1');
  $stmt->execute([$distributor_id]);
  $row = $stmt->fetch(PDO::FETCH_ASSOC);
  if ($row) {
    // Format as address object for compatibility
    $address = [
      'street' => '',
      'city' => '',
      'province' => '',
      'zip_code' => '',
      'latitude' => $row['latitude'] ?? null,
      'longitude' => $row['longitude'] ?? null,
      'location' => $row['location'] ?? ''
    ];
    echo json_encode(['success' => true, 'address' => $address]);
  } else {
    echo json_encode(['success' => false, 'error' => 'No address found']);
  }
} catch (PDOException $e) {
  echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>


