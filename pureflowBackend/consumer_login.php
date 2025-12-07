<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

$host = '127.0.0.1';
$dbUser = 'root';
$dbPass = '';
$database = 'tuypureflow';

$conn = new mysqli($host, $dbUser, $dbPass, $database);
if ($conn->connect_error) {
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'message' => 'Invalid request method.']);
    $conn->close();
    exit;
}

$payload = json_decode(file_get_contents('php://input'), true);
$identifier = trim($payload['email_or_username'] ?? $payload['email'] ?? $payload['username'] ?? '');
$password = $payload['password'] ?? '';

if ($identifier === '' || $password === '') {
    echo json_encode(['success' => false, 'message' => 'Email/username and password are required.']);
    $conn->close();
    exit;
}

$stmt = $conn->prepare("SELECT consumer_id, full_name, email, contact_number, username, password, profile_pic, google_sub, suspended, created_at FROM consumer WHERE email = ? OR username = ? LIMIT 1");
$stmt->bind_param("ss", $identifier, $identifier);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows !== 1) {
    echo json_encode(['success' => false, 'message' => 'User not found.']);
    $stmt->close();
    $conn->close();
    exit;
}

$user = $result->fetch_assoc();
$stmt->close();

// Check password - handle both hashed and plain text passwords
$passwordOk = false;
if (isset($user['password']) && $user['password'] !== '') {
    // Try bcrypt verify first
    if (password_verify($password, $user['password'])) {
        $passwordOk = true;
    } else {
        // Plaintext fallback: if stored appears not hashed, compare directly and then rehash
        $stored = $user['password'];
        // Check if password looks hashed (bcrypt hashes start with $2y$, $2a$, or $2b$ and are 60 chars)
        $looksHashed = strlen($stored) >= 60 && (
            substr($stored, 0, 4) === '$2y$' || 
            substr($stored, 0, 4) === '$2a$' || 
            substr($stored, 0, 4) === '$2b$'
        );
        if (!$looksHashed && hash_equals($stored, $password)) {
            $passwordOk = true;
            // Rehash to bcrypt for future logins
            $newHash = password_hash($password, PASSWORD_DEFAULT);
            $rehashStmt = $conn->prepare("UPDATE consumer SET password = ? WHERE consumer_id = ?");
            $rehashStmt->bind_param("si", $newHash, $user['consumer_id']);
            $rehashStmt->execute();
            $rehashStmt->close();
        }
    }
}

if (!$passwordOk) {
    echo json_encode(['success' => false, 'message' => 'Invalid password.']);
    $conn->close();
    exit;
}

$addrStmt = $conn->prepare("SELECT address_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default FROM address WHERE consumer_id = ? ORDER BY is_default DESC, address_id ASC LIMIT 1");
$addrStmt->bind_param("i", $user['consumer_id']);
$addrStmt->execute();
$address = $addrStmt->get_result()->fetch_assoc();
$addrStmt->close();

if (isset($user['profile_pic']) && $user['profile_pic'] !== null) {
    $user['profile_pic_base64'] = base64_encode($user['profile_pic']);
}
unset($user['profile_pic'], $user['password']);
$user['address'] = $address;

echo json_encode(['success' => true, 'user' => $user]);
$conn->close();
?> 
