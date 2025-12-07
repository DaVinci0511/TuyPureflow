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
    $check = $pdo->prepare('SELECT address_id, is_default FROM address WHERE address_id = ? AND consumer_id = ?');
    $check->execute([$address_id, $consumer_id]);
    $address = $check->fetch(PDO::FETCH_ASSOC);
    
    if (!$address) {
        echo json_encode(['success' => false, 'error' => 'Address not found or does not belong to this consumer']);
        exit;
    }
    
    // Don't allow deletion of the default address if it's the only one
    $countStmt = $pdo->prepare('SELECT COUNT(*) FROM address WHERE consumer_id = ?');
    $countStmt->execute([$consumer_id]);
    $addressCount = $countStmt->fetchColumn();
    
    if ($address['is_default'] && $addressCount <= 1) {
        echo json_encode(['success' => false, 'error' => 'Cannot delete the only address. Please add another address first.']);
        exit;
    }
    
    // Delete the address from the address table only
    // NOTE: This does NOT delete address information from the orders table.
    // Orders store address data directly (delivery_address, delivery_map, street, barangay, etc.)
    // and are preserved for order history. Only the saved address entry is removed.
    $delete = $pdo->prepare('DELETE FROM address WHERE address_id = ? AND consumer_id = ?');
    $delete->execute([$address_id, $consumer_id]);
    
    // If the deleted address was default, set another address as default (if any remain)
    if ($address['is_default'] && $addressCount > 1) {
        $setNewDefault = $pdo->prepare('UPDATE address SET is_default = 1 WHERE consumer_id = ? AND address_id != ? ORDER BY address_id ASC LIMIT 1');
        $setNewDefault->execute([$consumer_id, $address_id]);
    }
    
    echo json_encode([
        'success' => true, 
        'message' => 'Address deleted successfully. Note: This does not affect your order history - addresses in past orders are preserved.'
    ]);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>

