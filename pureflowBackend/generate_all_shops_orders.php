<?php
/**
 * Generate Sample Orders for All Shops (Except Shop ID 4)
 * 
 * Each shop gets unique order patterns:
 * - Different order volumes
 * - Different growth rates
 * - Different seasonal patterns
 * - All orders are completed
 * 
 * Usage: 
 *   GET:  ?exclude_shop_id=4
 *   POST: {"exclude_shop_id": 4}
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

$exclude_shop_id = 4; // Exclude shop_id 4 (already has data)
$rider_id = 2; // Default rider_id

// Get all shops except the excluded one
$shopsStmt = $pdo->prepare("SELECT shop_id, distributor_id, name FROM shop WHERE shop_id != ? ORDER BY shop_id");
$shopsStmt->execute([$exclude_shop_id]);
$allShops = $shopsStmt->fetchAll(PDO::FETCH_ASSOC);

if (empty($allShops)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'No shops found (excluding shop_id=' . $exclude_shop_id . ')']);
    exit;
}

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

// Define unique patterns for each shop
// Each shop gets different order volumes and growth patterns
$shopPatterns = [
    // Small shops (low volume)
    1 => ['2023' => ['min' => 15, 'max' => 25], '2024' => ['min' => 20, 'max' => 30], '2025' => ['min' => 25, 'max' => 35], 'summer_boost' => false],
    2 => ['2023' => ['min' => 20, 'max' => 30], '2024' => ['min' => 25, 'max' => 35], '2025' => ['min' => 30, 'max' => 40], 'summer_boost' => true],
    
    // Medium shops (moderate volume)
    5 => ['2023' => ['min' => 30, 'max' => 45], '2024' => ['min' => 40, 'max' => 55], '2025' => ['min' => 50, 'max' => 65], 'summer_boost' => true],
    6 => ['2023' => ['min' => 25, 'max' => 40], '2024' => ['min' => 35, 'max' => 50], '2025' => ['min' => 45, 'max' => 60], 'summer_boost' => false],
    7 => ['2023' => ['min' => 35, 'max' => 50], '2024' => ['min' => 45, 'max' => 60], '2025' => ['min' => 55, 'max' => 70], 'summer_boost' => true],
    
    // Large shops (high volume)
    8 => ['2023' => ['min' => 50, 'max' => 70], '2024' => ['min' => 65, 'max' => 85], '2025' => ['min' => 80, 'max' => 100], 'summer_boost' => true],
    9 => ['2023' => ['min' => 45, 'max' => 65], '2024' => ['min' => 60, 'max' => 80], '2025' => ['min' => 75, 'max' => 95], 'summer_boost' => false],
    10 => ['2023' => ['min' => 55, 'max' => 75], '2024' => ['min' => 70, 'max' => 90], '2025' => ['min' => 85, 'max' => 105], 'summer_boost' => true],
    
    // Very large shops (very high volume)
    11 => ['2023' => ['min' => 70, 'max' => 90], '2024' => ['min' => 85, 'max' => 105], '2025' => ['min' => 100, 'max' => 120], 'summer_boost' => true],
    12 => ['2023' => ['min' => 60, 'max' => 80], '2024' => ['min' => 75, 'max' => 95], '2025' => ['min' => 90, 'max' => 110], 'summer_boost' => false],
    13 => ['2023' => ['min' => 65, 'max' => 85], '2024' => ['min' => 80, 'max' => 100], '2025' => ['min' => 95, 'max' => 115], 'summer_boost' => true],
    14 => ['2023' => ['min' => 75, 'max' => 95], '2024' => ['min' => 90, 'max' => 110], '2025' => ['min' => 105, 'max' => 125], 'summer_boost' => true],
    15 => ['2023' => ['min' => 80, 'max' => 100], '2024' => ['min' => 95, 'max' => 115], '2025' => ['min' => 110, 'max' => 130], 'summer_boost' => false],
];

$totalOrdersCreated = 0;
$totalDeliveriesCreated = 0;
$shopResults = [];
$errors = [];

// Process each shop
foreach ($allShops as $shop) {
    $shop_id = (int)$shop['shop_id'];
    
    // Skip if no pattern defined
    if (!isset($shopPatterns[$shop_id])) {
        continue;
    }
    
    $pattern = $shopPatterns[$shop_id];
    $shopOrdersCreated = 0;
    $shopDeliveriesCreated = 0;
    $shopErrors = [];
    
    // Get containers for this shop
    $containersStmt = $pdo->prepare("SELECT container_id, price_with_container, price_refill FROM container WHERE shop_id = ?");
    $containersStmt->execute([$shop_id]);
    $containers = $containersStmt->fetchAll(PDO::FETCH_ASSOC);
    
    if (empty($containers)) {
        $shopResults[$shop_id] = [
            'shop_id' => $shop_id,
            'shop_name' => $shop['name'],
            'status' => 'skipped',
            'reason' => 'No containers found for this shop',
            'orders_created' => 0
        ];
        continue;
    }
    
    // Generate orders for 2023, 2024, and 2025
    $years = [
        ['year' => 2023, 'min' => $pattern['2023']['min'], 'max' => $pattern['2023']['max']],
        ['year' => 2024, 'min' => $pattern['2024']['min'], 'max' => $pattern['2024']['max']],
        ['year' => 2025, 'min' => $pattern['2025']['min'], 'max' => $pattern['2025']['max']]
    ];
    
    $hasSummerBoost = $pattern['summer_boost'];
    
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
                
                // Summer seasonal multiplier (only for shops with summer_boost = true)
                $summerMultiplier = 1.0;
                if ($hasSummerBoost) {
                    if ($month == 6 || $month == 7 || $month == 8) {
                        // Peak summer months: 15-20% increase
                        $summerMultiplier = 1.15 + (rand(0, 5) / 100); // 1.15 to 1.20
                    } elseif ($month == 5 || $month == 9) {
                        // Transition months: 5-10% increase
                        $summerMultiplier = 1.05 + (rand(0, 5) / 100); // 1.05 to 1.10
                    }
                }
                
                // Calculate orders for this day with variation
                $baseOrders = ($minOrders + $maxOrders) / 2;
                $ordersPerDay = round($baseOrders * $weekendMultiplier * $summerMultiplier);
                $ordersPerDay += rand(-5, 5); // Add variation
                $ordersPerDay = max($minOrders, min($maxOrders * ($hasSummerBoost ? 1.2 : 1.0), $ordersPerDay)); // Keep within range
                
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
                            $shopDeliveriesCreated++;
                        }
                        
                        $pdo->commit();
                        $shopOrdersCreated++;
                        $totalOrdersCreated++;
                        
                    } catch (PDOException $e) {
                        $pdo->rollBack();
                        $shopErrors[] = "Error creating order for shop_id=$shop_id, date=$orderDate: " . $e->getMessage();
                        $errors[] = "Shop $shop_id: " . $e->getMessage();
                        error_log("Error: " . $e->getMessage());
                    }
                }
            }
        }
    }
    
    $shopResults[$shop_id] = [
        'shop_id' => $shop_id,
        'shop_name' => $shop['name'],
        'status' => 'completed',
        'orders_created' => $shopOrdersCreated,
        'deliveries_created' => $shopDeliveriesCreated,
        'errors' => count($shopErrors)
    ];
    
    $totalDeliveriesCreated += $shopDeliveriesCreated;
}

ob_end_clean();
echo json_encode([
    'success' => true,
    'message' => "Generated orders for all shops (excluding shop_id=$exclude_shop_id)",
    'total_orders_created' => $totalOrdersCreated,
    'total_deliveries_created' => $totalDeliveriesCreated,
    'total_errors' => count($errors),
    'shops_processed' => count($shopResults),
    'shop_results' => $shopResults,
    'error_details' => array_slice($errors, 0, 20) // Show first 20 errors if any
], JSON_PRETTY_PRINT);
?>

