<?php

// Start output buffering to catch any unexpected output
ob_start();

error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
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
        error_log("Unexpected output from db.php in update_payment_status: " . substr($dbOutput, 0, 100));
    }
    ob_start(); // Restart buffer for our response
} catch (Exception $e) {
    ob_end_clean();
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit;
}

$rawInput = file_get_contents('php://input');
$payload = json_decode($rawInput, true);
if (!is_array($payload)) {
    $payload = $_POST;
}

$delivery_id = isset($payload['delivery_id']) ? intval($payload['delivery_id']) : 0;
$distributor_id = isset($payload['distributor_id']) ? intval($payload['distributor_id']) : 0;
$status = isset($payload['payment_status']) ? strtolower(trim($payload['payment_status'])) : '';
$payment_amount = isset($payload['payment_amount']) && $payload['payment_amount'] !== '' ? floatval($payload['payment_amount']) : null;
$partial_payment = isset($payload['partial_payment']) && $payload['partial_payment'] !== '' ? floatval($payload['partial_payment']) : null;
$unpaid_reason = isset($payload['unpaid_reason']) ? trim($payload['unpaid_reason']) : null;

if ($delivery_id <= 0 || $distributor_id <= 0) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Missing delivery_id or distributor_id'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (!in_array($status, ['paid', 'unpaid', 'outstanding'], true)) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Invalid payment_status'], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($status === 'paid' && $payment_amount !== null && $payment_amount < 0) {
    ob_end_clean();
    echo json_encode(['success' => false, 'message' => 'Payment amount must be positive'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    // Verify the delivery record belongs to this distributor
    $stmt = $pdo->prepare("
        SELECT 
            dr.delivery_id,
            dr.payment_status,
            dr.payment_amount,
            dr.payment_received,
            dr.unpaid_reason,
            dr.outstanding_balance,
            o.total_amount AS total_price
        FROM delivery_record dr
        JOIN orders o ON dr.order_id = o.order_id
        JOIN shop s ON o.shop_id = s.shop_id
        WHERE dr.delivery_id = :delivery_id AND s.distributor_id = :distributor_id
        LIMIT 1
    ");

    $stmt->execute([
        'delivery_id' => $delivery_id,
        'distributor_id' => $distributor_id
    ]);

    $record = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$record) {
        ob_end_clean();
        echo json_encode(['success' => false, 'message' => 'Delivery record not found for this distributor'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Determine payment values based on status
    $total_amount = $record['payment_amount'] ?? $record['total_price'] ?? 0;
    
    if ($status === 'paid') {
        $payment_received = 1;
        if ($payment_amount === null) {
            $payment_amount = $total_amount;
        }
        $outstanding_balance = 0; // Fully paid, no outstanding balance
        $unpaid_reason = null;
    } else if ($status === 'outstanding') {
        $payment_received = 0; // Not fully paid
        if ($partial_payment === null || $partial_payment <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'message' => 'Partial payment amount is required for outstanding balance'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if ($payment_amount === null) {
            $payment_amount = $total_amount;
        }
        // Calculate outstanding balance: total amount - partial payment received
        $outstanding_balance = $payment_amount - $partial_payment;
        if ($outstanding_balance <= 0) {
            ob_end_clean();
            echo json_encode(['success' => false, 'message' => 'Partial payment must be less than total amount. Use "paid" status for full payment.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        // Keep unpaid_reason if it exists, or set a default
        if ($unpaid_reason === '') {
            $unpaid_reason = $record['unpaid_reason'] ?? 'Partial payment received';
        }
    } else {
        // unpaid status
        $payment_received = 0;
        if ($payment_amount === null) {
            $payment_amount = $total_amount;
        }
        $outstanding_balance = $payment_amount; // Full amount is outstanding
        if ($unpaid_reason === '') {
            $unpaid_reason = null;
        }
    }

    // Update the payment status
    $update = $pdo->prepare("
        UPDATE delivery_record
        SET payment_status = :status,
            payment_received = :received,
            payment_amount = :amount,
            outstanding_balance = :outstanding,
            unpaid_reason = :reason
        WHERE delivery_id = :delivery_id
    ");

    $update->execute([
        'status' => $status,
        'received' => $payment_received,
        'amount' => $payment_amount,
        'outstanding' => $outstanding_balance,
        'reason' => $unpaid_reason,
        'delivery_id' => $delivery_id
    ]);

    ob_end_clean();
    echo json_encode([
        'success' => true,
        'message' => 'Payment status updated successfully',
        'record' => [
            'delivery_id' => $delivery_id,
            'payment_status' => $status,
            'payment_amount' => $payment_amount,
            'payment_received' => $payment_received,
            'outstanding_balance' => $outstanding_balance,
            'unpaid_reason' => $unpaid_reason,
        ]
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
} catch (PDOException $e) {
    error_log("Update payment status PDO error: " . $e->getMessage());
    ob_end_clean();
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Database error: ' . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
    exit;
} catch (Exception $e) {
    error_log("Update payment status error: " . $e->getMessage());
    ob_end_clean();
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => 'Error: ' . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
