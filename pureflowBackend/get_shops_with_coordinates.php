<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $e) {
    echo json_encode(['error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

try {
    // Get shops with their distributor address coordinates and shop images
    $stmt = $pdo->prepare("
        SELECT 
            s.shop_id,
            s.name as shop_name,
            s.distributor_id,
            s.logo_image_path,
            s.logo_image,
            s.latitude,
            s.longitude,
            s.location as address,
            s.contact_number
        FROM shop s
        WHERE s.latitude IS NOT NULL AND s.longitude IS NOT NULL
        ORDER BY s.name
    ");
    
    $stmt->execute();
    $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Convert logo_image to base64 for each shop
    foreach ($shops as &$shop) {
        if (isset($shop['logo_image']) && !empty($shop['logo_image'])) {
            $shop['logo_image_base64'] = base64_encode($shop['logo_image']);
        } else {
            $shop['logo_image_base64'] = null;
        }
        // Remove the blob from the response to keep JSON clean
        unset($shop['logo_image']);
    }
    
    echo json_encode([
        'success' => true,
        'shops' => $shops,
        'count' => count($shops)
    ]);
    
} catch(PDOException $e) {
    error_log('Failed to fetch shops with coordinates: ' . $e->getMessage());
    echo json_encode(['error' => 'Failed to fetch shops: ' . $e->getMessage()]);
}
?>
