<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

try {
    $stmt = $pdo->prepare("SELECT container_type_id, type FROM container_type ORDER BY container_type_id ASC");
    $stmt->execute();
    $types = $stmt->fetchAll();
    
    echo json_encode([
        'success' => true,
        'container_types' => $types
    ]);
} catch(PDOException $e) {
    echo json_encode([
        'success' => false,
        'error' => 'Failed to fetch container types: ' . $e->getMessage()
    ]);
}
?>

