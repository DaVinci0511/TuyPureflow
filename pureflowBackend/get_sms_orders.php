<?php
// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

// CORS and JSON headers
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    ob_end_clean();
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only GET method allowed']);
    exit;
}

// Include database connection (uses db.php)
try {
    require_once 'db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in get_sms_orders: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// Get distributor_id from query parameters
$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : 0;

if ($distributor_id <= 0) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Invalid distributor_id'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Get shop_id for this distributor (same logic as order_text.php)
    $stmt = $pdo->prepare("SELECT shop_id FROM shop WHERE distributor_id = ? LIMIT 1");
    $stmt->execute([$distributor_id]);
    $shop = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$shop || !isset($shop['shop_id'])) {
        ob_end_clean();
        echo json_encode([
            'success' => false, 
            'message' => 'Shop not found for this distributor',
            'orders' => []
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    
    $shop_id = intval($shop['shop_id']);
    
    // Fetch SMS orders for this shop
    $stmt = $pdo->prepare("
        SELECT 
            sms_order_id as order_id,
            sender_phone_number as sender,
            message,
            status,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
        FROM sms_orders 
        WHERE shop_id = ? 
        ORDER BY created_at ASC, sms_order_id ASC
    ");
    
    $stmt->execute([$shop_id]);
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Match each SMS order with consumer by phone number and fetch address
    foreach ($orders as &$order) {
        $sender_phone = $order['sender'] ?? '';
        $consumer_id = null;
        $consumer_name = null;
        $consumer_email = null;
        $consumer_contact_number = null;
        $address_id = null;
        $address_name = null;
        $address_street = null;
        $address_barangay = null;
        $address_city = null;
        $address_region = null;
        $address_zip_code = null;
        $address_latitude = null;
        $address_longitude = null;
        $delivery_address = null;
        
        if (!empty($sender_phone)) {
            // Normalize phone number for matching (same logic as update_sms_order_status.php)
            $normalized_phone = preg_replace('/[^0-9]/', '', $sender_phone);
            
            // Find consumer by phone number (matching logic from update_sms_order_status.php)
            $consumer_stmt = $pdo->prepare("
                SELECT c.consumer_id, c.full_name, c.email, c.contact_number
                FROM consumer c 
                WHERE REPLACE(REPLACE(REPLACE(c.contact_number, '+', ''), ' ', ''), '-', '') LIKE ?
                LIMIT 1
            ");
            $search_pattern = '%' . preg_replace('/^\+?63|^0/', '', $normalized_phone);
            $consumer_stmt->execute([$search_pattern]);
            $consumer = $consumer_stmt->fetch(PDO::FETCH_ASSOC);
            
            if ($consumer) {
                $consumer_id = $consumer['consumer_id'];
                $consumer_name = $consumer['full_name'];
                $consumer_email = $consumer['email'];
                $consumer_contact_number = $consumer['contact_number'];
                
                // Get consumer's default address (or first address if no default)
                $addr_stmt = $pdo->prepare("
                    SELECT address_id, name, street, barangay, city, region, zip_code, latitude, longitude
                    FROM address 
                    WHERE consumer_id = ? AND is_default = 1 
                    LIMIT 1
                ");
                $addr_stmt->execute([$consumer_id]);
                $address = $addr_stmt->fetch(PDO::FETCH_ASSOC);
                
                if (!$address) {
                    // If no default address, get first address
                    $addr_stmt = $pdo->prepare("
                        SELECT address_id, name, street, barangay, city, region, zip_code, latitude, longitude
                        FROM address 
                        WHERE consumer_id = ? 
                        LIMIT 1
                    ");
                    $addr_stmt->execute([$consumer_id]);
                    $address = $addr_stmt->fetch(PDO::FETCH_ASSOC);
                }
                
                if ($address) {
                    $address_id = $address['address_id'];
                    $address_name = $address['name'];
                    $address_street = $address['street'];
                    $address_barangay = $address['barangay'];
                    $address_city = $address['city'];
                    $address_region = $address['region'];
                    $address_zip_code = $address['zip_code'];
                    $address_latitude = $address['latitude'];
                    $address_longitude = $address['longitude'];
                    
                    // Create formatted delivery address (same format as get_orders.php)
                    $address_parts = array_filter([
                        $address['street'],
                        $address['barangay'],
                        $address['city'],
                        $address['region'],
                        $address['zip_code']
                    ]);
                    $delivery_address = !empty($address_parts) ? implode(', ', $address_parts) : null;
                }
            }
        }
        
        // Add consumer information to order
        $order['consumer_id'] = $consumer_id;
        $order['consumer_name'] = $consumer_name;
        $order['consumer_email'] = $consumer_email;
        $order['contact_number'] = $consumer_contact_number ?? null; // Consumer's contact number if matched
        $order['sender_phone_number'] = $sender_phone; // Keep original phone number
        $order['address_id'] = $address_id;
        $order['address_name'] = $address_name; // Address name (name field from address table)
        $order['address_street'] = $address_street;
        $order['address_barangay'] = $address_barangay;
        $order['address_city'] = $address_city;
        $order['address_region'] = $address_region;
        $order['address_zip_code'] = $address_zip_code;
        $order['address_latitude'] = $address_latitude;
        $order['address_longitude'] = $address_longitude;
        $order['delivery_address'] = $delivery_address;
    }
    unset($order); // Break reference
    
    ob_end_clean();
    echo json_encode([
        'success' => true,
        'orders' => $orders,
        'count' => count($orders)
    ], JSON_UNESCAPED_UNICODE);
} catch (PDOException $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'message' => 'Database error: ' . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
}
?>

