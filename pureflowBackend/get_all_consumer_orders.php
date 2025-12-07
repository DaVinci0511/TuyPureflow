<?php
// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

// Get consumer_id from query string
$consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;

if (!$consumer_id) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Missing consumer_id']);
    exit;
}

try {
    // Include database connection
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in get_all_consumer_orders: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response

    // Fetch all orders for the consumer
    $stmt = $pdo->prepare('
        SELECT o.*, s.name as business_name, s.location, s.contact_number
        FROM orders o 
        LEFT JOIN shop s ON o.shop_id = s.shop_id 
        WHERE o.consumer_id = ? 
        ORDER BY o.order_date DESC
    ');

    $stmt->execute([$consumer_id]);
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

    ob_end_clean();
    echo json_encode([
        'success' => true,
        'orders' => $orders,
        'count' => count($orders)
    ]);
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    exit;
}
?>
