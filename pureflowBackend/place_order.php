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

// Address columns have been removed from orders table
// Address details are now stored only in the address table and referenced via address_id

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $consumer_id = $data['consumer_id'] ?? null;
    $shop_id = $data['shop_id'] ?? null;
    $container_id = $data['container_id'] ?? null;
    $quantity = $data['quantity'] ?? 1;
    $price = $data['price'] ?? 0;
    $total_price = $data['total_price'] ?? ($price * $quantity);
    
    // Get address_id from request (preferred method - references address table)
    $address_id = isset($data['address_id']) ? intval($data['address_id']) : null;
    
    // Fallback: Legacy address fields (for backward compatibility)
    $delivery_address = $data['delivery_address'] ?? '';
    $delivery_map = $data['delivery_map'] ?? '';
    $delivery_name = $data['address_name'] ?? $data['name'] ?? null;
    $delivery_contact = $data['address_contact_number'] ?? $data['contact_number'] ?? null;
    $delivery_street = $data['address_street'] ?? $data['street'] ?? null;
    $delivery_barangay = $data['address_barangay'] ?? $data['barangay'] ?? null;
    
    // Round coordinates to 7 decimal places (≈1.1cm precision) to avoid floating point precision issues
    $delivery_lat = isset($data['address_latitude']) ? round(floatval($data['address_latitude']), 7) : (isset($data['latitude']) ? round(floatval($data['latitude']), 7) : null);
    $delivery_lng = isset($data['address_longitude']) ? round(floatval($data['address_longitude']), 7) : (isset($data['longitude']) ? round(floatval($data['longitude']), 7) : null);
    
    // Optional purchase type hint
    $purchase_type_raw = $data['purchase_type'] ?? ($data['purchaseType'] ?? null);
    $purchase_type = $purchase_type_raw ? strtolower(trim($purchase_type_raw)) : null;
    // Scheduled order fields
    $is_scheduled = isset($data['is_scheduled']) ? (int)$data['is_scheduled'] : 0;
    $scheduled_date = $data['scheduled_date'] ?? null;
    $scheduled_time = $data['scheduled_time'] ?? null;
    $recurrence_type = $data['recurrence_type'] ?? null; // 'none', 'weekly', 'biweekly', 'monthly'
    $parent_order_id = $data['parent_order_id'] ?? null;
    if (!$consumer_id || !$shop_id || !$container_id || !$quantity) {
        echo json_encode(['success' => false, 'error' => 'Missing required fields.', 'received_data' => $data]);
        exit;
    }
    
    // Validate that we have address information (either address_id or address details)
    if (!$address_id && (!$delivery_street || !$delivery_barangay || $delivery_lat === null || $delivery_lng === null)) {
        echo json_encode(['success' => false, 'error' => 'Address information is required. Please provide address_id or complete address details.']);
        exit;
    }
    try {
        // Determine price info and ensure address
        $containerStmt = $pdo->prepare("SELECT shop_id, price_with_container, price_refill FROM container WHERE container_id = ? LIMIT 1");
        $containerStmt->execute([$container_id]);
        $containerRow = $containerStmt->fetch(PDO::FETCH_ASSOC);
        if (!$containerRow) {
            echo json_encode(['success' => false, 'error' => 'Container not found.']);
            exit;
        }
        $shop_id = (int)$containerRow['shop_id'];
        $isRefill = ($purchase_type === 'refill' || $purchase_type === 'refill only' || $purchase_type === 'refill_only');
        $defaultPrice = $isRefill
            ? ($containerRow['price_refill'] ?? $containerRow['price_with_container'])
            : ($containerRow['price_with_container'] ?? $containerRow['price_refill']);
        if ($price <= 0 && $defaultPrice !== null) {
            $price = (float)$defaultPrice;
            $total_price = $price * $quantity;
        }
        if ($price <= 0) {
            echo json_encode(['success' => false, 'error' => 'Unable to determine price.']);
            exit;
        }
        
        // Get address from address table if address_id is provided
        $addressData = null;
        if ($address_id && $address_id > 0) {
            $addrStmt = $pdo->prepare("SELECT * FROM address WHERE address_id = ? AND consumer_id = ? LIMIT 1");
            $addrStmt->execute([$address_id, $consumer_id]);
            $addressData = $addrStmt->fetch(PDO::FETCH_ASSOC);
            
            if ($addressData) {
                // Use address from address table
                $delivery_name = $addressData['name'] ?? null;
                $delivery_contact = $addressData['contact_number'] ?? null;
                $delivery_street = $addressData['street'] ?? null;
                $delivery_barangay = $addressData['barangay'] ?? null;
                $delivery_lat = $addressData['latitude'] ?? null;
                $delivery_lng = $addressData['longitude'] ?? null;
                
                // Build delivery_address and delivery_map from address table data
                $addrParts = array_filter([
                    $addressData['street'] ?? '',
                    $addressData['barangay'] ?? '',
                    $addressData['city'] ?? '',
                    $addressData['region'] ?? '',
                    $addressData['zip_code'] ?? ''
                ]);
                $delivery_address = implode(', ', $addrParts);
                
                if ($delivery_lat !== null && $delivery_lng !== null) {
                    $delivery_map = round($delivery_lat, 7) . ', ' . round($delivery_lng, 7);
                }
            } else {
                // Invalid address_id, reset it
                $address_id = null;
            }
        }
        
        // Get consumer's name and contact from consumer table if not provided
        if (!$delivery_name || !$delivery_contact) {
            $consumerStmt = $pdo->prepare("SELECT full_name, contact_number FROM consumer WHERE consumer_id = ? LIMIT 1");
            $consumerStmt->execute([$consumer_id]);
            $consumerData = $consumerStmt->fetch(PDO::FETCH_ASSOC);
            
            if ($consumerData) {
                if (!$delivery_name) $delivery_name = $consumerData['full_name'] ?? '';
                if (!$delivery_contact) $delivery_contact = $consumerData['contact_number'] ?? '';
            }
        }
        
        // Process delivery_map: ensure it contains coordinates in "latitude, longitude" format
        // Priority: 1) Use provided delivery_map if in correct format, 2) Build from coordinates, 3) Parse from delivery_map string
        // (Only process if we don't have address from address table)
        if (!$addressData && !$address_id) {
        
        // First, try to extract coordinates from delivery_map if it's in a formatted string
        if ($delivery_map && trim($delivery_map) !== '') {
            // Check if it's already in "lat, lng" format (simple numeric format like "14.5995, 120.9842")
            if (preg_match('/^-?\d+\.?\d*\s*,\s*-?\d+\.?\d*$/', trim($delivery_map))) {
                // Already in correct format, use as is
                $delivery_map = trim($delivery_map);
                // Extract lat/lng if not already set
                if ($delivery_lat === null || $delivery_lng === null) {
                    $parts = explode(',', $delivery_map);
                    if (count($parts) === 2) {
                        if ($delivery_lat === null) $delivery_lat = floatval(trim($parts[0]));
                        if ($delivery_lng === null) $delivery_lng = floatval(trim($parts[1]));
                    }
                }
            } elseif (preg_match('/(-?\d+\.?\d*)\s*[°NSEW]?\s*,\s*(-?\d+\.?\d*)\s*[°NSEW]?/', $delivery_map, $matches)) {
                // Extract from formatted string (e.g., "14.5995°N, 120.9842°E")
                $delivery_map = trim($matches[1]) . ', ' . trim($matches[2]);
                // Also set delivery_lat and delivery_lng if not already set
                if ($delivery_lat === null) $delivery_lat = floatval($matches[1]);
                if ($delivery_lng === null) $delivery_lng = floatval($matches[2]);
            } elseif ($delivery_lat !== null && $delivery_lng !== null) {
                // Build from provided coordinates
                $delivery_map = $delivery_lat . ', ' . $delivery_lng;
            }
        } elseif ($delivery_lat !== null && $delivery_lng !== null) {
            // Build delivery_map from coordinates if not provided
            $delivery_map = $delivery_lat . ', ' . $delivery_lng;
        }
        }
        
        // Validate that we have location information
        if (!$delivery_map || trim($delivery_map) === '') {
            error_log('Order placement failed: Missing delivery_map. delivery_map=' . ($delivery_map ?? 'null') . ', delivery_lat=' . ($delivery_lat ?? 'null') . ', delivery_lng=' . ($delivery_lng ?? 'null'));
            echo json_encode(['success' => false, 'error' => 'Delivery location (map coordinates) is required to place orders.']);
            exit;
        }
        
        // Process delivery_address: ensure it contains the readable address name
        // Priority: 1) Use provided delivery_address, 2) Build from components
        if (!$delivery_address || trim($delivery_address) === '') {
            $addrParts = [];
            if ($delivery_street && trim($delivery_street) !== '') $addrParts[] = trim($delivery_street);
            if ($delivery_barangay && trim($delivery_barangay) !== '') $addrParts[] = trim($delivery_barangay);
            $delivery_address = implode(', ', $addrParts);
            // If still empty, use a default
            if (trim($delivery_address) === '') {
                $delivery_address = 'Delivery Location';
            }
        }
        
        // Final validation: ensure both fields are set
        $delivery_address = trim($delivery_address) ?: 'Delivery Location';
        $delivery_map = trim($delivery_map);
        
        // Ensure delivery_street has a value (required field)
        if (!$delivery_street || trim($delivery_street) === '') {
            // Extract from delivery_address if available
            if ($delivery_address && strpos($delivery_address, ',') !== false) {
                $delivery_street = trim(explode(',', $delivery_address)[0]);
            } else {
                $delivery_street = $delivery_address ?: 'Street Address';
            }
        }
        
        // If we don't have address_id but have address details, save to address table first
        // This ensures we always have an address_id for the order (required by orders table - NOT NULL)
        if (!$address_id && $delivery_street && $delivery_barangay && $delivery_lat !== null && $delivery_lng !== null) {
            try {
                // Check if this address already exists for this consumer (by coordinates and street)
                $checkAddr = $pdo->prepare('SELECT address_id FROM address WHERE consumer_id = ? AND ABS(latitude - ?) < 0.0001 AND ABS(longitude - ?) < 0.0001 AND street = ? LIMIT 1');
                $checkAddr->execute([$consumer_id, $delivery_lat, $delivery_lng, $delivery_street]);
                $existingAddr = $checkAddr->fetch(PDO::FETCH_ASSOC);
                
                if ($existingAddr) {
                    $address_id = $existingAddr['address_id'];
                } else {
                    // Insert new address
                    $insertAddr = $pdo->prepare('INSERT INTO address (consumer_id, name, contact_number, street, barangay, city, region, zip_code, latitude, longitude, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)');
                    $insertAddr->execute([
                        $consumer_id,
                        $delivery_name,
                        $delivery_contact,
                        $delivery_street,
                        $delivery_barangay,
                        'Tuy',
                        'Batangas',
                        '4212',
                        $delivery_lat,
                        $delivery_lng
                    ]);
                    $address_id = $pdo->lastInsertId();
                }
            } catch (PDOException $addrError) {
                echo json_encode(['success' => false, 'error' => 'Failed to save address. Please try again.', 'details' => $addrError->getMessage()]);
                exit;
            }
        }
        
        // Validate that we have address_id (required by orders table - NOT NULL)
        if (!$address_id || $address_id <= 0) {
            echo json_encode(['success' => false, 'error' => 'Valid address is required to place an order. Please select or provide a delivery address.']);
            exit;
        }
        
        $pdo->beginTransaction();
        
        // Calculate next scheduled date for recurring orders
        $next_scheduled_date = null;
        if ($is_scheduled && $recurrence_type && $recurrence_type !== 'none' && $scheduled_date) {
            $baseDate = new DateTime($scheduled_date);
            switch ($recurrence_type) {
                case 'weekly':
                    $baseDate->modify('+1 week');
                    break;
                case 'biweekly':
                    $baseDate->modify('+2 weeks');
                    break;
                case 'monthly':
                    $baseDate->modify('+1 month');
                    break;
            }
            $next_scheduled_date = $baseDate->format('Y-m-d');
        }
        
        // Insert order with address_id reference to address table
        // If address_id is available, use it; otherwise fall back to legacy fields for backward compatibility
        $order_status = 'Pending';
        
        // Validate that we have address_id before inserting order
        // Address details will be retrieved from address table when needed
        if (!$address_id || $address_id <= 0) {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'error' => 'Valid address is required to place an order.']);
            exit;
        }
        
        // Insert order with address_id reference to address table
        // The orders table has address_id as a foreign key (NOT NULL), so we must have a valid address_id
        // Address details are retrieved from the address table via address_id, not stored in orders table
        $stmt = $pdo->prepare("INSERT INTO orders (consumer_id, shop_id, total_amount, status, is_scheduled, scheduled_date, scheduled_time, recurrence_type, next_scheduled_date, parent_order_id, order_date, address_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)");
        $stmt->execute([
            $consumer_id, 
            $shop_id, 
            $total_price, 
            $order_status, 
            $is_scheduled,
            $scheduled_date,
            $scheduled_time,
            $recurrence_type,
            $next_scheduled_date,
            $parent_order_id,
            $address_id // Reference to address table (required - NOT NULL in orders table)
        ]);
        $order_id = $pdo->lastInsertId();
        
        // Auto-assign rider to the order based on shop's distributor (only for immediate orders)
        $rider_id = null;
        
        if (!$is_scheduled) {
            // Find distributor for the shop
            $distStmt = $pdo->prepare("SELECT distributor_id FROM shop WHERE shop_id = ? LIMIT 1");
            $distStmt->execute([$shop_id]);
            $shopRow = $distStmt->fetch(PDO::FETCH_ASSOC);
            
            if ($shopRow && !empty($shopRow['distributor_id'])) {
                $distributorId = (int)$shopRow['distributor_id'];
                // Pick an active rider under this distributor (least recently pinged first)
                $pick = $pdo->prepare("
                    SELECT r.rider_id
                    FROM rider r
                    WHERE r.distributor_id = ? AND r.is_active = 'Active'
                    ORDER BY 
                        (
                            SELECT COALESCE(MAX(rl.updated_at), '1970-01-01')
                            FROM rider_locations rl
                            WHERE rl.rider_id = r.rider_id
                        ) ASC
                    LIMIT 1
                ");
                $pick->execute([$distributorId]);
                if ($cand = $pick->fetch(PDO::FETCH_ASSOC)) {
                    $rider_id = (int)$cand['rider_id'];
                    // Update the order with rider_id
                    $updRider = $pdo->prepare("UPDATE orders SET rider_id = ? WHERE order_id = ?");
                    $updRider->execute([$rider_id, $order_id]);
                }
            }
        }
        
        // Record item with purchase_type so refills are visible in DB
        $stmt2 = $pdo->prepare("INSERT INTO order_items (order_id, container_id, quantity, price, purchase_type) VALUES (?, ?, ?, ?, ?)");
        $stmt2->execute([$order_id, $container_id, $quantity, $price, $isRefill ? 'refill' : 'with_container']);
        // Only deduct stock for immediate orders (scheduled orders will deduct when processed)
        if (!$is_scheduled) {
            $stmt3 = $pdo->prepare("UPDATE container SET stock_quantity = stock_quantity - ? WHERE container_id = ? AND stock_quantity >= ?");
            $stmt3->execute([$quantity, $container_id, $quantity]);
            if ($stmt3->rowCount() === 0) {
                $pdo->rollBack();
                echo json_encode(['success' => false, 'error' => 'Not enough stock.']);
                exit;
            }
        } else {
            // For scheduled orders, check if stock will be available (but don't deduct yet)
            $checkStock = $pdo->prepare("SELECT stock_quantity FROM container WHERE container_id = ?");
            $checkStock->execute([$container_id]);
            $stockRow = $checkStock->fetch(PDO::FETCH_ASSOC);
            if (!$stockRow || $stockRow['stock_quantity'] < $quantity) {
                $pdo->rollBack();
                echo json_encode(['success' => false, 'error' => 'Insufficient stock for scheduled order.']);
                exit;
            }
        }
        

        
        $pdo->commit();
        
        // Log successful order with delivery info for verification
        error_log("Order #{$order_id} placed successfully with address_id: {$address_id}");
        
        echo json_encode([
            'success' => true, 
            'message' => 'Order placed successfully.', 
            'order_id' => $order_id,
            'address_id' => $address_id
        ]);
    } catch(PDOException $e) {
        if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
        }
        error_log('Failed to place order: ' . $e->getMessage());
        error_log('SQL Error Code: ' . $e->getCode());
        error_log('Stack trace: ' . $e->getTraceAsString());
        echo json_encode(['success' => false, 'error' => 'Failed to place order: ' . $e->getMessage(), 'sql_error' => $e->getMessage()]);
    } catch(Exception $e) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('Failed to place order (general error): ' . $e->getMessage());
        echo json_encode(['success' => false, 'error' => 'Failed to place order: ' . $e->getMessage()]);
    }
    exit;
}
echo json_encode(['success' => false, 'error' => 'Invalid request method.']); 
