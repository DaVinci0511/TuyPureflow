<?php
/**
 * check_delivery_status.php
 * 
 * This endpoint helps consumers easily know when their order is delivered.
 * It provides:
 * - Current delivery status of active/recent orders
 * - New delivery notifications
 * - Delivery confirmation details
 * - Real-time delivery updates
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Database connection
$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $consumer_id = isset($_GET['consumer_id']) ? (int)$_GET['consumer_id'] : 0;
    $order_id = isset($_GET['order_id']) ? (int)$_GET['order_id'] : 0; // Optional: check specific order
    
    if (!$consumer_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Missing consumer_id']);
        exit;
    }

    try {
        $response = [
            'success' => true,
            'has_delivery_update' => false,
            'delivered_orders' => [],
            'pending_deliveries' => [],
            'new_notifications' => [],
            'delivery_status' => []
        ];

        // 1. Check for recently delivered orders (last 24 hours)
        $deliveredQuery = "
            SELECT 
                o.order_id,
                o.status,
                o.order_date,
                o.completed_at,
                o.delivery_address,
                o.delivery_map,
                s.shop_name,
                s.latitude AS shop_latitude,
                s.longitude AS shop_longitude,
                o.total_amount
            FROM orders o
            LEFT JOIN shop s ON o.shop_id = s.shop_id
            WHERE o.consumer_id = ?
                AND o.status = 'Completed'
                AND (o.order_date >= DATE_SUB(NOW(), INTERVAL 24 HOUR) 
                     OR o.completed_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR))
            ORDER BY COALESCE(o.completed_at, o.order_date) DESC
        ";
        
        if ($order_id > 0) {
            $deliveredQuery .= " AND o.order_id = ?";
            $stmt = $pdo->prepare($deliveredQuery);
            $stmt->execute([$consumer_id, $order_id]);
        } else {
            $stmt = $pdo->prepare($deliveredQuery);
            $stmt->execute([$consumer_id]);
        }
        
        $deliveredOrders = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        if (!empty($deliveredOrders)) {
            $response['has_delivery_update'] = true;
            $response['delivered_orders'] = $deliveredOrders;
        }

        // 2. Check for orders currently out for delivery
        $pendingQuery = "
            SELECT 
                o.order_id,
                o.status,
                o.order_date,
                o.delivery_address,
                o.delivery_map,
                s.shop_name,
                s.latitude AS shop_latitude,
                s.longitude AS shop_longitude,
                o.total_amount,
                r.rider_id,
                CONCAT(r.first_name, ' ', r.last_name) AS rider_name,
                rl.latitude AS rider_latitude,
                rl.longitude AS rider_longitude,
                rl.updated_at AS rider_location_updated
            FROM orders o
            LEFT JOIN shop s ON o.shop_id = s.shop_id
            LEFT JOIN rider r ON o.rider_id = r.rider_id
            LEFT JOIN rider_locations rl ON r.rider_id = rl.rider_id 
                AND rl.updated_at = (
                    SELECT MAX(updated_at) 
                    FROM rider_locations 
                    WHERE rider_id = r.rider_id
                )
            WHERE o.consumer_id = ?
                AND o.status = 'Out for Delivery'
            ORDER BY o.order_date DESC
        ";
        
        if ($order_id > 0) {
            $pendingQuery .= " AND o.order_id = ?";
            $stmt = $pdo->prepare($pendingQuery);
            $stmt->execute([$consumer_id, $order_id]);
        } else {
            $stmt = $pdo->prepare($pendingQuery);
            $stmt->execute([$consumer_id]);
        }
        
        $pendingDeliveries = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $response['pending_deliveries'] = $pendingDeliveries;

        // 3. Check for new delivery-related notifications (last 24 hours)
        $notifQuery = "
            SELECT 
                notification_id,
                message,
                status,
                created_at
            FROM notifications
            WHERE recipient_type = 'Consumer'
                AND recipient_id = ?
                AND (message LIKE '%delivered%' 
                     OR message LIKE '%delivery%'
                     OR message LIKE '%🎉%'
                     OR message LIKE '%Order #%')
                AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
            ORDER BY created_at DESC
            LIMIT 10
        ";
        
        $stmt = $pdo->prepare($notifQuery);
        $stmt->execute([$consumer_id]);
        $notifications = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Filter unread delivery notifications
        $newNotifications = array_filter($notifications, function($notif) {
            return strtolower($notif['status']) === 'unread';
        });
        
        if (!empty($newNotifications)) {
            $response['has_delivery_update'] = true;
            $response['new_notifications'] = array_values($newNotifications);
        }

        // 4. Get overall delivery status summary
        $statusQuery = "
            SELECT 
                status,
                COUNT(*) as count,
                MAX(order_date) as latest_order
            FROM orders
            WHERE consumer_id = ?
                AND status IN ('Out for Delivery', 'Processing', 'Pending', 'Completed')
                AND order_date >= DATE_SUB(NOW(), INTERVAL 7 DAY)
            GROUP BY status
        ";
        
        $stmt = $pdo->prepare($statusQuery);
        $stmt->execute([$consumer_id]);
        $statusSummary = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $response['delivery_status'] = $statusSummary;

        // 5. Check if there's a completed order that might need attention
        $latestCompletedQuery = "
            SELECT 
                o.order_id,
                o.status,
                o.completed_at,
                o.order_date,
                s.shop_name,
                COUNT(n.notification_id) as notification_count,
                MAX(CASE WHEN n.status = 'Unread' THEN 1 ELSE 0 END) as has_unread_notification
            FROM orders o
            LEFT JOIN shop s ON o.shop_id = s.shop_id
            LEFT JOIN notifications n ON n.recipient_type = 'Consumer' 
                AND n.recipient_id = o.consumer_id
                AND n.message LIKE CONCAT('%Order #', o.order_id, '%')
            WHERE o.consumer_id = ?
                AND o.status = 'Completed'
            ORDER BY COALESCE(o.completed_at, o.order_date) DESC
            LIMIT 1
        ";
        
        $stmt = $pdo->prepare($latestCompletedQuery);
        $stmt->execute([$consumer_id]);
        $latestCompleted = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if ($latestCompleted) {
            $response['latest_completed_order'] = $latestCompleted;
            
            // If there's an unread notification about this delivery, flag it
            if ($latestCompleted['has_unread_notification']) {
                $response['has_delivery_update'] = true;
                $response['has_unread_delivery_notification'] = true;
            }
        }

        // 6. Calculate unread notification count specifically for deliveries
        $unreadCountQuery = "
            SELECT COUNT(*) as unread_count
            FROM notifications
            WHERE recipient_type = 'Consumer'
                AND recipient_id = ?
                AND status = 'Unread'
                AND (message LIKE '%delivered%' 
                     OR message LIKE '%delivery%'
                     OR message LIKE '%🎉%')
        ";
        
        $stmt = $pdo->prepare($unreadCountQuery);
        $stmt->execute([$consumer_id]);
        $unreadCount = $stmt->fetch(PDO::FETCH_ASSOC);
        
        $response['unread_delivery_notification_count'] = (int)($unreadCount['unread_count'] ?? 0);

        // 7. Quick delivery status indicator
        $hasAnyDeliveryUpdate = 
            !empty($response['delivered_orders']) ||
            !empty($response['new_notifications']) ||
            ($response['unread_delivery_notification_count'] > 0) ||
            (isset($response['latest_completed_order']) && $response['latest_completed_order']['has_unread_notification']);
        
        $response['has_delivery_update'] = $hasAnyDeliveryUpdate;
        $response['timestamp'] = date('Y-m-d H:i:s');

        echo json_encode($response);

    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Failed to check delivery status: ' . $e->getMessage()]);
    }
} else {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Invalid request method. Use GET.']);
}
?>

