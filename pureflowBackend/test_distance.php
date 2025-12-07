<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

function calculateDistance($lat1, $lng1, $lat2, $lng2) {
    $R = 6371; // Earth's radius in kilometers
    $dLat = ($lat2 - $lat1) * M_PI / 180;
    $dLng = ($lng2 - $lng1) * M_PI / 180;
    $a = sin($dLat/2) * sin($dLat/2) + cos($lat1 * M_PI / 180) * cos($lat2 * M_PI / 180) * sin($dLng/2) * sin($dLng/2);
    $c = 2 * atan2(sqrt($a), sqrt(1-$a));
    return $R * $c;
}

$startLat = 14.0687932;
$startLng = 120.6259220;
$endLat = 14.0615380;
$endLng = 120.9527560;

$distance = calculateDistance($startLat, $startLng, $endLat, $endLng);

echo json_encode([
    'direct_distance' => round($distance, 2),
    'direct_distance_km' => round($distance, 2) . ' km',
    'realistic_route_distance' => round($distance * 1.2, 2) . ' km', // 20% longer for roads
    'estimated_time_minutes' => round($distance * 1.2 * 2.5, 0) . ' min'
]);
?>
