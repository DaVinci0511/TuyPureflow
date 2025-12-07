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
        error_log("Unexpected output from db.php in modify_order: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response

    // Get JSON input
    $data = json_decode(file_get_contents("php://input"), true);

    // Validate required fields
    if (!isset($data['order_id']) || !isset($data['modification_type']) || !isset($data['new_value']) || !isset($data['consumer_id'])) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing required fields']);
        exit;
    }

    $order_id = intval($data['order_id']);
    $modification_type = trim($data['modification_type']);
    $new_value = trim($data['new_value']);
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

    // Check if order can be modified (not completed or cancelled)
    if (in_array($order['status'], ['Completed', 'Cancelled'])) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Order cannot be modified']);
        exit;
    }

    // Create order modifications table if it doesn't exist
    $createTable = "CREATE TABLE IF NOT EXISTS order_modifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        consumer_id INT NOT NULL,
        modification_type VARCHAR(50) NOT NULL,
        new_value TEXT NOT NULL,
        status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
        FOREIGN KEY (consumer_id) REFERENCES consumer(consumer_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci";

    $pdo->exec($createTable);

    // Insert modification request
    $stmt = $pdo->prepare("INSERT INTO order_modifications (order_id, consumer_id, modification_type, new_value) VALUES (?, ?, ?, ?)");
    $stmt->execute([$order_id, $consumer_id, $modification_type, $new_value]);

    ob_end_clean();
    echo json_encode([
        'success' => true, 
        'message' => 'Modification request sent successfully',
        'modification_id' => (int)$pdo->lastInsertId()
    ]);
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    exit;
}
?>
