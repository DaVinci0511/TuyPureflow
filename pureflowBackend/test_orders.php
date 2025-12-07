<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Test 1: Check if database connection works
    echo "Database connection successful\n";
    
    // Test 2: Check if orders table exists and has data
    $stmt = $pdo->query("SELECT COUNT(*) as total_orders FROM orders");
    $result = $stmt->fetch(PDO::FETCH_ASSOC);
    echo "Total orders in database: " . $result['total_orders'] . "\n";
    
    // Test 3: Check if shop table exists and has data
    $stmt = $pdo->query("SELECT COUNT(*) as total_shops FROM shop");
    $result = $stmt->fetch(PDO::FETCH_ASSOC);
    echo "Total shops in database: " . $result['total_shops'] . "\n";
    
    // Test 4: Show all shops with their distributor_ids
    $stmt = $pdo->query("SELECT shop_id, distributor_id FROM shop");
    $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo "Shops in database:\n";
    foreach ($shops as $shop) {
        echo "Shop ID: " . $shop['shop_id'] . ", Distributor ID: " . $shop['distributor_id'] . "\n";
    }
    
    // Test 5: Show all orders with their shop_ids
    $stmt = $pdo->query("SELECT order_id, shop_id, consumer_id, status, total_amount, order_date FROM orders LIMIT 10");
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo "Orders in database:\n";
    foreach ($orders as $order) {
        echo "Order ID: " . $order['order_id'] . ", Shop ID: " . $order['shop_id'] . ", Consumer ID: " . $order['consumer_id'] . ", Status: " . $order['status'] . ", Total: " . $order['total_amount'] . ", Order Date: " . $order['order_date'] . "\n";
    }
    
} catch(PDOException $e) {
    echo "Database error: " . $e->getMessage() . "\n";
} catch(Exception $e) {
    echo "General error: " . $e->getMessage() . "\n";
}
?>



