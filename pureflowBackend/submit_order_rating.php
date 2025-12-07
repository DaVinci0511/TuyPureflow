<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
    echo json_encode(['success' => false, 'error' => 'Invalid JSON body']);
    exit;
}

$order_id = intval($data['order_id'] ?? 0);
$shop_id = intval($data['shop_id'] ?? 0);
$consumer_id = intval($data['consumer_id'] ?? 0);
$rating = isset($data['rating']) ? intval($data['rating']) : null;
$comment = trim($data['comment'] ?? '');
$photo = $data['photo'] ?? null; // Base64 encoded image

if ($order_id <= 0 || $shop_id <= 0 || $consumer_id <= 0) {
    echo json_encode(['success' => false, 'error' => 'Missing required fields: order_id, shop_id, and consumer_id are required.']);
    exit;
}

if ($rating === null || $rating < 1 || $rating > 5) {
    echo json_encode(['success' => false, 'error' => 'Rating must be between 1 and 5.']);
    exit;
}

// Comment is required in the table, so validate it
if (empty($comment)) {
    echo json_encode(['success' => false, 'error' => 'Comment is required.']);
    exit;
}

if (strlen($comment) > 255) {
    echo json_encode(['success' => false, 'error' => 'Comment must be 255 characters or less.']);
    exit;
}

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // First, verify that the order exists, is delivered/completed, and belongs to this consumer
    $verifyStmt = $pdo->prepare("SELECT status, consumer_id, shop_id FROM orders WHERE order_id = ?");
    $verifyStmt->execute([$order_id]);
    $orderData = $verifyStmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$orderData) {
        echo json_encode(['success' => false, 'error' => 'Order not found.']);
        exit;
    }
    
    // Verify order belongs to this consumer
    if ($orderData['consumer_id'] != $consumer_id) {
        echo json_encode(['success' => false, 'error' => 'Order does not belong to this consumer.']);
        exit;
    }
    
    // Verify order belongs to this shop
    if ($orderData['shop_id'] != $shop_id) {
        echo json_encode(['success' => false, 'error' => 'Order does not belong to this shop.']);
        exit;
    }
    
    // Only allow rating for delivered/completed orders
    $orderStatus = strtolower(trim($orderData['status']));
    if ($orderStatus !== 'completed' && $orderStatus !== 'delivered') {
        echo json_encode(['success' => false, 'error' => 'You can only rate orders that have been delivered. Current order status: ' . $orderData['status']]);
        exit;
    }
    
    // Check if rating already exists for this order
    $checkStmt = $pdo->prepare("SELECT rating_id FROM shop_ratings WHERE order_id = ? AND consumer_id = ? AND shop_id = ?");
    $checkStmt->execute([$order_id, $consumer_id, $shop_id]);
    $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);
    
    // Process photo if provided
    $photoBinary = null;
    if ($photo) {
        // Remove data URL prefix if present (e.g., "data:image/jpeg;base64,")
        if (strpos($photo, ',') !== false) {
            $photo = explode(',', $photo, 2)[1];
        }
        $photoBinary = base64_decode($photo, true);
        if ($photoBinary === false) {
            echo json_encode(['success' => false, 'error' => 'Invalid photo data.']);
            exit;
        }
    }
    
    if ($existing) {
                // Update existing rating
        if ($photoBinary !== null) {
            $stmt = $pdo->prepare("UPDATE shop_ratings SET rating = ?, comment = ?, photo = ?, created_at = NOW() WHERE rating_id = ?");
            $stmt->bindParam(1, $rating, PDO::PARAM_INT);
            $stmt->bindParam(2, $comment, PDO::PARAM_STR);
            $stmt->bindParam(3, $photoBinary, PDO::PARAM_LOB);
            $stmt->bindParam(4, $existing['rating_id'], PDO::PARAM_INT);
            $stmt->execute();
        } else {
            // Update without changing photo
            $stmt = $pdo->prepare("UPDATE shop_ratings SET rating = ?, comment = ?, created_at = NOW() WHERE rating_id = ?");
            $stmt->execute([$rating, $comment, $existing['rating_id']]);
        }
        echo json_encode(['success' => true, 'message' => 'Rating updated successfully.', 'rating_id' => $existing['rating_id']]);
    } else {
        // Insert new rating
        // Note: photo is NOT NULL in the table, so we need to provide a value
        // If no photo provided, we'll use an empty blob
        if ($photoBinary === null) {
            $photoBinary = ''; // Empty blob for NOT NULL constraint
        }
        
        $stmt = $pdo->prepare("INSERT INTO shop_ratings (order_id, shop_id, consumer_id, rating, comment, photo, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())");
        $stmt->bindParam(1, $order_id, PDO::PARAM_INT);
        $stmt->bindParam(2, $shop_id, PDO::PARAM_INT);
        $stmt->bindParam(3, $consumer_id, PDO::PARAM_INT);
        $stmt->bindParam(4, $rating, PDO::PARAM_INT);
        $stmt->bindParam(5, $comment, PDO::PARAM_STR);
        $stmt->bindParam(6, $photoBinary, PDO::PARAM_LOB);
        $stmt->execute();
        $rating_id = $pdo->lastInsertId();
        echo json_encode(['success' => true, 'message' => 'Rating submitted successfully.', 'rating_id' => $rating_id]);
    }
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

