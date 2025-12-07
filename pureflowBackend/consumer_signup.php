<?php
header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$payload = json_decode(file_get_contents("php://input"), true);
if (!is_array($payload)) {
    echo json_encode(["success" => false, "message" => "Invalid payload."]);
    exit;
}

$fullName   = trim($payload['full_name'] ?? $payload['name'] ?? '');
$email      = strtolower(trim($payload['email'] ?? ''));
$contact    = trim($payload['contact_number'] ?? $payload['phone'] ?? '');
$username   = trim($payload['username'] ?? '');
$password   = $payload['password'] ?? '';
$street     = trim($payload['street'] ?? '');
$barangay   = trim($payload['barangay'] ?? ($payload['district'] ?? ''));
$city       = trim($payload['city'] ?? 'Tuy'); // Default to Tuy if not provided
$region     = trim($payload['region'] ?? $payload['province'] ?? '');
$zipCode    = trim($payload['zip_code'] ?? '');
$latitude   = isset($payload['latitude']) ? (string)$payload['latitude'] : '';
$longitude  = isset($payload['longitude']) ? (string)$payload['longitude'] : '';
$addressName = trim($payload['address_name'] ?? $fullName);
$addressContact = trim($payload['address_contact_number'] ?? $contact);

if ($fullName === '' || $email === '' || $contact === '' || $password === '' || $street === '' || $barangay === '' || $region === '' || $zipCode === '') {
    echo json_encode(["success" => false, "message" => "Missing required fields."]);
    exit;
}

// Validate location is within Tuy, Batangas (approximately: lat 13.90-14.10, lng 120.65-120.80)
if ($latitude !== '' && $longitude !== '') {
    $lat = floatval($latitude);
    $lng = floatval($longitude);
    if ($lat < 13.90 || $lat > 14.10 || $lng < 120.65 || $lng > 120.80) {
        echo json_encode([
            "success" => false, 
            "message" => "Registration is only available for locations in Tuy, Batangas. The provided location is outside the service area."
        ]);
        exit;
    }
} else {
    echo json_encode([
        "success" => false, 
        "message" => "Location coordinates are required. Please select your location on the map."
    ]);
    exit;
}

if ($username === '') {
    $username = strstr($email, '@', true) ?: $fullName;
    $username = preg_replace('/\s+/', '', strtolower($username));
}

$host = "127.0.0.1";
$dbUser = "root";
$dbPass = "";
$database = "tuypureflow";

$conn = new mysqli($host, $dbUser, $dbPass, $database);
if ($conn->connect_error) {
    echo json_encode(["success" => false, "message" => "Database connection failed."]);
    exit;
}

$emailStmt = $conn->prepare("SELECT consumer_id FROM consumer WHERE email = ? LIMIT 1");
$emailStmt->bind_param("s", $email);
$emailStmt->execute();
$emailStmt->store_result();
if ($emailStmt->num_rows > 0) {
    echo json_encode(["success" => false, "message" => "Email already exists."]);
    $emailStmt->close();
    $conn->close();
    exit;
}
$emailStmt->close();

$baseUsername = $username;
$suffix = 1;
$usernameCheck = $conn->prepare("SELECT consumer_id FROM consumer WHERE username = ? LIMIT 1");
do {
    $usernameCheck->bind_param("s", $username);
    $usernameCheck->execute();
    $usernameCheck->store_result();
    if ($usernameCheck->num_rows === 0) {
        break;
    }
    $username = $baseUsername . $suffix++;
    $usernameCheck->reset();
} while (true);
$usernameCheck->close();

$passwordHash = password_hash($password, PASSWORD_BCRYPT);

$consumerStmt = $conn->prepare("INSERT INTO consumer (full_name, email, contact_number, username, password, suspended, created_at) VALUES (?, ?, ?, ?, ?, 0, NOW())");
$consumerStmt->bind_param("sssss", $fullName, $email, $contact, $username, $passwordHash);

if (!$consumerStmt->execute()) {
    echo json_encode(["success" => false, "message" => "Account creation failed."]);
    $consumerStmt->close();
    $conn->close();
    exit;
}
$consumerId = $consumerStmt->insert_id;
$consumerStmt->close();

$addressStmt = $conn->prepare("INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), 1)");
$addressStmt->bind_param(
    "isssssssss",
    $consumerId,
    $addressName,
    $addressContact,
    $street,
    $barangay,
    $city,
    $region,
    $zipCode,
    $latitude,
    $longitude
);

if (!$addressStmt->execute()) {
    echo json_encode(["success" => false, "message" => "Address creation failed."]);
    $addressStmt->close();
    $conn->close();
    exit;
}
$addressStmt->close();

echo json_encode([
    "success" => true,
    "message" => "Account created successfully!",
    "consumer_id" => $consumerId,
    "username" => $username
]);
$conn->close();
?>
