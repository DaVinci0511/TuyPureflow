<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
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

// Handle OPTIONS request for CORS
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// GET: Retrieve all cart items for a consumer
if ($method === 'GET') {
    $consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;
    
    if ($consumer_id <= 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid consumer_id']);
        exit;
    }
    
    try {
        // Join with container and shop tables to get all necessary data
        $stmt = $pdo->prepare("SELECT 
            c.cart_id,
            c.consumer_id,
            c.shop_id,
            c.container_id,
            c.product_name,
            c.type,
            c.qty,
            c.price,
            cont.container_name,
            cont.price_with_container,
            cont.price_refill,
            cont.stock_quantity,
            cont.image_path,
            cont.container_image,
            ct.type AS container_type,
            s.name AS shop_name
        FROM cart c
        INNER JOIN container cont ON c.container_id = cont.container_id
        LEFT JOIN container_type ct ON cont.container_type_id = ct.container_type_id
        LEFT JOIN shop s ON c.shop_id = s.shop_id
        WHERE c.consumer_id = ?
        ORDER BY c.cart_id DESC");
        $stmt->execute([$consumer_id]);
        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Format items to match frontend structure
        $formattedItems = array_map(function($item) {
            $imageBase64 = null;
            if (!empty($item['container_image'])) {
                $imageBase64 = base64_encode($item['container_image']);
            }
            return [
                'container_id' => (int)$item['container_id'],
                'shop_id' => (int)$item['shop_id'],
                'quantity' => (int)$item['qty'],
                'price' => (float)$item['price'],
                'purchaseType' => $item['type'] === 'refill' || $item['type'] === 'refill only' ? 'Refill only' : 'With container',
                'shopName' => $item['shop_name'],
                'container_name' => $item['container_name'] ?: $item['product_name'],
                'container_type' => $item['container_type'],
                'image_path' => $item['image_path'],
                'stock_quantity' => (int)$item['stock_quantity'],
                'refill_price' => $item['price_refill'] !== null ? (float)$item['price_refill'] : null,
                'image_base64' => $imageBase64
            ];
        }, $items);
        
        echo json_encode(['success' => true, 'cartItems' => $formattedItems]);
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Failed to fetch cart items: ' . $e->getMessage()]);
    }
    exit;
}

// POST: Add item to cart or update quantity if exists
if ($method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $consumer_id = isset($data['consumer_id']) ? intval($data['consumer_id']) : 0;
    $container_id = isset($data['container_id']) ? intval($data['container_id']) : 0;
    $quantity = isset($data['quantity']) ? intval($data['quantity']) : 1;
    $price = isset($data['price']) ? floatval($data['price']) : 0;
    $purchase_type = isset($data['purchase_type']) ? $data['purchase_type'] : (isset($data['purchaseType']) ? $data['purchaseType'] : null);
    
    // Normalize purchase_type to match 'type' column
    if ($purchase_type) {
        $purchase_type = strtolower(trim($purchase_type));
        if ($purchase_type === 'refill only' || $purchase_type === 'refill_only' || $purchase_type === 'refill') {
            $purchase_type = 'refill';
        } else if ($purchase_type === 'with container' || $purchase_type === 'with_container') {
            $purchase_type = 'with_container';
        }
    } else {
        $purchase_type = 'with_container'; // default
    }
    
    if ($consumer_id <= 0 || $container_id <= 0 || $quantity <= 0 || $price <= 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid required fields']);
        exit;
    }
    
    try {
        $pdo->beginTransaction();
        
        // Get product info from container table
        $getContainer = $pdo->prepare("SELECT container_name, shop_id, price_with_container, price_refill FROM container WHERE container_id = ?");
        $getContainer->execute([$container_id]);
        $container = $getContainer->fetch(PDO::FETCH_ASSOC);
        if (!$container) {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'error' => 'Container not found']);
            exit;
        }
        $product_name = $container['container_name'] ?: 'Product';
        $shop_id = (int)$container['shop_id'];
        if ($price <= 0) {
            if ($purchase_type === 'refill') {
                $price = $container['price_refill'] ?? $container['price_with_container'] ?? 0;
            } else {
                $price = $container['price_with_container'] ?? $container['price_refill'] ?? 0;
            }
        }
        if ($price <= 0) {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'error' => 'Unable to determine price for container']);
            exit;
        }
        
        // Check if item already exists in cart
        $check = $pdo->prepare("SELECT cart_id, qty FROM cart WHERE consumer_id = ? AND container_id = ?");
        $check->execute([$consumer_id, $container_id]);
        $existing = $check->fetch(PDO::FETCH_ASSOC);
        
        if ($existing) {
            // Update quantity
            $newQuantity = $existing['qty'] + $quantity;
            $update = $pdo->prepare("UPDATE cart SET qty = ?, price = ?, type = ?, product_name = ? WHERE cart_id = ?");
            $update->execute([$newQuantity, $price, $purchase_type, $product_name, $existing['cart_id']]);
        } else {
            // Insert new item
            $insert = $pdo->prepare("INSERT INTO cart (consumer_id, shop_id, container_id, product_name, type, qty, price) VALUES (?, ?, ?, ?, ?, ?, ?)");
            $insert->execute([$consumer_id, $shop_id, $container_id, $product_name, $purchase_type, $quantity, $price]);
        }
        
        $pdo->commit();
        echo json_encode(['success' => true, 'message' => 'Item added to cart']);
    } catch(PDOException $e) {
        $pdo->rollBack();
        echo json_encode(['success' => false, 'error' => 'Failed to add item to cart: ' . $e->getMessage()]);
    }
    exit;
}

// PUT: Update cart item quantity
if ($method === 'PUT') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $consumer_id = isset($data['consumer_id']) ? intval($data['consumer_id']) : 0;
    $container_id = isset($data['container_id']) ? intval($data['container_id']) : 0;
    $quantity = isset($data['quantity']) ? intval($data['quantity']) : 0;
    
    if ($consumer_id <= 0 || $container_id <= 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid required fields']);
        exit;
    }
    
    try {
        if ($quantity <= 0) {
            // Delete item if quantity is 0 or less
            $delete = $pdo->prepare("DELETE FROM cart WHERE consumer_id = ? AND container_id = ?");
            $delete->execute([$consumer_id, $container_id]);
            echo json_encode(['success' => true, 'message' => 'Item removed from cart']);
        } else {
            // Update quantity
            $update = $pdo->prepare("UPDATE cart SET qty = ? WHERE consumer_id = ? AND container_id = ?");
            $update->execute([$quantity, $consumer_id, $container_id]);
            
            if ($update->rowCount() === 0) {
                echo json_encode(['success' => false, 'error' => 'Cart item not found']);
            } else {
                echo json_encode(['success' => true, 'message' => 'Cart item updated']);
            }
        }
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Failed to update cart item: ' . $e->getMessage()]);
    }
    exit;
}

// DELETE: Remove item from cart or clear entire cart
if ($method === 'DELETE') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $consumer_id = isset($data['consumer_id']) ? intval($data['consumer_id']) : 0;
    $container_id = isset($data['container_id']) ? intval($data['container_id']) : null;
    
    if ($consumer_id <= 0) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid consumer_id']);
        exit;
    }
    
    try {
        if ($container_id !== null && $container_id > 0) {
            // Delete specific item
            $delete = $pdo->prepare("DELETE FROM cart WHERE consumer_id = ? AND container_id = ?");
            $delete->execute([$consumer_id, $container_id]);
            echo json_encode(['success' => true, 'message' => 'Item removed from cart']);
        } else {
            // Clear entire cart
            $delete = $pdo->prepare("DELETE FROM cart WHERE consumer_id = ?");
            $delete->execute([$consumer_id]);
            echo json_encode(['success' => true, 'message' => 'Cart cleared']);
        }
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Failed to remove cart item: ' . $e->getMessage()]);
    }
    exit;
}

// Method not allowed
http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);
?>
