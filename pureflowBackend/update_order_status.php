<?php

// CORS and JSON headers

header("Access-Control-Allow-Origin: *");

header("Access-Control-Allow-Methods: GET, POST, OPTIONS");

header("Access-Control-Allow-Headers: Content-Type, Authorization");

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {

    http_response_code(204);

    exit;

}

require_once 'db.php';

// Accept JSON or x-www-form-urlencoded or query params

$raw = file_get_contents('php://input');

$json = json_decode($raw, true);

$orderId = 0;

$status = '';

$notes = '';

$riderId = 0;

$deliveryNotes = '';

$deliveryLatitude = null;

$deliveryLongitude = null;

$deliveryMethod = null;

$paymentReceived = false;

$paymentAmount = null;

$paymentStatus = 'unpaid';

$unpaidReason = null;

$failedReason = null;

$outstandingBalance = null;

if (is_array($json)) {

    $orderId = isset($json['order_id']) ? (int)$json['order_id'] : 0;

    $status = isset($json['status']) ? trim($json['status']) : '';

    $notes = isset($json['notes']) ? trim($json['notes']) : '';

    $riderId = isset($json['rider_id']) ? (int)$json['rider_id'] : 0;

    $deliveryNotes = isset($json['delivery_notes']) ? trim($json['delivery_notes']) : '';

    $deliveryLatitude = isset($json['delivery_latitude']) ? floatval($json['delivery_latitude']) : null;

    $deliveryLongitude = isset($json['delivery_longitude']) ? floatval($json['delivery_longitude']) : null;

    $deliveryMethod = isset($json['delivery_method']) ? trim($json['delivery_method']) : null;

    $paymentReceived = isset($json['payment_received']) ? (bool)$json['payment_received'] : false;

    $paymentAmount = isset($json['payment_amount']) ? floatval($json['payment_amount']) : null;

    $paymentStatus = isset($json['payment_status']) ? strtolower(trim($json['payment_status'])) : $paymentStatus;

    $unpaidReason = isset($json['unpaid_reason']) ? trim($json['unpaid_reason']) : null;

    $failedReason = isset($json['failed_reason']) ? trim($json['failed_reason']) : null;

} else if (!empty($_POST)) {

    $orderId = isset($_POST['order_id']) ? (int)$_POST['order_id'] : 0;

    $status = isset($_POST['status']) ? trim($_POST['status']) : '';

    $notes = isset($_POST['notes']) ? trim($_POST['notes']) : '';

    $riderId = isset($_POST['rider_id']) ? (int)$_POST['rider_id'] : 0;

    $deliveryNotes = isset($_POST['delivery_notes']) ? trim($_POST['delivery_notes']) : '';

    $deliveryLatitude = isset($_POST['delivery_latitude']) ? floatval($_POST['delivery_latitude']) : null;

    $deliveryLongitude = isset($_POST['delivery_longitude']) ? floatval($_POST['delivery_longitude']) : null;

    $deliveryMethod = isset($_POST['delivery_method']) ? trim($_POST['delivery_method']) : null;

    $paymentReceived = isset($_POST['payment_received']) ? (bool)$_POST['payment_received'] : false;

    $paymentAmount = isset($_POST['payment_amount']) ? floatval($_POST['payment_amount']) : null;

    $paymentStatus = isset($_POST['payment_status']) ? strtolower(trim($_POST['payment_status'])) : $paymentStatus;

    $unpaidReason = isset($_POST['unpaid_reason']) ? trim($_POST['unpaid_reason']) : null;

    $failedReason = isset($_POST['failed_reason']) ? trim($_POST['failed_reason']) : null;

} else {

    $orderId = isset($_GET['order_id']) ? (int)$_GET['order_id'] : 0;

    $status = isset($_GET['status']) ? trim($_GET['status']) : '';

    $notes = isset($_GET['notes']) ? trim($_GET['notes']) : '';

    $riderId = isset($_GET['rider_id']) ? (int)$_GET['rider_id'] : 0;

    $deliveryNotes = isset($_GET['delivery_notes']) ? trim($_GET['delivery_notes']) : '';

    $deliveryLatitude = isset($_GET['delivery_latitude']) ? floatval($_GET['delivery_latitude']) : null;

    $deliveryLongitude = isset($_GET['delivery_longitude']) ? floatval($_GET['delivery_longitude']) : null;

    $deliveryMethod = isset($_GET['delivery_method']) ? trim($_GET['delivery_method']) : null;

    $paymentReceived = isset($_GET['payment_received']) ? (bool)$_GET['payment_received'] : false;

    $paymentAmount = isset($_GET['payment_amount']) ? floatval($_GET['payment_amount']) : null;

    $paymentStatus = isset($_GET['payment_status']) ? strtolower(trim($_GET['payment_status'])) : $paymentStatus;

    $unpaidReason = isset($_GET['unpaid_reason']) ? trim($_GET['unpaid_reason']) : null;

    $failedReason = isset($_GET['failed_reason']) ? trim($_GET['failed_reason']) : null;

}

if ($orderId <= 0 || $status === '') {

    http_response_code(400);

    echo json_encode(['success' => false, 'message' => 'order_id and status are required']);

    exit;

}

$allowedStatuses = ['Pending', 'Processing', 'Out for Delivery', 'Completed', 'Cancelled', 'Failed'];

if (!in_array($status, $allowedStatuses, true)) {

    http_response_code(400);

    echo json_encode(['success' => false, 'message' => 'Invalid status value']);

    exit;

}

// If status is 'Failed', failed_reason is required

if ($status === 'Failed' && empty($failedReason)) {

    http_response_code(400);

    echo json_encode(['success' => false, 'message' => 'failed_reason is required when status is Failed']);

    exit;

}

$allowedPaymentStatuses = ['paid', 'unpaid', 'disputed'];

$paymentStatus = strtolower($paymentStatus);

if (!in_array($paymentStatus, $allowedPaymentStatuses, true)) {

    $paymentStatus = $paymentReceived ? 'paid' : 'unpaid';

}

if ($paymentReceived && $paymentStatus !== 'paid') {

    $paymentStatus = 'paid';

}

if (!$paymentReceived && $paymentStatus === 'paid' && ($outstandingBalance === null || $outstandingBalance <= 0)) {

    $paymentStatus = 'unpaid';

}

// CRITICAL: If outstanding_balance > 0, force payment_status to 'unpaid'

if ($outstandingBalance !== null && $outstandingBalance > 0) {

    $paymentStatus = 'unpaid';

    $paymentReceived = false;

}

if ($paymentStatus === 'paid') {

    $unpaidReason = null;

    $outstandingBalance = null; // Clear outstanding balance if fully paid

}

try {

    // Ensure order exists and get rider_id and total_amount if not provided

    $stmt = $pdo->prepare("SELECT order_id, status, rider_id, total_amount, consumer_id FROM orders WHERE order_id = ?");

    $stmt->execute([$orderId]);

    $order = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$order) {

      http_response_code(404);

      echo json_encode(['success' => false, 'message' => 'Order not found']);

      exit;

    }

    // Get order total for partial payment calculation

    $orderTotal = (float)($order['total_amount'] ?? 0);

    // Use rider_id from order if not provided in request

    if ($riderId <= 0 && !empty($order['rider_id'])) {

        $riderId = (int)$order['rider_id'];

    }

    

    // Log rider_id for debugging

    error_log("DEBUG: Order $orderId - Request rider_id: " . (isset($json['rider_id']) ? $json['rider_id'] : 'not provided') . ", Order rider_id: " . ($order['rider_id'] ?? 'NULL') . ", Final rider_id: $riderId");

    error_log("DEBUG: Order $orderId - Total amount: $orderTotal");

    // Handle partial payment logic

    // Calculate outstanding_balance from payment_amount vs total_amount

    // payment_amount stores the actual amount received (partial or full)

    if ($paymentAmount !== null && $paymentAmount > 0 && $orderTotal > 0) {

        $outstandingBalance = $orderTotal - $paymentAmount;

        

        // If there's outstanding balance, status must be 'unpaid'

        if ($outstandingBalance > 0) {

            $paymentStatus = 'unpaid';

            $paymentReceived = false; // Cannot be fully paid if there's balance

            error_log("DEBUG: Partial payment detected. Payment: $paymentAmount, Total: $orderTotal, Outstanding: $outstandingBalance");

        } else if ($outstandingBalance <= 0) {

            // Full payment received

            $paymentStatus = 'paid';

            $paymentReceived = true;

            $outstandingBalance = null; // No outstanding balance

            error_log("DEBUG: Full payment received. Payment: $paymentAmount, Total: $orderTotal");

        }

    } else if ($paymentAmount === null && $orderTotal > 0) {

        // No payment amount provided, but order has total - calculate outstanding

        if ($paymentReceived && $paymentStatus === 'paid') {

            // If marked as paid but no amount, assume full payment

            $outstandingBalance = null;

        } else {

            // Not paid, outstanding = total

            $outstandingBalance = $orderTotal;

        }

    }

    // Validate and fix payment status

    $allowedPaymentStatuses = ['paid', 'unpaid', 'disputed'];

    $paymentStatus = strtolower($paymentStatus);

    if (!in_array($paymentStatus, $allowedPaymentStatuses, true)) {

        $paymentStatus = $paymentReceived ? 'paid' : 'unpaid';

    }

    if ($paymentReceived && $paymentStatus !== 'paid' && ($outstandingBalance === null || $outstandingBalance <= 0)) {

        $paymentStatus = 'paid';

    }

    // CRITICAL: If outstanding_balance > 0, force payment_status to 'unpaid'

    if ($outstandingBalance !== null && $outstandingBalance > 0) {

        $paymentStatus = 'unpaid';

        $paymentReceived = false;

    }

    if ($paymentStatus === 'paid') {

        $unpaidReason = null;

        $outstandingBalance = null; // Clear outstanding balance if fully paid

    }

    // Update order status

    // If status is 'Completed', ALWAYS set the order status to 'Completed' first

    // This ensures the order status is updated regardless of delivery_record creation success

    if ($status === 'Completed') {

      // CRITICAL: Only allow completing orders that are "Out for Delivery"

      // Orders with status "Pending" or "Processing" cannot be completed directly

      if ($order['status'] !== 'Out for Delivery') {

        http_response_code(400);

        echo json_encode([

          'success' => false, 

          'message' => "Cannot complete order. Order status must be 'Out for Delivery' before it can be completed. Current status: " . $order['status']

        ]);

        exit;

      }

      

      // CRITICAL: Always update order status to 'Completed' first

      try {

        // Try to update with completed_at timestamp first (if column exists)

        $stmt = $pdo->prepare("UPDATE orders SET status = 'Completed', completed_at = NOW() WHERE order_id = ?");

        $stmt->execute([$orderId]);

        $rowsAffected = $stmt->rowCount();

        error_log("DEBUG: Order status updated to 'Completed' for order_id $orderId. Rows affected: $rowsAffected");

        

        if ($rowsAffected === 0) {

          error_log("WARNING: Order status update affected 0 rows for order_id $orderId");

        }

      } catch (PDOException $e) {

        // If completed_at column doesn't exist, just update status to 'Completed'

        error_log("DEBUG: completed_at column doesn't exist, updating status only: " . $e->getMessage());

        $stmt = $pdo->prepare("UPDATE orders SET status = 'Completed' WHERE order_id = ?");

        $stmt->execute([$orderId]);

        $rowsAffected = $stmt->rowCount();

        error_log("DEBUG: Order status updated to 'Completed' (without completed_at) for order_id $orderId. Rows affected: $rowsAffected");

        

        if ($rowsAffected === 0) {

          error_log("ERROR: Failed to update order status to 'Completed' for order_id $orderId");

          http_response_code(500);

          echo json_encode(['success' => false, 'message' => 'Failed to update order status to Completed']);

          exit;

        }

      }

      

      // Verify the status was actually updated

      $verifyStmt = $pdo->prepare("SELECT status FROM orders WHERE order_id = ?");

      $verifyStmt->execute([$orderId]);

      $verifyOrder = $verifyStmt->fetch(PDO::FETCH_ASSOC);

      if ($verifyOrder && $verifyOrder['status'] !== 'Completed') {

        error_log("ERROR: Order status verification failed for order_id $orderId. Status is: " . $verifyOrder['status']);

        // Try one more time to update status

        $stmt = $pdo->prepare("UPDATE orders SET status = 'Completed' WHERE order_id = ?");

        $stmt->execute([$orderId]);

        error_log("DEBUG: Retry update order status for order_id $orderId");

      } else {

        error_log("DEBUG: Order status verified as 'Completed' for order_id $orderId");

      }

      

      // Create notification for consumer when order is delivered

      try {

          $consumer_id = (int)$order['consumer_id'];

          $notification_message = "🎉 Your order #{$orderId} has been delivered successfully! Thank you for your purchase!";

          

          $notifStmt = $pdo->prepare("INSERT INTO notifications (recipient_type, recipient_id, message, status, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)");

          $notifStmt->execute(['Consumer', $consumer_id, $notification_message, 'Unread']);

          error_log("SUCCESS: Delivery notification created for consumer_id: $consumer_id, order_id: $orderId");

      } catch (PDOException $e) {

          error_log("ERROR: Failed to create delivery notification: " . $e->getMessage());

      }

      

      // Send SMS notification to consumer

      try {

          // Get consumer's phone number

          $consumerStmt = $pdo->prepare("SELECT contact_number, full_name FROM consumer WHERE consumer_id = ?");

          $consumerStmt->execute([$order['consumer_id']]);

          $consumer = $consumerStmt->fetch(PDO::FETCH_ASSOC);

          

          if ($consumer && !empty($consumer['contact_number'])) {

              require_once __DIR__ . '/send_sms.php';

              

              $consumerName = $consumer['full_name'] ?? 'Customer';

              $smsMessage = "Congratulations! Your order #{$orderId} has been delivered successfully. Thank you for choosing PureFlow! 🎉";

              

              $smsResult = sendSMS($consumer['contact_number'], $smsMessage);

              

              if ($smsResult['success']) {

                  error_log("SUCCESS: SMS sent to consumer {$order['consumer_id']} (phone: {$consumer['contact_number']}) for order {$orderId}");

              } else {

                  error_log("WARNING: SMS failed for consumer {$order['consumer_id']} order {$orderId}: " . $smsResult['message']);

              }

          } else {

              error_log("WARNING: Consumer {$order['consumer_id']} has no contact number, SMS not sent for order {$orderId}");

          }

      } catch (Exception $smsError) {

          // Don't fail the order update if SMS fails

          error_log("ERROR: SMS sending failed for order {$orderId}: " . $smsError->getMessage());

      }

      

      // Update or create delivery record when order is completed

      // Always create delivery record, even if rider_id is not set

      try {

          // If delivery coordinates not provided, try to get rider's current location

          if (($deliveryLatitude === null || $deliveryLongitude === null) && $riderId > 0) {

              try {

                  $locStmt = $pdo->prepare("SELECT latitude, longitude FROM rider_locations WHERE rider_id = ? ORDER BY updated_at DESC LIMIT 1");

                  $locStmt->execute([$riderId]);

                  $riderLoc = $locStmt->fetch(PDO::FETCH_ASSOC);

                  if ($riderLoc) {

                      if ($deliveryLatitude === null) $deliveryLatitude = (float)$riderLoc['latitude'];

                      if ($deliveryLongitude === null) $deliveryLongitude = (float)$riderLoc['longitude'];

                      error_log("DEBUG: Using rider's current location from rider_locations: lat={$deliveryLatitude}, lng={$deliveryLongitude}");

                  }

              } catch (PDOException $e) {

                  error_log("DEBUG: Could not fetch rider location: " . $e->getMessage());

              }

          }

          

          // Validate delivery_method enum values

          $allowedDeliveryMethods = ['Handed to Customer', 'Left at Door', 'Left with Guard'];

          if (!empty($deliveryMethod) && !in_array($deliveryMethod, $allowedDeliveryMethods, true)) {

              error_log("WARNING: Invalid delivery_method '{$deliveryMethod}', setting to NULL");

              $deliveryMethod = null;

          }

          

          // Check if delivery record exists

          $stmt = $pdo->prepare("SELECT delivery_id FROM delivery_record WHERE order_id = ?");

          $stmt->execute([$orderId]);

          $delivery = $stmt->fetch(PDO::FETCH_ASSOC);

          

          error_log("DEBUG: Checking delivery record for order_id $orderId. Found: " . ($delivery ? 'YES' : 'NO'));

          error_log("DEBUG: Rider ID: " . ($riderId > 0 ? $riderId : 'NULL'));

          

          if ($delivery) {

              // Update existing delivery record

              $updateFields = [];

              $updateParams = [];

              

              $updateFields[] = "status = 'Delivered'";

              $updateFields[] = "actual_delivery_time = NOW()";

              

              if ($riderId > 0) {

                  $updateFields[] = "rider_id = ?";

                  $updateParams[] = $riderId;

              }

              

              if (!empty($deliveryNotes)) {

                  $updateFields[] = "delivery_notes = ?";

                  $updateParams[] = $deliveryNotes;

              }

              

              if ($deliveryLatitude !== null && $deliveryLongitude !== null) {

                  $updateFields[] = "delivery_latitude = ?";

                  $updateFields[] = "delivery_longitude = ?";

                  $updateParams[] = $deliveryLatitude;

                  $updateParams[] = $deliveryLongitude;

              }

              

              if (!empty($deliveryMethod)) {

                  $updateFields[] = "delivery_method = ?";

                  $updateParams[] = $deliveryMethod;

              }

              

              $updateFields[] = "payment_received = ?";

              $updateParams[] = $paymentReceived ? 1 : 0;

              

              if ($paymentAmount !== null) {

                  $updateFields[] = "payment_amount = ?";

                  $updateParams[] = $paymentAmount;

              }

              

              $updateFields[] = "payment_status = ?";

              $updateParams[] = $paymentStatus;

              

              $updateFields[] = "unpaid_reason = ?";

              $updateParams[] = $unpaidReason;

              

              // Add outstanding balance (calculated from payment_amount vs total_amount)

              if ($outstandingBalance !== null) {

                  $updateFields[] = "outstanding_balance = ?";

                  $updateParams[] = $outstandingBalance;

              }

              

              $updateParams[] = $orderId; // For WHERE clause

              

              $sql = "UPDATE delivery_record SET " . implode(", ", $updateFields) . " WHERE order_id = ?";

              error_log("DEBUG UPDATE SQL: " . $sql);

              error_log("DEBUG UPDATE Params: " . json_encode($updateParams));

              

              $stmt = $pdo->prepare($sql);

              $result = $stmt->execute($updateParams);

              error_log("DEBUG UPDATE Result: " . ($result ? 'SUCCESS' : 'FAILED'));

              error_log("DEBUG UPDATE Rows affected: " . $stmt->rowCount());

              

          } else {

              // Create new delivery record

              // IMPORTANT: Check if rider_id is required. If table requires it, we must have it.

              // For now, we'll try to insert with rider_id if available, otherwise use a default or skip

              

              $insertFields = ["order_id"];

              $insertValues = ["?"];

              $insertParams = [$orderId];

              

              // If rider_id is required by the table, we need to ensure it's set

              // Try to get rider_id from the order if not provided

              if ($riderId <= 0 && !empty($order['rider_id'])) {

                  $riderId = (int)$order['rider_id'];

              }

              

              // CRITICAL: Always include rider_id if we have it (even if 0, some tables require it)

              // For delivery_record, we should always have a rider_id when completing an order

              if ($riderId > 0) {

                  $insertFields[] = "rider_id";

                  $insertValues[] = "?";

                  $insertParams[] = $riderId;

                  error_log("DEBUG: Including rider_id = $riderId in INSERT");

              } else {

                  error_log("WARNING: rider_id is 0 or NULL for order $orderId. This may cause INSERT to fail if rider_id is required.");

                  // Try to include rider_id anyway with a default value if table requires it

                  // Some tables might allow NULL, but we'll log a warning

              }

              

              $insertFields[] = "status";

              $insertValues[] = "'Delivered'";

              

              $insertFields[] = "delivery_date";

              $insertValues[] = "NOW()";

              

              $insertFields[] = "actual_delivery_time";

              $insertValues[] = "NOW()";

              

              // Set time_slot if not already set (determine from current hour)

              // Enum values: 'Morning' (6:00 AM - 11:59 AM), 'Afternoon' (12:00 PM - 5:59 PM), 'Evening' (6:00 PM - 5:59 AM)

              $currentHour = (int)date('H'); // 0-23

              if ($currentHour >= 6 && $currentHour < 12) {

                  $timeSlot = 'Morning';

              } else if ($currentHour >= 12 && $currentHour < 18) {

                  $timeSlot = 'Afternoon';

              } else {

                  $timeSlot = 'Evening';

              }

              $insertFields[] = "time_slot";

              $insertValues[] = "?";

              $insertParams[] = $timeSlot;

              

              if (!empty($deliveryNotes)) {

                  $insertFields[] = "delivery_notes";

                  $insertValues[] = "?";

                  $insertParams[] = $deliveryNotes;

              }

              

              if ($deliveryLatitude !== null && $deliveryLongitude !== null) {

                  $insertFields[] = "delivery_latitude";

                  $insertFields[] = "delivery_longitude";

                  $insertValues[] = "?";

                  $insertValues[] = "?";

                  $insertParams[] = $deliveryLatitude;

                  $insertParams[] = $deliveryLongitude;

              }

              

              if (!empty($deliveryMethod)) {

                  $insertFields[] = "delivery_method";

                  $insertValues[] = "?";

                  $insertParams[] = $deliveryMethod;

              }

              

              $insertFields[] = "payment_received";

              $insertValues[] = "?";

              $insertParams[] = $paymentReceived ? 1 : 0;

              

              if ($paymentAmount !== null) {

                  $insertFields[] = "payment_amount";

                  $insertValues[] = "?";

                  $insertParams[] = $paymentAmount;

              }

              

              $insertFields[] = "payment_status";

              $insertValues[] = "?";

              $insertParams[] = $paymentStatus;

              

              $insertFields[] = "unpaid_reason";

              $insertValues[] = "?";

              $insertParams[] = $unpaidReason;

              

              // Add outstanding balance (calculated from payment_amount vs total_amount)

              if ($outstandingBalance !== null && $outstandingBalance > 0) {

                  $insertFields[] = "outstanding_balance";

                  $insertValues[] = "?";

                  $insertParams[] = $outstandingBalance;

              }

              

              $sql = "INSERT INTO delivery_record (" . implode(", ", $insertFields) . ") VALUES (" . implode(", ", $insertValues) . ")";

              error_log("DEBUG INSERT SQL: " . $sql);

              error_log("DEBUG INSERT Params: " . json_encode($insertParams));

              

              $stmt = $pdo->prepare($sql);

              $result = $stmt->execute($insertParams);

              

              if ($result) {

                  $newDeliveryId = $pdo->lastInsertId();

                  error_log("DEBUG INSERT SUCCESS: New delivery_id = $newDeliveryId");

              } else {

                  error_log("DEBUG INSERT FAILED: No rows inserted");

              }

          }

          

          error_log("Delivery record saved successfully for order_id: $orderId, rider_id: " . ($riderId > 0 ? $riderId : 'NULL'));

      } catch (PDOException $e) {

          // Log error but don't fail the order status update

          error_log("ERROR saving delivery record for order_id $orderId:");

          error_log("  - Rider ID: " . ($riderId > 0 ? $riderId : 'NULL'));

          error_log("  - Error Message: " . $e->getMessage());

          error_log("  - Error Code: " . $e->getCode());

          error_log("  - SQL State: " . $e->errorInfo[0] ?? 'N/A');

          error_log("  - Driver Error Code: " . ($e->errorInfo[1] ?? 'N/A'));

          error_log("  - Driver Error Message: " . ($e->errorInfo[2] ?? 'N/A'));

          

          // Also return error in response so frontend knows

          $deliveryRecordError = $e->getMessage();

      }

    } else if ($status === 'Out for Delivery') {

      // Create or update delivery record when order goes "Out for Delivery"

      if ($riderId > 0) {

          // Try to get delivery coordinates from consumer's address if not provided

          $deliveryLat = null;

          $deliveryLng = null;

          

          try {

              $addrStmt = $pdo->prepare("

                  SELECT a.latitude, a.longitude 

                  FROM orders o

                  LEFT JOIN address a ON a.address_id = o.address_id

                  WHERE o.order_id = ?

                  LIMIT 1

              ");

              $addrStmt->execute([$orderId]);

              $addrData = $addrStmt->fetch(PDO::FETCH_ASSOC);

              if ($addrData && $addrData['latitude'] && $addrData['longitude']) {

                  $deliveryLat = (float)$addrData['latitude'];

                  $deliveryLng = (float)$addrData['longitude'];

                  error_log("DEBUG: Fetched delivery coordinates from address: lat={$deliveryLat}, lng={$deliveryLng}");

              }

          } catch (PDOException $e) {

              error_log("DEBUG: Could not fetch delivery address: " . $e->getMessage());

          }

          

          // Check if delivery record exists

          $stmt = $pdo->prepare("SELECT delivery_id FROM delivery_record WHERE order_id = ?");

          $stmt->execute([$orderId]);

          $delivery = $stmt->fetch(PDO::FETCH_ASSOC);

          

          if ($delivery) {

              // Update existing delivery record

              $updateFields = ["status = 'In Transit'", "rider_id = ?"];

              $updateParams = [$riderId];

              

              if ($deliveryLat !== null && $deliveryLng !== null) {

                  $updateFields[] = "delivery_latitude = ?";

                  $updateFields[] = "delivery_longitude = ?";

                  $updateParams[] = $deliveryLat;

                  $updateParams[] = $deliveryLng;

              }

              

              $updateParams[] = $orderId; // For WHERE clause

              $sql = "UPDATE delivery_record SET " . implode(", ", $updateFields) . " WHERE order_id = ?";

              $stmt = $pdo->prepare($sql);

              $stmt->execute($updateParams);

          } else {

              // Create new delivery record

              // Determine time slot based on current hour (24-hour format)

              // Enum values: 'Morning', 'Afternoon', 'Evening'

              $currentHour = (int)date('H'); // 0-23

              $timeSlot = 'Morning'; // default

              

              if ($currentHour >= 6 && $currentHour < 12) {

                  // 6:00 AM to 11:59 AM

                  $timeSlot = 'Morning';

              } else if ($currentHour >= 12 && $currentHour < 18) {

                  // 12:00 PM to 5:59 PM

                  $timeSlot = 'Afternoon';

              } else {

                  // 6:00 PM to 5:59 AM (Evening/Night)

                  $timeSlot = 'Evening';

              }

              

              error_log("DEBUG: Time slot determined - Current hour: $currentHour, Time slot: $timeSlot");

              

              $insertFields = ["order_id", "rider_id", "status", "time_slot", "delivery_date"];

              $insertValues = ["?", "?", "'In Transit'", "?", "NOW()"];

              $insertParams = [$orderId, $riderId, $timeSlot];

              

              if ($deliveryLat !== null && $deliveryLng !== null) {

                  $insertFields[] = "delivery_latitude";

                  $insertFields[] = "delivery_longitude";

                  $insertValues[] = "?";

                  $insertValues[] = "?";

                  $insertParams[] = $deliveryLat;

                  $insertParams[] = $deliveryLng;

              }

              

              $sql = "INSERT INTO delivery_record (" . implode(", ", $insertFields) . ") VALUES (" . implode(", ", $insertValues) . ")";

              $stmt = $pdo->prepare($sql);

              $stmt->execute($insertParams);

          }

      }

      

      $stmt = $pdo->prepare("UPDATE orders SET status = ? WHERE order_id = ?");

      $stmt->execute([$status, $orderId]);

    } else if ($status === 'Failed') {

      // Handle failed delivery

      $stmt = $pdo->prepare("UPDATE orders SET status = ? WHERE order_id = ?");

      $stmt->execute([$status, $orderId]);

      

      // Update delivery record for failed delivery

      if ($riderId > 0) {

          $stmt = $pdo->prepare("SELECT delivery_id FROM delivery_record WHERE order_id = ?");

          $stmt->execute([$orderId]);

          $delivery = $stmt->fetch(PDO::FETCH_ASSOC);

          

          if ($delivery) {

              $updateFields = "status = 'Failed'";

              $params = [];

              

              if (!empty($failedReason)) {

                  $updateFields .= ", failed_reason = ?";

                  $params[] = $failedReason;

              }

              

              if (!empty($deliveryNotes)) {

                  $updateFields .= ", delivery_notes = ?";

                  $params[] = $deliveryNotes;

              }

              

              $params[] = $orderId;

              $stmt = $pdo->prepare("UPDATE delivery_record SET $updateFields WHERE order_id = ?");

              $stmt->execute($params);

          } else {

              // Create failed delivery record

              $stmt = $pdo->prepare("INSERT INTO delivery_record (order_id, rider_id, status, failed_reason, delivery_notes, delivery_date) VALUES (?, ?, 'Failed', ?, ?, NOW())");

              $stmt->execute([$orderId, $riderId, $failedReason, $deliveryNotes]);

          }

      }

    } else {

      $stmt = $pdo->prepare("UPDATE orders SET status = ? WHERE order_id = ?");

      $stmt->execute([$status, $orderId]);

    }

    // Get rider_id for earnings calculation (orderTotal already fetched above)

    $orderRiderId = $riderId > 0 ? $riderId : ((int)($order['rider_id'] ?? 0));

    

    // CRITICAL: If rider_id was provided but order doesn't have it, update the order

    // This ensures the order is properly assigned to the rider

    if ($riderId > 0 && $orderRiderId <= 0 && $status === 'Completed') {

        $stmt = $pdo->prepare("UPDATE orders SET rider_id = ? WHERE order_id = ?");

        $stmt->execute([$riderId, $orderId]);

        error_log("DEBUG: Updated order $orderId with rider_id = $riderId");

    }

    

    // Also ensure rider_id is set when going "Out for Delivery"

    if ($riderId > 0 && $orderRiderId <= 0 && $status === 'Out for Delivery') {

        $stmt = $pdo->prepare("UPDATE orders SET rider_id = ? WHERE order_id = ?");

        $stmt->execute([$riderId, $orderId]);

        error_log("DEBUG: Assigned order $orderId to rider_id = $riderId (Out for Delivery)");

    }

    

    $response = [

      'success' => true,

      'message' => 'Order status updated',

      'order' => [

        'id' => (int)$orderId,

        'status' => $status,

        'total_amount' => $orderTotal,

        'rider_id' => $riderId > 0 ? $riderId : $orderRiderId,

        'payment_status' => $paymentStatus,

        'payment_received' => (bool)$paymentReceived,

        'payment_amount' => $paymentAmount,

        'unpaid_reason' => $unpaidReason,

      ],

      'delivery_record_created' => ($status === 'Completed' ? true : false),

      'earnings' => ($status === 'Completed' ? $orderTotal : 0),

      'outstanding_balance' => $outstandingBalance

    ];

    

    // Add delivery record error if there was one

    if (isset($deliveryRecordError)) {

        $response['delivery_record_error'] = $deliveryRecordError;

        $response['warning'] = 'Order status updated but delivery record may not have been saved. Check server logs.';

    }

    

    echo json_encode($response);

} catch (PDOException $e) {

    http_response_code(500);

    echo json_encode(['success' => false, 'message' => 'Update error: ' . $e->getMessage()]);

}

?>
