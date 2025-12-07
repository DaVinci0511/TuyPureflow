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
$address_id = intval($data['address_id'] ?? 0);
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

if ($consumer_id <= 0 || $address_id <= 0) {
    echo json_encode(['success' => false, 'error' => 'Consumer ID and Address ID are required']);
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
    
    // Verify the address belongs to this consumer
    $check = $pdo->prepare('SELECT address_id FROM address WHERE address_id = ? AND consumer_id = ?');
    $check->execute([$address_id, $consumer_id]);
    if (!$check->fetch()) {
        echo json_encode(['success' => false, 'error' => 'Address not found or does not belong to this consumer']);
        exit;
    }
    
    // If this is set as default, unset all other defaults for this consumer
    if ($is_default) {
        $unset = $pdo->prepare('UPDATE address SET is_default = 0 WHERE consumer_id = ?');
        $unset->execute([$consumer_id]);
    }
    
    // Update the address
    $update = $pdo->prepare('UPDATE address SET name = ?, contact_number = ?, street = ?, barangay = ?, city = ?, region = ?, zip_code = ?, latitude = ?, longitude = ?, is_default = ? WHERE address_id = ? AND consumer_id = ?');
    $update->execute([
        $name,
        $contact_number,
        $street,
        $barangay,
        $city,
        $region,
        $zip_code,
        $latitude,
        $longitude,
        $is_default,
        $address_id,
        $consumer_id
    ]);
    
    echo json_encode([
        'success' => true,
        'message' => 'Address updated successfully'
    ]);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>

