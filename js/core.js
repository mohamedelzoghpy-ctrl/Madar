/*
 * Madar — Core state, API client, permissions, routing, and shared UI primitives.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

const starter = {
  settings: {
    store: 'مركز المدار للإطارات',
    currency: 'ج.م',
    phone: '01000000000',
  },
  warehouses: [{ id: 1, name: 'المخزن الرئيسي', location: '', phone: '', note: '' }],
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
    {
      id: 1,
      name: 'أحمد محمود',
      phone: '01012345678',
      balance: 3200,
      type: 'عميل',
    },
    {
      id: 2,
      name: 'مؤسسة النقل السريع',
      phone: '01123456789',
      balance: 0,
      type: 'عميل',
    },
    {
      id: 3,
      name: 'محمد سامي',
      phone: '01234567890',
      balance: 1450,
      type: 'عميل',
    },
  ],
  suppliers: [
    {
      id: 1,
      name: 'شركة النيل للإطارات',
      phone: '0223456789',
      balance: 12500,
      type: 'مورد',
    },
    {
      id: 2,
      name: 'قطع غيار الشرق',
      phone: '01098765432',
      balance: 0,
      type: 'مورد',
    },
    {
      id: 3,
      name: 'المتحدة للزيوت والبطاريات',
      phone: '0222233445',
      balance: 4800,
      type: 'مورد',
    },
  ],
  sales: [
    {
      id: 1004,
      customer: 'مؤسسة النقل السريع',
      product: 'إطار بريدجستون 205/55 R16',
      qty: 2,
      total: 9200,
      paid: 9200,
      type: 'نقدي',
      date: 'اليوم، 10:42 ص',
    },
    {
      id: 1003,
      customer: 'أحمد محمود',
      product: 'بطارية فارتا 70 أمبير',
      qty: 1,
      total: 2700,
      paid: 1200,
      type: 'تقسيط',
      date: 'اليوم، 09:18 ص',
    },
    {
      id: 1002,
      customer: 'محمد سامي',
      product: 'زيت موبيل 1 تخليقي 5W-30',
      qty: 3,
      total: 2670,
      paid: 2670,
      type: 'نقدي',
      date: 'أمس، 04:36 م',
    },
  ],
  purchases: [],
  cash: [
    {
      id: 1,
      type: 'داخل',
      title: 'مبيعات نقدية',
      amount: 9200,
      method: 'نقدي',
      date: 'اليوم، 10:42 ص',
    },
    {
      id: 2,
      type: 'داخل',
      title: 'تحصيل من أحمد محمود',
      amount: 1200,
      method: 'نقدي',
      date: 'اليوم، 09:18 ص',
    },
    {
      id: 3,
      type: 'خارج',
      title: 'مصروفات تشغيلية',
      amount: 650,
      method: 'نقدي',
      date: 'اليوم، 08:30 ص',
    },
  ],
  users: [
    {
      id: 1,
      name: 'مدير النظام',
      username: 'admin',
      role: 'مدير النظام',
      active: true,
    },
    {
      id: 2,
      name: 'محمد علي',
      username: 'm.ali',
      role: 'موظف مبيعات',
      active: true,
    },
  ],
  seq: 1005,
};

let db = null,
  auth = null,
  permissions = [],
  serverVersion = 0,
  page = 'dashboard',
  filter = 'all',
  query = '',
  fromDate = '',
  toDate = '',
  activeWarehouseId = null,
  saveQueue = Promise.resolve();

const app = document.getElementById('app');

const permissionSections = [
  ['dashboard', 'الرئيسية', 'ملخص النظام'],
  ['products', 'المخزون والأصناف', 'الأصناف والمخازن والأرصدة'],
  ['sales', 'المبيعات والفواتير', 'فواتير البيع والتحصيل'],
  ['purchases', 'المشتريات', 'فواتير الشراء والتوريد'],
  ['contacts', 'العملاء والموردون', 'بيانات الجهات والأرصدة'],
  ['cash', 'حركة الخزينة', 'المقبوضات والمدفوعات'],
  ['reports', 'التقارير', 'تقارير المخزون والمبيعات'],
  ['users', 'المستخدمون والصلاحيات', 'حسابات المستخدمين وأدوارهم'],
  ['settings', 'الإعدادات', 'بيانات المتجر وإعداداته'],
];

const permissionActions = [
  ['view', 'عرض'],
  ['create', 'إضافة'],
  ['edit', 'تعديل'],
  ['delete', 'حذف'],
  ['print', 'طباعة'],
];

const rolePermissionPresets = {
  'مدير النظام': permissionSections.flatMap(([section]) =>
    permissionActions.map(([action]) => `${section}.${action}`),
  ),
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

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

const money = (n) => fmt(n) + ' ' + (db?.settings?.currency || 'ج.م');

async function api(path, options = {}) {
  const r = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await r.json().catch(() => ({ error: 'استجابة غير صالحة' }));
  if (!r.ok)
    throw Object.assign(new Error(data.error || 'تعذر تنفيذ الطلب'), {
      status: r.status,
    });
  return data;
}

function save() {
  if (!db) return;
  const snapshot = JSON.parse(JSON.stringify(db));
  saveQueue = saveQueue
    .then(() => {
      snapshot.version = serverVersion;
      return api('/api/state', {
        method: 'PUT',
        body: JSON.stringify({ state: snapshot }),
      });
    })
    .then((result) => {
      serverVersion = result.version;
      db.version = result.version;
    })
    .catch((e) => {
      toast(e.message, 'error');
      loadState()
        .then(() => render())
        .catch(() => {});
    });
  return saveQueue;
}

const todaySales = () =>
  db.sales.reduce((s, x) => s + x.total, 0) -
  (db.returns || []).reduce((s, x) => s + (Number(x.total) || 0), 0);

const cashBalance = () =>
  db.cash.reduce((s, x) => s + (x.type === 'داخل' ? x.amount : -x.amount), 0);

async function loadState() {
  const x = await api('/api/state');
  auth = x.user;
  permissions = x.permissions;
  db = x.state;
  db.returns = Array.isArray(db.returns) ? db.returns : [];
  db.purchaseReturns = Array.isArray(db.purchaseReturns) ? db.purchaseReturns : [];
  serverVersion = Number(x.state.version || 0);
  if (permissions.includes('users.view')) {
    const u = await api('/api/users');
    db.users = u.users;
  }
  ensureWarehouseSelection();
  if (
    permissions.includes('contacts.write') &&
    [...db.customers, ...db.suppliers].some((c) => !Number(c.ts))
  ) {
    const now = Date.now();
    for (const c of [...db.customers, ...db.suppliers]) if (!Number(c.ts)) c.ts = now;
    save();
  }
  if (permissions.includes('cash.write') && ensureCashVouchers()) save();
}

async function boot() {
  try {
    const x = await api('/api/me');
    auth = x.user;
    permissions = x.permissions;
    await loadState();
    if (!can(page, 'view')) page = navItems.find(([id]) => can(id, 'view'))?.[0] || 'users';
    render();
    if (auth.mustChange) passwordModal(true);
  } catch {
    db = null;
    auth = null;
    renderLogin();
  }
}

const navItems = [
  ['dashboard', '▦', 'الرئيسية'],
  ['products', '◈', 'المخزون والأصناف'],
  ['sales', '↗', 'المبيعات'],
  ['purchases', '↙', 'المشتريات'],
  ['contacts', '♙', 'العملاء والموردون'],
  ['cash', '⇄', 'حركة الخزينة'],
  ['reports', '▤', 'التقارير'],
  ['users', '♧', 'المستخدمون والصلاحيات'],
  ['settings', '⚙', 'الإعدادات'],
];

const titleMap = {
  dashboard: 'نظرة عامة',
  products: 'المخزون والأصناف',
  sales: 'المبيعات',
  purchases: 'المشتريات',
  contacts: 'العملاء والموردون',
  cash: 'حركة الخزينة',
  reports: 'التقارير',
  users: 'المستخدمون والصلاحيات',
  settings: 'الإعدادات',
};

function can(section, action) {
  return permissions.includes(`${section}.${action}`);
}

function requireAction(section, action) {
  if (can(section, action)) return true;
  toast(
    `لا تملك صلاحية ${permissionActions.find(([key]) => key === action)?.[1] || action} ${permissionSections.find(([key]) => key === section)?.[1] || section}`,
    'error',
  );
  return false;
}

function setPage(p) {
  if (!can(p, 'view')) {
    toast('ليس لديك صلاحية الوصول إلى هذا القسم', 'error');
    return;
  }
  page = p;
  query = '';
  fromDate = '';
  toDate = '';
  render();
  document.querySelector('.sidebar')?.classList.remove('open');
}

function render() {
  if (!auth || !db) return renderLogin();
  if (!can(page, 'view')) page = navItems.find(([id]) => can(id, 'view'))?.[0] || 'users';
  app.innerHTML = `<aside class="sidebar"><div class="brand"><div class="brand-mark">م</div><div><div class="brand-name">مَدار</div><div class="brand-sub">لإدارة الإطارات وقطع الغيار</div></div></div><div class="group-label">القائمة الرئيسية</div><nav class="nav">${navItems
    .filter(([id]) => permissions.includes(id))
    .map(
      ([id, icon, label]) =>
        `<button class="${page === id ? 'active' : ''}" data-action="set-page" data-page="${id}"><span class="nav-icon">${icon}</span>${label}</button>`,
    )
    .join(
      '',
    )}</nav><div class="sidebar-bottom"><div class="user-mini"><div class="avatar">م</div><div class="user-meta"><div class="user-name">${escapeHtml(auth.name)}</div><div class="user-role">${escapeHtml(auth.role)} • متصل الآن</div></div><span class="online"></span></div></div></aside><main class="main"><div class="mobile-head"><button class="menu-toggle" data-action="toggle-sidebar">☰</button><div class="mobile-brand">مَدار <span class="topbar-store-note">• ${escapeHtml(db.settings.store)}</span></div><button class="icon-button" aria-label="الإشعارات" title="الإشعارات" data-action="notify"><svg class="bell-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></button></div><header class="topbar"><div class="crumb">الرئيسية　/　<strong>${titleMap[page]}</strong></div><div class="top-actions">${page === 'dashboard' ? `<span class="date-chip"><span class="date-icon">◷</span><span class="date-copy"><span class="date-weekday">${new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(new Date())}</span><strong class="date-full">${new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</strong></span></span>` : ''}<button class="icon-button" aria-label="الإشعارات" title="الإشعارات" data-action="notify"><svg class="bell-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><i class="notification-dot"></i></button><button class="ghost" data-action="logout">خروج</button></div></header><div class="page-content">${{ dashboard: dashboardPage, products: productsPage, sales: salesPage, purchases: purchasesPage, contacts: contactsPage, cash: cashPage, reports: reportsPage, users: usersPage, settings: settingsPage }[page]()}</div></main>`;
  applyProgressWidths(app);
}

function header(kicker, title, desc, button = '') {
  return `<div class="title-row"><div><div class="eyebrow">${kicker}</div><h1 class="page-title">${title}</h1><div class="page-desc">${desc}</div></div>${button}</div>`;
}

const toLatinDigits = (v) => String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

const MadarCsv = window.MadarCsv;

function renderLogin() {
  app.innerHTML = `<div class="auth-page"><section class="auth-showcase"><div class="auth-brandline"><span class="brand-mark">م</span><div><div class="auth-brand">مَدار</div><div class="auth-brand-sub">إدارة الإطارات وقطع الغيار</div></div></div><div class="auth-copy"><span class="auth-kicker">إدارة ذكية لمتجرك</span><h2>كل تفاصيل تجارتك<br>في مكان واحد.</h2><p>تابع مخزون الإطارات وقطع الغيار، المبيعات، العملاء والموردين بسهولة.</p></div><div class="auth-art" aria-hidden="true"><div class="art-glow"></div><div class="art-wheel"><div class="wheel-rim"><span></span><i></i><i></i><i></i><i></i><i></i></div></div><div class="art-tire-tag">195/65 R15 <b>إطار</b></div><div class="art-box"><span>مدار</span><b>قطع غيار</b><i>✦</i></div><div class="art-leaf leaf-one">✦</div><div class="art-leaf leaf-two">✧</div></div><div class="auth-showcase-foot"><span>إدارة أسهل</span><i></i><span>قرارات أوضح</span><i></i><span>نمو مستمر</span></div></section><section class="auth-form-side"><div class="auth-card"><div class="auth-mobile-brand"><span class="brand-mark">م</span><div><div class="auth-brand">مَدار</div><div class="auth-brand-sub">إدارة الإطارات وقطع الغيار</div></div></div><div class="auth-form-heading"><span class="auth-kicker">مرحباً بعودتك</span><h1>تسجيل الدخول</h1><p>أدخل بيانات حسابك للمتابعة إلى نظام إدارة المتجر.</p></div><form id="loginForm"><div class="field"><label>اسم المستخدم</label><input name="username" autocomplete="username" required autofocus placeholder="أدخل اسم المستخدم"></div><div class="field mt-16"><label>كلمة المرور</label><input name="password" type="password" autocomplete="current-password" required placeholder="أدخل كلمة المرور"></div><button class="primary login-submit">دخول آمن　←</button><div id="loginError" class="auth-error"></div></form><div class="auth-foot">مدار • إدارة الإطارات وقطع الغيار</div></div></section></div>`;
  document.getElementById('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)),
      button = e.target.querySelector('button');
    button.disabled = true;
    try {
      const x = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify(f),
      });
      auth = x.user;
      permissions = x.permissions;
      await loadState();
      page = 'dashboard';
      render();
      if (auth.mustChange) passwordModal(true);
    } catch (err) {
      document.getElementById('loginError').textContent = err.message;
      button.disabled = false;
    }
  };
}

function passwordModal(required) {
  modal(
    required ? 'تغيير كلمة المرور المؤقتة' : 'تغيير كلمة المرور',
    required
      ? 'لحماية الحساب، عيّن كلمة مرور جديدة قبل استخدام النظام.'
      : 'اختر كلمة مرور من 8 أحرف على الأقل.',
    `<div class="form-grid">${field('كلمة المرور الحالية', 'current', 'أدخل كلمة المرور الحالية', 'password', '', 'required')}${field('كلمة المرور الجديدة', 'password', '8 أحرف على الأقل', 'password', '', 'minlength="8" required')}${field('تأكيد كلمة المرور الجديدة', 'confirm', 'أعد كتابة كلمة المرور', 'password', '', 'minlength="8" required')}</div>`,
    'تحديث كلمة المرور',
  );
  document.querySelector('#modal .close').style.display = required ? 'none' : '';
  document.querySelector('#modal .form-footer .ghost').style.display = required ? 'none' : '';
  if (required) document.getElementById('modal').onclick = (e) => e.stopPropagation();
  document.getElementById('modalForm').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.password !== d.confirm) return toast('كلمتا المرور غير متطابقتين', 'error');
    try {
      const x = await api('/api/password', {
        method: 'POST',
        body: JSON.stringify({ current: d.current, password: d.password }),
      });
      auth = x.user;
      permissions = x.permissions;
      await loadState();
      closeModal();
      render();
      toast('تم تحديث كلمة المرور');
    } catch (err) {
      toast(err.message, 'error');
    }
  };
}

async function logout() {
  try {
    await api('/api/logout', { method: 'POST', body: '{}' });
  } catch {}
  db = null;
  auth = null;
  permissions = [];
  renderLogin();
}

function escapeHtml(s) {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function refreshTable() {
  const active = document.activeElement,
    pos = active?.selectionStart;
  const y = window.scrollY;
  render();
  if (page === 'products' || page === 'contacts' || page === 'sales') {
    const el = document.querySelector('.search');
    el?.focus();
    if (pos !== undefined) el?.setSelectionRange(pos, pos);
  }
  window.scrollTo(0, y);
}

function modal(title, sub, body, submitText = 'حفظ') {
  app.insertAdjacentHTML(
    'beforeend',
    `<div class="modal-backdrop" id="modal" data-action="backdrop-close"><div class="modal"><div class="modal-header"><div><div class="modal-title">${title}</div><div class="modal-sub">${sub}</div></div><button class="close" data-action="close-modal">×</button></div><form id="modalForm"><div class="modal-body">${body}</div><div class="form-footer"><button type="submit" class="primary">${submitText}</button><button type="button" class="ghost" data-action="close-modal">إلغاء</button></div></form></div></div>`,
  );
}

function closeModal() {
  document.getElementById('modal')?.remove();
}

function field(label, name, placeholder = '', type = 'text', value = '', extra = '') {
  return `<div class="field"><label>${label}</label><input name="${name}" type="${type}" placeholder="${placeholder}" value="${escapeHtml(value)}" ${extra}></div>`;
}

function openQuick() {
  if (
    !can('sales', 'create') &&
    !can('purchases', 'create') &&
    !can('cash', 'create') &&
    !can('products', 'create')
  )
    return toast('لا تملك صلاحية تسجيل عملية جديدة', 'error');
  modal(
    'عملية جديدة',
    'اختر العملية التي تريد تسجيلها.',
    `<div class="choice-grid"><button type="button" class="ghost" data-action="quick-sale">↗　فاتورة بيع</button><button type="button" class="ghost" data-action="quick-purchase">↙　فاتورة شراء</button><button type="button" class="ghost" data-action="quick-cash">⇄　حركة خزينة</button><button type="button" class="ghost" data-action="quick-product">◈　إضافة صنف</button></div>`,
    'إغلاق',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    closeModal();
  };
  document.querySelectorAll('#modalForm .ghost').forEach((b) => {
    if (b.textContent.includes('حركة خزينة') && !permissions.includes('cash.write'))
      b.disabled = true;
    if (b.textContent.includes('فاتورة بيع') && !permissions.includes('sales.write'))
      b.disabled = true;
    if (b.textContent.includes('فاتورة شراء') && !permissions.includes('purchases.write'))
      b.disabled = true;
    if (b.textContent.includes('إضافة صنف') && !permissions.includes('products.write'))
      b.disabled = true;
  });
}

function toast(text, type = '') {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 2800);
}

const datasetId = (value) =>
  /^\d+$/.test(String(value ?? '')) ? Number(value) : String(value ?? '');

function applyProgressWidths(root = document) {
  root.querySelectorAll('[data-progress]').forEach((el) => {
    const value = Number(el.dataset.progress);
    if (!Number.isFinite(value)) return;
    el.style.width = `${Math.max(0, Math.min(100, value))}%`;
  });
}

const delegatedClickActions = {
  'set-page': (el) => setPage(el.dataset.page),
  'toggle-sidebar': () => document.querySelector('.sidebar')?.classList.toggle('open'),
  notify: () => toast('لا توجد إشعارات جديدة'),
  logout: () => logout(),
  'backdrop-close': (el, event) => {
    if (event.target === el) closeModal();
  },
  'close-modal': () => closeModal(),
  'quick-sale': () => {
    closeModal();
    openSale();
  },
  'quick-purchase': () => {
    closeModal();
    openPurchase();
  },
  'quick-cash': () => {
    closeModal();
    openCashEntry();
  },
  'quick-product': () => {
    closeModal();
    openProduct();
  },
  'open-sale': () => openSale(),
  'open-return': () => openReturn(),
  'edit-sale': (el) => editSale(datasetId(el.dataset.id)),
  'delete-sale': (el) => deleteSale(datasetId(el.dataset.id)),
  'print-sales-statement': () => printSalesStatement(),
  'print-returns-statement': () => printReturnsStatement(),
  'print-return': (el) => printReturn(el.dataset.id),
  'delete-return': (el) => deleteReturn(el.dataset.id),
  'open-purchase': () => openPurchase(),
  'open-purchase-return': () => openPurchaseReturn(),
  'edit-purchase': (el) => editPurchase(datasetId(el.dataset.id)),
  'delete-purchase': (el) => deletePurchase(datasetId(el.dataset.id)),
  'print-purchases-statement': () => printPurchasesStatement(),
  'print-purchase-returns-statement': () => printPurchaseReturnsStatement(),
  'print-purchase-return': (el) => printPurchaseReturn(el.dataset.id),
  'delete-purchase-return': (el) => deletePurchaseReturn(el.dataset.id),
  'open-cash-types': () => openCashTypes(),
  'open-cash-entry': (el) => openCashEntry(el.dataset.kind),
  'choose-cash-entry': (el) => {
    closeModal();
    openCashEntry(el.dataset.kind);
  },
  'open-collect': () => openCollect(),
  'open-supplier-payment': () => openSupplierPayment(),
  'print-cash-ledger': () => printCashLedger(),
  'print-cash-statement': () => printCashStatement(),
  'open-cash-edit': (el) => openCashEdit(datasetId(el.dataset.id)),
  'delete-cash': (el) => deleteCash(datasetId(el.dataset.id)),
  'add-cash-type': (el) => addCashType(el.dataset.kind),
  'remove-cash-type': (el) => removeCashType(el.dataset.kind, Number(el.dataset.index)),
  'download-contacts-template': () => downloadContactsTemplate(),
  'open-contact': () => openContact(),
  'print-contacts-statement': () => printContactsStatement(),
  'edit-contact': (el) => editContact(datasetId(el.dataset.id), el.dataset.type),
  'delete-contact': (el) => deleteContact(datasetId(el.dataset.id), el.dataset.type),
  'edit-product': (el) => editProduct(datasetId(el.dataset.id)),
  'delete-product': (el) => deleteProduct(datasetId(el.dataset.id)),
  'open-warehouse': (el) => openWarehouse(el.dataset.id || null),
  'download-products-template': () => downloadProductsTemplate(),
  'open-product': () => openProduct(),
  'print-products': () => printProducts(),
  'export-products': () => exportProducts(),
  'export-products-excel': () => {
    closeModal();
    exportProductsExcel();
  },
  'preview-products': () => {
    closeModal();
    printProducts();
  },
  'print-window': () => window.print(),
  'close-print-preview': () => closePrintPreview(),
  'open-user': (el) => openUser(el.dataset.id || null),
  'toggle-user': (el) => toggleUser(datasetId(el.dataset.id), el.dataset.active === 'true'),
  'delete-user': (el) => deleteUser(datasetId(el.dataset.id)),
  'export-data': () => exportData(),
  'reset-data': () => resetData(),
  'toggle-permission-columns': (el) =>
    togglePermissionColumns(el.dataset.target, el.dataset.checked === 'true'),
  'export-low': () => exportLow(),
};

const delegatedChangeActions = {
  'set-date-range': (el) => setSaleDateRange(el.dataset.target, el.value),
  'set-sale-warehouse': () => updateSaleProducts(),
  'set-sale-product': () => updateSaleCalc(),
  'toggle-installment': () => toggleInstallment(),
  'set-return-sale': () => updateReturnCalc(),
  'purchase-product-change': () => {
    syncPurchaseCode();
    updatePurchaseCalc();
  },
  'set-purchase-return-purchase': () => updatePurchaseReturnCalc(),
  'set-filter': (el) => {
    filter = el.value;
    refreshTable();
  },
  'set-product-filter': (el) => {
    filter = el.value;
    render();
  },
  'set-cash-customer': () => updateCollectInfo(),
  'set-cash-category': (el) => onCashCategoryChange(el),
  'import-contacts': (el, event) => importContacts(event),
  'set-warehouse': (el) => setWarehouse(el.value),
  'import-products': (el, event) => importProducts(event),
  'import-data': (el, event) => importData(event),
  'set-permission-role': (el) => applyPermissionRole(el.value, 'permissionsEditor'),
};

const delegatedInputActions = {
  'set-query': (el) => {
    query = el.value;
    refreshTable();
  },
  'update-sale-calc': () => updateSaleCalc(),
  'update-return-calc': () => updateReturnCalc(),
  'match-purchase-code': () => matchPurchaseCode(),
  'update-purchase-calc': () => updatePurchaseCalc(),
  'update-purchase-return-calc': () => updatePurchaseReturnCalc(),
  'update-collect-info': () => updateCollectInfo(),
};

const delegatedSubmitActions = {
  'save-settings': (el, event) => saveSettings(event),
};

document.addEventListener('click', (event) => {
  const el = event.target?.closest?.('[data-action]');
  if (!el) return;
  delegatedClickActions[el.dataset.action]?.(el, event);
});

document.addEventListener('change', (event) => {
  const el = event.target;
  const action = el?.dataset?.change;
  if (!action) return;
  delegatedChangeActions[action]?.(el, event);
});

document.addEventListener('input', (event) => {
  const el = event.target;
  const action = el?.dataset?.input;
  if (!action) return;
  delegatedInputActions[action]?.(el, event);
});

document.addEventListener('submit', (event) => {
  const el = event.target;
  const action = el?.dataset?.submit;
  if (!action) return;
  delegatedSubmitActions[action]?.(el, event);
});
