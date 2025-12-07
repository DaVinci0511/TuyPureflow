<?php
/**
 * Diagnostic script to check for invalid or unexpected ratings
 * This helps identify if there are ratings that shouldn't exist
 */
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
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
    
    // Check for ratings on orders that aren't completed/delivered
    $stmt = $pdo->prepare('
        SELECT sr.rating_id, sr.order_id, sr.consumer_id, sr.shop_id, sr.rating, sr.created_at, o.status
        FROM shop_ratings sr
        JOIN orders o ON sr.order_id = o.order_id
        WHERE o.status NOT IN ("Completed", "Delivered")
    ');
    $stmt->execute();
    $invalidRatings = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Check for ratings that might be duplicates
    $stmt2 = $pdo->prepare('
        SELECT order_id, consumer_id, shop_id, COUNT(*) as count
        FROM shop_ratings
        GROUP BY order_id, consumer_id, shop_id
        HAVING count > 1
    ');
    $stmt2->execute();
    $duplicateRatings = $stmt2->fetchAll(PDO::FETCH_ASSOC);
    
    // Check for all ratings
    $stmt3 = $pdo->prepare('
        SELECT sr.*, o.status as order_status
        FROM shop_ratings sr
        LEFT JOIN orders o ON sr.order_id = o.order_id
        ORDER BY sr.created_at DESC
        LIMIT 50
    ');
    $stmt3->execute();
    $allRatings = $stmt3->fetchAll(PDO::FETCH_ASSOC);
    
    echo json_encode([
        'success' => true,
        'invalid_ratings_count' => count($invalidRatings),
        'invalid_ratings' => $invalidRatings,
        'duplicate_ratings_count' => count($duplicateRatings),
        'duplicate_ratings' => $duplicateRatings,
        'recent_ratings' => $allRatings,
        'message' => 'Rating check completed. Invalid ratings are ratings on non-delivered orders.'
    ]);
    
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
}
?>

