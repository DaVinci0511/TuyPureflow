<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';

$conn = new mysqli($host, $username, $password, $database);
if ($conn->connect_error) {
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

$shop_id = $_GET['shop_id'] ?? null;

if ($shop_id) {
    $sql = 'SELECT c.consumer_id, c.full_name, c.email, c.contact_number, 
                   COUNT(o.order_id) AS order_count, 
                   MAX(o.order_date) AS last_order_date
            FROM consumer c
            LEFT JOIN orders o ON c.consumer_id = o.consumer_id AND o.shop_id = ?
            GROUP BY c.consumer_id, c.full_name, c.email, c.contact_number
            ORDER BY c.full_name';
    $stmt = $conn->prepare($sql);
    $stmt->bind_param('i', $shop_id);
} else {
    $sql = 'SELECT c.consumer_id, c.full_name, c.email, c.contact_number, 
                   COUNT(o.order_id) AS order_count, 
                   MAX(o.order_date) AS last_order_date
            FROM consumer c
            LEFT JOIN orders o ON c.consumer_id = o.consumer_id
            GROUP BY c.consumer_id, c.full_name, c.email, c.contact_number
            ORDER BY c.full_name';
    $stmt = $conn->prepare($sql);
}

$stmt->execute();
$result = $stmt->get_result();
$customers = [];
if ($result) {
    while ($row = $result->fetch_assoc()) {
        $customers[] = $row;
    }
    echo json_encode(['success' => true, 'customers' => $customers]);
} else {
    echo json_encode(['success' => false, 'message' => 'Query failed.']);
}
$stmt->close();
$conn->close(); 
