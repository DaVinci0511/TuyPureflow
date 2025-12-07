<?php
// Start output buffering to catch any unexpected output
ob_start();
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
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
        error_log("Unexpected output from db.php in get_riders: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit;
}

$distributor_id = isset($_GET['distributor_id']) ? (int)$_GET['distributor_id'] : 0;

if (!$distributor_id) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Missing distributor_id'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Get all riders for this distributor (including status)
    $stmt = $pdo->prepare("
        SELECT 
            rider_id, 
            name, 
            phone, 
            email, 
            is_active, 
            vehicle_type, 
            plate_number,
            status,
            created_at
        FROM rider
        WHERE distributor_id = ?
        ORDER BY 
            CASE 
                WHEN status IS NULL OR status = '' OR LOWER(status) = 'pending' THEN 1
                WHEN LOWER(status) = 'approved' THEN 2
                ELSE 3
            END,
            created_at DESC
    ");
    $stmt->execute([$distributor_id]);
    $riders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    ob_end_clean();
    echo json_encode(['success' => true, 'riders' => $riders], JSON_UNESCAPED_UNICODE);
} catch(PDOException $e) {
    error_log('Failed to get riders: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Failed to fetch riders: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    error_log('Get riders error: ' . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
?>

