<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $shop_id = isset($data['shop_id']) ? intval($data['shop_id']) : null;
    $consumer_id = isset($data['consumer_id']) ? intval($data['consumer_id']) : null;
    $order_id = isset($data['order_id']) ? intval($data['order_id']) : null;
    $rating = isset($data['rating']) ? intval($data['rating']) : null;
    
    if (!$shop_id || !$consumer_id || !$rating) {
        echo json_encode(['success' => false, 'error' => 'Missing required fields: shop_id, consumer_id, and rating are required.']);
        exit;
    }
    
    if ($rating < 1 || $rating > 5) {
        echo json_encode(['success' => false, 'error' => 'Rating must be between 1 and 5.']);
        exit;
    }
    
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Check if rating already exists for this order (if order_id provided)
        if ($order_id) {
            $checkStmt = $pdo->prepare("SELECT rating_id FROM shop_ratings WHERE order_id = ? AND consumer_id = ? AND shop_id = ?");
            $checkStmt->execute([$order_id, $consumer_id, $shop_id]);
            $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);
            
            if ($existing) {
                // Update existing rating
                $stmt = $pdo->prepare("UPDATE shop_ratings SET rating = ?, created_at = NOW() WHERE rating_id = ?");
                $stmt->execute([$rating, $existing['rating_id']]);
                echo json_encode(['success' => true, 'message' => 'Rating updated successfully.', 'rating_id' => $existing['rating_id']]);
            } else {
                // Insert new rating
                $stmt = $pdo->prepare("INSERT INTO shop_ratings (shop_id, consumer_id, order_id, rating) VALUES (?, ?, ?, ?)");
                $stmt->execute([$shop_id, $consumer_id, $order_id, $rating]);
                $rating_id = $pdo->lastInsertId();
                echo json_encode(['success' => true, 'message' => 'Rating submitted successfully.', 'rating_id' => $rating_id]);
            }
        } else {
            // Insert new rating without order_id
            $stmt = $pdo->prepare("INSERT INTO shop_ratings (shop_id, consumer_id, order_id, rating) VALUES (?, ?, ?, ?)");
            $stmt->execute([$shop_id, $consumer_id, $order_id, $rating]);
            $rating_id = $pdo->lastInsertId();
            echo json_encode(['success' => true, 'message' => 'Rating submitted successfully.', 'rating_id' => $rating_id]);
        }
    } catch(PDOException $e) {
        error_log('Failed to submit rating: ' . $e->getMessage());
        echo json_encode(['success' => false, 'error' => 'Failed to submit rating: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method.']);
}
?>

