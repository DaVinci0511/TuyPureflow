<?php
// Start output buffering to catch any unexpected output
ob_start();

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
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
        error_log("Unexpected output from db.php in get_analytics: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $distributor_id = $_GET['distributor_id'] ?? null;
    $period = $_GET['period'] ?? '30'; // Default to 30 days

    if (!$distributor_id) {
        echo json_encode(['success' => false, 'error' => 'Missing distributor_id']);
        exit;
    }

    try {
        // Get all shop_id(s) for this distributor (support multiple shops)
        $stmt = $pdo->prepare("SELECT shop_id FROM shop WHERE distributor_id = ?");
        $stmt->execute([$distributor_id]);
        $shops = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        if (empty($shops)) {
            echo json_encode(['success' => false, 'error' => 'No shops found for this distributor']);
            exit;
        }
        
        // Use first shop for backward compatibility (analytics was designed for single shop)
        // TODO: Update analytics to support multiple shops
        $shop_id = $shops[0]['shop_id'];

        // 1. Overall Sales Analytics
        $overallStats = getOverallStats($pdo, $shop_id, $period);
        
        // 2. Daily Sales Trend
        $dailyTrend = getDailySalesTrend($pdo, $shop_id, $period);
        
        // 3. Top Selling Products
        $topProducts = getTopSellingProducts($pdo, $shop_id, $period);
        
        // 4. Customer Analytics
        $customerStats = getCustomerAnalytics($pdo, $shop_id, $period);
        
        // 5. Revenue Predictions
        $predictions = getRevenuePredictions($pdo, $shop_id, $dailyTrend);
        
        // 6. Growth Metrics
        $growthMetrics = getGrowthMetrics($pdo, $shop_id, $period);
        
        // 7. Inventory Analytics
        $inventoryAnalytics = getInventoryAnalytics($pdo, $shop_id);
        
        // 8. Seasonal Trends
        $seasonalTrends = getSeasonalTrends($pdo, $shop_id);
        
        // 9. Top Selling Containers
        $topSellingContainers = getTopSellingContainers($pdo, $shop_id, $period);
        
        // 10. Most Active Customers
        $mostActiveCustomers = getMostActiveCustomers($pdo, $shop_id, $period);

        ob_end_clean(); // Clean buffer before JSON output
        echo json_encode([
            'success' => true,
            'analytics' => [
                'overall_stats' => $overallStats,
                'daily_trend' => $dailyTrend,
                'top_products' => $topProducts,
                'customer_stats' => $customerStats,
                'predictions' => $predictions,
                'growth_metrics' => $growthMetrics,
                'inventory_analytics' => $inventoryAnalytics,
                'seasonal_trends' => $seasonalTrends,
                'top_selling_containers' => $topSellingContainers,
                'most_active_customers' => $mostActiveCustomers
            ]
        ]);

    } catch(PDOException $e) {
        ob_end_clean();
        echo json_encode(['success' => false, 'error' => 'Failed to fetch analytics: ' . $e->getMessage()]);
    }
} else {
    ob_end_clean();
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}

function getOverallStats($pdo, $shop_id, $period) {
    $stmt = $pdo->prepare("
        SELECT 
            COUNT(*) as total_orders,
            SUM(total_amount) as total_revenue,
            AVG(total_amount) as avg_order_value,
            COUNT(DISTINCT consumer_id) as unique_customers,
            SUM(CASE WHEN status = 'Completed' THEN total_amount ELSE 0 END) as completed_revenue,
            SUM(CASE WHEN status = 'Pending' THEN total_amount ELSE 0 END) as pending_revenue
        FROM orders 
        WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
    ");
    $stmt->execute([$shop_id, $period]);
    $stats = $stmt->fetch(PDO::FETCH_ASSOC);
    
    // Get today's stats (optimized: use date range instead of DATE() function)
    // This includes ALL orders from today regardless of status
    $todayStart = date('Y-m-d 00:00:00');
    $todayEnd = date('Y-m-d 23:59:59');
    $stmtToday = $pdo->prepare("
        SELECT 
            COUNT(*) as today_orders,
            COALESCE(SUM(total_amount), 0) as today_revenue
        FROM orders 
        WHERE shop_id = ? 
        AND order_date >= ? 
        AND order_date <= ?
    ");
    $stmtToday->execute([$shop_id, $todayStart, $todayEnd]);
    $todayStats = $stmtToday->fetch(PDO::FETCH_ASSOC);
    
    return array_merge($stats, $todayStats);
}

function getDailySalesTrend($pdo, $shop_id, $period) {
    $stmt = $pdo->prepare("
        SELECT 
            DATE(order_date) as date,
            COUNT(*) as orders,
            SUM(total_amount) as revenue,
            COUNT(DISTINCT consumer_id) as customers
        FROM orders 
        WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
        GROUP BY DATE(order_date)
        ORDER BY date ASC
    ");
    $stmt->execute([$shop_id, $period]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

function getTopSellingProducts($pdo, $shop_id, $period) {
    $stmt = $pdo->prepare("
        SELECT 
            c.container_name,
            SUM(oi.quantity) as total_quantity,
            SUM(oi.quantity * oi.price) as total_revenue,
            COUNT(DISTINCT o.order_id) as order_count
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.order_id
        JOIN container c ON oi.container_id = c.container_id
        WHERE o.shop_id = ? AND o.order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
        GROUP BY c.container_id, c.container_name
        ORDER BY total_revenue DESC
        LIMIT 10
    ");
    $stmt->execute([$shop_id, $period]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

function getCustomerAnalytics($pdo, $shop_id, $period) {
    // New vs returning customers
    $stmt = $pdo->prepare("
        SELECT 
            COUNT(DISTINCT consumer_id) as total_customers,
            COUNT(DISTINCT CASE WHEN order_count > 1 THEN consumer_id END) as returning_customers,
            COUNT(DISTINCT CASE WHEN order_count = 1 THEN consumer_id END) as new_customers
        FROM (
            SELECT consumer_id, COUNT(*) as order_count
            FROM orders 
            WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
            GROUP BY consumer_id
        ) customer_orders
    ");
    $stmt->execute([$shop_id, $period]);
    $customerStats = $stmt->fetch(PDO::FETCH_ASSOC);
    
    // Customer lifetime value
    $stmtCLV = $pdo->prepare("
        SELECT AVG(customer_revenue) as avg_customer_lifetime_value
        FROM (
            SELECT consumer_id, SUM(total_amount) as customer_revenue
            FROM orders 
            WHERE shop_id = ?
            GROUP BY consumer_id
        ) customer_revenue
    ");
    $stmtCLV->execute([$shop_id]);
    $clv = $stmtCLV->fetch(PDO::FETCH_ASSOC);
    
    return array_merge($customerStats, $clv);
}

function getRevenuePredictions($pdo, $shop_id, $dailyTrend) {
    if (empty($dailyTrend)) {
        return ['predicted_revenue' => 0, 'growth_rate' => 0];
    }
    
    // Simple linear regression for prediction
    $n = count($dailyTrend);
    $sumX = 0;
    $sumY = 0;
    $sumXY = 0;
    $sumX2 = 0;
    
    foreach ($dailyTrend as $i => $day) {
        $x = $i; // Day number
        $y = floatval($day['revenue']);
        
        $sumX += $x;
        $sumY += $y;
        $sumXY += $x * $y;
        $sumX2 += $x * $x;
    }
    
    if ($n > 1) {
        $slope = ($n * $sumXY - $sumX * $sumY) / ($n * $sumX2 - $sumX * $sumX);
        $intercept = ($sumY - $slope * $sumX) / $n;
        
        // Predict next 7 days
        $predictedRevenue = 0;
        for ($i = $n; $i < $n + 7; $i++) {
            $predictedRevenue += $slope * $i + $intercept;
        }
        
        // Calculate growth rate
        $revenueArray = array_column($dailyTrend, 'revenue');
        $revenueArray = array_filter($revenueArray, function($val) { return $val !== null && $val !== ''; });
        
        if (count($revenueArray) >= 7) {
            $recentDays = array_slice($revenueArray, -7);
            $olderDays = array_slice($revenueArray, 0, 7);
            $recentAvg = array_sum($recentDays) / count($recentDays);
            $olderAvg = array_sum($olderDays) / count($olderDays);
            $growthRate = $olderAvg > 0 ? (($recentAvg - $olderAvg) / $olderAvg) * 100 : 0;
        } else if (count($revenueArray) >= 2) {
            // If less than 7 days, compare first half vs second half
            $midPoint = (int)(count($revenueArray) / 2);
            $olderDays = array_slice($revenueArray, 0, $midPoint);
            $recentDays = array_slice($revenueArray, $midPoint);
            $recentAvg = count($recentDays) > 0 ? array_sum($recentDays) / count($recentDays) : 0;
            $olderAvg = count($olderDays) > 0 ? array_sum($olderDays) / count($olderDays) : 0;
            $growthRate = $olderAvg > 0 ? (($recentAvg - $olderAvg) / $olderAvg) * 100 : 0;
        } else {
            $growthRate = 0;
        }
        
        return [
            'predicted_revenue' => max(0, $predictedRevenue),
            'growth_rate' => $growthRate,
            'trend_direction' => $slope > 0 ? 'up' : 'down'
        ];
    }
    
    return ['predicted_revenue' => 0, 'growth_rate' => 0, 'trend_direction' => 'stable'];
}

function getGrowthMetrics($pdo, $shop_id, $period) {
    // Compare current period with previous period
    $stmt = $pdo->prepare("
        SELECT 
            SUM(total_amount) as current_revenue,
            COUNT(*) as current_orders
        FROM orders 
        WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
    ");
    $stmt->execute([$shop_id, $period]);
    $current = $stmt->fetch(PDO::FETCH_ASSOC);
    
    $stmt = $pdo->prepare("
        SELECT 
            SUM(total_amount) as previous_revenue,
            COUNT(*) as previous_orders
        FROM orders 
        WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL ? DAY) 
        AND order_date < DATE_SUB(NOW(), INTERVAL ? DAY)
    ");
    $stmt->execute([$shop_id, $period * 2, $period]);
    $previous = $stmt->fetch(PDO::FETCH_ASSOC);
    
    $currentRevenue = floatval($current['current_revenue'] ?? 0);
    $previousRevenue = floatval($previous['previous_revenue'] ?? 0);
    $currentOrders = intval($current['current_orders'] ?? 0);
    $previousOrders = intval($previous['previous_orders'] ?? 0);
    
    $revenueGrowth = $previousRevenue > 0 ? 
        (($currentRevenue - $previousRevenue) / $previousRevenue) * 100 : 0;
    
    $orderGrowth = $previousOrders > 0 ? 
        (($currentOrders - $previousOrders) / $previousOrders) * 100 : 0;
    
    return [
        'revenue_growth' => $revenueGrowth,
        'order_growth' => $orderGrowth,
        'current_period' => $current,
        'previous_period' => $previous
    ];
}

function getInventoryAnalytics($pdo, $shop_id) {
    $stmt = $pdo->prepare("
        SELECT 
            c.container_name,
            c.stock_quantity,
            c.price_with_container as price,
            (c.stock_quantity * c.price_with_container) as inventory_value,
            CASE 
                WHEN c.stock_quantity = 0 THEN 'Out of Stock'
                WHEN c.stock_quantity <= 5 THEN 'Low Stock'
                ELSE 'In Stock'
            END as stock_status
        FROM container c
        WHERE c.shop_id = ?
        ORDER BY c.stock_quantity ASC
    ");
    $stmt->execute([$shop_id]);
    $inventory = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $totalValue = array_sum(array_column($inventory, 'inventory_value'));
    $lowStockCount = count(array_filter($inventory, function($item) {
        return $item['stock_status'] === 'Low Stock' || $item['stock_status'] === 'Out of Stock';
    }));
    
    return [
        'inventory_items' => $inventory,
        'total_inventory_value' => $totalValue,
        'low_stock_count' => $lowStockCount,
        'total_items' => count($inventory)
    ];
}

function getSeasonalTrends($pdo, $shop_id) {
    $stmt = $pdo->prepare("
        SELECT 
            MONTH(order_date) as month,
            COUNT(*) as orders,
            SUM(total_amount) as revenue
        FROM orders 
        WHERE shop_id = ? AND order_date >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
        GROUP BY MONTH(order_date)
        ORDER BY month ASC
    ");
    $stmt->execute([$shop_id]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

function getTopSellingContainers($pdo, $shop_id, $period) {
    $stmt = $pdo->prepare("
        SELECT 
            c.container_id,
            c.container_name,
            c.container_type_id,
            ct.type as container_type,
            SUM(oi.quantity) as total_quantity_sold,
            SUM(oi.quantity * oi.price) as total_revenue,
            COUNT(DISTINCT o.order_id) as order_count,
            COUNT(DISTINCT o.consumer_id) as customer_count,
            AVG(oi.price) as avg_price
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.order_id
        JOIN container c ON oi.container_id = c.container_id
        LEFT JOIN container_type ct ON c.container_type_id = ct.container_type_id
        WHERE o.shop_id = ? 
        AND o.order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
        AND o.status != 'Cancelled'
        GROUP BY c.container_id, c.container_name, c.container_type_id, ct.type
        ORDER BY total_revenue DESC
        LIMIT 10
    ");
    $stmt->execute([$shop_id, $period]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

function getMostActiveCustomers($pdo, $shop_id, $period) {
    $stmt = $pdo->prepare("
        SELECT 
            co.consumer_id,
            co.full_name,
            co.email,
            co.contact_number,
            COUNT(DISTINCT o.order_id) as total_orders,
            SUM(o.total_amount) as total_spent,
            AVG(o.total_amount) as avg_order_value,
            MAX(o.order_date) as last_order_date,
            MIN(o.order_date) as first_order_date
        FROM orders o
        JOIN consumer co ON o.consumer_id = co.consumer_id
        WHERE o.shop_id = ? 
        AND o.order_date >= DATE_SUB(NOW(), INTERVAL ? DAY)
        AND o.status != 'Cancelled'
        GROUP BY co.consumer_id, co.full_name, co.email, co.contact_number
        ORDER BY total_orders DESC, total_spent DESC
        LIMIT 10
    ");
    $stmt->execute([$shop_id, $period]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
?> 
