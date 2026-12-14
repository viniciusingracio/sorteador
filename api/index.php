<?php
/*
 * API do sorteador, reconstruída a partir do que o public/app.js espera.
 *
 *   GET  /api/state   estado público (sem ids de inscrição)
 *   POST /api/entrar  {id, name}             -> {name, at}
 *   POST /api/sair    {id}                   -> {ok}
 *   POST /api/admin   {action, ...} + header x-admin-key -> estado completo
 *        actions: state, draw, config{title,prize,open,repeat}, add{name},
 *                 remove{id}, clearDraws, clearEntries
 *
 * Erros: {"error": "mensagem"} com status HTTP != 2xx (o app mostra a mensagem).
 * Estado: um JSON em SORTEIO_DADOS (padrão ../data/estado.json), com flock.
 * Chave do organizador: env SORTEIO_CHAVE ou o arquivo ../private/chave.txt.
 */
declare(strict_types=1);

const MAX_INSCRITOS = 3000;
const PADRAO = ['title' => 'Sorteio', 'prize' => '', 'open' => true, 'repeat' => false];

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function responde(int $status, array $corpo): never {
    http_response_code($status);
    echo json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function falha(int $status, string $msg): never { responde($status, ['error' => $msg]); }

function agora(): int { return (int) floor(microtime(true) * 1000); }

/* Mesmo hash do cod() do app.js: FNV-1a 32 bits, base 36, 5 caracteres. */
function codigo(string $id): string {
    $h = 2166136261;
    foreach (unpack('C*', $id) as $c) {
        $h = ($h ^ $c) & 0xFFFFFFFF;
        $h = ($h * 16777619) & 0xFFFFFFFF;
    }
    return substr(str_pad(strtoupper(base_convert((string) $h, 10, 36)), 5, '0', STR_PAD_LEFT), -5);
}

/* Igual ao limpa() do app.js: espaços colapsados, até 40 caracteres. */
function texto(mixed $s, int $max): string {
    $s = trim((string) preg_replace('/\s+/u', ' ', is_scalar($s) ? (string) $s : ''));
    $s = (string) preg_replace('/[\x{0000}-\x{001F}\x{007F}]/u', '', $s);
    return preg_match('/^.{0,' . $max . '}/us', $s, $m) ? $m[0] : '';
}

function idValido(mixed $id): string {
    if (!is_string($id) || !preg_match('/^[A-Za-z0-9-]{8,64}$/', $id)) falha(400, 'Identificador inválido.');
    return $id;
}

function aleatorio(): string { return bin2hex(random_bytes(8)); }

/* ---------- armazenamento ---------- */

function arquivo(): string {
    return getenv('SORTEIO_DADOS') ?: dirname(__DIR__) . '/data/estado.json';
}

/** Lê o estado sob lock; se $muda vier, aplica e grava antes de soltar o lock. */
function comEstado(?callable $muda = null): array {
    $f = @fopen(arquivo(), 'c+');
    if (!$f) falha(500, 'O servidor não conseguiu abrir os dados do sorteio.');
    flock($f, $muda ? LOCK_EX : LOCK_SH);
    $bruto = stream_get_contents($f);
    $e = $bruto ? json_decode($bruto, true) : null;
    if (!is_array($e)) $e = [];
    $e += ['config' => PADRAO, 'entries' => [], 'draws' => []];
    $e['config'] += PADRAO;
    if ($muda) {
        $e = $muda($e);
        ftruncate($f, 0);
        rewind($f);
        fwrite($f, json_encode($e, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        fflush($f);
    }
    flock($f, LOCK_UN);
    fclose($f);
    return $e;
}

/* ---------- formatos de resposta ---------- */

function publico(array $e): array {
    return [
        'config' => $e['config'],
        'count' => count($e['entries']),
        'codes' => array_map(fn($i) => codigo($i['id']), $e['entries']),
        // sem entryId: o id é o "bilhete" secreto de cada celular
        'draws' => array_map(fn($d) => ['id' => $d['id'], 'name' => $d['name'], 'at' => $d['at'], 'code' => $d['code']], $e['draws']),
        'builtAt' => agora(),
    ];
}
function completo(array $e): array {
    return [
        'config' => $e['config'],
        'entries' => array_map(fn($i) => ['id' => $i['id'], 'name' => $i['name'], 'at' => $i['at']], $e['entries']),
        'draws' => $e['draws'],
        'builtAt' => agora(),
    ];
}

/* ---------- rotas ---------- */

function corpo(): array {
    $j = json_decode((string) file_get_contents('php://input', false, null, 0, 16384), true);
    return is_array($j) ? $j : [];
}

function chaveOk(): bool {
    $chave = getenv('SORTEIO_CHAVE');
    if (!$chave) {
        $arq = dirname(__DIR__) . '/private/chave.txt';
        $chave = is_readable($arq) ? trim((string) file_get_contents($arq)) : '';
    }
    if ($chave === '') falha(500, 'A chave do organizador não foi configurada no servidor.');
    return hash_equals($chave, (string) ($_SERVER['HTTP_X_ADMIN_KEY'] ?? ''));
}

function admin(array $b): array {
    if (!chaveOk()) {
        usleep(600000); // freia tentativas de adivinhar a chave
        falha(401, 'Chave incorreta.');
    }
    $acao = (string) ($b['action'] ?? '');
    if ($acao === 'state') return completo(comEstado());

    $e = comEstado(function (array $e) use ($acao, $b) {
        switch ($acao) {
            case 'draw':
                $ganhos = array_column($e['draws'], 'entryId');
                $elegiveis = array_values(array_filter(
                    $e['entries'],
                    fn($i) => $e['config']['repeat'] || !in_array($i['id'], $ganhos, true),
                ));
                if (!$elegiveis) falha(409, 'Não há ninguém concorrendo.');
                $g = $elegiveis[random_int(0, count($elegiveis) - 1)];
                $e['draws'][] = ['id' => aleatorio(), 'entryId' => $g['id'], 'name' => $g['name'], 'at' => agora(), 'code' => codigo($g['id'])];
                break;
            case 'config':
                if (array_key_exists('title', $b)) $e['config']['title'] = texto($b['title'], 60) ?: PADRAO['title'];
                if (array_key_exists('prize', $b)) $e['config']['prize'] = texto($b['prize'], 80);
                if (array_key_exists('open', $b)) $e['config']['open'] = (bool) $b['open'];
                if (array_key_exists('repeat', $b)) $e['config']['repeat'] = (bool) $b['repeat'];
                break;
            case 'add':
                $nome = texto($b['name'] ?? '', 40);
                if ($nome === '') falha(400, 'Informe um nome.');
                if (count($e['entries']) >= MAX_INSCRITOS) falha(409, 'Limite de inscritos atingido.');
                $e['entries'][] = ['id' => 'manual-' . aleatorio(), 'name' => $nome, 'at' => agora()];
                break;
            case 'remove':
                $id = (string) ($b['id'] ?? '');
                $e['entries'] = array_values(array_filter($e['entries'], fn($i) => $i['id'] !== $id));
                break;
            case 'clearDraws':
                $e['draws'] = [];
                break;
            case 'clearEntries':
                $e['entries'] = [];
                break;
            default:
                falha(400, 'Ação desconhecida.');
        }
        return $e;
    });
    return completo($e);
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$rota = preg_replace('#^/api/?#', '', (string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));

if ($rota === 'state' && $metodo === 'GET') responde(200, publico(comEstado()));
if ($metodo !== 'POST') falha(405, 'Método não permitido.');
$b = corpo();

switch ($rota) {
    case 'entrar':
        $id = idValido($b['id'] ?? null);
        $nome = texto($b['name'] ?? '', 40);
        if ($nome === '') falha(400, 'Informe seu nome.');
        $res = null;
        comEstado(function (array $e) use ($id, $nome, &$res) {
            if (!$e['config']['open']) falha(403, 'As inscrições foram encerradas.');
            foreach ($e['entries'] as &$i) {
                if ($i['id'] === $id) { $i['name'] = $nome; $res = ['name' => $nome, 'at' => $i['at']]; return $e; }
            }
            unset($i);
            if (count($e['entries']) >= MAX_INSCRITOS) falha(409, 'O sorteio está lotado.');
            $at = agora();
            $e['entries'][] = ['id' => $id, 'name' => $nome, 'at' => $at];
            $res = ['name' => $nome, 'at' => $at];
            return $e;
        });
        responde(200, $res);
    case 'sair':
        $id = idValido($b['id'] ?? null);
        comEstado(function (array $e) use ($id) {
            $e['entries'] = array_values(array_filter($e['entries'], fn($i) => $i['id'] !== $id));
            return $e;
        });
        responde(200, ['ok' => true]);
    case 'admin':
        responde(200, admin($b));
}
falha(404, 'Rota não encontrada.');
