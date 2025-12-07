<?php
// Start output buffering to catch any unexpected output
ob_start();

// Suppress any warnings/errors that might output HTML
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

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

try {
    // Include database connection
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in debug_database: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode([
        'success' => false,
        'message' => 'Database connection failed: ' . $e->getMessage(),
        'debug' => []
    ]);
    exit;
}

$response = [
    'success' => false,
    'message' => '',
    'debug' => []
];

$response['debug']['database_connected'] = true;

// Check if database exists
$db_check = $pdo->query("SELECT DATABASE() as current_db");
if ($db_check) {
    $db_info = $db_check->fetch(PDO::FETCH_ASSOC);
    $response['debug']['current_database'] = $db_info['current_db'];
}

// List all tables
$tables_result = $pdo->query("SHOW TABLES");
$tables = [];
if ($tables_result) {
    while ($row = $tables_result->fetch(PDO::FETCH_NUM)) {
        $tables[] = $row[0];
    }
}
$response['debug']['tables'] = $tables;

// Check if orders table exists and has data
if (in_array('orders', $tables)) {
    try {
        $orders_count = $pdo->query("SELECT COUNT(*) as count FROM orders");
        if ($orders_count) {
            $count = $orders_count->fetch(PDO::FETCH_ASSOC);
            $response['debug']['orders_count'] = $count['count'];
        }
        
        // Check if consumer_id exists in orders
        if ($consumer_id > 0) {
            $stmt = $pdo->prepare("SELECT COUNT(*) as count FROM orders WHERE consumer_id = ?");
            $stmt->execute([$consumer_id]);
            $count = $stmt->fetch(PDO::FETCH_ASSOC);
            $response['debug']['consumer_orders_count'] = $count['count'];
            
            // Get recent orders for this consumer (limit columns to avoid large blobs)
            $stmt2 = $pdo->prepare("SELECT order_id, consumer_id, shop_id, total_amount, status, order_date FROM orders WHERE consumer_id = ? ORDER BY order_date DESC LIMIT 3");
            $stmt2->execute([$consumer_id]);
            $recent_orders = $stmt2->fetchAll(PDO::FETCH_ASSOC);
            $response['debug']['recent_orders'] = $recent_orders;
        }
    } catch (Exception $e) {
        $response['debug']['orders_error'] = $e->getMessage();
    }
}

// Check if shop table exists
if (in_array('shop', $tables)) {
    try {
        $shop_count = $pdo->query("SELECT COUNT(*) as count FROM shop");
        if ($shop_count) {
            $count = $shop_count->fetch(PDO::FETCH_ASSOC);
            $response['debug']['shops_count'] = $count['count'];
        }
    } catch (Exception $e) {
        $response['debug']['shop_error'] = $e->getMessage();
    }
}

$response['success'] = true;
$response['message'] = 'Database check completed successfully';

ob_end_clean();
// Ensure we output JSON even if there were errors
echo json_encode($response, JSON_PARTIAL_OUTPUT_ON_ERROR);
?>
