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
} catch(PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $distributor_id = $_GET['distributor_id'] ?? null;
    
    if (!$distributor_id) {
        echo json_encode(['success' => false, 'error' => 'Missing distributor_id']);
        exit;
    }
    
    try {
        // Fetch notifications for the distributor using exact ENUM value
        $stmt = $pdo->prepare("
            SELECT * FROM notifications 
            WHERE recipient_type = 'Distributor' AND recipient_id = ? 
            ORDER BY created_at DESC
        ");
        $stmt->execute([$distributor_id]);
        $notifications = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        echo json_encode(['success' => true, 'notifications' => $notifications]);
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Failed to fetch notifications: ' . $e->getMessage()]);
    }
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Mark notification as read using exact ENUM value
    $data = json_decode(file_get_contents('php://input'), true);
    $notification_id = $data['notification_id'] ?? null;
    $distributor_id = $data['distributor_id'] ?? null;
    
    if (!$notification_id || !$distributor_id) {
        echo json_encode(['success' => false, 'error' => 'Missing notification_id or distributor_id']);
        exit;
    }
    
    try {
        $stmt = $pdo->prepare("UPDATE notifications SET status = 'Read' WHERE notification_id = ? AND recipient_type = 'Distributor' AND recipient_id = ?");
        $stmt->execute([$notification_id, $distributor_id]);
        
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
