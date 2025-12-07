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
$new_password = isset($data['new_password']) ? trim($data['new_password']) : '';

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

if (empty($new_password)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'New password is required']);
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

// Validate password strength (minimum 6 characters)
if (strlen($new_password) < 6) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Password must be at least 6 characters long']);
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
    // Verify OTP from password_reset_tokens table (for distributors, distributor_id IS NOT NULL and consumer_id IS NULL and rider_id IS NULL)
    $stmt = $pdo->prepare("SELECT token_id, consumer_id, distributor_id, rider_id, reset_token, reset_expires, used FROM password_reset_tokens WHERE email = :email AND reset_token = :otp_code AND distributor_id IS NOT NULL AND consumer_id IS NULL AND rider_id IS NULL AND used = 0 ORDER BY created_at DESC LIMIT 1");
    $stmt->execute([
        'email' => $email,
        'otp_code' => $otp_code
    ]);
    $tokenData = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$tokenData) {
        ob_end_clean();
        echo json_encode([
            'success' => false,
            'error' => 'Invalid email or OTP code.'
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
    
    // Use distributor_id from the token data
    if (empty($tokenData['distributor_id'])) {
        ob_end_clean();
        echo json_encode([
            'success' => false,
            'error' => 'Invalid token data. Please request a new OTP.'
        ]);
        exit;
    }
    
    $distributor_id = $tokenData['distributor_id'];
    
    // Hash the new password
    $hashed_password = password_hash($new_password, PASSWORD_DEFAULT);
    
    // Start transaction to ensure both operations succeed
    $pdo->beginTransaction();
    
    try {
        // Update password in distributor table
        $updateStmt = $pdo->prepare("UPDATE distributor SET password = :password WHERE distributor_id = :distributor_id");
        $updateResult = $updateStmt->execute([
            'password' => $hashed_password,
            'distributor_id' => $distributor_id
        ]);
        
        if (!$updateResult) {
            throw new Exception('Failed to update password');
        }
        
        // Mark token as used
        $markUsedStmt = $pdo->prepare("UPDATE password_reset_tokens SET used = 1 WHERE token_id = :token_id");
        $markUsedResult = $markUsedStmt->execute([
            'token_id' => $tokenData['token_id']
        ]);
        
        if (!$markUsedResult) {
            throw new Exception('Failed to mark token as used');
        }
        
        // Commit transaction
        $pdo->commit();
        
        ob_end_clean();
        echo json_encode([
            'success' => true,
            'message' => 'Password has been reset successfully. You can now login with your new password.'
        ]);
        
    } catch (Exception $e) {
        // Rollback transaction on error
        $pdo->rollBack();
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to reset password. Please try again.']);
        error_log("Reset password (Distributor) transaction error: " . $e->getMessage());
    }
    
} catch (PDOException $e) {
    error_log("Reset password (Distributor) PDO error: " . $e->getMessage());
    ob_end_clean();
    
    // Provide more helpful error message if table doesn't exist
    if (strpos($e->getMessage(), "doesn't exist") !== false || strpos($e->getMessage(), "Unknown table") !== false) {
        echo json_encode([
            'success' => false, 
            'error' => 'Password reset table not found. Please contact support.'
        ]);
    } else {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} catch (Exception $e) {
    error_log("Reset password (Distributor) error: " . $e->getMessage());
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()]);
}
?>

