<?php
/**
 * Check Registered SMS Gate Webhooks
 * This script lists all registered webhooks
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// SMS Gate API Configuration
$sms_api_auth_user = 'E54D2R';
$sms_api_auth_pass = 'dj0rk9ha4m6n20';

// SMS Gate API endpoint to get webhooks (Cloud Mode)
$api_url = 'https://api.sms-gate.app/3rdparty/v1/webhooks';

// Initialize cURL
$ch = curl_init();

if ($ch === false) {
    echo json_encode([
        'success' => false,
        'message' => 'cURL initialization failed'
    ]);
    exit;
}

// Configure cURL for GET request
curl_setopt($ch, CURLOPT_URL, $api_url);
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
        'message' => 'Webhooks retrieved successfully',
        'http_code' => $httpCode,
        'webhooks' => $responseData
    ], JSON_PRETTY_PRINT);
} else {
    echo json_encode([
        'success' => false,
        'message' => 'Failed to retrieve webhooks. HTTP Code: ' . $httpCode,
        'http_code' => $httpCode,
        'error' => $responseData ?: $response
    ], JSON_PRETTY_PRINT);
}
?>

