<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

function log_debug($msg) {
    file_put_contents('debug_data.txt', date('Y-m-d H:i:s') . " " . $msg . "\n", FILE_APPEND);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    log_debug('Invalid method: ' . $_SERVER['REQUEST_METHOD']);
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only POST allowed']);
    exit;
}

$data = json_decode(file_get_contents('php://input'), true);
log_debug('Input: ' . print_r($data, true));
$consumer_id = $data['consumer_id'] ?? null;
$distributor_id = $data['distributor_id'] ?? null;
$message = trim($data['message'] ?? '');
$sender = $data['sender'] ?? null;

if (!$consumer_id || !$distributor_id || !$message) {
    log_debug('Missing fields: ' . print_r($data, true));
    echo json_encode(['success' => false, 'message' => 'Missing fields', 'debug' => $data]);
    exit;
}

$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';
$conn = new mysqli($host, $username, $password, $database);
if ($conn->connect_error) {
    log_debug('DB ERROR: ' . $conn->connect_error);
    echo json_encode(['success' => false, 'message' => 'DB error', 'error' => $conn->connect_error]);
    exit;
}

// Map sender to sender_type enum value
$sender_type = 'consumer'; // default
if ($sender === 'distributor') {
    $sender_type = 'distributor';
} else if ($sender === 'admin') {
    $sender_type = 'admin';
} else if ($sender === 'rider') {
    $sender_type = 'rider';
} else {
    $sender_type = 'consumer';
}

// Use sender_type enum column
$stmt = $conn->prepare('INSERT INTO messages (consumer_id, distributor_id, message, sender_type, sent_at) VALUES (?, ?, ?, ?, NOW())');
$stmt->bind_param('iiss', $consumer_id, $distributor_id, $message, $sender_type);
log_debug('SQL: INSERT INTO messages (consumer_id, distributor_id, message, sender_type, sent_at) VALUES (' . $consumer_id . ', ' . $distributor_id . ', ' . $message . ', ' . $sender_type . ', NOW())');

if ($stmt->execute()) {
    log_debug('Message sent successfully.');
    echo json_encode(['success' => true]);
} else {
    log_debug('STMT ERROR: ' . $stmt->error);
    echo json_encode(['success' => false, 'message' => 'Send failed', 'error' => $stmt->error]);
}
$stmt->close();
$conn->close(); 
