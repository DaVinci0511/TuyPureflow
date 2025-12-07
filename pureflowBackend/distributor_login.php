<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Minimal logging to diagnose empty responses
file_put_contents(__DIR__.'/debug_data.txt', date('c')." distributor_login hit\n", FILE_APPEND);

$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';

$conn = new mysqli($host, $username, $password, $database);
if ($conn->connect_error) {
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $identifier = trim($data['email_or_phone'] ?? ($data['email'] ?? ''));
    $pwd        = (string)($data['password'] ?? '');

    if ($identifier === '' || $pwd === '') {
        echo json_encode(['success' => false, 'message' => 'Email/Phone and password are required.']);
        exit;
    }

    $isEmail = strpos($identifier, '@') !== false;

    if ($isEmail) {
        $stmt = $conn->prepare("SELECT distributor_id, name, email, phone, password, status, created_at FROM distributor WHERE LOWER(email) = LOWER(?) LIMIT 1");
        $stmt->bind_param("s", $identifier);
    } else {
        $normalized = preg_replace('/[\s\-]/', '', $identifier);
        $stmt = $conn->prepare("SELECT distributor_id, name, email, phone, password, status, created_at FROM distributor WHERE REPLACE(REPLACE(phone,' ',''),'-','') = ? LIMIT 1");
        $stmt->bind_param("s", $normalized);
    }

    if (!$stmt->execute()) {
        echo json_encode(['success' => false, 'message' => 'Query failed.']);
        exit;
    }

    $result = $stmt->get_result();
    if ($result->num_rows !== 1) {
        echo json_encode(['success' => false, 'message' => 'User not found.']);
        exit;
    }

    $user = $result->fetch_assoc();

    $passwordOk = false;
    if (isset($user['password']) && $user['password'] !== '') {
        // Try bcrypt verify first
        if (password_verify($pwd, $user['password'])) {
            $passwordOk = true;
        } else {
            // Plaintext fallback: if stored appears not hashed, compare directly and then rehash
            $stored = $user['password'];
            $looksHashed = strlen($stored) >= 60 && str_starts_with($stored, '$2y$');
            if (!$looksHashed && hash_equals($stored, $pwd)) {
                $passwordOk = true;
                // Rehash to bcrypt for future logins
                $newHash = password_hash($pwd, PASSWORD_DEFAULT);
                $rehashStmt = $conn->prepare("UPDATE distributor SET password = ? WHERE distributor_id = ?");
                $rehashStmt->bind_param("si", $newHash, $user['distributor_id']);
                $rehashStmt->execute();
            }
        }
    }

    if (!$passwordOk) {
        echo json_encode(['success' => false, 'message' => 'Invalid password.']);
        exit;
    }

    // Get shop data (which contains address info)
    $shopStmt = $conn->prepare("SELECT shop_id, distributor_id, name, location, contact_number, latitude, longitude, average_rating, open_time, close_time, created_at, logo_image_path, logo_image FROM shop WHERE distributor_id = ? LIMIT 1");
    $shopStmt->bind_param("i", $user['distributor_id']);
    $shopStmt->execute();
    $shop = $shopStmt->get_result()->fetch_assoc();
    if ($shop && isset($shop['logo_image']) && $shop['logo_image'] !== null) {
        $shop['logo_image_base64'] = base64_encode($shop['logo_image']);
        unset($shop['logo_image']);
    }

    // Extract address from shop data
    $address = null;
    if ($shop) {
        $address = [
            'street' => '',
            'city' => '',
            'region' => '',
            'zip_code' => '',
            'latitude' => $shop['latitude'] ?? null,
            'longitude' => $shop['longitude'] ?? null,
            'location' => $shop['location'] ?? ''
        ];
    }

    unset($user['password']);
    $user['address'] = $address;
    $user['shop']    = $shop;

    echo json_encode(['success' => true, 'distributor' => $user]);
    file_put_contents(__DIR__.'/debug_data.txt', date('c')." distributor_login out\n", FILE_APPEND);
    exit;
}

echo json_encode(['success' => false, 'message' => 'Invalid request method.']);
file_put_contents(__DIR__.'/debug_data.txt', date('c')." distributor_login invalid_method\n", FILE_APPEND);
$conn->close(); 
