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

// Google Directions API key (you'll need to add your actual API key)
$apiKey = 'YOUR_GOOGLE_MAPS_API_KEY';

// Google Directions API URL
$url = "https://maps.googleapis.com/maps/api/directions/json?" . http_build_query([
    'origin' => $origin,
    'destination' => $destination,
    'key' => $apiKey,
    'mode' => 'driving',
    'avoid' => 'tolls'
]);

// Make request to Google Directions API
$response = file_get_contents($url);
$data = json_decode($response, true);

if ($data['status'] === 'OK' && !empty($data['routes'])) {
    $route = $data['routes'][0];
    $leg = $route['legs'][0];
    
    // Decode polyline to get coordinates
    $coordinates = decodePolyline($route['overview_polyline']['points']);
    
    echo json_encode([
        'success' => true,
        'route' => [
            'coordinates' => $coordinates,
            'distance' => $leg['distance']['text'],
            'duration' => $leg['duration']['text'],
            'distance_value' => $leg['distance']['value'], // in meters
            'duration_value' => $leg['duration']['value'], // in seconds
            'start_address' => $leg['start_address'],
            'end_address' => $leg['end_address']
        ]
    ]);
} else {
    echo json_encode([
        'success' => false,
        'message' => 'Failed to get directions: ' . ($data['error_message'] ?? 'Unknown error')
    ]);
}

// Function to decode Google's polyline
function decodePolyline($polyline) {
    $coordinates = [];
    $index = 0;
    $len = strlen($polyline);
    $lat = 0;
    $lng = 0;
    
    while ($index < $len) {
        $b = 0;
        $shift = 0;
        $result = 0;
        
        do {
            $b = ord($polyline[$index++]) - 63;
            $result |= ($b & 0x1f) << $shift;
            $shift += 5;
        } while ($b >= 0x20);
        
        $dlat = (($result & 1) ? ~($result >> 1) : ($result >> 1));
        $lat += $dlat;
        
        $shift = 0;
        $result = 0;
        
        do {
            $b = ord($polyline[$index++]) - 63;
            $result |= ($b & 0x1f) << $shift;
            $shift += 5;
        } while ($b >= 0x20);
        
        $dlng = (($result & 1) ? ~($result >> 1) : ($result >> 1));
        $lng += $dlng;
        
        $coordinates[] = [
            'latitude' => $lat / 1e5,
            'longitude' => $lng / 1e5
        ];
    }
    
    return $coordinates;
}
?>
