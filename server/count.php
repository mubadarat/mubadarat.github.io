<?php
declare(strict_types=1);

// Anonymous daily counts for mubadarat.github.io.
// Lives at mkhasson97.com/mubadarat/count.php; the numbers are kept in an SQLite
// file above public_html. It stores a day, an initiative, an event and a number:
// no names, photos, texts, cookies or IP addresses.
//
// Always POST, with one of:
//   {"i": initiative, "e": event, "q": quote}   adds one
//   {"password": …}                             gives a token
//   {"token": …, "days": 30}                    gives the numbers (0 = all days)
//   {"code": …, "new": …}                       sets the password, with a one-time code

const ORIGIN = 'https://mubadarat.github.io';
const EVENTS = ['visit', 'card', 'save', 'share'];
const MAX_ROWS_PER_DAY = 500; // made-up names can't fill the disk
const MAX_GUESSES = 20;
define('PRIVATE_FOLDER', dirname(__DIR__, 2)); // above public_html
const PASSWORD_FILE = PRIVATE_FOLDER . '/mubadarat-stats-password.txt'; // a hash, not the password
const SETUP_FILE = PRIVATE_FOLDER . '/mubadarat-stats-setup.txt';

function stop(int $status): never
{
    http_response_code($status);
    exit;
}

function database(): PDO
{
    $db = new PDO('sqlite:' . PRIVATE_FOLDER . '/mubadarat-stats.sqlite');
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->exec('PRAGMA busy_timeout = 3000');
    $db->exec('CREATE TABLE IF NOT EXISTS counts (
        day TEXT NOT NULL, initiative TEXT NOT NULL, event TEXT NOT NULL, quote TEXT NOT NULL,
        n INTEGER NOT NULL, PRIMARY KEY (day, initiative, event, quote)) WITHOUT ROWID');
    return $db;
}

function add(string $today, array $data): never
{
    $initiative = $data['i'] ?? null;
    $event = $data['e'] ?? null;
    $quote = $data['q'] ?? '';
    if (!is_string($initiative) || !preg_match('/\A[a-z0-9-]{1,40}\z/', $initiative)
        || !in_array($event, EVENTS, true)
        || !is_string($quote) || !preg_match('/\A([0-9a-f]{8}|own)?\z/', $quote)
        || ($quote !== '' && $event !== 'card')) {
        stop(400);
    }

    $db = database();
    $key = [$today, $initiative, $event, $quote];
    $update = $db->prepare('UPDATE counts SET n = n + 1 WHERE day = ? AND initiative = ? AND event = ? AND quote = ?');
    $update->execute($key);
    if ($update->rowCount() === 0) {
        $rows = $db->prepare('SELECT COUNT(*) FROM counts WHERE day = ?');
        $rows->execute([$today]);
        if ((int) $rows->fetchColumn() >= MAX_ROWS_PER_DAY) {
            stop(429);
        }
        $db->prepare('INSERT INTO counts VALUES (?, ?, ?, ?, 1)
            ON CONFLICT (day, initiative, event, quote) DO UPDATE SET n = n + 1')->execute($key);
    }
    stop(204);
}

function reply(array $data): never
{
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_THROW_ON_ERROR);
    exit;
}

function saved(string $file): string
{
    return is_file($file) ? trim((string) file_get_contents($file)) : '';
}

// What the page keeps instead of the password. It changes with the password.
function token(): string
{
    $hash = saved(PASSWORD_FILE);
    return $hash === '' ? '' : hash_hmac('sha256', 'mubadarat stats', $hash);
}

// Few wrong guesses are allowed in ten minutes, for everyone together: no IP address is kept.
function guess(callable $right): void
{
    $db = database();
    $db->exec('CREATE TABLE IF NOT EXISTS guesses (slot INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
    $slot = intdiv(time(), 600);
    $db->exec("DELETE FROM guesses WHERE slot < $slot");
    $db->exec("INSERT INTO guesses VALUES ($slot, 1) ON CONFLICT (slot) DO UPDATE SET n = n + 1");
    if ((int) $db->query("SELECT n FROM guesses WHERE slot = $slot")->fetchColumn() > MAX_GUESSES) {
        stop(429);
    }
    if (!$right()) {
        stop(401);
    }
    $db->exec("UPDATE guesses SET n = n - 1 WHERE slot = $slot");
}

function login(mixed $password): never
{
    $hash = saved(PASSWORD_FILE);
    guess(fn () => is_string($password) && $hash !== '' && password_verify($password, $hash));
    reply(['token' => token()]);
}

// The owner opens stats/#setup=CODE once, within a day of the code being put on the server.
function setPassword(mixed $code, mixed $password): never
{
    $right = saved(SETUP_FILE);
    guess(fn () => is_string($code) && strlen($right) >= 32
        && filemtime(SETUP_FILE) > time() - 86400 && hash_equals($right, $code));
    if (!is_string($password) || mb_strlen($password) < 8 || strlen($password) > 72) {
        stop(400);
    }
    if (file_put_contents(PASSWORD_FILE, password_hash($password, PASSWORD_BCRYPT), LOCK_EX) === false) {
        stop(500);
    }
    chmod(PASSWORD_FILE, 0600);
    unlink(SETUP_FILE);
    reply(['token' => token()]);
}

function show(string $today, mixed $token, mixed $days): never
{
    if (!is_string($token) || token() === '' || !hash_equals(token(), $token)) {
        stop(401);
    }
    $days = is_int($days) ? max(0, min(3660, $days)) : 30;
    $from = $days ? date('Y-m-d', strtotime("$today -" . ($days - 1) . ' days')) : '';
    $db = database();
    $rows = function (string $sql) use ($db, $from): array {
        $query = $db->prepare($sql);
        $query->execute([$from]);
        return $query->fetchAll(PDO::FETCH_NUM);
    };
    reply([
        'today' => $today,
        'daily' => $rows('SELECT day, initiative, event, SUM(n) FROM counts WHERE day >= ? GROUP BY day, initiative, event ORDER BY day'),
        'quotes' => $rows("SELECT initiative, quote, SUM(n) FROM counts WHERE day >= ? AND quote <> '' GROUP BY initiative, quote ORDER BY 3 DESC"),
    ]);
}

header('Access-Control-Allow-Origin: ' . ORIGIN);
header('Vary: Origin');
header('Cache-Control: no-store');
date_default_timezone_set('Asia/Damascus');
$today = date('Y-m-d');

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        stop(405);
    }
    if (($_SERVER['HTTP_ORIGIN'] ?? '') !== ORIGIN) {
        stop(403);
    }
    $data = json_decode((string) file_get_contents('php://input', false, null, 0, 1000), true);
    match (true) {
        !is_array($data) => stop(400),
        isset($data['password']) => login($data['password']),
        isset($data['token']) => show($today, $data['token'], $data['days'] ?? 30),
        isset($data['code']) => setPassword($data['code'], $data['new'] ?? null),
        default => add($today, $data),
    };
} catch (Throwable $error) {
    error_log('mubadarat stats: ' . $error->getMessage());
    stop(500);
}
