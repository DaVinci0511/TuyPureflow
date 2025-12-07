<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// DB connection
$host = '127.0.0.1';
$username = 'root';
$password = '';
$database = 'tuypureflow';
$conn = new mysqli($host, $username, $password, $database);

$response = [
    'success' => false,
    'message' => '',
    'debug' => []
];

if ($conn->connect_error) {
    $response['message'] = 'Database connection failed: ' . $conn->connect_error;
    echo json_encode($response);
    exit;
}

// Check distributor table structure
$distributor_structure = $conn->query("DESCRIBE distributor");
$distributor_columns = [];
if ($distributor_structure) {
    while ($row = $distributor_structure->fetch_assoc()) {
        $distributor_columns[] = $row;
    }
}
$response['debug']['distributor_table_structure'] = $distributor_columns;

// Check rider table structure
$rider_structure = $conn->query("DESCRIBE rider");
$rider_columns = [];
if ($rider_structure) {
    while ($row = $rider_structure->fetch_assoc()) {
        $rider_columns[] = $row;
    }
}
$response['debug']['rider_table_structure'] = $rider_columns;

// Check if there's a relationship table or column
$tables_result = $conn->query("SHOW TABLES");
$tables = [];
if ($tables_result) {
    while ($row = $tables_result->fetch_array()) {
        $tables[] = $row[0];
    }
}

// Look for any table that might connect distributors and riders
$relationship_tables = [];
foreach ($tables as $table) {
    if (strpos($table, 'distributor') !== false || strpos($table, 'rider') !== false) {
        $relationship_tables[] = $table;
    }
}
$response['debug']['potential_relationship_tables'] = $relationship_tables;

// Check if rider table has distributor_id column
$has_distributor_id = false;
foreach ($rider_columns as $column) {
    if ($column['Field'] === 'distributor_id') {
        $has_distributor_id = true;
        break;
    }
}
$response['debug']['rider_has_distributor_id'] = $has_distributor_id;

// Get sample distributor data
$distributors = $conn->query("SELECT * FROM distributor LIMIT 3");
$distributor_data = [];
if ($distributors) {
    while ($row = $distributors->fetch_assoc()) {
        $distributor_data[] = $row;
    }
}
$response['debug']['sample_distributors'] = $distributor_data;

// Get sample rider data
$riders = $conn->query("SELECT * FROM rider LIMIT 3");
$rider_data = [];
if ($riders) {
    while ($row = $riders->fetch_assoc()) {
        $rider_data[] = $row;
    }
}
$response['debug']['sample_riders'] = $rider_data;

// Check orders table for shop_id to distributor relationship
$orders_structure = $conn->query("DESCRIBE orders");
$orders_columns = [];
if ($orders_structure) {
    while ($row = $orders_structure->fetch_assoc()) {
        $orders_columns[] = $row;
    }
}
$response['debug']['orders_table_structure'] = $orders_columns;

// Check shop table structure
$shop_structure = $conn->query("DESCRIBE shop");
$shop_columns = [];
if ($shop_structure) {
    while ($row = $shop_structure->fetch_assoc()) {
        $shop_columns[] = $row;
    }
}
$response['debug']['shop_table_structure'] = $shop_columns;

$response['success'] = true;
$response['message'] = 'Distributor-Rider relationship check completed';

echo json_encode($response, JSON_PRETTY_PRINT);
$conn->close();
?>
