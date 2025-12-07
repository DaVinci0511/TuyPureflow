<?php
/**
 * Script to generate historical order data for September - December 2025
 * Creates realistic order data with proper structure:
 * - Orders table entries
 * - Order items table entries
 * - Delivery records for all completed orders
 * - All orders are Completed and Paid
 * - 80-100 orders per day
 * 
 * Usage: Access via browser or POST request
 * Optional parameters: shop_id (default: 4)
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
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// Configuration
$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4;

// Generate data for Sept 1 - Dec 1, 2025 (yesterday - since today is Dec 2)
// Only generate historical data (excludes today)
$target_months = [
    ['year' => 2025, 'month' => 9, 'name' => 'September', 'end_day' => 30],  // Sept 1-30
    ['year' => 2025, 'month' => 10, 'name' => 'October', 'end_day' => 31],   // Oct 1-31
    ['year' => 2025, 'month' => 11, 'name' => 'November', 'end_day' => 30],  // Nov 1-30
    ['year' => 2025, 'month' => 12, 'name' => 'December', 'end_day' => 1],   // Dec 1 only (yesterday)
];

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
$errors = [];
$daysProcessed = 0;

// Generate orders for each month
foreach ($target_months as $monthData) {
    $year = $monthData['year'];
    $month = $monthData['month'];
    $daysInMonth = cal_days_in_month(CAL_GREGORIAN, $month, $year);
    
    // Determine last day to generate (Dec 1 only for December, full month for others)
    $lastDay = isset($monthData['end_day']) ? $monthData['end_day'] : $daysInMonth;
    
    // Generate orders for each day of the month (up to lastDay)
    for ($day = 1; $day <= $lastDay; $day++) {
        // Generate orders per day (80-100 orders per day)
        $ordersPerDay = rand(80, 100);
        $daysProcessed++;
        
        for ($i = 0; $i < $ordersPerDay; $i++) {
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
                
                // Generate random time for the day
                $hour = rand(8, 20);
                $minute = rand(0, 59);
                $second = rand(0, 59);
                $orderDateTime = sprintf("%04d-%02d-%02d %02d:%02d:%02d", $year, $month, $day, $hour, $minute, $second);
                
                // All orders are completed and paid
                $status = 'Completed';
                $isCompleted = true;
                
                // Insert order
                $insertOrder = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, is_scheduled, order_date, address_id, rider_id) VALUES (?, ?, ?, ?, 0, ?, ?, ?)");
                $insertOrder->execute([$consumer_id, $shop_id, $total_amount, $status, $orderDateTime, $address_id, $rider_id]);
                $order_id = $pdo->lastInsertId();
                $ordersCreated++;
                
                // Insert order item
                $insertItem = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) VALUES (?, ?, ?, ?, ?)");
                $insertItem->execute([$order_id, $container_id, $quantity, $pricePerUnit, $purchaseType]);
                $orderItemsCreated++;
                
                // Create delivery_record for all orders (all are completed and paid)
                // All orders are paid
                $payment_status = 'paid';
                $payment_amount = $total_amount;
                $payment_received = 1; // Boolean: 1 = received
                $outstanding_balance = 0;
                $unpaid_reason = null;
                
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
                $errors[] = "Error creating order for $orderDateTime: " . $e->getMessage();
                error_log("Error in generate_sept_dec_2025_orders: " . $e->getMessage());
            }
        }
    }
}

ob_end_clean();
echo json_encode([
    'success' => true,
    'message' => 'Orders generated successfully for Sept - Dec 1, 2025',
    'summary' => [
        'period' => 'September 1 - December 1, 2025',
        'days_processed' => $daysProcessed,
        'orders_created' => $ordersCreated,
        'order_items_created' => $orderItemsCreated,
        'deliveries_created' => $deliveriesCreated,
        'shop_id' => $shop_id,
        'orders_per_day_range' => '80-100',
        'errors' => count($errors)
    ],
    'errors' => $errors
], JSON_PRETTY_PRINT);
?>

