<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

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

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $distributor_id   = $data['distributor_id'] ?? null;
    $name             = $data['name'] ?? null;
    $email            = $data['email'] ?? null;
    $phone            = $data['phone'] ?? null;
    // Optional password change fields
    $old_password     = $data['old_password'] ?? null;
    $new_password     = $data['new_password'] ?? null;
    $confirm_password = $data['confirm_password'] ?? null;
    
    if (!$distributor_id || !$name || !$email) {
        echo json_encode(['success' => false, 'error' => 'Missing required fields']);
        exit;
    }
    
    // Validate email format
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(['success' => false, 'error' => 'Invalid email format']);
        exit;
    }
    
    try {
        // Check if distributor exists and fetch current password
        $stmt = $pdo->prepare("SELECT distributor_id, password FROM distributor WHERE distributor_id = ?");
        $stmt->execute([$distributor_id]);
        $current = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$current) {
            echo json_encode(['success' => false, 'error' => 'Distributor not found']);
            exit;
        }
        
        // Check if email is already taken by another distributor
        $stmt = $pdo->prepare("SELECT distributor_id FROM distributor WHERE email = ? AND distributor_id != ?");
        $stmt->execute([$email, $distributor_id]);
        
        if ($stmt->fetch()) {
            echo json_encode(['success' => false, 'error' => 'Email is already taken by another account']);
            exit;
        }
        
        // Build dynamic update (name/email/phone always allowed)
        $fields = ['name = ?', 'email = ?', 'phone = ?'];
        $params = [$name, $email, $phone];

        // Password change (optional): if any password fields provided, require all
        $wantsPasswordChange = ($old_password !== null || $new_password !== null || $confirm_password !== null);
        if ($wantsPasswordChange) {
            if ($old_password === null || $new_password === null || $confirm_password === null) {
                echo json_encode(['success' => false, 'error' => 'Provide old_password, new_password, confirm_password']);
                exit;
            }
            // Determine if stored password is hashed
            $stored = (string)($current['password'] ?? '');
            $isHashed = password_get_info($stored)['algo'] !== 0;
            $oldMatches = $isHashed ? password_verify($old_password, $stored) : ($old_password === $stored);
            if (!$oldMatches) {
                echo json_encode(['success' => false, 'error' => 'Old password is incorrect']);
                exit;
            }
            if ($new_password !== $confirm_password) {
                echo json_encode(['success' => false, 'error' => 'New passwords do not match']);
                exit;
            }
            if (strlen($new_password) < 6) {
                echo json_encode(['success' => false, 'error' => 'New password must be at least 6 characters']);
                exit;
            }
            $fields[] = 'password = ?';
            $params[] = password_hash($new_password, PASSWORD_DEFAULT);
        }

        $params[] = $distributor_id;
        $sql = 'UPDATE distributor SET ' . implode(', ', $fields) . ' WHERE distributor_id = ?';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        
        echo json_encode(['success' => true, 'message' => 'Profile updated successfully']);
        
    } catch(PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
    }
} else {
    echo json_encode(['success' => false, 'error' => 'Invalid request method']);
}
?> 
