'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;
const MAX_BODY_BYTES = 20 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(
  [
    `${HOST}:${PORT}`,
    `127.0.0.1:${PORT}`,
    `localhost:${PORT}`,
    ...String(process.env.TRUSTED_HOSTS || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ].map((value) => value.toLowerCase()),
);
const PUBLIC_FILES = Object.freeze({
  '/': 'index.html',
  '/index.html': 'index.html',
  '/styles.css': 'styles.css',
  '/app.js': 'app.js',
  '/csv.js': 'csv.js',
  '/js/core.js': 'js/core.js',
  '/js/print.js': 'js/print.js',
  '/js/excel.js': 'js/excel.js',
  '/js/inventory.js': 'js/inventory.js',
  '/js/contacts.js': 'js/contacts.js',
  '/js/sales.js': 'js/sales.js',
  '/js/purchases.js': 'js/purchases.js',
  '/js/cash.js': 'js/cash.js',
  '/js/reports.js': 'js/reports.js',
  '/js/admin.js': 'js/admin.js',
});
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
fs.chmodSync(DATA_DIR, 0o700);
const DATABASE_PATH = path.join(DATA_DIR, 'madar.sqlite');
const db = new DatabaseSync(DATABASE_PATH);
fs.chmodSync(DATABASE_PATH, 0o600);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS app_data (section TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(section,id));
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE, role TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);`);
const ROLES = ['مدير النظام', 'موظف مبيعات', 'مسؤول مخزون', 'محاسب'];
const MAIN_WAREHOUSE = { id: 1, name: 'المخزن الرئيسي', location: '', phone: '', note: '' };
const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'print'];
const PERMISSION_SECTIONS = [
  'dashboard',
  'products',
  'sales',
  'purchases',
  'contacts',
  'cash',
  'reports',
  'users',
  'settings',
];
const permissionKey = (section, action) => `${section}.${action}`;
const ALL_PERMISSIONS = PERMISSION_SECTIONS.flatMap((section) =>
  PERMISSION_ACTIONS.map((action) => permissionKey(section, action)),
);
const ROLE_PERMISSIONS = {
  'مدير النظام': ALL_PERMISSIONS,
  'موظف مبيعات': [
    'dashboard.view',
    'products.view',
    'sales.view',
    'sales.create',
    'sales.edit',
    'sales.delete',
    'sales.print',
    'contacts.view',
    'contacts.create',
    'contacts.edit',
    'contacts.delete',
    'contacts.print',
    'cash.view',
    'cash.create',
    'cash.edit',
    'cash.print',
  ],
  'مسؤول مخزون': [
    'dashboard.view',
    'products.view',
    'products.create',
    'products.edit',
    'products.delete',
    'products.print',
    'purchases.view',
    'purchases.create',
    'purchases.edit',
    'purchases.delete',
    'purchases.print',
    'cash.view',
    'reports.view',
    'reports.print',
  ],
  محاسب: [
    'dashboard.view',
    'products.view',
    'sales.view',
    'sales.edit',
    'sales.print',
    'purchases.view',
    'purchases.print',
    'contacts.view',
    'contacts.edit',
    'contacts.print',
    'cash.view',
    'cash.create',
    'cash.edit',
    'cash.delete',
    'cash.print',
    'reports.view',
    'reports.print',
  ],
};
const validPermissions = (value) =>
  Array.isArray(value) &&
  value.every((item) => ALL_PERMISSIONS.includes(item)) &&
  new Set(value).size === value.length;
function userPermissions(user) {
  try {
    const saved = JSON.parse(user?.permissions_json || 'null');
    return validPermissions(saved) ? saved : ROLE_PERMISSIONS[user?.role] || [];
  } catch {
    return ROLE_PERMISSIONS[user?.role] || [];
  }
}
function hasAction(user, section, action) {
  return userPermissions(user).includes(permissionKey(section, action));
}
if (
  !db
    .prepare('PRAGMA table_info(users)')
    .all()
    .some((column) => column.name === 'permissions_json')
)
  db.exec('ALTER TABLE users ADD COLUMN permissions_json TEXT');
const starter = {
  settings: { store: 'مركز المدار للإطارات', currency: 'ج.م', phone: '' },
  products: [
    {
      id: 1,
      name: 'إطار بريدجستون 205/55 R16',
      code: 'TY-205-16',
      category: 'إطارات',
      buy: 3850,
      sell: 4600,
      qty: 18,
      min: 5,
      unit: 'قطعة',
    },
    {
      id: 2,
      name: 'إطار ميشلان 195/65 R15',
      code: 'TY-195-15',
      category: 'إطارات',
      buy: 4200,
      sell: 4950,
      qty: 4,
      min: 6,
      unit: 'قطعة',
    },
    {
      id: 3,
      name: 'فلتر زيت تويوتا أصلي',
      code: 'SP-TY-014',
      category: 'فلاتر',
      buy: 185,
      sell: 260,
      qty: 42,
      min: 10,
      unit: 'قطعة',
    },
    {
      id: 4,
      name: 'بطارية فارتا 70 أمبير',
      code: 'BT-VR-70',
      category: 'بطاريات',
      buy: 2150,
      sell: 2700,
      qty: 3,
      min: 4,
      unit: 'قطعة',
    },
    {
      id: 5,
      name: 'زيت موبيل 1 تخليقي 5W-30',
      code: 'OL-MB-530',
      category: 'زيوت',
      buy: 690,
      sell: 890,
      qty: 26,
      min: 8,
      unit: 'جركن',
    },
    {
      id: 6,
      name: 'تيل فرامل أمامي هيونداي',
      code: 'BR-HY-220',
      category: 'فرامل',
      buy: 460,
      sell: 620,
      qty: 2,
      min: 5,
      unit: 'طقم',
    },
    {
      id: 7,
      name: 'إطار بيريللي 225/60 R17',
      code: 'TY-225-17',
      category: 'إطارات',
      buy: 5100,
      sell: 6250,
      qty: 12,
      min: 4,
      unit: 'قطعة',
    },
  ],
  customers: [
    { id: 1, name: 'أحمد محمود', phone: '01012345678', balance: 0, type: 'عميل' },
    { id: 2, name: 'مؤسسة النقل السريع', phone: '01123456789', balance: 0, type: 'عميل' },
    { id: 3, name: 'محمد سامي', phone: '01234567890', balance: 0, type: 'عميل' },
  ],
  suppliers: [
    { id: 1, name: 'شركة النيل للإطارات', phone: '0223456789', balance: 0, type: 'مورد' },
    { id: 2, name: 'قطع غيار الشرق', phone: '01098765432', balance: 0, type: 'مورد' },
    { id: 3, name: 'المتحدة للزيوت والبطاريات', phone: '0222233445', balance: 0, type: 'مورد' },
  ],
  sales: [],
  returns: [],
  purchaseReturns: [],
  purchases: [],
  cash: [],
  seq: 1001,
};
function readSection(section) {
  return db
    .prepare('SELECT data FROM app_data WHERE section=? ORDER BY rowid')
    .all(section)
    .map((r) => JSON.parse(r.data));
}
let dataVersion = 0;
function warehouseList() {
  const list = readSection('warehouses');
  return list.length ? list : [{ ...MAIN_WAREHOUSE }];
}
function withStock(products, warehouses) {
  const ids = warehouses.map((w) => String(w.id));
  return products.map((p) => {
    const existing =
        p.stock &&
        typeof p.stock === 'object' &&
        !Array.isArray(p.stock) &&
        Object.keys(p.stock).length
          ? p.stock
          : null,
      stock = {};
    if (existing) {
      for (const [k, v] of Object.entries(existing))
        if (ids.includes(String(k))) stock[String(k)] = Number(v) || 0;
    } else {
      stock[ids[0]] = Number(p.qty) || 0;
    }
    return { ...p, stock };
  });
}
function readState() {
  const settings = readSection('settings')[0] || starter.settings,
    meta = readSection('meta')[0] || {},
    warehouses = warehouseList();
  return {
    settings,
    warehouses,
    products: withStock(readSection('products'), warehouses),
    customers: readSection('customers'),
    suppliers: readSection('suppliers'),
    sales: readSection('sales'),
    returns: readSection('returns'),
    purchaseReturns: readSection('purchaseReturns'),
    purchases: readSection('purchases'),
    cash: readSection('cash'),
    seq: Number(meta.seq || 1001),
    version: Number(meta.version || 0),
  };
}
function writeState(s) {
  const warehouses =
    Array.isArray(s.warehouses) && s.warehouses.length ? s.warehouses : [{ ...MAIN_WAREHOUSE }];
  s.warehouses = warehouses;
  s.products = withStock(s.products, warehouses);
  const tx = db.prepare('DELETE FROM app_data WHERE section=?');
  const ins = db.prepare('INSERT INTO app_data(section,id,data) VALUES(?,?,?)');
  for (const k of [
    'warehouses',
    'products',
    'customers',
    'suppliers',
    'sales',
    'returns',
    'purchaseReturns',
    'purchases',
    'cash',
  ]) {
    tx.run(k);
    for (const x of s[k]) ins.run(k, String(x.id), JSON.stringify(x));
  }
  tx.run('settings');
  ins.run('settings', 'main', JSON.stringify(s.settings));
  tx.run('meta');
  ins.run('meta', 'seq', JSON.stringify({ seq: s.seq, version: ++dataVersion }));
}
const userCount = db.prepare('SELECT COUNT(*) n FROM users').get().n;
for (const user of db.prepare('SELECT id,role,permissions_json FROM users').all()) {
  let saved;
  try {
    saved = JSON.parse(user.permissions_json || 'null');
  } catch {}
  if (!validPermissions(saved))
    db.prepare('UPDATE users SET permissions_json=? WHERE id=?').run(
      JSON.stringify(ROLE_PERMISSIONS[user.role] || []),
      user.id,
    );
}
if (!readSection('meta').length) {
  db.exec('BEGIN IMMEDIATE');
  try {
    writeState(starter);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
dataVersion = Number(readSection('meta')[0]?.version || 0);
function hashToken(t) {
  return crypto.createHash('sha256').update(t).digest('hex');
}
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  try {
    const [salt, key] = stored.split(':');
    const derived = await scrypt(password, Buffer.from(salt, 'hex'), 64);
    return crypto.timingSafeEqual(Buffer.from(key, 'hex'), derived);
  } catch {
    return false;
  }
}
if (!userCount) {
  const initialPassword = crypto.randomBytes(12).toString('base64url');
  db.prepare(
    'INSERT INTO users(name,username,role,password_hash,must_change) VALUES(?,?,?,?,1)',
  ).run('مدير النظام', 'admin', ROLES[0], `__PENDING__`);
  hashPassword(initialPassword)
    .then((h) => {
      db.prepare('UPDATE users SET password_hash=? WHERE username=?').run(h, 'admin');
      console.log(
        '\n╭──────────────────────────────────────────────╮\n│  MADAR initial administrator account         │\n│  Username: admin                             │\n│  Temporary password: ' +
          initialPassword.padEnd(24) +
          '│\n│  Change this password after first sign-in.   │\n╰──────────────────────────────────────────────╯\n',
      );
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
function permissionList(user) {
  const result = new Set(userPermissions(user));
  for (const section of PERMISSION_SECTIONS) {
    if (hasAction(user, section, 'view')) result.add(section);
    if (['create', 'edit', 'delete'].some((action) => hasAction(user, section, action)))
      result.add(`${section}.write`);
  }
  if (hasAction(user, 'sales', 'edit')) result.add('collections.write');
  if (hasAction(user, 'contacts', 'edit') || hasAction(user, 'cash', 'create'))
    result.add('suppliers.write');
  return [...result];
}
function has(user, permission) {
  if (!user) return false;
  if (permission === 'users.write')
    return ['create', 'edit', 'delete'].some((action) => hasAction(user, 'users', action));
  if (permission === 'settings.write')
    return ['create', 'edit', 'delete'].some((action) => hasAction(user, 'settings', action));
  if (permission === 'collections.write') return hasAction(user, 'sales', 'edit');
  if (permission === 'suppliers.write')
    return hasAction(user, 'contacts', 'edit') || hasAction(user, 'cash', 'create');
  if (permission.endsWith('.write'))
    return ['create', 'edit', 'delete'].some((action) =>
      hasAction(user, permission.slice(0, -6), action),
    );
  return PERMISSION_SECTIONS.includes(permission) ? hasAction(user, permission, 'view') : false;
}
const json = (res, status, obj, headers = {}) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(obj));
};
function cookies(req) {
  const result = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const item = part.trim();
    if (!item) continue;
    const i = item.indexOf('=');
    if (i < 0) continue;
    try {
      result[item.slice(0, i)] = decodeURIComponent(item.slice(i + 1));
    } catch {}
  }
  return result;
}
function cleanUser(u) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    active: !!u.active,
    mustChange: !!u.must_change,
    permissions: userPermissions(u),
  };
}
const loginAttempts = new Map();
function currentUser(req) {
  const raw = cookies(req).madar_session;
  if (!raw) return null;
  const row = db
    .prepare(
      'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?',
    )
    .get(hashToken(raw), Date.now());
  return row && row.active ? row : null;
}
function requireAuth(req, res) {
  const user = currentUser(req);
  if (!user) {
    json(res, 401, { error: 'يلزم تسجيل الدخول' });
    return null;
  }
  return user;
}
function safeText(v, max = 180) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= max;
}
function finite(v, min = 0, max = 1e12) {
  return Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max;
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function mapById(a) {
  return new Map(a.map((x) => [String(x.id), x]));
}
function body(req) {
  return new Promise((resolve, reject) => {
    let n = 0,
      parts = [],
      tooLarge = false;
    req.on('data', (d) => {
      n += d.length;
      if (n > MAX_BODY_BYTES) {
        tooLarge = true;
        parts = [];
        return;
      }
      if (!tooLarge) parts.push(d);
    });
    req.on('end', () => {
      if (tooLarge)
        return reject(Object.assign(new Error('حجم الطلب يتجاوز 20 ميغابايت'), { status: 413 }));
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString() || '{}'));
      } catch {
        reject(Object.assign(new Error('صيغة JSON غير صالحة'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}
function oneMutation(oldArr, newArr) {
  const old = mapById(oldArr),
    neu = mapById(newArr),
    added = newArr.filter((x) => !old.has(String(x.id))),
    removed = oldArr.filter((x) => !neu.has(String(x.id))),
    changed = [];
  for (const [id, x] of old) {
    if (neu.has(id) && !same(x, neu.get(id))) changed.push([x, neu.get(id)]);
  }
  return { added, removed, changed };
}
function error(message, status = 400) {
  return Object.assign(new Error(message), { status });
}
function validateState(user, next, old) {
  if (
    !next ||
    !Array.isArray(next.warehouses) ||
    !next.warehouses.length ||
    !Array.isArray(next.products) ||
    !Array.isArray(next.customers) ||
    !Array.isArray(next.suppliers) ||
    !Array.isArray(next.sales) ||
    !Array.isArray(next.returns) ||
    !Array.isArray(next.purchaseReturns) ||
    !Array.isArray(next.purchases) ||
    !Array.isArray(next.cash) ||
    !next.settings ||
    !Number.isInteger(Number(next.seq))
  )
    throw error('بيانات الحالة غير صالحة');
  for (const k of [
    'warehouses',
    'products',
    'customers',
    'suppliers',
    'sales',
    'returns',
    'purchaseReturns',
    'purchases',
    'cash',
  ])
    if (next[k].some((row) => !row || typeof row !== 'object' || Array.isArray(row)))
      throw error('يوجد سجل غير صالح');
  const diffs = {};
  for (const k of [
    'products',
    'customers',
    'suppliers',
    'sales',
    'returns',
    'purchaseReturns',
    'purchases',
    'cash',
  ])
    diffs[k] = oneMutation(old[k], next[k]);
  const warehouseDiff = oneMutation(old.warehouses, next.warehouses);
  if (new Set(next.warehouses.map((w) => String(w.id))).size !== next.warehouses.length)
    throw error('توجد مخازن مكررة');
  for (const w of next.warehouses) {
    if (
      !Number.isSafeInteger(Number(w.id)) ||
      !safeText(w.name, 120) ||
      String(w.location ?? '').length > 180 ||
      String(w.phone ?? '').length > 60 ||
      String(w.note ?? '').length > 300
    )
      throw error('بيانات المخزن غير صالحة');
  }
  if (
    new Set(next.warehouses.map((w) => w.name.trim().toLowerCase())).size !== next.warehouses.length
  )
    throw error('اسم المخزن مستخدم بالفعل');
  if (
    (warehouseDiff.added.length && !hasAction(user, 'products', 'create')) ||
    (warehouseDiff.removed.length && !hasAction(user, 'products', 'delete')) ||
    (warehouseDiff.changed.length && !hasAction(user, 'products', 'edit'))
  )
    throw error('لا تملك صلاحية إدارة المخازن المطلوبة', 403);
  const settingChanged = !same(old.settings, next.settings);
  const seqDelta = Number(next.seq) - Number(old.seq);
  const warehouseIds = new Set(next.warehouses.map((w) => String(w.id)));
  for (const p of next.products) {
    if (
      !Number.isSafeInteger(Number(p.id)) ||
      !safeText(p.name) ||
      !safeText(p.code, 80) ||
      !safeText(p.category, 80) ||
      !finite(p.buy) ||
      !finite(p.sell) ||
      !finite(p.qty) ||
      !finite(p.min) ||
      !safeText(p.unit, 40)
    )
      throw error('بيانات صنف غير صالحة');
    if (!p.stock || typeof p.stock !== 'object' || Array.isArray(p.stock))
      throw error('أرصدة المخازن غير صالحة');
    let stockSum = 0;
    for (const [k, v] of Object.entries(p.stock)) {
      if (!warehouseIds.has(String(k)) || !finite(v)) throw error('أرصدة المخازن غير صالحة');
      stockSum += Number(v);
    }
    if (Math.abs(stockSum - Number(p.qty)) > 0.001)
      throw error('مجموع أرصدة المخازن لا يطابق كمية الصنف');
  }
  for (const k of ['customers', 'suppliers'])
    for (const c of next[k])
      if (
        !Number.isSafeInteger(Number(c.id)) ||
        !safeText(c.name) ||
        !safeText(c.phone, 60) ||
        !finite(c.balance) ||
        c.type !== (k === 'customers' ? 'عميل' : 'مورد')
      )
        throw error('بيانات عميل أو مورد غير صالحة');
  for (const k of ['sales', 'purchases', 'cash'])
    for (const row of next[k])
      if (!Number.isSafeInteger(Number(row.id))) throw error('معرّف السجل غير صالح');
  for (const s of next.sales)
    if (
      !safeText(s.customer) ||
      !safeText(s.product) ||
      !safeText(s.date) ||
      !['نقدي', 'تقسيط'].includes(s.type) ||
      !Number.isSafeInteger(Number(s.qty)) ||
      Number(s.qty) < 1 ||
      !finite(s.total) ||
      !finite(s.paid) ||
      Number(s.paid) > Number(s.total) ||
      !finite(s.interest || 0)
    )
      throw error('بيانات فاتورة البيع غير صالحة');
  for (const p of next.purchases)
    if (
      !safeText(p.supplier) ||
      !safeText(p.product) ||
      !safeText(p.date) ||
      !Number.isSafeInteger(Number(p.qty)) ||
      Number(p.qty) < 1 ||
      !finite(p.total) ||
      !finite(p.paid) ||
      Number(p.paid) > Number(p.total) ||
      !finite(p.price)
    )
      throw error('بيانات فاتورة الشراء غير صالحة');
  for (const c of next.cash)
    if (
      !safeText(c.title) ||
      !safeText(c.date) ||
      !['داخل', 'خارج'].includes(c.type) ||
      !finite(c.amount, 0.01) ||
      !['نقدي', 'تحويل بنكي', 'بطاقة'].includes(c.method)
    )
      throw error('بيانات حركة الخزينة غير صالحة');
  if (
    !safeText(next.settings.store) ||
    !safeText(next.settings.currency, 10) ||
    String(next.settings.phone ?? '').length > 60
  )
    throw error('إعدادات المتجر غير صالحة');
  if (settingChanged) {
    const { cashTypes: newCashTypes, cashSeq: newCashSeq, ...newRest } = next.settings || {};
    const oldRest = { ...(old.settings || {}) };
    delete oldRest.cashTypes;
    delete oldRest.cashSeq;
    const restChanged = !same(oldRest, newRest);
    if (restChanged && !hasAction(user, 'settings', 'edit'))
      throw error('لا تملك صلاحية تعديل إعدادات المتجر', 403);
    if (!restChanged && !hasAction(user, 'settings', 'edit') && !hasAction(user, 'cash', 'edit'))
      throw error('لا تملك صلاحية تعديل تعريفات الإيراد والمصروف', 403);
    if (!safeText(next.settings.store) || !safeText(next.settings.currency, 10))
      throw error('إعدادات المتجر غير صالحة');
    if (newCashTypes !== undefined) {
      if (!hasAction(user, 'cash', 'edit') && !hasAction(user, 'settings', 'edit'))
        throw error('لا تملك صلاحية تعديل تعريفات الإيراد والمصروف', 403);
      if (!newCashTypes || typeof newCashTypes !== 'object' || Array.isArray(newCashTypes))
        throw error('تعريفات الإيراد والمصروف غير صالحة');
      for (const k of ['income', 'expense']) {
        const arr = newCashTypes[k];
        if (
          arr !== undefined &&
          (!Array.isArray(arr) || arr.length > 60 || arr.some((x) => !safeText(x, 60)))
        )
          throw error('تعريفات الإيراد والمصروف غير صالحة');
      }
    }
    if (
      newCashSeq !== undefined &&
      (!Number.isInteger(Number(newCashSeq)) || Number(newCashSeq) < 0)
    )
      throw error('ترقيم أذون الخزينة غير صالح');
  }
  const productDiff = diffs.products,
    customerDiff = diffs.customers,
    supplierDiff = diffs.suppliers,
    saleDiff = diffs.sales,
    returnDiff = diffs.returns,
    purchaseDiff = diffs.purchases,
    purchaseReturnDiff = diffs.purchaseReturns,
    cashDiff = diffs.cash;
  if (Number(next.version) !== dataVersion)
    throw error('تغيّرت البيانات بواسطة مستخدم آخر. أعد تحميل الصفحة ثم حاول مجدداً.', 409);
  if (seqDelta < 0 || seqDelta > saleDiff.added.length + purchaseDiff.added.length + 1)
    throw error('تسلسل الفواتير غير صالح');
  if (productDiff.added.length && !hasAction(user, 'products', 'create'))
    throw error('لا تملك صلاحية إضافة الأصناف', 403);
  if (productDiff.removed.length && !hasAction(user, 'products', 'delete'))
    throw error('لا تملك صلاحية حذف الأصناف', 403);
  if (
    productDiff.changed.some(
      ([x, y]) =>
        Object.keys(x).some((k) => !['qty', 'buy', 'stock'].includes(k) && !same(x[k], y[k])) ||
        Object.keys(y).some((k) => !(k in x) && !['qty', 'buy', 'stock'].includes(k)),
    ) &&
    !hasAction(user, 'products', 'edit')
  )
    throw error('لا تملك صلاحية تعديل الأصناف', 403);
  if (customerDiff.added.length && !hasAction(user, 'contacts', 'create'))
    throw error('لا تملك صلاحية إضافة العملاء', 403);
  if (customerDiff.removed.length && !hasAction(user, 'contacts', 'delete'))
    throw error('لا تملك صلاحية حذف العملاء', 403);
  if (
    customerDiff.changed.some(
      ([x, y]) =>
        Object.keys(x).some((k) => k !== 'balance' && !same(x[k], y[k])) ||
        Object.keys(y).some((k) => !(k in x) && k !== 'balance'),
    ) &&
    !hasAction(user, 'contacts', 'edit')
  )
    throw error('لا تملك صلاحية تعديل العملاء', 403);
  if (supplierDiff.added.length && !hasAction(user, 'contacts', 'create'))
    throw error('لا تملك صلاحية إضافة الموردين', 403);
  if (supplierDiff.removed.length && !hasAction(user, 'contacts', 'delete'))
    throw error('لا تملك صلاحية حذف الموردين', 403);
  if (
    supplierDiff.changed.some(
      ([x, y]) =>
        Object.keys(x).some((k) => k !== 'balance' && !same(x[k], y[k])) ||
        Object.keys(y).some((k) => !(k in x) && k !== 'balance'),
    ) &&
    !hasAction(user, 'contacts', 'edit')
  )
    throw error('لا تملك صلاحية تعديل الموردين', 403);
  if (purchaseDiff.removed.length && !hasAction(user, 'purchases', 'delete'))
    throw error('لا تملك صلاحية حذف فواتير الشراء', 403);
  if (saleDiff.removed.length && !hasAction(user, 'sales', 'delete'))
    throw error('لا تملك صلاحية حذف فواتير البيع', 403);
  if (saleDiff.added.length && !hasAction(user, 'sales', 'create'))
    throw error('لا تملك صلاحية تسجيل المبيعات', 403);
  if (purchaseDiff.added.length && !hasAction(user, 'purchases', 'create'))
    throw error('لا تملك صلاحية تسجيل المشتريات', 403);
  if (saleDiff.changed.length && !hasAction(user, 'sales', 'edit'))
    throw error('لا تملك صلاحية تعديل فواتير البيع', 403);
  if (returnDiff.added.length && !hasAction(user, 'sales', 'create'))
    throw error('لا تملك صلاحية تسجيل مرتجعات المبيعات', 403);
  if (returnDiff.changed.length && !hasAction(user, 'sales', 'edit'))
    throw error('لا تملك صلاحية تعديل مرتجعات المبيعات', 403);
  if (returnDiff.removed.length && !hasAction(user, 'sales', 'delete'))
    throw error('لا تملك صلاحية حذف مرتجعات المبيعات', 403);
  if (purchaseReturnDiff.added.length && !hasAction(user, 'purchases', 'create'))
    throw error('لا تملك صلاحية تسجيل مرتجعات المشتريات', 403);
  if (purchaseReturnDiff.changed.length && !hasAction(user, 'purchases', 'edit'))
    throw error('لا تملك صلاحية تعديل مرتجعات المشتريات', 403);
  if (purchaseReturnDiff.removed.length && !hasAction(user, 'purchases', 'delete'))
    throw error('لا تملك صلاحية حذف مرتجعات المشتريات', 403);
  for (const [, after] of purchaseDiff.changed) {
    if (!hasAction(user, 'purchases', 'edit'))
      throw error('لا تملك صلاحية تعديل فواتير الشراء', 403);
    const mp = next.products.find((x) => x.name === after.product),
      mwh = String(after.warehouseId || next.warehouses[0].id);
    if (!next.warehouses.some((w) => String(w.id) === mwh)) throw error('المخزن المحدد غير موجود');
    if (
      !next.suppliers.some((x) => x.name === after.supplier) ||
      !mp ||
      !Number.isInteger(Number(after.qty)) ||
      after.qty < 1 ||
      !finite(after.total) ||
      !finite(after.paid) ||
      after.paid > after.total ||
      !finite(after.price) ||
      Math.abs(Number(after.total) - Number(after.qty) * Number(after.price)) > 0.02
    )
      throw error('بيانات فاتورة الشراء المعدلة غير صالحة');
  }
  for (const [, after] of saleDiff.changed) {
    if (!hasAction(user, 'sales', 'edit')) throw error('لا تملك صلاحية تعديل فواتير البيع', 403);
    const mp = next.products.find((x) => x.name === after.product),
      mq = Number(after.qty),
      mbase = mp && mp.sell * mq,
      minterest = Number(after.interest || 0),
      mpaid = Number(after.paid);
    if (
      !mp ||
      !Number.isInteger(mq) ||
      mq < 1 ||
      !finite(after.total) ||
      !finite(mpaid) ||
      mpaid < 0 ||
      mpaid > after.total ||
      Math.abs(after.total - (mbase + minterest)) > 0.02 ||
      minterest < 0
    )
      throw error('بيانات الفاتورة المعدلة غير صالحة');
    const mwh = String(after.warehouseId || next.warehouses[0].id);
    if (!next.warehouses.some((w) => String(w.id) === mwh)) throw error('المخزن المحدد غير موجود');
    if (after.type === 'تقسيط') {
      if (
        !Number.isInteger(Number(after.installments)) ||
        after.installments < 1 ||
        !finite(after.monthly) ||
        !finite(after.rate || 0) ||
        (!next.customers.some((c) => c.name === after.customer) && mpaid < after.total)
      )
        throw error('بيانات التقسيط أو العميل غير صالحة');
    } else if (after.type !== 'نقدي' || Math.abs(mpaid - after.total) > 0.02)
      throw error('نوع السداد غير صالح');
  }
  for (const r of [...returnDiff.added, ...returnDiff.changed.map(([, b]) => b)]) {
    const sale = next.sales.find((x) => String(x.id) === String(r.saleId));
    if (
      !sale ||
      !safeText(r.customer) ||
      !safeText(r.product) ||
      r.customer !== sale.customer ||
      r.product !== sale.product ||
      !Number.isInteger(Number(r.qty)) ||
      Number(r.qty) < 1 ||
      !finite(r.total) ||
      !finite(r.refund) ||
      Number(r.refund) > Number(r.total) + 0.01 ||
      Math.abs(Number(r.total) - (Number(sale.total) * Number(r.qty)) / Number(sale.qty)) > 0.05 ||
      Math.abs(Number(r.refund) - (Number(sale.paid) * Number(r.qty)) / Number(sale.qty)) > 0.05
    )
      throw error('بيانات مرتجع البيع غير صالحة');
    const rwh = String(r.warehouseId || sale.warehouseId || next.warehouses[0].id);
    if (
      rwh !== String(sale.warehouseId || next.warehouses[0].id) ||
      !next.warehouses.some((w) => String(w.id) === rwh)
    )
      throw error('مخزن مرتجع البيع غير صالح');
  }
  const returnedQty = new Map();
  for (const r of next.returns) {
    const k = String(r.saleId);
    returnedQty.set(k, (returnedQty.get(k) || 0) + Number(r.qty));
  }
  for (const [sid, q] of returnedQty) {
    const sale = next.sales.find((x) => String(x.id) === sid);
    if (!sale || q > Number(sale.qty)) throw error('كمية المرتجعات تتجاوز كمية فاتورة البيع');
  }
  for (const s of saleDiff.removed)
    if (returnedQty.has(String(s.id))) throw error('لا يمكن حذف فاتورة بيع لها مرتجعات');
  for (const [before] of saleDiff.changed)
    if (returnedQty.has(String(before.id))) throw error('لا يمكن تعديل فاتورة بيع لها مرتجعات');
  for (const r of [...purchaseReturnDiff.added, ...purchaseReturnDiff.changed.map(([, b]) => b)]) {
    const pur = next.purchases.find((x) => String(x.id) === String(r.purchaseId));
    if (
      !pur ||
      !safeText(r.supplier) ||
      !safeText(r.product) ||
      r.supplier !== pur.supplier ||
      r.product !== pur.product ||
      !Number.isInteger(Number(r.qty)) ||
      Number(r.qty) < 1 ||
      !finite(r.total) ||
      !finite(r.refund) ||
      Number(r.refund) > Number(r.total) + 0.01 ||
      Math.abs(Number(r.total) - (Number(pur.total) * Number(r.qty)) / Number(pur.qty)) > 0.07 ||
      Math.abs(Number(r.refund) - (Number(pur.paid) * Number(r.qty)) / Number(pur.qty)) > 0.07
    )
      throw error('بيانات مرتجع الشراء غير صالحة');
    const rwh = String(r.warehouseId || pur.warehouseId || next.warehouses[0].id);
    if (
      rwh !== String(pur.warehouseId || next.warehouses[0].id) ||
      !next.warehouses.some((w) => String(w.id) === rwh)
    )
      throw error('مخزن مرتجع الشراء غير صالح');
  }
  const purchaseReturnedQty = new Map();
  for (const r of next.purchaseReturns) {
    const k = String(r.purchaseId);
    purchaseReturnedQty.set(k, (purchaseReturnedQty.get(k) || 0) + Number(r.qty));
  }
  for (const [pid, q] of purchaseReturnedQty) {
    const pur = next.purchases.find((x) => String(x.id) === pid);
    if (!pur || q > Number(pur.qty)) throw error('كمية المرتجعات تتجاوز كمية فاتورة الشراء');
  }
  for (const p of purchaseDiff.removed)
    if (purchaseReturnedQty.has(String(p.id))) throw error('لا يمكن حذف فاتورة شراء لها مرتجعات');
  for (const [before] of purchaseDiff.changed)
    if (purchaseReturnedQty.has(String(before.id)))
      throw error('لا يمكن تعديل فاتورة شراء لها مرتجعات');
  for (const s of saleDiff.added) {
    const p = old.products.find((x) => x.name === s.product);
    const qty = Number(s.qty),
      base = p && p.sell * qty,
      interest = Number(s.interest || 0),
      paid = Number(s.paid);
    if (
      !p ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > p.qty ||
      !finite(s.total) ||
      !finite(paid) ||
      paid > s.total ||
      Math.abs(s.total - (base + interest)) > 0.02 ||
      interest < 0
    )
      throw error('بيانات فاتورة البيع أو سعرها غير متطابقة مع المخزون');
    const wh = String(s.warehouseId || old.warehouses[0].id);
    if (!old.warehouses.some((w) => String(w.id) === wh)) throw error('المخزن المحدد غير موجود');
    if (qty > Number(p.stock?.[wh] || 0)) throw error('الكمية غير متوفرة في المخزن المحدد');
    if (s.type === 'تقسيط') {
      if (
        !Number.isInteger(Number(s.installments)) ||
        s.installments < 1 ||
        !finite(s.monthly) ||
        !finite(s.rate || 0) ||
        (!old.customers.some((c) => c.name === s.customer) && paid < s.total)
      )
        throw error('بيانات التقسيط أو العميل غير صالحة');
    } else if (s.type !== 'نقدي' || Math.abs(paid - s.total) > 0.02)
      throw error('نوع السداد غير صالح');
  }
  for (const pur of purchaseDiff.added) {
    const product = old.products.find((x) => x.name === pur.product);
    const wh = String(pur.warehouseId || old.warehouses[0].id);
    if (!old.warehouses.some((w) => String(w.id) === wh)) throw error('المخزن المحدد غير موجود');
    if (
      !old.suppliers.some((s) => s.name === pur.supplier) ||
      !product ||
      !Number.isInteger(Number(pur.qty)) ||
      pur.qty < 1 ||
      !finite(pur.total) ||
      !finite(pur.paid) ||
      pur.paid > pur.total ||
      !finite(pur.price) ||
      Math.abs(Number(pur.total) - Number(pur.qty) * Number(pur.price)) > 0.02
    )
      throw error('بيانات فاتورة الشراء غير صالحة');
  }
  const expectedStock = new Map(),
    expectedWarehouse = new Map();
  const addWarehouseDelta = (pid, wh, delta) => {
    const key = String(pid) + '|' + String(wh);
    expectedWarehouse.set(key, (expectedWarehouse.get(key) || 0) + Number(delta));
  };
  for (const s of saleDiff.added) {
    const p = old.products.find((x) => x.name === s.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) - Number(s.qty));
    addWarehouseDelta(p.id, s.warehouseId || old.warehouses[0].id, -Number(s.qty));
  }
  for (const pur of purchaseDiff.added) {
    const p =
      old.products.find((x) => x.name === pur.product) ||
      next.products.find((x) => x.name === pur.product);
    if (!p) throw error('صنف المشتريات غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) + Number(pur.qty));
    addWarehouseDelta(p.id, pur.warehouseId || old.warehouses[0].id, Number(pur.qty));
  }
  for (const pur of purchaseDiff.removed) {
    const p = old.products.find((x) => x.name === pur.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) - Number(pur.qty));
    addWarehouseDelta(p.id, pur.warehouseId || old.warehouses[0].id, -Number(pur.qty));
  }
  for (const [before, after] of purchaseDiff.changed) {
    const pb = old.products.find((x) => x.name === before.product);
    if (pb) {
      expectedStock.set(
        String(pb.id),
        (expectedStock.get(String(pb.id)) || 0) - Number(before.qty),
      );
      addWarehouseDelta(pb.id, before.warehouseId || old.warehouses[0].id, -Number(before.qty));
    }
    const pa = next.products.find((x) => x.name === after.product);
    if (pa) {
      expectedStock.set(String(pa.id), (expectedStock.get(String(pa.id)) || 0) + Number(after.qty));
      addWarehouseDelta(pa.id, after.warehouseId || next.warehouses[0].id, Number(after.qty));
    }
  }
  for (const s of saleDiff.removed) {
    const p = old.products.find((x) => x.name === s.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) + Number(s.qty));
    addWarehouseDelta(p.id, s.warehouseId || old.warehouses[0].id, Number(s.qty));
  }
  for (const [before, after] of saleDiff.changed) {
    const pb = old.products.find((x) => x.name === before.product);
    if (pb) {
      expectedStock.set(
        String(pb.id),
        (expectedStock.get(String(pb.id)) || 0) + Number(before.qty),
      );
      addWarehouseDelta(pb.id, before.warehouseId || old.warehouses[0].id, Number(before.qty));
    }
    const pa = next.products.find((x) => x.name === after.product);
    if (pa) {
      expectedStock.set(String(pa.id), (expectedStock.get(String(pa.id)) || 0) - Number(after.qty));
      addWarehouseDelta(pa.id, after.warehouseId || next.warehouses[0].id, -Number(after.qty));
    }
  }
  for (const r of returnDiff.added) {
    const p = old.products.find((x) => x.name === r.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) + Number(r.qty));
    addWarehouseDelta(p.id, r.warehouseId || old.warehouses[0].id, Number(r.qty));
  }
  for (const r of returnDiff.removed) {
    const p = old.products.find((x) => x.name === r.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) - Number(r.qty));
    addWarehouseDelta(p.id, r.warehouseId || old.warehouses[0].id, -Number(r.qty));
  }
  for (const [before, after] of returnDiff.changed) {
    const pb = old.products.find((x) => x.name === before.product);
    if (pb) {
      expectedStock.set(
        String(pb.id),
        (expectedStock.get(String(pb.id)) || 0) - Number(before.qty),
      );
      addWarehouseDelta(pb.id, before.warehouseId || old.warehouses[0].id, -Number(before.qty));
    }
    const pa = next.products.find((x) => x.name === after.product);
    if (pa) {
      expectedStock.set(String(pa.id), (expectedStock.get(String(pa.id)) || 0) + Number(after.qty));
      addWarehouseDelta(pa.id, after.warehouseId || next.warehouses[0].id, Number(after.qty));
    }
  }
  for (const r of purchaseReturnDiff.added) {
    const p = old.products.find((x) => x.name === r.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) - Number(r.qty));
    addWarehouseDelta(p.id, r.warehouseId || old.warehouses[0].id, -Number(r.qty));
  }
  for (const r of purchaseReturnDiff.removed) {
    const p = old.products.find((x) => x.name === r.product);
    if (!p) throw error('الصنف غير موجود');
    expectedStock.set(String(p.id), (expectedStock.get(String(p.id)) || 0) + Number(r.qty));
    addWarehouseDelta(p.id, r.warehouseId || old.warehouses[0].id, Number(r.qty));
  }
  for (const [before, after] of purchaseReturnDiff.changed) {
    const pb = old.products.find((x) => x.name === before.product);
    if (pb) {
      expectedStock.set(
        String(pb.id),
        (expectedStock.get(String(pb.id)) || 0) + Number(before.qty),
      );
      addWarehouseDelta(pb.id, before.warehouseId || old.warehouses[0].id, Number(before.qty));
    }
    const pa = next.products.find((x) => x.name === after.product);
    if (pa) {
      expectedStock.set(String(pa.id), (expectedStock.get(String(pa.id)) || 0) - Number(after.qty));
      addWarehouseDelta(pa.id, after.warehouseId || next.warehouses[0].id, -Number(after.qty));
    }
  }
  for (const [a, b] of productDiff.changed)
    if (Number(b.qty) - Number(a.qty) !== (expectedStock.get(String(a.id)) || 0))
      throw error('تغيير كمية المخزون يجب أن يقابله مستند بيع أو شراء');
  for (const [a, b] of productDiff.changed) {
    const keys = new Set([...Object.keys(a.stock || {}), ...Object.keys(b.stock || {})]);
    for (const wh of keys)
      if (
        Number(b.stock?.[wh] || 0) - Number(a.stock?.[wh] || 0) !==
        (expectedWarehouse.get(String(a.id) + '|' + String(wh)) || 0)
      )
        throw error('حركة الكميات بين المخازن يجب أن يقابلها مستند بيع أو شراء');
  }
  for (const [before, after] of productDiff.changed)
    if (
      Number(before.buy) !== Number(after.buy) &&
      !purchaseDiff.added.some(
        (p) =>
          p.product === before.name &&
          Math.abs(Number(p.total) / Number(p.qty) - Number(after.buy)) < 0.02,
      ) &&
      !purchaseDiff.changed.some(
        ([x, y]) =>
          y.product === before.name &&
          Math.abs(Number(y.total) / Number(y.qty) - Number(after.buy)) < 0.02,
      )
    )
      throw error('تغيير سعر الشراء يجب أن يقابله فاتورة شراء');
  const expected = [];
  for (const s of saleDiff.added)
    if (s.paid > 0)
      expected.push({ type: 'داخل', amount: Number(s.paid), title: `فاتورة بيع #${s.id}` });
  for (const p of purchaseDiff.added)
    if (p.paid > 0)
      expected.push({ type: 'خارج', amount: Number(p.paid), title: `فاتورة شراء #${p.id}` });
  for (const r of returnDiff.added)
    if (Number(r.refund) >= 0.01)
      expected.push({ type: 'خارج', amount: Number(r.refund), title: `مرتجع بيع #${r.id} • ` });
  for (const r of purchaseReturnDiff.added)
    if (Number(r.refund) >= 0.01)
      expected.push({ type: 'داخل', amount: Number(r.refund), title: `مرتجع شراء #${r.id} • ` });
  for (const c of cashDiff.added) {
    if (
      !safeText(c.title) ||
      !['داخل', 'خارج'].includes(c.type) ||
      !finite(c.amount, 0.01) ||
      !['نقدي', 'تحويل بنكي', 'بطاقة'].includes(c.method)
    )
      throw error('بيانات حركة الخزينة غير صالحة');
    if (
      (c.title.startsWith('تحصيل من ') &&
        (c.type !== 'داخل' || !old.customers.some((x) => c.title === `تحصيل من ${x.name}`))) ||
      (c.title.startsWith('سداد إلى ') &&
        (c.type !== 'خارج' || !old.suppliers.some((x) => c.title === `سداد إلى ${x.name}`)))
    )
      throw error('الجهة المرتبطة بالحركة غير موجودة');
    const i = expected.findIndex(
      (x) =>
        x.type === c.type && Math.abs(x.amount - c.amount) < 0.02 && c.title.startsWith(x.title),
    );
    if (i >= 0) {
      expected.splice(i, 1);
      continue;
    }
    const collection =
      c.type === 'داخل' &&
      c.title.startsWith('تحصيل من ') &&
      old.customers.some((x) => c.title === `تحصيل من ${x.name}`) &&
      has(user, 'collections.write');
    const supplierPayment =
      c.type === 'خارج' &&
      c.title.startsWith('سداد إلى ') &&
      old.suppliers.some((x) => c.title === `سداد إلى ${x.name}`) &&
      hasAction(user, 'cash', 'create');
    const invoiceSaleCash =
      c.type === 'داخل' &&
      String(c.title || '').startsWith('فاتورة بيع #') &&
      hasAction(user, 'sales', 'create');
    const invoicePurchaseCash =
      c.type === 'خارج' &&
      String(c.title || '').startsWith('فاتورة شراء #') &&
      hasAction(user, 'purchases', 'create');
    if (
      !collection &&
      !supplierPayment &&
      !invoiceSaleCash &&
      !invoicePurchaseCash &&
      !hasAction(user, 'cash', 'create')
    )
      throw error('لا تملك صلاحية تسجيل حركة خزينة', 403);
  }
  if (expected.length) throw error('حركة الخزينة المرتبطة بالفاتورة غير موجودة');
  const saleDebt = (x) => (Number(x.total) || 0) - (Number(x.paid) || 0);
  for (const c of old.customers) {
    const target = next.customers.find((x) => String(x.id) === String(c.id));
    let debtDelta = 0;
    for (const s of saleDiff.added) if (s.customer === c.name) debtDelta += saleDebt(s);
    for (const s of saleDiff.removed) if (s.customer === c.name) debtDelta -= saleDebt(s);
    for (const [a, b] of saleDiff.changed) {
      if (a.customer === c.name) debtDelta -= saleDebt(a);
      if (b.customer === c.name) debtDelta += saleDebt(b);
    }
    const returnDebt = (r) => (Number(r.total) || 0) - (Number(r.refund) || 0);
    for (const r of returnDiff.added) if (r.customer === c.name) debtDelta -= returnDebt(r);
    for (const r of returnDiff.removed) if (r.customer === c.name) debtDelta += returnDebt(r);
    for (const [a, b] of returnDiff.changed) {
      if (a.customer === c.name) debtDelta += returnDebt(a);
      if (b.customer === c.name) debtDelta -= returnDebt(b);
    }
    const collectKey = `تحصيل من ${c.name}`,
      isCollect = (x) => x && x.type === 'داخل' && x.title === collectKey;
    const collectDelta =
      cashDiff.added.filter(isCollect).reduce((n, x) => n + Number(x.amount), 0) -
      cashDiff.removed.filter(isCollect).reduce((n, x) => n + Number(x.amount), 0) +
      cashDiff.changed.reduce(
        (n, [a, b]) =>
          isCollect(a) || isCollect(b) ? n + Number(b.amount || 0) - Number(a.amount || 0) : n,
        0,
      );
    const allocatedDelta = collectDelta
      ? saleDiff.changed.reduce(
          (n, [a, b]) =>
            a.customer === c.name ? n + (Number(b.paid) || 0) - (Number(a.paid) || 0) : n,
          0,
        )
      : 0;
    if (
      Math.abs(
        Number(target?.balance ?? c.balance) -
          Number(c.balance) -
          debtDelta +
          collectDelta -
          allocatedDelta,
      ) > 0.02
    )
      throw error('رصيد العميل يجب أن يتطابق مع الفواتير والتحصيلات');
  }
  for (const c of customerDiff.added)
    if (!finite(c.balance)) throw error('رصيد العميل الجديد غير صالح');
  const purchaseDebt = (x) => (Number(x.total) || 0) - (Number(x.paid) || 0);
  for (const s of old.suppliers) {
    const target = next.suppliers.find((x) => String(x.id) === String(s.id));
    let billedDelta = 0;
    for (const p of purchaseDiff.added) if (p.supplier === s.name) billedDelta += purchaseDebt(p);
    for (const p of purchaseDiff.removed) if (p.supplier === s.name) billedDelta -= purchaseDebt(p);
    for (const [a, b] of purchaseDiff.changed) {
      if (a.supplier === s.name) billedDelta -= purchaseDebt(a);
      if (b.supplier === s.name) billedDelta += purchaseDebt(b);
    }
    const pReturnDebt = (r) => (Number(r.total) || 0) - (Number(r.refund) || 0);
    for (const r of purchaseReturnDiff.added)
      if (r.supplier === s.name) billedDelta -= pReturnDebt(r);
    for (const r of purchaseReturnDiff.removed)
      if (r.supplier === s.name) billedDelta += pReturnDebt(r);
    for (const [a, b] of purchaseReturnDiff.changed) {
      if (a.supplier === s.name) billedDelta += pReturnDebt(a);
      if (b.supplier === s.name) billedDelta -= pReturnDebt(b);
    }
    const payKey = `سداد إلى ${s.name}`,
      isPay = (x) => x && x.type === 'خارج' && x.title === payKey;
    const paid =
      cashDiff.added.filter(isPay).reduce((n, x) => n + Number(x.amount), 0) -
      cashDiff.removed.filter(isPay).reduce((n, x) => n + Number(x.amount), 0) +
      cashDiff.changed.reduce(
        (n, [a, b]) =>
          isPay(a) || isPay(b) ? n + Number(b.amount || 0) - Number(a.amount || 0) : n,
        0,
      );
    if (
      Math.abs(Number(target?.balance ?? s.balance) - Number(s.balance) - billedDelta + paid) > 0.02
    )
      throw error('رصيد المورد يجب أن يتطابق مع فواتير الشراء والسداد');
  }
  for (const s of supplierDiff.added)
    if (!finite(s.balance)) throw error('رصيد المورد الجديد غير صالح');
  const invoiceType = (x) => {
    const t = String(x?.title || '');
    return t.startsWith('فاتورة بيع #')
      ? 'sales'
      : t.startsWith('فاتورة شراء #')
        ? 'purchases'
        : t.startsWith('مرتجع بيع #')
          ? 'sales'
          : t.startsWith('مرتجع شراء #')
            ? 'purchases'
            : null;
  };
  for (const c of cashDiff.removed)
    if (
      !(invoiceType(c) && hasAction(user, invoiceType(c), 'delete')) &&
      !hasAction(user, 'cash', 'delete')
    )
      throw error('لا تملك صلاحية حذف حركة الخزينة', 403);
  for (const [a, b] of cashDiff.changed)
    if (
      !(
        invoiceType(a) &&
        invoiceType(a) === invoiceType(b) &&
        hasAction(user, invoiceType(a), 'edit')
      ) &&
      !hasAction(user, 'cash', 'edit')
    )
      throw error('لا تملك صلاحية تعديل حركة الخزينة', 403);
  for (const key of [
    'products',
    'customers',
    'suppliers',
    'sales',
    'returns',
    'purchaseReturns',
    'purchases',
    'cash',
  ]) {
    const ids = next[key].map((x) => String(x.id));
    if (new Set(ids).size !== ids.length) throw error('توجد سجلات مكررة');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    writeState(next);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { ok: true, version: dataVersion };
}
async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  if (
    pathname.startsWith('/api/') &&
    !['/api/health', '/api/login'].includes(pathname) &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  ) {
    const contentType = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (contentType !== 'application/json')
      return json(res, 415, { error: 'نوع محتوى الطلب غير مدعوم' });
  }
  if (req.method === 'GET' && pathname === '/api/health') return json(res, 200, { ok: true });
  if (req.method === 'POST' && pathname === '/api/login') {
    const b = await body(req),
      username = String(b.username || ''),
      password = String(b.password || '');
    if (username.length > 80 || password.length > 1024)
      return json(res, 400, { error: 'بيانات تسجيل الدخول غير صالحة' });
    const now = Date.now();
    for (const [key, value] of loginAttempts) if (value.until <= now) loginAttempts.delete(key);
    const attemptKey = `${req.socket.remoteAddress || 'unknown'}:${username.toLowerCase()}`,
      attempt = loginAttempts.get(attemptKey);
    if (attempt?.count >= 10)
      return json(
        res,
        429,
        { error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة' },
        { 'Retry-After': String(Math.max(1, Math.ceil((attempt.until - now) / 1000))) },
      );
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now);
    const u = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
    if (!u || !u.active || !(await verifyPassword(password, u.password_hash))) {
      if (loginAttempts.size >= 10000) loginAttempts.delete(loginAttempts.keys().next().value);
      loginAttempts.set(attemptKey, {
        count: (attempt?.count || 0) + 1,
        until: attempt?.until || now + 15 * 60 * 1000,
      });
      return json(res, 401, { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }
    loginAttempts.delete(attemptKey);
    const token = crypto.randomBytes(32).toString('base64url'),
      expiry = Date.now() + 8 * 60 * 60 * 1000;
    db.prepare(
      'INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',
    ).run(hashToken(token), u.id, expiry, Date.now());
    return json(
      res,
      200,
      { user: cleanUser(u), permissions: permissionList(u) },
      {
        'Set-Cookie': `madar_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
      },
    );
  }
  if (req.method === 'POST' && pathname === '/api/logout') {
    const t = cookies(req).madar_session;
    if (t) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(t));
    return json(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': 'madar_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' },
    );
  }
  if (pathname === '/api/me' && req.method === 'GET') {
    const u = requireAuth(req, res);
    if (!u) return;
    return json(res, 200, { user: cleanUser(u), permissions: permissionList(u) });
  }
  if (pathname === '/api/password' && req.method === 'POST') {
    const u = requireAuth(req, res);
    if (!u) return;
    const b = await body(req);
    if (String(b.password || '').length < 8 || String(b.password || '').length > 1024)
      return json(res, 400, { error: 'استخدم كلمة مرور من 8 إلى 1024 حرفاً' });
    if (!(await verifyPassword(String(b.current || ''), u.password_hash)))
      return json(res, 403, { error: 'كلمة المرور الحالية غير صحيحة' });
    db.prepare('UPDATE users SET password_hash=?,must_change=0 WHERE id=?').run(
      await hashPassword(String(b.password)),
      u.id,
    );
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare(
      'INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',
    ).run(hashToken(token), u.id, Date.now() + 8 * 60 * 60 * 1000, Date.now());
    const updated = db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    return json(
      res,
      200,
      { user: cleanUser(updated), permissions: permissionList(updated) },
      {
        'Set-Cookie': `madar_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
      },
    );
  }
  const u = requireAuth(req, res);
  if (!u) return;
  if (pathname === '/api/reset-demo' && req.method === 'POST') {
    if (!hasAction(u, 'settings', 'edit'))
      return json(res, 403, { error: 'لا تملك صلاحية إعادة ضبط البيانات' });
    db.exec('BEGIN IMMEDIATE');
    try {
      writeState(structuredClone(starter));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return json(res, 200, { ok: true, version: dataVersion });
  }
  if (pathname === '/api/state' && req.method === 'GET') {
    const state = readState(),
      caps = permissionList(u);
    if (!hasAction(u, 'products', 'view')) state.products = [];
    if (!hasAction(u, 'contacts', 'view') && !hasAction(u, 'sales', 'view')) state.customers = [];
    if (!hasAction(u, 'contacts', 'view') && !hasAction(u, 'purchases', 'view'))
      state.suppliers = [];
    if (
      !hasAction(u, 'products', 'view') &&
      !hasAction(u, 'sales', 'view') &&
      !hasAction(u, 'purchases', 'view')
    )
      state.warehouses = [];
    if (!hasAction(u, 'sales', 'view')) state.sales = [];
    if (!hasAction(u, 'purchases', 'view')) state.purchases = [];
    if (!hasAction(u, 'cash', 'view')) state.cash = [];
    if (!hasAction(u, 'settings', 'view'))
      state.settings = { store: 'مَدار', currency: 'ج.م', phone: '' };
    return json(res, 200, { state, user: cleanUser(u), permissions: caps });
  }
  if (pathname === '/api/state' && req.method === 'PUT') {
    let b;
    try {
      b = await body(req);
    } catch (e) {
      return json(res, e.status || 400, { error: e.message });
    }
    const old = readState(),
      incoming = b.state;
    if (!incoming) return json(res, 400, { error: 'بيانات الحالة غير صالحة' });
    if (!hasAction(u, 'products', 'view')) {
      incoming.products = old.products;
      incoming.warehouses = old.warehouses;
    }
    if (!hasAction(u, 'contacts', 'view')) {
      incoming.customers = old.customers;
      incoming.suppliers = old.suppliers;
    }
    if (!hasAction(u, 'sales', 'view')) incoming.sales = old.sales;
    if (!hasAction(u, 'purchases', 'view')) incoming.purchases = old.purchases;
    if (!hasAction(u, 'cash', 'view')) incoming.cash = old.cash;
    if (!hasAction(u, 'settings', 'view')) incoming.settings = old.settings;
    if (!Array.isArray(incoming.warehouses) || !incoming.warehouses.length)
      incoming.warehouses = old.warehouses.map((w) => ({ ...w }));
    if (Array.isArray(incoming.products))
      for (const p of incoming.products) {
        if (
          !p.stock ||
          typeof p.stock !== 'object' ||
          Array.isArray(p.stock) ||
          !Object.keys(p.stock).length
        )
          p.stock = { [String(incoming.warehouses[0].id)]: Number(p.qty) || 0 };
      }
    try {
      const out = validateState(u, incoming, old);
      return json(res, 200, out);
    } catch (e) {
      return json(res, e.status || 400, { error: e.message });
    }
  }
  if (pathname === '/api/users' && req.method === 'POST') {
    if (!hasAction(u, 'users', 'create'))
      return json(res, 403, { error: 'لا تملك صلاحية إضافة المستخدمين' });
    const b = await body(req),
      permissions = b.permissions === undefined ? ROLE_PERMISSIONS[b.role] || [] : b.permissions;
    if (
      !safeText(b.name, 120) ||
      !safeText(b.username, 80) ||
      String(b.password || '').length < 8 ||
      String(b.password || '').length > 1024 ||
      !ROLES.includes(b.role) ||
      !validPermissions(permissions)
    )
      return json(res, 400, {
        error: 'بيانات المستخدم أو صلاحياته غير صالحة؛ كلمة المرور من 8 إلى 1024 حرفاً',
      });
    if (!permissions.every((permission) => userPermissions(u).includes(permission)))
      return json(res, 403, { error: 'لا يمكنك منح صلاحيات لا تملكها' });
    try {
      const result = db
        .prepare(
          'INSERT INTO users(name,username,role,password_hash,permissions_json,active,must_change) VALUES(?,?,?,?,?,1,0)',
        )
        .run(
          b.name,
          b.username,
          b.role,
          await hashPassword(b.password),
          JSON.stringify(permissions),
        );
      return json(res, 201, {
        user: cleanUser(db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid)),
      });
    } catch {
      return json(res, 409, { error: 'اسم المستخدم مستخدم بالفعل' });
    }
  }
  if (pathname === '/api/users' && req.method === 'GET') {
    if (!hasAction(u, 'users', 'view'))
      return json(res, 403, { error: 'لا تملك صلاحية عرض المستخدمين' });
    return json(res, 200, {
      users: db
        .prepare(
          'SELECT id,name,username,role,active,must_change,permissions_json FROM users ORDER BY id',
        )
        .all()
        .map(cleanUser),
    });
  }
  if (pathname.startsWith('/api/users/') && req.method === 'PATCH') {
    const id = Number(pathname.split('/').pop()),
      b = await body(req),
      target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    if (!target) return json(res, 404, { error: 'المستخدم غير موجود' });
    const keys = Object.keys(b),
      isToggle = typeof b.active === 'boolean' && keys.length === 1;
    if (
      keys.some((key) => !['name', 'role', 'permissions', 'active', 'password'].includes(key)) ||
      (Object.hasOwn(b, 'active') && !isToggle) ||
      (b.name !== undefined && !safeText(b.name, 120))
    )
      return json(res, 400, { error: 'بيانات تعديل المستخدم غير صالحة' });
    const action = isToggle ? 'delete' : 'edit';
    if (!hasAction(u, 'users', action))
      return json(res, 403, {
        error:
          action === 'delete'
            ? 'لا تملك صلاحية تفعيل أو إيقاف المستخدمين'
            : 'لا تملك صلاحية تعديل المستخدمين',
      });
    if (id === u.id && b.active === false)
      return json(res, 400, { error: 'لا يمكنك إيقاف حسابك الحالي' });
    if (b.role && !ROLES.includes(b.role)) return json(res, 400, { error: 'الدور غير صالح' });
    const passwordChanged = b.password !== undefined;
    if (
      passwordChanged &&
      (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200)
    )
      return json(res, 400, { error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
    const nextPermissions =
      b.permissions === undefined
        ? b.role && b.role !== target.role
          ? ROLE_PERMISSIONS[b.role]
          : null
        : b.permissions;
    if (nextPermissions !== null && !validPermissions(nextPermissions))
      return json(res, 400, { error: 'قائمة الصلاحيات غير صالحة' });
    if (
      nextPermissions !== null &&
      !nextPermissions.every((permission) => userPermissions(u).includes(permission))
    )
      return json(res, 403, { error: 'لا يمكنك منح صلاحيات لا تملكها' });
    if (
      id === u.id &&
      nextPermissions &&
      (!nextPermissions.includes('users.view') || !nextPermissions.includes('users.edit'))
    )
      return json(res, 400, { error: 'يجب إبقاء صلاحيتي عرض وإدارة المستخدمين على حسابك الحالي' });
    db.prepare(
      'UPDATE users SET name=COALESCE(?,name),role=COALESCE(?,role),permissions_json=COALESCE(?,permissions_json),active=COALESCE(?,active) WHERE id=?',
    ).run(
      b.name || null,
      b.role || null,
      nextPermissions === null ? null : JSON.stringify(nextPermissions),
      typeof b.active === 'boolean' ? Number(b.active) : null,
      id,
    );
    if (passwordChanged) {
      db.prepare('UPDATE users SET password_hash=?,must_change=0 WHERE id=?').run(
        await hashPassword(b.password),
        id,
      );
      if (id !== u.id) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    }
    if (b.active === false) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    return json(res, 200, {
      user: cleanUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)),
    });
  }
  if (pathname.startsWith('/api/users/') && req.method === 'DELETE') {
    const id = Number(pathname.split('/').pop()),
      target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    if (!target) return json(res, 404, { error: 'المستخدم غير موجود' });
    if (!hasAction(u, 'users', 'delete'))
      return json(res, 403, { error: 'لا تملك صلاحية حذف المستخدمين' });
    if (id === u.id) return json(res, 400, { error: 'لا يمكنك حذف حسابك الحالي' });
    if (
      target.role === 'مدير النظام' &&
      Number(target.active) === 1 &&
      db.prepare("SELECT COUNT(*) n FROM users WHERE role='مدير النظام' AND active=1").get().n <= 1
    )
      return json(res, 400, { error: 'لا يمكن حذف آخر مدير نظام نشط' });
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    db.prepare('DELETE FROM users WHERE id=?').run(id);
    return json(res, 200, { ok: true, id });
  }
  return json(res, 404, { error: 'المسار غير موجود' });
}
const server = http.createServer(async (req, res) => {
  if (!ALLOWED_HOSTS.has(String(req.headers.host || '').toLowerCase()))
    return json(res, 421, { error: 'اسم المضيف غير مسموح' });
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin),
        host = String(req.headers.host || '').toLowerCase();
      if (
        !['http:', 'https:'].includes(origin.protocol) ||
        origin.host.toLowerCase() !== host ||
        !ALLOWED_HOSTS.has(host)
      )
        return json(res, 403, { error: 'مصدر الطلب غير مسموح' });
    } catch {
      return json(res, 403, { error: 'مصدر الطلب غير مسموح' });
    }
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { Allow: 'GET, HEAD, POST, PUT, PATCH, OPTIONS' });
    return res.end();
  }
  try {
    if (req.url.startsWith('/api/')) return await route(req, res);
    if (!['GET', 'HEAD'].includes(req.method))
      return json(res, 405, { error: 'الطريقة غير مدعومة' });
    const publicFile = PUBLIC_FILES[new URL(req.url, 'http://localhost').pathname];
    if (!publicFile) return json(res, 404, { error: 'الملف غير موجود' });
    const full = path.join(ROOT, publicFile);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile())
      return json(res, 404, { error: 'الملف غير موجود' });
    const ext = path.extname(full);
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
    };
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent)
      json(res, e.status || 500, { error: e.status ? e.message : 'حدث خطأ داخلي في الخادم' });
  }
});
server.listen(PORT, HOST, () => {
  const address = server.address();
  if (address && typeof address === 'object' && Number(PORT) === 0) {
    ALLOWED_HOSTS.add(`${HOST}:${address.port}`.toLowerCase());
    ALLOWED_HOSTS.add(`127.0.0.1:${address.port}`);
    ALLOWED_HOSTS.add(`localhost:${address.port}`);
  }
  console.log(
    `Madar running at http://${HOST}:${address && typeof address === 'object' ? address.port : PORT}`,
  );
  if (HOST === '0.0.0.0')
    console.warn(
      'Warning: server exposed on all network interfaces. Use HTTPS behind a trusted reverse proxy for production.',
    );
});
let databaseClosed = false;
function closeDatabase() {
  if (!databaseClosed) {
    databaseClosed = true;
    db.close();
  }
}
server.on('close', closeDatabase);
process.on('SIGINT', () => {
  server.close(() => {
    closeDatabase();
    process.exit(0);
  });
});
process.on('SIGTERM', () => {
  server.close(() => {
    closeDatabase();
    process.exit(0);
  });
});
module.exports = server;
