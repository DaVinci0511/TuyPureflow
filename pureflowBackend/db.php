<?php

// Database connection for tuypureflow

header('Access-Control-Allow-Origin: *');

header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');

header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {

    http_response_code(204);

    exit;

}

$host = 'localhost';

$dbname = 'u549992181_DB_TuyPureFlow';

$username = 'u549992181_Arciee';

$password = 'TuyPureFlow_Capstone_2025'; // Change this if you have a password

error_log("=== DATABASE CONNECTION ATTEMPT ===");

error_log("Host: $host");

error_log("Database: $dbname");

error_log("Username: $username");

try {

    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password);

    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    error_log("Database connection successful!");

} catch(PDOException $e) {

    error_log("Database connection failed: " . $e->getMessage());

    error_log("Error code: " . $e->getCode());

    http_response_code(500);

    echo json_encode([

        'success' => false,

        'message' => 'Database connection failed: ' . $e->getMessage()

    ]);

    exit;

}

?>

