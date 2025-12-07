<?php
header('Content-Type: application/json');
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

// Adjust these credentials for your environment
$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Prefer plural table name; fallback to singular if missing
$ONSITE_TABLE_PRIMARY = 'onsite_orders';
$ONSITE_TABLE_FALLBACK = 'onsite_order';

function table_exists($pdo, $table) {
    try {
        $stmt = $pdo->query("SELECT 1 FROM `" . str_replace('`','',$table) . "` LIMIT 1");
        $stmt->fetch();
        return true;
    } catch (Throwable $e) {
        return false;
    }
}

function resolve_table($pdo, $primary, $fallback) {
    if (table_exists($pdo, $primary)) return $primary;
    if (table_exists($pdo, $fallback)) return $fallback;
    // If neither exists, still return primary so errors are clearer
    return $primary;
}

// Helper: read JSON body safely
function read_json_body() {
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

// GET: list onsite orders for a shop
if ($method === 'GET') {
    $shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 0;
    if ($shop_id <= 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid shop_id']);
        exit;
    }

    try {
        $table = resolve_table($pdo, $ONSITE_TABLE_PRIMARY, $ONSITE_TABLE_FALLBACK);
        $stmt = $pdo->prepare("SELECT * FROM `{$table}` WHERE shop_id = ? ORDER BY onsite_order_id DESC");
        $stmt->execute([$shop_id]);
        $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode(['success' => true, 'orders' => $orders]);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Failed to fetch onsite orders: ' . $e->getMessage()]);
    }
    exit;
}

// POST: create new onsite order and decrement stock atomically
if ($method === 'POST') {
    $data = read_json_body();

    $shop_id = isset($data['shop_id']) ? intval($data['shop_id']) : 0;
    $container_id = isset($data['container_id']) ? intval($data['container_id']) : 0;
    $quantity = isset($data['quantity']) ? intval($data['quantity']) : 0;
    $price = isset($data['price']) ? (float)$data['price'] : 0.0;
    $total_amount = isset($data['total_amount']) ? (float)$data['total_amount'] : ($price * $quantity);
    $order_date = isset($data['order_date']) ? $data['order_date'] : null; // optional; if not provided use NOW()
    $purchase_type = isset($data['purchase_type']) ? strtolower(trim($data['purchase_type'])) : 'with_container'; // 'with_container' or 'refill'

    if ($shop_id <= 0 || $container_id <= 0 || $quantity <= 0 || $price < 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid fields.']);
        exit;
    }

    try {
        $pdo->beginTransaction();

        // Only check and decrement stock for 'with_container' orders, not for 'refill' orders
        // Refills don't consume inventory since the customer already has the container
        $isRefill = ($purchase_type === 'refill' || $purchase_type === 'refill_only' || $purchase_type === 'refill only');
        
        if (!$isRefill) {
            // Ensure enough stock (only for 'with_container' orders)
            $check = $pdo->prepare("SELECT stock_quantity FROM container WHERE container_id = ? FOR UPDATE");
            $check->execute([$container_id]);
            $row = $check->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                $pdo->rollBack();
                echo json_encode(['success' => false, 'error' => 'Container not found.']);
                exit;
            }
            $current_stock = (int)$row['stock_quantity'];
            if ($current_stock < $quantity) {
                $pdo->rollBack();
                echo json_encode(['success' => false, 'error' => 'Not enough stock. Available: ' . $current_stock]);
                exit;
            }
        }

        // Insert onsite order (try primary table, fallback if missing)
        $table = resolve_table($pdo, $ONSITE_TABLE_PRIMARY, $ONSITE_TABLE_FALLBACK);
        $sqlWithDate = "INSERT INTO `{$table}` (shop_id, container_id, quantity, price, total_amount, order_date) VALUES (?, ?, ?, ?, ?, ?)";
        $sqlAutoDate = "INSERT INTO `{$table}` (shop_id, container_id, quantity, price, total_amount, order_date) VALUES (?, ?, ?, ?, ?, NOW())";
        try {
            if ($order_date) {
                $insert = $pdo->prepare($sqlWithDate);
                $insert->execute([$shop_id, $container_id, $quantity, $price, $total_amount, $order_date]);
            } else {
                $insert = $pdo->prepare($sqlAutoDate);
                $insert->execute([$shop_id, $container_id, $quantity, $price, $total_amount]);
            }
        } catch (PDOException $e) {
            // If table not found (1146), try the alternate table name once
            if (strpos($e->getMessage(), '1146') !== false) {
                $alt = ($table === $ONSITE_TABLE_PRIMARY) ? $ONSITE_TABLE_FALLBACK : $ONSITE_TABLE_PRIMARY;
                if ($order_date) {
                    $insert = $pdo->prepare("INSERT INTO `{$alt}` (shop_id, container_id, quantity, price, total_amount, order_date) VALUES (?, ?, ?, ?, ?, ?)");
                    $insert->execute([$shop_id, $container_id, $quantity, $price, $total_amount, $order_date]);
                } else {
                    $insert = $pdo->prepare("INSERT INTO `{$alt}` (shop_id, container_id, quantity, price, total_amount, order_date) VALUES (?, ?, ?, ?, ?, NOW())");
                    $insert->execute([$shop_id, $container_id, $quantity, $price, $total_amount]);
                }
            } else {
                throw $e;
            }
        }
        $onsite_order_id = (int)$pdo->lastInsertId();

        // Only decrement stock for 'with_container' orders, not for 'refill' orders
        // Refills don't consume inventory since the customer already has the container
        if (!$isRefill) {
            $upd = $pdo->prepare("UPDATE container SET stock_quantity = stock_quantity - ? WHERE container_id = ?");
            $upd->execute([$quantity, $container_id]);
        }

        $pdo->commit();
        echo json_encode(['success' => true, 'onsite_order_id' => $onsite_order_id]);
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Failed to create onsite order: ' . $e->getMessage()]);
    }
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);
?>


