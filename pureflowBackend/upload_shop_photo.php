<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'message' => 'Database connection failed']);
    exit;
}

// Ensure uploads dir exists
$uploadDir = __DIR__ . '/uploads/';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0777, true);
}

// Ensure logo_image_path and logo_image columns exist on shop table
try {
    $pdo->exec("ALTER TABLE shop ADD COLUMN IF NOT EXISTS logo_image_path VARCHAR(255) NULL");
    $pdo->exec("ALTER TABLE shop ADD COLUMN IF NOT EXISTS logo_image LONGBLOB NULL");
} catch (PDOException $e) {
    try {
        $stmt = $pdo->query("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '" . $dbname . "' AND TABLE_NAME = 'shop' AND COLUMN_NAME = 'logo_image_path'");
        if ($stmt && $stmt->fetchColumn() == 0) {
            $pdo->exec("ALTER TABLE shop ADD COLUMN logo_image_path VARCHAR(255) NULL");
        }
        $stmt2 = $pdo->query("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = '" . $dbname . "' AND TABLE_NAME = 'shop' AND COLUMN_NAME = 'logo_image'");
        if ($stmt2 && $stmt2->fetchColumn() == 0) {
            $pdo->exec("ALTER TABLE shop ADD COLUMN logo_image LONGBLOB NULL");
        }
    } catch (PDOException $ignored) {}
}

// Read distributor_id from POST (form or JSON)
$distributorId = null;
if (isset($_POST['distributor_id'])) {
    $distributorId = intval($_POST['distributor_id']);
} else {
    $json = json_decode(file_get_contents('php://input'), true);
    if (isset($json['distributor_id'])) {
        $distributorId = intval($json['distributor_id']);
    }
}

if (!$distributorId) {
    echo json_encode(['success' => false, 'message' => 'Missing distributor_id']);
    exit;
}

$relativePath = null;
$blobData = null;

// Multipart form upload takes precedence
if (isset($_FILES['file'])) {
    $file = $_FILES['file'];
    $ext = pathinfo($file['name'], PATHINFO_EXTENSION) ?: 'jpg';
    $filename = 'shop_' . $distributorId . '_' . time() . '.' . $ext;
    $targetPath = $uploadDir . $filename;
    $relativePath = 'uploads/' . $filename;
    $blobData = file_get_contents($file['tmp_name']);
    if (!move_uploaded_file($file['tmp_name'], $targetPath)) {
        echo json_encode(['success' => false, 'message' => 'Failed to upload file']);
        exit;
    }
} else {
    // Support JSON base64 body { distributor_id, image_base64 }
    $json = isset($json) ? $json : json_decode(file_get_contents('php://input'), true);
    $base64 = $json['image_base64'] ?? null;
    if (!$base64) {
        echo json_encode(['success' => false, 'message' => 'No file or base64 image provided']);
        exit;
    }
    if (strpos($base64, ',') !== false) {
        $base64 = explode(',', $base64, 2)[1];
    }
    $filename = 'shop_' . $distributorId . '_' . time() . '.jpg';
    $targetPath = $uploadDir . $filename;
    $relativePath = 'uploads/' . $filename;
    $decoded = base64_decode($base64);
    $blobData = $decoded;
    if (file_put_contents($targetPath, $decoded) === false) {
        echo json_encode(['success' => false, 'message' => 'Failed to save image']);
        exit;
    }
}

// Persist to DB (update the shop row by distributor_id)
// Use a stream for reliable LOB binding across drivers
$stmt = $pdo->prepare('UPDATE shop SET logo_image_path = ?, logo_image = ? WHERE distributor_id = ?');
$stmt->bindValue(1, $relativePath);
if ($blobData !== null) {
    $stream = fopen('php://temp', 'r+');
    fwrite($stream, $blobData);
    rewind($stream);
    $stmt->bindParam(2, $stream, PDO::PARAM_LOB);
} else {
    $stmt->bindValue(2, null, PDO::PARAM_NULL);
}
$stmt->bindValue(3, $distributorId, PDO::PARAM_INT);
$stmt->execute();

$base64 = $blobData ? base64_encode($blobData) : null;
echo json_encode([
    'success' => true,
    'logo_image_path' => $relativePath,
    'logo_image_base64' => $base64,
    'bytes' => $blobData !== null ? strlen($blobData) : 0
]);


