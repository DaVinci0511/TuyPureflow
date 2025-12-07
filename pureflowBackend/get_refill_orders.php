<?php
header('Content-Type: application/json');
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : null;
$consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : null;

try {
    if (!$shop_id && !$consumer_id) {
        echo json_encode(['success' => false, 'error' => 'shop_id or consumer_id required']);
        exit;
    }

    $where = [];
    $params = [];
    if ($shop_id) { $where[] = 'r.shop_id = ?'; $params[] = $shop_id; }
    if ($consumer_id) { $where[] = 'r.consumer_id = ?'; $params[] = $consumer_id; }
    $whereSql = count($where) ? ('WHERE ' . implode(' AND ', $where)) : '';

    $sql = "SELECT r.refill_id, r.order_id, r.shop_id, r.consumer_id, r.container_id, r.quantity, r.price_per_refill, r.total_price, r.notes, r.created_at,
                   oi.price AS item_price, oi.quantity AS item_quantity,
                   o.status, o.created_at AS order_created
            FROM refill_orders r
            LEFT JOIN order_items oi ON oi.order_id = r.order_id
            LEFT JOIN orders o ON o.order_id = r.order_id
            $whereSql
            ORDER BY r.created_at DESC";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(['success' => true, 'refills' => $rows]);
} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>


