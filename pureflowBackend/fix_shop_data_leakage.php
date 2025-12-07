<?php
/**
 * Diagnostic and Fix Script for Shop Data Leakage Issue
 * This script helps identify and fix orders that might be showing in wrong shops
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

$action = $_GET['action'] ?? 'diagnose';
$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;

try {
    if ($action === 'diagnose') {
        // Diagnose: Check for data integrity issues
        
        // 1. Check if any orders have invalid shop_id
        $invalidOrders = $pdo->query("
            SELECT COUNT(*) as count 
            FROM orders 
            WHERE shop_id IS NULL OR shop_id = 0 OR shop_id NOT IN (SELECT shop_id FROM shop)
        ")->fetch(PDO::FETCH_ASSOC);
        
        // 2. Check if multiple shops exist for same distributor
        $duplicateShops = $pdo->query("
            SELECT distributor_id, COUNT(*) as shop_count
            FROM shop
            GROUP BY distributor_id
            HAVING shop_count > 1
        ")->fetchAll(PDO::FETCH_ASSOC);
        
        // 3. Get all shops and their order counts
        $allShops = $pdo->query("
            SELECT s.shop_id, s.distributor_id, s.name AS business_name, 
                   d.name as distributor_name, d.email as distributor_email,
                   COUNT(o.order_id) as order_count
            FROM shop s
            LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
            LEFT JOIN orders o ON s.shop_id = o.shop_id
            GROUP BY s.shop_id, s.distributor_id, s.name, d.name, d.email
            ORDER BY s.shop_id
        ")->fetchAll(PDO::FETCH_ASSOC);
        
        // 4. If distributor_id provided, show their specific data
        $distributorData = null;
        if ($distributor_id) {
            $distStmt = $pdo->prepare("
                SELECT s.shop_id, s.name AS business_name, 
                       COUNT(o.order_id) as order_count,
                       GROUP_CONCAT(DISTINCT o.order_id ORDER BY o.order_id) as order_ids
                FROM shop s
                LEFT JOIN orders o ON s.shop_id = o.shop_id
                WHERE s.distributor_id = ?
                GROUP BY s.shop_id, s.name
            ");
            $distStmt->execute([$distributor_id]);
            $distributorData = $distStmt->fetchAll(PDO::FETCH_ASSOC);
        }
        
        echo json_encode([
            'success' => true,
            'diagnosis' => [
                'invalid_orders' => intval($invalidOrders['count']),
                'duplicate_shops' => $duplicateShops,
                'all_shops' => $allShops,
                'distributor_data' => $distributorData
            ]
        ]);
        
    } else if ($action === 'verify' && $distributor_id) {
        // Verify: Check if a specific distributor's shop_id is correct
        $stmt = $pdo->prepare("
            SELECT s.shop_id, s.name AS business_name, s.distributor_id,
                   COUNT(o.order_id) as order_count
            FROM shop s
            LEFT JOIN orders o ON s.shop_id = o.shop_id
            WHERE s.distributor_id = ?
            GROUP BY s.shop_id, s.name, s.distributor_id
        ");
        $stmt->execute([$distributor_id]);
        $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        if (count($shops) === 0) {
            echo json_encode(['success' => false, 'error' => 'No shop found for this distributor']);
        } else if (count($shops) > 1) {
            echo json_encode([
                'success' => false, 
                'error' => 'Multiple shops found for this distributor!',
                'shops' => $shops
            ]);
        } else {
            $shop = $shops[0];
            echo json_encode([
                'success' => true,
                'shop_id' => intval($shop['shop_id']),
                'shop_name' => $shop['business_name'],
                'order_count' => intval($shop['order_count']),
                'distributor_id' => intval($shop['distributor_id'])
            ]);
        }
    } else {
        echo json_encode(['success' => false, 'error' => 'Invalid action or missing distributor_id']);
    }
    
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

