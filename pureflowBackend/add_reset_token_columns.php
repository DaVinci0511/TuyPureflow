<?php
/**
 * Migration script to add reset_token and reset_expires columns to consumer table
 * Run this once to add the required columns for password reset functionality
 */

// Start output buffering
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

header('Content-Type: text/html; charset=utf-8');

try {
    require_once 'db.php';
    
    // Check if columns already exist
    $checkStmt = $pdo->query("SHOW COLUMNS FROM consumer LIKE 'reset_token'");
    $resetTokenExists = $checkStmt->rowCount() > 0;
    
    $checkStmt2 = $pdo->query("SHOW COLUMNS FROM consumer LIKE 'reset_expires'");
    $resetExpiresExists = $checkStmt2->rowCount() > 0;
    
    if ($resetTokenExists && $resetExpiresExists) {
        echo "<h2>✅ Migration Already Complete</h2>";
        echo "<p>The columns <code>reset_token</code> and <code>reset_expires</code> already exist in the consumer table.</p>";
        echo "<p>No action needed.</p>";
        exit;
    }
    
    echo "<h2>🔄 Running Migration...</h2>";
    
    // Add reset_token column if it doesn't exist
    if (!$resetTokenExists) {
        echo "<p>Adding <code>reset_token</code> column...</p>";
        $pdo->exec("ALTER TABLE `consumer` ADD COLUMN `reset_token` VARCHAR(255) NULL DEFAULT NULL AFTER `password`");
        echo "<p>✅ Column <code>reset_token</code> added successfully.</p>";
    } else {
        echo "<p>⏭️ Column <code>reset_token</code> already exists.</p>";
    }
    
    // Add reset_expires column if it doesn't exist
    if (!$resetExpiresExists) {
        echo "<p>Adding <code>reset_expires</code> column...</p>";
        $pdo->exec("ALTER TABLE `consumer` ADD COLUMN `reset_expires` DATETIME NULL DEFAULT NULL AFTER `reset_token`");
        echo "<p>✅ Column <code>reset_expires</code> added successfully.</p>";
    } else {
        echo "<p>⏭️ Column <code>reset_expires</code> already exists.</p>";
    }
    
    // Add indexes for better performance
    echo "<p>Adding indexes...</p>";
    
    try {
        $pdo->exec("CREATE INDEX `idx_reset_token` ON `consumer` (`reset_token`)");
        echo "<p>✅ Index on <code>reset_token</code> created.</p>";
    } catch (PDOException $e) {
        if (strpos($e->getMessage(), 'Duplicate key name') !== false) {
            echo "<p>⏭️ Index on <code>reset_token</code> already exists.</p>";
        } else {
            throw $e;
        }
    }
    
    try {
        $pdo->exec("CREATE INDEX `idx_reset_expires` ON `consumer` (`reset_expires`)");
        echo "<p>✅ Index on <code>reset_expires</code> created.</p>";
    } catch (PDOException $e) {
        if (strpos($e->getMessage(), 'Duplicate key name') !== false) {
            echo "<p>⏭️ Index on <code>reset_expires</code> already exists.</p>";
        } else {
            throw $e;
        }
    }
    
    echo "<h2>✅ Migration Complete!</h2>";
    echo "<p>The password reset functionality is now ready to use.</p>";
    echo "<p><strong>Note:</strong> You can delete this file after running it once for security.</p>";
    
} catch (PDOException $e) {
    echo "<h2>❌ Migration Failed</h2>";
    echo "<p><strong>Error:</strong> " . htmlspecialchars($e->getMessage()) . "</p>";
    echo "<p><strong>Error Code:</strong> " . $e->getCode() . "</p>";
} catch (Exception $e) {
    echo "<h2>❌ Error</h2>";
    echo "<p><strong>Error:</strong> " . htmlspecialchars($e->getMessage()) . "</p>";
}

ob_end_flush();
?>

