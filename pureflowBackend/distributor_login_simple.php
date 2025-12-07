<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$host = '127.0.0.1';
$user = 'root';
$pass = '';
$db   = 'tuypureflow';

// Read credentials from POST JSON or GET query
$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
$identifier = '';
$pwd = '';
if (is_array($data)) {
  $identifier = $data['email_or_phone'] ?? ($data['email'] ?? ($data['identifier'] ?? ''));
  $pwd = $data['password'] ?? ($data['pwd'] ?? ($data['pass'] ?? ''));
}
if ($identifier === '' || $pwd === '') {
  $identifier = $_GET['email_or_phone'] ?? ($_GET['email'] ?? ($_GET['identifier'] ?? $identifier));
  $pwd = $_GET['password'] ?? ($_GET['pwd'] ?? ($_GET['pass'] ?? $pwd));
}
if ($identifier === '' || $pwd === '') {
  echo json_encode(['success' => false, 'message' => 'Missing credentials']);
  exit;
}

$conn = @new mysqli($host, $user, $pass, $db);
if ($conn->connect_error) {
  echo json_encode(['success' => false, 'message' => 'DB connect failed']);
  exit;
}

$isEmail = filter_var($identifier, FILTER_VALIDATE_EMAIL) !== false;
$sql = $isEmail
  ? 'SELECT distributor_id, name, email, phone, password FROM distributor WHERE email = ?'
  : 'SELECT distributor_id, name, email, phone, password FROM distributor WHERE phone = ?';
$stmt = $conn->prepare($sql);
$stmt->bind_param('s', $identifier);
if (!$stmt->execute()) {
  echo json_encode(['success' => false, 'message' => 'Query failed']);
  exit;
}
$res = $stmt->get_result();
if ($res->num_rows !== 1) {
  echo json_encode(['success' => false, 'message' => 'User not found']);
  exit;
}
$userRow = $res->fetch_assoc();
if (!isset($userRow['password']) || !password_verify($pwd, $userRow['password'])) {
  echo json_encode(['success' => false, 'message' => 'Invalid password']);
  exit;
}

// Fetch shop data (which contains address info)
$shop = null;
$shopStmt = $conn->prepare('SELECT * FROM shop WHERE distributor_id = ? LIMIT 1');
$shopStmt->bind_param('i', $userRow['distributor_id']);
if ($shopStmt->execute()) { $shop = $shopStmt->get_result()->fetch_assoc(); }

// Extract address from shop data
$addr = null;
if ($shop) {
  $addr = [
    'street' => '',
    'city' => '',
    'province' => '',
    'zip_code' => '',
    'latitude' => $shop['latitude'] ?? null,
    'longitude' => $shop['longitude'] ?? null,
    'location' => $shop['location'] ?? ''
  ];
}

unset($userRow['password']);
$userRow['address'] = $addr;
$userRow['shop'] = $shop;

echo json_encode(['success' => true, 'distributor' => $userRow]);
exit;
