    <?php
    /**
     * Optimized Dashboard Data Endpoint
     * 
     * Performance optimizations:
     * - Uses date ranges instead of DATE() functions for better index usage
     * - Combines multiple queries where possible
     * - Uses prepared statements for security
     * 
     * Recommended database indexes for optimal performance:
     * - CREATE INDEX idx_shop_date ON orders(shop_id, order_date);
     * - CREATE INDEX idx_shop_status ON orders(shop_id, status);
     * - CREATE INDEX idx_shop_date_status ON orders(shop_id, order_date, status);
     */
    header('Content-Type: application/json');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Cache-Control: no-cache, no-store, must-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');

    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    error_reporting(E_ALL);
    ini_set('display_errors', 0);
    ob_start();

    try {
        require_once __DIR__ . '/db.php';
        $dbOutput = ob_get_clean();
        if (!empty(trim($dbOutput))) {
            error_log("Unexpected output from db.php in get_dashboard_data: " . substr($dbOutput, 0, 100));
        }
        ob_start();
        
        // Match web dashboard: Use server's default timezone (don't override)
        // This ensures CURDATE() behaves exactly like the web dashboard
        
    } catch (Exception $e) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $distributor_id = isset($_GET['distributor_id']) ? intval($_GET['distributor_id']) : null;

        if (!$distributor_id || $distributor_id <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Missing or invalid distributor_id']);
            exit;
        }

        try {
            // Get shop_id(s) for this distributor
            $stmt = $pdo->prepare("SELECT shop_id FROM shop WHERE distributor_id = ?");
            $stmt->execute([$distributor_id]);
            $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
            
            if (empty($shops)) {
                ob_end_clean();
                echo json_encode(['success' => false, 'error' => 'No shops found for this distributor']);
                exit;
            }
            
            $shop_ids = array_column($shops, 'shop_id');
            $shop_id_placeholders = implode(',', array_fill(0, count($shop_ids), '?'));
            
            // Debug: Check if there are any orders for today (present date) - for troubleshooting
            // Note: This is for debugging only and can be removed in production
            // Use PHP's date (with timezone set to Asia/Manila) as the source of truth
            $phpToday = date('Y-m-d');
            $mysqlTodayStmt = $pdo->query("SELECT CURDATE() as today, NOW() as now");
            $mysqlTodayRow = $mysqlTodayStmt->fetch(PDO::FETCH_ASSOC);
            $mysqlToday = $mysqlTodayRow['today'];
            $todayDate = $phpToday; // Use PHP date as source of truth
            
            error_log("Dashboard Debug - Distributor ID: $distributor_id, Shop IDs: " . json_encode($shop_ids));
            error_log("Dashboard Debug - PHP Date (Asia/Manila): $phpToday, MySQL CURDATE(): $mysqlToday, MySQL NOW(): " . $mysqlTodayRow['now']);
            error_log("Dashboard Debug - Using date: $todayDate (PHP date with timezone)");
            
            $debugStmt = $pdo->prepare("
                SELECT 
                    shop_id,
                    COUNT(*) as order_count,
                    COALESCE(SUM(total_amount), 0) as total_revenue,
                    COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed_count,
                    MIN(order_date) as earliest_order,
                    MAX(order_date) as latest_order,
                    MIN(DATE(order_date)) as min_date,
                    MAX(DATE(order_date)) as max_date
                FROM orders 
                WHERE shop_id IN ($shop_id_placeholders)
                AND DATE(order_date) = ?
                GROUP BY shop_id
            ");
            $debugStmt->execute(array_merge($shop_ids, [$todayDate]));
            $debugData = $debugStmt->fetchAll(PDO::FETCH_ASSOC);
            error_log("Dashboard Debug - Today's orders by shop (date: $todayDate): " . json_encode($debugData));
            
            // Also check all orders from today (present date) regardless of shop to see if data exists
            $allTodayStmt = $pdo->prepare("
                SELECT 
                    shop_id,
                    COUNT(*) as total_orders,
                    COALESCE(SUM(total_amount), 0) as total_revenue,
                    COUNT(CASE WHEN status = 'Completed' THEN 1 END) as completed_orders
                FROM orders 
                WHERE DATE(order_date) = ?
                GROUP BY shop_id
                ORDER BY shop_id
            ");
            $allTodayStmt->execute([$todayDate]);
            $allTodayData = $allTodayStmt->fetchAll(PDO::FETCH_ASSOC);
            error_log("Dashboard Debug - ALL orders from today (date: $todayDate, all shops): " . json_encode($allTodayData));
            
            // 1. Today's Overview - pass distributor_id to match web dashboard subquery structure
            $todaysOverview = getTodaysOverview($pdo, $distributor_id);
            
            // 2. Business Health - pass distributor_id to match web dashboard subquery structure
            $businessHealth = getBusinessHealth($pdo, $distributor_id);
            
            // 3. Order Status Breakdown
            $orderStatusBreakdown = getOrderStatusBreakdown($pdo, $shop_ids, $shop_id_placeholders);
            
            // 4. Sales Trend Data (for charts)
            $salesTrend = getSalesTrendData($pdo, $shop_ids, $shop_id_placeholders);
            
            // 5. Recent Orders (last 5)
            $recentOrders = getRecentOrders($pdo, $shop_ids, $shop_id_placeholders);
            
            // 6. Available years for filter
            $availableYears = getAvailableYears($pdo, $shop_ids, $shop_id_placeholders);

            ob_end_clean();
            echo json_encode([
                'success' => true,
                'dashboard' => [
                    'todays_overview' => $todaysOverview,
                    'business_health' => $businessHealth,
                    'order_status_breakdown' => $orderStatusBreakdown,
                    'sales_trend' => $salesTrend,
                    'recent_orders' => $recentOrders,
                    'available_years' => $availableYears
                ]
            ], JSON_UNESCAPED_UNICODE);

        } catch(PDOException $e) {
            ob_end_clean();
            echo json_encode(['success' => false, 'error' => 'Failed to fetch dashboard data: ' . $e->getMessage()]);
        }
    } else {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Invalid request method']);
    }

function getTodaysOverview($pdo, $distributor_id) {
    // Match web dashboard logic EXACTLY: dashboard.php lines 30-47
    // Use the SAME subquery structure as web dashboard
    
    // Today's Orders - EXACT match to web: SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND DATE(order_date) = CURDATE()
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND DATE(order_date) = CURDATE()");
    $stmt->execute([$distributor_id]);
    $todays_orders = $stmt->fetchColumn() ?: 0;
    
    // Today's Revenue - EXACT match to web: SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND DATE(order_date) = CURDATE()
    $stmt = $pdo->prepare("SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND DATE(order_date) = CURDATE()");
    $stmt->execute([$distributor_id]);
    $todays_revenue = $stmt->fetchColumn() ?: 0;
        
    // Pending Orders - EXACT match to web: SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND status = 'Pending'
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND status = 'Pending'");
    $stmt->execute([$distributor_id]);
    $pending_orders = $stmt->fetchColumn() ?: 0;
    
    // Completed Today - EXACT match to web: SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND status = 'Completed' AND DATE(order_date) = CURDATE()
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND status = 'Completed' AND DATE(order_date) = CURDATE()");
    $stmt->execute([$distributor_id]);
    $completed_today = $stmt->fetchColumn() ?: 0;
    
    return [
        'todays_orders' => intval($todays_orders),
        'todays_revenue' => floatval($todays_revenue ?: 0),
        'pending_orders' => intval($pending_orders),
        'completed_today' => intval($completed_today)
    ];
}

function getBusinessHealth($pdo, $distributor_id) {
    // Match web dashboard logic EXACTLY: dashboard.php lines 49-57
    // Use the SAME subquery structure as web dashboard
    
    // Monthly Revenue - EXACT match to web: SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND MONTH(order_date) = MONTH(CURRENT_DATE()) AND YEAR(order_date) = YEAR(CURRENT_DATE())
    $stmt = $pdo->prepare("SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND MONTH(order_date) = MONTH(CURRENT_DATE()) AND YEAR(order_date) = YEAR(CURRENT_DATE())");
    $stmt->execute([$distributor_id]);
    $monthly_revenue = $stmt->fetchColumn() ?: 0;
    
    // This Week's Revenue - EXACT match to web: SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND YEARWEEK(order_date, 1) = YEARWEEK(CURDATE(), 1)
    $stmt = $pdo->prepare("SELECT SUM(total_amount) FROM orders WHERE shop_id IN (SELECT shop_id FROM shop WHERE distributor_id = ?) AND YEARWEEK(order_date, 1) = YEARWEEK(CURDATE(), 1)");
    $stmt->execute([$distributor_id]);
    $weekly_revenue = $stmt->fetchColumn() ?: 0;
    
    return [
        'monthly_revenue' => floatval($monthly_revenue ?: 0),
        'weekly_revenue' => floatval($weekly_revenue ?: 0)
    ];
}

function getOrderStatusBreakdown($pdo, $shop_ids, $shop_id_placeholders) {
    $stmt = $pdo->prepare("
        SELECT 
            status,
            COUNT(*) as count
        FROM orders 
        WHERE shop_id IN ($shop_id_placeholders)
        GROUP BY status
    ");
    $stmt->execute($shop_ids);
    $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $breakdown = [];
    $total = 0;
    foreach ($results as $row) {
        $count = intval($row['count']);
        $breakdown[$row['status']] = $count;
        $total += $count;
    }
    
    // Calculate percentages
    $breakdownWithPercentages = [];
    foreach ($breakdown as $status => $count) {
        $breakdownWithPercentages[$status] = [
            'count' => $count,
            'percentage' => $total > 0 ? round(($count / $total) * 100, 1) : 0
        ];
    }
    
    return [
        'data' => $breakdownWithPercentages,
        'total' => $total
    ];
}

function getSalesTrendData($pdo, $shop_ids, $shop_id_placeholders) {
        // Match web dashboard logic: Use order_date directly (no scheduled order logic)
        // Get monthly data for the last 12 months from present date
        $stmt = $pdo->prepare("
            SELECT 
                DATE_FORMAT(order_date, '%Y-%m') as month,
                YEAR(order_date) as year,
                MONTH(order_date) as month_num,
                COALESCE(SUM(total_amount), 0) as revenue,
                COUNT(*) as orders
            FROM orders 
            WHERE shop_id IN ($shop_id_placeholders)
            AND order_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
            GROUP BY YEAR(order_date), MONTH(order_date)
            ORDER BY year ASC, month_num ASC
        ");
        $stmt->execute($shop_ids);
        $monthlyData = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Get daily data for the last 12 months from present date
        $stmt = $pdo->prepare("
            SELECT 
                DATE(order_date) as date,
                DATE_FORMAT(order_date, '%Y-%m-%d') as date_formatted,
                COALESCE(SUM(total_amount), 0) as revenue,
                COUNT(*) as orders
            FROM orders 
            WHERE shop_id IN ($shop_id_placeholders)
            AND order_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
            GROUP BY DATE(order_date)
            ORDER BY date ASC
        ");
        $stmt->execute($shop_ids);
        $dailyData = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Ensure today's date (present date) is always in the dataset (even if no orders)
        // This ensures today appears in the chart even if there are no orders yet
        // Use CURDATE() to get the present date from the database
        $todayStmt = $pdo->query("SELECT CURDATE() as today");
        $todayRow = $todayStmt->fetch(PDO::FETCH_ASSOC);
        $today = $todayRow['today'];
        $todayExists = false;
        $todayIndex = -1;
        
        foreach ($dailyData as $index => $row) {
            // Compare dates (handle both string and date object formats)
            $rowDate = is_array($row['date']) ? $row['date'] : (string)$row['date'];
            if ($rowDate == $today || substr($rowDate, 0, 10) == $today) {
                $todayExists = true;
                $todayIndex = $index;
                // Ensure today's data has proper format
                $dailyData[$index]['date'] = $today;
                $dailyData[$index]['date_formatted'] = $today;
                break;
            }
        }
        
        // If today is not in the dataset, add it with 0 revenue and 0 orders
        if (!$todayExists) {
            $dailyData[] = [
                'date' => $today,
                'date_formatted' => $today,
                'revenue' => 0,
                'orders' => 0
            ];
        }
        
        // Sort by date to maintain chronological order
        usort($dailyData, function($a, $b) {
            $dateA = is_array($a['date']) ? $a['date'] : (string)$a['date'];
            $dateB = is_array($b['date']) ? $b['date'] : (string)$b['date'];
            return strcmp($dateA, $dateB);
        });
        
        return [
            'monthly' => $monthlyData,
            'daily' => $dailyData
        ];
    }

    function getRecentOrders($pdo, $shop_ids, $shop_id_placeholders) {
        $stmt = $pdo->prepare("
            SELECT 
                o.order_id,
                o.consumer_id,
                o.total_amount,
                o.status,
                o.order_date,
                c.full_name as consumer_name
            FROM orders o
            LEFT JOIN consumer c ON o.consumer_id = c.consumer_id
            WHERE o.shop_id IN ($shop_id_placeholders)
            ORDER BY o.order_date DESC
            LIMIT 5
        ");
        $stmt->execute($shop_ids);
        $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        return $orders;
    }

    function getAvailableYears($pdo, $shop_ids, $shop_id_placeholders) {
        $stmt = $pdo->prepare("
            SELECT DISTINCT YEAR(order_date) as year
            FROM orders 
            WHERE shop_id IN ($shop_id_placeholders)
            ORDER BY year DESC
        ");
        $stmt->execute($shop_ids);
        $years = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        return array_column($years, 'year');
    }

    ?> 
