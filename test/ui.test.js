'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ELECTRON_CLI = require.resolve('electron/cli.js');
let tempDir,
  appProcess,
  appUrl,
  devToolsPort,
  password,
  output = '';
let ws,
  sequence = 0;
const pending = new Map();
const browserErrors = [];

async function availablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(predicate, message, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    if (appProcess?.exitCode !== null && appProcess?.exitCode !== undefined) {
      throw new Error(`${message}; Electron exited (${appProcess.exitCode}):\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  let diagnostic;
  try {
    diagnostic = `\nPage: ${JSON.stringify(await pageState())}\nBrowser errors: ${JSON.stringify(browserErrors)}`;
  } catch (error) {
    diagnostic = `\nPage inspection failed: ${error.message}`;
  }
  throw new Error(`${message}; timed out. Electron output:\n${output}${diagnostic}`);
}

async function cdp(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`DevTools timeout: ${method}`));
    }, 5000);
    pending.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await cdp('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails)
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function pageState() {
  return evaluate(
    `({text:document.body.innerText, login:!!document.querySelector('#loginForm'), modal:!!document.querySelector('#modal'), title:document.querySelector('h1')?.innerText||document.querySelector('.page-title')?.innerText||'', errors:document.querySelector('#loginError')?.innerText||''})`,
  );
}

async function sessionCookie() {
  const { cookies } = await cdp('Network.getAllCookies');
  const cookie = cookies.find(
    (item) => item.name === 'madar_session' && item.domain.includes('127.0.0.1'),
  );
  assert.ok(cookie, 'Authenticated session cookie is missing');
  return `madar_session=${cookie.value}`;
}

async function fill(selector, value) {
  const encoded = JSON.stringify(String(value));
  await evaluate(
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing field: '+${JSON.stringify(selector)});const setter=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;setter.call(el,${encoded});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`,
  );
}

async function click(selector) {
  const found = await evaluate(
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing button: '+${JSON.stringify(selector)});el.click();return true})()`,
  );
  assert.equal(found, true);
}

async function submit(selector) {
  await evaluate(
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing form: '+${JSON.stringify(selector)});el.requestSubmit();return true})()`,
  );
}

async function clickButtonByText(text, selector = 'button') {
  const clicked = await evaluate(
    `(()=>{const label=${JSON.stringify(text)};const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find((b)=>b.textContent.includes(label)&&!b.disabled);if(!el)throw Error('missing button containing: '+label);el.click();return true})()`,
  );
  assert.equal(clicked, true);
}

async function savedState() {
  const response = await fetch(`${appUrl}/api/state`, {
    headers: { cookie: await sessionCookie() },
  });
  const payload = await response.json().catch(() => null);
  return payload?.state;
}

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'madar-ui-'));
  devToolsPort = await availablePort();
  const env = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: '0',
    NODE_ENV: 'test',
    DATA_DIR: path.join(tempDir, 'data'),
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  appProcess = spawn(
    process.execPath,
    [
      ELECTRON_CLI,
      ROOT,
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${devToolsPort}`,
      `--user-data-dir=${path.join(tempDir, 'profile')}`,
    ],
    {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  appProcess.stdout.setEncoding('utf8').on('data', (chunk) => {
    output += chunk;
  });
  appProcess.stderr.setEncoding('utf8').on('data', (chunk) => {
    output += chunk;
  });

  const debug = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${devToolsPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    const targets = await response.json();
    return (
      targets.find(
        (target) => target.type === 'page' && target.url.startsWith('http://127.0.0.1:'),
      ) || null
    );
  }, 'Electron did not open an application page');
  appUrl = new URL(debug.url).origin;
  const passwordMatch = await waitFor(
    async () => output.match(/Temporary password: ([^\r\n│]+)/),
    'Temporary admin password was not emitted',
  );
  password = passwordMatch[1].trim();

  ws = new WebSocket(debug.webSocketDebuggerUrl, [], { headers: { Origin: 'http://127.0.0.1' } });
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id) pending.get(message.id)?.(message);
    if (message.method === 'Runtime.exceptionThrown')
      browserErrors.push(
        message.params.exceptionDetails.exception?.description ||
          message.params.exceptionDetails.text,
      );
    if (
      message.method === 'Log.entryAdded' &&
      message.params.entry.level === 'error' &&
      !/Failed to load resource: the server responded with a status of (401|415)/.test(
        message.params.entry.text,
      )
    )
      browserErrors.push(message.params.entry.text);
  });
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Network.enable');
  await cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: tempDir });
  await waitFor(async () => (await pageState()).login, 'Login page did not render');
});

after(async () => {
  if (ws?.readyState === WebSocket.OPEN) ws.close();
  if (appProcess && appProcess.exitCode === null) {
    appProcess.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => appProcess.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    if (appProcess.exitCode === null) appProcess.kill('SIGKILL');
  }
  if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
});

test('desktop UI logs in, searches, validates and saves products and sales, then exports and restores a backup', async () => {
  const login = await pageState();
  assert.match(login.text, /تسجيل الدخول/);
  assert.equal(
    await evaluate('typeof window.MadarCsv?.parseContactsCsv'),
    'function',
    'CSV utilities must load in the browser',
  );
  assert.equal(new URL(await evaluate('location.href')).origin, appUrl);

  await fill('#loginForm [name="username"]', 'admin');
  await fill('#loginForm [name="password"]', 'wrong-password');
  await submit('#loginForm');
  await waitFor(
    async () => (await pageState()).errors.length > 0,
    'Invalid login did not show an inline error',
  );
  assert.match((await pageState()).errors, /غير صحيحة/);

  await fill('#loginForm [name="password"]', password);
  await submit('#loginForm');
  await waitFor(
    async () => !(await pageState()).login && (await pageState()).text.includes('نظرة عامة'),
    'Successful login did not render the dashboard',
  );
  assert.match((await pageState()).text, /أهلاً بك/);
  assert.ok(await evaluate(`document.querySelectorAll('.nav button').length >= 8`));

  await click('.nav button[data-action="set-page"][data-page="products"]');
  await waitFor(
    async () => (await pageState()).text.includes('إدارة الأصناف'),
    'Products page did not open',
  );
  assert.match((await pageState()).text, /إطار بريدجستون/);
  await fill('.search', 'فلتر زيت');
  await waitFor(
    async () => (await pageState()).text.includes('فلتر زيت تويوتا'),
    'Product search did not filter results',
  );
  assert.doesNotMatch((await pageState()).text, /إطار بريدجستون/);
  await fill('.search', '');

  await click('button[data-action="open-product"]');
  await waitFor(async () => (await pageState()).modal, 'Add-product dialog did not open');
  await fill('#modalForm [name="name"]', 'صنف اختبار واجهة');
  await fill('#modalForm [name="code"]', 'UI-TEST-01');
  await fill('#modalForm [name="category"]', 'اختبار');
  await fill('#modalForm [name="buy"]', '10');
  await fill('#modalForm [name="sell"]', '20');
  await fill('#modalForm [name="qty"]', '0');
  await fill('#modalForm [name="min"]', '-1');
  await submit('#modalForm');
  assert.equal((await pageState()).modal, true, 'Invalid form must stay open');
  assert.equal(
    await evaluate(`document.querySelector('#modalForm [name="min"]').validity.valid`),
    false,
  );
  assert.equal(
    await evaluate(`document.querySelector('#modalForm [name="name"]').value`),
    'صنف اختبار واجهة',
  );
  await fill('#modalForm [name="min"]', '1');
  await fill('#modalForm [name="qty"]', '3');
  await submit('#modalForm');
  await waitFor(
    async () => !(await pageState()).modal && (await pageState()).text.includes('تمت إضافة الصنف'),
    'Valid product form did not save',
  );
  await waitFor(async () => {
    const response = await fetch(`${appUrl}/api/state`, {
      headers: { cookie: await sessionCookie() },
    });
    const payload = await response.json().catch(() => null);
    return payload?.state?.products?.some((product) => product.code === 'UI-TEST-01');
  }, 'Product was not persisted to the isolated test database');

  await click('.nav button[data-action="set-page"][data-page="sales"]');
  await waitFor(
    async () => (await pageState()).text.includes('نقطة البيع'),
    'Sales page did not open',
  );
  await click('button[data-action="open-sale"]');
  await waitFor(async () => (await pageState()).modal, 'Sale dialog did not open');
  await evaluate(
    `(()=>{document.querySelector('#modalForm [name="product"]').value='1';document.querySelector('#modalForm [name="product"]').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#modalForm [name="qty"]').value='1';document.querySelector('#modalForm [name="qty"]').dispatchEvent(new Event('input',{bubbles:true}));return true})()`,
  );
  assert.match(await evaluate(`document.querySelector('#calcTotal').textContent`), /٤٬٦٠٠|4,600/);
  await evaluate('window.print=()=>{}');
  await submit('#modalForm');
  await waitFor(
    async () =>
      !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل فاتورة البيع'),
    'Sale form did not complete',
  );
  await waitFor(async () => {
    const response = await fetch(`${appUrl}/api/state`, {
      headers: { cookie: await sessionCookie() },
    });
    const payload = await response.json().catch(() => null);
    return (
      payload?.state?.sales?.some((sale) => sale.total === 4600) &&
      payload?.state?.products?.find((product) => product.id === 1)?.qty === 17 &&
      payload.state.customers.find((customer) => customer.name === 'مؤسسة النقل السريع')
        ?.balance === 0 &&
      payload.state.cash.some((entry) => entry.title.startsWith('فاتورة بيع #'))
    );
  }, 'Sale was not reflected in persisted invoice, stock, and cash state');

  await click('.nav button[data-action="set-page"][data-page="settings"]');
  await waitFor(
    async () => (await pageState()).text.includes('تخصيص النظام'),
    'Settings page did not open',
  );
  await fill('input[name="store"]', 'متجر اختبار الواجهة');
  await submit('.settings-grid form');
  await waitFor(
    async () => (await pageState()).text.includes('تم حفظ إعدادات المتجر'),
    'Settings save feedback did not appear',
  );
  await click('button[data-action="export-data"]');
  await waitFor(
    async () => (await pageState()).text.includes('تم تنزيل النسخة الاحتياطية'),
    'Backup export did not finish successfully',
  );
  const backupPath = await waitFor(async () => {
    const name = (await fs.readdir(tempDir)).find((file) => /^madar-backup-.*\.json$/.test(file));
    return name ? path.join(tempDir, name) : null;
  }, 'Backup file was not downloaded');
  const backup = JSON.parse(await fs.readFile(backupPath, 'utf8'));
  assert.equal(Object.hasOwn(backup, 'users'), false, 'Backup must not contain user accounts');
  assert.equal(backup.settings.store, 'متجر اختبار الواجهة');
  assert.ok(backup.sales.some((sale) => sale.total === 4600));
  assert.ok(backup.products.some((product) => product.code === 'UI-TEST-01'));

  await fill('input[name="store"]', 'متجر بعد النسخة');
  await submit('.settings-grid form');
  await waitFor(
    async () => (await pageState()).text.includes('تم حفظ إعدادات المتجر'),
    'Post-backup settings change did not save',
  );
  await evaluate(`window.confirm=()=>true`);
  const serializedBackup = JSON.stringify(JSON.stringify(backup));
  await evaluate(
    `(()=>{const input=document.querySelector('.setting-card input[type="file"][accept="application/json"]');if(!input)throw Error('backup restore input missing');const file=new File([${serializedBackup}],'madar-backup-test.json',{type:'application/json'});const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()`,
  );
  await waitFor(
    async () => (await pageState()).text.includes('تم استعادة النسخة الاحتياطية'),
    'Backup restore flow did not complete',
  );
  await waitFor(async () => {
    const response = await fetch(`${appUrl}/api/state`, {
      headers: { cookie: await sessionCookie() },
    });
    const payload = await response.json().catch(() => null);
    return (
      payload?.state?.settings?.store === 'متجر اختبار الواجهة' &&
      payload.state.products.some((product) => product.code === 'UI-TEST-01')
    );
  }, 'Restored backup state was not persisted to the isolated test database');
});

test('desktop UI records quick cash movements and handles sales and purchase returns', async () => {
  await evaluate('closePrintPreview();window.print=()=>{};window.confirm=()=>true');

  await evaluate('openQuick()');
  await waitFor(
    async () => (await pageState()).modal && (await pageState()).text.includes('اختر العملية'),
    'Quick actions dialog did not open',
  );
  await clickButtonByText('إغلاق', '#modalForm button');
  await waitFor(
    async () => !(await pageState()).modal,
    'Quick actions dialog did not close from its primary button',
  );
  await evaluate('openQuick()');
  await waitFor(async () => (await pageState()).modal, 'Quick actions dialog did not reopen');
  await clickButtonByText('حركة خزينة', '#modalForm button');
  await waitFor(
    async () => (await pageState()).modal && (await pageState()).text.includes('اختر نوع الحركة'),
    'Cash movement chooser did not open',
  );
  await clickButtonByText('تسجيل إيراد', '#modalForm button');
  await waitFor(
    async () =>
      (await pageState()).modal && (await pageState()).text.includes('اختر تعريف الإيراد'),
    'Income dialog did not open',
  );
  await fill('#modalForm [name="amount"]', '150');
  await submit('#modalForm');
  await waitFor(
    async () => !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل الإيراد'),
    'Income movement was not saved',
  );

  await evaluate('openQuick()');
  await waitFor(async () => (await pageState()).modal, 'Quick actions dialog did not reopen');
  await clickButtonByText('حركة خزينة', '#modalForm button');
  await waitFor(
    async () => (await pageState()).text.includes('اختر نوع الحركة'),
    'Cash movement chooser did not reopen',
  );
  await clickButtonByText('تسجيل مصروف', '#modalForm button');
  await waitFor(
    async () => (await pageState()).text.includes('اختر تعريف المصروف'),
    'Expense dialog did not open',
  );
  await fill('#modalForm [name="amount"]', '50');
  await submit('#modalForm');
  await waitFor(
    async () => !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل المصروف'),
    'Expense movement was not saved',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.cash?.some(
        (entry) =>
          entry.type === 'داخل' &&
          entry.category === 'مبيعات نقدية' &&
          entry.amount === 150 &&
          entry.method === 'نقدي',
      ) &&
      state.cash.some(
        (entry) =>
          entry.type === 'خارج' &&
          entry.category === 'مشتريات وقطع غيار' &&
          entry.amount === 50 &&
          entry.method === 'نقدي',
      )
    );
  }, 'Quick cash and expense movements were not persisted');
  await click('.nav button[data-action="set-page"][data-page="cash"]');
  await waitFor(
    async () =>
      (await pageState()).text.includes('حركة الخزينة') &&
      (await pageState()).text.includes('مبيعات نقدية') &&
      (await pageState()).text.includes('مشتريات وقطع غيار'),
    'Cash page does not show the new movements',
  );

  await click('.nav button[data-action="set-page"][data-page="sales"]');
  await waitFor(
    async () => (await pageState()).text.includes('نقطة البيع'),
    'Sales page did not open for returns',
  );
  await click('button[data-action="open-return"]');
  await waitFor(
    async () =>
      (await pageState()).modal && (await pageState()).text.includes('تسجيل مرتجع مبيعات'),
    'Sales return dialog did not open',
  );
  await fill('#modalForm [name="qty"]', '2');
  await submit('#modalForm');
  assert.equal((await pageState()).modal, true, 'Over-return must keep the dialog open');
  assert.match((await pageState()).text, /أكبر من المتاح للإرجاع/);
  await fill('#modalForm [name="qty"]', '1');
  await submit('#modalForm');
  await waitFor(
    async () =>
      !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل مرتجع البيع'),
    'Sales return was not saved',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.returns?.length === 1 &&
      state.products.find((product) => product.id === 1)?.qty === 18 &&
      state.cash.some(
        (entry) =>
          entry.type === 'خارج' && entry.title.startsWith('مرتجع بيع #') && entry.amount === 4600,
      )
    );
  }, 'Sales return was not reflected in persisted stock and cash');
  assert.match(
    await evaluate(`document.querySelector('#printPreview')?.innerText || ''`),
    /إشعار مرتجع بيع/,
  );
  await evaluate('closePrintPreview()');
  await waitFor(
    async () =>
      (await pageState()).text.includes('مرتجعات المبيعات') &&
      (await pageState()).text.includes('عميل نقدي'),
    'Sales page does not show the returns table',
  );
  await click('button[aria-label="حذف المرتجع"]');
  await waitFor(
    async () => (await pageState()).text.includes('تم حذف مرتجع البيع'),
    'Sales return deletion did not finish',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.returns?.length === 0 &&
      state.products.find((product) => product.id === 1)?.qty === 17 &&
      !state.cash.some((entry) => entry.title.startsWith('مرتجع بيع #'))
    );
  }, 'Deleting the sales return did not restore persisted state');

  await click('.nav button[data-action="set-page"][data-page="purchases"]');
  await waitFor(
    async () => (await pageState()).text.includes('المشتريات والموردون'),
    'Purchases page did not open',
  );
  await click('button[data-action="open-purchase"]');
  await waitFor(
    async () => (await pageState()).modal && (await pageState()).text.includes('فاتورة شراء جديدة'),
    'Purchase dialog did not open',
  );
  await evaluate(
    `(()=>{const product=document.querySelector('#modalForm [name="product"]');product.value='1';product.dispatchEvent(new Event('change',{bubbles:true}));return true})()`,
  );
  await fill('#modalForm [name="qty"]', '2');
  await fill('#modalForm [name="price"]', '3850');
  await submit('#modalForm');
  await waitFor(
    async () =>
      !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل فاتورة الشراء'),
    'Purchase was not saved',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.purchases?.length === 1 &&
      state.products.find((product) => product.id === 1)?.qty === 19 &&
      state.cash.some(
        (entry) =>
          entry.type === 'خارج' && entry.title.startsWith('فاتورة شراء #') && entry.amount === 7700,
      )
    );
  }, 'Purchase was not reflected in persisted stock and cash');
  await evaluate('closePrintPreview()');

  await click('button[data-action="open-purchase-return"]');
  await waitFor(
    async () =>
      (await pageState()).modal && (await pageState()).text.includes('تسجيل مرتجع مشتريات'),
    'Purchase return dialog did not open',
  );
  await fill('#modalForm [name="qty"]', '3');
  await submit('#modalForm');
  assert.equal((await pageState()).modal, true, 'Over-return must keep the dialog open');
  assert.match((await pageState()).text, /أكبر من المتاح للإرجاع/);
  await fill('#modalForm [name="qty"]', '1');
  await submit('#modalForm');
  await waitFor(
    async () =>
      !(await pageState()).modal && (await pageState()).text.includes('تم تسجيل مرتجع الشراء'),
    'Purchase return was not saved',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.purchaseReturns?.length === 1 &&
      state.products.find((product) => product.id === 1)?.qty === 18 &&
      state.cash.some(
        (entry) =>
          entry.type === 'داخل' && entry.title.startsWith('مرتجع شراء #') && entry.amount === 3850,
      )
    );
  }, 'Purchase return was not reflected in persisted stock and cash');
  assert.match(
    await evaluate(`document.querySelector('#printPreview')?.innerText || ''`),
    /إشعار مرتجع مشتريات/,
  );
  await evaluate('closePrintPreview()');
  await waitFor(
    async () => (await pageState()).text.includes('مرتجعات المشتريات'),
    'Purchases page does not show the returns table',
  );
  await click('button[aria-label="حذف المرتجع"]');
  await waitFor(
    async () => (await pageState()).text.includes('تم حذف مرتجع الشراء'),
    'Purchase return deletion did not finish',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.purchaseReturns?.length === 0 &&
      state.products.find((product) => product.id === 1)?.qty === 19 &&
      !state.cash.some((entry) => entry.title.startsWith('مرتجع شراء #'))
    );
  }, 'Deleting the purchase return did not restore persisted state');
  await click('button[aria-label="حذف فاتورة الشراء"]');
  await waitFor(
    async () => (await pageState()).text.includes('تم حذف فاتورة الشراء'),
    'Purchase deletion did not finish',
  );
  await waitFor(async () => {
    const state = await savedState();
    return (
      state?.purchases?.length === 0 &&
      state.products.find((product) => product.id === 1)?.qty === 17 &&
      !state.cash.some((entry) => entry.title.startsWith('فاتورة شراء #'))
    );
  }, 'Deleting the purchase did not restore persisted state');
});

test('restricted user cannot see administrative navigation or edit controls', async () => {
  const response = await fetch(`${appUrl}/api/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: await sessionCookie() },
    body: JSON.stringify({
      name: 'مستخدم الواجهة المحدود',
      username: 'ui-limited',
      password: 'UI-limited-123',
      role: 'موظف مبيعات',
      permissions: ['dashboard.view', 'products.view', 'sales.view'],
    }),
  });
  assert.equal(response.status, 201);
  const oldSession = await sessionCookie();
  await click('button[data-action="logout"]');
  await waitFor(
    async () => {
      const response = await fetch(`${appUrl}/api/me`, { headers: { cookie: oldSession } });
      return response.status === 401;
    },
    'Logout must invalidate the server-side session',
    3000,
  );
  await waitFor(async () => (await pageState()).login, 'Logout did not return to login', 3000);
  await fill('#loginForm [name="username"]', 'ui-limited');
  await fill('#loginForm [name="password"]', 'UI-limited-123');
  await submit('#loginForm');
  await waitFor(
    async () => !(await pageState()).login && (await pageState()).text.includes('نظرة عامة'),
    'Restricted user could not sign in',
  );
  const nav = await evaluate(
    `Array.from(document.querySelectorAll('.nav button')).map(x=>x.innerText.trim()).join('|')`,
  );
  assert.ok(nav.includes('المبيعات'));
  assert.ok(!nav.includes('المستخدمون') && !nav.includes('الإعدادات'));
  const adminRoute = await fetch(`${appUrl}/api/users`, {
    headers: { cookie: await sessionCookie() },
  });
  assert.equal(adminRoute.status, 403, 'Restricted user must also be blocked by the API');
  await click('.nav button[data-action="set-page"][data-page="products"]');
  await waitFor(
    async () => (await pageState()).text.includes('إدارة الأصناف'),
    'Restricted user cannot view products',
  );
  assert.equal(
    await evaluate(`document.querySelector('button[data-action="open-product"]')===null`),
    true,
  );
  assert.equal(
    await evaluate(
      `document.querySelector('.row-actions button[aria-label="تعديل الصنف"]')?.disabled`,
    ),
    true,
  );
  await click('.nav button[data-action="set-page"][data-page="sales"]');
  await waitFor(
    async () => (await pageState()).text.includes('نقطة البيع'),
    'Restricted user cannot view sales',
  );
  assert.equal(
    await evaluate(
      `document.querySelector('button[data-action="open-sale"], button[data-action="open-return"]')===null`,
    ),
    true,
    'Restricted user must not see sale or return creation controls',
  );
  assert.deepEqual(browserErrors, []);
});
