<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Fetch all certificate types
        $stmt = $pdo->prepare("
            SELECT 
                certificate_type_id,
                certificate_name
            FROM certificate_type
            ORDER BY certificate_type_id ASC
        ");
        $stmt->execute();
        $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $certificateTypes = [];
        foreach ($results as $row) {
            $certificateTypes[] = [
                'certificate_type_id' => intval($row['certificate_type_id']),
                'certificate_name' => $row['certificate_name']
            ];
        }
        
        echo json_encode([
            'success' => true,
            'certificate_types' => $certificateTypes
        ], JSON_UNESCAPED_UNICODE);
        exit;
    } catch(PDOException $e) {
        echo json_encode([
            'success' => false, 
            'error' => 'Database error: ' . $e->getMessage()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    } catch(Exception $e) {
        echo json_encode([
            'success' => false, 
            'error' => 'Error: ' . $e->getMessage()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
} else {
    echo json_encode([
        'success' => false, 
        'error' => 'Invalid request method'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
