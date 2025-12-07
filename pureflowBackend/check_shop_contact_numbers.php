<?php
/**
 * Check which shop has a specific contact_number
 * Usage: https://tuypureflow.com/pureflowBackend/check_shop_contact_numbers.php?phone=09362695356
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

try {
    require_once __DIR__ . '/db.php';
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$target_phone = isset($_GET['phone']) ? trim($_GET['phone']) : null;

// Get all shops with their contact numbers
try {
    $allShops = $pdo->query("
        SELECT s.shop_id, s.name, s.contact_number, s.distributor_id, d.full_name as distributor_name
        FROM shop s
        LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
        ORDER BY s.shop_id
    ")->fetchAll(PDO::FETCH_ASSOC);
    
    $result = [
        'success' => true,
        'all_shops' => array_map(function($s) {
            return [
                'shop_id' => intval($s['shop_id']),
                'shop_name' => $s['name'],
                'contact_number' => $s['contact_number'],
                'distributor_id' => intval($s['distributor_id']),
                'distributor_name' => $s['distributor_name']
            ];
        }, $allShops)
    ];
    
    // If a specific phone is requested, check for matches
    if ($target_phone) {
        $normalized_target = preg_replace('/^\+?63|^0/', '', $target_phone);
        $normalized_target = preg_replace('/[\s\-]/', '', $normalized_target);
        $last10digits = substr(preg_replace('/\D/', '', $normalized_target), -10);
        
        // Try to find exact match
        $stmt = $pdo->prepare("
            SELECT s.shop_id, s.name, s.contact_number, s.distributor_id, d.full_name as distributor_name
            FROM shop s
            LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
            WHERE RIGHT(REPLACE(REPLACE(REPLACE(s.contact_number, '+', ''), ' ', ''), '-', ''), 10) = ?
            LIMIT 1
        ");
        $stmt->execute([$last10digits]);
        $matchedShop = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if ($matchedShop) {
            $result['target_phone'] = $target_phone;
            $result['normalized'] = $normalized_target;
            $result['last10digits'] = $last10digits;
            $result['match'] = [
                'shop_id' => intval($matchedShop['shop_id']),
                'shop_name' => $matchedShop['name'],
                'contact_number' => $matchedShop['contact_number'],
                'distributor_id' => intval($matchedShop['distributor_id']),
                'distributor_name' => $matchedShop['distributor_name']
            ];
            $result['match_found'] = true;
        } else {
            $result['target_phone'] = $target_phone;
            $result['normalized'] = $normalized_target;
            $result['last10digits'] = $last10digits;
            $result['match_found'] = false;
            $result['message'] = 'No shop found with contact_number matching: ' . $target_phone;
        }
    }
    
    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

