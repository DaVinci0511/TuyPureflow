<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;
if (!$consumer_id) {
    echo json_encode(['success' => false, 'message' => 'Missing consumer_id']);
    exit;
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Get unique addresses from orders table for this consumer
    $ordersStmt = $pdo->prepare("
        SELECT DISTINCT 
            name, 
            contact_number, 
            street, 
            barangay, 
            delivery_address,
            delivery_map,
            SUBSTRING_INDEX(delivery_map, ',', 1) as latitude,
            SUBSTRING_INDEX(delivery_map, ',', -1) as longitude
        FROM orders 
        WHERE consumer_id = ? 
        AND street IS NOT NULL 
        AND barangay IS NOT NULL
        AND delivery_map IS NOT NULL
        AND delivery_map != ''
        ORDER BY order_date DESC
    ");
    $ordersStmt->execute([$consumer_id]);
    $orders = $ordersStmt->fetchAll(PDO::FETCH_ASSOC);
    
    $synced = 0;
    $skipped = 0;
    
    foreach ($orders as $order) {
        // Parse coordinates
        $lat = null;
        $lng = null;
        if ($order['delivery_map']) {
            $coords = explode(',', trim($order['delivery_map']));
            if (count($coords) >= 2) {
                $lat = floatval(trim($coords[0]));
                $lng = floatval(trim($coords[1]));
            }
        }
        
        if (!$lat || !$lng || !$order['street'] || !$order['barangay']) {
            $skipped++;
            continue;
        }
        
        // Check if this address already exists in address table
        $checkStmt = $pdo->prepare('SELECT address_id FROM address WHERE consumer_id = ? AND ABS(latitude - ?) < 0.0001 AND ABS(longitude - ?) < 0.0001 AND street = ? LIMIT 1');
        $checkStmt->execute([$consumer_id, $lat, $lng, $order['street']]);
        
        if (!$checkStmt->fetch()) {
            // Address doesn't exist, insert it
            $insertStmt = $pdo->prepare('INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)');
            $insertStmt->execute([
                $consumer_id,
                $order['name'] ?? null,
                $order['contact_number'] ?? null,
                $order['street'],
                $order['barangay'],
                'Tuy',
                'Batangas',
                '4212',
                $lat,
                $lng
            ]);
            $synced++;
        } else {
            $skipped++;
        }
    }
    
    echo json_encode([
        'success' => true,
        'message' => "Synced $synced addresses from orders. $skipped addresses already existed or were skipped.",
        'synced' => $synced,
        'skipped' => $skipped
    ]);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error', 'details' => $e->getMessage()]);
}
?>

