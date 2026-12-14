<?php
// Só para desenvolvimento: php -S localhost:8080 dev-router.php
// Imita o nginx: /api/* vai para api/index.php, o resto sai de public/.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($path, '/api/')) { require __DIR__ . '/api/index.php'; return true; }
foreach ([$path, $path . '.html', rtrim($path, '/') . '/index.html'] as $p) {
    $f = realpath(__DIR__ . '/public' . $p);
    if ($f && is_file($f) && str_starts_with($f, __DIR__ . '/public/')) {
        $tipos = ['html' => 'text/html; charset=utf-8', 'css' => 'text/css', 'js' => 'text/javascript'];
        header('Content-Type: ' . ($tipos[pathinfo($f, PATHINFO_EXTENSION)] ?? 'application/octet-stream'));
        readfile($f);
        return true;
    }
}
http_response_code(404);
echo 'Não encontrado';
