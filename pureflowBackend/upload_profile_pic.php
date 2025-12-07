<?php
// Suppress any warnings/notices that might corrupt JSON output
error_reporting(E_ALL);
ini_set('display_errors', 0);

// Start output buffering to catch any unexpected output
ob_start();

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    exit(0);
}

try {
    // Include database connection
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        error_log("Unexpected output from db.php in upload_profile_pic: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $consumer_id = $_POST['consumer_id'] ?? null;
    $profilePicData = null;
    
    // Handle file upload (matching web version logic)
    if (isset($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
        $profilePicData = file_get_contents($_FILES['file']['tmp_name']);
    } else {
        // Support base64 JSON upload (for mobile apps)
        $json = json_decode(file_get_contents('php://input'), true);
        if ($json && isset($json['consumer_id'])) {
            $consumer_id = $json['consumer_id'] ?? null;
            $base64 = $json['image_base64'] ?? $json['profile_pic'] ?? null;
            if ($base64) {
                // Remove data URI prefix if present
                if (strpos($base64, ',') !== false) {
                    $base64 = explode(',', $base64, 2)[1];
                }
                $profilePicData = base64_decode($base64, true);
                if ($profilePicData === false) {
                    ob_end_clean();
                    echo json_encode(['success' => false, 'message' => 'Invalid base64 image data.']);
                    exit;
                }
            }
        }
    }
    
    if (!$consumer_id) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing consumer_id.']);
        exit;
    }
    
    if (!$profilePicData || strlen($profilePicData) === 0) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing file or image data.']);
        exit;
    }
    
    // Validate image size (max 2MB like web version)
    if (strlen($profilePicData) > 2 * 1024 * 1024) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Image size exceeds 2MB limit.']);
        exit;
    }
    
    // Update database with binary data (matching web version - account.php line 50-60)
    try {
        $stmt = $pdo->prepare('UPDATE consumer SET profile_pic = ? WHERE consumer_id = ?');
        // Use stream for reliable LOB binding (matching upload_shop_photo.php pattern)
        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $profilePicData);
        rewind($stream);
        $stmt->bindParam(1, $stream, PDO::PARAM_LOB);
        $stmt->bindValue(2, $consumer_id, PDO::PARAM_INT);
        $stmt->execute();
        fclose($stream);
        
        ob_end_clean();
        // Return base64 encoded version for mobile app convenience
        echo json_encode([
            'success' => true, 
            'profile_pic_base64' => base64_encode($profilePicData),
            'message' => 'Profile picture updated successfully.'
        ]);
    } catch (Exception $e) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Failed to update profile picture: ' . $e->getMessage()]);
    }
    exit;
}
ob_end_clean();
echo json_encode(['success' => false, 'message' => 'Invalid request method.']); 
