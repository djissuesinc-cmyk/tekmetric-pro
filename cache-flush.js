// v2.5.8: clear the web cache and Tekmetric's service worker / Cache Storage so the app always
// loads the current Tekmetric web build. Cookies, localStorage and IndexedDB are never touched,
// so the saved login stays.
const CACHE_STORAGES = ['serviceworkers', 'cachestorage'];

async function clearWebCache(ses, log) {
    const write = typeof log === 'function' ? log : () => {};
    if (!ses) return false;
    let ok = true;
    try { await ses.clearCache(); } catch (e) { ok = false; write('clearCache failed: ' + (e && e.message)); }
    try { await ses.clearStorageData({ storages: CACHE_STORAGES.slice() }); } catch (e) { ok = false; write('clearStorageData failed: ' + (e && e.message)); }
    return ok;
}

// Clears every given session. Never throws; resolves false if any step failed.
async function clearAllWebCaches(sessions, log) {
    const write = typeof log === 'function' ? log : () => {};
    try {
        const list = (sessions || []).filter(Boolean);
        const results = await Promise.all(list.map(s => clearWebCache(s, write)));
        return results.every(Boolean);
    } catch (e) { write('cache flush failed: ' + (e && e.message)); return false; }
}

// Same, but gives up waiting after timeoutMs so startup can never hang on it.
function clearAllWebCachesWithTimeout(sessions, log, timeoutMs) {
    const write = typeof log === 'function' ? log : () => {};
    let timer = null;
    const timeout = new Promise(resolve => { timer = setTimeout(() => { write('cache flush timed out after ' + timeoutMs + 'ms'); resolve(false); }, timeoutMs || 5000); });
    return Promise.race([clearAllWebCaches(sessions, write), timeout]).finally(() => clearTimeout(timer));
}

module.exports = { CACHE_STORAGES, clearWebCache, clearAllWebCaches, clearAllWebCachesWithTimeout };
