<?php

// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

try {
    require_once 'db.php';
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// Clear any unexpected output from db.php or includes
ob_clean();

function resolveContainerTypeId(PDO $pdo, $typeInput) {
    if ($typeInput === null || $typeInput === '' || $typeInput === 'null' || $typeInput === 'undefined') {
        return null;
    }

    // Convert to string first to handle numeric strings
    $typeInput = (string)$typeInput;

    if (is_numeric($typeInput)) {
        $typeId = (int)$typeInput;

        // Verify the type exists in database
        $verify = $pdo->prepare("SELECT container_type_id FROM container_type WHERE container_type_id = ? LIMIT 1");
        $verify->execute([$typeId]);
        if ($verify->fetch()) {
            return $typeId;
        }

        return null; // Type ID doesn't exist
    }

    $normalized = trim($typeInput);
    if ($normalized === '') {
        return null;
    }

    $lookup = $pdo->prepare("SELECT container_type_id FROM container_type WHERE LOWER(type) = LOWER(?) LIMIT 1");
    $lookup->execute([$normalized]);
    if ($row = $lookup->fetch()) {
        return (int)$row['container_type_id'];
    }

    // Don't auto-create types - return null if not found
    return null;
}

function decodeImagePayload(?string $base64) {
    if (!$base64) {
        return [null, null];
    }
    if (strpos($base64, ',') !== false) {
        $base64 = explode(',', $base64, 2)[1];
    }
    $binary = base64_decode($base64, true);
    if ($binary === false) {
        return [null, null];
    }
    $filename = 'uploads/container_' . time() . '_' . bin2hex(random_bytes(4)) . '.jpg';
    $fullPath = __DIR__ . '/' . $filename;
    if (!is_dir(dirname($fullPath))) {
        mkdir(dirname($fullPath), 0777, true);
    }
    file_put_contents($fullPath, $binary);
    return [$filename, $binary];
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'POST') {
    try {
        $rawInput = file_get_contents('php://input');

        if (empty($rawInput)) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Empty request body']);
            exit;
        }

        $data = json_decode($rawInput, true);

    if (!is_array($data)) {
            $jsonError = json_last_error_msg();
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Invalid JSON payload: ' . $jsonError]);
        exit;
    }

    // handle delete
    if (($data['action'] ?? '') === 'delete') {
        $containerId = $data['container_id'] ?? null;

        if (!$containerId) {
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'container_id is required for delete']);
                exit;
            }

            try {
                $stmt = $pdo->prepare("DELETE FROM container WHERE container_id = ?");
                $stmt->execute([$containerId]);
                ob_end_clean();
                echo json_encode(['success' => $stmt->rowCount() > 0]);
            } catch (PDOException $e) {
                error_log("Container delete error: " . $e->getMessage());
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'Failed to delete container: ' . $e->getMessage()]);
            }

            exit;
        }

        // Extract fields exactly as sent from JavaScript
        $shopId = isset($data['shop_id']) ? (int)$data['shop_id'] : null;
        $name = trim($data['container_name'] ?? $data['Container_Name'] ?? $data['name'] ?? '');

        // Handle price - convert to float and validate
        $priceWithContainer = null;
        if (isset($data['price_with_container']) && $data['price_with_container'] !== '' && $data['price_with_container'] !== null) {
            $priceWithContainer = filter_var($data['price_with_container'], FILTER_VALIDATE_FLOAT);
            if ($priceWithContainer === false) {
                $priceWithContainer = null;
            }
        }

        // Handle refill price - optional
        $priceRefill = null;
        if (isset($data['price_refill']) && $data['price_refill'] !== '' && $data['price_refill'] !== null) {
            $priceRefill = filter_var($data['price_refill'], FILTER_VALIDATE_FLOAT);
            if ($priceRefill === false) {
                $priceRefill = null;
            }
        }

        // Handle container_type_id - must be numeric
        $typeInput = null;
        if (isset($data['container_type_id'])) {
            // Check if it's not null, not empty string, and not the string 'null' or 'undefined'
            $typeValue = $data['container_type_id'];
            if ($typeValue !== null && $typeValue !== '' && $typeValue !== 'null' && $typeValue !== 'undefined') {
                $typeInput = $typeValue;
            }
        }
        // Fallback to container_type if container_type_id not available
        if ($typeInput === null && isset($data['container_type'])) {
            $typeValue = $data['container_type'];
            if ($typeValue !== null && $typeValue !== '' && $typeValue !== 'null' && $typeValue !== 'undefined') {
                $typeInput = $typeValue;
            }
        }

        // Validate required fields with specific error messages
        if (!$shopId || $shopId <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Missing or invalid shop_id. Please ensure you are logged in.']);
            exit;
        }

        if ($name === '') {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Container name is required. Please enter a container name.']);
        exit;
    }

        if ($priceWithContainer === null || $priceWithContainer === false || $priceWithContainer <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Valid price is required. Please enter a price greater than 0.']);
            exit;
        }

        if ($typeInput === null || $typeInput === '' || $typeInput === 0 || $typeInput === '0') {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Container type is required. Please select a container type from the list.']);
        exit;
    }

    $typeId = resolveContainerTypeId($pdo, $typeInput);

        if (!$typeId || $typeId <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Invalid container type selected. Please select a valid container type from the list.']);
        exit;
    }

    [$imagePath, $imageBlob] = decodeImagePayload($data['image_base64'] ?? $data['image'] ?? null);

        try {
            // Extract and validate numeric fields from data
            $stockQuantity = isset($data['stock_quantity']) ? (int)$data['stock_quantity'] : 0;
            $damagedContainer = isset($data['damaged_container']) ? (int)$data['damaged_container'] : (isset($data['damaged_quantity']) ? (int)$data['damaged_quantity'] : 0);
            $missingContainer = isset($data['missing_container']) ? (int)$data['missing_container'] : 0;

    $stmt = $pdo->prepare("INSERT INTO container (shop_id, container_name, container_type_id, price_with_container, price_refill, stock_quantity, damaged_container, missing_container, container_image, image_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmt->bindValue(1, $shopId, PDO::PARAM_INT);
    $stmt->bindValue(2, $name);
    $stmt->bindValue(3, $typeId, PDO::PARAM_INT);
            $stmt->bindValue(4, (float)$priceWithContainer);
            $stmt->bindValue(5, $priceRefill !== null ? (float)$priceRefill : null);
            $stmt->bindValue(6, $stockQuantity, PDO::PARAM_INT);
            $stmt->bindValue(7, $damagedContainer, PDO::PARAM_INT);
            $stmt->bindValue(8, $missingContainer, PDO::PARAM_INT);
    $stmt->bindValue(9, $imageBlob, $imageBlob === null ? PDO::PARAM_NULL : PDO::PARAM_LOB);
    $stmt->bindValue(10, $imagePath);

    $stmt->execute();

            ob_end_clean();
    echo json_encode(['success' => true, 'container_id' => (int)$pdo->lastInsertId(), 'image_path' => $imagePath]);

        } catch (PDOException $e) {
            error_log("Container insert error: " . $e->getMessage());
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Database error: Failed to add container. ' . $e->getMessage()]);
        } catch (Exception $e) {
            error_log("Container insert general error: " . $e->getMessage());
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Error: Failed to add container. ' . $e->getMessage()]);
        }

    } catch (Exception $e) {
        error_log("POST handler general error: " . $e->getMessage());
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Request error: ' . $e->getMessage()]);
    }

    exit;
}

if ($method === 'GET') {
    $shopId = isset($_GET['shop_id']) ? (int)$_GET['shop_id'] : null;

    if (!$shopId || $shopId <= 0) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Missing or invalid shop_id parameter']);
        exit;
    }

    try {
    $stmt = $pdo->prepare("SELECT c.container_id, c.shop_id, c.container_name, c.container_type_id, ct.type AS container_type, c.price_with_container, c.price_refill, c.stock_quantity, c.damaged_container, c.missing_container, c.image_path, c.container_image FROM container c LEFT JOIN container_type ct ON ct.container_type_id = c.container_type_id WHERE c.shop_id = ?");
    $stmt->execute([$shopId]);
    $containers = $stmt->fetchAll();

    foreach ($containers as &$c) {
        if ($c['container_image'] !== null) {
            $c['image_base64'] = base64_encode($c['container_image']);
        }
        unset($c['container_image']);
    }

        ob_end_clean();
    echo json_encode(['success' => true, 'containers' => $containers]);

    } catch (PDOException $e) {
        error_log("Container fetch error: " . $e->getMessage());
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to load containers: ' . $e->getMessage()]);
    } catch (Exception $e) {
        error_log("Container fetch general error: " . $e->getMessage());
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to load containers: ' . $e->getMessage()]);
    }

    exit;
}

if ($method === 'PUT') {
    try {
        $rawInput = file_get_contents('php://input');

        if (empty($rawInput)) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Empty request body']);
            exit;
        }

        $data = json_decode($rawInput, true);

    if (!is_array($data) || empty($data['container_id'])) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'container_id is required.']);
        exit;
    }

    $containerId = (int)$data['container_id'];
    $name = $data['container_name'] ?? $data['name'] ?? null;
    $typeInput = $data['container_type_id'] ?? $data['container_type'] ?? null;
    $priceWithContainer = $data['price_with_container'] ?? $data['price'] ?? null;
    $priceRefill = $data['price_refill'] ?? $data['Refill_Price'] ?? null;
    $typeId = $typeInput !== null ? resolveContainerTypeId($pdo, $typeInput) : null;

    [$imagePath, $imageBlob] = decodeImagePayload($data['image_base64'] ?? null);

    $fields = [];
    $params = [];

    if ($name !== null) { $fields[] = 'container_name = ?'; $params[] = $name; }
    if ($typeId !== null) { $fields[] = 'container_type_id = ?'; $params[] = $typeId; }
    if ($priceWithContainer !== null) { $fields[] = 'price_with_container = ?'; $params[] = $priceWithContainer; }
    if ($priceRefill !== null) { $fields[] = 'price_refill = ?'; $params[] = $priceRefill; }
    if (isset($data['stock_quantity'])) { $fields[] = 'stock_quantity = ?'; $params[] = (int)$data['stock_quantity']; }
    if (isset($data['damaged_container']) || isset($data['damaged_quantity'])) { $fields[] = 'damaged_container = ?'; $params[] = (int)($data['damaged_container'] ?? $data['damaged_quantity']); }
    if (isset($data['missing_container'])) { $fields[] = 'missing_container = ?'; $params[] = (int)$data['missing_container']; }
    if ($imagePath !== null) { $fields[] = 'image_path = ?'; $params[] = $imagePath; }
    if ($imageBlob !== null) { $fields[] = 'container_image = ?'; $params[] = $imageBlob; }

    if (empty($fields)) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Nothing to update.']);
        exit;
    }

        try {
    $params[] = $containerId;
    $sql = 'UPDATE container SET ' . implode(', ', $fields) . ' WHERE container_id = ?';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

            ob_end_clean();
    echo json_encode(['success' => true, 'updated' => $stmt->rowCount() > 0]);

        } catch (PDOException $e) {
            error_log("Container update error: " . $e->getMessage());
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Failed to update container: ' . $e->getMessage()]);
        } catch (Exception $e) {
            error_log("Container update general error: " . $e->getMessage());
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Failed to update container: ' . $e->getMessage()]);
        }

    } catch (Exception $e) {
        error_log("PUT handler general error: " . $e->getMessage());
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Request error: ' . $e->getMessage()]);
    }

    exit;
}

ob_end_clean();
echo json_encode(['success' => false, 'error' => 'Invalid request method.']);
