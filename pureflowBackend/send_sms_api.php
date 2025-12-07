<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only POST method allowed']);
    exit;
}

// Note: This endpoint doesn't require database connection, but keeping for consistency

// SMS API Configuration - Updated with current SMS Gate app credentials
$sms_api_url = 'https://api.sms-gate.app/3rdparty/v1/messages';
$sms_api_device_id = '--Oy8otX-177TZ1BQi405';
$sms_api_auth_user = 'E54D2R';
$sms_api_auth_pass = 'dj0rk9ha4m6n20';

// Get request data
$data = json_decode(file_get_contents('php://input'), true);
$phone = isset($data['phone']) ? trim($data['phone']) : '';
$message = isset($data['message']) ? trim($data['message']) : '';

if (empty($phone)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Phone number is required']);
    exit;
}

if (empty($message)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Message is required']);
    exit;
}

// Normalize Phone Number to +63 format (same logic as order_text.php)
if ($phone) {
    $phone = preg_replace('/^\+/', '', $phone);
    if (substr($phone, 0, 1) === '0') {
        $phone = '63' . substr($phone, 1);
    }
    if (substr($phone, 0, 2) === '63') {
        $phone = '+' . $phone;
    }
}

// Build payload (same as order_text.php)
$payload = [
    'textMessage' => ['text' => $message],
    'phoneNumbers' => [$phone],
    'simNumber' => 1,
    'ttl' => 3600,
    'priority' => 100,
    'deviceId' => $sms_api_device_id
];

$params = http_build_query([
    'skipPhoneValidation' => 'true',
    'deviceActiveWithin' => 12
]);

$ch = curl_init();

if ($ch === false) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'cURL initialization failed']);
    exit;
}

// Send SMS (same logic as order_text.php)
curl_setopt($ch, CURLOPT_URL, $sms_api_url . '?' . $params);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_USERPWD, $sms_api_auth_user . ':' . $sms_api_auth_pass);
curl_setopt($ch, CURLOPT_HTTPAUTH, CURLAUTH_BASIC);

$response = curl_exec($ch);
$curlErr = curl_error($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
// Note: curl_close() is deprecated - PHP automatically closes cURL handles when they go out of scope

if ($response === false) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'cURL error: ' . $curlErr
    ]);
    exit;
}

$respData = json_decode($response, true);
if ($httpCode >= 200 && $httpCode < 300) {
    echo json_encode([
        'success' => true,
        'message' => 'SMS sent successfully',
        'phone' => $phone,
        'http_code' => $httpCode
    ]);
} else {
    $apiError = $respData ? ($respData['message'] ?? json_encode($respData)) : $response;
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'SMS API returned HTTP ' . $httpCode . '. Error: ' . $apiError,
        'http_code' => $httpCode
    ]);
}
?>

