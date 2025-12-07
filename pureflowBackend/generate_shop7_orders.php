<?php
/**
 * Generate Sample Orders for Shop ID 4
 * 
 * Generates orders with the following pattern:
 * - 2023: 40-60 orders per day
 * - 2024: 60-80 orders per day
 * - 2025: 80-100 orders per day
 * 
 * Usage: 
 *   GET:  ?shop_id=4&action=generate
 *   POST: {"shop_id": 4, "action": "generate"}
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
        'error' => 'Database connection failed: ' . $e->getMessage()
    ]);
    exit;
}

$shop_id = 4; // Fixed to shop_id = 4
$rider_id = 2; // Default rider_id

// Verify shop_id exists
$shopCheck = $pdo->prepare("SELECT shop_id, distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
$shopCheck->execute([$shop_id]);
$shop = $shopCheck->fetch(PDO::FETCH_ASSOC);
if (!$shop) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => "Shop with shop_id=$shop_id not found."]);
    exit;
}
$distributor_id = intval($shop['distributor_id']);

// Verify rider_id exists
$riderCheck = $pdo->prepare("SELECT rider_id FROM rider WHERE rider_id = ? LIMIT 1");
$riderCheck->execute([$rider_id]);
if (!$riderCheck->fetch()) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => "Rider with rider_id=$rider_id not found. Please create the rider first."]);
    exit;
}

// Get existing consumers
$consumersStmt = $pdo->query("SELECT consumer_id FROM consumer LIMIT 50");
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

$purchaseTypes = ['with_container', 'refill'];

// Generate orders for 2023, 2024, and 2025
$years = [
    ['year' => 2023, 'min' => 40, 'max' => 60],
    ['year' => 2024, 'min' => 60, 'max' => 80],
    ['year' => 2025, 'min' => 80, 'max' => 100]
];

$ordersCreated = 0;
$deliveriesCreated = 0;
$errors = [];

foreach ($years as $yearData) {
    $year = $yearData['year'];
    $minOrders = $yearData['min'];
    $maxOrders = $yearData['max'];
    
    // Generate for all 12 months (or up to November 28 for 2025)
    $maxMonth = 12;
    if ($year == 2025) {
        $maxMonth = 11; // Only generate up to November for 2025
    }
    
    for ($month = 1; $month <= $maxMonth; $month++) {
        $daysInMonth = cal_days_in_month(CAL_GREGORIAN, $month, $year);
        
        // For 2025 November, only generate up to day 28
        if ($year == 2025 && $month == 11) {
            $daysInMonth = 28; // Only generate up to November 28
        }
        
        for ($day = 1; $day <= $daysInMonth; $day++) {
            $orderDate = sprintf("%04d-%02d-%02d", $year, $month, $day);
            $dayOfWeek = date('w', strtotime($orderDate));
            
            // Weekend multiplier (slightly higher orders on weekends)
            $weekendMultiplier = ($dayOfWeek == 0 || $dayOfWeek == 6) ? 1.1 : 1.0;
            
            // Summer seasonal multiplier (June, July, August = higher orders)
            // Summer months: 15-20% increase in orders
            $summerMultiplier = 1.0;
            if ($month == 6 || $month == 7 || $month == 8) {
                // Peak summer months: 18-20% increase
                $summerMultiplier = 1.15 + (rand(0, 5) / 100); // 1.15 to 1.20 (15-20% increase)
            } elseif ($month == 5 || $month == 9) {
                // Transition months (May and September): 8-10% increase
                // Smooth transition into/out of summer
                $summerMultiplier = 1.05 + (rand(0, 5) / 100); // 1.05 to 1.10 (5-10% increase)
            }
            
            // Calculate orders for this day with variation
            $baseOrders = ($minOrders + $maxOrders) / 2;
            $ordersPerDay = round($baseOrders * $weekendMultiplier * $summerMultiplier);
            $ordersPerDay += rand(-5, 5); // Add variation
            $ordersPerDay = max($minOrders, min($maxOrders * 1.2, $ordersPerDay)); // Keep within range (allow up to 20% above max for summer)
            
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
                    
                    // Quantity distribution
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
                    
                    // Calculate price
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
                    
                    // All orders are completed
                    $status = 'Completed';
                    
                    // Insert order
                    $insertOrder = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, is_scheduled, order_date, address_id, rider_id) VALUES (?, ?, ?, ?, 0, ?, ?, ?)");
                    $insertOrder->execute([$consumer_id, $shop_id, $total_amount, $status, $orderDateTime, $address_id, $rider_id]);
                    $order_id = $pdo->lastInsertId();
                    
                    // Insert order item
                    $insertItem = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) VALUES (?, ?, ?, ?, ?)");
                    $insertItem->execute([$order_id, $container_id, $quantity, $pricePerUnit, $purchaseType]);
                    
                    // Create delivery_record for all completed orders
                    {
                        $deliveryLat = $addressCoordinates[$address_id]['latitude'] ?? 14.0687932;
                        $deliveryLng = $addressCoordinates[$address_id]['longitude'] ?? 120.6259220;
                        
                        // Determine time slot
                        $currentHour = (int)date('H', strtotime($orderDateTime));
                        if ($currentHour >= 6 && $currentHour < 12) {
                            $timeSlot = 'Morning';
                        } elseif ($currentHour >= 12 && $currentHour < 18) {
                            $timeSlot = 'Afternoon';
                        } else {
                            $timeSlot = 'Evening';
                        }
                        
                        // Payment status (most orders are paid)
                        $paymentReceived = (rand(1, 100) <= 85) ? 1 : 0;
                        $paymentStatus = $paymentReceived ? 'paid' : 'unpaid';
                        $paymentAmount = $paymentReceived ? $total_amount : null;
                        
                        $insertDelivery = $pdo->prepare("INSERT INTO delivery_record (order_id, rider_id, status, delivery_date, actual_delivery_time, time_slot, delivery_latitude, delivery_longitude, payment_received, payment_amount, payment_status) VALUES (?, ?, 'Delivered', ?, ?, ?, ?, ?, ?, ?, ?)");
                        $insertDelivery->execute([
                            $order_id,
                            $rider_id,
                            $orderDate,
                            $orderDateTime,
                            $timeSlot,
                            $deliveryLat,
                            $deliveryLng,
                            $paymentReceived,
                            $paymentAmount,
                            $paymentStatus
                        ]);
                        $deliveriesCreated++;
                    }
                    
                    $pdo->commit();
                    $ordersCreated++;
                    
                } catch (PDOException $e) {
                    $pdo->rollBack();
                    $errors[] = "Error creating order for $orderDate: " . $e->getMessage();
                    error_log("Error: " . $e->getMessage());
                }
            }
        }
    }
}

ob_end_clean();
echo json_encode([
    'success' => true,
    'message' => "Generated orders for shop_id=$shop_id",
    'orders_created' => $ordersCreated,
    'deliveries_created' => $deliveriesCreated,
    'errors' => count($errors),
    'error_details' => array_slice($errors, 0, 10) // Show first 10 errors if any
], JSON_PRETTY_PRINT);
?>

