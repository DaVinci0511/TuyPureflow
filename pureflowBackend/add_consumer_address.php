<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
    echo json_encode(['success' => false, 'error' => 'Invalid JSON body']);
    exit;
}

$consumer_id = intval($data['consumer_id'] ?? 0);
$name = trim($data['name'] ?? '');
$contact_number = trim($data['contact_number'] ?? '');
$street = trim($data['street'] ?? '');
$barangay = trim($data['barangay'] ?? '');
$city = trim($data['city'] ?? 'Tuy');
$region = trim($data['region'] ?? 'Batangas');
$zip_code = trim($data['zip_code'] ?? '');
$latitude = isset($data['latitude']) ? floatval($data['latitude']) : null;
$longitude = isset($data['longitude']) ? floatval($data['longitude']) : null;
$is_default = isset($data['is_default']) ? intval($data['is_default']) : 0;

if ($consumer_id <= 0) {
    echo json_encode(['success' => false, 'error' => 'Consumer ID is required']);
    exit;
}

if (empty($street) || empty($barangay)) {
    echo json_encode(['success' => false, 'error' => 'Street and Barangay are required']);
    exit;
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // If this is set as default, unset all other defaults for this consumer
    if ($is_default) {
        $unset = $pdo->prepare('UPDATE address SET is_default = 0 WHERE consumer_id = ?');
        $unset->execute([$consumer_id]);
    }
    
    // Insert new address
    $latVal = $latitude !== null ? $latitude : null;
    $lonVal = $longitude !== null ? $longitude : null;
    
    $ins = $pdo->prepare('INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $ins->execute([
        $consumer_id,
        $name,
        $contact_number,
        $street,
        $barangay,
        $city,
        $region,
        $zip_code,
        $latVal,
        $lonVal,
        $is_default
    ]);
    
    $address_id = $pdo->lastInsertId();
    
    echo json_encode([
        'success' => true,
        'message' => 'Address added successfully',
        'address_id' => $address_id
    ]);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>

