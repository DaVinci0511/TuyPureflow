<?php
// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);

if (!is_array($data)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid JSON body']);
    exit;
}

$email = isset($data['email']) ? trim($data['email']) : '';
$otp_code = isset($data['otp_code']) ? trim($data['otp_code']) : '';

if (empty($email)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Email is required']);
    exit;
}

if (empty($otp_code)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'OTP code is required']);
    exit;
}

// Validate email format
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid email format']);
    exit;
}

// Validate OTP format (6 digits)
if (!preg_match('/^\d{6}$/', $otp_code)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'OTP code must be 6 digits']);
    exit;
}

try {
    require_once 'db.php';
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// Clear any unexpected output from db.php or includes
ob_clean();

try {
    // Verify OTP from password_reset_tokens table (for consumers, consumer_id IS NOT NULL and distributor_id IS NULL and rider_id IS NULL)
    $stmt = $pdo->prepare("SELECT token_id, consumer_id, distributor_id, rider_id, reset_token, reset_expires, used FROM password_reset_tokens WHERE email = :email AND reset_token = :otp_code AND consumer_id IS NOT NULL AND distributor_id IS NULL AND rider_id IS NULL AND used = 0 ORDER BY created_at DESC LIMIT 1");
    $stmt->execute([
        'email' => $email,
        'otp_code' => $otp_code
    ]);
    $tokenData = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$tokenData) {
        // Don't reveal whether email exists or not (security best practice)
        ob_end_clean();
        echo json_encode([
            'success' => false,
            'error' => 'Invalid OTP code or email.'
        ]);
        exit;
    }
    
    // Check if OTP has expired
    $now = date('Y-m-d H:i:s');
    if (empty($tokenData['reset_expires']) || $tokenData['reset_expires'] < $now) {
        ob_end_clean();
        echo json_encode([
            'success' => false,
            'error' => 'OTP code has expired. Please request a new one.'
        ]);
        exit;
    }
    
    // Check if token is already used
    if ($tokenData['used'] == 1) {
        ob_end_clean();
        echo json_encode([
            'success' => false,
            'error' => 'This OTP code has already been used. Please request a new one.'
        ]);
        exit;
    }
    
    // OTP is valid
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => 'OTP verified successfully. You can now reset your password.'
    ]);
    
} catch (PDOException $e) {
    error_log("Verify OTP PDO error: " . $e->getMessage());
    ob_end_clean();
    
    // Provide more helpful error message if table doesn't exist
    if (strpos($e->getMessage(), "doesn't exist") !== false || strpos($e->getMessage(), "Unknown table") !== false) {
        echo json_encode([
            'success' => false, 
            'error' => 'Password reset table not found. Please run the migration script: create_password_reset_table.php'
        ]);
    } else {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} catch (Exception $e) {
    error_log("Verify OTP error: " . $e->getMessage());
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()]);
}
?>

