<?php
// Increase limits for large file uploads
ini_set('memory_limit', '256M');
ini_set('post_max_size', '50M');
ini_set('upload_max_filesize', '50M');
ini_set('max_execution_time', 300);

header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST");
header("Access-Control-Allow-Headers: Content-Type");

$rawInput = file_get_contents("php://input");
if (empty($rawInput)) {
    echo json_encode(["success" => false, "message" => "Empty request payload."]);
    exit;
}

$payload = json_decode($rawInput, true);
if (!is_array($payload)) {
    $jsonError = json_last_error_msg();
    echo json_encode(["success" => false, "message" => "Invalid payload. JSON error: " . $jsonError]);
    exit;
}

$ownerName   = trim($payload['owner_name'] ?? $payload['name'] ?? '');
$email       = strtolower(trim($payload['email'] ?? ''));
$phone       = trim($payload['contact_number'] ?? $payload['phone'] ?? '');
$password    = $payload['password'] ?? '';
$shopName    = trim($payload['shop_name'] ?? $payload['business_name'] ?? '');
$shopContact = trim($payload['shop_contact_number'] ?? $payload['shop_phone'] ?? $phone);
// Get location from street, location, or address field
$location    = trim($payload['location'] ?? $payload['street'] ?? $payload['address'] ?? ($payload['city'] ?? ''));
$region      = trim($payload['region'] ?? $payload['province'] ?? '');
// Parse and validate latitude/longitude - must be valid numbers
$latitude = null;
$longitude = null;

if (isset($payload['latitude']) && $payload['latitude'] !== '' && $payload['latitude'] !== null) {
    $latVal = filter_var($payload['latitude'], FILTER_VALIDATE_FLOAT);
    if ($latVal !== false && is_numeric($latVal)) {
        $latitude = (float)$latVal;
    }
}

if (isset($payload['longitude']) && $payload['longitude'] !== '' && $payload['longitude'] !== null) {
    $lngVal = filter_var($payload['longitude'], FILTER_VALIDATE_FLOAT);
    if ($lngVal !== false && is_numeric($lngVal)) {
        $longitude = (float)$lngVal;
    }
}

// Parse operating_hours if provided (format: "08:00-17:00" or "08:00:00-17:00:00")
$openTime    = '08:00:00';
$closeTime   = '17:00:00';
if (isset($payload['operating_hours']) && !empty($payload['operating_hours'])) {
    $hours = $payload['operating_hours'];
    if (strpos($hours, '-') !== false) {
        $parts = explode('-', $hours);
        $openTime = trim($parts[0]);
        $closeTime = isset($parts[1]) ? trim($parts[1]) : '17:00:00';
        // Ensure time format has seconds
        if (strlen($openTime) === 5) $openTime .= ':00';
        if (strlen($closeTime) === 5) $closeTime .= ':00';
    }
} else {
    $openTime    = $payload['open_time'] ?? '08:00:00';
    $closeTime   = $payload['close_time'] ?? '17:00:00';
}

$logoBase64  = $payload['logo_image_base64'] ?? $payload['logo_image'] ?? null;
$logoPath    = $payload['logo_image_path'] ?? null;

$required = [$ownerName, $email, $phone, $password, $shopName];
foreach ($required as $value) {
    if ($value === '' || $value === null) {
        echo json_encode(["success" => false, "message" => "Missing required distributor or shop fields."]);
        exit;
    }
}

// Validate location is within Tuy, Batangas (approximately: lat 13.90-14.10, lng 120.65-120.80)
// CRITICAL: This validation MUST happen before any database operations
if ($latitude === null || $longitude === null || !is_numeric($latitude) || !is_numeric($longitude)) {
    echo json_encode([
        "success" => false, 
        "message" => "Location coordinates are required and must be valid numbers. Please select your location on the map."
    ]);
    exit;
}

// Strict validation: coordinates must be within Tuy, Batangas bounds
// This is a CRITICAL security check - DO NOT allow registration outside service area
if ($latitude < 13.90 || $latitude > 14.10 || $longitude < 120.65 || $longitude > 120.80) {
    error_log("SECURITY: Distributor signup BLOCKED - Location outside Tuy, Batangas - Lat: $latitude, Lng: $longitude");
    error_log("SECURITY: Request details - Email: " . ($email ?? 'N/A') . ", Shop: " . ($shopName ?? 'N/A'));
    http_response_code(400); // Bad Request
    echo json_encode([
        "success" => false, 
        "message" => "Registration is only available for locations in Tuy, Batangas. The provided location ($latitude, $longitude) is outside the service area. Registration has been blocked."
    ]);
    exit;
}

// Log successful validation for auditing
error_log("Distributor signup location validated - Lat: $latitude, Lng: $longitude (within Tuy, Batangas)");

$host = "127.0.0.1";
$dbUser = "root";
$dbPass = "";
$database = "tuypureflow";

try {
    $pdo = new PDO("mysql:host=$host;dbname=$database;charset=utf8mb4", $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch (PDOException $e) {
    echo json_encode(["success" => false, "message" => "Database connection failed."]);
    exit;
}

try {
    $pdo->beginTransaction();

    $check = $pdo->prepare("SELECT distributor_id FROM distributor WHERE email = ? LIMIT 1");
    $check->execute([$email]);
    if ($check->fetch()) {
        echo json_encode(["success" => false, "message" => "Email already exists."]);
        $pdo->rollBack();
        exit;
    }

    $status = $payload['status'] ?? 'Pending';
    $passwordHash = password_hash($password, PASSWORD_BCRYPT);

    $insertDistributor = $pdo->prepare("INSERT INTO distributor (name, phone, email, password, status, created_at) VALUES (?, ?, ?, ?, ?, NOW())");
    $insertDistributor->execute([$ownerName, $phone, $email, $passwordHash, $status]);
    $distributorId = (int)$pdo->lastInsertId();

    $logoBinary = null;
    if ($logoBase64) {
        if (strpos($logoBase64, ',') !== false) {
            $logoBase64 = explode(',', $logoBase64, 2)[1];
        }
        $decoded = base64_decode($logoBase64, true);
        if ($decoded !== false) {
            $logoBinary = $decoded;
        }
    }

    // logo_image is NOT NULL, so use a minimal 1-byte blob if no logo provided
    if ($logoBinary === null || $logoBinary === '') {
        $logoBinary = pack('C', 0); // Create a 1-byte binary blob (single null byte)
    }

    $insertShop = $pdo->prepare("INSERT INTO shop (distributor_id, name, location, contact_number, latitude, longitude, average_rating, open_time, close_time, logo_image, logo_image_path, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, NOW())");
    $insertShop->bindValue(1, $distributorId, PDO::PARAM_INT);
    $insertShop->bindValue(2, $shopName);
    $insertShop->bindValue(3, $location !== '' ? $location : $region);
    $insertShop->bindValue(4, $shopContact);
    $insertShop->bindValue(5, $latitude);
    $insertShop->bindValue(6, $longitude);
    $insertShop->bindValue(7, $openTime);
    $insertShop->bindValue(8, $closeTime);
    $insertShop->bindValue(9, $logoBinary, PDO::PARAM_LOB);
    $insertShop->bindValue(10, $logoPath);
    $insertShop->execute();

    $certificateMap = [
        'mayors_business_permit' => 1,           // Mayor / Business Permit
        'sanitary_permit' => 2,                  // Sanitary Permit
        'dti_business_name_registration' => 3,   // DTI / SEC Registration
        'barangay_clearance' => 4,               // Optional / Additional Certificate
        'health_certificates_employees' => 4,    // Optional / Additional Certificate
        'water_quality_test' => 4,               // Optional / Additional Certificate
        'optional_certificate' => 4              // Optional / Additional Certificate
    ];
    $certStmt = $pdo->prepare("INSERT INTO distributor_certificates (distributor_id, certificate_type_id, distributor_certificates_images, status, remarks, uploaded_at) VALUES (?, ?, ?, 'Pending', NULL, NOW())");

    foreach ($certificateMap as $payloadKey => $typeId) {
        if (empty($payload[$payloadKey])) {
            continue;
        }
        $doc = $payload[$payloadKey];
        if (strpos($doc, ',') !== false) {
            $doc = explode(',', $doc, 2)[1];
        }
        $binary = base64_decode($doc, true);
        if ($binary === false) {
            continue;
        }
        $certStmt->bindValue(1, $distributorId, PDO::PARAM_INT);
        $certStmt->bindValue(2, $typeId, PDO::PARAM_INT);
        $certStmt->bindValue(3, $binary, PDO::PARAM_LOB);
        $certStmt->execute();
    }

    $pdo->commit();

    // Fetch the created distributor and shop data to return to frontend (similar to login)
    $distStmt = $pdo->prepare("SELECT distributor_id, name, email, phone, status, created_at FROM distributor WHERE distributor_id = ?");
    $distStmt->execute([$distributorId]);
    $distributor = $distStmt->fetch(PDO::FETCH_ASSOC);
    
    $shopStmt = $pdo->prepare("SELECT shop_id, distributor_id, name, location, contact_number, latitude, longitude, average_rating, open_time, close_time, created_at, logo_image_path, logo_image FROM shop WHERE distributor_id = ? LIMIT 1");
    $shopStmt->execute([$distributorId]);
    $shop = $shopStmt->fetch(PDO::FETCH_ASSOC);
    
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
    
    $distributor['address'] = $address;
    $distributor['shop'] = $shop;

    echo json_encode([
        "success" => true,
        "message" => "Distributor registered successfully.",
        "distributor_id" => $distributorId,
        "distributor" => $distributor
    ]);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $errorMsg = $e->getMessage();
    error_log("Distributor signup failed: " . $errorMsg);
    // Return detailed error for debugging (remove in production)
    echo json_encode([
        "success" => false, 
        "message" => "Failed to register distributor.", 
        "error" => $errorMsg,
        "file" => $e->getFile(),
        "line" => $e->getLine()
    ]);
}
?> 
