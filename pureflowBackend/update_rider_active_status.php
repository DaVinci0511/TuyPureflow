<?php
// Start output buffering to catch any unexpected output
ob_start();
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit(0);
}

try {
    require_once 'db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in update_rider_active_status: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit;
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);

if (!is_array($data)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid JSON body'], JSON_UNESCAPED_UNICODE);
    exit;
}

$rider_id = isset($data['rider_id']) ? (int)$data['rider_id'] : 0;
$distributor_id = isset($data['distributor_id']) ? (int)$data['distributor_id'] : 0;
$is_active = isset($data['is_active']) ? trim($data['is_active']) : '';

if ($rider_id <= 0) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid rider_id'], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($distributor_id <= 0) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid distributor_id'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Validate is_active value
$validStatuses = ['Active', 'Inactive'];
$isActiveValid = false;
foreach ($validStatuses as $validStatus) {
    if (strcasecmp($is_active, $validStatus) === 0) {
        $is_active = $validStatus; // Normalize to proper case
        $isActiveValid = true;
        break;
    }
}

if (!$isActiveValid) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid is_active status. Must be: Active or Inactive'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Verify that the rider belongs to this distributor
    $checkStmt = $pdo->prepare("
        SELECT rider_id, distributor_id, is_active
        FROM rider 
        WHERE rider_id = ? AND distributor_id = ?
    ");
    $checkStmt->execute([$rider_id, $distributor_id]);
    $rider = $checkStmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$rider) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Rider not found or does not belong to this distributor'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    
    // Update the rider is_active status
    $updateStmt = $pdo->prepare("
        UPDATE rider 
        SET is_active = ? 
        WHERE rider_id = ? AND distributor_id = ?
    ");
    $updateStmt->execute([$is_active, $rider_id, $distributor_id]);
    
    if ($updateStmt->rowCount() > 0) {
        ob_end_clean();
        echo json_encode([
            'success' => true, 
            'message' => 'Rider account status updated successfully',
            'rider_id' => $rider_id,
            'is_active' => $is_active
        ], JSON_UNESCAPED_UNICODE);
    } else {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to update rider account status'], JSON_UNESCAPED_UNICODE);
    }
} catch(PDOException $e) {
    error_log('Failed to update rider active status: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    error_log('Update rider active status error: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
?>

