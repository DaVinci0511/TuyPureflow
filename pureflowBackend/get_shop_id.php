<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

if (!isset($_GET['distributor_id'])) {
    echo json_encode(['success' => false, 'message' => 'Missing distributor_id']);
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

$distributor_id = intval($_GET['distributor_id']); // Ensure it's an integer
if (!$distributor_id) {
    echo json_encode(['success' => false, 'message' => 'Invalid distributor_id']);
    exit;
}

// Use prepared statement to prevent SQL injection and ensure proper filtering
$stmt = $conn->prepare("SELECT shop_id FROM shop WHERE distributor_id = ? LIMIT 1");
$stmt->bind_param("i", $distributor_id);
$stmt->execute();
$result = $stmt->get_result();

if ($result && $result->num_rows === 1) {
    $row = $result->fetch_assoc();
    echo json_encode(['success' => true, 'shop_id' => intval($row['shop_id'])]);
} else {
    echo json_encode(['success' => false, 'message' => 'Shop not found for distributor.']);
}
$stmt->close();

$conn->close(); 
