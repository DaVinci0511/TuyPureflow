<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents("php://input"), true);
    
    $distributor_id = isset($data['distributor_id']) ? intval($data['distributor_id']) : null;
    $certificate_type_id = isset($data['certificate_type_id']) ? intval($data['certificate_type_id']) : null;
    $certificate_data = isset($data['certificate_data']) ? $data['certificate_data'] : null;
    
    if (!$distributor_id || !$certificate_type_id || !$certificate_data) {
        echo json_encode(['success' => false, 'error' => 'Missing required parameters.']);
        exit;
    }
    
    // Validate certificate_type_id exists
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Verify certificate_type_id exists
        $checkTypeStmt = $pdo->prepare("SELECT certificate_type_id FROM certificate_type WHERE certificate_type_id = ?");
        $checkTypeStmt->execute([$certificate_type_id]);
        if (!$checkTypeStmt->fetch()) {
            echo json_encode(['success' => false, 'error' => 'Invalid certificate type ID.']);
            exit;
        }
        
        // Decode base64 to binary
        $binaryData = base64_decode($certificate_data);
        if ($binaryData === false) {
            echo json_encode(['success' => false, 'error' => 'Invalid base64 data.']);
            exit;
        }
        
        // Check if certificate record exists for this distributor and type
        $checkStmt = $pdo->prepare("
            SELECT certificate_id 
            FROM distributor_certificates 
            WHERE distributor_id = ? AND certificate_type_id = ?
        ");
        $checkStmt->execute([$distributor_id, $certificate_type_id]);
        $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);
        
        if ($existing) {
            // Update existing record
            $updateStmt = $pdo->prepare("
                UPDATE distributor_certificates 
                SET distributor_certificates_images = ?, 
                    uploaded_at = CURRENT_TIMESTAMP,
                    status = 'Pending',
                    remarks = NULL
                WHERE certificate_id = ?
            ");
            $updateStmt->bindParam(1, $binaryData, PDO::PARAM_LOB);
            $updateStmt->bindParam(2, $existing['certificate_id'], PDO::PARAM_INT);
            $updateStmt->execute();
        } else {
            // Insert new record
            $insertStmt = $pdo->prepare("
                INSERT INTO distributor_certificates 
                (distributor_id, certificate_type_id, distributor_certificates_images, status) 
                VALUES (?, ?, ?, 'Pending')
            ");
            $insertStmt->bindParam(1, $distributor_id, PDO::PARAM_INT);
            $insertStmt->bindParam(2, $certificate_type_id, PDO::PARAM_INT);
            $insertStmt->bindParam(3, $binaryData, PDO::PARAM_LOB);
            $insertStmt->execute();
        }
        
        echo json_encode([
            'success' => true,
            'message' => 'Certificate uploaded successfully. Status: Pending approval.'
        ]);
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?>

