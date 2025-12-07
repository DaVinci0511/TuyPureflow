<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Get distributor_id from query parameter
    $distributor_id = $_GET['distributor_id'] ?? null;
    
    if ($distributor_id) {
        // Check shop table
        $stmt = $pdo->prepare("SELECT * FROM shop WHERE distributor_id = ?");
        $stmt->execute([$distributor_id]);
        $shop = $stmt->fetch(PDO::FETCH_ASSOC);
        
        // Check distributor table
        $stmt = $pdo->prepare("SELECT * FROM distributor WHERE distributor_id = ?");
        $stmt->execute([$distributor_id]);
        $distributor = $stmt->fetch(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'success' => true,
            'distributor_id' => $distributor_id,
            'shop' => $shop,
            'distributor' => $distributor
        ]);
    } else {
        // Show all shops and distributors
        $stmt = $pdo->query("SELECT * FROM shop");
        $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $stmt = $pdo->query("SELECT * FROM distributor");
        $distributors = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'success' => true,
            'shops' => $shops,
            'distributors' => $distributors
        ]);
    }
    
} catch(PDOException $e) {
    echo json_encode([
        'success' => false,
        'error' => 'Database error: ' . $e->getMessage()
    ]);
}
?> 
