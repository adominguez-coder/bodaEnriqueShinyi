<?php
declare(strict_types=1);
ini_set('display_errors','0');
/*
 * Backend same-origin for the wedding invitation, using the existing
 * secret-authenticated Google Apps Script only. No environment variables.
 * Copy only public allowlisted files into httpdocs; config stays outside.
 */
final class BodaApiError extends RuntimeException {
    public function __construct(public readonly int $status, string $message, public readonly ?string $apiCode = null) {
        parent::__construct($message);
    }
}
function bodaFail(int $status, string $message, ?string $code = null): never {
    throw new BodaApiError($status, $message, $code);
}
function bodaReply(int $status, array $response): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($response, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
}
function bodaHeaders(): void {
    header('Cache-Control: no-store, private');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
}
function bodaConfig(): array {
    $base = dirname(__DIR__) . '/boda-private';
    $private = realpath($base);
    $public = realpath(__DIR__);
    $file = $private === false ? false : realpath($private . '/config.php');
    if ($private === false || $public === false || $private === $public ||
        str_starts_with($private, $public . DIRECTORY_SEPARATOR) ||
        $file === false || dirname($file) !== $private || !is_readable($file)) {
        bodaFail(503, 'El servicio está pendiente de configuración.');
    }
    $config = require $file;
    if (!is_array($config)) bodaFail(503, 'El servicio está pendiente de configuración.');
    $config['private_dir'] = $private;
    return $config;
}
function bodaValidateConfig(array $config, bool $testing): array {
    $origin = $config['origin'] ?? null;
    $private = $config['private_dir'] ?? null;
    $isLocalTest = $testing && PHP_SAPI === 'cli-server' &&
        in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1'], true) &&
        is_string($origin) && preg_match('~^http://127\.0\.0\.1:[0-9]{1,5}$~D', $origin);
    if (!$isLocalTest && $origin !== 'https://www.enriqueyshinyi.es') {
        bodaFail(503, 'El servicio está pendiente de configuración.');
    }
    if (!is_string($private) || realpath($private) !== $private) bodaFail(503, 'El servicio está pendiente de configuración.');
    $runtime = realpath($private . '/runtime');
    $public = realpath(__DIR__);
    if ($runtime === false || dirname($runtime) !== $private || !is_dir($runtime) || !is_writable($runtime) ||
        $public === false || $runtime === $public || str_starts_with($runtime, $public . DIRECTORY_SEPARATOR)) {
        bodaFail(503, 'El servicio está pendiente de configuración.');
    }
    $config['runtime'] = $runtime;
    $config['secure_cookie'] = !$isLocalTest;
    if (!$isLocalTest) {
        // Trust only the web server's HTTPS indication, never a request-supplied forwarding header.
        $https = strtolower((string)($_SERVER['HTTPS'] ?? ''));
        if (!in_array($https,['on','1'],true) && (string)($_SERVER['SERVER_PORT'] ?? '')!=='443') {
            bodaFail(403, 'Se requiere una conexión HTTPS.');
        }
        $url = $config['apps_script_url'] ?? null;
        $secret = $config['apps_script_secret'] ?? null;
        if (!is_string($url) || !bodaGoogleUrl($url, false) || !is_string($secret) || strlen($secret) < 32 || !function_exists('curl_init')) {
            bodaFail(503, 'El servicio está pendiente de configuración.');
        }
    }
    return $config;
}
function bodaGoogleUrl(string $url, bool $redirect): bool {
    if (preg_match('/[\x00-\x20\x7f]/', $url) || !filter_var($url, FILTER_VALIDATE_URL)) return false;
    $p = parse_url($url);
    if (!is_array($p) || ($p['scheme'] ?? '') !== 'https' || isset($p['user']) || isset($p['pass']) ||
        isset($p['fragment']) || (isset($p['port']) && $p['port'] !== 443)) return false;
    if ($redirect) return ($p['host'] ?? '') === 'script.googleusercontent.com' &&
        ($p['path'] ?? '') === '/macros/echo' && isset($p['query']) && $p['query'] !== '';
    return ($p['host'] ?? '') === 'script.google.com' &&
        preg_match('~^/macros/s/[A-Za-z0-9_-]+/exec$~D', $p['path'] ?? '') === 1 && !isset($p['query']);
}
function bodaGoogleCall(array $config, string $action, mixed $payload): array {
    // The secret is transmitted only to the initial approved Google script endpoint.
    // ContentService's 302/303 redirect is followed as a GET, without payload or secret.
    $url = $config['apps_script_url'];
    $body = json_encode(['secret'=>$config['apps_script_secret'], 'action'=>$action, 'payload'=>$payload],
        JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    for ($hop = 0; $hop < 3; $hop++) {
        if (!bodaGoogleUrl($url, $hop > 0)) throw new RuntimeException('Invalid upstream URL');
        $ch = curl_init($url);
        if ($ch === false) throw new RuntimeException('No upstream');
        $location = null;
        $responseBody = '';
        curl_setopt_array($ch, [
            CURLOPT_FOLLOWLOCATION=>false, CURLOPT_CONNECTTIMEOUT=>8, CURLOPT_TIMEOUT=>25,
            CURLOPT_SSL_VERIFYPEER=>true, CURLOPT_SSL_VERIFYHOST=>2,
            CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS=>CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER=>$hop === 0 ? ['Content-Type: application/json','Accept: application/json'] : ['Accept: application/json'],
            CURLOPT_USERAGENT=>'Boda-RSVP-PHP/1.0',
            CURLOPT_HEADERFUNCTION=>static function($ch, string $line) use (&$location): int {
                if (stripos($line, 'Location:') === 0) $location = trim(substr($line, 9));
                return strlen($line);
            },
            CURLOPT_WRITEFUNCTION=>static function($ch, string $chunk) use (&$responseBody): int {
                if (strlen($responseBody) + strlen($chunk) > 8000000) return 0;
                $responseBody .= $chunk;
                return strlen($chunk);
            }
        ]);
        if ($hop === 0) curl_setopt_array($ch, [CURLOPT_POST=>true, CURLOPT_POSTFIELDS=>$body]);
        else curl_setopt($ch, CURLOPT_HTTPGET, true);
        $ok = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($ok === false) throw new RuntimeException('Upstream unavailable');
        if (in_array($status, [302,303], true)) {
            if (!is_string($location) || !bodaGoogleUrl($location, true)) throw new RuntimeException('Invalid upstream redirect');
            $url = $location;
            continue;
        }
        if ($status !== 200) throw new RuntimeException('Upstream error');
        $result = json_decode($responseBody, true, 64, JSON_THROW_ON_ERROR);
        if (!is_array($result) || !array_key_exists('ok', $result) || !is_bool($result['ok'])) throw new RuntimeException('Invalid upstream result');
        return $result;
    }
    throw new RuntimeException('Upstream redirect limit');
}
function bodaBody(): stdClass {
    if (!preg_match('~^application/json(?:\s*;|$)~i', $_SERVER['CONTENT_TYPE'] ?? '')) bodaFail(415, 'Se requiere JSON.');
    if (isset($_SERVER['CONTENT_LENGTH']) && (int)$_SERVER['CONTENT_LENGTH'] > 16000) bodaFail(413, 'Los datos son demasiado largos.');
    $raw = file_get_contents('php://input', false, null, 0, 16001);
    if ($raw === false || strlen($raw) > 16000) bodaFail(413, 'Los datos son demasiado largos.');
    try { $data = json_decode($raw, false, 32, JSON_THROW_ON_ERROR); }
    catch (JsonException) { bodaFail(400, 'Datos de formulario incorrectos.'); }
    if (!$data instanceof stdClass) bodaFail(400, 'Datos de formulario incorrectos.');
    return $data;
}
function bodaClean(stdClass $data, string $key, int $max, bool $required=false): string {
    $value = $data->$key ?? '';
    if (!is_string($value)) bodaFail(400, 'Revisa el campo ' . $key . '.');
    $points = preg_match_all('/./us', $value);
    $nonBmp = preg_match_all('/[\x{10000}-\x{10FFFF}]/u', $value);
    $clean = preg_replace('/^\s+|\s+$/u', '', $value);
    if ($points === false || $nonBmp === false || $points + $nonBmp > $max || $clean === null || ($required && $clean === '')) {
        bodaFail(400, 'Revisa el campo ' . $key . '.');
    }
    return $clean;
}
function bodaId(string $id): bool {
    return preg_match('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iD',$id) === 1;
}
function bodaGuests(stdClass $d): array {
    $nombre = bodaClean($d,'nombre',120,true); $apellidos = bodaClean($d,'apellidos',160,true);
    $id = bodaClean($d,'submissionId',64,true); $date = bodaClean($d,'fechaCliente',40,true);
    if (!bodaId($id) || strtotime($date) === false) bodaFail(400, 'Identificador o fecha incorrectos.');
    if (!is_bool($d->asistira ?? null) || !is_bool($d->usaraAutobus ?? null)) bodaFail(400, 'Revisa asistencia y transporte.');
    $bus = $d->asistira && $d->usaraAutobus;
    $trip = bodaClean($d,'trayectoAutobus',20);
    if (!in_array($trip,['','no','ida','vuelta','ida_vuelta'],true) || ($trip !== '' && (($trip !== 'no') !== $bus))) {
        bodaFail(400, 'Revisa el trayecto de autobús.');
    }
    if ($trip === '') $trip = $bus ? '' : 'no';
    $vote = $bus && $trip !== 'ida' ? bodaClean($d,'voto',1) : '';
    if (!in_array($vote,['','A','B','C'],true)) bodaFail(400,'Voto incorrecto.');
    $first = ['nombre'=>$nombre,'apellidos'=>$apellidos,'submissionId'=>$id,'fechaCliente'=>$date,
        'asistencia'=>$d->asistira?'Sí':'No','autobus'=>$bus?'Sí':'No',
        'alergias'=>$d->asistira?bodaClean($d,'alergias',500):'',
        'parada'=>$bus?bodaClean($d,'parada',200):'',
        'cancion'=>bodaClean($d,'cancion',250),'comentarios'=>bodaClean($d,'comentarios',1500),'voto'=>$vote,
        'estado'=>'Pendiente','cubierto'=>$d->asistira?'Adulto':'','trayectoAutobus'=>$trip];
    if (!isset($d->pareja)) return [$first];
    if (!$d->asistira || !($d->pareja instanceof stdClass)) bodaFail(400,'Revisa los datos de la pareja.');
    $partner = ['nombre'=>bodaClean($d->pareja,'nombre',120,true),'apellidos'=>bodaClean($d->pareja,'apellidos',160,true),
        'alergias'=>bodaClean($d->pareja,'alergias',500)];
    $bytes = substr(hash('sha256','pareja:'.$id,true),0,16);
    $bytes[6] = chr((ord($bytes[6]) & 15) | 64);
    $bytes[8] = chr((ord($bytes[8]) & 63) | 128);
    $hex = bin2hex($bytes);
    $partnerId = substr($hex,0,8).'-'.substr($hex,8,4).'-'.substr($hex,12,4).'-'.substr($hex,16,4).'-'.substr($hex,20);
    $first['grupoId'] = $id;
    return [$first, array_replace($first,$partner,['submissionId'=>$partnerId,'voto'=>'','cancion'=>'','comentarios'=>''])];
}
function bodaLimit(array $config, array $keys, int $window): void {
    $path = $config['runtime'].'/rate.json';
    if (is_link($path)) throw new RuntimeException('Invalid rate state');
    $file = fopen($path,'c+');
    if ($file === false) throw new RuntimeException('Rate state unavailable');
    try {
        if (!flock($file, LOCK_EX)) throw new RuntimeException('Rate state unavailable');
        // A persistent, locked state spans PHP worker restarts. Fail closed on corruption.
        $raw = stream_get_contents($file, 2000001);
        if ($raw === false || strlen($raw)>2000000) throw new RuntimeException('Rate state unavailable');
        $data = $raw === '' ? [] : json_decode($raw,true,32,JSON_THROW_ON_ERROR);
        if (!is_array($data)) throw new RuntimeException('Rate state unavailable');
        $now = time();
        foreach ($data as $key=>$slot) {
            if (!is_array($slot) || !is_int($slot['until'] ?? null) || !is_int($slot['count'] ?? null)) throw new RuntimeException('Rate state unavailable');
            if ($slot['until'] <= $now) unset($data[$key]);
        }
        $limited = false;
        foreach ($keys as $key=>$maximum) {
            $slot = $data[$key] ?? ['count'=>0,'until'=>$now+$window];
            $slot['count'] = min($maximum+1,$slot['count']+1);
            $data[$key] = $slot;
            $limited = $limited || $slot['count'] > $maximum;
        }
        $out = json_encode($data,JSON_THROW_ON_ERROR);
        if (strlen($out)>2000000 || !rewind($file) || !ftruncate($file,0) || fwrite($file,$out)!==strlen($out) || !fflush($file)) {
            throw new RuntimeException('Rate state unavailable');
        }
        chmod($path,0600);
        if ($limited) bodaFail(429,'Demasiados intentos. Espera unos minutos.');
    } finally { flock($file,LOCK_UN); fclose($file); }
}
function bodaSession(array $c): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode','1'); ini_set('session.use_only_cookies','1'); ini_set('session.use_trans_sid','0');
    ini_set('session.gc_maxlifetime','3600'); ini_set('session.cookie_domain','');
    if (session_save_path($c['runtime']) === false) throw new RuntimeException('Session storage unavailable');
    session_name($c['secure_cookie'] ? '__Host-gestion' : 'gestion-test');
    session_set_cookie_params(['lifetime'=>3600,'path'=>'/','secure'=>$c['secure_cookie'],'httponly'=>true,'samesite'=>'Strict']);
    if (!session_start()) throw new RuntimeException('Session unavailable');
}
function bodaRequireSession(array $c): void {
    bodaSession($c);
    if (($_SESSION['admin'] ?? false)!==true || !is_int($_SESSION['expires'] ?? null) || $_SESSION['expires'] <= time()) {
        $_SESSION=[]; session_write_close(); bodaFail(401,'Inicia sesión.');
    }
    session_write_close();
}
function bodaOrigin(array $c, string $method): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site' ||
        ($origin !== '' && $origin !== $c['origin']) ||
        ($method === 'POST' && $origin !== $c['origin'])) bodaFail(403, 'Origen no autorizado.');
}
function bodaTripSupport(callable $call, bool $couple=false): void {
    $r = $call('capabilities',null);
    if (($r['ok'] ?? false)!==true || ($r['schema'] ?? '')!=='bus-trip-v1') {
        bodaFail(503,'Actualiza la implementación de Apps Script antes de recibir trayectos.','bus_trip_not_ready');
    }
    if ($couple && ($r['couples'] ?? '')!=='couple-v1') bodaFail(503,'La confirmación conjunta aún no está disponible.','couple_not_ready');
}
function bodaPasswordHashValid(string $hash): bool {
    return preg_match('/^pbkdf2-sha256\$600000\$[0-9a-f]{32}\$[0-9a-f]{64}$/D',$hash)===1 ||
        in_array(password_get_info($hash)['algoName'] ?? 'unknown',['bcrypt','argon2i','argon2id'],true);
}
function bodaPasswordVerify(string $password,string $hash): bool {
    if (!bodaPasswordHashValid($hash)) return false;
    if (str_starts_with($hash,'pbkdf2-sha256$')) {
        $parts=explode('$',$hash);
        $derived=hash_pbkdf2('sha256',$password,hex2bin($parts[2]),600000,64,false);
        return hash_equals($parts[3],$derived);
    }
    return password_verify($password,$hash);
}
function bodaDispatch(array $c, callable $call): array {
    $action = $_GET['action'] ?? '';
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if (!is_string($action) || !in_array($action,['rsvp','login','logout','guests','guest'],true)) bodaFail(404,'Página no encontrada.');
    if ($method !== ($action==='guests' ? 'GET' : 'POST')) bodaFail(405,'Método no permitido.');
    bodaOrigin($c,$method);
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!filter_var($ip,FILTER_VALIDATE_IP)) throw new RuntimeException('Missing client address');
    $ipkey = hash('sha256',$ip);
    if ($action==='rsvp') {
        bodaLimit($c,['rsvp:'.$ipkey=>100],600);
        $guests = bodaGuests(bodaBody());
        if (count($guests)===2 && ($c['couples_ready'] ?? false)!==true) bodaFail(503,'La confirmación conjunta aún no está disponible.','couple_not_ready');
        bodaTripSupport($call,count($guests)===2);
        $r = count($guests)===1 ? $call('addGuest',$guests[0]) : $call('addGuests',['version'=>'couple-v1','guests'=>$guests]);
        if (($r['ok'] ?? false)!==true || ($r['schema'] ?? '')!=='bus-trip-v1' ||
            (count($guests)===2 && ($r['version'] ?? '')!=='couple-v1')) throw new RuntimeException('Unconfirmed write');
        return ['ok'=>true];
    }
    if ($action==='login') {
        $hash = $c['admin_password_hash'] ?? null;
        if (!is_string($hash) || !bodaPasswordHashValid($hash)) bodaFail(503,'La contraseña del panel está pendiente de configuración.');
        bodaLimit($c,['login:'.$ipkey=>5,'login:all'=>25],900);
        $data=bodaBody();
        if (!is_string($data->password ?? null) || strlen($data->password)>4096 || !bodaPasswordVerify($data->password,$hash)) bodaFail(401,'Contraseña incorrecta.');
        bodaSession($c);
        if (!session_regenerate_id(true)) throw new RuntimeException('Session unavailable');
        $_SESSION=['admin'=>true,'expires'=>time()+3600];
        session_write_close();
        return ['ok'=>true];
    }
    if ($action==='logout') {
        bodaSession($c);
        if (($_SESSION['admin'] ?? false)!==true || ($_SESSION['expires'] ?? 0)<=time()) {
            $_SESSION=[]; session_write_close(); bodaFail(401,'Inicia sesión.');
        }
        $_SESSION=[];
        if (!session_destroy()) throw new RuntimeException('Session unavailable');
        setcookie(session_name(),'', ['expires'=>1,'path'=>'/','secure'=>$c['secure_cookie'],'httponly'=>true,'samesite'=>'Strict']);
        return ['ok'=>true];
    }
    bodaRequireSession($c);
    if ($action==='guests') {
        $r=$call('listGuests',null);
        if (($r['ok'] ?? false)!==true || !is_array($r['guests'] ?? null) || !array_is_list($r['guests'])) throw new RuntimeException('Invalid guest list');
        // Only the existing B:P contract and row number are returned; never echo extra upstream fields.
        $fields=['nombre','apellidos','asistencia','alergias','autobus','parada','cancion','comentarios','submissionId','fechaCliente','estado','cubierto','voto','grupoId','trayectoAutobus'];
        $guests=[];
        foreach ($r['guests'] as $g) {
            if (!is_array($g) || !is_int($g['row'] ?? null) || $g['row']<2) throw new RuntimeException('Invalid guest row');
            $row=['row'=>$g['row']];
            foreach($fields as $field) {
                $value=$g[$field]??'';
                if (!is_string($value)) throw new RuntimeException('Invalid guest field');
                $row[$field]=$value;
            }
            $guests[]=$row;
        }
        return ['ok'=>true,'guests'=>$guests];
    }
    $d=bodaBody(); $id=bodaClean($d,'submissionId',120,true);
    if (!bodaId($id) || !in_array($d->estado ?? null,['Pendiente','Revisado'],true) ||
        !in_array($d->cubierto ?? null,['','Adulto','Adolescente','Cubierto niño'],true)) bodaFail(400,'Estado o cubierto incorrectos.');
    $r=$call('updateGuest',['submissionId'=>$id,'estado'=>$d->estado,'cubierto'=>$d->cubierto]);
    if (($r['ok'] ?? null)===false && ($r['code'] ?? '')==='not_found') bodaFail(404,'Respuesta no encontrada.');
    if (($r['ok'] ?? false)!==true) throw new RuntimeException('Unconfirmed update');
    return ['ok'=>true];
}
function bodaRun(?array $testConfig=null, ?callable $testTransport=null): void {
    bodaHeaders();
    try {
        $testing=$testConfig!==null || $testTransport!==null;
        if ($testing && (PHP_SAPI!=='cli-server' || $testConfig===null || $testTransport===null)) throw new RuntimeException('Test entrypoint unavailable');
        $config=bodaValidateConfig($testConfig??bodaConfig(),$testing);
        $call=$testTransport??static fn(string $action,mixed $payload):array=>bodaGoogleCall($config,$action,$payload);
        bodaReply(200,bodaDispatch($config,$call));
    } catch (BodaApiError $e) {
        $response=['ok'=>false,'error'=>$e->getMessage()];
        if ($e->apiCode!==null) $response['code']=$e->apiCode;
        bodaReply($e->status,$response);
    } catch (Throwable $e) {
        // Never expose supplier response, private config, session or guest details.
        bodaReply(503,['ok'=>false,'error'=>'No se ha podido contactar con la hoja de invitados.']);
    }
}
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__ && !(PHP_SAPI==='cli-server' && defined('BODA_PRIVATE_SYNTHETIC_TEST'))) bodaRun();
