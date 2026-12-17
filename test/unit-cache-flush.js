// v2.5.8: cache flush helper clears only HTTP cache + service workers + Cache Storage,
// never cookies / localStorage / IndexedDB, and never throws.
// Run: node test/unit-cache-flush.js
const assert = require('assert');
const { CACHE_STORAGES, clearWebCache, clearAllWebCaches, clearAllWebCachesWithTimeout } = require('../cache-flush');

function mockSession(opts = {}) {
    const s = { cacheClears: 0, storageCalls: [] };
    s.clearCache = async () => { s.cacheClears++; if (opts.failCache) throw new Error('cache boom'); };
    s.clearStorageData = async (o) => { s.storageCalls.push(o); if (opts.failStorage) throw new Error('storage boom'); };
    if (opts.hang) { s.clearCache = () => new Promise(() => {}); }
    return s;
}

(async () => {
    assert.deepStrictEqual(CACHE_STORAGES, ['serviceworkers', 'cachestorage']);

    const a = mockSession();
    assert.strictEqual(await clearWebCache(a), true);
    assert.strictEqual(a.cacheClears, 1);
    assert.deepStrictEqual(a.storageCalls, [{ storages: ['serviceworkers', 'cachestorage'] }]);
    const asked = a.storageCalls[0].storages;
    for (const bad of ['cookies', 'localstorage', 'indexdb', 'filesystem', 'shadercache']) assert(!asked.includes(bad), 'must not clear ' + bad);

    // errors are caught and reported, not thrown
    const logs = [];
    const b = mockSession({ failCache: true, failStorage: true });
    assert.strictEqual(await clearWebCache(b, (m) => logs.push(m)), false);
    assert.strictEqual(b.storageCalls.length, 1, 'storage clear still runs after clearCache fails');
    assert.strictEqual(logs.length, 2);

    // both sessions
    const c1 = mockSession(), c2 = mockSession();
    assert.strictEqual(await clearAllWebCaches([c1, c2, null]), true);
    assert.strictEqual(c1.cacheClears + c2.cacheClears, 2);
    assert.strictEqual(await clearAllWebCaches([mockSession(), mockSession({ failStorage: true })]), false);

    // timeout: a hung clear resolves false instead of blocking startup
    const t0 = Date.now();
    assert.strictEqual(await clearAllWebCachesWithTimeout([mockSession({ hang: true })], () => {}, 200), false);
    assert(Date.now() - t0 < 2000);
    assert.strictEqual(await clearAllWebCachesWithTimeout([mockSession()], () => {}, 2000), true);

    console.log('unit-cache-flush: OK');
})().catch((e) => { console.error('unit-cache-flush FAIL', e); process.exit(1); });
