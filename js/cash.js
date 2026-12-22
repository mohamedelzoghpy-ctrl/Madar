/*
 * Madar — Cash ledger, vouchers, customer collections, supplier payments, and cash categories.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

const invoiceCashRow = (x) =>
  /^(فاتورة (بيع|شراء)|مرتجع (بيع|شراء)) #/.test(String(x?.title || ''));

const cashCustomerOf = (x) => {
  const m = /^تحصيل من (.+)$/.exec(String(x?.title || ''));
  return m ? db.customers.find((c) => c.name === m[1].trim()) || null : null;
};

const cashSupplierOf = (x) => {
  const m = /^سداد إلى (.+)$/.exec(String(x?.title || ''));
  return m ? db.suppliers.find((s) => s.name === m[1].trim()) || null : null;
};

const cashFilterLabel = () =>
  filter === 'داخل' ? 'المقبوضات فقط' : filter === 'خارج' ? 'المدفوعات فقط' : 'كل الحركات';

const filteredCash = () =>
  db.cash.filter((x) => {
    if (
      !(
        String(x.title || '') +
        ' ' +
        String(x.method || '') +
        ' ' +
        String(x.amount || '') +
        ' ' +
        String(x.date || '')
      ).includes(query)
    )
      return false;
    if (filter !== 'all' && x.type !== filter) return false;
    if (!fromDate && !toDate) return true;
    const d = saleDate(x);
    if (!d) return false;
    const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
      to = toDate ? new Date(toDate + 'T23:59:59.999') : null;
    return (!from || d >= from) && (!to || d <= to);
  });

function cashPage() {
  const items = filteredCash();
  return `${header('الإدارة المالية', 'حركة الخزينة', 'سجّل وقّدم كل المقبوضات والمدفوعات وتابع رصيد الصندوق.', `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${can('cash', 'edit') ? `<button class="ghost" onclick="openCashTypes()" title="إدارة تعريفات الإيراد والمصروف">⚙　التعريفات</button>` : ''}${can('cash', 'create') ? `<button class="ghost expense-btn" onclick="openCashEntry('expense')">－　تسجيل مصروف</button><button class="primary" onclick="openCashEntry('income')">＋　تسجيل إيراد</button><button class="ghost" onclick="openCollect()">＋　تحصيل قسط</button><button class="ghost" onclick="openSupplierPayment()">＋　سداد مورد</button>` : ''}${can('cash', 'print') ? `<button class="ghost" onclick="printCashLedger()" title="بيان حركة الخزينة مع الرصيد بعد كل حركة">▤　رصيد الخزينة</button>` : ''}</div>`)}<section class="stats"><div class="stat"><div class="stat-head">رصيد الخزينة <span class="stat-icon">▣</span></div><div class="stat-number">${fmt(cashBalance())}</div><div class="stat-foot">جنيه مصري • الرصيد الحالي</div></div><div class="stat"><div class="stat-head">إجمالي المقبوضات <span class="stat-icon">↗</span></div><div class="stat-number">${fmt(db.cash.filter((x) => x.type === 'داخل').reduce((s, x) => s + x.amount, 0))}</div><div class="stat-foot">جنيه مصري</div></div><div class="stat"><div class="stat-head">إجمالي المدفوعات <span class="stat-icon" style="color:#c0544f">↙</span></div><div class="stat-number">${fmt(db.cash.filter((x) => x.type === 'خارج').reduce((s, x) => s + x.amount, 0))}</div><div class="stat-foot">جنيه مصري</div></div><div class="stat"><div class="stat-head">عدد الحركات <span class="stat-icon">⇄</span></div><div class="stat-number">${db.cash.length}</div><div class="stat-foot">حركة مالية مسجلة</div></div></section>${tableShell(`<div class="table-toolbar"><div class="toolbar-right"><select class="filter-select" onchange="filter=this.value;refreshTable()"><option value="all" ${filter === 'all' ? 'selected' : ''}>كل الحركات</option><option value="داخل" ${filter === 'داخل' ? 'selected' : ''}>مقبوضات</option><option value="خارج" ${filter === 'خارج' ? 'selected' : ''}>مدفوعات</option></select><input class="search" placeholder="ابحث في البيان أو طريقة الدفع..." value="${escapeHtml(query)}" oninput="query=this.value;refreshTable()"><label class="date-filter" title="من تاريخ"><span>من</span><input type="date" value="${fromDate}" onchange="setSaleDateRange('from',this.value)"></label><label class="date-filter" title="إلى تاريخ"><span>إلى</span><input type="date" value="${toDate}" onchange="setSaleDateRange('to',this.value)"></label></div><div class="toolbar-left">${can('cash', 'print') ? `<button class="ghost" onclick="printCashStatement()" title="معاينة وطباعة بيان حركة الخزينة كما في الجدول (حسب البحث والفترة والنوع)">⎙　طباعة البيان</button>` : ''}</div></div>`, `<table class="sales-table"><thead><tr><th>الإذن</th><th>البيان</th><th>نوع الحركة</th><th>طريقة الدفع</th><th>المبلغ</th><th>التاريخ</th><th>الإجراءات</th></tr></thead><tbody>${items.map((x) => `<tr><td class="money">#${x.vno ? fmt(x.vno) : '—'}</td><td class="money">${escapeHtml(x.title)}</td><td><span class="badge ${x.type === 'داخل' ? 'good' : 'danger'}">${x.type === 'داخل' ? 'مقبوضات' : 'مدفوعات'}</span></td><td>${escapeHtml(x.method)}</td><td class="money" style="color:${x.type === 'داخل' ? '#388352' : '#c44a46'}">${x.type === 'داخل' ? '+' : '−'} ${money(x.amount)}</td><td class="dim">${escapeHtml(x.date || '')}</td><td><div class="row-actions"><button class="small-icon edit" type="button" title="${invoiceCashRow(x) ? 'حركة مرتبطة بفاتورة — عدّل الفاتورة نفسها' : 'تعديل الحركة'}" aria-label="تعديل حركة الخزينة" onclick="openCashEdit(${x.id})" ${!can('cash', 'edit') || invoiceCashRow(x) ? 'disabled style="opacity:.35;cursor:not-allowed"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="small-icon danger" type="button" title="${invoiceCashRow(x) ? 'حركة مرتبطة بفاتورة — احذف الفاتورة نفسها' : 'حذف الحركة'}" aria-label="حذف حركة الخزينة" onclick="deleteCash(${x.id})" ${!can('cash', 'delete') || invoiceCashRow(x) ? 'disabled style="opacity:.35;cursor:not-allowed"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا توجد حركات مطابقة</td></tr>'}</tbody></table>`)}`;
}

function cashAdjustCustomerPaid(cust, delta) {
  if (!cust || !delta) return;
  if (delta > 0) {
    let rem = delta;
    for (const s of db.sales.filter(
      (s) => s.customer === cust.name && s.type === 'تقسيط' && Number(s.total) > Number(s.paid),
    )) {
      const v = Math.min(rem, Number(s.total) - Number(s.paid));
      s.paid = Number(s.paid) + v;
      rem -= v;
      if (!rem) break;
    }
  } else {
    let rem = -delta;
    for (const s of db.sales
      .filter((s) => s.customer === cust.name && s.type === 'تقسيط' && Number(s.paid) > 0)
      .reverse()) {
      const v = Math.min(rem, Number(s.paid));
      s.paid = Number(s.paid) - v;
      rem -= v;
      if (!rem) break;
    }
  }
}

function openCashEdit(id) {
  if (!requireAction('cash', 'edit')) return;
  const x = db.cash.find((c) => c.id === id);
  if (!x) return;
  if (invoiceCashRow(x))
    return toast('هذه الحركة مرتبطة بفاتورة — عدّل الفاتورة نفسها من صفحتها', 'error');
  const cust = cashCustomerOf(x),
    sup = cashSupplierOf(x),
    linked = !!(cust || sup),
    oldAmount = Number(x.amount) || 0,
    typeLocked = linked ? 'disabled' : '';
  modal(
    'تعديل حركة الخزينة',
    linked
      ? cust
        ? `حركة تحصيل من «${escapeHtml(cust.name)}» — سيُعاد ضبط رصيد العميل تلقائياً.`
        : `حركة سداد إلى «${escapeHtml(sup.name)}» — سيُعاد ضبط رصيد المورد تلقائياً.`
      : 'عدّل بيانات الحركة المالية. ستُحدَّث الخزينة تلقائياً.',
    `<div class="form-grid"><div class="field"><label>نوع الحركة</label><select name="type" ${typeLocked}><option ${x.type === 'داخل' ? 'selected' : ''}>داخل</option><option ${x.type === 'خارج' ? 'selected' : ''}>خارج</option></select></div><div class="field"><label>طريقة الدفع</label><select name="method"><option ${x.method === 'نقدي' ? 'selected' : ''}>نقدي</option><option ${x.method === 'تحويل بنكي' ? 'selected' : ''}>تحويل بنكي</option><option ${x.method === 'بطاقة' ? 'selected' : ''}>بطاقة</option></select></div><div class="field full"><label>البيان</label><input name="title" value="${escapeHtml(x.title || '')}" ${linked ? 'disabled' : ''} required placeholder="مثال: مصروف كهرباء أو إيراد متنوع"></div>${field('المبلغ', 'amount', '0', 'number', x.amount || '', 'min="1" required')}</div>`,
    'حفظ التعديلات',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      amount = +f.get('amount');
    if (!(amount > 0)) return toast('أدخل مبلغاً صحيحاً', 'error');
    if (linked) {
      if (cust) {
        cust.balance = Number(cust.balance || 0) + oldAmount - amount;
        cashAdjustCustomerPaid(cust, amount - oldAmount);
        x.title = `تحصيل من ${cust.name}`;
        x.type = 'داخل';
      }
      if (sup) {
        sup.balance = Number(sup.balance || 0) + oldAmount - amount;
        x.title = `سداد إلى ${sup.name}`;
        x.type = 'خارج';
      }
    } else {
      const title = String(f.get('title') || '').trim();
      if (!title) return toast('أدخل بيان الحركة', 'error');
      if (
        title.startsWith('تحصيل من ') ||
        title.startsWith('سداد إلى ') ||
        title.startsWith('فاتورة بيع #') ||
        title.startsWith('فاتورة شراء #')
      )
        return toast('هذا البيان محجوز لحركات مرتبطة بعملاء أو موردين أو فواتير', 'error');
      x.title = title;
      x.type = f.get('type');
      x.method = f.get('method');
    }
    x.method = f.get('method');
    x.amount = amount;
    save();
    closeModal();
    render();
    toast('تم تعديل حركة الخزينة');
  };
}

function deleteCash(id) {
  if (!requireAction('cash', 'delete')) return;
  const x = db.cash.find((c) => c.id === id);
  if (!x) return;
  if (invoiceCashRow(x))
    return toast('هذه الحركة مرتبطة بفاتورة — احذف الفاتورة نفسها من صفحتها', 'error');
  const cust = cashCustomerOf(x),
    sup = cashSupplierOf(x);
  if (
    !confirm(
      `حذف حركة «${x.title}» بقيمة ${money(x.amount)}؟${cust ? ` سيُعاد رصيد العميل «${cust.name}».` : ''}${sup ? ` سيُعاد رصيد المورد «${sup.name}».` : ''}`,
    )
  )
    return;
  if (cust) {
    cust.balance = Number(cust.balance || 0) + Number(x.amount || 0);
    cashAdjustCustomerPaid(cust, -(Number(x.amount) || 0));
  }
  if (sup) sup.balance = Number(sup.balance || 0) + Number(x.amount || 0);
  db.cash = db.cash.filter((c) => c.id !== id);
  save();
  render();
  toast('تم حذف حركة الخزينة');
}

function printCashStatement() {
  if (!requireAction('cash', 'print')) return;
  const items = filteredCash();
  if (!items.length) return toast('لا توجد حركات مطابقة للطباعة', 'error');
  const store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    inside = items
      .filter((x) => x.type === 'داخل')
      .reduce((n, x) => n + (Number(x.amount) || 0), 0),
    outside = items
      .filter((x) => x.type === 'خارج')
      .reduce((n, x) => n + (Number(x.amount) || 0), 0),
    net = inside - outside,
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    searchLabel = (query ? ` • بحث: ${query}` : '') + ' • الفترة: ' + rangeLabel,
    rows = items
      .map(
        (x) =>
          `<tr><td class="name">${escapeHtml(x.title)}</td><td>${x.type === 'داخل' ? 'مقبوضات' : 'مدفوعات'}</td><td>${escapeHtml(x.method || '')}</td><td class="num ${x.type === 'داخل' ? 'in' : 'out'}">${x.type === 'داخل' ? '+' : '−'} ${money(x.amount)}</td><td class="num">${escapeHtml(x.date || '')}</td></tr>`,
      )
      .join(''),
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان حركة الخزينة</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد الحركات</label><b>${fmt(items.length)}</b></div><div><label>النوع / الفترة</label><b>${escapeHtml(cashFilterLabel() + (query ? ' • بحث: ' + query : '') + ' • ' + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد الحركات</span><b>${fmt(items.length)}</b></div><div><span>المقبوضات</span><b>${money(inside)}</b></div><div><span>المدفوعات</span><b>${money(outside)}</b></div><div><span>صافي الحركة</span><b>${money(net)}</b></div></div><table><thead><tr><th>البيان</th><th>نوع الحركة</th><th>طريقة الدفع</th><th>المبلغ</th><th>التاريخ</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="3" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td class="num strong" style="background:#f0f4f1">${money(net)}</td><td style="background:#f0f4f1"></td></tr></tfoot></table><div class="foot"><div class="sign">توقيع المحاسب</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}${escapeHtml(searchLabel)}</div></div>`;
  showPrintPreview(
    'معاينة بيان حركة الخزينة',
    `${items.length === 1 ? 'حركة واحدة' : fmt(items.length) + ' حركة'} • مقبوضات ${money(inside)} • مدفوعات ${money(outside)} • صافي ${money(net)}`,
    sheet,
  );
}

const cashTypeDefaults = {
  income: ['مبيعات نقدية', 'تحصيل أقساط', 'إيراد متنوع'],
  expense: [
    'مشتريات وقطع غيار',
    'رواتب وأجور',
    'إيجار',
    'كهرباء ومياه',
    'صيانة ونظافة',
    'مصروف متنوع',
  ],
};

const cashTypeList = (kind) => {
  const arr = db.settings?.cashTypes?.[kind];
  return Array.isArray(arr) && arr.length ? arr : cashTypeDefaults[kind];
};

function cashTypeStore(kind) {
  db.settings.cashTypes = db.settings.cashTypes || {};
  if (!Array.isArray(db.settings.cashTypes[kind]) || !db.settings.cashTypes[kind].length)
    db.settings.cashTypes[kind] = [...cashTypeList(kind)];
  return db.settings.cashTypes[kind];
}

const cashDirection = (x) => (x.type === 'داخل' ? Number(x.amount) || 0 : -(Number(x.amount) || 0));

function nextCashNo() {
  db.settings.cashSeq = Number(db.settings.cashSeq || 0) + 1;
  return db.settings.cashSeq;
}

function ensureCashVouchers() {
  const rows = [...db.cash].sort(
    (a, b) => (saleDate(a)?.getTime() || 0) - (saleDate(b)?.getTime() || 0),
  );
  if (!rows.some((r) => !Number(r.vno))) return false;
  let seq = Number(db.settings.cashSeq || 0);
  for (const r of rows) if (!Number(r.vno)) r.vno = ++seq;
  db.settings.cashSeq = seq;
  return true;
}

function printCashLedger() {
  if (!requireAction('cash', 'print')) return;
  const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
    to = toDate ? new Date(toDate + 'T23:59:59.999') : null,
    rows = [...db.cash]
      .filter((x) => {
        if (!from && !to) return true;
        const d = saleDate(x);
        return !!d && (!from || d >= from) && (!to || d <= to);
      })
      .sort(
        (a, b) =>
          (saleDate(a)?.getTime() || 0) - (saleDate(b)?.getTime() || 0) ||
          Number(a.vno || 0) - Number(b.vno || 0),
      );
  if (!rows.length) return toast('لا توجد حركات خزينة في هذه الفترة', 'error');
  const opening = from
    ? db.cash
        .filter((x) => {
          const d = saleDate(x);
          return d && d < from;
        })
        .reduce((n, x) => n + cashDirection(x), 0)
    : 0;
  let bal = opening;
  const body = rows
      .map((x) => {
        bal += cashDirection(x);
        return `<tr><td>${escapeHtml(x.date || '')}</td><td class="num">#${x.vno ? fmt(x.vno) : '—'}</td><td class="name">${escapeHtml(x.title || '')}</td><td class="num ${x.type === 'داخل' ? 'in' : 'out'}">${x.type === 'داخل' ? '+' : '−'} ${money(x.amount)}</td><td class="num strong">${money(bal)}</td></tr>`;
      })
      .join(''),
    inside = rows.filter((x) => x.type === 'داخل').reduce((n, x) => n + Number(x.amount || 0), 0),
    outside = rows.filter((x) => x.type === 'خارج').reduce((n, x) => n + Number(x.amount || 0), 0),
    closing = opening + inside - outside,
    store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>رصيد الخزينة</h1><span>بيان حركة الخزينة • ${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد الحركات</label><b>${fmt(rows.length)}</b></div><div><label>الفترة</label><b>${escapeHtml(rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>الرصيد الافتتاحي</span><b>${money(opening)}</b></div><div><span>إجمالي المقبوضات</span><b>${money(inside)}</b></div><div><span>إجمالي المدفوعات</span><b>${money(outside)}</b></div><div><span>الرصيد الختامي</span><b>${money(closing)}</b></div></div><table><thead><tr><th>التاريخ</th><th>رقم الإذن</th><th>البيان</th><th>المبلغ</th><th>الرصيد</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="2" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td style="background:#f0f4f1">الرصيد الختامي</td><td class="num strong" style="background:#f0f4f1">${money(inside - outside)}</td><td class="num strong" style="background:#f0f4f1">${money(closing)}</td></tr></tfoot></table><div class="foot"><div class="sign">توقيع أمين الخزينة</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}</div></div>`;
  showPrintPreview(
    'معاينة رصيد الخزينة',
    `${fmt(rows.length)} حركة • رصيد افتتاحي ${money(opening)} • رصيد ختامي ${money(closing)}`,
    sheet,
  );
}

function updateCollectInfo() {
  const form = document.getElementById('modalForm'),
    info = document.getElementById('cashCollectInfo'),
    sel = form?.querySelector('[name=customer]');
  if (!form || !info || !sel) return;
  const cust = db.customers.find((c) => c.id === +sel.value);
  if (!cust) {
    info.innerHTML = '<span class="ci-empty">لا توجد أرصدة مستحقة على العملاء</span>';
    return;
  }
  const amount = Math.max(0, +form.querySelector('[name=amount]')?.value || 0),
    before = customerInstallments(cust),
    after = customerInstallments(cust, amount);
  const invoiceLines = before.rows
    .map(
      (r) =>
        `<div class="ci-line"><span>فاتورة #${r.s.id} • ${escapeHtml(r.s.product || '')}</span><b>${installmentsWord(r.cnt)} متبقية</b></div>`,
    )
    .join('');
  info.innerHTML = `<div class="ci-line"><span>الأقساط المتبقية الآن</span><b>${installmentsWord(before.count)}</b></div><div class="ci-line"><span>بعد تحصيل ${money(amount)}</span><b>يتبقى ${installmentsWord(after.count)} • ${money(after.amount)}</b></div>${invoiceLines}`;
}

function onCashCategoryChange(sel) {
  const val = sel.value;
  document.getElementById('cashNewType')?.classList.toggle('hide', val !== '__new');
  document.getElementById('cashCustomerBox')?.classList.toggle('hide', val !== 'تحصيل أقساط');
  updateCollectInfo();
}

function openCashEntry(kind) {
  if (!requireAction('cash', 'create')) return;
  if (kind !== 'income' && kind !== 'expense') {
    modal(
      'حركة خزينة',
      'اختر نوع الحركة التي تريد تسجيلها.',
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button" class="ghost" onclick="closeModal();openCashEntry('income')">＋　تسجيل إيراد</button><button type="button" class="ghost" onclick="closeModal();openCashEntry('expense')">－　تسجيل مصروف</button></div>`,
      'إغلاق',
    );
    document.getElementById('modalForm').onsubmit = (e) => {
      e.preventDefault();
      closeModal();
    };
    return;
  }
  const income = kind === 'income',
    list = cashTypeList(kind),
    label = income ? 'الإيراد' : 'المصروف',
    collectType = 'تحصيل أقساط';
  const owing = income ? db.customers.filter((c) => Number(c.balance) > 0) : [];
  const customerBox = income
    ? `<div class="field full hide" id="cashCustomerBox"><label>العميل المحصَّل منه</label><select name="customer" onchange="updateCollectInfo()">${
        owing.length
          ? owing
              .map((c) => {
                const st = customerInstallments(c);
                return `<option value="${c.id}">${escapeHtml(c.name)} • مستحق ${money(c.balance)}${st.count ? ` • متبقٍ ${installmentsWord(st.count)}` : ''}</option>`;
              })
              .join('')
          : '<option value="">لا توجد أرصدة مستحقة على العملاء</option>'
      }</select><div class="collect-info" id="cashCollectInfo"></div></div>`
    : '';
  modal(
    income ? 'تسجيل إيراد' : 'تسجيل مصروف',
    income
      ? 'اختر تعريف الإيراد وأدخل المبلغ وطريقة التحصيل.'
      : 'اختر تعريف المصروف وأدخل المبلغ وطريقة الدفع.',
    `<div class="form-grid"><div class="field full"><label>تعريف ${label}</label><select name="category" onchange="onCashCategoryChange(this)">${list.map((t) => `<option>${escapeHtml(t)}</option>`).join('')}<option value="__new">＋ إضافة تعريف جديد…</option></select></div><div class="field full hide" id="cashNewType"><label>اسم تعريف ${label} الجديد</label><input name="newCategory" placeholder="مثال: ${income ? 'إيراد خدمات' : 'مصاريف نقل'}"></div>${customerBox}${field('المبلغ', 'amount', '0', 'number', '', 'min="1" required oninput="updateCollectInfo()"')}<div class="field"><label>طريقة ${income ? 'التحصيل' : 'الدفع'}</label><select name="method"><option>نقدي</option><option>تحويل بنكي</option><option>بطاقة</option></select></div><div class="field full"><label>ملاحظات (اختياري)</label><input name="notes" placeholder="أضف أي تفاصيل"></div></div>`,
    income ? 'تسجيل الإيراد' : 'تسجيل المصروف',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      amount = +f.get('amount'),
      isNew = f.get('category') === '__new';
    let category = String(f.get('category') || '');
    if (isNew) category = String(f.get('newCategory') || '').trim();
    if (!category) return toast('اكتب اسم التعريف أولاً', 'error');
    if (!(amount > 0)) return toast('أدخل مبلغاً صحيحاً', 'error');
    if (isNew) {
      const store = cashTypeStore(kind);
      if (!store.includes(category)) store.push(category);
    }
    const isCollect = income && category === collectType;
    const cust = isCollect ? db.customers.find((c) => c.id === +f.get('customer')) : null;
    if (isCollect) {
      if (!cust) return toast('اختر عميلاً له رصيد مستحق', 'error');
      if (amount > Number(cust.balance || 0))
        return toast('مبلغ التحصيل أكبر من الرصيد المستحق', 'error');
    }
    const date = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date());
    const row = {
      id: Date.now(),
      vno: nextCashNo(),
      type: income ? 'داخل' : 'خارج',
      title: isCollect ? `تحصيل من ${cust.name}` : category,
      category,
      amount,
      method: f.get('method'),
      notes: String(f.get('notes') || '').trim(),
      date,
      ts: Date.now(),
    };
    if (isCollect) {
      cust.balance = Number(cust.balance || 0) - amount;
      cashAdjustCustomerPaid(cust, amount);
    }
    db.cash.unshift(row);
    save();
    closeModal();
    render();
    const leftAfter = customerInstallments(cust).count;
    toast(
      isCollect
        ? `تم تسجيل التحصيل من ${cust.name} • ${leftAfter > 0 ? `متبقٍ ${installmentsWord(leftAfter)}` : 'تم سداد كل الأقساط'}`
        : `تم تسجيل ${label} بقيمة ${money(amount)}`,
    );
  };
}

function openCashTypes() {
  if (!can('cash', 'edit') && !can('settings', 'edit'))
    return toast('لا تملك صلاحية إدارة التعريفات', 'error');
  const block = (kind, title) =>
    `<div class="field full"><label>${title}</label><div class="type-list">${
      cashTypeList(kind)
        .map(
          (t, i) =>
            `<span class="type-chip">${escapeHtml(t)}<button type="button" title="حذف البند" aria-label="حذف البند" onclick="removeCashType('${kind}',${i})">×</button></span>`,
        )
        .join('') || '<span class="hint">لا توجد بنود بعد</span>'
    }</div><div class="type-add"><input id="newType_${kind}" placeholder="إضافة ${kind === 'income' ? 'إيراد' : 'مصروف'} جديد"><button type="button" class="ghost" onclick="addCashType('${kind}')">＋ إضافة</button></div></div>`;
  modal(
    'تعريفات الإيراد والمصروف',
    'أضف أو احذف البنود التي تستخدمها عند تسجيل الإيراد والمصروف.',
    `<div class="form-grid">${block('income', 'بنود الإيراد')}${block('expense', 'بنود المصروف')}</div>`,
    'إغلاق',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    closeModal();
  };
  document.querySelectorAll('.type-add input').forEach((i) =>
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCashType(i.id.includes('income') ? 'income' : 'expense');
      }
    }),
  );
}

function addCashType(kind) {
  if (!can('cash', 'edit') && !can('settings', 'edit'))
    return toast('لا تملك صلاحية إدارة التعريفات', 'error');
  const el = document.getElementById(`newType_${kind}`),
    name = String(el?.value || '').trim();
  if (!name) return toast('اكتب اسم التعريف', 'error');
  const store = cashTypeStore(kind);
  if (store.includes(name)) return toast('هذا التعريف موجود بالفعل', 'error');
  store.push(name);
  save();
  closeModal();
  openCashTypes();
  toast('تمت إضافة التعريف');
}

function removeCashType(kind, index) {
  if (!can('cash', 'edit') && !can('settings', 'edit'))
    return toast('لا تملك صلاحية إدارة التعريفات', 'error');
  const store = cashTypeStore(kind);
  if (store.length <= 1) return toast('يجب أن يبقى بند واحد على الأقل', 'error');
  db.settings.cashTypes[kind] = store.filter((_, i) => i !== index);
  save();
  closeModal();
  openCashTypes();
  toast('تم حذف البند');
}

function openCollect() {
  if (!requireAction('sales', 'edit')) return;
  const owing = db.customers.filter((c) => c.balance > 0);
  if (!owing.length) return toast('لا توجد أرصدة مستحقة على العملاء', 'error');
  modal(
    'تحصيل دفعة من عميل',
    'سجّل مبلغ التحصيل وسيتم تحديث رصيد العميل والخزينة.',
    `<div class="form-grid"><div class="field full"><label>العميل</label><select name="customer">${
      owing
        .map((c) => {
          const st = customerInstallments(c);
          return `<option value="${c.id}">${escapeHtml(c.name)} • مستحق ${money(c.balance)}${st.count ? ` • متبقٍ ${installmentsWord(st.count)}` : ''}</option>`;
        })
        .join('') || '<option value="">لا توجد أرصدة مستحقة</option>'
    }</select><div class="collect-info" id="cashCollectInfo"></div></div>${field('مبلغ التحصيل', 'amount', '0', 'number', '', 'min="1" required oninput="updateCollectInfo()"')}<div class="field"><label>طريقة التحصيل</label><select name="method"><option>نقدي</option><option>تحويل بنكي</option></select></div></div>`,
    'تسجيل التحصيل',
  );
  updateCollectInfo();
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      c = db.customers.find((x) => x.id === +f.get('customer')),
      amount = +f.get('amount');
    if (!c) return toast('لا يوجد عميل محدد للتحصيل', 'error');
    if (amount > c.balance) return toast('مبلغ التحصيل أكبر من الرصيد المستحق', 'error');
    c.balance -= amount;
    db.cash.unshift({
      id: Date.now(),
      vno: nextCashNo(),
      type: 'داخل',
      title: `تحصيل من ${c.name}`,
      amount,
      method: f.get('method'),
      date: new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date()),
      ts: Date.now(),
    });
    let remaining = amount;
    for (const s of db.sales.filter((s) => s.customer === c.name && s.total > s.paid)) {
      const val = Math.min(remaining, s.total - s.paid);
      s.paid += val;
      remaining -= val;
      if (!remaining) break;
    }
    save();
    closeModal();
    render();
    const left = customerInstallments(c).count;
    toast(
      left > 0
        ? `تم تسجيل التحصيل • متبقٍ ${installmentsWord(left)}`
        : 'تم تسجيل التحصيل • تم سداد كل الأقساط',
    );
  };
}

function openSupplierPayment() {
  if (!requireAction('cash', 'create')) return;
  const owing = db.suppliers.filter((s) => s.balance > 0);
  if (!owing.length) return toast('لا توجد مبالغ مستحقة للموردين', 'error');
  modal(
    'سداد مستحق لمورد',
    'سجّل مبلغ السداد وسيتم تحديث رصيد المورد والخزينة.',
    `<div class="form-grid"><div class="field full"><label>المورد</label><select name="supplier">${owing.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} • مستحق ${money(c.balance)}</option>`).join('') || '<option value="">لا توجد أرصدة مستحقة</option>'}</select></div>${field('مبلغ السداد', 'amount', '0', 'number', '', 'min="1" required')}</div>`,
    `تسجيل السداد`,
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      s = db.suppliers.find((x) => x.id === +f.get('supplier')),
      amount = +f.get('amount');
    if (!s) return toast('لا يوجد مورد محدد', 'error');
    if (amount > s.balance) return toast('مبلغ السداد يتجاوز المستحق', 'error');
    s.balance -= amount;
    db.cash.unshift({
      id: Date.now(),
      vno: nextCashNo(),
      type: 'خارج',
      title: `سداد إلى ${s.name}`,
      amount,
      method: 'نقدي',
      date: new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date()),
      ts: Date.now(),
    });
    save();
    closeModal();
    render();
    toast('تم تسجيل السداد');
  };
}
