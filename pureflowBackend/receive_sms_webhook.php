<?php
/**
 * SMS Webhook Handler - Receives SMS from SMS Gate and processes orders
 * Parses order details in the format:
 * Gallon (quantity): 2
 * Gallon type (Round Container, Container W/ faucet, Slim Container): Round Container
 */

// Start output buffering
ob_start();

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    ob_end_clean();
    http_response_code(204);
    exit;
}

// Debug logging setup
$logFile = __DIR__ . '/sms_inbox_log.txt';
$timestamp = date('Y-m-d H:i:s');

function log_sms($content) {
    global $logFile, $timestamp;
    // Ensure directory is writable, create file if it doesn't exist
    $logDir = dirname($logFile);
    if (!is_dir($logDir)) {
        @mkdir($logDir, 0755, true);
    }
    // Try to write log, suppress errors if permissions issue
    @file_put_contents($logFile, "[$timestamp] $content\n", FILE_APPEND);
    // Also log to PHP error log as backup
    error_log("SMS Webhook: $content");
}

// Database connection
try {
    require_once __DIR__ . '/db.php';
    // Clear any unexpected output from db.php
    $dbOutput = ob_get_clean();
    if (!empty(trim($dbOutput))) {
        log_sms("Unexpected output from db.php: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    log_sms("Database connection failed: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed']);
    exit;
}

// Log that webhook file was accessed
log_sms("=== WEBHOOK FILE ACCESSED ===");
log_sms("Request Method: " . $_SERVER['REQUEST_METHOD']);
log_sms("Request URI: " . ($_SERVER['REQUEST_URI'] ?? 'N/A'));

// Handle webhook POST request
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    log_sms("=========================================");
    log_sms("=== NEW WEBHOOK REQUEST RECEIVED ===");
    log_sms("=========================================");
    log_sms("Request Time: " . date('Y-m-d H:i:s'));
    log_sms("Request Method: " . $_SERVER['REQUEST_METHOD']);
    log_sms("Request URI: " . ($_SERVER['REQUEST_URI'] ?? 'N/A'));
    
    $rawData = file_get_contents("php://input");
    log_sms("Raw input length: " . strlen($rawData));
    log_sms("Raw input (first 1000 chars): " . substr($rawData, 0, 1000));
    
    $data = json_decode($rawData, true);
    log_sms("JSON decode success: " . (json_last_error() === JSON_ERROR_NONE ? 'YES' : 'NO - ' . json_last_error_msg()));
    log_sms("Decoded data keys: " . json_encode(array_keys($data ?? [])));
    
    $sender = null;
    $message = null;
    
    // Extract data from webhook payload - handle multiple structures
    $recipient_number = null; // The number that RECEIVED the SMS (SMS Gate number)
    
    // Log full payload for debugging
    log_sms("Full payload structure: " . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    
    if (isset($data['payload']['message']) && isset($data['payload']['phoneNumber'])) {
        $sender = trim($data['payload']['phoneNumber']);
        $message = trim($data['payload']['message']);
        // Check for recipient/to number in payload - try multiple possible fields
        // SMS Gate might send recipient in different fields - check all possibilities
        $recipient_number = null;
        if (isset($data['payload']['to'])) {
            $recipient_number = trim($data['payload']['to']);
        } elseif (isset($data['payload']['recipient'])) {
            $recipient_number = trim($data['payload']['recipient']);
        } elseif (isset($data['payload']['recipientNumber'])) {
            $recipient_number = trim($data['payload']['recipientNumber']);
        } elseif (isset($data['payload']['deviceId'])) {
            // If recipient not found, check if we can get it from deviceId mapping
            // For now, we'll log it but not use it for routing
            log_sms("Device ID found in payload: " . $data['payload']['deviceId']);
        }
        // Also check root level
        if (!$recipient_number) {
            if (isset($data['to'])) {
                $recipient_number = trim($data['to']);
            } elseif (isset($data['recipient'])) {
                $recipient_number = trim($data['recipient']);
            } elseif (isset($data['recipientNumber'])) {
                $recipient_number = trim($data['recipientNumber']);
            }
        }
        log_sms("Using payload structure: payload.message and payload.phoneNumber");
    } elseif (isset($data['message']) && isset($data['phoneNumber'])) {
        $sender = trim($data['phoneNumber']);
        $message = trim($data['message']);
        $recipient_number = isset($data['to']) ? trim($data['to']) : 
                           (isset($data['recipient']) ? trim($data['recipient']) : null);
        log_sms("Using root structure: message and phoneNumber");
    } else {
        log_sms("ERROR: Could not extract sender/message from payload. Available keys: " . json_encode(array_keys($data ?? [])));
        ob_end_clean();
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid payload structure']);
        exit;
    }
    
    log_sms("Extracted: sender='$sender', recipient='$recipient_number', message_length=" . strlen($message ?? ''));
    log_sms("Message preview: " . substr($message ?? '', 0, 100));
    
    // -----------------------------------------------------------------
    // STEP 0: FILTER OUT PROMOTIONAL/SYSTEM MESSAGES
    // -----------------------------------------------------------------
    // Skip messages from carriers/system (e.g., "TNT", "Smart", "Globe")
    // and messages that don't look like orders
    $skipCarriers = ['TNT', 'SMART', 'GLOBE', 'SUN', 'DITO', 'TM', 'TALK N TEXT', 'TNT SMART', 'GLOBE TELECOM'];
    $senderUpper = strtoupper(trim($sender ?? ''));
    
    if (in_array($senderUpper, $skipCarriers) || preg_match('/^(TNT|SMART|GLOBE|SUN|DITO|TM)/i', $senderUpper)) {
        log_sms("Skipping promotional/system message from carrier: '$sender'");
        ob_end_clean();
        http_response_code(200);
        echo json_encode(['success' => true, 'skipped' => 'promotional_message']);
        exit;
    }
    
    // Skip if sender is not a valid phone number (contains letters, not numeric)
    // Valid phone numbers should be digits with optional + prefix
    $cleanSender = preg_replace('/[\s\-]/', '', $sender ?? '');
    if (!preg_match('/^\+?\d{10,15}$/', $cleanSender)) {
        log_sms("Skipping message from non-phone sender: '$sender' (cleaned: '$cleanSender')");
        ob_end_clean();
        http_response_code(200);
        echo json_encode(['success' => true, 'skipped' => 'invalid_sender']);
        exit;
    }
    
    // Skip messages that don't contain order keywords (promotional messages)
    $orderKeywords = ['gallon', 'quantity', 'container', 'order', 'quatity']; // Include typo
    $messageLower = strtolower($message ?? '');
    $hasOrderKeywords = false;
    foreach ($orderKeywords as $keyword) {
        if (stripos($messageLower, $keyword) !== false) {
            $hasOrderKeywords = true;
            break;
        }
    }
    
    if (!$hasOrderKeywords) {
        log_sms("Skipping message - no order keywords found. Message preview: " . substr($message ?? '', 0, 50));
        ob_end_clean();
        http_response_code(200);
        echo json_encode(['success' => true, 'skipped' => 'not_an_order']);
        exit;
    }
    
    if ($sender && $message) {
        $status = 'Pending';
        // NOTE: target_distributor_phone will be set in routing logic below - DO NOT use sender here!
        $target_distributor_phone = null; // Will be set based on recipient_number or phone_from_message
        $order_message = $message;
        $container_type_id = null;
        $quantity = null;
        $db_shop_id = 1; // Default fallback
        $distributor_match_found = false;
        $gallon_type_name = null;
        
        // -----------------------------------------------------------------
        // STEP A: PARSE MESSAGE FOR ORDER DETAILS (NEW FORMAT)
        // -----------------------------------------------------------------
        
        // 1. Try to find a phone number on the first line for routing (optional)
        // If consumer includes shop contact number in message, use it for routing
        // Priority: recipient > phone in message > sender
        
        log_sms("Original message (first 200 chars): " . substr($message, 0, 200));
        
        $phone_from_message = null;
        
        // Check for phone number at the start of message - try multiple patterns
        // Pattern 1: Simple pattern from web version (order_text.php) - phone number on first line (e.g., 09454566364)
        if (preg_match('/^\+?(\d{10,12})\s*[\r\n]/', $message, $phone_matches)) {
            $phone_from_message = trim($phone_matches[1]);
            log_sms("Found phone number (web version pattern) in message body: '$phone_from_message'");
        }
        // Pattern 2: Phone number at start with newline after (09304257288\n)
        elseif (preg_match('/^(\+?0?9\d{9}|\+?63\d{10})\s*[\r\n]/i', $message, $phone_matches)) {
            $phone_from_message = trim($phone_matches[1]);
            log_sms("Found phone number (pattern 2) in message body: '$phone_from_message'");
        } 
        // Pattern 3: Phone number at start followed by text (09304257288 Gallon...)
        elseif (preg_match('/^(\+?0?9\d{9}|\+?63\d{10})\s+/i', $message, $phone_matches)) {
            $phone_from_message = trim($phone_matches[1]);
            log_sms("Found phone number (pattern 3) at start of message: '$phone_from_message'");
        }
        // Pattern 4: Just phone number at start (must be 11 digits like 09304257288)
        elseif (preg_match('/^(\+?0?9\d{9}|\+?63\d{10}|\d{11})/i', $message, $phone_matches)) {
            $phone_from_message = trim($phone_matches[1]);
            log_sms("Found phone number (pattern 4) at start: '$phone_from_message'");
        }
        
        // Set routing priority: recipient > phone in message > DO NOT USE SENDER
        // Priority 1: Recipient number (SMS Gate SIM number - most reliable for routing to correct shop)
        // Priority 2: Phone number in message body (explicitly specified by consumer)
        // Priority 3: DO NOT use sender - sender is the consumer, not the shop!
        if ($recipient_number) {
            $target_distributor_phone = $recipient_number;
            log_sms("Using recipient number for routing: $recipient_number (SMS was sent TO this number - HIGHEST PRIORITY)");
        } elseif ($phone_from_message) {
            $target_distributor_phone = $phone_from_message;
            // Remove phone number from message for cleaner parsing
            $message = preg_replace('/^' . preg_quote($phone_from_message, '/') . '\s*/i', '', $message, 1);
            log_sms("Using phone number from message body for routing: $target_distributor_phone (explicitly specified by consumer)");
            log_sms("Message after removing phone: " . substr($message, 0, 100));
        } else {
            // CRITICAL: DO NOT use sender's number for routing - that's the consumer, not the shop!
            // If we can't determine which shop to route to, we need to fail routing
            $target_distributor_phone = null;
            log_sms("ERROR: Cannot determine routing - recipient_number is NULL and no phone number found in message body. Sender ($sender) is the consumer, NOT the shop number!");
        }
        
        // 2. Parse NEW FORMAT: "Gallon (quantity): 2" or "Gallon (quatity): 2" (handle typo)
        // Handle both "quantity" and "quatity" typos, with flexible spacing
        if (preg_match('/Gallon\s*\(q[ua]+nt?it?y\)\s*:\s*(\d+)/i', $message, $qty_matches)) {
            $quantity = intval($qty_matches[1]);
            log_sms("Parsed quantity: $quantity");
        }
        
        // 3. Parse NEW FORMAT: "Gallon type (...): Round Container"
        // Matches: "Gallon type (Round Container, Container W/ faucet, Slim Container): Round Container"
        if (preg_match('/Gallon\s*type\s*\([^\)]+\)\s*:\s*([^\r\n]+)/i', $message, $type_matches)) {
            $gallon_type_name = trim($type_matches[1]);
            log_sms("Parsed gallon type name: $gallon_type_name");
            
            // Map gallon type name to container_type_id
            try {
                // Normalize the type name for matching (case-insensitive, handle variations)
                $normalized_type = trim($gallon_type_name);
                
                // Handle common variations
                $type_variations = [
                    'Round Container' => 'Round Container',
                    'Container W/ faucet' => 'Container W/ faucet',
                    'Container W/ Faucet' => 'Container W/ faucet',
                    'Container with faucet' => 'Container W/ faucet',
                    'Slim Container' => 'Slim Container',
                ];
                
                // Try exact match first (case-insensitive)
                $lookupStmt = $pdo->prepare("SELECT container_type_id FROM container_type WHERE LOWER(TRIM(type)) = LOWER(?) LIMIT 1");
                $lookupStmt->execute([$normalized_type]);
                $type_row = $lookupStmt->fetch(PDO::FETCH_ASSOC);
                
                if ($type_row) {
                    $container_type_id = intval($type_row['container_type_id']);
                    log_sms("Found container_type_id: $container_type_id for type: $normalized_type");
                } else {
                    // Try fuzzy matching with known variations
                    foreach ($type_variations as $variation => $canonical) {
                        if (stripos($normalized_type, $variation) !== false || stripos($variation, $normalized_type) !== false) {
                            $lookupStmt = $pdo->prepare("SELECT container_type_id FROM container_type WHERE LOWER(TRIM(type)) = LOWER(?) LIMIT 1");
                            $lookupStmt->execute([$canonical]);
                            $type_row = $lookupStmt->fetch(PDO::FETCH_ASSOC);
                            if ($type_row) {
                                $container_type_id = intval($type_row['container_type_id']);
                                log_sms("Found container_type_id via variation: $container_type_id for type: $normalized_type");
                                break;
                            }
                        }
                    }
                }
                
                // If still not found, try partial match
                if (!$container_type_id) {
                    $partialStmt = $pdo->prepare("SELECT container_type_id, type FROM container_type WHERE LOWER(type) LIKE LOWER(?) LIMIT 1");
                    $search_term = '%' . str_replace(['/', 'W/', 'faucet'], ['', 'W', 'faucet'], $normalized_type) . '%';
                    $partialStmt->execute([$search_term]);
                    $type_row = $partialStmt->fetch(PDO::FETCH_ASSOC);
                    if ($type_row) {
                        $container_type_id = intval($type_row['container_type_id']);
                        log_sms("Found container_type_id via partial match: $container_type_id for type: $normalized_type");
                    }
                }
                
            } catch (PDOException $e) {
                log_sms("Error looking up container type: " . $e->getMessage());
            }
        }
        
        // 4. Fallback: Try to parse web version format "Container Type: X ... Quantity: Y" (from order_text.php)
        // This format is also supported as a primary format, not just fallback
        if (!$container_type_id && !$quantity) {
            // Pattern from web version: "Container Type: X ... Quantity: Y"
            $pattern = '/container\s*type:\s*(\d+).*?quantity:\s*(\d+)/si';
            if (preg_match($pattern, $message, $matches)) {
                $container_type_id = intval($matches[1]);
                $quantity = intval($matches[2]);
                $status = 'New Order';
                $order_message = "Container ID: {$container_type_id}, Quantity: {$quantity}";
                log_sms("Parsed web version format - container_type_id: $container_type_id, quantity: $quantity");
            }
        }
        
        // Update status if we have valid order details
        if ($container_type_id && $quantity) {
            $status = 'New Order';
            $order_message = "Gallon type: " . ($gallon_type_name ?: "Type ID $container_type_id") . ", Quantity: $quantity";
        } elseif ($quantity) {
            $status = 'New Order';
            $order_message = "Quantity: $quantity" . ($gallon_type_name ? ", Type: $gallon_type_name" : "");
        }
        
        // -----------------------------------------------------------------
        // STEP B: FIND DISTRIBUTOR/SHOP BASED ON PHONE NUMBER
        // -----------------------------------------------------------------
        log_sms("=== ROUTING LOGIC START ===");
        log_sms("target_distributor_phone (original): '$target_distributor_phone'");
        log_sms("recipient_number: '$recipient_number'");
        log_sms("phone_from_message: '$phone_from_message'");
        log_sms("sender: '$sender'");
        
        // CRITICAL: If we don't have a target phone number, routing cannot proceed
        if (empty($target_distributor_phone)) {
            log_sms("ERROR: Cannot route order - no target phone number available (recipient_number is NULL and no phone in message body)");
            log_sms("Routing will fail and default to shop_id=1");
            // Continue with routing logic but it will fail
            $target_distributor_phone = ''; // Set to empty string so normalization works
        }
        
        // Normalize phone number for matching (remove +63, 0, spaces, dashes)
        $normalized_target = preg_replace('/^\+?63|^0/', '', $target_distributor_phone);
        $normalized_target = preg_replace('/[\s\-]/', '', $normalized_target);
        $normalized_target_10digit = preg_replace('/^63/', '', $normalized_target); // Also try without 63 prefix
        
        log_sms("Searching for shop with contact_number matching: '$normalized_target' (10-digit: '$normalized_target_10digit')");
        
        // Also log all shops for debugging
        try {
            $debugStmt = $pdo->query("SELECT shop_id, name, contact_number FROM shop ORDER BY shop_id");
            $allShops = $debugStmt->fetchAll(PDO::FETCH_ASSOC);
            log_sms("All shops in database: " . json_encode($allShops, JSON_UNESCAPED_UNICODE));
        } catch (PDOException $e) {
            log_sms("Could not fetch all shops for debugging: " . $e->getMessage());
        }
        
        try {
            // Build search variants - try all possible formats
            $search_variants = [
                $target_distributor_phone,              // Original: '09304257288'
                $normalized_target,                     // Without leading 0: '9304257288'
                '0' . $normalized_target,               // With leading 0: '09304257288'
                '63' . $normalized_target,              // With 63: '639304257288'
                '+63' . $normalized_target,             // With +63: '+639304257288'
                $normalized_target_10digit,             // 10-digit variant
            ];
            
            // Remove duplicates
            $search_variants = array_unique($search_variants);
            log_sms("Search variants: " . json_encode($search_variants));
            
            // FIRST: Try exact match against shop's contact_number
            // Database has '09304257288' - match by comparing last 10 digits (normalized)
            // Extract last 10 digits from normalized_target for matching
            $last10digits = substr(preg_replace('/\D/', '', $normalized_target), -10); // Get last 10 digits
            
            log_sms("Matching using last 10 digits: '$last10digits'");
            
            // Query: Match by comparing last 10 digits of contact_number
            // This handles: '09304257288', '9304257288', '+639304257288', etc.
            $stmt = $pdo->prepare("
                SELECT s.shop_id, s.distributor_id, s.contact_number, d.distributor_id 
                FROM shop s 
                JOIN distributor d ON s.distributor_id = d.distributor_id
                WHERE RIGHT(REPLACE(REPLACE(REPLACE(s.contact_number, '+', ''), ' ', ''), '-', ''), 10) = ?
                LIMIT 1
            ");
            
            $stmt->execute([$last10digits]);
            $shop_data = $stmt->fetch(PDO::FETCH_ASSOC);
            
            if ($shop_data) {
                $db_shop_id = intval($shop_data['shop_id']);
                $distributor_match_found = true;
                log_sms("✓ Found shop via contact_number - shop_id: $db_shop_id, contact_number in DB: '" . ($shop_data['contact_number'] ?? 'NULL') . "'");
                } else {
                    log_sms("✗ No exact match found with last 10 digits. Trying LIKE search...");
                    
                    // Try LIKE search as fallback (search for phone number anywhere in contact_number)
                    $stmt = $pdo->prepare("
                        SELECT s.shop_id, s.distributor_id, s.contact_number, d.distributor_id 
                        FROM shop s 
                        JOIN distributor d ON s.distributor_id = d.distributor_id
                        WHERE REPLACE(REPLACE(REPLACE(s.contact_number, '+', ''), ' ', ''), '-', '') LIKE ?
                    ");
                    $stmt->execute(['%' . $last10digits . '%']);
                    $shop_data = $stmt->fetch(PDO::FETCH_ASSOC);
                    
                    if ($shop_data) {
                        $db_shop_id = intval($shop_data['shop_id']);
                        $distributor_match_found = true;
                        log_sms("✓ Found shop via LIKE search - shop_id: $db_shop_id, contact_number in DB: '" . ($shop_data['contact_number'] ?? 'NULL') . "'");
                    } else {
                        log_sms("✗ No shop found with contact_number containing last 10 digits: '$last10digits'");
                        
                        // FALLBACK: Try to match against distributor's phone number using last 10 digits
                        $stmt = $pdo->prepare("
                            SELECT d.distributor_id, s.shop_id, d.phone 
                            FROM distributor d 
                            JOIN shop s ON d.distributor_id = s.distributor_id 
                            WHERE RIGHT(REPLACE(REPLACE(REPLACE(d.phone, '+', ''), ' ', ''), '-', ''), 10) = ?
                            LIMIT 1
                        ");
                        $stmt->execute([$last10digits]);
                        $distributor_data = $stmt->fetch(PDO::FETCH_ASSOC);
                        
                        if ($distributor_data) {
                            $db_shop_id = intval($distributor_data['shop_id']);
                            $distributor_match_found = true;
                            log_sms("✓ Found distributor via phone - shop_id: $db_shop_id, distributor phone in DB: '" . ($distributor_data['phone'] ?? 'NULL') . "'");
                        } else {
                            log_sms("✗ No distributor found with phone matching last 10 digits: '$last10digits'");
                        }
                    }
                }
        } catch (PDOException $e) {
            log_sms("DB LOOKUP ERROR: " . $e->getMessage());
        }
        
        log_sms("=== ROUTING LOGIC END - Final shop_id: $db_shop_id, matched: " . ($distributor_match_found ? 'YES' : 'NO') . " ===");
        
        // -----------------------------------------------------------------
        // STEP C: SAVE ORDER TO DATABASE
        // -----------------------------------------------------------------
        $routing_status = $distributor_match_found ? "Routed to Shop ID {$db_shop_id}" : "FAILED to route (Shop ID 1)";
        
        // Log all values before insert
        log_sms("=== ATTEMPTING DATABASE INSERT ===");
        log_sms("shop_id: $db_shop_id");
        log_sms("sender: $sender");
        log_sms("message: " . substr($order_message, 0, 100));
        log_sms("quantity: " . ($quantity ?: 0));
        log_sms("container_type_id: " . ($container_type_id ?? 'NULL'));
        log_sms("status: $status");
        log_sms("routing_status: $routing_status");
        
        try {
            $stmt = $pdo->prepare("INSERT INTO sms_orders (consumer_id, shop_id, container_type_id, sender_phone_number, message, quantity, total_price, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())");
            
            $insertParams = [
                NULL, // consumer_id
                $db_shop_id,
                $container_type_id, // Can be NULL if not parsed
                $sender,
                $order_message,
                $quantity ?: 0, // Default to 0 if not parsed
                0, // total_price
                $status
            ];
            
            log_sms("Insert params: " . json_encode($insertParams));
            $stmt->execute($insertParams);
            
            $inserted_id = $pdo->lastInsertId();
                log_sms("DB INSERT Success: {$routing_status}. Order ID: {$inserted_id}. Sender: $sender, Shop ID: $db_shop_id, Container Type ID: " . ($container_type_id ?: 'NULL') . ", Quantity: " . ($quantity ?: 'NULL'));
            
            ob_end_clean();
            http_response_code(200);
            echo json_encode(['success' => true, 'order_id' => $inserted_id, 'shop_id' => $db_shop_id, 'routed' => $distributor_match_found]);
            exit;
            
        } catch (PDOException $e) {
            log_sms("DB ERROR - INSERT FAIL: " . $e->getMessage());
            ob_end_clean();
            http_response_code(500);
            echo json_encode(['success' => false, 'error' => 'Database error: ' . $e->getMessage()]);
            exit;
        }
        
    } else {
        log_sms("INVALID PAYLOAD: Missing message/phoneNumber");
        ob_end_clean();
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid payload - missing message or phoneNumber']);
        exit;
    }
} else {
    log_sms("=== NON-POST REQUEST ===");
    log_sms("Method: " . $_SERVER['REQUEST_METHOD']);
    ob_end_clean();
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Only POST method allowed']);
    exit;
}

