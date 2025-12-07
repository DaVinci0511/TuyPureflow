<?php
/**
 * View Forgot Password Distributor Errors
 * Displays error logs for distributor forgot password functionality
 */
header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html>
<head>
    <title>Forgot Password Distributor Error Log Viewer</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            padding: 20px;
            background-color: #f5f5f5;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        h1 {
            color: #333;
            border-bottom: 2px solid #3578C9;
            padding-bottom: 10px;
        }
        pre {
            background: #f9f9f9;
            border: 1px solid #ddd;
            border-radius: 4px;
            padding: 15px;
            overflow-x: auto;
            white-space: pre-wrap;
            word-wrap: break-word;
        }
        .log-file {
            margin-top: 20px;
        }
        .error {
            color: #d32f2f;
            font-weight: bold;
        }
        .success {
            color: #388e3c;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>=== FORGOT PASSWORD DISTRIBUTOR ERROR LOG VIEWER ===</h1>
        
        <p><strong>Log file location:</strong> <?php echo __DIR__ . '/forgot_password_distributor_errors.log'; ?></p>
        <p><strong>PHP error log location:</strong> <?php echo ini_get('error_log'); ?></p>
        
        <hr>
        
        <div class="log-file">
            <h2>=== LOG FILE CONTENTS ===</h2>
            <?php
            $logFile = __DIR__ . '/forgot_password_distributor_errors.log';
            if (file_exists($logFile)) {
                $logContent = file_get_contents($logFile);
                if (!empty($logContent)) {
                    echo '<pre>' . htmlspecialchars($logContent) . '</pre>';
                } else {
                    echo '<p class="success">Log file is empty (no errors logged yet).</p>';
                }
            } else {
                echo '<p class="error">Log file not found. Errors will appear here once the forgot password endpoint is called.</p>';
            }
            ?>
        </div>
        
        <hr>
        
        <p><strong>Last updated:</strong> <?php echo date('Y-m-d H:i:s'); ?></p>
        <p><em>To see new errors, refresh this page after clicking 'Forget Password' in the distributor login screen.</em></p>
    </div>
</body>
</html>

