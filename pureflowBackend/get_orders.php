    <?php

    // Start output buffering to catch any unexpected output
    ob_start();

    error_reporting(E_ALL);
    ini_set('display_errors', 0);
    ini_set('log_errors', 1);

    // CORS and JSON headers
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');

    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        ob_end_clean();
        http_response_code(204);
        exit(0);
    }

    $consumer_id = $_GET['consumer_id'] ?? null;
    $shop_id = $_GET['shop_id'] ?? null;
    $filter_year = isset($_GET['filter_year']) ? intval($_GET['filter_year']) : null;
    $filter_month = isset($_GET['filter_month']) ? intval($_GET['filter_month']) : null;
    $filter_status = isset($_GET['filter_status']) ? $_GET['filter_status'] : null;

    if (!$consumer_id && !$shop_id) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing consumer_id or shop_id'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Validate year and month if provided
    if ($filter_year !== null && ($filter_year < 2000 || $filter_year > 2100)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Invalid filter_year'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($filter_month !== null && ($filter_month < 1 || $filter_month > 12)) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Invalid filter_month'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Require db.php - if it fails, it will exit with its own error response
    // We need to check if $pdo exists after requiring
    require_once 'db.php';
    
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in get_orders: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
    
    // Check if $pdo was created successfully
    if (!isset($pdo) || !$pdo) {
        ob_end_clean();
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database connection failed: PDO not initialized'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {

        if ($consumer_id) {
            // Fetch orders for consumer
            // First, let's check if the consumer exists
            $stmtCheck = $pdo->prepare('SELECT consumer_id FROM consumer WHERE consumer_id = ?');
            $stmtCheck->execute([$consumer_id]);
            if (!$stmtCheck->fetch()) {
                ob_end_clean();
                echo json_encode(['success' => false, 'message' => 'Consumer not found'], JSON_UNESCAPED_UNICODE);
                exit;
            }

            // Fetch all orders for the consumer with formatted timestamps
            // Join with address table to get address details (address columns removed from orders table)
            $stmt = $pdo->prepare('
                SELECT 
                    o.*, 
                    DATE_FORMAT(o.order_date, "%Y-%m-%d %H:%i:%s") as order_date_formatted,
                    a.name AS address_name,
                    a.contact_number AS address_contact,
                    CONCAT_WS(", ", a.street, a.barangay, a.city, a.region, a.zip_code) AS delivery_address,
                    CONCAT(a.latitude, ", ", a.longitude) AS delivery_map,
                    a.street AS address_street,
                    a.barangay AS address_barangay,
                    a.city AS address_city,
                    a.region AS address_region,
                    a.zip_code AS address_zip_code,
                    a.latitude AS address_latitude,
                    a.longitude AS address_longitude
                FROM orders o
                LEFT JOIN address a ON o.address_id = a.address_id AND a.consumer_id = o.consumer_id
                WHERE o.consumer_id = ?
                ORDER BY o.order_id DESC
            ');
            $stmt->execute([$consumer_id]);
            $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

            // Debug: Log the number of orders found
            error_log("Found " . count($orders) . " orders for consumer_id: " . $consumer_id);
        } else {
            // Fetch orders for shop (distributor)
            // First, let's check if the shop exists
            $stmtCheck = $pdo->prepare('SELECT shop_id FROM shop WHERE shop_id = ?');
            $stmtCheck->execute([$shop_id]);
            if (!$stmtCheck->fetch()) {
                ob_end_clean();
                echo json_encode(['success' => false, 'message' => 'Shop not found'], JSON_UNESCAPED_UNICODE);
                exit;
            }

            // Fetch all orders for the shop with formatted timestamps and scheduled order info
            // Join with address table to get address details (address columns removed from orders table)
            // Build WHERE clause with optional date filtering
            $whereConditions = ["o.shop_id = ?"];
            $params = [$shop_id];
            
            // Get filter_status from query parameters to determine filtering logic
            $requestedStatus = isset($_GET['filter_status']) ? $_GET['filter_status'] : null;
            
            // For active statuses (Pending, Processing, Out for Delivery), show ALL orders with that status
            // Fetch all orders regardless of date - first come, first serve
            $activeStatuses = ['Pending', 'Processing', 'Out for Delivery'];
            if ($requestedStatus && in_array($requestedStatus, $activeStatuses)) {
                // Show ALL orders with this status (no date restriction)
                $whereConditions[] = "o.status = ?";
                $params[] = $requestedStatus;
            }
            // Apply specific date filter for completed orders (fastest option)
            else if ($filter_status === 'Completed' && isset($_GET['filter_date']) && !empty($_GET['filter_date'])) {
                $filter_date = $_GET['filter_date'];
                // Validate date format (YYYY-MM-DD)
                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $filter_date)) {
                    // Filter completed orders by specific date - fastest filtering
                    $whereConditions[] = "o.status = 'Completed'";
                    $whereConditions[] = "DATE(o.order_date) = ?";
                    $params[] = $filter_date;
                } else {
                    // Invalid date format, just filter by status
                    $whereConditions[] = "o.status = 'Completed'";
                }
            }
            // Apply year/month filter for completed orders if provided
            else if ($filter_status === 'Completed' && $filter_year !== null && $filter_month !== null) {
                // Filter completed orders by year and month using order_date
                $whereConditions[] = "o.status = 'Completed'";
                $whereConditions[] = "YEAR(o.order_date) = ?";
                $whereConditions[] = "MONTH(o.order_date) = ?";
                $params[] = $filter_year;
                $params[] = $filter_month;
            } elseif ($filter_status === 'Completed' && ($filter_year !== null || $filter_month !== null)) {
                // If only year or only month is provided, still filter completed orders
                $whereConditions[] = "o.status = 'Completed'";
                if ($filter_year !== null) {
                    $whereConditions[] = "YEAR(o.order_date) = ?";
                    $params[] = $filter_year;
                }
                if ($filter_month !== null) {
                    $whereConditions[] = "MONTH(o.order_date) = ?";
                    $params[] = $filter_month;
                }
            }
            // If filter_status is Completed but no date/year/month filters, show recent completed orders
            else if ($filter_status === 'Completed') {
                $whereConditions[] = "o.status = 'Completed'";
                // Limit to last 30 days for performance if no date filter is selected
                $whereConditions[] = "o.order_date >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
            }
            
            $whereClause = implode(' AND ', $whereConditions);
            
            // Add LIMIT for active statuses to improve performance
            $limitClause = '';
            if ($requestedStatus && in_array($requestedStatus, $activeStatuses)) {
                $limitClause = 'LIMIT 500'; // Limit to 500 orders for active statuses (should be plenty for all pending/processing/delivery orders)
            }
            
            // Debug: Log the query parameters
            error_log("Get orders query - shop_id: $shop_id, whereClause: $whereClause, params: " . json_encode($params));
            
            // Determine sorting order based on filter status
            // For active statuses (Pending, Processing, Out for Delivery, Scheduled), show oldest first (first come, first serve)
            // For Completed orders, keep existing sorting (scheduled first, then by date)
            $orderByClause = '';
            if ($requestedStatus && in_array($requestedStatus, $activeStatuses)) {
                // For active statuses: oldest orders first (order_date ASC, then order_id ASC) - first come, first serve
                $orderByClause = "ORDER BY o.order_date ASC, o.order_id ASC";
            } else {
                // For other statuses (Completed, Cancelled, etc.): keep existing sorting
                // Scheduled orders first, then by date
                $orderByClause = "ORDER BY 
                    CASE WHEN o.is_scheduled = 1 THEN 0 ELSE 1 END,
                    o.order_date DESC,
                    o.order_id DESC";
            }
            
            $stmt = $pdo->prepare("
                SELECT 
                    o.*, 
                    COALESCE(o.is_scheduled, 0) as is_scheduled,
                    c.full_name as consumer_name, 
                    DATE_FORMAT(o.order_date, '%Y-%m-%d %H:%i:%s') as order_date_formatted,
                    DATE_FORMAT(o.scheduled_date, '%Y-%m-%d') as scheduled_date_formatted,
                    DATE_FORMAT(o.scheduled_time, '%H:%i') as scheduled_time_formatted,
                    DATE_FORMAT(o.next_scheduled_date, '%Y-%m-%d') as next_scheduled_date_formatted,
                    DATE_FORMAT(o.order_date, '%Y-%m-%d %H:%i:%s') as completed_date_formatted,
                    o.recurrence_type,
                    a.name AS address_name,
                    a.contact_number AS address_contact,
                    CONCAT_WS(', ', a.street, a.barangay, a.city, a.region, a.zip_code) AS delivery_address,
                    CONCAT(a.latitude, ', ', a.longitude) AS delivery_map,
                    a.street AS address_street,
                    a.barangay AS address_barangay,
                    a.city AS address_city,
                    a.region AS address_region,
                    a.zip_code AS address_zip_code,
                    a.latitude AS address_latitude,
                    a.longitude AS address_longitude
                FROM orders o 
                JOIN consumer c ON o.consumer_id = c.consumer_id
                LEFT JOIN address a ON o.address_id = a.address_id AND a.consumer_id = o.consumer_id
                WHERE $whereClause
                $orderByClause
                $limitClause
            ");
            $stmt->execute($params);
            $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

            // Debug: Log the number of orders found
            error_log("Found " . count($orders) . " orders for shop_id: " . $shop_id);
        }

        foreach ($orders as &$order) {
            // Fetch items for each order 
            $stmtItems = $pdo->prepare('
                SELECT c.container_name AS item_name, oi.quantity, oi.price, oi.purchase_type
                FROM order_items oi
                JOIN container c ON oi.container_id = c.container_id
                WHERE oi.order_id = ?
            ');
            $stmtItems->execute([$order['order_id']]);
            $order['items'] = $stmtItems->fetchAll(PDO::FETCH_ASSOC);
            
            // Check if order has been rated - only if order is delivered/completed AND rating exists
            $currentConsumerId = $consumer_id ?? $order['consumer_id'] ?? null;
            $orderStatus = strtolower(trim($order['status'] ?? ''));
            $isDelivered = ($orderStatus === 'completed' || $orderStatus === 'delivered');
            
            // Initialize rating fields with default values
            $order['has_rating'] = false;
            $order['rating_id'] = null;
            $order['rating_value'] = null;
            
            // Only check for ratings if order is delivered/completed
            if ($currentConsumerId && $isDelivered) {
                $stmtRating = $pdo->prepare('
                    SELECT rating_id, rating 
                    FROM shop_ratings 
                    WHERE order_id = ? AND consumer_id = ? AND rating IS NOT NULL AND rating > 0
                    LIMIT 1
                ');
                $stmtRating->execute([$order['order_id'], $currentConsumerId]);
                $ratingData = $stmtRating->fetch(PDO::FETCH_ASSOC);
                
                // Only mark as rated if there's a valid rating record with a rating value > 0
                if (!empty($ratingData) && isset($ratingData['rating']) && $ratingData['rating'] > 0) {
                    $order['has_rating'] = true;
                    $order['rating_id'] = $ratingData['rating_id'];
                    $order['rating_value'] = $ratingData['rating'];
                }
            }
            
            // Debug: Log items found for each order
            error_log("Order " . $order['order_id'] . " has " . count($order['items']) . " items");
        }

        ob_end_clean();
        echo json_encode(['success' => true, 'orders' => $orders], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    } catch (PDOException $e) {
        error_log("Get orders PDO error: " . $e->getMessage());
        error_log("Error trace: " . $e->getTraceAsString());
        ob_end_clean();
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Database error: ' . $e->getMessage(),
            'error_code' => $e->getCode(),
            'file' => basename($e->getFile()),
            'line' => $e->getLine()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    } catch (Exception $e) {
        error_log("Get orders error: " . $e->getMessage());
        error_log("Error trace: " . $e->getTraceAsString());
        ob_end_clean();
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Error: ' . $e->getMessage(),
            'file' => basename($e->getFile()),
            'line' => $e->getLine()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    ?>
