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

if ($consumer_id <= 0 || $address_id <= 0) {
    echo json_encode(['success' => false, 'error' => 'Consumer ID and Address ID are required']);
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
    
    // First, unset all defaults for this consumer
    $unset = $pdo->prepare('UPDATE address SET is_default = 0 WHERE consumer_id = ?');
    $unset->execute([$consumer_id]);
    
    // Then set the selected address as default
    $set = $pdo->prepare('UPDATE address SET is_default = 1 WHERE address_id = ? AND consumer_id = ?');
    $set->execute([$address_id, $consumer_id]);
    
    echo json_encode(['success' => true, 'message' => 'Default address updated successfully']);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>

