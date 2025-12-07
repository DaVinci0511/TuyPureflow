<?php
// Start output buffering
ob_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit(0);
}

try {
    require_once 'db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in all_shops_with_containers: " . substr($dbOutput, 0, 100));
    }
    ob_start();
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Optimized: Fetch all shops with containers in a single query using LEFT JOIN
    // This eliminates the N+1 query problem
    $query = "
        SELECT 
            s.shop_id, 
            s.name as shop_name, 
            s.distributor_id,
            s.logo_image_path,
            s.logo_image,
            s.latitude,
            s.longitude,
            s.location,
            s.open_time,
            s.close_time,
            c.container_id,
            c.container_name,
            c.container_type_id,
            c.price_with_container,
            c.price_refill,
            c.stock_quantity,
            c.damaged_container,
            c.missing_container,
            c.image_path as container_image_path
        FROM shop s
        LEFT JOIN container c ON s.shop_id = c.shop_id
        WHERE s.latitude IS NOT NULL AND s.longitude IS NOT NULL
        ORDER BY s.shop_id, c.container_id
    ";
    
    $stmt = $pdo->query($query);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Group containers by shop
    $shops = [];
    foreach ($rows as $row) {
        $shop_id = $row['shop_id'];
        
        if (!isset($shops[$shop_id])) {
            // Initialize shop
            $shops[$shop_id] = [
                'shop_id' => $shop_id,
                'shop_name' => $row['shop_name'],
                'distributor_id' => $row['distributor_id'],
                'latitude' => $row['latitude'],
                'longitude' => $row['longitude'],
                'open_time' => $row['open_time'],
                'close_time' => $row['close_time'],
                'address' => $row['location'] ?? 'Address not available',
                'city' => 'City not available',
                'province' => 'Province not available',
                'logo_image_path' => $row['logo_image_path'],
                'logo_image_base64' => null,
                'containers' => []
            ];
            
            // Only encode logo if no path exists (avoid unnecessary encoding)
            if (!$row['logo_image_path'] && $row['logo_image'] !== null) {
                $shops[$shop_id]['logo_image_base64'] = base64_encode($row['logo_image']);
            }
        }
        
        // Add container if it exists
        if ($row['container_id']) {
            $shops[$shop_id]['containers'][] = [
                'container_id' => $row['container_id'],
                'shop_id' => $row['shop_id'],
                'container_name' => $row['container_name'],
                'container_type_id' => $row['container_type_id'],
                'price_with_container' => $row['price_with_container'],
                'price_refill' => $row['price_refill'],
                'stock_quantity' => $row['stock_quantity'],
                'damaged_container' => $row['damaged_container'],
                'missing_container' => $row['missing_container'],
                'image_path' => $row['container_image_path']
            ];
        }
    }
    
    // Convert to indexed array
    $result = array_values($shops);
    
    ob_end_clean();
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
} catch(PDOException $e) {
    error_log("all_shops_with_containers PDO error: " . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['error' => 'Failed to fetch shops/containers: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch(Exception $e) {
    error_log("all_shops_with_containers error: " . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['error' => 'Error: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
}