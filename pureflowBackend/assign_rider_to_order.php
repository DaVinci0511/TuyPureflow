<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
    exit;
}

$data = json_decode(file_get_contents('php://input'), true);
$order_id = isset($data['order_id']) ? (int)$data['order_id'] : 0;
$rider_id = isset($data['rider_id']) ? ($data['rider_id'] === null || $data['rider_id'] === '' ? null : (int)$data['rider_id']) : null;

if (!$order_id) {
    echo json_encode(['success' => false, 'error' => 'Missing order_id']);
    exit;
}

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Verify order exists
    $checkStmt = $pdo->prepare("SELECT order_id, shop_id FROM orders WHERE order_id = ?");
    $checkStmt->execute([$order_id]);
    $order = $checkStmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$order) {
        echo json_encode(['success' => false, 'error' => 'Order not found']);
        exit;
    }
    
    // If rider_id is provided, verify it exists and belongs to the same distributor
    if ($rider_id !== null) {
        // Get shop's distributor
        $shopStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ?");
        $shopStmt->execute([$order['shop_id']]);
        $shop = $shopStmt->fetch(PDO::FETCH_ASSOC);
        
        if ($shop) {
            // Verify rider belongs to this distributor
            $riderStmt = $pdo->prepare("SELECT rider_id FROM rider WHERE rider_id = ? AND distributor_id = ?");
            $riderStmt->execute([$rider_id, $shop['distributor_id']]);
            $rider = $riderStmt->fetch(PDO::FETCH_ASSOC);
            
            if (!$rider) {
                echo json_encode(['success' => false, 'error' => 'Rider not found or does not belong to this distributor']);
                exit;
            }
        }
    }
    
    // Update order with rider_id
    $updateStmt = $pdo->prepare("UPDATE orders SET rider_id = ? WHERE order_id = ?");
    $updateStmt->execute([$rider_id, $order_id]);
    
    echo json_encode(['success' => true, 'message' => 'Rider assigned successfully']);
} catch(PDOException $e) {
    error_log('Failed to assign rider: ' . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Failed to assign rider: ' . $e->getMessage()]);
}
?>

