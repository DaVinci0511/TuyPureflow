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
        error_log("Unexpected output from db.php in update_rider_status: " . substr($dbOutput, 0, 100));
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
$status = isset($data['status']) ? trim($data['status']) : '';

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

if (empty($status)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Status is required'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Validate status value
$validStatuses = ['Approved', 'Rejected', 'Pending'];
$statusValid = false;
foreach ($validStatuses as $validStatus) {
    if (strcasecmp($status, $validStatus) === 0) {
        $status = $validStatus; // Normalize to proper case
        $statusValid = true;
        break;
    }
}

if (!$statusValid) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid status. Must be: Approved, Rejected, or Pending'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Verify that the rider belongs to this distributor
    $checkStmt = $pdo->prepare("
        SELECT rider_id, distributor_id 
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
    
    // Update the rider status
    $updateStmt = $pdo->prepare("
        UPDATE rider 
        SET status = ? 
        WHERE rider_id = ? AND distributor_id = ?
    ");
    $updateStmt->execute([$status, $rider_id, $distributor_id]);
    
    if ($updateStmt->rowCount() > 0) {
        ob_end_clean();
        echo json_encode([
            'success' => true, 
            'message' => 'Rider status updated successfully',
            'rider_id' => $rider_id,
            'status' => $status
        ], JSON_UNESCAPED_UNICODE);
    } else {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to update rider status'], JSON_UNESCAPED_UNICODE);
    }
} catch(PDOException $e) {
    error_log('Failed to update rider status: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    error_log('Update rider status error: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
?>

