<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;

if (!$distributor_id) {
    echo json_encode(['success' => false, 'error' => 'Missing distributor_id']);
    exit;
}

try {
    // Get shop_id for this distributor
    $stmt = $pdo->prepare("SELECT shop_id, name AS business_name FROM shop WHERE distributor_id = ?");
    $stmt->execute([$distributor_id]);
    $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    if (count($shops) === 0) {
        echo json_encode(['success' => false, 'error' => 'No shop found for this distributor']);
        exit;
    }
    
    if (count($shops) > 1) {
        echo json_encode([
            'success' => false, 
            'error' => 'Multiple shops found for this distributor!',
            'shops' => $shops
        ]);
        exit;
    }
    
    $shop_id = intval($shops[0]['shop_id']);
    
    // Check orders for this shop
    $orderStmt = $pdo->prepare("SELECT COUNT(*) as order_count FROM orders WHERE shop_id = ?");
    $orderStmt->execute([$shop_id]);
    $orderCount = $orderStmt->fetch(PDO::FETCH_ASSOC)['order_count'];
    
    // Check if there are any orders with NULL or invalid shop_id
    $invalidOrderStmt = $pdo->query("SELECT COUNT(*) as count FROM orders WHERE shop_id IS NULL OR shop_id = 0");
    $invalidOrders = $invalidOrderStmt->fetch(PDO::FETCH_ASSOC)['count'];
    
    // Get all shops and their order counts
    $allShopsStmt = $pdo->query("
        SELECT s.shop_id, s.distributor_id, s.name AS business_name, 
               COUNT(o.order_id) as order_count
        FROM shop s
        LEFT JOIN orders o ON s.shop_id = o.shop_id
        GROUP BY s.shop_id, s.distributor_id, s.name
        ORDER BY s.shop_id
    ");
    $allShops = $allShopsStmt->fetchAll(PDO::FETCH_ASSOC);
    
    echo json_encode([
        'success' => true,
        'distributor_id' => $distributor_id,
        'shop_id' => $shop_id,
        'shop_name' => $shops[0]['business_name'],
        'orders_for_this_shop' => intval($orderCount),
        'invalid_orders' => intval($invalidOrders),
        'all_shops' => $allShops
    ]);
    
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

