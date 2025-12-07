<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : null;
    
    if (!$shop_id) {
        echo json_encode(['success' => false, 'error' => 'Missing shop_id parameter.']);
        exit;
    }
    
    $host = '127.0.0.1';
    $dbname = 'tuypureflow';
    $username = 'root';
    $password = '';
    
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        
        // Get average rating and total count
        $stmt = $pdo->prepare("
            SELECT 
                AVG(rating) as average_rating,
                COUNT(*) as total_ratings
            FROM shop_ratings 
            WHERE shop_id = ?
        ");
        $stmt->execute([$shop_id]);
        $result = $stmt->fetch(PDO::FETCH_ASSOC);
        
        $average_rating = $result['average_rating'] ? round(floatval($result['average_rating']), 2) : 0;
        $total_ratings = intval($result['total_ratings']);
        
        // Get rating distribution (how many 1-star, 2-star, etc.)
        $distStmt = $pdo->prepare("
            SELECT rating, COUNT(*) as count
            FROM shop_ratings
            WHERE shop_id = ?
            GROUP BY rating
            ORDER BY rating DESC
        ");
        $distStmt->execute([$shop_id]);
        $distribution = [];
        while ($row = $distStmt->fetch(PDO::FETCH_ASSOC)) {
            $distribution[$row['rating']] = intval($row['count']);
        }
        
        echo json_encode([
            'success' => true,
            'shop_id' => $shop_id,
            'average_rating' => $average_rating,
            'total_ratings' => $total_ratings,
            'distribution' => $distribution
        ]);
    } catch(PDOException $e) {
        error_log('Failed to get shop rating: ' . $e->getMessage());
        echo json_encode(['success' => false, 'error' => 'Failed to get shop rating: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method.']);
}
?>

