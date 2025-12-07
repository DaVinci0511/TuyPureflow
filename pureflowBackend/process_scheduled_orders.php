<?php
/**
 * Process Scheduled Orders
 * This script should be run via cron job (e.g., every hour or daily)
 * It processes scheduled orders that are due for delivery
 * 
 * Cron example (runs daily at 6 AM):
 * 0 6 * * * /usr/bin/php /path/to/process_scheduled_orders.php
 */

header('Content-Type: application/json');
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
    error_log('Database connection failed: ' . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Database connection failed']);
    exit;
}

try {
    $pdo->beginTransaction();
    
    // Get current date and time
    $currentDate = date('Y-m-d');
    $currentTime = date('H:i:s');
    
    // Find scheduled orders that are due today (or past due)
    $stmt = $pdo->prepare("
        SELECT 
            o.*,
            oi.container_id,
            oi.quantity,
            oi.price
        FROM orders o
        JOIN order_items oi ON o.order_id = oi.order_id
        WHERE o.is_scheduled = 1
        AND o.status = 'Pending'
        AND o.scheduled_date <= ?
        AND (
            o.scheduled_time IS NULL 
            OR o.scheduled_time <= ?
            OR o.scheduled_date < ?
        )
    ");
    $stmt->execute([$currentDate, $currentTime, $currentDate]);
    $dueOrders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $processedCount = 0;
    $errors = [];
    
    foreach ($dueOrders as $order) {
        try {
            // Check stock availability
            $stockCheck = $pdo->prepare("SELECT stock_quantity FROM container WHERE container_id = ?");
            $stockCheck->execute([$order['container_id']]);
            $stockRow = $stockCheck->fetch(PDO::FETCH_ASSOC);
            
            if (!$stockRow || $stockRow['stock_quantity'] < $order['quantity']) {
                $errors[] = "Order #{$order['order_id']}: Insufficient stock";
                // Update order status to indicate stock issue
                $updateStmt = $pdo->prepare("UPDATE orders SET status = 'Pending', estimated_delivery = 'Stock unavailable' WHERE order_id = ?");
                $updateStmt->execute([$order['order_id']]);
                continue;
            }
            
            // Deduct stock
            $deductStmt = $pdo->prepare("UPDATE container SET stock_quantity = stock_quantity - ? WHERE container_id = ? AND stock_quantity >= ?");
            $deductStmt->execute([$order['quantity'], $order['container_id'], $order['quantity']]);
            
            if ($deductStmt->rowCount() === 0) {
                $errors[] = "Order #{$order['order_id']}: Stock deduction failed";
                continue;
            }
            
            // Find distributor and assign rider
            $shopStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
            $shopStmt->execute([$order['shop_id']]);
            $shopRow = $shopStmt->fetch(PDO::FETCH_ASSOC);
            
            $rider_id = null;
            $estimated_delivery = '30-45 minutes';
            
            if ($shopRow && !empty($shopRow['distributor_id'])) {
                $distributorId = (int)$shopRow['distributor_id'];
                $pickRider = $pdo->prepare("
                    SELECT r.rider_id
                    FROM rider r
                    WHERE r.distributor_id = ? AND r.is_active = 'Active'
                    ORDER BY 
                        (
                            SELECT COALESCE(MAX(rl.updated_at), '1970-01-01')
                            FROM rider_locations rl
                            WHERE rl.rider_id = r.rider_id
                        ) ASC
                    LIMIT 1
                ");
                $pickRider->execute([$distributorId]);
                if ($riderRow = $pickRider->fetch(PDO::FETCH_ASSOC)) {
                    $rider_id = (int)$riderRow['rider_id'];
                }
            }
            
            // Update order status to pending and assign rider
            $updateOrderStmt = $pdo->prepare("UPDATE orders SET status = 'Pending', rider_id = ?, estimated_delivery = ? WHERE order_id = ?");
            $updateOrderStmt->execute([$rider_id, $estimated_delivery, $order['order_id']]);
            
            // Handle recurring orders - create next scheduled order
            if ($order['recurrence_type'] && $order['recurrence_type'] !== 'none' && $order['next_scheduled_date']) {
                $nextDate = new DateTime($order['next_scheduled_date']);
                $nextScheduledDate = $nextDate->format('Y-m-d');
                
                // Calculate next scheduled date after this one
                switch ($order['recurrence_type']) {
                    case 'weekly':
                        $nextDate->modify('+1 week');
                        break;
                    case 'biweekly':
                        $nextDate->modify('+2 weeks');
                        break;
                    case 'monthly':
                        $nextDate->modify('+1 month');
                        break;
                }
                $futureScheduledDate = $nextDate->format('Y-m-d');
                
                // Create next scheduled order
                $createNextStmt = $pdo->prepare("
                    INSERT INTO orders (
                        consumer_id, shop_id, address_id, status, total_amount,
                        is_scheduled, scheduled_date, scheduled_time, recurrence_type, 
                        next_scheduled_date, parent_order_id, order_date
                    ) VALUES (?, ?, ?, 'Pending', ?, 1, ?, ?, ?, ?, ?, NOW())
                ");
                $createNextStmt->execute([
                    $order['consumer_id'],
                    $order['shop_id'],
                    $order['address_id'],
                    $order['total_amount'],
                    $nextScheduledDate,
                    $order['scheduled_time'],
                    $order['recurrence_type'],
                    $futureScheduledDate,
                    $order['parent_order_id'] ?: $order['order_id']
                ]);
            }
            
            $processedCount++;
        } catch(PDOException $e) {
            $errors[] = "Order #{$order['order_id']}: " . $e->getMessage();
            error_log("Error processing order #{$order['order_id']}: " . $e->getMessage());
        }
    }
    
    $pdo->commit();
    
    $result = [
        'success' => true,
        'processed' => $processedCount,
        'total_due' => count($dueOrders),
        'errors' => $errors
    ];
    
    echo json_encode($result);
    error_log("Scheduled orders processed: {$processedCount} of " . count($dueOrders));
    
} catch(PDOException $e) {
    $pdo->rollBack();
    error_log('Failed to process scheduled orders: ' . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Failed to process scheduled orders: ' . $e->getMessage()]);
}
?>

