<?php
// Suppress any warnings/notices that might corrupt JSON output
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);

// Start output buffering to catch any unexpected output
ob_start();

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

// Only allow POST requests for updating user info
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'This endpoint only accepts POST requests to update user info.']);
    exit;
}

try {
    // Include database connection
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in update_consumer_profile: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response

    // Get POST data
    $data = json_decode(file_get_contents('php://input'), true);
    if (!$data) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Invalid or missing JSON body.']);
        exit;
    }

    $consumer_id = isset($data['consumer_id']) ? intval($data['consumer_id']) : 0;
    $name        = isset($data['full_name']) ? trim($data['full_name']) : (isset($data['name']) ? trim($data['name']) : '');
    $phone       = isset($data['contact_number']) ? trim($data['contact_number']) : (isset($data['phone']) ? trim($data['phone']) : '');
    $password    = isset($data['password']) ? $data['password'] : null; // optional

    if (!$consumer_id) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing consumer_id']);
        exit;
    }

    // Build update query
    $fields = [];
    $params = [];

    if ($name !== '') {
        $fields[] = 'full_name = ?';
        $params[] = $name;
    }
    if ($phone !== '') {
        $fields[] = 'contact_number = ?';
        $params[] = $phone;
    }

    // Optional password update: support legacy plaintext and rehash
    if ($password !== null && $password !== '') {
        // Always hash new password
        $fields[] = 'password = ?';
        $params[] = password_hash($password, PASSWORD_DEFAULT);
    }

    if (empty($fields)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'No fields to update.']);
        exit;
    }

    $params[] = $consumer_id;
    $sql = 'UPDATE consumer SET ' . implode(', ', $fields) . ' WHERE consumer_id = ?';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    ob_end_clean();
    echo json_encode(['success' => true]);
    
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Server error: ' . $e->getMessage()]);
    exit;
} catch (Error $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Server error: ' . $e->getMessage()]);
    exit;
}
