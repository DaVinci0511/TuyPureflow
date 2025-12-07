<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : 0;
if ($distributor_id <= 0) {
  echo json_encode(['success' => false, 'message' => 'Missing distributor_id']);
  exit;
}

$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';

$conn = new mysqli($host, $username, $password, $database);
if ($conn->connect_error) {
  echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
  exit;
}

$stmt = $conn->prepare('SELECT name FROM shop WHERE distributor_id = ? LIMIT 1');
$stmt->bind_param('i', $distributor_id);
if (!$stmt->execute()) {
  echo json_encode(['success' => false, 'message' => 'Query failed']);
  $conn->close();
  exit;
}
$res = $stmt->get_result();
if ($row = $res->fetch_assoc()) {
  echo json_encode(['success' => true, 'shop_name' => $row['name']]);
} else {
  echo json_encode(['success' => false, 'message' => 'Shop not found']);
}
$conn->close(); 
