<?php
/**
 * Script to remove all orders for December 4 and 5, 2025
 * Deletes orders and related records:
 * - Orders table entries
 * - Order items table entries
 * - Delivery records
 * 
 * Usage: Access via browser or GET request
 * Optional parameters: 
 *   - shop_id (default: 4) - Shop ID to remove orders from
 *   - date1 (default: 2025-12-04) - First date to remove
 *   - date2 (default: 2025-12-05) - Second date to remove
 *   - confirm (required: 'yes') - Safety confirmation
 * 
 * Example:
 *   remove_december_4_5_orders.php?confirm=yes
 *   remove_december_4_5_orders.php?shop_id=4&date1=2025-12-04&date2=2025-12-05&confirm=yes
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

// Support both GET and POST methods
$requestMethod = $_SERVER['REQUEST_METHOD'];
$requestData = ($requestMethod === 'POST') ? $_POST : $_GET;

// Safety check - require confirmation
$confirm = isset($requestData['confirm']) ? $requestData['confirm'] : null;
if ($confirm !== 'yes') {
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Safety confirmation required. Add ?confirm=yes to the URL (GET) or confirm=yes in POST data to proceed.',
        'warning' => 'This will permanently delete all orders for the specified dates!',
        'method' => $requestMethod
    ]);
    exit;
}

try {
    require_once 'db.php';
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php: " . substr($dbOutput, 0, 100));
    }
    ob_start();
    
    // Set timezone to Asia/Manila for consistent date handling
    date_default_timezone_set('Asia/Manila');
    $pdo->exec("SET time_zone = '+08:00'");
    
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $e->getMessage()
    ]);
    exit;
}

// Configuration - support both GET and POST
$shop_id = isset($requestData['shop_id']) ? intval($requestData['shop_id']) : 4;
$date1 = isset($requestData['date1']) ? $requestData['date1'] : '2025-12-04';
$date2 = isset($requestData['date2']) ? $requestData['date2'] : '2025-12-05';

// Validate date format
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date1) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date2)) {
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid date format. Use YYYY-MM-DD (e.g., 2025-12-04)'
    ]);
    exit;
}

// Validate dates
$dateParts1 = explode('-', $date1);
$dateParts2 = explode('-', $date2);
if (!checkdate((int)$dateParts1[1], (int)$dateParts1[2], (int)$dateParts1[0]) ||
    !checkdate((int)$dateParts2[1], (int)$dateParts2[2], (int)$dateParts2[0])) {
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid dates: ' . $date1 . ' or ' . $date2
    ]);
    exit;
}

try {
    // Verify shop exists
    $shopCheck = $pdo->prepare("SELECT shop_id, distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
    $shopCheck->execute([$shop_id]);
    $shop = $shopCheck->fetch(PDO::FETCH_ASSOC);
    
    if (!$shop) {
        ob_end_clean();
        http_response_code(404);
        echo json_encode([
            'success' => false,
            'error' => "Shop with shop_id=$shop_id not found."
        ]);
        exit;
    }
    
    $distributor_id = intval($shop['distributor_id']);
    
    // Get counts BEFORE deletion for reporting
    $countStmt = $pdo->prepare("
        SELECT 
            COUNT(*) as total_orders,
            COUNT(CASE WHEN DATE(order_date) = ? THEN 1 END) as orders_date1,
            COUNT(CASE WHEN DATE(order_date) = ? THEN 1 END) as orders_date2,
            COALESCE(SUM(total_amount), 0) as total_revenue
        FROM orders 
        WHERE shop_id = ?
        AND (DATE(order_date) = ? OR DATE(order_date) = ?)
    ");
    // Parameters: date1 (for COUNT), date2 (for COUNT), shop_id, date1 (for WHERE), date2 (for WHERE)
    $countStmt->execute([$date1, $date2, $shop_id, $date1, $date2]);
    $beforeCounts = $countStmt->fetch(PDO::FETCH_ASSOC);
    
    // Get order IDs that will be deleted
    $orderIdsStmt = $pdo->prepare("
        SELECT order_id 
        FROM orders 
        WHERE shop_id = ?
        AND (DATE(order_date) = ? OR DATE(order_date) = ?)
    ");
    $orderIdsStmt->execute([$shop_id, $date1, $date2]);
    $orderIds = $orderIdsStmt->fetchAll(PDO::FETCH_COLUMN);
    
    if (empty($orderIds)) {
        ob_end_clean();
        echo json_encode([
            'success' => true,
            'message' => "No orders found for dates $date1 and $date2 (shop_id=$shop_id)",
            'deleted' => [
                'orders' => 0,
                'order_items' => 0,
                'delivery_records' => 0
            ]
        ]);
        exit;
    }
    
    $orderIdsPlaceholder = implode(',', array_fill(0, count($orderIds), '?'));
    
    // Count related records before deletion
    $orderItemsCountStmt = $pdo->prepare("
        SELECT COUNT(*) as count
        FROM order_items 
        WHERE order_id IN ($orderIdsPlaceholder)
    ");
    $orderItemsCountStmt->execute($orderIds);
    $orderItemsCount = $orderItemsCountStmt->fetch(PDO::FETCH_ASSOC)['count'];
    
    $deliveryRecordsCountStmt = $pdo->prepare("
        SELECT COUNT(*) as count
        FROM delivery_record 
        WHERE order_id IN ($orderIdsPlaceholder)
    ");
    $deliveryRecordsCountStmt->execute($orderIds);
    $deliveryRecordsCount = $deliveryRecordsCountStmt->fetch(PDO::FETCH_ASSOC)['count'];
    
    // Begin transaction
    $pdo->beginTransaction();
    
    try {
        // Delete delivery records first (foreign key constraint)
        $deleteDeliveryStmt = $pdo->prepare("
            DELETE FROM delivery_record 
            WHERE order_id IN ($orderIdsPlaceholder)
        ");
        $deleteDeliveryStmt->execute($orderIds);
        $deletedDeliveryRecords = $deleteDeliveryStmt->rowCount();
        
        // Delete order items
        $deleteOrderItemsStmt = $pdo->prepare("
            DELETE FROM order_items 
            WHERE order_id IN ($orderIdsPlaceholder)
        ");
        $deleteOrderItemsStmt->execute($orderIds);
        $deletedOrderItems = $deleteOrderItemsStmt->rowCount();
        
        // Delete orders
        $deleteOrdersStmt = $pdo->prepare("
            DELETE FROM orders 
            WHERE shop_id = ?
            AND (DATE(order_date) = ? OR DATE(order_date) = ?)
        ");
        $deleteOrdersStmt->execute([$shop_id, $date1, $date2]);
        $deletedOrders = $deleteOrdersStmt->rowCount();
        
        // Commit transaction
        $pdo->commit();
        
        // Verify deletion
        $verifyStmt = $pdo->prepare("
            SELECT COUNT(*) as remaining_orders
            FROM orders 
            WHERE shop_id = ?
            AND (DATE(order_date) = ? OR DATE(order_date) = ?)
        ");
        $verifyStmt->execute([$shop_id, $date1, $date2]);
        $verification = $verifyStmt->fetch(PDO::FETCH_ASSOC);
        
        ob_end_clean();
        echo json_encode([
            'success' => true,
            'message' => "Successfully removed orders for dates $date1 and $date2 (shop_id=$shop_id)",
            'deleted' => [
                'orders' => $deletedOrders,
                'order_items' => $deletedOrderItems,
                'delivery_records' => $deletedDeliveryRecords
            ],
            'before_deletion' => [
                'total_orders' => intval($beforeCounts['total_orders']),
                'orders_date1' => intval($beforeCounts['orders_date1']),
                'orders_date2' => intval($beforeCounts['orders_date2']),
                'total_revenue' => floatval($beforeCounts['total_revenue'])
            ],
            'verification' => [
                'remaining_orders' => intval($verification['remaining_orders']),
                'deletion_successful' => ($verification['remaining_orders'] == 0)
            ],
            'shop_id' => $shop_id,
            'distributor_id' => $distributor_id,
            'dates_removed' => [$date1, $date2]
        ], JSON_PRETTY_PRINT);
        
        // Log the deletion
        error_log("Removed orders for dates $date1 and $date2 - Shop ID: $shop_id, Orders: $deletedOrders, Order Items: $deletedOrderItems, Delivery Records: $deletedDeliveryRecords");
        
    } catch (Exception $e) {
        $pdo->rollBack();
        ob_end_clean();
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'error' => 'Error deleting orders: ' . $e->getMessage(),
            'file' => $e->getFile(),
            'line' => $e->getLine()
        ]);
        error_log("Error in remove_december_4_5_orders: " . $e->getMessage());
    }
    
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Error: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine()
    ]);
    error_log("Error in remove_december_4_5_orders: " . $e->getMessage());
}
?>

