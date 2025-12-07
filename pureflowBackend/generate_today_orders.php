<?php
/**
 * Script to generate exactly 85 completed orders for a specific date
 * Creates realistic order data with proper structure:
 * - Orders table entries (exactly 85 completed orders)
 * - Order items table entries
 * - Delivery records for completed orders
 * - Payment distribution: 98% paid, 2% unpaid (debt)
 * - All orders are completed status with the specified date
 * 
 * Usage: Access via browser or GET request
 * Parameters:
 *   - shop_id (optional, default: 4) - Shop ID to generate orders for
 *   - date (optional, default: today) - Date to generate orders for (format: YYYY-MM-DD)
 * 
 * Examples:
 *   - generate_today_orders.php (generates for today, shop_id=4)
 *   - generate_today_orders.php?date=2024-12-05 (generates for Dec 5, 2024)
 *   - generate_today_orders.php?shop_id=4&date=2024-12-05 (generates for shop 4, Dec 5, 2024)
 */

ob_start();
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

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
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php: " . substr($dbOutput, 0, 100));
    }
    ob_start();
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'error' => 'Database connection failed: ' . $e->getMessage(),
        'file' => __FILE__,
        'line' => __LINE__
    ]);
    error_log("Database connection error in generate_today_orders.php: " . $e->getMessage());
    exit;
}

// Configuration - Default to shop_id = 4
$requested_shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4;

// Get date - can be specified via 'date' parameter (format: YYYY-MM-DD) or defaults to today
// IMPORTANT: To generate for a specific date, use ?date=YYYY-MM-DD (e.g., ?date=2025-12-05)
$target_date = isset($_GET['date']) ? $_GET['date'] : date('Y-m-d');
$isDefaultDate = !isset($_GET['date']);

// Log which date is being used
if ($isDefaultDate) {
    error_log("generate_today_orders.php: WARNING - No date parameter provided, using today's date: $target_date");
    error_log("generate_today_orders.php: To generate for December 5, 2025, use: ?date=2025-12-05");
} else {
    error_log("generate_today_orders.php: Date parameter provided: $target_date");
}

// Validate date format
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $target_date)) {
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid date format. Use YYYY-MM-DD (e.g., 2024-12-05)'
    ]);
    exit;
}

// Parse the target date
$dateParts = explode('-', $target_date);
$year = (int)$dateParts[0];
$month = (int)$dateParts[1];
$day = (int)$dateParts[2];

// Validate date is valid
if (!checkdate($month, $day, $year)) {
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid date: ' . $target_date
    ]);
    exit;
}

$today = $target_date; // Use target_date for queries

// Verify shop exists
try {
    $shopCheck = $pdo->prepare("SELECT shop_id, distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
    $shopCheck->execute([$requested_shop_id]);
    $shop = $shopCheck->fetch(PDO::FETCH_ASSOC);
    
    if (!$shop) {
        // If shop_id 4 doesn't exist, try to get first available shop
        if ($requested_shop_id == 4) {
            $fallbackShop = $pdo->query("SELECT shop_id, distributor_id FROM shop LIMIT 1")->fetch(PDO::FETCH_ASSOC);
            if ($fallbackShop) {
                $shop = $fallbackShop;
                error_log("Shop ID 4 not found, using fallback shop_id: " . $shop['shop_id']);
            } else {
                ob_end_clean();
                http_response_code(404);
                echo json_encode([
                    'success' => false, 
                    'error' => "Shop with shop_id=$requested_shop_id not found, and no shops exist in database.",
                    'shop_id_requested' => $requested_shop_id
                ]);
                exit;
            }
        } else {
            ob_end_clean();
            http_response_code(404);
            echo json_encode([
                'success' => false, 
                'error' => "Shop with shop_id=$requested_shop_id not found.",
                'shop_id_requested' => $requested_shop_id
            ]);
            exit;
        }
    }
    
    $shop_id = intval($shop['shop_id']);
    $distributor_id = intval($shop['distributor_id']);
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Error checking shop: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine()
    ]);
    error_log("Error checking shop in generate_today_orders.php: " . $e->getMessage());
    exit;
}

// Get rider for this distributor (optional)
$riderCheck = $pdo->prepare("SELECT rider_id FROM rider WHERE distributor_id = ? LIMIT 1");
$riderCheck->execute([$distributor_id]);
$riderResult = $riderCheck->fetch(PDO::FETCH_ASSOC);
$rider_id = $riderResult ? intval($riderResult['rider_id']) : null;

// Get existing consumers
$consumersStmt = $pdo->query("SELECT consumer_id FROM consumer LIMIT 100");
$consumers = $consumersStmt->fetchAll(PDO::FETCH_COLUMN);

if (empty($consumers)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'No consumers found. Please create at least one consumer first.']);
    exit;
}

// Get containers for this shop
$containersStmt = $pdo->prepare("SELECT container_id, price_with_container, price_refill FROM container WHERE shop_id = ?");
$containersStmt->execute([$shop_id]);
$containers = $containersStmt->fetchAll(PDO::FETCH_ASSOC);

if (empty($containers)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => "No containers found for shop_id=$shop_id. Please add containers first."]);
    exit;
}

// Get addresses for consumers
$addressesStmt = $pdo->query("SELECT address_id, consumer_id, latitude, longitude FROM address WHERE latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 100");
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
foreach ($consumers as $consumer_id) {
    if (!isset($consumerAddresses[$consumer_id]) || empty($consumerAddresses[$consumer_id])) {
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

$purchaseTypes = ['with_container', 'refill'];
$ordersCreated = 0;
$orderItemsCreated = 0;
$deliveriesCreated = 0;
$paidCount = 0;
$unpaidCount = 0;
$errors = [];

// Generate exactly 85 completed orders for today
$targetOrders = 85;

for ($i = 0; $i < $targetOrders; $i++) {
    try {
        $pdo->beginTransaction();
        
        // Select random consumer
        $consumer_id = $consumers[array_rand($consumers)];
        
        // Get address for this consumer
        if (isset($consumerAddresses[$consumer_id]) && !empty($consumerAddresses[$consumer_id])) {
            $address_id = $consumerAddresses[$consumer_id][array_rand($consumerAddresses[$consumer_id])];
        } else {
            // Create default address
            $defaultLat = 14.0687932 + (rand(-1000, 1000) / 100000);
            $defaultLng = 120.6259220 + (rand(-1000, 1000) / 100000);
            $insertAddr = $pdo->prepare("INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, 'Default Address', '09000000000', 'Sample Street', 'Sample Barangay', 'Tuy', 'Batangas', '4212', ?, ?, 1)");
            $insertAddr->execute([$consumer_id, $defaultLat, $defaultLng]);
            $address_id = $pdo->lastInsertId();
            $addressCoordinates[$address_id] = ['latitude' => $defaultLat, 'longitude' => $defaultLng];
        }
        
        // Select random container
        $container = $containers[array_rand($containers)];
        $container_id = $container['container_id'];
        
        // Quantity distribution (most orders are 1-2)
        $quantityChance = rand(1, 100);
        if ($quantityChance <= 60) {
            $quantity = 1;
        } elseif ($quantityChance <= 85) {
            $quantity = 2;
        } else {
            $quantity = 3;
        }
        
        // Purchase type distribution (70% refill, 30% with container)
        $purchaseType = (rand(1, 100) <= 70) ? 'refill' : 'with_container';
        
        // Calculate price based on actual container prices
        $pricePerUnit = $purchaseType === 'with_container' 
            ? floatval($container['price_with_container'] ?? 0)
            : floatval($container['price_refill'] ?? 0);
        
        if ($pricePerUnit <= 0) {
            $pricePerUnit = $purchaseType === 'with_container' ? 150.00 : 50.00;
        }
        
        $total_amount = $pricePerUnit * $quantity;
        
        // Generate random time for today (spread throughout the day)
        $hour = rand(8, 20); // Random hour between 8 AM and 8 PM
        $minute = rand(0, 59);
        $second = rand(0, 59);
        $orderDateTime = sprintf("%04d-%02d-%02d %02d:%02d:%02d", $year, $month, $day, $hour, $minute, $second);
        
        // All orders are completed
        $status = 'Completed';
        
        // Payment distribution: 98% paid, 2% unpaid
        $paymentRoll = rand(1, 100);
        $isPaid = ($paymentRoll <= 98);
        
        if ($isPaid) {
            $payment_status = 'paid';
            $payment_amount = $total_amount;
            $payment_received = 1; // Boolean: 1 = received
            $outstanding_balance = 0;
            $unpaid_reason = null;
            $paidCount++;
        } else {
            $payment_status = 'unpaid';
            $payment_amount = null; // Not paid yet
            $payment_received = 0; // Boolean: 0 = not received
            $outstanding_balance = $total_amount;
            $unpaid_reason = 'Pending payment'; // Reason for unpaid
            $unpaidCount++;
        }
        
        // Insert order
        $insertOrder = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, is_scheduled, order_date, address_id, rider_id) VALUES (?, ?, ?, ?, 0, ?, ?, ?)");
        $insertOrder->execute([$consumer_id, $shop_id, $total_amount, $status, $orderDateTime, $address_id, $rider_id]);
        $order_id = $pdo->lastInsertId();
        $ordersCreated++;
        
        // Insert order item
        $insertItem = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) VALUES (?, ?, ?, ?, ?)");
        $insertItem->execute([$order_id, $container_id, $quantity, $pricePerUnit, $purchaseType]);
        $orderItemsCreated++;
        
        // Create delivery_record for all orders (all are completed)
        $deliveryLat = $addressCoordinates[$address_id]['latitude'] ?? 14.0687932;
        $deliveryLng = $addressCoordinates[$address_id]['longitude'] ?? 120.6259220;
        
        // Determine time slot based on hour
        $orderHour = (int)date('H', strtotime($orderDateTime));
        if ($orderHour >= 6 && $orderHour < 12) {
            $timeSlot = 'Morning';
        } elseif ($orderHour >= 12 && $orderHour < 18) {
            $timeSlot = 'Afternoon';
        } else {
            $timeSlot = 'Evening';
        }
        
        $insertDelivery = $pdo->prepare("INSERT INTO delivery_record (order_id, rider_id, delivery_date, status, time_slot, payment_status, payment_amount, payment_received, outstanding_balance, unpaid_reason, delivery_latitude, delivery_longitude, actual_delivery_time) VALUES (?, ?, ?, 'Delivered', ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $insertDelivery->execute([
            $order_id,
            $rider_id,
            $orderDateTime,
            $timeSlot,
            $payment_status,
            $payment_amount,
            $payment_received, // Boolean: 0 or 1
            $outstanding_balance,
            $unpaid_reason,
            $deliveryLat,
            $deliveryLng,
            $orderDateTime // actual_delivery_time (same as delivery_date for completed orders)
        ]);
        $deliveriesCreated++;
        
        $pdo->commit();
        
    } catch (Exception $e) {
        $pdo->rollBack();
        $errors[] = "Error creating order #" . ($i + 1) . ": " . $e->getMessage();
        error_log("Error in generate_today_orders: " . $e->getMessage());
    }
}

// Verify the orders were actually created in all three tables
$verification = ['total_orders' => 0, 'completed_orders' => 0, 'total_revenue' => 0, 'earliest_order' => null, 'latest_order' => null];
$verificationItems = ['total_order_items' => 0, 'total_quantity' => 0, 'total_items_value' => 0];
$verificationDelivery = ['total_delivery_records' => 0, 'delivered_count' => 0, 'paid_count' => 0, 'unpaid_count' => 0];
$distVerification = [];

try {
    $verifyStmt = $pdo->prepare("
        SELECT 
            COUNT(*) as total_orders,
            COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed_orders,
            COALESCE(SUM(total_amount), 0) as total_revenue,
            MIN(order_date) as earliest_order,
            MAX(order_date) as latest_order
        FROM orders 
        WHERE shop_id = ? 
        AND DATE(order_date) = ?
    ");
    $verifyStmt->execute([$shop_id, $today]);
    $verification = $verifyStmt->fetch(PDO::FETCH_ASSOC) ?: $verification;
} catch (Exception $e) {
    error_log("Error verifying orders table: " . $e->getMessage());
}

try {
    // Verify order_items were created
    $verifyItemsStmt = $pdo->prepare("
        SELECT 
            COUNT(*) as total_order_items,
            SUM(quantity) as total_quantity,
            COALESCE(SUM(price * quantity), 0) as total_items_value
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.order_id
        WHERE o.shop_id = ? 
        AND DATE(o.order_date) = ?
    ");
    $verifyItemsStmt->execute([$shop_id, $today]);
    $verificationItems = $verifyItemsStmt->fetch(PDO::FETCH_ASSOC) ?: $verificationItems;
} catch (Exception $e) {
    error_log("Error verifying order_items table: " . $e->getMessage());
}

try {
    // Verify delivery_record entries were created
    $verifyDeliveryStmt = $pdo->prepare("
        SELECT 
            COUNT(*) as total_delivery_records,
            COUNT(CASE WHEN status = 'Delivered' THEN 1 END) as delivered_count,
            COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_count,
            COUNT(CASE WHEN payment_status = 'unpaid' THEN 1 END) as unpaid_count
        FROM delivery_record dr
        JOIN orders o ON dr.order_id = o.order_id
        WHERE o.shop_id = ? 
        AND DATE(o.order_date) = ?
    ");
    $verifyDeliveryStmt->execute([$shop_id, $today]);
    $verificationDelivery = $verifyDeliveryStmt->fetch(PDO::FETCH_ASSOC) ?: $verificationDelivery;
} catch (Exception $e) {
    error_log("Error verifying delivery_record table: " . $e->getMessage());
}

try {
    // Also check by distributor_id
    $verifyDistStmt = $pdo->prepare("
        SELECT 
            o.shop_id,
            COUNT(*) as order_count,
            COALESCE(SUM(o.total_amount), 0) as total_revenue
        FROM orders o
        JOIN shop s ON o.shop_id = s.shop_id
        WHERE s.distributor_id = ?
        AND DATE(o.order_date) = ?
        GROUP BY o.shop_id
    ");
    $verifyDistStmt->execute([$distributor_id, $today]);
    $distVerification = $verifyDistStmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Exception $e) {
    error_log("Error verifying distributor orders: " . $e->getMessage());
}

try {
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => "Generated exactly 85 completed orders for date: $today" . ($isDefaultDate ? " (today - no date parameter provided)" : " (date parameter: $target_date)"),
    'summary' => [
        'orders_created' => $ordersCreated,
        'order_items_created' => $orderItemsCreated,
        'deliveries_created' => $deliveriesCreated,
        'shop_id' => $shop_id,
        'distributor_id' => $distributor_id,
        'date' => $today,
        'paid_orders' => $paidCount,
        'unpaid_orders' => $unpaidCount,
        'payment_distribution' => [
            'paid_percentage' => $ordersCreated > 0 ? round(($paidCount / $ordersCreated) * 100, 2) : 0,
            'unpaid_percentage' => $ordersCreated > 0 ? round(($unpaidCount / $ordersCreated) * 100, 2) : 0
        ],
        'errors' => count($errors)
    ],
    'verification' => [
        'orders_table' => [
            'total_orders_in_db' => intval($verification['total_orders'] ?? 0),
            'completed_orders_in_db' => intval($verification['completed_orders'] ?? 0),
            'total_revenue_in_db' => floatval($verification['total_revenue'] ?? 0),
            'earliest_order' => $verification['earliest_order'] ?? null,
            'latest_order' => $verification['latest_order'] ?? null
        ],
        'order_items_table' => [
            'total_order_items' => intval($verificationItems['total_order_items'] ?? 0),
            'total_quantity' => intval($verificationItems['total_quantity'] ?? 0),
            'total_items_value' => floatval($verificationItems['total_items_value'] ?? 0)
        ],
        'delivery_record_table' => [
            'total_delivery_records' => intval($verificationDelivery['total_delivery_records'] ?? 0),
            'delivered_count' => intval($verificationDelivery['delivered_count'] ?? 0),
            'paid_count' => intval($verificationDelivery['paid_count'] ?? 0),
            'unpaid_count' => intval($verificationDelivery['unpaid_count'] ?? 0)
        ],
        'distributor_verification' => $distVerification
    ],
    'errors' => $errors
], JSON_PRETTY_PRINT);

    // Log verification for debugging
    error_log("Generate Today Orders - Shop ID: $shop_id, Distributor ID: $distributor_id, Date: $today");
    error_log("Generate Today Orders - Created: $ordersCreated, Verified in DB: " . ($verification['total_orders'] ?? 0));
    error_log("Generate Today Orders - Revenue Created: " . ($verification['total_revenue'] ?? 0));
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Error generating response: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ]);
    error_log("Error in generate_today_orders.php response: " . $e->getMessage());
}
?>

