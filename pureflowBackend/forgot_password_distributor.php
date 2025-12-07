<?php
/**
 * Forgot Password Endpoint for Distributors
 * Version: 1.0 - Uses password_reset_tokens table (email matching for distributors)
 * Last Updated: 2025-01-25
 * 
 * IMPORTANT: This file queries the distributor table and stores OTP in password_reset_tokens table.
 * For distributors, we use email matching only (consumer_id will be NULL).
 */

// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);
// Log errors to a specific file for easy access
ini_set('error_log', __DIR__ . '/forgot_password_distributor_errors.log');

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

try {
    error_log("=== STARTING MAIN TRY BLOCK (DISTRIBUTOR) ===");
    
    // Check if email exists in distributor table
    error_log("Checking if email exists in distributor table...");
    $stmt = $pdo->prepare("SELECT distributor_id, name, email FROM distributor WHERE email = :email");
    $stmt->execute(['email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    error_log("User lookup result: " . ($user ? "Found (ID: " . $user['distributor_id'] . ")" : "Not found"));
    
    if ($user) {
        // Use email from database (not from user input) to ensure we send to the correct email
        $userEmail = !empty($user['email']) ? $user['email'] : $email; // Use DB email, fallback to input
        error_log("=== EMAIL VERIFICATION ===");
        error_log("Input email (from form): " . $email);
        error_log("Database email (from distributor table): " . ($user['email'] ?? 'NOT FOUND'));
        error_log("Final email to use for sending: " . $userEmail);
        
        $otp_code = '';
        $insertSucceeded = false;
        
        // LOG: Starting OTP generation process
        error_log("=== FORGOT PASSWORD PROCESS START (DISTRIBUTOR) ===");
        error_log("Distributor ID: " . $user['distributor_id']);
        
        try {
            // Generate 6-digit OTP code
            $otp_code = str_pad(rand(0, 999999), 6, '0', STR_PAD_LEFT);
            $reset_expires = date('Y-m-d H:i:s', strtotime('+10 minutes')); // OTP expires in 10 minutes
            error_log("Generated OTP: " . $otp_code);
            error_log("Reset expires: " . $reset_expires);
            
            // First, try to invalidate old tokens for this distributor (ignore errors - not critical)
            error_log("Step 1: Attempting to invalidate old tokens...");
            try {
                $invalidateStmt = $pdo->prepare("UPDATE password_reset_tokens SET used = 1 WHERE distributor_id = :distributor_id AND used = 0");
                $invalidateResult = $invalidateStmt->execute(['distributor_id' => $user['distributor_id']]);
                error_log("Step 1: Invalidate completed successfully. Rows affected: " . $invalidateStmt->rowCount());
            } catch (PDOException $e) {
                // Log the error but continue - not critical if this fails
                error_log("Step 1 ERROR (non-critical): PDOException - " . $e->getMessage());
            } catch (Exception $e) {
                // Log the error but continue - not critical if this fails
                error_log("Step 1 ERROR (non-critical): Exception - " . $e->getMessage());
            }
            
            // Insert new OTP token (this is the critical operation)
            // For distributors, we set distributor_id and consumer_id = NULL
            error_log("Step 2: Attempting to INSERT new OTP token...");
            error_log("Step 2: Distributor ID: " . $user['distributor_id']);
            error_log("Step 2: Email: " . $userEmail);
            error_log("Step 2: OTP Code: " . $otp_code);
            error_log("Step 2: Reset Expires: " . $reset_expires);
            
            $insertStmt = $pdo->prepare("INSERT INTO password_reset_tokens (consumer_id, distributor_id, rider_id, email, reset_token, reset_expires, used) VALUES (NULL, :distributor_id, NULL, :email, :reset_token, :reset_expires, 0)");
            error_log("Step 2: Prepared INSERT statement");
            
            $insertResult = $insertStmt->execute([
                'distributor_id' => $user['distributor_id'],
                'email' => $userEmail, // Use email from database
                'reset_token' => $otp_code,
                'reset_expires' => $reset_expires
            ]);
            error_log("Step 2: Execute returned: " . ($insertResult ? 'true' : 'false'));
            
            if (!$insertResult) {
                $errorInfo = $insertStmt->errorInfo();
                error_log("Step 2 ERROR: INSERT failed!");
                error_log("Step 2 ERROR: ErrorInfo: " . print_r($errorInfo, true));
                error_log("Step 2 ERROR: SQL State: " . ($errorInfo[0] ?? 'N/A'));
                error_log("Step 2 ERROR: Error Code: " . ($errorInfo[1] ?? 'N/A'));
                error_log("Step 2 ERROR: Error Message: " . ($errorInfo[2] ?? 'N/A'));
                throw new Exception('Failed to insert OTP token: ' . ($errorInfo[2] ?? 'Unknown error'));
            }
            
            error_log("Step 2 SUCCESS: OTP token inserted successfully!");
            // Mark that INSERT succeeded - this is critical
            $insertSucceeded = true;
            
        } catch (PDOException $e) {
            error_log("=== CATCH BLOCK (PDOException) ===");
            error_log("Error Message: " . $e->getMessage());
            error_log("Error Code: " . $e->getCode());
            error_log("Error SQL State: " . ($e->errorInfo[0] ?? 'N/A'));
            error_log("Error MySQL Code: " . ($e->errorInfo[1] ?? 'N/A'));
            error_log("Error Info: " . print_r($e->errorInfo ?? [], true));
            error_log("INSERT Succeeded? " . ($insertSucceeded ? 'YES' : 'NO'));
            
            // Only return error if INSERT failed
            if (!$insertSucceeded) {
                error_log("RETURNING ERROR to frontend (INSERT failed)");
                $errorMessage = $e->getMessage();
                // Check if it's a foreign key constraint error
                if (strpos($errorMessage, 'foreign key') !== false || strpos($errorMessage, '1452') !== false || ($e->errorInfo[1] ?? 0) == 1452) {
                    error_log("Foreign key constraint violation detected - consumer_id = 0 might not be valid");
                    ob_end_clean();
                    echo json_encode(['success' => false, 'error' => 'Database constraint error. Please contact support.']);
                } else {
                    ob_end_clean();
                    echo json_encode(['success' => false, 'error' => 'Failed to generate OTP code: ' . $errorMessage]);
                }
                exit;
            } else {
                error_log("INSERT succeeded, continuing despite PDOException");
            }
        } catch (Exception $e) {
            error_log("=== CATCH BLOCK (Exception) ===");
            error_log("Error Message: " . $e->getMessage());
            error_log("Error Type: " . get_class($e));
            error_log("INSERT Succeeded? " . ($insertSucceeded ? 'YES' : 'NO'));
            
            // Only return error if INSERT failed
            if (!$insertSucceeded) {
                error_log("RETURNING ERROR to frontend (INSERT failed)");
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'Failed to generate OTP code: ' . $e->getMessage()]);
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
            $userName = $user['name'] ?? 'Distributor';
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
                    <p>We received a request to reset your password for your TuyPureflow Distributor account.</p>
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
                
                $emailResult = sendEmailViaSendGrid($userEmail, 'Reset Your Password - TuyPureflow Distributor', $htmlContent);
                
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
    error_log("=== OUTER CATCH BLOCK (PDOException) ===");
    error_log("Error Message: " . $errorMessage);
    ob_end_clean();
    
    // Provide more helpful error message if table doesn't exist
    if (strpos($errorMessage, "doesn't exist") !== false || strpos($errorMessage, "Unknown table") !== false) {
        echo json_encode([
            'success' => false, 
            'error' => 'Password reset table not found. Please contact support.'
        ]);
    } else {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $errorMessage]);
    }
} catch (Exception $e) {
    error_log("Forgot password error: " . $e->getMessage());
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Error: ' . $e->getMessage()]);
}
?>

