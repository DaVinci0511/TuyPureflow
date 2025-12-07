<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;
if (!$consumer_id) {
    echo json_encode(['success' => false, 'message' => 'Missing consumer_id']);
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

// Fetch all addresses for the consumer
$stmt = $conn->prepare("SELECT * FROM address WHERE consumer_id = ? ORDER BY is_default DESC, address_id ASC");
$stmt->bind_param("i", $consumer_id);
$stmt->execute();
$result = $stmt->get_result();

$addresses = [];
while ($row = $result->fetch_assoc()) {
    // Format the address for display
    $addressParts = array_filter([
        $row['street'] ?? '',
        $row['barangay'] ?? '',
        $row['city'] ?? '',
        $row['region'] ?? '',
        $row['zip_code'] ?? ''
    ]);
    $fullAddress = implode(', ', $addressParts);
    
    $addresses[] = [
        'address_id' => $row['address_id'],
        'name' => $row['name'] ?? '',
        'contact_number' => $row['contact_number'] ?? '',
        'street' => $row['street'] ?? '',
        'barangay' => $row['barangay'] ?? '',
        'city' => $row['city'] ?? '',
        'region' => $row['region'] ?? '',
        'zip_code' => $row['zip_code'] ?? '',
        'latitude' => $row['latitude'] ?? null,
        'longitude' => $row['longitude'] ?? null,
        'is_default' => (bool)($row['is_default'] ?? 0),
        'full_address' => $fullAddress,
        'coordinates' => $row['latitude'] && $row['longitude'] 
            ? "{$row['latitude']}, {$row['longitude']}" 
            : null
    ];
}

$stmt->close();
$conn->close();

echo json_encode([
    'success' => true,
    'addresses' => $addresses
]);
?>

