<?php
/**
 * update_sms_order_status.php
 * 
 * This endpoint handles SMS order status updates from the distributor's mobile app.
 * When status is set to certain values (Pending, Processing, Out for Delivery, Completed),
 * it converts the SMS order to a regular order in the orders table.
 */

// Start output buffering
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit;
}

// Include database connection
try {
    require_once __DIR__ . '/db.php';
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in update_sms_order_status: " . substr($dbOutput, 0, 100));
    }
    ob_start();
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $sms_order_id = isset($data['sms_order_id']) ? intval($data['sms_order_id']) : 0;
    $new_status = isset($data['status']) ? trim($data['status']) : null;
    
    if (!$sms_order_id || !$new_status) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing sms_order_id or status']);
        exit;
    }
    
    // Validate status values
    $allowed_statuses = ['Pending', 'Processing', 'Out for Delivery', 'Completed', 'Cancelled'];
    if (!in_array($new_status, $allowed_statuses)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Invalid status value']);
        exit;
    }
    
    try {
        $pdo->beginTransaction();
        
        // Get SMS order details
        $smsOrderStmt = $pdo->prepare("SELECT * FROM sms_orders WHERE sms_order_id = ?");
        $smsOrderStmt->execute([$sms_order_id]);
        $smsOrder = $smsOrderStmt->fetch(PDO::FETCH_ASSOC);
        
        if (!$smsOrder) {
            $pdo->rollBack();
            ob_end_clean();
            echo json_encode(['success' => false, 'message' => 'SMS order not found']);
            exit;
        }
        
        $sender_phone = preg_replace('/[^0-9]/', '', $smsOrder['sender_phone_number'] ?? '');
        $shop_id = $smsOrder['shop_id'];
        $container_type_id = $smsOrder['container_type_id'];
        $quantity = $smsOrder['quantity'] ?? 0;
        $message = $smsOrder['message'] ?? '';
        
        // Find consumer by phone number
        $consumer_stmt = $pdo->prepare("
            SELECT c.consumer_id 
            FROM consumer c 
            WHERE REPLACE(REPLACE(REPLACE(c.contact_number, '+', ''), ' ', ''), '-', '') LIKE ?
            LIMIT 1
        ");
        $consumer_stmt->execute(['%' . preg_replace('/^\+?63|^0/', '', $sender_phone)]);
        $consumer = $consumer_stmt->fetch(PDO::FETCH_ASSOC);
        $consumer_id = $consumer ? $consumer['consumer_id'] : null;
        
        // Get consumer's default address
        $address_id = null;
        if ($consumer_id) {
            $addr_stmt = $pdo->prepare("SELECT address_id FROM address WHERE consumer_id = ? AND is_default = 1 LIMIT 1");
            $addr_stmt->execute([$consumer_id]);
            $address = $addr_stmt->fetch(PDO::FETCH_ASSOC);
            if (!$address) {
                $addr_stmt = $pdo->prepare("SELECT address_id FROM address WHERE consumer_id = ? LIMIT 1");
                $addr_stmt->execute([$consumer_id]);
                $address = $addr_stmt->fetch(PDO::FETCH_ASSOC);
            }
            $address_id = $address ? $address['address_id'] : null;
        }
        
        // Get container_id from container table using container_type_id and shop_id
        $container_id = null;
        $price_per_unit = 0;
        $purchase_type = 'with_container';
        
        if ($container_type_id && $shop_id) {
            // Check message to determine if it's refill or with container
            $message_lower = strtolower($message);
            $is_refill = (strpos($message_lower, 'refill') !== false);
            
            // Get container details
            $container_stmt = $pdo->prepare("
                SELECT container_id, price_with_container, price_refill 
                FROM container 
                WHERE container_type_id = ? AND shop_id = ? 
                LIMIT 1
            ");
            $container_stmt->execute([$container_type_id, $shop_id]);
            $container = $container_stmt->fetch(PDO::FETCH_ASSOC);
            
            if ($container) {
                $container_id = $container['container_id'];
                
                if ($is_refill) {
                    $price_per_unit = floatval($container['price_refill'] ?? 0);
                    $purchase_type = 'refill';
                    if ($price_per_unit == 0) {
                        $price_per_unit = floatval($container['price_with_container'] ?? 0);
                        $purchase_type = 'with_container';
                    }
                } else {
                    $price_per_unit = floatval($container['price_with_container'] ?? 0);
                    $purchase_type = 'with_container';
                    if ($price_per_unit == 0) {
                        $price_per_unit = floatval($container['price_refill'] ?? 0);
                        $purchase_type = 'refill';
                    }
                }
            }
        }
        
        // Calculate total amount
        $total_amount = $price_per_unit * $quantity;
        
        // Only create order if we have required data
        if ($consumer_id && $shop_id && $container_id && $quantity > 0 && $price_per_unit > 0) {
            // Create order in orders table
            $order_stmt = $pdo->prepare("
                INSERT INTO orders (consumer_id, shop_id, address_id, total_amount, status, order_date) 
                VALUES (?, ?, ?, ?, ?, NOW())
            ");
            $order_stmt->execute([$consumer_id, $shop_id, $address_id, $total_amount, $new_status]);
            $order_id = $pdo->lastInsertId();
            
            // Create order item in order_items table
            $order_item_stmt = $pdo->prepare("
                INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) 
                VALUES (?, ?, ?, ?, ?)
            ");
            $order_item_stmt->execute([$order_id, $container_id, $quantity, $price_per_unit, $purchase_type]);
            
            // Create delivery_record entry for Pending/Processing orders (so they appear in delivery interface)
            // This allows distributors to assign riders to these orders
            if (in_array($new_status, ['Pending', 'Processing'])) {
                $checkDelivery = $pdo->prepare("SELECT delivery_id FROM delivery_record WHERE order_id = ?");
                $checkDelivery->execute([$order_id]);
                if (!$checkDelivery->fetch()) {
                    // Create delivery_record entry with 'Scheduled' status (same as web version)
                    // This ensures the order appears in the delivery interface for rider assignment
                    try {
                        $insDelivery = $pdo->prepare("INSERT INTO delivery_record (order_id, status) VALUES (?, 'Scheduled')");
                        $insDelivery->execute([$order_id]);
                    } catch (PDOException $e) {
                        // Log error but don't fail the whole operation
                        error_log("Could not create delivery_record for order {$order_id}: " . $e->getMessage());
                    }
                }
            }
            
            // Delete SMS order since it's been converted to a regular order
            $delete_stmt = $pdo->prepare("DELETE FROM sms_orders WHERE sms_order_id = ?");
            $delete_stmt->execute([$sms_order_id]);
            
            // Get distributor_id for notifications
            $distStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
            $distStmt->execute([$shop_id]);
            $shopRow = $distStmt->fetch(PDO::FETCH_ASSOC);
            $distributor_id = $shopRow ? $shopRow['distributor_id'] : null;
            
            // Send notifications
            if ($consumer_id) {
                $msg = 'Your SMS order has been converted to Order #' . $order_id . ' with status: ' . $new_status . '.';
                $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Consumer', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
                $notifStmt->execute([$consumer_id, $msg]);
            }
            
            if ($distributor_id) {
                $msgDist = 'SMS Order #' . $sms_order_id . ' converted to Order #' . $order_id . ' with status: ' . $new_status . '.';
                $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Distributor', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
                $notifStmt->execute([$distributor_id, $msgDist]);
            }
            
            $pdo->commit();
            ob_end_clean();
            echo json_encode([
                'success' => true,
                'message' => 'SMS order converted to regular order successfully',
                'data' => [
                    'sms_order_id' => $sms_order_id,
                    'order_id' => $order_id,
                    'status' => $new_status
                ]
            ]);
        } else {
            // If we can't create order, check if status should remove it from view
            // Statuses that indicate order has been processed should remove from "Order Thru Text" view
            $processing_statuses = ['Pending', 'Processing', 'Out for Delivery', 'Completed'];
            
            if (in_array($new_status, $processing_statuses)) {
                // Delete SMS order since status indicates it's been processed
                $delete_stmt = $pdo->prepare("DELETE FROM sms_orders WHERE sms_order_id = ?");
                $delete_stmt->execute([$sms_order_id]);
            } else {
                // For other statuses (like Cancelled), just update the status
                $updateStmt = $pdo->prepare("UPDATE sms_orders SET status = ? WHERE sms_order_id = ?");
                $updateStmt->execute([$new_status, $sms_order_id]);
            }
            
            // Get distributor_id for notifications
            $distStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
            $distStmt->execute([$shop_id]);
            $shopRow = $distStmt->fetch(PDO::FETCH_ASSOC);
            $distributor_id = $shopRow ? $shopRow['distributor_id'] : null;
            
            // Send notifications
            if ($consumer_id) {
                $msg = 'Your SMS order status has been updated to ' . $new_status . '.';
                $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Consumer', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
                $notifStmt->execute([$consumer_id, $msg]);
            }
            
            if ($distributor_id) {
                $msgDist = 'SMS Order #' . $sms_order_id . ' status updated to ' . $new_status . '.';
                $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Distributor', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
                $notifStmt->execute([$distributor_id, $msgDist]);
            }
            
            $pdo->commit();
            ob_end_clean();
            echo json_encode([
                'success' => true,
                'message' => 'SMS order status updated successfully',
                'data' => [
                    'sms_order_id' => $sms_order_id,
                    'status' => $new_status,
                    'converted' => false
                ]
            ]);
        }
    } catch (PDOException $e) {
        $pdo->rollBack();
        ob_end_clean();
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    } catch (Exception $e) {
        $pdo->rollBack();
        ob_end_clean();
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error: ' . $e->getMessage()]);
    }
} else {
    ob_end_clean();
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Invalid request method']);
}
?>

