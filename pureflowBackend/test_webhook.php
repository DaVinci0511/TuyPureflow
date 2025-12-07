<?php
/**
 * Simple test file to verify webhook is accessible
 * Access this via browser to test
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// Test if file is accessible
echo json_encode([
    'success' => true,
    'message' => 'Webhook endpoint is accessible!',
    'timestamp' => date('Y-m-d H:i:s'),
    'server' => $_SERVER['SERVER_NAME'] ?? 'unknown',
    'method' => $_SERVER['REQUEST_METHOD'] ?? 'unknown'
]);

// Also log to file
$logFile = __DIR__ . '/sms_inbox_log.txt';
file_put_contents($logFile, "[" . date('Y-m-d H:i:s') . "] TEST: Webhook endpoint accessed via " . ($_SERVER['REQUEST_METHOD'] ?? 'unknown') . "\n", FILE_APPEND);
?>

