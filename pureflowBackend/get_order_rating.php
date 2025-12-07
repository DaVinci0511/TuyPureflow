<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$order_id = isset($_GET['order_id']) ? intval($_GET['order_id']) : 0;
$consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;

if ($order_id <= 0 || $consumer_id <= 0) {
    echo json_encode(['success' => false, 'error' => 'Missing required parameters: order_id and consumer_id are required.']);
    exit;
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Fetch rating for this order
    $stmt = $pdo->prepare("SELECT rating_id, rating, comment, created_at, LENGTH(photo) as photo_size FROM shop_ratings WHERE order_id = ? AND consumer_id = ?");
    $stmt->execute([$order_id, $consumer_id]);
    $rating = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if ($rating) {
        // Check if photo exists
        $hasPhoto = !empty($rating['photo_size']) && $rating['photo_size'] > 0;
        
        echo json_encode([
            'success' => true,
            'has_rating' => true,
            'rating' => [
                'rating_id' => intval($rating['rating_id']),
                'rating' => intval($rating['rating']),
                'comment' => $rating['comment'],
                'has_photo' => $hasPhoto,
                'created_at' => $rating['created_at']
            ]
        ]);
    } else {
        echo json_encode([
            'success' => true,
            'has_rating' => false,
            'rating' => null
        ]);
    }
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

