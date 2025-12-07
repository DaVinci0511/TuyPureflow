<?php
/**
 * Centralised database helpers so every endpoint points to the same credentials.
 * Configure the following environment variables to override the defaults:
 * DB_HOST, DB_NAME, DB_USER, DB_PASS.
 */

if (!function_exists('pf_db_settings')) {
    function pf_db_settings(): array
    {
        return [
            'host' => getenv('DB_HOST') ?: '127.0.0.1',
            'name' => getenv('DB_NAME') ?: 'tuypureflow',
            'user' => getenv('DB_USER') ?: 'root',
            'pass' => getenv('DB_PASS') ?: '',
            'charset' => 'utf8mb4',
        ];
    }
}

if (!function_exists('pf_get_mysqli')) {
    function pf_get_mysqli(): mysqli
    {
        $cfg = pf_db_settings();
        $conn = new mysqli($cfg['host'], $cfg['user'], $cfg['pass'], $cfg['name']);
        if ($conn->connect_error) {
            throw new RuntimeException('Database connection failed: ' . $conn->connect_error);
        }
        $conn->set_charset($cfg['charset']);
        return $conn;
    }
}

if (!function_exists('pf_get_pdo')) {
    function pf_get_pdo(): PDO
    {
        $cfg = pf_db_settings();
        $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', $cfg['host'], $cfg['name'], $cfg['charset']);
        return new PDO($dsn, $cfg['user'], $cfg['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    }
}

