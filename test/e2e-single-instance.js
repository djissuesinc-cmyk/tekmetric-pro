// v2.5.8: real main.js checks.
//  - startup cache flush runs (log line) and the View menu has "Clear Cache & Reload"
//  - Clear Cache & Reload keeps cookies (login) and reloads the shop window
//  - a second launch does not start a second copy; it focuses the running one
//  - closing the last shop window leaves no hidden window and the process exits
// Run: xvfb-run -a npx electron test/e2e-single-instance.js
const { app, BrowserWindow, Menu, session } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'tekpro-si-'));
app.setPath('userData', ud);
const fail = (m) => { console.error('SINGLE INSTANCE E2E FAIL: ' + m); app.exit(1); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const logText = () => { try { return fs.readFileSync(path.join(ud, 'pdf-stamp.log'), 'utf8'); } catch (e) { return ''; } };
const describeWindows = () => BrowserWindow.getAllWindows().map(w => (w.isVisible() ? 'visible' : 'hidden') + ':' + w.getTitle()).join(', ');

require('../main.js');
app.on('will-quit', () => { fs.writeSync(1, 'will-quit: windows left = ' + BrowserWindow.getAllWindows().length + '\n'); });

app.whenReady().then(async () => {
  try {
    await wait(6500);
    if (!/startup cache flush \(cache \+ service worker, login kept\) ok=true/.test(logText())) return fail('no startup cache flush log:\n' + logText().slice(-1500));

    const view = Menu.getApplicationMenu().items.find(i => i.label === 'View');
    const item = view && view.submenu.items.find(i => i.label === 'Clear Cache & Reload');
    if (!item) return fail('View > Clear Cache & Reload missing');

    const ses = session.fromPartition('persist:tekmetric_session');
    await ses.cookies.set({ url: 'https://shop.tekmetric.com/', name: 'tekpro_test_login', value: 'keep', expirationDate: Date.now() / 1000 + 3600 });
    const shop = BrowserWindow.getAllWindows().find(w => w.isVisible());
    if (!shop) return fail('no visible shop window');
    let reloads = 0;
    const origReload = shop.webContents.reloadIgnoringCache.bind(shop.webContents);
    shop.webContents.reloadIgnoringCache = () => { reloads++; };
    item.click();
    await wait(1500);
    shop.webContents.reloadIgnoringCache = origReload;
    if (reloads !== 1) return fail('Clear Cache & Reload did not reload the shop window (reloads=' + reloads + ')');
    if (!/Clear Cache & Reload: cache \+ service worker cleared ok=true/.test(logText())) return fail('menu flush not logged');
    if ((await ses.cookies.get({ name: 'tekpro_test_login' })).length !== 1) return fail('cookie was cleared; login would be lost');
    console.log('ok: startup flush, menu item, reload, cookie kept');

    // second launch with the same userData
    console.log('windows before 2nd launch: ' + describeWindows());
    const child = spawn(process.execPath, ['--user-data-dir=' + ud, path.join(__dirname, '..')], { stdio: 'ignore' });
    const code = await new Promise((resolve) => {
      const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} resolve('timeout'); }, 15000);
      child.on('exit', (c) => { clearTimeout(t); resolve(c); });
    });
    if (code === 'timeout') return fail('second launch kept running (no single-instance lock)');
    await wait(500);
    if (!/second launch detected/.test(logText())) return fail('running copy did not see the second launch');
    if (BrowserWindow.getAllWindows().filter(w => w.isVisible()).length !== 1) return fail('unexpected visible windows after 2nd launch: ' + describeWindows());
    console.log('ok: second launch exited (code ' + code + ') and running copy handled it');

    // close the shop window: hidden windows must go and the app must exit
    console.log('windows before close: ' + describeWindows());
    shop.close();
    await wait(1500);
    const left = BrowserWindow.getAllWindows().filter(w => !w.isDestroyed());
    if (left.length) return fail('windows left after closing shop window: ' + describeWindows());
    fs.writeSync(1, 'SINGLE INSTANCE E2E OK (no windows left; waiting for exit)\n');
    setTimeout(() => fail('app did not exit after last shop window closed'), 4000);
  } catch (e) { fail(e && e.stack || e); }
});
