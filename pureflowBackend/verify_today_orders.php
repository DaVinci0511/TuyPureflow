<?php
/**
 * Verification script to check if today's orders exist in the database
 * Helps diagnose why orders might not appear in the dashboard
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

try {
    require_once 'db.php';
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$today = date('Y-m-d');
$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;

$results = [];

// 1. Check all orders from today (all shops)
$allTodayStmt = $pdo->prepare("
    SELECT 
        o.shop_id,
        s.distributor_id,
        COUNT(*) as total_orders,
        COUNT(CASE WHEN o.status = 'Completed' THEN 1 END) as completed_orders,
        COALESCE(SUM(o.total_amount), 0) as total_revenue,
        MIN(o.order_date) as earliest,
        MAX(o.order_date) as latest
    FROM orders o
    LEFT JOIN shop s ON o.shop_id = s.shop_id
    WHERE DATE(o.order_date) = ?
    GROUP BY o.shop_id, s.distributor_id
    ORDER BY o.shop_id
");
$allTodayStmt->execute([$today]);
$results['all_orders_today'] = $allTodayStmt->fetchAll(PDO::FETCH_ASSOC);

// 2. If distributor_id provided, check their shops
if ($distributor_id) {
    $distShopsStmt = $pdo->prepare("
        SELECT shop_id, distributor_id 
        FROM shop 
        WHERE distributor_id = ?
    ");
    $distShopsStmt->execute([$distributor_id]);
    $distShops = $distShopsStmt->fetchAll(PDO::FETCH_ASSOC);
    $shop_ids = array_column($distShops, 'shop_id');
    
    $results['distributor_shops'] = $distShops;
    
    if (!empty($shop_ids)) {
        $placeholders = implode(',', array_fill(0, count($shop_ids), '?'));
        $distOrdersStmt = $pdo->prepare("
            SELECT 
                shop_id,
                COUNT(*) as total_orders,
                COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed_orders,
                COALESCE(SUM(total_amount), 0) as total_revenue
            FROM orders 
            WHERE shop_id IN ($placeholders)
            AND DATE(order_date) = ?
            GROUP BY shop_id
        ");
        $params = array_merge($shop_ids, [$today]);
        $distOrdersStmt->execute($params);
        $results['distributor_orders_today'] = $distOrdersStmt->fetchAll(PDO::FETCH_ASSOC);
    }
}

// 3. Check recent orders (last 10) to see what's in the database
$recentStmt = $pdo->prepare("
    SELECT 
        order_id,
        shop_id,
        consumer_id,
        total_amount,
        status,
        order_date,
        DATE(order_date) as order_date_only
    FROM orders 
    WHERE DATE(order_date) = ?
    ORDER BY order_date DESC
    LIMIT 10
");
$recentStmt->execute([$today]);
$results['sample_orders'] = $recentStmt->fetchAll(PDO::FETCH_ASSOC);

echo json_encode([
    'success' => true,
    'date_checked' => $today,
    'distributor_id' => $distributor_id,
    'results' => $results
], JSON_PRETTY_PRINT);
?>

