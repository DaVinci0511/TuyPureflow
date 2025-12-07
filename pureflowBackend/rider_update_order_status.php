<?php

// CORS and JSON headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once 'db.php';

// Accept JSON or x-www-form-urlencoded or query params
$raw = file_get_contents('php://input');
$json = json_decode($raw, true);

$orderId = 0;
$status = '';
$notes = '';

if (is_array($json)) {
    $orderId = isset($json['order_id']) ? (int)$json['order_id'] : 0;
    $status = isset($json['status']) ? trim($json['status']) : '';
    $notes = isset($json['notes']) ? trim($json['notes']) : '';
} else if (!empty($_POST)) {
    $orderId = isset($_POST['order_id']) ? (int)$_POST['order_id'] : 0;
    $status = isset($_POST['status']) ? trim($_POST['status']) : '';
    $notes = isset($_POST['notes']) ? trim($_POST['notes']) : '';
} else {
    $orderId = isset($_GET['order_id']) ? (int)$_GET['order_id'] : 0;
    $status = isset($_GET['status']) ? trim($_GET['status']) : '';
    $notes = isset($_GET['notes']) ? trim($_GET['notes']) : '';
}

if ($orderId <= 0 || $status === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'order_id and status are required']);
    exit;
}

$allowedStatuses = ['Pending', 'Processing', 'Out for Delivery', 'Completed', 'Cancelled'];

if (!in_array($status, $allowedStatuses, true)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid status value']);
    exit;
}

try {
    // Ensure order exists and get consumer_id for notifications
    $stmt = $pdo->prepare("SELECT order_id, status, consumer_id FROM orders WHERE order_id = ?");
    $stmt->execute([$orderId]);
    $order = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$order) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Order not found']);
        exit;
    }

    // Update order status
    $stmt = $pdo->prepare("UPDATE orders SET status = ? WHERE order_id = ?");
    $stmt->execute([$status, $orderId]);

    // Create notification for consumer when order is delivered
    if ($status === 'Completed') {
        try {
            // Verify consumer_id exists
            if (empty($order['consumer_id'])) {
                error_log("ERROR: Cannot create notification - consumer_id is missing for order_id $orderId");
            } else {
                $consumer_id = (int)$order['consumer_id'];
                $notification_message = "🎉 Your order #{$orderId} has been delivered successfully! Thank you for your purchase!";
                
                // Insert notification using exact enum values from the table
                // Use CURRENT_TIMESTAMP for accurate current time and date
                // Ensure enum values match exactly: 'Consumer' (capital C) and 'Unread' (capital U)
                $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)");
                $result = $notifStmt->execute(['Consumer', $consumer_id, $notification_message, 'Unread']);
                
                if ($result) {
                    $notification_id = $pdo->lastInsertId();
                    
                    // Verify the notification was actually inserted
                    $verifyStmt = $pdo->prepare("SELECT notification_id, recipient_type, recipient_id, message, status FROM notifications WHERE notification_id = ?");
                    $verifyStmt->execute([$notification_id]);
                    $verifyNotification = $verifyStmt->fetch(PDO::FETCH_ASSOC);
                    
                    if ($verifyNotification) {
                        error_log("SUCCESS: Delivery notification created and verified - notification_id: $notification_id, consumer_id: $consumer_id, order_id: $orderId");
                        error_log("SUCCESS: Notification details - recipient_type: " . $verifyNotification['recipient_type'] . ", status: " . $verifyNotification['status']);
                    } else {
                        error_log("WARNING: Notification INSERT succeeded but verification query returned no results for notification_id: $notification_id");
                    }
                } else {
                    error_log("ERROR: Notification INSERT returned false for order_id $orderId, consumer_id: $consumer_id");
                    $errorInfo = $notifStmt->errorInfo();
                    error_log("ERROR: PDO Error Info: " . json_encode($errorInfo));
                }
                
                // Send SMS notification to consumer
                try {
                    // Get consumer's phone number and name
                    $consumerStmt = $pdo->prepare("SELECT contact_number, full_name FROM consumer WHERE consumer_id = ?");
                    $consumerStmt->execute([$consumer_id]);
                    $consumer = $consumerStmt->fetch(PDO::FETCH_ASSOC);
                    
                    if ($consumer && !empty($consumer['contact_number']) && trim($consumer['contact_number']) !== '') {
                        // Include SMS sending service
                        require_once __DIR__ . '/send_sms.php';
                        
                        $consumerName = $consumer['full_name'] ?? 'Customer';
                        $smsMessage = "Congratulations! Your order #{$orderId} has been delivered successfully. Thank you for choosing PureFlow! 🎉";
                        
                        $phoneNumber = trim($consumer['contact_number']);
                        if (!empty($phoneNumber)) {
                            $smsResult = sendSMS($phoneNumber, $smsMessage);
                            
                            if ($smsResult['success']) {
                                error_log("SUCCESS: SMS sent to consumer {$consumer_id} (phone: {$phoneNumber}) for order {$orderId}");
                            } else {
                                error_log("WARNING: SMS failed for consumer {$consumer_id} order {$orderId}: " . $smsResult['message']);
                            }
                        } else {
                            error_log("WARNING: Consumer {$consumer_id} has empty contact_number, SMS not sent for order {$orderId}");
                        }
                    } else {
                        error_log("WARNING: Consumer {$consumer_id} has no valid contact number, SMS not sent for order {$orderId}");
                    }
                } catch (Exception $smsError) {
                    // Don't fail the order update if SMS fails
                    error_log("ERROR: SMS sending failed for order {$orderId}: " . $smsError->getMessage());
                }
            }
        } catch (PDOException $e) {
            // Log detailed error but don't fail the order status update
            error_log("ERROR: Failed to create delivery notification for consumer: " . $e->getMessage());
            error_log("ERROR: SQL Error Code: " . $e->getCode());
            error_log("ERROR: Error Info: " . json_encode($e->errorInfo ?? []));
            error_log("ERROR: Order ID: $orderId, Consumer ID: " . ($order['consumer_id'] ?? 'NULL'));
        }
    }

    echo json_encode([
        'success' => true,
        'message' => 'Order status updated',
        'order' => [
            'id' => (int)$orderId,
            'status' => $status,
        ]
    ]);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Update error: ' . $e->getMessage()]);
}

?>
