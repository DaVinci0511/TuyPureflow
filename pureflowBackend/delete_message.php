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
log_debug('Delete input: ' . print_r($data, true));

$message_id = $data['message_id'] ?? null;
$consumer_id = $data['consumer_id'] ?? null;
$distributor_id = $data['distributor_id'] ?? null;

if (!$message_id || (!$consumer_id && !$distributor_id)) {
    log_debug('Missing fields: ' . print_r($data, true));
    echo json_encode(['success' => false, 'message' => 'Missing message_id and either consumer_id or distributor_id']);
    exit;
}

$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';
$conn = new mysqli($host, $username, $password, $database);

if ($conn->connect_error) {
    log_debug('DB ERROR: ' . $conn->connect_error);
    echo json_encode(['success' => false, 'message' => 'Database connection failed']);
    exit;
}

// Determine if this is a consumer or distributor deletion
$is_consumer_deletion = $consumer_id !== null;
$is_distributor_deletion = $distributor_id !== null;

// First, verify that the message belongs to the user (for security)
// Use message_id and sender_type enum
if ($is_consumer_deletion) {
    $verify_stmt = $conn->prepare('SELECT message_id FROM messages WHERE message_id = ? AND consumer_id = ? AND sender_type = "consumer"');
    $verify_stmt->bind_param('ii', $message_id, $consumer_id);
} else if ($is_distributor_deletion) {
    $verify_stmt = $conn->prepare('SELECT message_id FROM messages WHERE message_id = ? AND distributor_id = ? AND sender_type = "distributor"');
    $verify_stmt->bind_param('ii', $message_id, $distributor_id);
}

$verify_stmt->execute();
$verify_result = $verify_stmt->get_result();

if ($verify_result->num_rows === 0) {
    $user_type = $is_consumer_deletion ? 'consumer' : 'distributor';
    log_debug('Message not found or not owned by ' . $user_type . ': ' . $message_id);
    echo json_encode(['success' => false, 'message' => 'Message not found or you cannot delete this message']);
    $verify_stmt->close();
    $conn->close();
    exit;
}
$verify_stmt->close();

// Delete the message using message_id
if ($is_consumer_deletion) {
    $delete_stmt = $conn->prepare('DELETE FROM messages WHERE message_id = ? AND consumer_id = ?');
    $delete_stmt->bind_param('ii', $message_id, $consumer_id);
} else if ($is_distributor_deletion) {
    $delete_stmt = $conn->prepare('DELETE FROM messages WHERE message_id = ? AND distributor_id = ?');
    $delete_stmt->bind_param('ii', $message_id, $distributor_id);
}

if ($delete_stmt->execute()) {
    log_debug('Message deleted successfully: ' . $message_id);
    echo json_encode(['success' => true, 'message' => 'Message deleted successfully']);
} else {
    log_debug('DELETE ERROR: ' . $delete_stmt->error);
    echo json_encode(['success' => false, 'message' => 'Failed to delete message', 'error' => $delete_stmt->error]);
}

$delete_stmt->close();
$conn->close();
?>
