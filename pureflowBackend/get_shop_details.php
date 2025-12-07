<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : null;
$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;

if (!$shop_id && !$distributor_id) {
    echo json_encode(['success' => false, 'message' => 'Missing shop_id or distributor_id']);
    exit;
}

$host = '127.0.0.1';
$db = 'tuypureflow';
$user = 'root';
$pass = '';

$conn = new mysqli($host, $user, $pass, $db);
if ($conn->connect_error) {
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

// Build query based on available parameter
if ($shop_id) {
    $sql = "SELECT 
                s.*,
                d.distributor_id,
                d.name as distributor_name,
                d.email as distributor_email,
                d.phone as distributor_phone
            FROM shop s
            INNER JOIN distributor d ON s.distributor_id = d.distributor_id
            WHERE s.shop_id = " . intval($shop_id) . " LIMIT 1";
} else {
    $distributor_id = $conn->real_escape_string($distributor_id);
    $sql = "SELECT 
                s.*,
                d.distributor_id,
                d.name as distributor_name,
                d.email as distributor_email,
                d.phone as distributor_phone
            FROM shop s
            INNER JOIN distributor d ON s.distributor_id = d.distributor_id
            WHERE s.distributor_id = '$distributor_id' LIMIT 1";
}

$result = $conn->query($sql);

if ($result === false) {
    echo json_encode(['success' => false, 'message' => 'Database query failed: ' . $conn->error]);
} else if ($result->num_rows === 1) {
    $row = $result->fetch_assoc();
    
    // Check if logo_image exists and convert to base64
    if (isset($row['logo_image']) && !empty($row['logo_image'])) {
        $row['logo_image_base64'] = base64_encode($row['logo_image']);
    } else {
        $row['logo_image_base64'] = null;
    }
    
    // Format operating hours
    if ($row['open_time'] && $row['close_time']) {
        $openTime = date('g:i A', strtotime($row['open_time']));
        $closeTime = date('g:i A', strtotime($row['close_time']));
        $row['operating_hours_formatted'] = "$openTime - $closeTime";
    } else {
        $row['operating_hours_formatted'] = "08:00 AM - 05:00 PM";
    }
    
    // Remove the blob from response to keep JSON clean
    unset($row['logo_image']);
    
    echo json_encode(['success' => true, 'shop' => $row], JSON_UNESCAPED_UNICODE);
} else {
    echo json_encode(['success' => false, 'message' => 'Shop not found.']);
}

$conn->close();
?>
