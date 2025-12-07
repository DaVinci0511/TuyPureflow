<?php
/**
 * SendGrid Email Helper
 * Uses SendGrid REST API to send emails via cURL (no library installation required)
 * 
 * IMPORTANT: 
 * - This file should not produce any output to avoid interfering with JSON responses.
 * - Use require_once to include this file to prevent multiple constant definitions.
 * - Constants are checked before definition to prevent redefinition warnings.
 */

// SendGrid API Configuration
// IMPORTANT: For production, use environment variable SENDGRID_API_KEY or create config/sendgrid_config.php
if (!defined('SENDGRID_API_KEY')) {
    // Try to get from environment variable first
    $apiKey = getenv('SENDGRID_API_KEY');
    if ($apiKey === false || empty($apiKey)) {
        // Try to load from config file (should be in .gitignore)
        $configPath = __DIR__ . '/../config/sendgrid_config.php';
        if (file_exists($configPath)) {
            require_once $configPath;
        }
    } else {
        define('SENDGRID_API_KEY', $apiKey);
    }
    // If still not defined, use placeholder (will fail gracefully with clear error)
    if (!defined('SENDGRID_API_KEY')) {
        define('SENDGRID_API_KEY', '');
    }
}
// Verified sender email in SendGrid
if (!defined('SENDGRID_FROM_EMAIL')) {
    define('SENDGRID_FROM_EMAIL', 'vincealbertalcaraz6@gmail.com');
}
if (!defined('SENDGRID_FROM_NAME')) {
    define('SENDGRID_FROM_NAME', 'TuyPureflow');
}

/**
 * Send email via SendGrid REST API
 * 
 * @param string $toEmail Recipient email address
 * @param string $subject Email subject
 * @param string $htmlContent HTML content of the email
 * @param string|null $textContent Plain text content (optional, will strip HTML tags if not provided)
 * @return array Result array with 'success' (bool), 'status_code' (int), and 'message' (string)
 */
function sendEmailViaSendGrid($toEmail, $subject, $htmlContent, $textContent = null) {
    // Ensure constants are defined
    if (!defined('SENDGRID_API_KEY') || !defined('SENDGRID_FROM_EMAIL') || !defined('SENDGRID_FROM_NAME')) {
        error_log("SendGrid constants not defined. Make sure sendgrid_email.php is included properly.");
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'SendGrid configuration error: constants not defined'
        ];
    }
    
    // Check if API key is set (not empty placeholder)
    if (empty(SENDGRID_API_KEY) || SENDGRID_API_KEY === 'YOUR_SENDGRID_API_KEY_HERE') {
        error_log("SendGrid API key not configured. Please set SENDGRID_API_KEY environment variable or create config/sendgrid_config.php");
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'SendGrid API key not configured. Please contact administrator.'
        ];
    }
    
    // Validate email
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'Invalid recipient email address'
        ];
    }
    
    // Validate required parameters
    if (empty($subject) || empty($htmlContent)) {
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'Subject and HTML content are required'
        ];
    }
    
    // Generate plain text version if not provided
    if ($textContent === null) {
        $textContent = strip_tags($htmlContent);
        // Clean up plain text
        $textContent = html_entity_decode($textContent, ENT_QUOTES, 'UTF-8');
        $textContent = preg_replace('/\s+/', ' ', $textContent);
        $textContent = trim($textContent);
    }
    
    // Prepare email data for SendGrid API
    $emailData = [
        'personalizations' => [
            [
                'to' => [
                    [
                        'email' => $toEmail
                    ]
                ],
                'subject' => $subject
            ]
        ],
        'from' => [
            'email' => SENDGRID_FROM_EMAIL,
            'name' => SENDGRID_FROM_NAME
        ],
        'content' => [
            [
                'type' => 'text/plain',
                'value' => $textContent
            ],
            [
                'type' => 'text/html',
                'value' => $htmlContent
            ]
        ]
    ];
    
    // Validate that cURL extension is available
    if (!function_exists('curl_init')) {
        error_log("SendGrid Error: cURL extension is not available");
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'Server configuration error: cURL extension not available'
        ];
    }
    
    // Initialize cURL
    $ch = curl_init();
    if ($ch === false) {
        error_log("SendGrid Error: Failed to initialize cURL");
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'Failed to initialize email service'
        ];
    }
    
    curl_setopt_array($ch, [
        CURLOPT_URL => 'https://api.sendgrid.com/v3/mail/send',
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($emailData),
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . SENDGRID_API_KEY,
            'Content-Type: application/json'
        ],
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5
    ]);
    
    // Execute request
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    $curlErrno = curl_errno($ch);
    
    // Note: curl_close() is not needed - PHP automatically closes the handle when variable goes out of scope
    
    // Handle cURL errors
    if ($curlError || $curlErrno !== 0) {
        error_log("SendGrid cURL Error (Code: $curlErrno): " . $curlError);
        return [
            'success' => false,
            'status_code' => 0,
            'message' => 'Failed to connect to SendGrid: ' . ($curlError ?: 'Unknown error')
        ];
    }
    
    // SendGrid returns 202 for successful sends (but accepts 200-299 range)
    if ($httpCode >= 200 && $httpCode < 300) {
        return [
            'success' => true,
            'status_code' => $httpCode,
            'message' => 'Email sent successfully'
        ];
    } else {
        // Parse error response
        $errorData = json_decode($response, true);
        $errorMessage = 'Unknown error';
        
        if (isset($errorData['errors']) && is_array($errorData['errors']) && count($errorData['errors']) > 0) {
            $errorMessage = $errorData['errors'][0]['message'] ?? 'Unknown error';
        } elseif (isset($errorData['message'])) {
            $errorMessage = $errorData['message'];
        } elseif (!empty($response)) {
            $errorMessage = 'SendGrid API error: ' . substr($response, 0, 200);
        }
        
        error_log("SendGrid API Error (HTTP $httpCode): " . $errorMessage . " - Response: " . substr($response, 0, 500));
        return [
            'success' => false,
            'status_code' => $httpCode,
            'message' => $errorMessage
        ];
    }
}
