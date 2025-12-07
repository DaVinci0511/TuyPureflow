<?php
/**
 * Helper script to check and update shop contact_number to match SMS Gate SIM
 * Usage: https://tuypureflow.com/pureflowBackend/check_and_update_shop_contact.php?action=check
 *        https://tuypureflow.com/pureflowBackend/check_and_update_shop_contact.php?action=update&shop_id=4&contact_number=09197511005
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

try {
    require_once __DIR__ . '/db.php';
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

$action = $_GET['action'] ?? 'check';
$target_contact = '09197511005'; // Your SMS Gate SIM number

if ($action === 'check') {
    // Check which shop has this contact_number
    try {
        // Extract last 10 digits for matching
        $last10digits = substr(preg_replace('/\D/', '', $target_contact), -10); // 9197511005
        
        $stmt = $pdo->prepare("
            SELECT s.shop_id, s.name, s.contact_number, s.distributor_id, d.full_name as distributor_name
            FROM shop s
            LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
            WHERE RIGHT(REPLACE(REPLACE(REPLACE(s.contact_number, '+', ''), ' ', ''), '-', ''), 10) = ?
            LIMIT 1
        ");
        $stmt->execute([$last10digits]);
        $shop = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if ($shop) {
            echo json_encode([
                'success' => true,
                'message' => 'Shop found with this contact number!',
                'shop' => [
                    'shop_id' => intval($shop['shop_id']),
                    'shop_name' => $shop['name'],
                    'contact_number' => $shop['contact_number'],
                    'distributor_id' => intval($shop['distributor_id']),
                    'distributor_name' => $shop['distributor_name']
                ],
                'target_contact' => $target_contact,
                'matches' => true
            ]);
        } else {
            // Get all shops to show which one should be updated
            $allShops = $pdo->query("
                SELECT s.shop_id, s.name, s.contact_number, s.distributor_id, d.full_name as distributor_name
                FROM shop s
                LEFT JOIN distributor d ON s.distributor_id = d.distributor_id
                ORDER BY s.shop_id
            ")->fetchAll(PDO::FETCH_ASSOC);
            
            echo json_encode([
                'success' => true,
                'message' => 'No shop found with contact_number matching ' . $target_contact,
                'target_contact' => $target_contact,
                'matches' => false,
                'all_shops' => array_map(function($s) {
                    return [
                        'shop_id' => intval($s['shop_id']),
                        'shop_name' => $s['name'],
                        'contact_number' => $s['contact_number'],
                        'distributor_id' => intval($s['distributor_id']),
                        'distributor_name' => $s['distributor_name']
                    ];
                }, $allShops),
                'instructions' => 'To update a shop, use: ?action=update&shop_id=X&contact_number=09197511005'
            ]);
        }
    } catch (PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
    
} elseif ($action === 'update') {
    // Update shop contact_number
    $shop_id = isset($_GET['shop_id']) ? intval($_GET['shop_id']) : 0;
    $contact_number = isset($_GET['contact_number']) ? trim($_GET['contact_number']) : $target_contact;
    
    if ($shop_id <= 0) {
        echo json_encode(['success' => false, 'error' => 'Invalid shop_id']);
        exit;
    }
    
    if (empty($contact_number)) {
        echo json_encode(['success' => false, 'error' => 'Invalid contact_number']);
        exit;
    }
    
    try {
        // Check if shop exists
        $checkStmt = $pdo->prepare("SELECT shop_id, name, contact_number FROM shop WHERE shop_id = ?");
        $checkStmt->execute([$shop_id]);
        $shop = $checkStmt->fetch(PDO::FETCH_ASSOC);
        
        if (!$shop) {
            echo json_encode(['success' => false, 'error' => 'Shop not found']);
            exit;
        }
        
        // Update contact_number
        $updateStmt = $pdo->prepare("UPDATE shop SET contact_number = ? WHERE shop_id = ?");
        $updateStmt->execute([$contact_number, $shop_id]);
        
        echo json_encode([
            'success' => true,
            'message' => 'Shop contact_number updated successfully!',
            'shop_id' => $shop_id,
            'shop_name' => $shop['name'],
            'old_contact_number' => $shop['contact_number'],
            'new_contact_number' => $contact_number
        ]);
        
    } catch (PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
    
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid action. Use: check or update']);
}

