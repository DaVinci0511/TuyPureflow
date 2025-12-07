<?php
/**
 * distributor_update_order_status.php
 * 
 * This endpoint handles order status updates from the distributor's dashboard.
 * Separate from rider_update_order_status.php which is used by riders.
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once 'db.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $order_id = $data['order_id'] ?? null;
    $status = isset($data['status']) ? trim($data['status']) : null;
    
    if (!$order_id || !$status) {
        echo json_encode(['success' => false, 'error' => 'Missing order_id or status']);
        exit;
    }
    
    // Validate status values (case-insensitive)
    $allowed_statuses = [
        'pending' => 'Pending',
        'processing' => 'Processing',
        'out for delivery' => 'Out for Delivery',
        'completed' => 'Completed',
        'cancelled' => 'Cancelled',
        'scheduled' => 'Scheduled'
    ];
    $status_key = strtolower($status);
    if (!isset($allowed_statuses[$status_key])) {
        echo json_encode(['success' => false, 'error' => 'Invalid status value']);
        exit;
    }
    $status = $allowed_statuses[$status_key];
    
    try {
        // Start transaction
        $pdo->beginTransaction();
        
        // Get order details and consumer info
        $stmt = $pdo->prepare("SELECT o.*, c.full_name as consumer_name FROM orders o JOIN consumer c ON o.consumer_id = c.consumer_id WHERE o.order_id = ?");
        $stmt->execute([$order_id]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if (!$order) {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'error' => 'Order not found']);
            exit;
        }
        
        // Auto-assign rider when switching to Out for Delivery and rider_id is NULL
        if ($status === 'Out for Delivery' && empty($order['rider_id'])) {
            // Find distributor for the shop
            $distStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
            $distStmt->execute([$order['shop_id']]);
            $shopRow = $distStmt->fetch(PDO::FETCH_ASSOC);

            if ($shopRow && !empty($shopRow['distributor_id'])) {
                $distributorId = (int)$shopRow['distributor_id'];
                // Pick an active rider under this distributor (least recently pinged first)
                $pick = $pdo->prepare("
                    SELECT r.rider_id
                    FROM rider r
                    WHERE r.distributor_id = ? AND r.is_active = 'Active'
                    ORDER BY (
                        SELECT COALESCE(MAX(rl.updated_at), '1970-01-01')
                        FROM rider_locations rl
                        WHERE rl.rider_id = r.rider_id
                    ) ASC
                    LIMIT 1
                ");
                $pick->execute([$distributorId]);
                if ($cand = $pick->fetch(PDO::FETCH_ASSOC)) {
                    $assignId = (int)$cand['rider_id'];
                    // Set rider_id on the order before changing status
                    $updRider = $pdo->prepare("UPDATE orders SET rider_id = ? WHERE order_id = ? AND rider_id IS NULL");
                    $updRider->execute([$assignId, $order_id]);
                    // Reflect in local $order for later notifications/debug
                    $order['rider_id'] = $assignId;
                }
            }
        }

        // Update order status
        $stmt = $pdo->prepare("UPDATE orders SET status = ? WHERE order_id = ?");
        $stmt->execute([$status, $order_id]);
        
        if ($stmt->rowCount() > 0) {
            // Create notification for consumer using exact ENUM values
            // Special message for completed/delivered orders
            if ($status === 'Completed') {
                $notification_message = "🎉 Your order #{$order_id} has been delivered successfully! Thank you for your purchase!";
            } else {
                $notification_message = "Your order #{$order_id} status has been updated to: {$status}";
            }
            
            // Use CURRENT_TIMESTAMP for accurate current time and date
            $stmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Consumer', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
            $stmt->execute([$order['consumer_id'], $notification_message]);
            
            // Send SMS notification when order is completed
            if ($status === 'Completed') {
                try {
                    // Get consumer's phone number
                    $consumerStmt = $pdo->prepare("SELECT contact_number, full_name FROM consumer WHERE consumer_id = ?");
                    $consumerStmt->execute([$order['consumer_id']]);
                    $consumer = $consumerStmt->fetch(PDO::FETCH_ASSOC);
                    
                    if ($consumer && !empty($consumer['contact_number']) && trim($consumer['contact_number']) !== '') {
                        require_once __DIR__ . '/send_sms.php';
                        
                        $consumerName = $consumer['full_name'] ?? 'Customer';
                        $smsMessage = "Congratulations! Your order #{$order_id} has been delivered successfully. Thank you for choosing PureFlow! 🎉";
                        
                        $phoneNumber = trim($consumer['contact_number']);
                        error_log("SMS DEBUG: Consumer ID: {$order['consumer_id']}, Phone from DB: '{$phoneNumber}'");
                        
                        if (!empty($phoneNumber)) {
                            $smsResult = sendSMS($phoneNumber, $smsMessage);
                            
                            if ($smsResult['success']) {
                                error_log("SUCCESS: SMS sent to consumer {$order['consumer_id']} (phone: {$phoneNumber}) for order {$order_id}");
                                error_log("SMS SUCCESS: Message SID: " . ($smsResult['message_sid'] ?? 'N/A') . ", Status: " . ($smsResult['status'] ?? 'N/A'));
                            } else {
                                error_log("WARNING: SMS failed for consumer {$order['consumer_id']} order {$order_id}: " . $smsResult['message']);
                                error_log("SMS ERROR: Error Code: " . ($smsResult['error_code'] ?? 'N/A') . ", HTTP Code: " . ($smsResult['http_code'] ?? 'N/A'));
                            }
                        } else {
                            error_log("WARNING: Consumer {$order['consumer_id']} has empty contact_number after trim, SMS not sent for order {$order_id}");
                        }
                    } else {
                        error_log("WARNING: Consumer {$order['consumer_id']} has no valid contact number. Contact number from DB: '" . ($consumer['contact_number'] ?? 'NULL') . "', SMS not sent for order {$order_id}");
                    }
                } catch (Exception $smsError) {
                    error_log("ERROR: SMS sending failed for order {$order_id}: " . $smsError->getMessage());
                }
            }
            
            // Create notification for distributor about status update
            // Get the distributor_id for this shop
            $stmt2 = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ?");
            $stmt2->execute([$order['shop_id']]);
            $shop = $stmt2->fetch(PDO::FETCH_ASSOC);
            
            if ($shop && $shop['distributor_id']) {
                $customerName = $order['consumer_name'] ?? 'Customer';
                $distributor_notification_message = "Order #{$order_id} from {$customerName} status updated to: {$status}";
                
                $stmt3 = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES ('Distributor', ?, ?, 'Unread', CURRENT_TIMESTAMP)");
                $stmt3->execute([$shop['distributor_id'], $distributor_notification_message]);
            }
            
            $pdo->commit();
            echo json_encode([
                'success' => true, 
                'message' => 'Order status updated successfully', 
                'data' => [
                    'order_id' => (int)$order_id, 
                    'status' => $status, 
                    'rider_id' => $order['rider_id'] ?? null
                ]
            ]);
        } else {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'error' => 'Order not found or no changes made']);
        }
    } catch(PDOException $e) {
        $pdo->rollBack();
        echo json_encode(['success' => false, 'error' => 'Failed to update order status: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?>

