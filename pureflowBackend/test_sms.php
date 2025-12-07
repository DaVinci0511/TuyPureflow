<?php
/**
 * Test SMS Endpoint
 * Use this to test SMS sending directly
 * 
 * Usage: POST to this file with:
 * {
 *   "phone": "09123456789",
 *   "message": "Test message"
 * }
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/send_sms.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $phone = $data['phone'] ?? $data['to'] ?? '';
    $message = $data['message'] ?? 'Test SMS from PureFlow';
    
    if (empty($phone)) {
        http_response_code(400);
        echo json_encode([
            'success' => false, 
            'message' => 'Phone number is required',
            'example' => [
                'phone' => '09123456789',
                'message' => 'Test message'
            ]
        ]);
        exit;
    }
    
    error_log("TEST SMS: Attempting to send SMS to: {$phone}");
    $result = sendSMS($phone, $message);
    
    // Include detailed response
    $response = [
        'success' => $result['success'],
        'message' => $result['message'],
        'phone_sent_to' => $phone,
        'message_content' => $message
    ];
    
    if (isset($result['message_sid'])) {
        $response['message_sid'] = $result['message_sid'];
        $response['status'] = $result['status'];
    }
    
    if (isset($result['error_code'])) {
        $response['error_code'] = $result['error_code'];
        $response['http_code'] = $result['http_code'];
    }
    
    if (isset($result['provider_response'])) {
        $response['twilio_response'] = $result['provider_response'];
    }
    
    echo json_encode($response, JSON_PRETTY_PRINT);
    exit;
} else {
    echo json_encode([
        'success' => false,
        'message' => 'This endpoint only accepts POST requests',
        'usage' => [
            'method' => 'POST',
            'body' => [
                'phone' => '09123456789',
                'message' => 'Your test message here'
            ]
        ]
    ]);
}
?>

