<?php
/**
 * Create password_reset_tokens table for password reset functionality
 * Run this once to create the required table
 */

// Start output buffering
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

header('Content-Type: text/html; charset=utf-8');

try {
    require_once 'db.php';
    
    // Check if table already exists
    $checkStmt = $pdo->query("SHOW TABLES LIKE 'password_reset_tokens'");
    $tableExists = $checkStmt->rowCount() > 0;
    
    if ($tableExists) {
        echo "<h2>✅ Table Already Exists</h2>";
        echo "<p>The table <code>password_reset_tokens</code> already exists.</p>";
        echo "<p>No action needed.</p>";
        exit;
    }
    
    echo "<h2>🔄 Creating password_reset_tokens Table...</h2>";
    
    // Create the table
    $createTableSQL = "
    CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
      `token_id` INT(11) NOT NULL AUTO_INCREMENT,
      `consumer_id` INT(11) NOT NULL,
      `email` VARCHAR(255) NOT NULL,
      `reset_token` VARCHAR(255) NOT NULL,
      `reset_expires` DATETIME NOT NULL,
      `used` TINYINT(1) NOT NULL DEFAULT 0,
      `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (`token_id`),
      INDEX `idx_consumer_id` (`consumer_id`),
      INDEX `idx_reset_token` (`reset_token`),
      INDEX `idx_email` (`email`),
      INDEX `idx_reset_expires` (`reset_expires`),
      FOREIGN KEY (`consumer_id`) REFERENCES `consumer`(`consumer_id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ";
    
    $pdo->exec($createTableSQL);
    
    echo "<h2>✅ Table Created Successfully!</h2>";
    echo "<p>The <code>password_reset_tokens</code> table has been created.</p>";
    echo "<p>The password reset functionality is now ready to use.</p>";
    echo "<p><strong>Note:</strong> You can delete this file after running it once for security.</p>";
    
} catch (PDOException $e) {
    echo "<h2>❌ Creation Failed</h2>";
    echo "<p><strong>Error:</strong> " . htmlspecialchars($e->getMessage()) . "</p>";
    echo "<p><strong>Error Code:</strong> " . $e->getCode() . "</p>";
    
    // If foreign key constraint fails, try without it
    if (strpos($e->getMessage(), 'foreign key constraint') !== false) {
        echo "<p><em>Trying without foreign key constraint...</em></p>";
        try {
            $createTableSQL2 = "
            CREATE TABLE IF NOT EXISTS `password_reset_tokens` (
              `token_id` INT(11) NOT NULL AUTO_INCREMENT,
              `consumer_id` INT(11) NOT NULL,
              `email` VARCHAR(255) NOT NULL,
              `reset_token` VARCHAR(255) NOT NULL,
              `reset_expires` DATETIME NOT NULL,
              `used` TINYINT(1) NOT NULL DEFAULT 0,
              `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              PRIMARY KEY (`token_id`),
              INDEX `idx_consumer_id` (`consumer_id`),
              INDEX `idx_reset_token` (`reset_token`),
              INDEX `idx_email` (`email`),
              INDEX `idx_reset_expires` (`reset_expires`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            ";
            $pdo->exec($createTableSQL2);
            echo "<p>✅ Table created without foreign key constraint.</p>";
        } catch (PDOException $e2) {
            echo "<p><strong>Error:</strong> " . htmlspecialchars($e2->getMessage()) . "</p>";
        }
    }
} catch (Exception $e) {
    echo "<h2>❌ Error</h2>";
    echo "<p><strong>Error:</strong> " . htmlspecialchars($e->getMessage()) . "</p>";
}

ob_end_flush();
?>

