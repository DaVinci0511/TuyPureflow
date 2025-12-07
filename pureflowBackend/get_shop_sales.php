<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : null;
    
    if (!$shop_id) {
        echo json_encode(['success' => false, 'error' => 'Missing shop_id parameter.']);
        exit;
    }
    
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Get total revenue from all completed orders
        $stmt = $pdo->prepare("
            SELECT 
                COALESCE(SUM(total_amount), 0) as total_revenue,
                COUNT(*) as total_orders
            FROM orders 
            WHERE shop_id = ? AND status = 'Completed'
        ");
        $stmt->execute([$shop_id]);
        $result = $stmt->fetch(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'success' => true,
            'total_revenue' => floatval($result['total_revenue']),
            'total_orders' => intval($result['total_orders'])
        ]);
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?>

