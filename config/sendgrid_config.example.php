<?php
/**
 * SendGrid Configuration Example
 * 
 * Copy this file to sendgrid_config.php and add your actual API key.
 * The sendgrid_config.php file is in .gitignore and will not be committed to git.
 */

// SendGrid API Key
// Get your API key from: https://app.sendgrid.com/settings/api_keys
if (!defined('SENDGRID_API_KEY')) {
    define('SENDGRID_API_KEY', 'YOUR_SENDGRID_API_KEY_HERE');
}

// Optional: Override from email and name if different from defaults
// if (!defined('SENDGRID_FROM_EMAIL')) {
//     define('SENDGRID_FROM_EMAIL', 'your-email@example.com');
// }
// if (!defined('SENDGRID_FROM_NAME')) {
//     define('SENDGRID_FROM_NAME', 'Your App Name');
// }

