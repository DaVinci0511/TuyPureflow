<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
	http_response_code(204);
	exit;
}

// Only allow POST requests for location updates
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
	http_response_code(405);
	echo json_encode(['success' => false, 'message' => 'Method not allowed']);
	exit;
}

// Accept JSON or form-encoded
$raw = file_get_contents('php://input');
$json = json_decode($raw, true);
$src = is_array($json) ? $json : $_POST;

$rider_id = isset($src['rider_id']) ? (int)$src['rider_id'] : 0;
$latitude = isset($src['latitude']) ? (float)$src['latitude'] : null;
$longitude = isset($src['longitude']) ? (float)$src['longitude'] : null;

if ($rider_id <= 0 || $latitude === null || $longitude === null) {
	echo json_encode(['success' => false, 'message' => 'Missing required fields: rider_id, latitude, longitude']);
	exit;
}

// Validate coordinates
if ($latitude < -90 || $latitude > 90) {
	echo json_encode(['success' => false, 'message' => 'Invalid latitude value']);
	exit;
}
if ($longitude < -180 || $longitude > 180) {
	echo json_encode(['success' => false, 'message' => 'Invalid longitude value']);
	exit;
}

// DB connection (match existing backend style)
$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';
$conn = new mysqli($host, $username, $password, $database);
if ($conn->connect_error) {
	echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
	exit;
}

// Ensure rider exists and active
$rider_check = $conn->prepare("SELECT rider_id FROM rider WHERE rider_id = ? AND is_active = 'Active'");
$rider_check->bind_param('i', $rider_id);
$rider_check->execute();
$rider_res = $rider_check->get_result();
if ($rider_res->num_rows === 0) {
	echo json_encode(['success' => false, 'message' => 'Rider not found or inactive']);
	$rider_check->close();
	$conn->close();
	exit;
}
$rider_check->close();

// Insert a new row (keep history). No UNIQUE/UPSERT requirement.
$ins = $conn->prepare("INSERT INTO rider_locations (rider_id, latitude, longitude, updated_at) VALUES (?, ?, ?, NOW())");
$ins->bind_param('idd', $rider_id, $latitude, $longitude);
$ok = $ins->execute();
$ins->close();

if (!$ok) {
	echo json_encode(['success' => false, 'message' => 'Failed to update location']);
	$conn->close();
	exit;
}

// Optional: Update ETA for orders assigned to this rider
updateEstimatedDeliveryTimes($conn, $rider_id, $latitude, $longitude);

echo json_encode([
	'success' => true,
	'message' => 'Location updated successfully',
	'data' => [
		'rider_id' => $rider_id,
		'latitude' => $latitude,
		'longitude' => $longitude,
		'updated_at' => date('Y-m-d H:i:s')
	]
]);

$conn->close();

function updateEstimatedDeliveryTimes($conn, $rider_id, $rider_lat, $rider_lng) {
	try {
		$orders_stmt = $conn->prepare("
            SELECT o.order_id, o.address_id, o.status 
            FROM orders o 
            WHERE o.rider_id = ? 
              AND o.status IN ('Out for Delivery', 'Processing')
        ");
		$orders_stmt->bind_param('i', $rider_id);
		$orders_stmt->execute();
		$orders_res = $orders_stmt->get_result();

		while ($order = $orders_res->fetch_assoc()) {
			if (empty($order['address_id'])) continue;
			
			// Get delivery coordinates from address table
			$addr_stmt = $conn->prepare("SELECT latitude, longitude FROM address WHERE address_id = ?");
			$addr_stmt->bind_param('i', $order['address_id']);
			$addr_stmt->execute();
			$addr_res = $addr_stmt->get_result();
			$address = $addr_res->fetch_assoc();
			$addr_stmt->close();
			
			if (!$address || empty($address['latitude']) || empty($address['longitude'])) continue;
			
			$delivery_lat = (float)$address['latitude'];
			$delivery_lng = (float)$address['longitude'];
			if (!isValidCoord($delivery_lat, $delivery_lng)) continue;

			$distance = haversineKm($rider_lat, $rider_lng, $delivery_lat, $delivery_lng);
			$estimated_minutes = estimateMinutes($distance);
			$estimated_time = date('Y-m-d H:i:s', strtotime("+{$estimated_minutes} minutes"));

			$upd = $conn->prepare("UPDATE orders SET estimated_delivery = ? WHERE order_id = ?");
			$upd->bind_param('si', $estimated_time, $order['order_id']);
			$upd->execute();
			$upd->close();
		}
		$orders_stmt->close();
	} catch (Exception $e) {
		error_log('ETA update error: ' . $e->getMessage());
	}
}

function isValidCoord($lat, $lng) {
	return $lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180;
}

function haversineKm($lat1, $lon1, $lat2, $lon2) {
	$R = 6371.0; // km
	$dLat = deg2rad($lat2 - $lat1);
	$dLon = deg2rad($lon2 - $lon1);
	$a = sin($dLat/2) * sin($dLat/2)
		 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon/2) * sin($dLon/2);
	return 2 * $R * atan2(sqrt($a), sqrt(1 - $a));
}

function estimateMinutes($distanceKm) {
	$avgKmh = 30; // city assumption
	$timeHours = $avgKmh > 0 ? ($distanceKm / $avgKmh) : 0;
	$timeMinutes = $timeHours * 60;
	$buffer = min(60, max(5, $timeMinutes * 0.2));
	return (int)round($timeMinutes + $buffer);
}
?>


