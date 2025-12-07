<?php
// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

try {
    // Include database connection
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in cancel_order: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response

    // Get JSON input
    $data = json_decode(file_get_contents("php://input"), true);

    // Validate required fields
    if (!isset($data['order_id']) || !isset($data['consumer_id'])) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing required fields']);
        exit;
    }

    $order_id = intval($data['order_id']);
    $consumer_id = intval($data['consumer_id']);

    // Check if order exists and belongs to consumer
    $checkOrder = $pdo->prepare("SELECT order_id, status FROM orders WHERE order_id = ? AND consumer_id = ?");
    $checkOrder->execute([$order_id, $consumer_id]);
    $order = $checkOrder->fetch(PDO::FETCH_ASSOC);

    if (!$order) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Order not found or not authorized']);
        exit;
    }

    // Check if order can be cancelled (not completed or already cancelled)
    if (in_array($order['status'], ['Completed', 'Cancelled'])) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Order cannot be cancelled']);
        exit;
    }

    // Start transaction
    $pdo->beginTransaction();

    // Update order status to cancelled
    $stmt = $pdo->prepare("UPDATE orders SET status = 'Cancelled' WHERE order_id = ? AND consumer_id = ?");
    $stmt->execute([$order_id, $consumer_id]);

    // Also cancel any pending modifications
    $cancelModifications = $pdo->prepare("UPDATE order_modifications SET status = 'rejected' WHERE order_id = ? AND status = 'pending'");
    $cancelModifications->execute([$order_id]);

    $pdo->commit();

    ob_end_clean();
    echo json_encode([
        'success' => true, 
        'message' => 'Order cancelled successfully'
    ]);
} catch (Exception $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    exit;
}
?>
