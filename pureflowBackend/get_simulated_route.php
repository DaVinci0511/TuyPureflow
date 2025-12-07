<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET');
header('Access-Control-Allow-Headers: Content-Type');

// Get parameters
$origin = isset($_GET['origin']) ? $_GET['origin'] : '';
$destination = isset($_GET['destination']) ? $_GET['destination'] : '';

if (empty($origin) || empty($destination)) {
    echo json_encode([
        'success' => false,
        'message' => 'Missing origin or destination parameters'
    ]);
    exit;
}

// Parse coordinates
$originParts = explode(',', $origin);
$destParts = explode(',', $destination);

if (count($originParts) !== 2 || count($destParts) !== 2) {
    echo json_encode([
        'success' => false,
        'message' => 'Invalid coordinate format'
    ]);
    exit;
}

$startLat = floatval($originParts[0]);
$startLng = floatval($originParts[1]);
$endLat = floatval($destParts[0]);
$endLng = floatval($destParts[1]);

// Generate realistic route coordinates
$coordinates = generateRealisticRoute($startLat, $startLng, $endLat, $endLng);

// Calculate fixed distance that never changes
$directDistance = calculateDistance($startLat, $startLng, $endLat, $endLng);
$distance = $directDistance * 1.15; // Route is 15% longer than direct (realistic for roads)
$estimatedTime = round($distance * 2.5); // 2.5 minutes per km

echo json_encode([
    'success' => true,
    'route' => [
        'coordinates' => $coordinates,
        'distance' => round($distance, 1) . ' km',
        'duration' => $estimatedTime . ' min',
        'distance_value' => $distance * 1000, // in meters
        'duration_value' => $estimatedTime * 60, // in seconds
        'start_address' => 'Rider Location',
        'end_address' => 'Delivery Address'
    ]
]);

function generateRealisticRoute($startLat, $startLng, $endLat, $endLng) {
    // Create a fixed, deterministic route that never changes
    // This simulates a real navigation route with waypoints
    
    $coordinates = [];
    
    // Always use the same waypoints for consistency
    $waypoints = [
        ['latitude' => $startLat, 'longitude' => $startLng], // Start
        ['latitude' => $startLat + ($endLat - $startLat) * 0.25, 'longitude' => $startLng + ($endLng - $startLng) * 0.2], // 25% point
        ['latitude' => $startLat + ($endLat - $startLat) * 0.5, 'longitude' => $startLng + ($endLng - $startLng) * 0.45], // 50% point
        ['latitude' => $startLat + ($endLat - $startLat) * 0.75, 'longitude' => $startLng + ($endLng - $startLng) * 0.7], // 75% point
        ['latitude' => $endLat, 'longitude' => $endLng] // End
    ];
    
    // Generate consistent path between waypoints
    for ($i = 0; $i < count($waypoints) - 1; $i++) {
        $current = $waypoints[$i];
        $next = $waypoints[$i + 1];
        
        // Add 3 points between each waypoint for smooth path
        for ($j = 0; $j <= 3; $j++) {
            $ratio = $j / 3;
            $coordinates[] = [
                'latitude' => $current['latitude'] + ($next['latitude'] - $current['latitude']) * $ratio,
                'longitude' => $current['longitude'] + ($next['longitude'] - $current['longitude']) * $ratio,
            ];
        }
    }
    
    return $coordinates;
}

function calculateRouteDistance($coordinates) {
    $totalDistance = 0;
    for ($i = 1; $i < count($coordinates); $i++) {
        $totalDistance += calculateDistance(
            $coordinates[$i - 1]['latitude'], 
            $coordinates[$i - 1]['longitude'],
            $coordinates[$i]['latitude'], 
            $coordinates[$i]['longitude']
        );
    }
    return $totalDistance;
}

function calculateDistance($lat1, $lng1, $lat2, $lng2) {
    $R = 6371; // Earth's radius in kilometers
    $dLat = ($lat2 - $lat1) * M_PI / 180;
    $dLng = ($lng2 - $lng1) * M_PI / 180;
    $a = sin($dLat/2) * sin($dLat/2) + cos($lat1 * M_PI / 180) * cos($lat2 * M_PI / 180) * sin($dLng/2) * sin($dLng/2);
    $c = 2 * atan2(sqrt($a), sqrt(1-$a));
    return $R * $c;
}
?>
