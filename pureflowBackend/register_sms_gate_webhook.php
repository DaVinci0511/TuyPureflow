<?php
/**
 * Register SMS Gate Webhook via API
 * This script registers your webhook URL with SMS Gate
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// SMS Gate API Configuration
$sms_api_auth_user = 'E54D2R';
$sms_api_auth_pass = 'dj0rk9ha4m6n20';

// Your webhook URL
$webhook_url = 'https://tuypureflow.com/pureflowBackend/receive_sms_webhook.php';

// SMS Gate API endpoint for webhook registration (Cloud Mode)
$api_url = 'https://api.sms-gate.app/3rdparty/v1/webhooks';

// Webhook payload
$webhook_data = [
    'url' => $webhook_url,
    'event' => 'sms:received'
];

// Initialize cURL
$ch = curl_init();

if ($ch === false) {
    echo json_encode([
        'success' => false,
        'message' => 'cURL initialization failed'
    ]);
    exit;
}

// Configure cURL for POST request
curl_setopt($ch, CURLOPT_URL, $api_url);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($webhook_data));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_USERPWD, $sms_api_auth_user . ':' . $sms_api_auth_pass);
curl_setopt($ch, CURLOPT_HTTPAUTH, CURLAUTH_BASIC);

// Execute request
$response = curl_exec($ch);
$curlErr = curl_error($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

if ($response === false) {
    echo json_encode([
        'success' => false,
        'message' => 'cURL error: ' . $curlErr
    ]);
    exit;
}

$responseData = json_decode($response, true);

if ($httpCode >= 200 && $httpCode < 300) {
    echo json_encode([
        'success' => true,
        'message' => 'Webhook registered successfully!',
        'webhook_url' => $webhook_url,
        'http_code' => $httpCode,
        'response' => $responseData
    ], JSON_PRETTY_PRINT);
} else {
    echo json_encode([
        'success' => false,
        'message' => 'Failed to register webhook. HTTP Code: ' . $httpCode,
        'http_code' => $httpCode,
        'error' => $responseData ?: $response
    ], JSON_PRETTY_PRINT);
}
?>

