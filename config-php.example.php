<?php
// Example ONLY. Copy to the private sibling boda-private/config.php;
// never place this configuration or real secrets under httpdocs or in Git.
return [
    'origin' => 'https://www.enriqueyshinyi.es',
    'admin_password_hash' => '', // password_hash() or fixed PBKDF2-SHA256 documented in SERVIDOR-PHP.md
    'apps_script_url' => '',    // existing private deployment URL ending /exec
    'apps_script_secret' => '', // existing private API_SECRET, at least 32 characters
    'couples_ready' => false,  // true only after verified deployed atomic couple-v1 retry test
];
