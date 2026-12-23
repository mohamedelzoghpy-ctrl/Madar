'use strict';
const { test: nodeTest, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, rm } = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
let testChain = Promise.resolve();
function test(name, fn) {
  nodeTest(name, async () => {
    const previous = testChain;
    let release;
    testChain = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  });
}
let tempDir,
  child,
  baseUrl,
  cookie,
  initialPassword,
  output = '';

async function request(route, options = {}) {
  const headers = {
    ...(options.body ? { 'content-type': 'application/json' } : {}),
    ...(cookie ? { cookie } : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(`${baseUrl}${route}`, { ...options, headers });
  const data = await response.json().catch(() => null);
  return { response, data };
}

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'madar-integration-'));
  baseUrl = null;
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '0',
      TRUSTED_HOSTS: 'proxy.example.com',
      DATA_DIR: path.join(tempDir, 'data'),
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    output += chunk;
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    output += chunk;
  });

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Test server exited early:\n${output}`);
    const addressMatch = output.match(/Madar running at http:\/\/127\.0\.0\.1:(\d+)/);
    if (addressMatch) baseUrl = `http://127.0.0.1:${addressMatch[1]}`;
    const passwordMatch = output.match(/Temporary password: ([^\r\n│]+)/);
    if (passwordMatch) initialPassword = passwordMatch[1].trim();
    if (initialPassword && baseUrl) {
      try {
        const response = await fetch(`${baseUrl}/api/health`);
        if (response.ok) break;
      } catch {}
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(initialPassword, `Test server did not initialize an administrator:\n${output}`);
  assert.ok(baseUrl, `Test server did not report its dynamically assigned port:\n${output}`);
  const login = await request('/api/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: initialPassword }),
  });
  assert.equal(login.response.status, 200, JSON.stringify(login.data));
  cookie = login.response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'Login did not issue a session cookie');
});

after(async () => {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

test('only approved static assets are public; protected operations require a session', async () => {
  for (const route of [
    '/',
    '/index.html',
    '/styles.css',
    '/app.js',
    '/csv.js',
    '/js/core.js',
    '/js/print.js',
    '/js/excel.js',
    '/js/inventory.js',
    '/js/contacts.js',
    '/js/sales.js',
    '/js/purchases.js',
    '/js/cash.js',
    '/js/reports.js',
    '/js/admin.js',
  ]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200, route);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    const csp = response.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    if (route === '/styles.css')
      assert.match(response.headers.get('content-type') || '', /^text\/css/);
  }
  const html = await (await fetch(`${baseUrl}/index.html`)).text();
  assert.doesNotMatch(
    html,
    /fonts\\.googleapis\\.com|fonts\\.gstatic\\.com/i,
    'UI must not fetch web fonts',
  );
  for (const route of [
    '/server.js',
    '/package.json',
    '/csv.js.map',
    '/data/madar.sqlite',
    '/node_modules/electron/dist/electron',
  ]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 404, route);
  }
  const unauthState = await fetch(`${baseUrl}/api/state`);
  assert.equal(unauthState.status, 401);
  const unauthReset = await fetch(`${baseUrl}/api/reset-demo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(unauthReset.status, 401);

  const adminCookie = cookie;
  const created = await request('/api/users', {
    method: 'POST',
    body: JSON.stringify({
      name: 'اختبار صلاحيات',
      username: 'limited-test',
      password: 'Test-pass-123',
      role: 'موظف مبيعات',
      permissions: ['dashboard.view', 'users.create'],
    }),
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  const limitedLogin = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'limited-test', password: 'Test-pass-123' }),
  });
  assert.equal(limitedLogin.status, 200);
  const limitedCookie = limitedLogin.headers.get('set-cookie')?.split(';')[0];
  assert.ok(limitedCookie);
  try {
    cookie = limitedCookie;
    const forbiddenReset = await request('/api/reset-demo', { method: 'POST', body: '{}' });
    assert.equal(forbiddenReset.response.status, 403);
  } finally {
    cookie = adminCookie;
  }

  const loaded = await request('/api/state');
  const invalidType = structuredClone(loaded.data.state);
  invalidType.customers[0].type = '<svg/onload=alert(1)>';
  const rejected = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: invalidType }),
  });
  assert.equal(rejected.response.status, 400, 'Invalid contact type should not be persisted');

  const duplicate = structuredClone(loaded.data.state);
  duplicate.products[0].qty += 1;
  duplicate.products[0].stock[String(duplicate.warehouses[0].id)] += 1;
  const duplicateStock = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: duplicate }),
  });
  assert.equal(
    duplicateStock.response.status,
    400,
    'Stock changes without an invoice should be rejected',
  );

  const malformedCookie = await fetch(`${baseUrl}/api/me`, {
    headers: { cookie: 'madar_session=%E0%A4%A' },
  });
  assert.equal(malformedCookie.status, 401, 'Malformed cookies must not crash request handling');
  const malformedJson = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { cookie, 'content-type': 'application/json' },
    body: '{broken',
  });
  assert.equal(malformedJson.status, 400, 'Malformed JSON should be rejected cleanly');
  const wrongContentType = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { cookie, 'content-type': 'text/plain' },
    body: '{"state":{}}',
  });
  assert.equal(wrongContentType.status, 415, 'State writes must use JSON content type');
  const oversized = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ state: 'x'.repeat(20 * 1024 * 1024 + 1) }),
  });
  assert.equal(oversized.status, 413, 'Bodies above 20 MiB must be rejected');
  const restored = await request('/api/state');
  const largeButAllowed = { state: { ...restored.data.state, note: 'x'.repeat(1024 * 1024 + 16) } };
  const acceptedLargeRequest = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify(largeButAllowed),
  });
  assert.equal(
    acceptedLargeRequest.response.status,
    200,
    `Valid requests above 1 MiB should work under the 20 MiB cap: ${JSON.stringify(acceptedLargeRequest.data)}`,
  );
  const externalHost = await new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: new URL(baseUrl).port,
        path: '/api/health',
        headers: { host: 'attacker.example' },
      },
      (response) => {
        response.resume();
        resolve(response);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(
    externalHost.statusCode,
    421,
    'Unrecognized hosts should not reach application routes',
  );
  const dbPath = path.join(tempDir, 'data', 'madar.sqlite');
  const { mode } = await require('node:fs/promises').stat(dbPath);
  assert.equal(mode & 0o777, 0o600, 'Database files should be owner-only');
  const dataDirStat = await require('node:fs/promises').stat(path.dirname(dbPath));
  assert.equal(dataDirStat.mode & 0o777, 0o700, 'Database directory should be owner-only');
});

test('editing installment paid amount works, and a later collection still reconciles', async () => {
  const loaded = await request('/api/state');
  assert.equal(loaded.response.status, 200);
  const state = loaded.data.state;
  const customer = state.customers.find((x) => x.name === 'أحمد محمود');
  const product = state.products.find((x) => x.name === 'إطار بريدجستون 205/55 R16');
  assert.ok(customer && product);
  const id = state.seq;
  const date = new Date().toLocaleString('ar-EG');
  const sale = {
    id,
    customer: customer.name,
    product: product.name,
    qty: 1,
    total: product.sell,
    paid: 1000,
    type: 'تقسيط',
    date,
    installments: 4,
    monthly: 900,
    rate: 0,
    warehouseId: state.warehouses[0].id,
  };
  state.sales.unshift(sale);
  state.seq += 1;
  customer.balance += sale.total - sale.paid;
  product.qty -= sale.qty;
  product.stock[String(state.warehouses[0].id)] -= sale.qty;
  state.cash.unshift({
    id: 50001,
    type: 'داخل',
    title: `فاتورة بيع #${id}`,
    amount: sale.paid,
    method: 'نقدي',
    date,
  });

  const created = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(created.response.status, 200, JSON.stringify(created.data));
  let saved = (await request('/api/state')).data.state;
  const savedSale = saved.sales.find((x) => x.id === id);
  const savedCustomer = saved.customers.find((x) => x.id === customer.id);
  const invoiceCash = saved.cash.find((x) => x.title === `فاتورة بيع #${id}`);
  savedSale.paid += 500;
  savedCustomer.balance -= 500;
  invoiceCash.amount += 500;

  const paidEdit = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: saved }),
  });
  assert.equal(
    paidEdit.response.status,
    200,
    `Paid-amount edit rejected: ${JSON.stringify(paidEdit.data)}`,
  );
  let verified = (await request('/api/state')).data.state;
  assert.equal(verified.sales.find((x) => x.id === id).paid, 1500);
  assert.equal(verified.customers.find((x) => x.id === customer.id).balance, sale.total - 1500);
  assert.equal(verified.cash.find((x) => x.title === `فاتورة بيع #${id}`).amount, 1500);

  const collectionState = verified;
  const collectionCustomer = collectionState.customers.find((x) => x.id === customer.id);
  const collectionSale = collectionState.sales.find((x) => x.id === id);
  collectionCustomer.balance -= 400;
  collectionSale.paid += 400;
  collectionState.cash.unshift({
    id: 50002,
    type: 'داخل',
    title: `تحصيل من ${collectionCustomer.name}`,
    amount: 400,
    method: 'نقدي',
    date: new Date().toLocaleString('ar-EG'),
  });
  const collected = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: collectionState }),
  });
  assert.equal(
    collected.response.status,
    200,
    `Collection reconciliation failed: ${JSON.stringify(collected.data)}`,
  );
  verified = (await request('/api/state')).data.state;
  assert.equal(verified.sales.find((x) => x.id === id).paid, 1900);
  assert.equal(verified.customers.find((x) => x.id === customer.id).balance, sale.total - 1900);
  assert.equal(verified.cash.find((x) => x.title === `تحصيل من ${customer.name}`).amount, 400);
});

test('login attempts are rate-limited after repeated failures', async () => {
  for (let i = 0; i < 10; i++) {
    const failed = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'missing-account', password: 'wrong' }),
    });
    assert.equal(failed.status, 401);
  }
  const limited = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'missing-account', password: 'wrong' }),
  });
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
});

test('purchase create, edit, and delete reconcile stock, supplier balance, and cash atomically', async () => {
  let state = (await request('/api/state')).data.state;
  const product = state.products.find((item) => item.name === 'إطار بريدجستون 205/55 R16');
  const supplier = state.suppliers[0];
  assert.ok(product && supplier);
  const originalQty = product.qty;
  const originalBalance = supplier.balance;
  const warehouseId = state.warehouses[0].id;
  const id = state.seq;
  const price = product.buy;
  const date = new Date().toLocaleString('ar-EG');
  const purchase = {
    id,
    supplier: supplier.name,
    product: product.name,
    qty: 2,
    total: price * 2,
    paid: 100,
    price,
    type: 'آجل',
    warehouseId,
    date,
  };
  state.seq += 1;
  state.purchases.unshift(purchase);
  product.qty += purchase.qty;
  product.stock[String(warehouseId)] =
    Number(product.stock[String(warehouseId)] || 0) + purchase.qty;
  supplier.balance += purchase.total - purchase.paid;
  state.cash.unshift({
    id: 88001,
    type: 'خارج',
    title: `فاتورة شراء #${id} • ${supplier.name}`,
    amount: purchase.paid,
    method: 'نقدي',
    date,
  });

  let result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty + 2);
  assert.equal(
    state.suppliers.find((item) => item.id === supplier.id).balance,
    originalBalance + purchase.total - purchase.paid,
  );
  assert.equal(state.cash.find((item) => item.id === 88001).amount, 100);

  const edited = state.purchases.find((item) => item.id === id);
  const editedProduct = state.products.find((item) => item.id === product.id);
  const editedSupplier = state.suppliers.find((item) => item.id === supplier.id);
  editedProduct.qty += 1;
  editedProduct.stock[String(warehouseId)] += 1;
  editedSupplier.balance = originalBalance + price * 3 - 120;
  Object.assign(edited, { qty: 3, total: price * 3, paid: 120 });
  state.cash = state.cash.filter((item) => item.id !== 88001);
  state.cash.unshift({
    id: 88002,
    type: 'خارج',
    title: `فاتورة شراء #${id} • ${supplier.name}`,
    amount: 120,
    method: 'نقدي',
    date,
  });
  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty + 3);
  assert.equal(
    state.suppliers.find((item) => item.id === supplier.id).balance,
    originalBalance + price * 3 - 120,
  );
  assert.equal(
    state.cash.some((item) => item.id === 88001),
    false,
  );
  assert.equal(state.cash.find((item) => item.id === 88002).amount, 120);

  const removed = state.purchases.find((item) => item.id === id);
  const removedProduct = state.products.find((item) => item.id === product.id);
  const removedSupplier = state.suppliers.find((item) => item.id === supplier.id);
  removedProduct.qty -= removed.qty;
  removedProduct.stock[String(warehouseId)] -= removed.qty;
  removedSupplier.balance -= removed.total - removed.paid;
  state.purchases = state.purchases.filter((item) => item.id !== id);
  state.cash = state.cash.filter((item) => item.id !== 88002);
  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty);
  assert.equal(state.suppliers.find((item) => item.id === supplier.id).balance, originalBalance);
  assert.equal(
    state.cash.some((item) => item.id === 88002),
    false,
  );
});

test('sales returns reconcile stock, customer balance and cash, and deletion reverses them', async () => {
  let state = (await request('/api/state')).data.state;
  const sale = state.sales.find(
    (item) => !(state.returns || []).some((r) => String(r.saleId) === String(item.id)),
  );
  const product = state.products.find((item) => item.name === sale.product);
  const customer = state.customers.find((item) => item.name === sale.customer);
  assert.ok(sale && product && customer);
  const warehouseId = String(sale.warehouseId || state.warehouses[0].id);
  const originalQty = product.qty;
  const originalStock = Number(product.stock[warehouseId] || 0);
  const originalBalance = Number(customer.balance || 0);
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const qty = 1;
  const total = round2((Number(sale.total) * qty) / Number(sale.qty));
  const refund = round2((Number(sale.paid) * qty) / Number(sale.qty));
  const debtDrop = round2(total - refund);
  assert.ok(debtDrop <= originalBalance + 0.01, 'test sale must have enough customer balance');
  const returnId = (state.returns || []).reduce((max, item) => Math.max(max, item.id || 0), 0) + 1;
  const date = new Date().toLocaleString('ar-EG');
  const returned = {
    id: returnId,
    saleId: sale.id,
    customer: sale.customer,
    product: sale.product,
    qty,
    total,
    refund,
    type: 'مرتجع',
    warehouseId: Number(warehouseId),
    date,
    ts: Date.now(),
  };
  state.returns = [returned, ...(state.returns || [])];
  product.qty = originalQty + qty;
  product.stock[warehouseId] = originalStock + qty;
  customer.balance = round2(originalBalance - debtDrop);
  state.cash.unshift({
    id: 99001,
    type: 'خارج',
    title: `مرتجع بيع #${returnId} • ${sale.customer}`,
    amount: refund,
    method: 'نقدي',
    date,
    ts: returned.ts,
  });
  let result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.returns.length, 1);
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty + qty);
  assert.equal(
    state.products.find((item) => item.id === product.id).stock[warehouseId],
    originalStock + qty,
  );
  assert.equal(
    state.customers.find((item) => item.id === customer.id).balance,
    round2(originalBalance - debtDrop),
  );
  assert.equal(state.cash.find((item) => item.id === 99001).amount, refund);

  const blockedSaleDelete = structuredClone(state);
  blockedSaleDelete.sales = blockedSaleDelete.sales.filter((item) => item.id !== sale.id);
  result = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: blockedSaleDelete }),
  });
  assert.equal(result.response.status, 400, 'Sale with a return must not be deleted');

  const overReturn = structuredClone(state);
  overReturn.returns.unshift({ ...overReturn.returns[0], id: returnId + 1 });
  result = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: overReturn }),
  });
  assert.equal(result.response.status, 400, 'Cumulative return quantity must be rejected');
  assert.match(result.data.error, /تتجاوز/);

  const removedProduct = state.products.find((item) => item.id === product.id);
  const removedCustomer = state.customers.find((item) => item.id === customer.id);
  removedProduct.qty -= qty;
  removedProduct.stock[warehouseId] -= qty;
  removedCustomer.balance = round2(Number(removedCustomer.balance || 0) + debtDrop);
  state.returns = state.returns.filter((item) => item.id !== returnId);
  state.cash = state.cash.filter((item) => item.id !== 99001);
  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.returns.length, 0);
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty);
  assert.equal(
    state.products.find((item) => item.id === product.id).stock[warehouseId],
    originalStock,
  );
  assert.equal(state.customers.find((item) => item.id === customer.id).balance, originalBalance);
  assert.equal(
    state.cash.some((item) => item.id === 99001),
    false,
  );
});

test('purchase returns reconcile stock, supplier balance and cash, and reversal clears them', async () => {
  let state = (await request('/api/state')).data.state;
  const product = state.products.find((item) => item.name === 'إطار بريدجستون 205/55 R16');
  const supplier = state.suppliers[0];
  assert.ok(product && supplier);
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const warehouseId = String(state.warehouses[0].id);
  const originalQty = product.qty;
  const originalStock = Number(product.stock[warehouseId] || 0);
  const originalBalance = Number(supplier.balance || 0);
  const purchaseId = state.seq;
  const purchaseQty = 2;
  const purchaseTotal = round2(product.buy * purchaseQty);
  const purchasePaid = round2(product.buy);
  const purchaseCredit = round2(purchaseTotal - purchasePaid);
  const purchaseCashId = 88101;
  const date = new Date().toLocaleString('ar-EG');
  state.seq += 1;
  state.purchases.unshift({
    id: purchaseId,
    supplier: supplier.name,
    product: product.name,
    qty: purchaseQty,
    total: purchaseTotal,
    paid: purchasePaid,
    price: product.buy,
    type: 'آجل',
    warehouseId: Number(warehouseId),
    date,
  });
  product.qty = originalQty + purchaseQty;
  product.stock[warehouseId] = originalStock + purchaseQty;
  supplier.balance = round2(originalBalance + purchaseCredit);
  state.cash.unshift({
    id: purchaseCashId,
    type: 'خارج',
    title: `فاتورة شراء #${purchaseId} • ${supplier.name}`,
    amount: purchasePaid,
    method: 'نقدي',
    date,
  });

  let result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(
    state.products.find((item) => item.id === product.id).qty,
    originalQty + purchaseQty,
  );
  assert.equal(
    state.suppliers.find((item) => item.id === supplier.id).balance,
    round2(originalBalance + purchaseCredit),
  );
  assert.equal(state.cash.find((item) => item.id === purchaseCashId).amount, purchasePaid);

  const returnQty = 1;
  const returnTotal = round2((purchaseTotal * returnQty) / purchaseQty);
  const returnRefund = round2((purchasePaid * returnQty) / purchaseQty);
  const returnCredit = round2(returnTotal - returnRefund);
  const returnId =
    (state.purchaseReturns || []).reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
  const returnCashId = 88102;
  state.purchaseReturns = [
    {
      id: returnId,
      purchaseId,
      supplier: supplier.name,
      product: product.name,
      qty: returnQty,
      total: returnTotal,
      refund: returnRefund,
      type: 'مرتجع',
      warehouseId: Number(warehouseId),
      date,
      ts: Date.now(),
    },
    ...(state.purchaseReturns || []),
  ];
  const productAfterPurchase = state.products.find((item) => item.id === product.id);
  productAfterPurchase.qty = originalQty + purchaseQty - returnQty;
  productAfterPurchase.stock[warehouseId] = originalStock + purchaseQty - returnQty;
  const supplierAfterPurchase = state.suppliers.find((item) => item.id === supplier.id);
  supplierAfterPurchase.balance = round2(originalBalance + purchaseCredit - returnCredit);
  state.cash.unshift({
    id: returnCashId,
    type: 'داخل',
    title: `مرتجع شراء #${returnId} • ${supplier.name}`,
    amount: returnRefund,
    method: 'نقدي',
    date,
    ts: Date.now(),
  });

  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.purchaseReturns.length, 1);
  assert.equal(
    state.products.find((item) => item.id === product.id).qty,
    originalQty + purchaseQty - returnQty,
  );
  assert.equal(
    state.products.find((item) => item.id === product.id).stock[warehouseId],
    originalStock + purchaseQty - returnQty,
  );
  assert.equal(
    state.suppliers.find((item) => item.id === supplier.id).balance,
    round2(originalBalance + purchaseCredit - returnCredit),
  );
  assert.equal(state.cash.find((item) => item.id === returnCashId).amount, returnRefund);

  const blockedDelete = structuredClone(state);
  blockedDelete.purchases = blockedDelete.purchases.filter((item) => item.id !== purchaseId);
  result = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: blockedDelete }),
  });
  assert.equal(result.response.status, 400, 'Purchase with a return must not be deleted');

  const overReturn = structuredClone(state);
  overReturn.purchaseReturns.unshift({
    ...overReturn.purchaseReturns[0],
    id: returnId + 1,
    qty: purchaseQty,
    total: purchaseTotal,
    refund: purchasePaid,
  });
  result = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state: overReturn }),
  });
  assert.equal(result.response.status, 400, 'Cumulative return quantity must be rejected');
  assert.match(result.data.error, /تتجاوز/);

  state.purchaseReturns = [];
  const productAfterReturn = state.products.find((item) => item.id === product.id);
  productAfterReturn.qty = originalQty + purchaseQty;
  productAfterReturn.stock[warehouseId] = originalStock + purchaseQty;
  const supplierAfterReturn = state.suppliers.find((item) => item.id === supplier.id);
  supplierAfterReturn.balance = round2(originalBalance + purchaseCredit);
  state.cash = state.cash.filter((item) => item.id !== returnCashId);
  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.purchaseReturns.length, 0);
  assert.equal(
    state.products.find((item) => item.id === product.id).qty,
    originalQty + purchaseQty,
  );
  assert.equal(
    state.products.find((item) => item.id === product.id).stock[warehouseId],
    originalStock + purchaseQty,
  );
  assert.equal(
    state.suppliers.find((item) => item.id === supplier.id).balance,
    round2(originalBalance + purchaseCredit),
  );
  assert.equal(
    state.cash.some((item) => item.id === returnCashId),
    false,
  );

  state.purchases = state.purchases.filter((item) => item.id !== purchaseId);
  const productAfterCleanup = state.products.find((item) => item.id === product.id);
  productAfterCleanup.qty = originalQty;
  productAfterCleanup.stock[warehouseId] = originalStock;
  const supplierAfterCleanup = state.suppliers.find((item) => item.id === supplier.id);
  supplierAfterCleanup.balance = originalBalance;
  state.cash = state.cash.filter((item) => item.id !== purchaseCashId);
  result = await request('/api/state', { method: 'PUT', body: JSON.stringify({ state }) });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  state = (await request('/api/state')).data.state;
  assert.equal(state.purchases.length, 0);
  assert.equal(state.products.find((item) => item.id === product.id).qty, originalQty);
  assert.equal(
    state.products.find((item) => item.id === product.id).stock[warehouseId],
    originalStock,
  );
  assert.equal(state.suppliers.find((item) => item.id === supplier.id).balance, originalBalance);
  assert.equal(
    state.cash.some((item) => item.id === purchaseCashId),
    false,
  );
});

test('origin checks reject cross-site writes and inactive sessions are revoked', async () => {
  const adminCookie = cookie;
  const blocked = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: { cookie, origin: 'http://attacker.example', 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Blocked',
      username: 'blocked',
      password: 'Test-pass-123',
      role: 'موظف مبيعات',
    }),
  });
  assert.equal(blocked.status, 403);
  const trustedHttpsOrigin = await new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: new URL(baseUrl).port,
        path: '/api/logout',
        method: 'POST',
        headers: {
          host: 'proxy.example.com',
          origin: 'https://proxy.example.com',
          'content-type': 'application/json',
        },
      },
      (response) => {
        response.resume();
        resolve(response);
      },
    );
    req.on('error', reject);
    req.end('{}');
  });
  assert.equal(
    trustedHttpsOrigin.statusCode,
    200,
    'HTTPS origins matching a trusted proxy host should be accepted',
  );

  const created = await request('/api/users', {
    method: 'POST',
    headers: { origin: baseUrl },
    body: JSON.stringify({
      name: 'انتهاء جلسة',
      username: 'revoked-test',
      password: 'Test-pass-123',
      role: 'موظف مبيعات',
      permissions: ['dashboard.view', 'users.create'],
    }),
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  const login = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'revoked-test', password: 'Test-pass-123' }),
  });
  assert.equal(login.status, 200);
  const limitedCookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(limitedCookie);
  cookie = limitedCookie;
  const escalated = await request('/api/users', {
    method: 'POST',
    body: JSON.stringify({
      name: 'تصعيد',
      username: 'escalation-test',
      password: 'Test-pass-123',
      role: 'مدير النظام',
      permissions: ['settings.edit'],
    }),
  });
  assert.equal(escalated.response.status, 403, JSON.stringify(escalated.data));
  const second = await request('/api/users', {
    method: 'POST',
    body: JSON.stringify({
      name: 'موظف محدود',
      username: 'limited-peer',
      password: 'Test-pass-123',
      role: 'مدير النظام',
      permissions: ['dashboard.view'],
    }),
  });
  assert.equal(second.response.status, 201, JSON.stringify(second.data));
  const mixedToggle = await request(`/api/users/${second.data.user.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ active: false, permissions: ['dashboard.view'] }),
  });
  assert.equal(mixedToggle.response.status, 400, JSON.stringify(mixedToggle.data));
  cookie = adminCookie;
  const disabled = await request(`/api/users/${created.data.user.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ active: false }),
  });
  assert.equal(disabled.response.status, 200, JSON.stringify(disabled.data));
  const revoked = await fetch(`${baseUrl}/api/me`, { headers: { cookie: limitedCookie } });
  assert.equal(revoked.status, 401);
});

test('admins can change a user password and delete that user', async () => {
  const created = await request('/api/users', {
    method: 'POST',
    body: JSON.stringify({
      name: 'تغيير كلمة المرور',
      username: 'password-reset-test',
      password: 'Old-pass-123',
      role: 'موظف مبيعات',
      permissions: ['dashboard.view'],
    }),
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  const userId = created.data.user.id;

  const changed = await request(`/api/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ password: 'New-pass-456' }),
  });
  assert.equal(changed.response.status, 200, JSON.stringify(changed.data));

  const oldLogin = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'password-reset-test', password: 'Old-pass-123' }),
  });
  assert.equal(oldLogin.status, 401);
  const newLogin = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'password-reset-test', password: 'New-pass-456' }),
  });
  assert.equal(newLogin.status, 200);
  const changedCookie = newLogin.headers.get('set-cookie')?.split(';')[0];
  assert.ok(changedCookie);

  const removed = await request(`/api/users/${userId}`, { method: 'DELETE', body: '{}' });
  assert.equal(removed.response.status, 200, JSON.stringify(removed.data));
  const revoked = await fetch(`${baseUrl}/api/me`, { headers: { cookie: changedCookie } });
  assert.equal(revoked.status, 401);
  const deletedLogin = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'password-reset-test', password: 'New-pass-456' }),
  });
  assert.equal(deletedLogin.status, 401);
});

test('reset is server-side, permission-gated, and restores the clean starter dataset', async () => {
  const reset = await request('/api/reset-demo', { method: 'POST', body: '{}' });
  assert.equal(reset.response.status, 200, JSON.stringify(reset.data));
  assert.equal(reset.data.ok, true);
  const loaded = await request('/api/state');
  assert.equal(loaded.response.status, 200);
  assert.equal(loaded.data.state.sales.length, 0);
  assert.equal(loaded.data.state.cash.length, 0);
  assert.equal(loaded.data.state.products.length, 7);
  assert.equal(
    loaded.data.state.customers.reduce((n, x) => n + x.balance, 0),
    0,
  );
  assert.equal(
    loaded.data.state.suppliers.reduce((n, x) => n + x.balance, 0),
    0,
  );
});
