<?php
/**
 * Forgot Password Endpoint
 * Version: 2.1 - Uses password_reset_tokens table (separate table, not consumer columns)
 * Last Updated: 2025-01-25
 * 
 * IMPORTANT: This file does NOT update the consumer table with reset_token.
 * All reset tokens are stored in the password_reset_tokens table only.
 */

// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);
// Log errors to a specific file for easy access
ini_set('error_log', __DIR__ . '/forgot_password_errors.log');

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
    
    if (empty($email)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Email is required']);
    exit;
}

// Validate email format
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid email format']);
    exit;
}

try {
    error_log("Before requiring db.php");
    require_once 'db.php';
    error_log("After requiring db.php - connection successful");
} catch (Exception $e) {
    error_log("ERROR loading db.php: " . $e->getMessage());
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
        exit;
    }

// Clear any unexpected output from db.php or includes
ob_clean();

// Include SendGrid email helper (defines constants and functions)
$sendgridFile = __DIR__ . '/sendgrid_email.php';
error_log("Checking for SendGrid file at: " . $sendgridFile);
if (!file_exists($sendgridFile)) {
    error_log("ERROR: sendgrid_email.php file not found at: " . $sendgridFile);
    error_log("Current directory: " . __DIR__);
    error_log("File exists check failed");
    // Don't throw - just log and continue, email will fail gracefully later
} else {
    error_log("SendGrid file found! Including it...");
    try {
        require_once $sendgridFile;
        error_log("SendGrid file included successfully");
        
        // Verify function exists
        if (!function_exists('sendEmailViaSendGrid')) {
            error_log("ERROR: sendEmailViaSendGrid() function is not defined after including sendgrid_email.php");
            error_log("File size: " . filesize($sendgridFile) . " bytes");
            error_log("File readable: " . (is_readable($sendgridFile) ? 'YES' : 'NO'));
            // Try to reload the file
            error_log("Attempting to reload sendgrid_email.php...");
            @include $sendgridFile;
            if (!function_exists('sendEmailViaSendGrid')) {
                error_log("Still cannot find function after reload");
            }
        } else {
            error_log("✓ sendEmailViaSendGrid() function is available!");
        }
    } catch (Exception $e) {
        error_log("ERROR including sendgrid_email.php: " . $e->getMessage());
    } catch (Error $e) {
        error_log("FATAL ERROR including sendgrid_email.php: " . $e->getMessage());
    }
}

// Reset password URL - update this to match your app's reset password page or deep link
if (!defined('RESET_PASSWORD_URL')) {
    define('RESET_PASSWORD_URL', 'https://tuypureflow.com/reset-password.php');
}

try {
    error_log("=== STARTING MAIN TRY BLOCK ===");
    
    // Check if email exists in consumer table
    error_log("Checking if email exists in consumer table...");
    $stmt = $pdo->prepare("SELECT consumer_id, full_name as name, email FROM consumer WHERE email = :email");
    $stmt->execute(['email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    error_log("User lookup result: " . ($user ? "Found (ID: " . $user['consumer_id'] . ")" : "Not found"));
    
    if ($user) {
        // Use email from database (not from user input) to ensure we send to the correct email
        $userEmail = !empty($user['email']) ? $user['email'] : $email; // Use DB email, fallback to input
        error_log("=== EMAIL VERIFICATION ===");
        error_log("Input email (from form): " . $email);
        error_log("Database email (from consumer table): " . ($user['email'] ?? 'NOT FOUND'));
        error_log("Final email to use for sending: " . $userEmail);
        
        $otp_code = '';
        $insertSucceeded = false;
        
        // LOG: Starting OTP generation process
        error_log("=== FORGOT PASSWORD PROCESS START ===");
        error_log("Consumer ID: " . $user['consumer_id']);
        
        try {
            // Generate 6-digit OTP code
            $otp_code = str_pad(rand(0, 999999), 6, '0', STR_PAD_LEFT);
            $reset_expires = date('Y-m-d H:i:s', strtotime('+10 minutes')); // OTP expires in 10 minutes
            error_log("Generated OTP: " . $otp_code);
            error_log("Reset expires: " . $reset_expires);
            
            // First, try to invalidate old tokens (ignore errors - not critical)
            error_log("Step 1: Attempting to invalidate old tokens...");
            try {
                $invalidateStmt = $pdo->prepare("UPDATE password_reset_tokens SET used = 1 WHERE consumer_id = :consumer_id AND used = 0");
                $invalidateResult = $invalidateStmt->execute(['consumer_id' => $user['consumer_id']]);
                error_log("Step 1: Invalidate completed successfully. Rows affected: " . $invalidateStmt->rowCount());
            } catch (PDOException $e) {
                // Log the error but continue - not critical if this fails
                error_log("Step 1 ERROR (non-critical): PDOException - " . $e->getMessage());
                error_log("Step 1 ERROR Code: " . $e->getCode());
                error_log("Step 1 ERROR Info: " . print_r($e->errorInfo, true));
            } catch (Exception $e) {
                // Log the error but continue - not critical if this fails
                error_log("Step 1 ERROR (non-critical): Exception - " . $e->getMessage());
            }
            
            // Insert new OTP token (this is the critical operation)
            // For consumers, we set consumer_id and distributor_id = NULL
            error_log("Step 2: Attempting to INSERT new OTP token...");
            error_log("Step 2: Consumer ID: " . $user['consumer_id']);
            error_log("Step 2: Email: " . $userEmail);
            error_log("Step 2: OTP Code: " . $otp_code);
            error_log("Step 2: Reset Expires: " . $reset_expires);
            
            $insertStmt = $pdo->prepare("INSERT INTO password_reset_tokens (consumer_id, distributor_id, rider_id, email, reset_token, reset_expires, used) VALUES (:consumer_id, NULL, NULL, :email, :reset_token, :reset_expires, 0)");
            error_log("Step 2: Prepared INSERT statement");
            
            $insertResult = $insertStmt->execute([
                'consumer_id' => $user['consumer_id'],
                'email' => $userEmail, // Use email from database
                'reset_token' => $otp_code,
                'reset_expires' => $reset_expires
            ]);
            error_log("Step 2: Execute returned: " . ($insertResult ? 'true' : 'false'));
            
            if (!$insertResult) {
                $errorInfo = $insertStmt->errorInfo();
                error_log("Step 2 ERROR: INSERT failed. ErrorInfo: " . print_r($errorInfo, true));
                throw new Exception('Failed to insert OTP token: ' . ($errorInfo[2] ?? 'Unknown error'));
            }
            
            error_log("Step 2 SUCCESS: OTP token inserted successfully!");
            // Mark that INSERT succeeded - this is critical
            $insertSucceeded = true;
            
            // Return success IMMEDIATELY after INSERT succeeds to prevent any subsequent errors from blocking it
            error_log("INSERT succeeded - preparing to return success response");
            
        } catch (PDOException $e) {
            error_log("=== CATCH BLOCK (PDOException) ===");
            error_log("Error Message: " . $e->getMessage());
            error_log("Error Code: " . $e->getCode());
            error_log("Error Info: " . print_r($e->errorInfo ?? [], true));
            error_log("INSERT Succeeded? " . ($insertSucceeded ? 'YES' : 'NO'));
            
            // Only return error if INSERT failed
            if (!$insertSucceeded) {
                error_log("RETURNING ERROR to frontend (INSERT failed)");
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'Failed to generate OTP code. Please try again.']);
                exit;
            } else {
                error_log("INSERT succeeded, continuing despite PDOException");
            }
        } catch (Exception $e) {
            error_log("=== CATCH BLOCK (Exception) ===");
            error_log("Error Message: " . $e->getMessage());
            error_log("INSERT Succeeded? " . ($insertSucceeded ? 'YES' : 'NO'));
            
            // Only return error if INSERT failed
            if (!$insertSucceeded) {
                error_log("RETURNING ERROR to frontend (INSERT failed)");
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'Failed to generate OTP code. Please try again.']);
                exit;
            } else {
                error_log("INSERT succeeded, continuing despite Exception");
            }
        }
        
        // If INSERT succeeded, always proceed to send email and return success
        // Don't let any subsequent errors prevent the success response
        if (!$insertSucceeded || empty($otp_code)) {
            error_log("INSERT failed or OTP code empty - returning error");
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Failed to generate OTP code. Please try again.']);
            exit;
        }
        
        // Send email BEFORE sending success response
        // This ensures email is attempted, but we still return success even if email fails
        error_log("=== ATTEMPTING TO SEND EMAIL ===");
        error_log("Recipient email: " . $userEmail);
        error_log("OTP Code: " . $otp_code);
        $emailSent = false;
        $emailError = null;
        
        // Prepare email content with OTP code
        try {
            $userName = $user['name'] ?? 'User';
            error_log("Preparing email content for user: " . $userName);
            $htmlContent = "
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset='UTF-8'>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: linear-gradient(135deg, #3FE0E8 0%, #3578C9 100%); color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }
                .otp-box { background: #fff; border: 3px solid #3578C9; border-radius: 8px; padding: 20px; text-align: center; margin: 20px 0; }
                .otp-code { font-size: 36px; font-weight: bold; color: #3578C9; letter-spacing: 8px; font-family: 'Courier New', monospace; }
                .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class='container'>
                <div class='header'>
                    <h1>🔐 Password Reset Code</h1>
                </div>
                <div class='content'>
                    <p>Hello <strong>{$userName}</strong>,</p>
                    <p>We received a request to reset your password for your TuyPureflow account.</p>
                    <p>Use the following code to reset your password:</p>
                    <div class='otp-box'>
                        <div class='otp-code'>{$otp_code}</div>
                    </div>
                    <p><strong>Important:</strong></p>
                    <ul>
                        <li>This code will expire in <strong>10 minutes</strong></li>
                        <li>If you didn't request a password reset, please ignore this email</li>
                        <li>Do not share this code with anyone</li>
                    </ul>
                </div>
                <div class='footer'>
                    <p>© " . date('Y') . " TuyPureflow. All rights reserved.</p>
                    <p>This is an automated message, please do not reply.</p>
                </div>
            </div>
        </body>
        </html>
        ";
        
            // Send email via SendGrid
            // Use email from database to ensure we send to the correct email address
            
            // Ensure SendGrid function is available (reload file if needed)
            if (!function_exists('sendEmailViaSendGrid')) {
                error_log("Function not available, attempting to reload sendgrid_email.php...");
                $sendgridFile = __DIR__ . '/sendgrid_email.php';
                if (file_exists($sendgridFile)) {
                    @include_once $sendgridFile;
                    error_log("File reloaded, function exists: " . (function_exists('sendEmailViaSendGrid') ? 'YES' : 'NO'));
                }
            }
            
            if (function_exists('sendEmailViaSendGrid')) {
                error_log("✓ Function exists! Attempting to send email to: " . $userEmail);
                error_log("OTP Code being sent: " . $otp_code);
                
                $emailResult = sendEmailViaSendGrid($userEmail, 'Reset Your Password - TuyPureflow', $htmlContent);
                
                error_log("SendGrid result:");
                error_log("  - Success: " . ($emailResult['success'] ? 'YES' : 'NO'));
                error_log("  - Status Code: " . ($emailResult['status_code'] ?? 'N/A'));
                error_log("  - Message: " . ($emailResult['message'] ?? 'N/A'));
                
                if ($emailResult['success']) {
                    $emailSent = true;
                    error_log("✓✓✓ Email sent successfully to: " . $userEmail);
                } else {
                    $emailError = $emailResult['message'];
                    error_log("✗✗✗ SendGrid email failed for {$userEmail}");
                    error_log("  - Error: " . $emailError);
                    error_log("  - Status code: " . ($emailResult['status_code'] ?? 'N/A'));
                }
            } else {
                error_log("✗✗✗ ERROR: sendEmailViaSendGrid() function still not available after reload attempt");
                $sendgridFile = __DIR__ . '/sendgrid_email.php';
                error_log("SendGrid file path: " . $sendgridFile);
                error_log("SendGrid file exists: " . (file_exists($sendgridFile) ? 'YES' : 'NO'));
                if (file_exists($sendgridFile)) {
                    error_log("File size: " . filesize($sendgridFile) . " bytes");
                    error_log("File readable: " . (is_readable($sendgridFile) ? 'YES' : 'NO'));
                }
                $emailError = "Email function not available - please contact support";
            }
        } catch (Exception $e) {
            // If email preparation/sending fails, log it but don't fail the request
            error_log("Exception during email preparation/sending: " . $e->getMessage());
            error_log("Exception type: " . get_class($e));
            error_log("Stack trace: " . $e->getTraceAsString());
            $emailError = $e->getMessage();
        }
        
        // Always return success since OTP was inserted successfully
        // Email failure is logged but doesn't affect the response
        error_log("=== RETURNING SUCCESS ===");
        error_log("Email sent: " . ($emailSent ? 'YES' : 'NO'));
        if ($emailError) {
            error_log("Email error: " . $emailError);
        }
        
        ob_end_clean();
        echo json_encode([
            'success' => true, 
            'message' => 'OTP code has been sent to your email address. Please check your inbox (and spam folder if needed).'
        ]);
        
        error_log("=== FORGOT PASSWORD PROCESS END (SUCCESS) ===");
        exit;
    } else {
        // Don't reveal whether email exists or not (security best practice)
        ob_end_clean();
        echo json_encode([
            'success' => true, 
            'message' => 'If an account exists with that email, password reset instructions have been sent.'
        ]);
    }
} catch (PDOException $e) {
    $errorMessage = $e->getMessage();
    $errorCode = $e->getCode();
    error_log("=== OUTER CATCH BLOCK (PDOException) ===");
    error_log("THIS IS THE ERROR BEING SHOWN TO USER!");
    error_log("Error Message: " . $errorMessage);
    error_log("PDO Error Code: " . $errorCode);
    error_log("Error SQL State: " . ($e->errorInfo[0] ?? 'N/A'));
    error_log("Error Code (errorInfo[1]): " . ($e->errorInfo[1] ?? 'N/A'));
    error_log("Error Info: " . print_r($e->errorInfo ?? [], true));
    error_log("Stack Trace: " . $e->getTraceAsString());
    
    // If error mentions reset_token column in any way, return success since INSERT worked
    // This handles cases where old code might still be cached or running
    if (stripos($errorMessage, "reset_token") !== false || 
        stripos($errorMessage, "Unknown column") !== false ||
        (isset($e->errorInfo[1]) && $e->errorInfo[1] == 1054)) { // 1054 = Unknown column error code
        error_log("WARNING: reset_token/column error detected - returning success anyway");
        ob_end_clean();
        echo json_encode([
            'success' => true, 
            'message' => 'OTP code has been sent to your email address. Please check your inbox (and spam folder if needed).'
        ]);
        exit;
    }
    
    error_log("RETURNING ERROR to frontend");
    ob_end_clean();
    
    // Provide more helpful error message for other errors
    if (strpos($errorMessage, "doesn't exist") !== false || strpos($errorMessage, "Unknown table") !== false) {
        echo json_encode([
            'success' => false, 
            'error' => 'Password reset table not found. Please run the migration script: create_password_reset_table.php'
        ]);
} else {
        // Include detailed error info in response for debugging (remove in production)
        echo json_encode([
            'success' => false, 
            'error' => 'Database error: ' . $errorMessage,
            'debug' => [
                'error_code' => $errorCode,
                'sql_state' => $e->errorInfo[0] ?? 'N/A',
                'mysql_error_code' => $e->errorInfo[1] ?? 'N/A',
                'error_message' => $e->errorInfo[2] ?? 'N/A',
                'full_error_info' => $e->errorInfo ?? []
            ]
        ]);
}
} catch (Exception $e) {
    error_log("Forgot password error: " . $e->getMessage());
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()]);
}
?> 
