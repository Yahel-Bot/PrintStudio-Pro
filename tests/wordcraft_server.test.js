const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const startRemoteServer = require('../server');

async function createTestServer(t, wordcraftDir) {
    const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'printstudio-wordcraft-test-'));
    const uploadDir = path.join(rootDir, 'uploads');
    await fs.mkdir(uploadDir);

    const server = startRemoteServer(
        0,
        uploadDir,
        rootDir,
        () => {},
        'wc-test-token',
        null,
        { wordcraftDir }
    );

    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });

    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await fs.rm(rootDir, { recursive: true, force: true });
    });

    return server.address().port;
}

test('GET /wordcraft/status reports available: true when index.html exists', async t => {
    const wcDir = await fs.mkdtemp(path.join(os.tmpdir(), 'printstudio-wc-bundle-'));
    await fs.writeFile(path.join(wcDir, 'index.html'), '<!doctype html><html><body>WordCraft</body></html>');
    t.after(() => fs.rm(wcDir, { recursive: true, force: true }));

    const port = await createTestServer(t, wcDir);
    const res = await fetch(`http://127.0.0.1:${port}/wordcraft/status`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { available: true });
});

test('GET /wordcraft/status reports available: false when directory is missing', async t => {
    const missingDir = path.join(os.tmpdir(), `printstudio-wc-missing-${Date.now()}`);
    const port = await createTestServer(t, missingDir);

    const res = await fetch(`http://127.0.0.1:${port}/wordcraft/status`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { available: false });
});

test('GET /wordcraft/ serves index.html with no-cache header', async t => {
    const wcDir = await fs.mkdtemp(path.join(os.tmpdir(), 'printstudio-wc-html-'));
    await fs.writeFile(path.join(wcDir, 'index.html'), '<!doctype html><title>WordCraft Test</title>');
    t.after(() => fs.rm(wcDir, { recursive: true, force: true }));

    const port = await createTestServer(t, wcDir);
    const res = await fetch(`http://127.0.0.1:${port}/wordcraft/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') || '', /no-cache/i);
    assert.match(await res.text(), /WordCraft Test/);
});

test('GET /wordcraft/*.wasm serves application/wasm MIME type and immutable cache', async t => {
    const wcDir = await fs.mkdtemp(path.join(os.tmpdir(), 'printstudio-wc-wasm-'));
    await fs.writeFile(path.join(wcDir, 'index.html'), '<!doctype html>');
    await fs.writeFile(path.join(wcDir, 'wordcraft-web-abc123_bg.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d]));
    t.after(() => fs.rm(wcDir, { recursive: true, force: true }));

    const port = await createTestServer(t, wcDir);
    const res = await fetch(`http://127.0.0.1:${port}/wordcraft/wordcraft-web-abc123_bg.wasm`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/wasm/i);
    assert.match(res.headers.get('cache-control') || '', /immutable/i);
});

test('GET /wordcraft/missing-file.wasm returns 404 instead of upload page fallback', async t => {
    const wcDir = await fs.mkdtemp(path.join(os.tmpdir(), 'printstudio-wc-404-'));
    await fs.writeFile(path.join(wcDir, 'index.html'), '<!doctype html>');
    t.after(() => fs.rm(wcDir, { recursive: true, force: true }));

    const port = await createTestServer(t, wcDir);
    const res = await fetch(`http://127.0.0.1:${port}/wordcraft/missing-file.wasm`);
    assert.equal(res.status, 404);
});

test('GET /ping still responds 200 ok', async t => {
    const missingDir = path.join(os.tmpdir(), `printstudio-wc-ping-${Date.now()}`);
    const port = await createTestServer(t, missingDir);

    const res = await fetch(`http://127.0.0.1:${port}/ping`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
});
