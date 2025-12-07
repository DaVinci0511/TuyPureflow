<?php
/**
 * Debug script to check what shop_id a new distributor should have
 * Run this with: ?distributor_id=YOUR_NEW_DISTRIBUTOR_ID
 */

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
    echo json_encode(['success' => false, 'error' => 'Missing distributor_id parameter']);
    exit;
}

try {
    // Get distributor info
    $distStmt = $pdo->prepare("SELECT distributor_id, name, email FROM distributor WHERE distributor_id = ?");
    $distStmt->execute([$distributor_id]);
    $distributor = $distStmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$distributor) {
        echo json_encode(['success' => false, 'error' => 'Distributor not found']);
        exit;
    }
    
    // Get shop for this distributor
    $shopStmt = $pdo->prepare("SELECT shop_id, name AS business_name, distributor_id, created_at FROM shop WHERE distributor_id = ?");
    $shopStmt->execute([$distributor_id]);
    $shops = $shopStmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Get orders for each shop
    $shopOrders = [];
    foreach ($shops as $shop) {
        $orderStmt = $pdo->prepare("SELECT COUNT(*) as order_count, SUM(total_amount) as total_revenue FROM orders WHERE shop_id = ?");
        $orderStmt->execute([$shop['shop_id']]);
        $orderData = $orderStmt->fetch(PDO::FETCH_ASSOC);
        
        $shopOrders[] = [
            'shop_id' => intval($shop['shop_id']),
            'business_name' => $shop['business_name'],
            'order_count' => intval($orderData['order_count']),
            'total_revenue' => floatval($orderData['total_revenue'] ?? 0),
            'created_at' => $shop['created_at']
        ];
    }
    
    // Check if shop_id = 1 exists and who owns it
    $shop1Stmt = $pdo->prepare("SELECT shop_id, distributor_id, name AS business_name FROM shop WHERE shop_id = 1");
    $shop1Stmt->execute();
    $shop1 = $shop1Stmt->fetch(PDO::FETCH_ASSOC);
    
    // Get all shops to see the distribution
    $allShopsStmt = $pdo->query("
        SELECT s.shop_id, s.distributor_id, s.name AS business_name, d.name as distributor_name, d.email,
               COUNT(o.order_id) as order_count
        FROM shop s
        LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
        LEFT JOIN orders o ON s.shop_id = o.shop_id
        GROUP BY s.shop_id, s.distributor_id, s.name, d.name, d.email
        ORDER BY s.shop_id
    ");
    $allShops = $allShopsStmt->fetchAll(PDO::FETCH_ASSOC);
    
    echo json_encode([
        'success' => true,
        'distributor' => $distributor,
        'shops_for_this_distributor' => $shopOrders,
        'shop_id_1_info' => $shop1 ? [
            'shop_id' => intval($shop1['shop_id']),
            'distributor_id' => intval($shop1['distributor_id']),
            'business_name' => $shop1['business_name']
        ] : null,
        'all_shops_in_database' => $allShops,
        'diagnosis' => [
            'has_multiple_shops' => count($shops) > 1,
            'shop_count' => count($shops),
            'should_have_shop_id' => count($shops) > 0 ? intval($shops[0]['shop_id']) : null
        ]
    ]);
    
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

