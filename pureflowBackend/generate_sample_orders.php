<?php
/**
 * Script to generate sample order data for MAPE analytics
 * Generates:
 * - 3 months of historical data (August, September, October)
 * - November data (current month)
 * - Also creates delivery_record entries with payment information
 * 
 * Requirements:
 * - distributor_id = 7 (default)
 * - rider_id = 2
 * - Uses actual container prices (price_with_container, price_refill)
 * - delivery_record.payment_amount = actual revenue per delivery
 * - orders.total_amount = item cost (not yet paid)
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
        error_log("Unexpected output from db.php in generate_sample_orders: " . substr($dbOutput, 0, 100));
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
$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4; // Default to shop_id = 4
$rider_id = 2; // Fixed rider_id

// Handle GET request without action parameter - just return info
if ($_SERVER['REQUEST_METHOD'] === 'GET' && !isset($_GET['action']) && !isset($_GET['shop_id'])) {
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => 'Generate Sample Orders API',
        'usage' => 'Send POST request or GET with shop_id parameter to generate orders',
        'default_shop_id' => 4,
        'default_rider_id' => 2
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $shop_id = isset($data['shop_id']) ? intval($data['shop_id']) : (isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4);
}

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

try {
    // Verify rider_id exists
    $riderCheck = $pdo->prepare("SELECT rider_id FROM rider WHERE rider_id = ? LIMIT 1");
    $riderCheck->execute([$rider_id]);
    if (!$riderCheck->fetch()) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => "Rider with rider_id=$rider_id not found. Please create the rider first."]);
        exit;
    }
    
    // Get existing consumers
    $consumersStmt = $pdo->query("SELECT consumer_id FROM consumer LIMIT 10");
    $consumers = $consumersStmt->fetchAll(PDO::FETCH_COLUMN);
    
    if (empty($consumers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'No consumers found. Please create at least one consumer first.']);
        exit;
    }
    
    // Get containers for this shop ONLY with actual prices
    $containersStmt = $pdo->prepare("SELECT container_id, price_with_container, price_refill FROM container WHERE shop_id = ?");
    $containersStmt->execute([$shop_id]);
    $containers = $containersStmt->fetchAll(PDO::FETCH_ASSOC);
    
    if (empty($containers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => "No containers found for shop_id=$shop_id. Please add containers first."]);
        exit;
    }
    
    // Get addresses for consumers with coordinates
    $addressesStmt = $pdo->query("SELECT address_id, consumer_id, latitude, longitude FROM address WHERE latitude IS NOT NULL AND longitude IS NOT NULL LIMIT 20");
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
            $defaultLat = 14.0687932 + (rand(-1000, 1000) / 100000); // Random nearby location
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
    
    // Generate orders from January to November 27
    $currentYear = date('Y');
    $months = [];
    for ($month = 1; $month <= 11; $month++) {
        $months[] = [
            'year' => $currentYear,
            'month' => $month,
            'name' => date('F', mktime(0, 0, 0, $month, 1))
        ];
    }
    
    $ordersCreated = 0;
    $deliveriesCreated = 0;
    $errors = [];
    
    // Base orders per day - consistent baseline for predictable patterns (100 or below)
    $baseOrdersPerDay = 85; // Base around 85 to keep max at 100 after multipliers
    
    foreach ($months as $monthData) {
        $year = $monthData['year'];
        $month = $monthData['month'];
        $daysInMonth = cal_days_in_month(CAL_GREGORIAN, $month, $year);
        $currentDay = date('d');
        
        // Generate consistent orders per day with predictable patterns
        for ($day = 1; $day <= $daysInMonth; $day++) {
            // For November, only generate up to November 27
            if ($month == 11 && $day > 27) {
                break;
            }
            
            $orderDate = sprintf("%04d-%02d-%02d", $year, $month, $day);
            $dayOfWeek = date('w', strtotime($orderDate)); // 0 = Sunday, 6 = Saturday
            
            // Create predictable day-of-week patterns for lower MAPE
            // Weekends typically have higher sales
            $dayMultiplier = 1.0;
            if ($dayOfWeek == 0 || $dayOfWeek == 6) {
                // Weekends: 10-15% higher sales (reduced to keep under 100)
                $dayMultiplier = 1.10 + (rand(0, 5) / 100); // 1.10 to 1.15
            } elseif ($dayOfWeek == 1) {
                // Monday: 5% lower (typical retail pattern)
                $dayMultiplier = 0.95;
            } else {
                // Weekdays: baseline with small variation
                $dayMultiplier = 1.0 + (rand(-2, 2) / 100); // 0.98 to 1.02
            }
            
            // Calculate orders for this day (with day-of-week adjustment, max 100)
            $ordersPerDay = round($baseOrdersPerDay * $dayMultiplier);
            
            // Add small random variation (±3 orders) but keep it stable and under 100
            $ordersPerDay += rand(-3, 3);
            $ordersPerDay = max(70, min(100, $ordersPerDay)); // Keep between 70-100 for consistency
            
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
                    
                    // Get delivery coordinates
                    $deliveryLat = $addressCoordinates[$address_id]['latitude'] ?? 14.0687932;
                    $deliveryLng = $addressCoordinates[$address_id]['longitude'] ?? 120.6259220;
                    
                    // Select random container
                    $container = $containers[array_rand($containers)];
                    $container_id = $container['container_id'];
                    
                    // Create predictable quantity patterns (most orders are 1-2, fewer are 3+)
                    // This creates more consistent revenue patterns
                    $quantityChance = rand(1, 100);
                    if ($quantityChance <= 60) {
                        $quantity = 1; // 60% of orders are quantity 1
                    } elseif ($quantityChance <= 85) {
                        $quantity = 2; // 25% of orders are quantity 2
                    } else {
                        $quantity = 3; // 15% of orders are quantity 3
                    }
                    
                    // Predictable purchase type distribution for consistency
                    // 70% refill, 30% with container (typical pattern)
                    $purchaseType = (rand(1, 100) <= 70) ? 'refill' : 'with_container';
                    
                    // Calculate price based on ACTUAL container prices
                    $pricePerUnit = $purchaseType === 'with_container' 
                        ? floatval($container['price_with_container'] ?? 0)
                        : floatval($container['price_refill'] ?? 0);
                    
                    if ($pricePerUnit <= 0) {
                        // Fallback if price is 0 or null
                        $pricePerUnit = $purchaseType === 'with_container' ? 150.00 : 50.00;
                    }
                    
                    $total_amount = $pricePerUnit * $quantity;
                    
                    // Generate random time for the day
                    $hour = rand(8, 20);
                    $minute = rand(0, 59);
                    $second = rand(0, 59);
                    $orderDateTime = sprintf("%04d-%02d-%02d %02d:%02d:%02d", $year, $month, $day, $hour, $minute, $second);
                    
                    // Determine status (older orders are more likely to be completed)
                    $daysAgo = (time() - strtotime($orderDateTime)) / 86400;
                    $isCompleted = false;
                    
                    if ($daysAgo > 7) {
                        $status = 'Completed';
                        $isCompleted = true;
                    } elseif ($daysAgo > 3) {
                        $status = rand(0, 1) ? 'Completed' : 'Out for Delivery';
                        $isCompleted = ($status === 'Completed');
                    } elseif ($daysAgo > 1) {
                        $status = rand(0, 1) ? 'Out for Delivery' : 'Completed';
                        $isCompleted = ($status === 'Completed');
                    } else {
                        // Recent orders - random status
                        $statusOptions = ['Pending', 'Processing', 'Out for Delivery'];
                        $status = $statusOptions[array_rand($statusOptions)];
                    }
                    
                    // IMPORTANT: Insert order into orders table - ALL orders regardless of status
                    // This creates the order record for Pending, Processing, Out for Delivery, and Completed
                    $insertOrder = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, is_scheduled, order_date, address_id, rider_id) VALUES (?, ?, ?, ?, 0, ?, ?, ?)");
                    $insertOrder->execute([$consumer_id, $shop_id, $total_amount, $status, $orderDateTime, $address_id, $rider_id]);
                    $order_id = $pdo->lastInsertId();
                    
                    // IMPORTANT: Insert order item into order_items table - ALL orders get order items
                    // This links the container/quantity/price to the order
                    $insertItem = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) VALUES (?, ?, ?, ?, ?)");
                    $insertItem->execute([$order_id, $container_id, $quantity, $pricePerUnit, $purchaseType]);
                    
                    // OPTIONAL: Create delivery_record ONLY for completed/delivered orders
                    // Note: Orders with status "Pending" or "Processing" will NOT have delivery_record
                    // This is intentional - delivery records are only created when order is out for delivery or completed
                    if ($status === 'Completed' || $status === 'Out for Delivery') {
                        // Determine time slot based on hour
                        $timeSlot = 'Morning';
                        if ($hour >= 12 && $hour < 17) {
                            $timeSlot = 'Afternoon';
                        } elseif ($hour >= 17) {
                            $timeSlot = 'Evening';
                        }
                        
                        // For completed orders: payment received = total_amount (actual revenue)
                        // For delivered orders: payment can be received or not
                        $paymentReceived = $isCompleted ? 1 : rand(0, 1);
                        $paymentStatus = $paymentReceived ? 'paid' : 'unpaid';
                        $paymentAmount = $total_amount; // Same as order total_amount
                        
                        // Calculate delivery time (same day or next day)
                        $deliveryDateTime = $orderDateTime;
                        if (!$isCompleted && $status === 'Out for Delivery') {
                            // Add 1-3 hours for delivery
                            $deliveryTime = strtotime($orderDateTime) + (rand(1, 3) * 3600);
                            $deliveryDateTime = date('Y-m-d H:i:s', $deliveryTime);
                        }
                        
                        // Insert delivery record
                        // Note: delivery_notes, failed_reason, unpaid_reason are optional (NULL)
                        $insertDelivery = $pdo->prepare("
                            INSERT INTO delivery_record (
                                order_id, rider_id, status, time_slot, delivery_date, 
                                delivery_latitude, delivery_longitude, 
                                actual_delivery_time, delivery_method,
                                payment_received, payment_amount, payment_status
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ");
                        $insertDelivery->execute([
                            $order_id,
                            $rider_id,
                            $isCompleted ? 'Delivered' : 'Out for Delivery',
                            $timeSlot,
                            $orderDateTime,
                            $deliveryLat,
                            $deliveryLng,
                            $isCompleted ? $deliveryDateTime : null,
                            'Handed to Customer',
                            $paymentReceived,
                            $paymentAmount,
                            $paymentStatus
                        ]);
                        $deliveriesCreated++;
                    }
                    
                    // Commit transaction - order and order_items are saved to database
                    // Note: delivery_record is optional and only created for certain statuses
                    $pdo->commit();
                    $ordersCreated++;
                    
                } catch (Exception $e) {
                    // Rollback transaction if any error occurs
                    $pdo->rollBack();
                    $errors[] = "Error creating order for $orderDateTime: " . $e->getMessage();
                }
            }
        }
    }
    
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => "Successfully generated $ordersCreated orders and $deliveriesCreated delivery records",
        'orders_created' => $ordersCreated,
        'deliveries_created' => $deliveriesCreated,
        'shop_id' => $shop_id,
        'distributor_id' => $distributor_id,
        'rider_id' => $rider_id,
        'months_covered' => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November (up to 27th)'],
        'errors' => $errors
    ], JSON_UNESCAPED_UNICODE);
    
} catch (PDOException $e) {
    ob_end_clean();
    echo json_encode([
        'success' => false,
        'error' => 'Database error: ' . $e->getMessage(),
        'code' => $e->getCode(),
        'file' => basename($e->getFile()),
        'line' => $e->getLine()
    ], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode([
        'success' => false,
        'error' => 'Failed to generate sample orders: ' . $e->getMessage(),
        'file' => basename($e->getFile()),
        'line' => $e->getLine()
    ], JSON_UNESCAPED_UNICODE);
}
?>
