<?php
// Suppress any warnings/notices that might corrupt JSON output
error_reporting(E_ALL);
ini_set('display_errors', 0);

// Start output buffering to catch any unexpected output
ob_start();

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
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
        error_log("Unexpected output from db.php in get_consumer_profile: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response

    // Get consumer_id from query string
    $consumer_id = isset($_GET['consumer_id']) ? intval($_GET['consumer_id']) : 0;
    if (!$consumer_id) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Missing consumer_id']);
        exit;
    }

    // Fetch user info - using correct column names: full_name and contact_number
    $stmt = $pdo->prepare('SELECT consumer_id, full_name, email, contact_number, profile_pic FROM consumer WHERE consumer_id = ?');
    $stmt->execute([$consumer_id]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($user) {
        // Map to expected frontend field names with fallbacks for backward compatibility
        $user['name'] = $user['full_name'] ?? '';
        $user['phone'] = $user['contact_number'] ?? '';
        
        // Handle profile_pic: convert BLOB to base64 (matching web version - account.php lines 187-223)
        if (isset($user['profile_pic']) && $user['profile_pic'] !== null && $user['profile_pic'] !== '') {
            $profileBlob = $user['profile_pic'];
            
            // Handle both string and binary data (PDO may return as stream)
            if (is_resource($profileBlob)) {
                $profileBlob = stream_get_contents($profileBlob);
            }
            
            // Check if it's valid binary data (at least 10 bytes for a minimal image)
            if (is_string($profileBlob) && strlen($profileBlob) > 10) {
                // Detect image type from magic bytes (matching web version logic)
                $imgType = 'png'; // default
                $firstBytes = substr($profileBlob, 0, 12);
                
                if (substr($firstBytes, 0, 2) === "\xFF\xD8") {
                    $imgType = 'jpeg';
                } elseif (substr($firstBytes, 0, 4) === "\x89PNG") {
                    $imgType = 'png';
                } elseif (substr($firstBytes, 0, 4) === "RIFF" && substr($firstBytes, 8, 4) === "WEBP") {
                    $imgType = 'webp';
                }
                
                // Return as base64 data URI (matching web version format)
                $user['profile_pic'] = 'data:image/' . $imgType . ';base64,' . base64_encode($profileBlob);
                $user['profile_pic_base64'] = base64_encode($profileBlob); // Also provide raw base64 for convenience
            } else {
                // Invalid or empty profile pic
                $user['profile_pic'] = null;
                $user['profile_pic_base64'] = null;
            }
        } else {
            $user['profile_pic'] = null;
            $user['profile_pic_base64'] = null;
        }
        
        // Get user address
        $address = null;
        $addrStmt = $pdo->prepare("SELECT * FROM address WHERE consumer_id = ? AND is_default = 1 LIMIT 1");
        $addrStmt->execute([$consumer_id]);
        $address = $addrStmt->fetch(PDO::FETCH_ASSOC);
        
        // If no default address, get any address
        if (!$address) {
            $addrStmt2 = $pdo->prepare("SELECT * FROM address WHERE consumer_id = ? LIMIT 1");
            $addrStmt2->execute([$consumer_id]);
            $address = $addrStmt2->fetch(PDO::FETCH_ASSOC);
        }
        
        $user['address'] = $address;
        
        ob_end_clean();
        echo json_encode(['success' => true, 'user' => $user]);
    } else {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'User not found.']);
    }
    
} catch (Exception $e) {
    // Clean any output buffer
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Server error: ' . $e->getMessage()]);
    exit;
} catch (Error $e) {
    // Clean any output buffer
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Server error: ' . $e->getMessage()]);
    exit;
}
