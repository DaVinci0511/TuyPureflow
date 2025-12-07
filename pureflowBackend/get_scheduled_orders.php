<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $consumer_id = $_GET['consumer_id'] ?? null;
    
    if (!$consumer_id) {
        echo json_encode(['success' => false, 'error' => 'Missing consumer_id']);
        exit;
    }
    
    try {
        // Fetch all scheduled orders for the consumer (including recurring orders)
        $stmt = $pdo->prepare("
            SELECT 
                o.*,
                s.name as shop_name,
                DATE_FORMAT(o.scheduled_date, '%Y-%m-%d') as scheduled_date_formatted,
                DATE_FORMAT(o.scheduled_time, '%H:%i') as scheduled_time_formatted,
                DATE_FORMAT(o.next_scheduled_date, '%Y-%m-%d') as next_scheduled_date_formatted,
                DATE_FORMAT(o.order_date, '%Y-%m-%d %H:%i:%s') as order_date_formatted
            FROM orders o
            LEFT JOIN shop s ON o.shop_id = s.shop_id
            WHERE o.consumer_id = ? 
            AND o.is_scheduled = 1
            AND o.status = 'Pending'
            ORDER BY o.scheduled_date ASC, o.scheduled_time ASC
        ");
        $stmt->execute([$consumer_id]);
        $scheduledOrders = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Fetch order items for each scheduled order
        foreach ($scheduledOrders as &$order) {
            $itemsStmt = $pdo->prepare("
                SELECT 
                    oi.*,
                    c.container_name,
                    c.image_path as container_image
                FROM order_items oi
                JOIN container c ON oi.container_id = c.container_id
                WHERE oi.order_id = ?
            ");
            $itemsStmt->execute([$order['order_id']]);
            $order['items'] = $itemsStmt->fetchAll(PDO::FETCH_ASSOC);
        }
        
        echo json_encode(['success' => true, 'scheduled_orders' => $scheduledOrders]);
    } catch(PDOException $e) {
        error_log('Failed to fetch scheduled orders: ' . $e->getMessage());
        echo json_encode(['success' => false, 'error' => 'Failed to fetch scheduled orders: ' . $e->getMessage()]);
    }
    exit;
}

// Handle cancellation of scheduled order
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $action = $data['action'] ?? null;
    $order_id = $data['order_id'] ?? null;
    $consumer_id = $data['consumer_id'] ?? null;
    
    if ($action === 'cancel' && $order_id && $consumer_id) {
        try {
            // Verify the order belongs to the consumer and is scheduled
            $verifyStmt = $pdo->prepare("SELECT order_id FROM orders WHERE order_id = ? AND consumer_id = ? AND is_scheduled = 1");
            $verifyStmt->execute([$order_id, $consumer_id]);
            
            if (!$verifyStmt->fetch()) {
                echo json_encode(['success' => false, 'error' => 'Order not found or cannot be cancelled']);
                exit;
            }
            
            // Cancel the scheduled order
            $cancelStmt = $pdo->prepare("UPDATE orders SET status = 'Cancelled' WHERE order_id = ?");
            $cancelStmt->execute([$order_id]);
            
            echo json_encode(['success' => true, 'message' => 'Scheduled order cancelled successfully']);
        } catch(PDOException $e) {
            error_log('Failed to cancel scheduled order: ' . $e->getMessage());
            echo json_encode(['success' => false, 'error' => 'Failed to cancel order: ' . $e->getMessage()]);
        }
        exit;
    }
    
    echo json_encode(['success' => false, 'error' => 'Invalid action']);
    exit;
}

echo json_encode(['success' => false, 'error' => 'Invalid request method']);
?>

