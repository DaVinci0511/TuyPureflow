    <?php

    // Start output buffering to catch any unexpected output
    ob_start();

    error_reporting(E_ALL);
    ini_set('display_errors', 0);
    ini_set('log_errors', 1);

    // CORS and JSON headers
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');

    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        ob_end_clean();
        http_response_code(204);
        exit(0);
    }

    try {
        require_once 'db.php';
        // Clear any unexpected output from db.php
        $dbOutput = ob_get_clean();
        if (!empty(trim($dbOutput))) {
            error_log("Unexpected output from db.php in get_payment_status: " . substr($dbOutput, 0, 100));
        }
        ob_start(); // Restart buffer for our response
    } catch (Exception $e) {
        ob_end_clean();
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database connection failed: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : 0;

    if ($distributor_id <= 0) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing or invalid distributor_id'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $shopStmt = $pdo->prepare("SELECT shop_id, name FROM shop WHERE distributor_id = :distributor_id");
        $shopStmt->execute(['distributor_id' => $distributor_id]);
        $shops = $shopStmt->fetchAll(PDO::FETCH_ASSOC);

        if (!$shops) {
            ob_end_clean();
            echo json_encode([
                'success' => true,
                'message' => 'No shops found for this distributor',
                'records' => [],
                'stats' => [
                    'paid_count' => 0,
                    'unpaid_count' => 0,
                    'outstanding_count' => 0,
                    'paid_total' => 0,
                    'unpaid_total' => 0,
                    'outstanding_total' => 0,
                    'grand_total' => 0,
                ],
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $shopIds = array_column($shops, 'shop_id');
        $shopNameMap = [];
        foreach ($shops as $shop) {
            $shopNameMap[$shop['shop_id']] = $shop['name'] ?? 'Shop';
        }

        $placeholders = implode(',', array_fill(0, count($shopIds), '?'));

        // Fetch all delivery records for orders from this distributor's shops
        // Include all records regardless of payment status to ensure we get all outstanding balances
        $stmt = $pdo->prepare("
            SELECT 
                dr.delivery_id,
                dr.order_id,
                dr.rider_id,
                dr.status,
                dr.time_slot,
                dr.delivery_date,
                dr.delivery_notes,
                dr.payment_received,
                dr.payment_amount,
                dr.payment_status,
                dr.unpaid_reason,
                dr.outstanding_balance,
                dr.actual_delivery_time,
                o.shop_id,
                o.total_amount,
                o.consumer_id,
                o.order_date,
                c.full_name AS consumer_name,
                c.contact_number AS consumer_phone,
                s.name AS shop_name
            FROM delivery_record dr
            JOIN orders o ON dr.order_id = o.order_id
            JOIN shop s ON o.shop_id = s.shop_id
            JOIN consumer c ON o.consumer_id = c.consumer_id
            WHERE o.shop_id IN ($placeholders)
            ORDER BY dr.delivery_date DESC, dr.delivery_id DESC
        ");

        $stmt->execute($shopIds);
        $records = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $stats = [
            'paid_count' => 0,
            'unpaid_count' => 0,
            'outstanding_count' => 0,
            'paid_total' => 0,
            'unpaid_total' => 0,
            'outstanding_total' => 0,
            'grand_total' => 0, // Only paid orders should be in grand_total
        ];

        foreach ($records as &$record) {
            $record['shop_name'] = $record['shop_name'] ?? ($shopNameMap[$record['shop_id']] ?? 'Shop');
            $record['shop_id'] = intval($record['shop_id']);

            // Get the amount first (use payment_amount if available, otherwise use total_amount)
            $amount = $record['payment_amount'];
            if ($amount === null) {
                $amount = $record['total_amount'];
            }
            $amount = floatval($amount ?? 0);
            $record['amount_due'] = $amount;

            // Determine payment status
            $status = strtolower($record['payment_status'] ?? '');
            if ($status !== 'paid' && $status !== 'unpaid' && $status !== 'outstanding') {
                // Check if there's an outstanding balance to determine status
                $outstanding = floatval($record['outstanding_balance'] ?? 0);
                if ($outstanding > 0 && $outstanding < $amount) {
                    $status = 'outstanding';
                } else if ($outstanding > 0 && $outstanding >= $amount) {
                    // Outstanding balance equals or exceeds amount - treat as unpaid
                    $status = 'unpaid';
                } else {
                    $status = $record['payment_received'] ? 'paid' : 'unpaid';
                }
            }
            $record['payment_status'] = $status;

            // Calculate outstanding_balance based on payment status
            if ($status === 'paid') {
                // Fully paid - no outstanding balance
                $record['outstanding_balance'] = 0;
            } else if ($status === 'outstanding') {
                // Partial payment - use the outstanding_balance from database if valid
                $dbOutstanding = isset($record['outstanding_balance']) && $record['outstanding_balance'] !== null 
                    ? floatval($record['outstanding_balance']) 
                    : null;
                
                if ($dbOutstanding !== null && $dbOutstanding > 0 && $dbOutstanding < $amount) {
                    // Use database value if it's valid (between 0 and amount)
                    $record['outstanding_balance'] = $dbOutstanding;
                } else {
                    // Calculate: total_amount - payment_amount (if payment_amount exists)
                    $paymentReceived = floatval($record['payment_amount'] ?? 0);
                    $calculatedOutstanding = max(0, $amount - $paymentReceived);
                    $record['outstanding_balance'] = $calculatedOutstanding > 0 && $calculatedOutstanding < $amount 
                        ? $calculatedOutstanding 
                        : $amount; // If calculation is invalid, treat as unpaid
                }
            } else {
                // Unpaid - full amount is outstanding (or use database value if it exists and is valid)
                $dbOutstanding = isset($record['outstanding_balance']) && $record['outstanding_balance'] !== null 
                    ? floatval($record['outstanding_balance']) 
                    : null;
                
                if ($dbOutstanding !== null && $dbOutstanding > 0) {
                    // Use database value if it exists
                    $record['outstanding_balance'] = $dbOutstanding;
                } else {
                    // Full amount is outstanding
                    $record['outstanding_balance'] = $amount;
                }
            }

            // Only add paid orders to grand_total
            // Unpaid and outstanding orders should NOT be included in the total
            if ($status === 'paid') {
                $stats['paid_count'] += 1;
                $stats['paid_total'] += $amount;
                // Add to grand_total - this is the total of all PAID orders
                $stats['grand_total'] += $amount;
            } else if ($status === 'outstanding') {
                $stats['outstanding_count'] += 1;
                $stats['outstanding_total'] += floatval($record['outstanding_balance']);
                // Do NOT add outstanding orders to grand_total
            } else {
                // Unpaid status - full amount is outstanding
                $stats['unpaid_count'] += 1;
                $stats['unpaid_total'] += $amount;
                // Also add to outstanding_total since unpaid orders represent outstanding balance
                $stats['outstanding_total'] += floatval($record['outstanding_balance']);
                // Do NOT add unpaid orders to grand_total
            }
        }

        // Ensure grand_total equals paid_total (only paid orders count)
        $stats['grand_total'] = $stats['paid_total'];

        // Group consumers by outstanding balance for easy access
        $consumersWithOutstanding = [];
        foreach ($records as $record) {
            $outstanding = floatval($record['outstanding_balance'] ?? 0);
            if ($outstanding > 0) {
                $consumerId = $record['consumer_id'];
                
                if (!isset($consumersWithOutstanding[$consumerId])) {
                    $consumersWithOutstanding[$consumerId] = [
                        'consumer_id' => $consumerId,
                        'consumer_name' => $record['consumer_name'] ?? 'Customer',
                        'consumer_phone' => $record['consumer_phone'] ?? '',
                        'total_outstanding' => 0,
                        'order_count' => 0,
                        'orders' => []
                    ];
                }
                
                $consumersWithOutstanding[$consumerId]['total_outstanding'] += $outstanding;
                $consumersWithOutstanding[$consumerId]['order_count'] += 1;
                $consumersWithOutstanding[$consumerId]['orders'][] = [
                    'order_id' => $record['order_id'],
                    'delivery_id' => $record['delivery_id'],
                    'outstanding_balance' => $outstanding,
                    'total_amount' => floatval($record['total_amount'] ?? 0),
                    'delivery_date' => $record['delivery_date'] ?? null,
                    'payment_status' => $record['payment_status'] ?? 'unpaid'
                ];
            }
        }
        
        // Convert to array and sort by total outstanding (highest first)
        $consumersWithOutstanding = array_values($consumersWithOutstanding);
        usort($consumersWithOutstanding, function($a, $b) {
            return $b['total_outstanding'] <=> $a['total_outstanding'];
        });

        ob_end_clean();
        echo json_encode([
            'success' => true,
            'records' => $records,
            'stats' => $stats,
            'consumers_with_outstanding' => $consumersWithOutstanding, // New: grouped list of consumers with outstanding balances
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    } catch (PDOException $e) {
        error_log("Get payment status PDO error: " . $e->getMessage());
        ob_end_clean();
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Database error: ' . $e->getMessage()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    } catch (Exception $e) {
        error_log("Get payment status error: " . $e->getMessage());
        ob_end_clean();
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'message' => 'Error: ' . $e->getMessage()
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
