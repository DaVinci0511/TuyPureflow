<?php
/**
 * Script to generate completed orders dataset for December 3, 4, 5, and 6
 * Generates:
 * - Exactly 100 completed orders TOTAL (distributed across the 4 days)
 * - All orders are Completed status
 * - All orders are Paid (100% payment received)
 * - Creates delivery_record entries with payment information
 * 
 * Usage: Access via browser or GET request
 * Example: http://localhost/pureflowBackend/generate_dec4_5_6_orders.php
 */

// Start output buffering first
ob_start();

// Error reporting - log errors but don't display them
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

// Set headers before any output
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit(0);
}

try {
    require_once 'db.php';
    // Clear any output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in generate_dec4_5_6_orders: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'error' => 'Database connection failed: ' . $e->getMessage(),
        'type' => get_class($e)
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// Configuration
$target_dates = ['2024-12-03', '2024-12-04', '2024-12-05', '2024-12-06'];
$total_orders = 100; // Exactly 100 orders total

// Distribute orders evenly across 4 days, ensuring total equals exactly 100
$base_orders_per_day = floor($total_orders / 4);
$remainder = $total_orders % 4;
$orders_per_day = [
    $base_orders_per_day + ($remainder >= 1 ? 1 : 0), // Day 1 (Dec 3)
    $base_orders_per_day + ($remainder >= 2 ? 1 : 0), // Day 2 (Dec 4)
    $base_orders_per_day + ($remainder >= 3 ? 1 : 0), // Day 3 (Dec 5)
    $base_orders_per_day // Day 4 (Dec 6)
];

// Get shop_id from request or use default shop_id = 4
$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4;

// Verify shop exists
$shopCheck = $pdo->prepare("SELECT shop_id, distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
$shopCheck->execute([$shop_id]);
$shop = $shopCheck->fetch(PDO::FETCH_ASSOC);
if (!$shop) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => "Shop with shop_id=$shop_id not found."]);
    exit;
}
$distributor_id = intval($shop['distributor_id']);

try {
    // Verify rider exists or get first available rider
    $riderCheck = $pdo->prepare("SELECT rider_id FROM rider WHERE distributor_id = ? LIMIT 1");
    $riderCheck->execute([$distributor_id]);
    $rider = $riderCheck->fetch(PDO::FETCH_ASSOC);
    if (!$rider) {
        $riderCheck2 = $pdo->query("SELECT rider_id FROM rider LIMIT 1");
        $rider = $riderCheck2->fetch(PDO::FETCH_ASSOC);
    }
    if (!$rider) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'No riders found. Please create a rider first.']);
        exit;
    }
    $rider_id = intval($rider['rider_id']);
    
    // Get existing consumers
    $consumersStmt = $pdo->query("SELECT consumer_id FROM consumer LIMIT 50");
    $consumers = $consumersStmt->fetchAll(PDO::FETCH_COLUMN);
    
    if (empty($consumers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'No consumers found. Please create at least one consumer first.']);
        exit;
    }
    
    // Get containers for this shop with actual prices
    $containersStmt = $pdo->prepare("SELECT container_id, price_with_container, price_refill FROM container WHERE shop_id = ?");
    $containersStmt->execute([$shop_id]);
    $containers = $containersStmt->fetchAll(PDO::FETCH_ASSOC);
    
    if (empty($containers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => "No containers found for shop_id=$shop_id. Please add containers first."]);
        exit;
    }
    
    // Get addresses for consumers with coordinates
    $addressesStmt = $pdo->query("SELECT address_id, consumer_id, latitude, longitude FROM address WHERE latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 50");
    $addresses = $addressesStmt->fetchAll(PDO::FETCH_ASSOC);
    $consumerAddresses = [];
    $addressCoordinates = [];
    
    foreach ($addresses as $addr) {
        if (!isset($consumerAddresses[$addr['consumer_id']])) {
            $consumerAddresses[$addr['consumer_id']] = [];
        }
        $consumerAddresses[$addr['consumer_id']][] = $addr['address_id'];
        $addressCoordinates[$addr['address_id']] = [
            'latitude' => floatval($addr['latitude']),
            'longitude' => floatval($addr['longitude'])
        ];
    }
    
    // Create default addresses for consumers without addresses
    if (empty($addresses)) {
        foreach ($consumers as $consumer_id) {
            $defaultLat = 14.0687932 + (rand(-1000, 1000) / 100000);
            $defaultLng = 120.6259220 + (rand(-1000, 1000) / 100000);
            $insertAddr = $pdo->prepare("INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, 'Default Address', '09000000000', 'Sample Street', 'Sample Barangay', 'Tuy', 'Batangas', '4212', ?, ?, 1)");
            $insertAddr->execute([$consumer_id, $defaultLat, $defaultLng]);
            $address_id = $pdo->lastInsertId();
            
            if (!isset($consumerAddresses[$consumer_id])) {
                $consumerAddresses[$consumer_id] = [];
            }
            $consumerAddresses[$consumer_id][] = $address_id;
            $addressCoordinates[$address_id] = [
                'latitude' => $defaultLat,
                'longitude' => $defaultLng
            ];
        }
    }
    
    $ordersCreated = 0;
    $errors = [];
    $dateStats = [];
    
    // Generate orders for each date
    foreach ($target_dates as $dateIndex => $targetDate) {
        $ordersForDate = $orders_per_day[$dateIndex];
        $dateStats[$targetDate] = ['created' => 0, 'errors' => 0];
        
        for ($i = 0; $i < $ordersForDate; $i++) {
            try {
                // Random consumer
                $consumer_id = $consumers[array_rand($consumers)];
                
                // Get or create address for consumer
                $address_id = null;
                if (isset($consumerAddresses[$consumer_id]) && !empty($consumerAddresses[$consumer_id])) {
                    $address_id = $consumerAddresses[$consumer_id][array_rand($consumerAddresses[$consumer_id])];
                } else {
                    // Create default address
                    $defaultLat = 14.0687932 + (rand(-1000, 1000) / 100000);
                    $defaultLng = 120.6259220 + (rand(-1000, 1000) / 100000);
                    $insertAddr = $pdo->prepare("INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, 'Default Address', '09000000000', 'Sample Street', 'Sample Barangay', 'Tuy', 'Batangas', '4212', ?, ?, 1)");
                    $insertAddr->execute([$consumer_id, $defaultLat, $defaultLng]);
                    $address_id = $pdo->lastInsertId();
                    $consumerAddresses[$consumer_id][] = $address_id;
                    $addressCoordinates[$address_id] = ['latitude' => $defaultLat, 'longitude' => $defaultLng];
                }
                
                // Random container
                $container = $containers[array_rand($containers)];
                $container_id = $container['container_id'];
                
                // Random quantity (1-5)
                $quantity = rand(1, 5);
                
                // Random purchase type (with container or refill)
                $isRefill = (rand(1, 100) <= 30); // 30% refill, 70% with container
                $price = $isRefill 
                    ? floatval($container['price_refill'] ?? $container['price_with_container'] ?? 50)
                    : floatval($container['price_with_container'] ?? $container['price_refill'] ?? 100);
                
                $total_amount = $price * $quantity;
                
                // All orders are completed status
                $status = 'Completed';
                
                // Generate random time for the order (between 8 AM and 8 PM)
                $hour = rand(8, 20);
                $minute = rand(0, 59);
                $second = rand(0, 59);
                $orderDateTime = "$targetDate $hour:" . str_pad($minute, 2, '0', STR_PAD_LEFT) . ":" . str_pad($second, 2, '0', STR_PAD_LEFT);
                
                // Insert order
                $insertOrder = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, order_date, address_id) VALUES (?, ?, ?, ?, ?, ?)");
                $insertOrder->execute([
                    $consumer_id,
                    $shop_id,
                    $total_amount,
                    $status,
                    $orderDateTime,
                    $address_id
                ]);
                $order_id = $pdo->lastInsertId();
                
                // Insert order item
                $insertItem = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price) VALUES (?, ?, ?, ?)");
                $insertItem->execute([$order_id, $container_id, $quantity, $price]);
                
                // All orders are paid (100% payment received)
                $payment_status = 'paid';
                $payment_amount = $total_amount; // Full payment amount
                $payment_received = 1; // Payment received flag
                $outstanding_balance = 0; // No outstanding balance
                $unpaid_reason = null; // No unpaid reason
                
                // Delivery coordinates
                $deliveryLat = $addressCoordinates[$address_id]['latitude'] ?? 14.0687932;
                $deliveryLng = $addressCoordinates[$address_id]['longitude'] ?? 120.6259220;
                
                // Time slot (morning, afternoon, evening)
                $timeSlots = ['Morning', 'Afternoon', 'Evening'];
                $timeSlot = $timeSlots[array_rand($timeSlots)];
                
                // Insert delivery record
                $insertDelivery = $pdo->prepare("INSERT INTO delivery_record (order_id, rider_id, delivery_date, status, time_slot, payment_status, payment_amount, payment_received, outstanding_balance, unpaid_reason, delivery_latitude, delivery_longitude, actual_delivery_time) VALUES (?, ?, ?, 'Delivered', ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $insertDelivery->execute([
                    $order_id,
                    $rider_id,
                    $targetDate,
                    $timeSlot,
                    $payment_status,
                    $payment_amount,
                    $payment_received,
                    $outstanding_balance,
                    $unpaid_reason,
                    $deliveryLat,
                    $deliveryLng,
                    $orderDateTime
                ]);
                
                $ordersCreated++;
                $dateStats[$targetDate]['created']++;
                
            } catch (Exception $e) {
                $errorMsg = "Error creating order for date $targetDate: " . $e->getMessage();
                $errors[] = $errorMsg;
                error_log($errorMsg);
                $dateStats[$targetDate]['errors']++;
            }
        }
    }
    
    // Verification
    $verification = [];
    foreach ($target_dates as $targetDate) {
        $verifyStmt = $pdo->prepare("
            SELECT 
                COUNT(*) as total_orders,
                COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed_count,
                SUM(total_amount) as total_revenue
            FROM orders o
            WHERE o.shop_id = ? 
            AND DATE(o.order_date) = ?
        ");
        $verifyStmt->execute([$shop_id, $targetDate]);
        $verify = $verifyStmt->fetch(PDO::FETCH_ASSOC);
        
        // Verify payment status
        $verifyPaymentStmt = $pdo->prepare("
            SELECT 
                COUNT(*) as total_deliveries,
                COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_count,
                COUNT(CASE WHEN payment_status = 'unpaid' THEN 1 END) as unpaid_count
            FROM delivery_record dr
            JOIN orders o ON dr.order_id = o.order_id
            WHERE o.shop_id = ? 
            AND DATE(o.order_date) = ?
        ");
        $verifyPaymentStmt->execute([$shop_id, $targetDate]);
        $verifyPayment = $verifyPaymentStmt->fetch(PDO::FETCH_ASSOC);
        
        $verification[$targetDate] = [
            'total_orders' => intval($verify['total_orders'] ?? 0),
            'completed_orders' => intval($verify['completed_count'] ?? 0),
            'total_revenue' => floatval($verify['total_revenue'] ?? 0),
            'paid_deliveries' => intval($verifyPayment['paid_count'] ?? 0),
            'unpaid_deliveries' => intval($verifyPayment['unpaid_count'] ?? 0)
        ];
    }
    
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => "Generated $ordersCreated completed and paid orders for December 3, 4, 5, and 6",
        'summary' => [
            'total_orders_created' => $ordersCreated,
            'target_total' => $total_orders,
            'orders_per_day' => $orders_per_day,
            'dates' => $target_dates,
            'shop_id' => $shop_id,
            'distributor_id' => $distributor_id,
            'rider_id' => $rider_id,
            'all_paid' => true,
            'all_completed' => true,
            'errors' => count($errors)
        ],
        'date_statistics' => $dateStats,
        'verification' => $verification,
        'errors' => $errors
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Failed to generate orders: ' . $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ], JSON_UNESCAPED_UNICODE);
}

