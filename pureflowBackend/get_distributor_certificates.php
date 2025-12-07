<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;
    
    if (!$distributor_id) {
        echo json_encode(['success' => false, 'error' => 'Missing distributor_id parameter.']);
        exit;
    }
    
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Fetch all certificates for this distributor with certificate type info
        $stmt = $pdo->prepare("
            SELECT 
                dc.certificate_id,
                dc.certificate_type_id,
                dc.distributor_certificates_images,
                dc.uploaded_at,
                dc.status,
                dc.remarks,
                ct.certificate_name
            FROM distributor_certificates dc
            INNER JOIN certificate_type ct ON dc.certificate_type_id = ct.certificate_type_id
            WHERE dc.distributor_id = ?
            ORDER BY dc.certificate_type_id ASC
        ");
        $stmt->execute([$distributor_id]);
        $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Convert to indexed array by certificate_type_id
        $certificates = [];
        foreach ($results as $row) {
            $certTypeId = $row['certificate_type_id'];
            $certificates[$certTypeId] = [
                'certificate_id' => intval($row['certificate_id']),
                'certificate_type_id' => intval($certTypeId),
                'certificate_name' => $row['certificate_name'],
                'image' => $row['distributor_certificates_images'] !== null ? base64_encode($row['distributor_certificates_images']) : null,
                'uploaded_at' => $row['uploaded_at'],
                'status' => $row['status'],
                'remarks' => $row['remarks']
            ];
        }
        
        echo json_encode([
            'success' => true,
            'certificates' => $certificates
        ]);
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?>

