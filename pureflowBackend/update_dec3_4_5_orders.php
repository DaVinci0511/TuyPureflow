<?php
/**
 * Script to update orders for December 3, 4, and 5
 * Updates:
 * - December 3: Exactly 100 orders (all Completed and Paid)
 * - December 4: Exactly 100 orders (all Completed and Paid)
 * - December 5: Exactly 100 orders (all Completed and Paid)
 * - Creates or updates delivery_record entries with payment information
 * 
 * Usage: Access via browser or GET request
 * Example: http://localhost/pureflowBackend/update_dec3_4_5_orders.php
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
        error_log("Unexpected output from db.php in update_dec3_4_5_orders: " . substr($dbOutput, 0, 100));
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
$target_dates = ['2024-12-03', '2024-12-04', '2024-12-05'];
$target_orders_per_day = 100; // Exactly 100 orders for EACH day

// Get shop_id from request or use default shop_id = 4
$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 4;

try {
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
    
    // Get existing orders count for each date
    $existingCounts = [];
    foreach ($target_dates as $targetDate) {
        $countStmt = $pdo->prepare("
            SELECT COUNT(*) as total
            FROM orders
            WHERE shop_id = ? 
            AND DATE(order_date) = ?
        ");
        $countStmt->execute([$shop_id, $targetDate]);
        $countResult = $countStmt->fetch(PDO::FETCH_ASSOC);
        $existingCounts[$targetDate] = intval($countResult['total'] ?? 0);
    }
    
    // Get first available rider (will be used for delivery records)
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
    
    // Get consumers and containers for generating new orders if needed
    $consumersStmt = $pdo->query("SELECT consumer_id FROM consumer LIMIT 50");
    $consumers = $consumersStmt->fetchAll(PDO::FETCH_COLUMN);
    
    if (empty($consumers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'No consumers found. Please create at least one consumer first.']);
        exit;
    }
    
    $containersStmt = $pdo->prepare("SELECT container_id, price_with_container, price_refill FROM container WHERE shop_id = ?");
    $containersStmt->execute([$shop_id]);
    $containers = $containersStmt->fetchAll(PDO::FETCH_ASSOC);
    
    if (empty($containers)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => "No containers found for shop_id=$shop_id. Please add containers first."]);
        exit;
    }
    
    // Get addresses for consumers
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
    
    $updatedOrders = 0;
    $newOrdersCreated = 0;
    $deletedOrders = 0;
    $createdDeliveryRecords = 0;
    $updatedDeliveryRecords = 0;
    $errors = [];
    $dateStats = [];
    
    $deletedCount = 0;
    
    // Process each date: delete excess orders to reach exactly 100 per day
    $allExistingOrders = [];
    foreach ($target_dates as $targetDate) {
        $ordersStmt = $pdo->prepare("
            SELECT order_id, consumer_id, shop_id, total_amount, status, order_date, address_id
            FROM orders
            WHERE shop_id = ? 
            AND DATE(order_date) = ?
            ORDER BY order_id ASC
        ");
        $ordersStmt->execute([$shop_id, $targetDate]);
        $orders = $ordersStmt->fetchAll(PDO::FETCH_ASSOC);
        $currentCount = count($orders);
        
        // If more than 100, delete excess (keep oldest 100)
        if ($currentCount > $target_orders_per_day) {
            $toDelete = $currentCount - $target_orders_per_day;
            usort($orders, function($a, $b) {
                return $b['order_id'] - $a['order_id']; // Newest first (delete newest)
            });
            
            for ($i = 0; $i < $toDelete && $i < count($orders); $i++) {
                try {
                    $orderToDelete = $orders[$i];
                    // Delete delivery record
                    $deleteDelivery = $pdo->prepare("DELETE FROM delivery_record WHERE order_id = ?");
                    $deleteDelivery->execute([$orderToDelete['order_id']]);
                    
                    // Delete order items
                    $deleteItems = $pdo->prepare("DELETE FROM order_items WHERE order_id = ?");
                    $deleteItems->execute([$orderToDelete['order_id']]);
                    
                    // Delete order
                    $deleteOrder = $pdo->prepare("DELETE FROM orders WHERE order_id = ?");
                    $deleteOrder->execute([$orderToDelete['order_id']]);
                    
                    $deletedCount++;
                } catch (Exception $e) {
                    $errorMsg = "Error deleting order {$orderToDelete['order_id']} for $targetDate: " . $e->getMessage();
                    $errors[] = $errorMsg;
                    error_log($errorMsg);
                }
            }
            
            // Re-fetch orders after deletion
            $ordersStmt->execute([$shop_id, $targetDate]);
            $orders = $ordersStmt->fetchAll(PDO::FETCH_ASSOC);
        }
        
        $allExistingOrders[$targetDate] = $orders;
    }
    
    // Process each date - update existing orders and create new ones if needed
    foreach ($target_dates as $dateIndex => $targetDate) {
        $dateStats[$targetDate] = ['updated' => 0, 'created' => 0, 'deleted' => 0, 'delivery_created' => 0, 'delivery_updated' => 0, 'errors' => 0];
        
        $orders = $allExistingOrders[$targetDate];
        $existingCountForDate = count($orders);
        $needToCreate = max(0, $target_orders_per_day - $existingCountForDate); // Create to reach 100 per day
        
        foreach ($orders as $order) {
            try {
                $order_id = $order['order_id'];
                $total_amount = floatval($order['total_amount']);
                
                // Update order status to Completed (for all dates)
                $updateOrder = $pdo->prepare("UPDATE orders SET status = 'Completed' WHERE order_id = ?");
                $updateOrder->execute([$order_id]);
                
                // Verify the update was successful
                $verifyUpdate = $pdo->prepare("SELECT status FROM orders WHERE order_id = ? LIMIT 1");
                $verifyUpdate->execute([$order_id]);
                $verifyResult = $verifyUpdate->fetch(PDO::FETCH_ASSOC);
                
                if ($verifyResult && $verifyResult['status'] === 'Completed') {
                    $updatedOrders++;
                    $dateStats[$targetDate]['updated']++;
                } else {
                    throw new Exception("Failed to update order status to Completed");
                }
                
                // Get address coordinates for delivery record
                $deliveryLat = 14.0687932;
                $deliveryLng = 120.6259220;
                if ($order['address_id']) {
                    $addrStmt = $pdo->prepare("SELECT latitude, longitude FROM address WHERE address_id = ? LIMIT 1");
                    $addrStmt->execute([$order['address_id']]);
                    $addr = $addrStmt->fetch(PDO::FETCH_ASSOC);
                    if ($addr && $addr['latitude'] && $addr['longitude']) {
                        $deliveryLat = floatval($addr['latitude']);
                        $deliveryLng = floatval($addr['longitude']);
                    }
                }
                
                // Check if delivery record already exists
                $deliveryCheck = $pdo->prepare("SELECT delivery_id FROM delivery_record WHERE order_id = ? LIMIT 1");
                $deliveryCheck->execute([$order_id]);
                $existingDelivery = $deliveryCheck->fetch(PDO::FETCH_ASSOC);
                
                // Payment information - ALL orders MUST be paid (100% payment received)
                $payment_status = 'paid';
                $payment_amount = $total_amount; // Full payment amount equals total
                $payment_received = 1; // Payment received flag = 1 (true)
                $outstanding_balance = 0; // No outstanding balance (fully paid)
                $unpaid_reason = null; // No unpaid reason (all paid)
                
                // Time slot (morning, afternoon, evening)
                $timeSlots = ['Morning', 'Afternoon', 'Evening'];
                $timeSlot = $timeSlots[array_rand($timeSlots)];
                
                // Use order_date as delivery time
                $orderDateTime = $order['order_date'];
                
                if ($existingDelivery) {
                    // Update existing delivery record - FORCE all to paid
                    $updateDelivery = $pdo->prepare("
                        UPDATE delivery_record 
                        SET status = 'Delivered',
                            rider_id = ?,
                            delivery_date = ?,
                            time_slot = ?,
                            payment_status = 'paid',
                            payment_amount = ?,
                            payment_received = 1,
                            outstanding_balance = 0,
                            unpaid_reason = NULL,
                            delivery_latitude = ?,
                            delivery_longitude = ?,
                            actual_delivery_time = ?
                        WHERE order_id = ?
                    ");
                    $updateDelivery->execute([
                        $rider_id,
                        $targetDate,
                        $timeSlot,
                        $payment_amount,
                        $deliveryLat,
                        $deliveryLng,
                        $orderDateTime,
                        $order_id
                    ]);
                    
                    // Verify payment status was updated correctly
                    $verifyPayment = $pdo->prepare("SELECT payment_status, payment_received, outstanding_balance FROM delivery_record WHERE order_id = ? LIMIT 1");
                    $verifyPayment->execute([$order_id]);
                    $paymentVerify = $verifyPayment->fetch(PDO::FETCH_ASSOC);
                    
                    if ($paymentVerify && $paymentVerify['payment_status'] === 'paid' && $paymentVerify['payment_received'] == 1 && ($paymentVerify['outstanding_balance'] == 0 || $paymentVerify['outstanding_balance'] === null)) {
                        $updatedDeliveryRecords++;
                        $dateStats[$targetDate]['delivery_updated']++;
                    } else {
                        throw new Exception("Failed to update payment status to paid for order $order_id");
                    }
                } else {
                    // Create new delivery record - ALL orders are paid
                    $insertDelivery = $pdo->prepare("
                        INSERT INTO delivery_record 
                        (order_id, rider_id, delivery_date, status, time_slot, payment_status, payment_amount, payment_received, outstanding_balance, unpaid_reason, delivery_latitude, delivery_longitude, actual_delivery_time) 
                        VALUES (?, ?, ?, 'Delivered', ?, 'paid', ?, 1, 0, NULL, ?, ?, ?)
                    ");
                    $insertDelivery->execute([
                        $order_id,
                        $rider_id,
                        $targetDate,
                        $timeSlot,
                        $payment_amount,
                        $deliveryLat,
                        $deliveryLng,
                        $orderDateTime
                    ]);
                    
                    // Verify payment status was set correctly
                    $verifyPayment = $pdo->prepare("SELECT payment_status, payment_received, outstanding_balance FROM delivery_record WHERE order_id = ? LIMIT 1");
                    $verifyPayment->execute([$order_id]);
                    $paymentVerify = $verifyPayment->fetch(PDO::FETCH_ASSOC);
                    
                    if ($paymentVerify && $paymentVerify['payment_status'] === 'paid' && $paymentVerify['payment_received'] == 1 && ($paymentVerify['outstanding_balance'] == 0 || $paymentVerify['outstanding_balance'] === null)) {
                        $createdDeliveryRecords++;
                        $dateStats[$targetDate]['delivery_created']++;
                    } else {
                        throw new Exception("Failed to create delivery record with paid status for order $order_id");
                    }
                }
                
            } catch (Exception $e) {
                $errorMsg = "Error updating order {$order['order_id']} for date $targetDate: " . $e->getMessage();
                $errors[] = $errorMsg;
                error_log($errorMsg);
                $dateStats[$targetDate]['errors']++;
            }
        }
        
        // Create new orders if needed to reach exactly 100 for this day
        if ($needToCreate > 0) {
            for ($i = 0; $i < $needToCreate; $i++) {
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
                $payment_amount = $total_amount;
                $payment_received = 1;
                $outstanding_balance = 0;
                $unpaid_reason = null;
                
                // Delivery coordinates
                $deliveryLat = $addressCoordinates[$address_id]['latitude'] ?? 14.0687932;
                $deliveryLng = $addressCoordinates[$address_id]['longitude'] ?? 120.6259220;
                
                // Time slot (morning, afternoon, evening)
                $timeSlots = ['Morning', 'Afternoon', 'Evening'];
                $timeSlot = $timeSlots[array_rand($timeSlots)];
                
                // Insert delivery record
                $insertDelivery = $pdo->prepare("INSERT INTO delivery_record (order_id, rider_id, delivery_date, status, time_slot, payment_status, payment_amount, payment_received, outstanding_balance, unpaid_reason, delivery_latitude, delivery_longitude, actual_delivery_time) VALUES (?, ?, ?, 'Delivered', ?, 'paid', ?, 1, 0, NULL, ?, ?, ?)");
                $insertDelivery->execute([
                    $order_id,
                    $rider_id,
                    $targetDate,
                    $timeSlot,
                    $payment_amount,
                    $deliveryLat,
                    $deliveryLng,
                    $orderDateTime
                ]);
                
                $newOrdersCreated++;
                $dateStats[$targetDate]['created']++;
                $dateStats[$targetDate]['delivery_created']++;
                
            } catch (Exception $e) {
                $errorMsg = "Error creating new order for date $targetDate: " . $e->getMessage();
                $errors[] = $errorMsg;
                error_log($errorMsg);
                $dateStats[$targetDate]['errors']++;
            }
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
    
    // Final verification
    $finalVerification = [];
    $allCompleted = true;
    $allPaid = true;
    
    // Check final counts for each date (should be exactly 100 each)
    $finalCounts = [];
    $allExactly100 = true;
    
    foreach ($target_dates as $targetDate) {
        $countStmt = $pdo->prepare("
            SELECT COUNT(*) as total
            FROM orders
            WHERE shop_id = ? 
            AND DATE(order_date) = ?
        ");
        $countStmt->execute([$shop_id, $targetDate]);
        $countResult = $countStmt->fetch(PDO::FETCH_ASSOC);
        $finalCounts[$targetDate] = intval($countResult['total'] ?? 0);
        if ($finalCounts[$targetDate] !== $target_orders_per_day) {
            $allExactly100 = false;
        }
        $finalCheck = $pdo->prepare("
            SELECT 
                COUNT(*) as total,
                COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed,
                COUNT(CASE WHEN status != 'Completed' THEN 1 END) as not_completed
            FROM orders
            WHERE shop_id = ? 
            AND DATE(order_date) = ?
        ");
        $finalCheck->execute([$shop_id, $targetDate]);
        $finalResult = $finalCheck->fetch(PDO::FETCH_ASSOC);
        
        $paymentCheck = $pdo->prepare("
            SELECT 
                COUNT(*) as total,
                COUNT(CASE WHEN dr.payment_status = 'paid' AND dr.payment_received = 1 AND (dr.outstanding_balance = 0 OR dr.outstanding_balance IS NULL) THEN 1 END) as paid,
                COUNT(CASE WHEN dr.payment_status != 'paid' OR dr.payment_received != 1 OR (dr.outstanding_balance > 0 AND dr.outstanding_balance IS NOT NULL) THEN 1 END) as not_paid
            FROM delivery_record dr
            JOIN orders o ON dr.order_id = o.order_id
            WHERE o.shop_id = ? 
            AND DATE(o.order_date) = ?
        ");
        $paymentCheck->execute([$shop_id, $targetDate]);
        $paymentResult = $paymentCheck->fetch(PDO::FETCH_ASSOC);
        
        if ($finalResult['not_completed'] > 0) $allCompleted = false;
        if ($paymentResult['not_paid'] > 0) $allPaid = false;
        
        $finalVerification[$targetDate] = [
            'total_orders' => intval($finalResult['total'] ?? 0),
            'completed_orders' => intval($finalResult['completed'] ?? 0),
            'not_completed_orders' => intval($finalResult['not_completed'] ?? 0),
            'paid_orders' => intval($paymentResult['paid'] ?? 0),
            'not_paid_orders' => intval($paymentResult['not_paid'] ?? 0)
        ];
    }
    
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => "December 3, 4, and 5: Exactly 100 orders each (all Completed and Paid). Deleted: $deletedCount, Updated: $updatedOrders, Created: $newOrdersCreated",
        'summary' => [
            'target_orders_per_day' => $target_orders_per_day,
            'december_3_final_count' => $finalCounts[$target_dates[0]],
            'december_3_exactly_100' => ($finalCounts[$target_dates[0]] === $target_orders_per_day),
            'december_4_final_count' => $finalCounts[$target_dates[1]],
            'december_4_exactly_100' => ($finalCounts[$target_dates[1]] === $target_orders_per_day),
            'december_5_final_count' => $finalCounts[$target_dates[2]],
            'december_5_exactly_100' => ($finalCounts[$target_dates[2]] === $target_orders_per_day),
            'all_days_exactly_100' => $allExactly100,
            'orders_deleted' => $deletedCount,
            'orders_updated' => $updatedOrders,
            'orders_created' => $newOrdersCreated,
            'delivery_records_created' => $createdDeliveryRecords,
            'delivery_records_updated' => $updatedDeliveryRecords,
            'dates' => $target_dates,
            'shop_id' => $shop_id,
            'all_paid' => $allPaid,
            'all_completed' => $allCompleted,
            'all_requirements_met' => ($allExactly100 && $allCompleted && $allPaid),
            'errors' => count($errors)
        ],
        'date_statistics' => $dateStats,
        'verification' => $verification,
        'final_verification' => $finalVerification,
        'errors' => $errors
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Failed to update orders: ' . $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ], JSON_UNESCAPED_UNICODE);
}

