<?php
/**
 * View Forgot Password Error Log
 * This script displays the error log from forgot_password.php for easy debugging
 */

header('Content-Type: text/plain');

$logFile = __DIR__ . '/forgot_password_errors.log';
$phpErrorLog = ini_get('error_log') ?: 'Check your server\'s PHP error log location';

echo "=== FORGOT PASSWORD ERROR LOG VIEWER ===\n\n";
echo "Log file location: " . $logFile . "\n";
echo "PHP error log location: " . $phpErrorLog . "\n\n";
echo str_repeat("=", 60) . "\n\n";

if (file_exists($logFile)) {
    $contents = file_get_contents($logFile);
    if (!empty($contents)) {
        echo "=== LOG FILE CONTENTS ===\n";
        echo $contents;
    } else {
        echo "Log file exists but is empty.\n";
    }
} else {
    echo "Log file not found. Creating it now...\n";
    file_put_contents($logFile, "Log file created at " . date('Y-m-d H:i:s') . "\n");
    echo "Please try the forgot password function again and then refresh this page.\n";
}

echo "\n\n" . str_repeat("=", 60) . "\n";
echo "Last updated: " . date('Y-m-d H:i:s') . "\n";
echo "\nTo see new errors, refresh this page after clicking 'Forget Password'.\n";
?>

