<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

$host = '127.0.0.1';
$dbname = 'tuypureflow';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Set timezone to Philippines (Asia/Manila) for accurate timestamps
    $pdo->exec("SET time_zone = '+08:00'");
    date_default_timezone_set('Asia/Manila');
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $consumer_id = isset($_GET['consumer_id']) ? (int)$_GET['consumer_id'] : 0;
    
    if (!$consumer_id) {
        echo json_encode(['success' => false, 'error' => 'Missing or invalid consumer_id']);
        exit;
    }
    
    try {
        // Fetch notifications for the consumer using exact ENUM value
        // Ensure recipient_type matches the enum value exactly: 'Consumer'
        $stmt = $pdo->prepare("
            SELECT 
                notification_id,
                recipient_type,
                recipient_id,
                message,
                status,
                created_at
            FROM notifications 
            WHERE recipient_type = 'Consumer' AND recipient_id = ? 
            ORDER BY created_at DESC
        ");
        $stmt->execute([$consumer_id]);
        $notifications = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Log for debugging (remove in production)
        error_log("DEBUG get_notifications: Found " . count($notifications) . " notifications for consumer_id: $consumer_id");
        if (count($notifications) > 0) {
            error_log("DEBUG get_notifications: First notification - recipient_type: " . ($notifications[0]['recipient_type'] ?? 'NULL') . ", recipient_id: " . ($notifications[0]['recipient_id'] ?? 'NULL'));
        }
        
        echo json_encode(['success' => true, 'notifications' => $notifications]);
    } catch(PDOException $e) {
        error_log("ERROR get_notifications: " . $e->getMessage());
        error_log("ERROR get_notifications: Error Info: " . json_encode($e->errorInfo ?? []));
        echo json_encode(['success' => false, 'error' => 'Failed to fetch notifications: ' . $e->getMessage()]);
    }
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Mark notification as read using exact ENUM value
    $data = json_decode(file_get_contents('php://input'), true);
    $notification_id = $data['notification_id'] ?? null;
    $consumer_id = $data['consumer_id'] ?? null;
    
    if (!$notification_id || !$consumer_id) {
        echo json_encode(['success' => false, 'error' => 'Missing notification_id or consumer_id']);
        exit;
    }
    
    try {
        $stmt = $pdo->prepare("UPDATE notifications SET status = 'Read' WHERE notification_id = ? AND recipient_type = 'Consumer' AND recipient_id = ?");
        $stmt->execute([$notification_id, $consumer_id]);
        
        if ($stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => 'Notification marked as read']);
        } else {
            echo json_encode(['success' => false, 'error' => 'Notification not found']);
        }
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Failed to update notification: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?> 
