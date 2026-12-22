/*
 * Madar — Sales invoices, installments, collections, sales returns, and sales printing.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function saleDate(s) {
  if (!s) return null;
  if (Number(s.ts) > 0) return new Date(Number(s.ts));
  const raw = toLatinDigits(String(s.date || ''));
  if (raw.includes('اليوم')) return new Date();
  const m = raw.match(/(\d{1,2})\s*([^\s،,]+)\s*[،,]?\s*(\d{1,2}):(\d{2})\s*(ص|م)?/);
  if (!m) return null;
  const months = [
      'يناير',
      'فبراير',
      'مارس',
      'أبريل',
      'مايو',
      'يونيو',
      'يوليو',
      'أغسطس',
      'سبتمبر',
      'أكتوبر',
      'نوفمبر',
      'ديسمبر',
    ],
    mi = months.indexOf(m[2]);
  if (mi < 0) return null;
  let h = Number(m[3]) % 12;
  if (m[5] !== 'ص') h += 12;
  const d = new Date(new Date().getFullYear(), mi, Number(m[1]), h, Number(m[4]));
  if (d.getTime() > Date.now() + 86400000) d.setFullYear(d.getFullYear() - 1);
  return d;
}

const filteredSales = () =>
  db.sales.filter((s) => {
    if (!(s.customer + ' ' + s.id + ' ' + s.product).includes(query)) return false;
    if (!fromDate && !toDate) return true;
    const d = saleDate(s);
    if (!d) return false;
    const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
      to = toDate ? new Date(toDate + 'T23:59:59.999') : null;
    return (!from || d >= from) && (!to || d <= to);
  });

function setSaleDateRange(field, value) {
  if (field === 'from') fromDate = value;
  else toDate = value;
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

function salesTable(items, actions = true) {
  return `<div class="table-wrap"><table class="sales-table"><thead><tr><th>التاريخ</th><th>الفاتورة</th><th>العميل</th><th>الصنف</th><th>المخزن</th><th>الإجمالي</th><th>المدفوع</th><th>السداد</th>${actions ? '<th>الإجراءات</th>' : ''}</tr></thead><tbody>${items.map((s) => `<tr><td class="dim">${escapeHtml(s.date || '')}</td><td class="money">#${s.id}</td><td>${escapeHtml(s.customer)}</td><td>${escapeHtml(s.product)}</td><td>${warehouseLabel(s.warehouseId)}</td><td class="money">${money(s.total)}</td><td>${money(s.paid)}</td><td><span class="badge ${s.type === 'نقدي' ? 'good' : 'warn'}">${escapeHtml(s.type)}</span></td>${actions ? `<td><div class="row-actions"><button class="small-icon edit" type="button" title="تعديل الفاتورة" aria-label="تعديل الفاتورة" onclick="editSale(${s.id})" ${can('sales', 'edit') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="small-icon danger" type="button" title="حذف الفاتورة" aria-label="حذف الفاتورة" onclick="deleteSale(${s.id})" ${can('sales', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td>` : ''}</tr>`).join('') || `<tr><td colspan="${actions ? 9 : 8}" class="empty">لا توجد فواتير بيع حتى الآن</td></tr>`}</tbody></table></div>`;
}

function salesPage() {
  const returns = db.returns || [];
  return `${header('نقطة البيع', 'المبيعات والفواتير', 'إدارة فواتير البيع النقدي والتقسيط ومتابعة المبالغ المستحقة.', `${can('sales', 'create') ? `<div class="title-actions"><button class="primary" onclick="openSale()">＋　فاتورة بيع</button><button class="ghost" onclick="openReturn()">↩　مرتجع مبيعات</button></div>` : ''}`)}<section class="stats"><div class="stat"><div class="stat-head">إجمالي المبيعات <span class="stat-icon">↗</span></div><div class="stat-number">${fmt(todaySales())}</div><div class="stat-foot">جنيه مصري • صافي المبيعات بعد المرتجعات</div></div><div class="stat"><div class="stat-head">عدد الفواتير <span class="stat-icon">▤</span></div><div class="stat-number">${fmt(db.sales.length)}</div><div class="stat-foot">فاتورة بيع${returns.length ? ` • ${fmt(returns.length)} مرتجع` : ''}</div></div><div class="stat"><div class="stat-head">مبالغ مستحقة <span class="stat-icon" style="color:#bc782b">◷</span></div><div class="stat-number">${fmt(Math.max(0, db.sales.reduce((s, x) => s + x.total - x.paid, 0) - returns.reduce((s, x) => s + (Number(x.total) || 0) - (Number(x.refund) || 0), 0)))}</div><div class="stat-foot">جنيه مصري • أقساط وأرصدة</div></div><div class="stat"><div class="stat-head">مبيعات آجلة <span class="stat-icon">♙</span></div><div class="stat-number">${fmt(db.sales.filter((s) => s.type === 'تقسيط').length)}</div><div class="stat-foot">عملية بالتقسيط</div></div></section>${tableShell(`<div class="table-toolbar"><div class="toolbar-right"><input class="search" placeholder="ابحث عن فاتورة أو عميل..." value="${escapeHtml(query)}" oninput="query=this.value;refreshTable()"><label class="date-filter" title="من تاريخ"><span>من</span><input type="date" value="${fromDate}" onchange="setSaleDateRange('from',this.value)"></label><label class="date-filter" title="إلى تاريخ"><span>إلى</span><input type="date" value="${toDate}" onchange="setSaleDateRange('to',this.value)"></label></div><div class="toolbar-left">${can('sales', 'print') ? `<button class="ghost" onclick="printSalesStatement()" title="معاينة وطباعة بيان الفواتير كما في الجدول (حسب البحث)">⎙　طباعة البيان</button>` : ''}</div></div>`, salesTable(filteredSales()))}${returnsSection()}`;
}

function saleInvoiceSheet(s) {
  const store = db.settings?.store || 'مَدار',
    wh =
      db.warehouses.find((w) => String(w.id) === String(s.warehouseId))?.name ||
      db.warehouses?.[0]?.name ||
      'المخزن الرئيسي',
    interest = Number(s.interest) || 0,
    base = Math.max(0, (Number(s.total) || 0) - interest),
    unit = base / Math.max(1, Number(s.qty) || 1),
    remaining = Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0));
  return `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>فاتورة بيع</h1><span>رقم الفاتورة #${s.id} • ${escapeHtml(s.date || '')}</span></div></div><div class="meta"><div><label>العميل</label><b>${escapeHtml(s.customer || 'عميل نقدي')}</b></div><div><label>طريقة البيع</label><b>${escapeHtml(s.type || 'نقدي')}</b></div><div><label>المخزن</label><b>${escapeHtml(wh)}</b></div></div><table><thead><tr><th style="width:26px">#</th><th>الصنف</th><th style="width:64px">الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody><tr><td>1</td><td class="name">${escapeHtml(s.product || '')}</td><td class="num">${fmt(s.qty)}</td><td class="num">${money(unit)}</td><td class="num strong">${money(base)}</td></tr></tbody></table><div class="summary"><div><span>إجمالي الفاتورة</span><b>${money(s.total)}</b></div><div><span>المدفوع</span><b>${money(s.paid)}</b></div><div><span>المتبقي</span><b>${money(remaining)}</b></div><div><span>${s.type === 'تقسيط' ? 'القسط الشهري' : 'حالة السداد'}</span><b>${s.type === 'تقسيط' ? money(s.monthly || 0) : remaining <= 0 ? 'مدفوعة بالكامل' : 'غير مكتملة'}</b></div></div>${s.type === 'تقسيط' && interest ? `<div class="meta"><div><label>الفائدة</label><b>${money(interest)}</b></div><div><label>عدد الأقساط</label><b>${fmt(s.installments || 0)}</b></div><div><label>معدل الفائدة</label><b>${fmt(s.rate || 0)}%</b></div></div>` : ''}<div class="foot"><div class="sign">توقيع العميل</div><div class="sign">توقيع البائع</div></div><div class="print-note">شكراً لتعاملكم مع ${escapeHtml(store)} • ${escapeHtml(s.date || '')}</div></div>`;
}

function printSaleInvoice(id) {
  if (!requireAction('sales', 'print')) return;
  const s = db.sales.find((x) => x.id === id);
  if (!s) return;
  showPrintPreview(
    'معاينة الفاتورة',
    `فاتورة بيع #${s.id} • ${escapeHtml(s.customer || 'عميل نقدي')} • ${money(s.total)}`,
    saleInvoiceSheet(s),
    true,
  );
}

function printSalesStatement() {
  if (!requireAction('sales', 'print')) return;
  const items = filteredSales();
  if (!items.length) return toast('لا توجد فواتير مطابقة للطباعة', 'error');
  const store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    total = items.reduce((n, s) => n + (Number(s.total) || 0), 0),
    paid = items.reduce((n, s) => n + (Number(s.paid) || 0), 0),
    due = Math.max(0, total - paid),
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    searchLabel = (query ? ` • بحث: ${query}` : '') + ' • الفترة: ' + rangeLabel,
    rows =
      items
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.date || '')}</td><td class="num">#${s.id}</td><td>${escapeHtml(s.customer || 'عميل نقدي')}</td><td class="name">${escapeHtml(s.product || '')}</td><td>${warehouseLabel(s.warehouseId)}</td><td class="num strong">${money(s.total)}</td><td class="num">${money(s.paid)}</td><td>${escapeHtml(s.type || 'نقدي')}</td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="8" class="empty">لا توجد فواتير مطابقة للفلاتر الحالية</td></tr>',
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان فواتير البيع</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد الفواتير</label><b>${fmt(items.length)}</b></div><div><label>الفترة / البحث</label><b>${escapeHtml((query ? 'بحث: ' + query + ' — ' : '') + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد الفواتير</span><b>${fmt(items.length)}</b></div><div><span>إجمالي المبيعات</span><b>${money(total)}</b></div><div><span>المدفوع</span><b>${money(paid)}</b></div><div><span>المتبقي</span><b>${money(due)}</b></div></div><table><thead><tr><th>التاريخ</th><th>الفاتورة</th><th>العميل</th><th>الصنف</th><th>المخزن</th><th>الإجمالي</th><th>المدفوع</th><th>السداد</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="5" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td class="num strong" style="background:#f0f4f1">${money(total)}</td><td class="num strong" style="background:#f0f4f1">${money(paid)}</td><td style="background:#f0f4f1"></td></tr></tfoot></table><div class="foot"><div class="sign">توقيع المحاسب</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}${escapeHtml(searchLabel)}</div></div>`;
  showPrintPreview(
    'معاينة بيان المبيعات',
    `${items.length === 1 ? 'فاتورة واحدة' : fmt(items.length) + ' فواتير'} • إجمالي ${money(total)} • مدفوع ${money(paid)} • متبقي ${money(due)}`,
    sheet,
  );
}

function openSale(sale = null) {
  if (!requireAction('sales', sale ? 'edit' : 'create')) return;
  if (!db.products.length) return toast('أضف أصنافاً إلى المخزون أولاً', 'error');
  const editing = !!sale,
    s = sale || {},
    whId = String(s.warehouseId || activeWarehouseId || db.warehouses[0]?.id || 1),
    pName = s.product || '',
    isInst = s.type === 'تقسيط';
  modal(
    editing ? `تعديل فاتورة بيع #${s.id}` : 'فاتورة بيع جديدة',
    editing
      ? 'عدّل بيانات الفاتورة، وسيتم ضبط المخزون والخزينة ورصيد العميل تلقائياً.'
      : 'اختر الصنف والعميل وحدد طريقة السداد. يتم تحديث المخزون تلقائياً.',
    `<div class="form-grid"><div class="field"><label>العميل</label><select name="customer"><option value="عميل نقدي" ${!s.customer || s.customer === 'عميل نقدي' ? 'selected' : ''}>عميل نقدي</option>${db.customers.map((c) => `<option ${c.name === s.customer ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select></div><div class="field"><label>مخزن الصرف</label><select name="warehouse" id="saleWarehouse" onchange="updateSaleProducts()">${db.warehouses.map((w) => `<option value="${w.id}" ${String(w.id) === whId ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}</select></div><div class="field"><label>الصنف</label><select name="product" id="saleProduct" onchange="updateSaleCalc()" required><option value="" disabled ${editing && pName ? '' : 'selected'}>— اختر الصنف —</option>${db.products
      .map((p) => {
        const on = pName === p.name;
        return `<option value="${p.id}" ${on ? 'selected' : ''} ${!on && warehouseQty(p, whId) <= 0 ? 'disabled' : ''}>${escapeHtml(p.name)} • متاح ${warehouseQty(p, whId)}</option>`;
      })
      .join(
        '',
      )}</select></div>${field('الكمية', 'qty', 'أدخل الكمية', 'number', s.qty || '', 'min="1" step="1" required oninput="updateSaleCalc()"')}<div class="field"><label>طريقة السداد</label><select name="type" id="saleType" onchange="toggleInstallment()"><option ${!isInst ? 'selected' : ''}>نقدي</option><option ${isInst ? 'selected' : ''}>تقسيط</option></select></div><div id="installmentFields" class="field full ${isInst ? '' : 'hide'}"><div class="form-grid">${field('مبلغ المقدم', 'down', '0', 'number', isInst ? s.paid || '' : '', 'min="0" oninput="updateSaleCalc()"')}${field('معدل الفائدة (%)', 'rate', '0', 'number', isInst ? s.rate || '' : '', 'min="0" oninput="updateSaleCalc()"')}${field('عدد الأقساط', 'count', '12', 'number', isInst ? s.installments || '' : '', 'min="1" oninput="updateSaleCalc()"')}</div></div><div class="field full"><label>ملاحظات (اختياري)</label><input name="notes" placeholder="أضف أي تفاصيل"></div></div><div class="calc-box"><div class="calc-item"><span>إجمالي الفاتورة</span><strong id="calcTotal">—</strong></div><div class="calc-item"><span>الفائدة</span><strong id="calcInterest">—</strong></div><div class="calc-item"><span>القسط الشهري</span><strong id="calcMonthly">—</strong></div></div>`,
    'حفظ وطباعة',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      p = db.products.find((x) => String(x.id) === String(f.get('product'))),
      qty = +f.get('qty'),
      wh = String(f.get('warehouse') || activeWarehouseId);
    if (!p) return toast('اختر الصنف أولاً', 'error');
    if (!(qty > 0)) return toast('أدخل كمية صحيحة', 'error');
    const old = editing ? db.sales.find((x) => x.id === s.id) : null,
      oldP = old ? db.products.find((x) => x.name === old.product) : null,
      oldWh = old ? String(old.warehouseId || db.warehouses[0].id) : null;
    const available =
      warehouseQty(p, wh) + (oldP && oldP.id === p.id && oldWh === wh ? Number(old.qty) || 0 : 0);
    if (qty > available) return toast('الكمية المطلوبة أكبر من المتاح في المخزن المحدد', 'error');
    let base = p.sell * qty,
      rate = +f.get('rate') || 0,
      interest = f.get('type') === 'تقسيط' ? Math.round((base * rate) / 100) : 0,
      total = base + interest,
      paid = f.get('type') === 'نقدي' ? total : +f.get('down') || 0;
    if (paid > total) return toast('المقدم لا يمكن أن يتجاوز إجمالي الفاتورة', 'error');
    if (old) {
      if (oldP) {
        oldP.qty = Number(oldP.qty || 0) + (Number(old.qty) || 0);
        oldP.stock[oldWh] = (Number(oldP.stock[oldWh]) || 0) + (Number(old.qty) || 0);
      }
      const oldCust = db.customers.find((c) => c.name === old.customer);
      if (oldCust)
        oldCust.balance =
          Number(oldCust.balance || 0) - ((Number(old.total) || 0) - (Number(old.paid) || 0));
      db.cash = db.cash.filter((c) => !String(c.title || '').startsWith(`فاتورة بيع #${old.id} `));
    }
    p.qty -= qty;
    p.stock[wh] = (Number(p.stock[wh]) || 0) - qty;
    const customer = f.get('customer');
    const cust = db.customers.find((c) => c.name === customer);
    if (cust) cust.balance = Number(cust.balance || 0) + (total - paid);
    const id = old ? old.id : db.seq++;
    const date =
      old?.date ||
      new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date());
    const record = {
      id,
      customer,
      product: p.name,
      qty,
      total,
      paid,
      type: f.get('type'),
      date,
      interest,
      rate,
      installments: +f.get('count') || 0,
      monthly: f.get('type') === 'تقسيط' ? Math.ceil((total - paid) / (+f.get('count') || 1)) : 0,
      warehouseId: Number(wh),
      ts: old?.ts || Date.now(),
    };
    if (old) {
      const i = db.sales.findIndex((x) => x.id === old.id);
      if (i > -1) db.sales[i] = record;
    } else db.sales.unshift(record);
    if (paid)
      db.cash.unshift({
        id: Date.now(),
        vno: nextCashNo(),
        type: 'داخل',
        title: `فاتورة بيع #${id} • ${customer}`,
        amount: paid,
        method: 'نقدي',
        date,
        ts: Date.now(),
      });
    save();
    closeModal();
    setPage('sales');
    toast(old ? `تم تعديل الفاتورة #${id}` : `تم تسجيل فاتورة البيع #${id}`);
    if (can('sales', 'print')) printSaleInvoice(id);
  };
  updateSaleCalc();
}

function editSale(id) {
  const s = db.sales.find((x) => x.id === id);
  if (!s) return;
  if ((db.returns || []).some((r) => String(r.saleId) === String(s.id)))
    return toast('هذه الفاتورة لها مرتجعات — احذف المرتجعات أولاً قبل تعديلها', 'error');
  openSale(s);
}

function deleteSale(id) {
  if (!requireAction('sales', 'delete')) return;
  const s = db.sales.find((x) => x.id === id);
  if (!s) return;
  if ((db.returns || []).some((r) => String(r.saleId) === String(s.id)))
    return toast('لا يمكن حذف فاتورة لها مرتجعات — احذف المرتجعات أولاً', 'error');
  if (
    !confirm(
      `حذف فاتورة البيع #${s.id}؟ سيُعاد الصنف إلى المخزن وتُلغى حركة الخزينة ورصيد العميل المرتبط بها.`,
    )
  )
    return;
  const p = db.products.find((x) => x.name === s.product);
  if (p) {
    const wh = String(s.warehouseId || db.warehouses[0].id);
    p.qty = Number(p.qty || 0) + (Number(s.qty) || 0);
    p.stock[wh] = (Number(p.stock?.[wh]) || 0) + (Number(s.qty) || 0);
  }
  const cust = db.customers.find((x) => x.name === s.customer);
  if (cust)
    cust.balance = Number(cust.balance || 0) - ((Number(s.total) || 0) - (Number(s.paid) || 0));
  db.cash = db.cash.filter((x) => !String(x.title || '').startsWith(`فاتورة بيع #${s.id} `));
  db.sales = db.sales.filter((x) => x.id !== id);
  save();
  render();
  toast(`تم حذف الفاتورة #${id}`);
}

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const saleReturnedQty = (saleId) =>
  (db.returns || [])
    .filter((r) => String(r.saleId) === String(saleId))
    .reduce((n, r) => n + (Number(r.qty) || 0), 0);

const saleReturnableQty = (s) => Math.max(0, (Number(s.qty) || 0) - saleReturnedQty(s.id));

const filteredReturns = () =>
  (db.returns || []).filter((r) => {
    if (
      !(
        (r.customer || '') +
        ' ' +
        (r.id || '') +
        ' ' +
        (r.product || '') +
        ' ' +
        (r.saleId || '') +
        ' #' +
        (r.saleId || '')
      ).includes(query)
    )
      return false;
    if (!fromDate && !toDate) return true;
    const d = saleDate(r);
    if (!d) return false;
    const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
      to = toDate ? new Date(toDate + 'T23:59:59.999') : null;
    return (!from || d >= from) && (!to || d <= to);
  });

function returnsSection() {
  const all = [...(db.returns || [])].sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!all.length) return '';
  const items = filteredReturns().sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0)),
    total = items.reduce((s, r) => s + (Number(r.total) || 0), 0),
    refund = items.reduce((s, r) => s + (Number(r.refund) || 0), 0),
    debt = total - refund;
  return `<div class="panel table-panel" style="margin-top:18px"><div class="panel-head"><div><div class="panel-title">مرتجعات المبيعات</div><div class="panel-sub">${fmt(items.length)} مرتجع${items.length !== all.length ? ` من ${fmt(all.length)}` : ''} • القيمة ${money(total)} • المسترد نقداً ${money(refund)} • خصم من الأرصدة ${money(debt)}</div></div>${can('sales', 'print') ? `<button class="ghost" onclick="printReturnsStatement()" title="معاينة وطباعة بيان المرتجعات كما في الجدول (حسب البحث والفترة)">⎙　طباعة البيان</button>` : ''}</div><div class="table-wrap"><table class="sales-table"><thead><tr><th>التاريخ</th><th>المرتجع</th><th>الفاتورة</th><th>العميل</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>القيمة</th><th>المسترد</th><th>الإجراءات</th></tr></thead><tbody>${items.map((r) => `<tr><td class="dim">${escapeHtml(r.date || '')}</td><td class="money">#${r.id}</td><td class="dim">#${escapeHtml(String(r.saleId ?? ''))}</td><td>${escapeHtml(r.customer || 'عميل نقدي')}</td><td>${escapeHtml(r.product || '')}</td><td>${warehouseLabel(r.warehouseId)}</td><td>${fmt(r.qty)}</td><td class="money">${money(r.total)}</td><td>${money(r.refund)}</td><td><div class="row-actions">${can('sales', 'print') ? `<button class="small-icon" type="button" title="طباعة إشعار المرتجع" aria-label="طباعة إشعار المرتجع" onclick="printReturn('${escapeHtml(String(r.id))}')">⎙</button>` : ''}<button class="small-icon danger" type="button" title="حذف المرتجع" aria-label="حذف المرتجع" onclick="deleteReturn('${escapeHtml(String(r.id))}')" ${can('sales', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`).join('') || '<tr><td colspan="10" class="empty">لا توجد مرتجعات مطابقة للبحث أو الفترة</td></tr>'}</tbody></table></div></div>`;
}

function openReturn() {
  if (!requireAction('sales', 'create')) return;
  const sales = db.sales
    .filter((s) => saleReturnableQty(s) > 0)
    .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!sales.length) return toast('لا توجد فواتير بيع قابلة للإرجاع', 'error');
  modal(
    'تسجيل مرتجع مبيعات',
    'اختر فاتورة البيع الأصلية والكمية المرتجعة. سيُعاد الصنف إلى المخزن ويُعدّل رصيد العميل والخزينة تلقائياً.',
    `<div class="form-grid"><div class="field full"><label>فاتورة البيع الأصلية</label><select name="saleId" id="returnSale" onchange="updateReturnCalc()">${sales.map((s) => `<option value="${s.id}">#${s.id} • ${escapeHtml(s.customer || 'عميل نقدي')} • ${escapeHtml(s.product)} • متاح للإرجاع ${fmt(saleReturnableQty(s))}</option>`).join('')}</select></div>${field('الكمية المرتجعة', 'qty', 'أدخل الكمية', 'number', '', 'min="1" step="1" required oninput="updateReturnCalc()"')}<div class="field full"><div class="collect-info" id="returnInfo"></div></div></div>`,
    'حفظ المرتجع',
  );
  updateReturnCalc();
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      sale = db.sales.find((s) => String(s.id) === String(f.get('saleId'))),
      qty = Math.floor(+f.get('qty') || 0);
    if (!sale) return toast('اختر فاتورة البيع الأصلية', 'error');
    const available = saleReturnableQty(sale);
    if (!(qty > 0) || qty > available)
      return toast(
        available
          ? `أدخل كمية مرتجعة من 1 إلى ${fmt(available)}`
          : 'هذه الفاتورة تم إرجاعها بالكامل',
        'error',
      );
    const p = db.products.find((x) => x.name === sale.product);
    if (!p) return toast('الصنف المرتجع غير موجود في المخزون', 'error');
    const wh = String(sale.warehouseId || db.warehouses[0].id),
      total = round2((Number(sale.total || 0) * qty) / Number(sale.qty || 1)),
      refund = round2((Number(sale.paid || 0) * qty) / Number(sale.qty || 1)),
      debtDrop = round2(total - refund),
      id = (db.returns || []).reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1,
      ts = Date.now(),
      date = new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date()),
      customer = sale.customer || 'عميل نقدي';
    if (!Array.isArray(db.returns)) db.returns = [];
    const cust = db.customers.find((c) => c.name === sale.customer);
    if (cust && debtDrop > Number(cust.balance || 0) + 0.01)
      return toast('رصيد العميل غير كافٍ لتسجيل قيمة المرتجع الآجل', 'error');
    p.qty = Number(p.qty || 0) + qty;
    p.stock = p.stock || {};
    p.stock[wh] = (Number(p.stock[wh]) || 0) + qty;
    if (cust) cust.balance = Number(cust.balance || 0) - debtDrop;
    if (refund >= 0.01)
      db.cash.unshift({
        id: Date.now(),
        vno: nextCashNo(),
        type: 'خارج',
        title: `مرتجع بيع #${id} • ${customer}`,
        amount: refund,
        method: 'نقدي',
        date,
        ts,
      });
    db.returns.unshift({
      id,
      saleId: sale.id,
      customer,
      product: sale.product,
      qty,
      total,
      refund,
      type: 'مرتجع',
      warehouseId: Number(sale.warehouseId || db.warehouses[0].id),
      date,
      ts,
    });
    save();
    closeModal();
    render();
    toast(
      `تم تسجيل مرتجع البيع #${id} • أُعيدت ${fmt(qty)} إلى المخزن${refund >= 0.01 ? ` • استرداد نقدي ${money(refund)}` : ''}`,
    );
    if (can('sales', 'print')) printReturn(id);
  };
}

function updateReturnCalc() {
  const form = document.getElementById('modalForm');
  if (!form) return;
  const sale = db.sales.find(
      (s) => String(s.id) === String(document.getElementById('returnSale')?.value),
    ),
    info = document.getElementById('returnInfo');
  if (!sale || !info) return;
  const qtyInput = form.querySelector('[name="qty"]'),
    available = saleReturnableQty(sale);
  const q = Math.floor(+qtyInput?.value || 0),
    cust = db.customers.find((c) => c.name === sale.customer);
  let total = 0,
    refund = 0;
  if (q > 0 && q <= available) {
    total = round2((Number(sale.total || 0) * q) / Number(sale.qty || 1));
    refund = round2((Number(sale.paid || 0) * q) / Number(sale.qty || 1));
  }
  const debtDrop = round2(total - refund);
  info.innerHTML = `<div class="ci-line"><span>العميل</span><b>${escapeHtml(sale.customer || 'عميل نقدي')}</b></div><div class="ci-line"><span>الصنف / المخزن</span><b>${escapeHtml(sale.product)} • ${warehouseLabel(sale.warehouseId || db.warehouses[0]?.id)}</b></div><div class="ci-line"><span>الكمية المتاحة للإرجاع</span><b>${fmt(available)} من ${fmt(sale.qty)}</b></div>${q > available ? `<div class="ci-empty" style="color:#b3453f">الكمية أكبر من المتاح للإرجاع</div>` : q > 0 ? `<div class="ci-line"><span>قيمة المرتجع</span><b>${money(total)}</b></div><div class="ci-line"><span>يُسترد نقداً من الخزينة</span><b>${money(refund)}</b></div><div class="ci-line"><span>يُخصم من رصيد العميل</span><b>${money(debtDrop)}</b></div>${cust ? `<div class="ci-line"><span>رصيد العميل بعد المرتجع</span><b>${money(Number(cust.balance || 0) - debtDrop)}</b></div>` : ''}` : `<div class="ci-empty">أدخل الكمية لعرض قيمة المرتجع والمبلغ المسترد.</div>`}`;
}

function deleteReturn(id) {
  if (!requireAction('sales', 'delete')) return;
  const r = (db.returns || []).find((x) => String(x.id) === String(id));
  if (!r) return;
  if (
    !confirm(
      `حذف مرتجع البيع #${r.id}؟ ستُخصم الكمية من المخزن ويُلغى الاسترداد النقدي ويُعاد رصيد العميل.`,
    )
  )
    return;
  const p = db.products.find((x) => x.name === r.product);
  if (p) {
    const wh = String(r.warehouseId || db.warehouses[0].id);
    p.qty = Number(p.qty || 0) - Number(r.qty || 0);
    p.stock = p.stock || {};
    p.stock[wh] = (Number(p.stock[wh]) || 0) - Number(r.qty || 0);
  }
  const cust = db.customers.find((c) => c.name === r.customer);
  if (cust)
    cust.balance = Number(cust.balance || 0) + ((Number(r.total) || 0) - (Number(r.refund) || 0));
  db.cash = db.cash.filter((c) => !String(c.title || '').startsWith(`مرتجع بيع #${r.id} • `));
  db.returns = db.returns.filter((x) => String(x.id) !== String(id));
  save();
  render();
  toast(`تم حذف مرتجع البيع #${r.id}`);
}

function returnSheet(r) {
  const store = db.settings?.store || 'مَدار',
    sale = db.sales.find((s) => String(s.id) === String(r.saleId)),
    wh =
      db.warehouses.find((w) => String(w.id) === String(r.warehouseId))?.name ||
      db.warehouses?.[0]?.name ||
      'المخزن الرئيسي',
    debtDrop = Math.max(0, (Number(r.total) || 0) - (Number(r.refund) || 0));
  return `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>إشعار مرتجع بيع</h1><span>رقم المرتجع #${r.id} • ${escapeHtml(r.date || '')}</span></div></div><div class="meta"><div><label>العميل</label><b>${escapeHtml(r.customer || 'عميل نقدي')}</b></div><div><label>الفاتورة الأصلية</label><b>#${escapeHtml(String(r.saleId ?? ''))}${sale ? ` • ${escapeHtml(sale.date || '')}` : ''}</b></div><div><label>المخزن</label><b>${escapeHtml(wh)}</b></div></div><table><thead><tr><th style="width:26px">#</th><th>الصنف</th><th style="width:76px">الكمية المرتجعة</th><th>قيمة المرتجع</th><th>المسترد نقداً</th><th>خصم من رصيد العميل</th></tr></thead><tbody><tr><td>1</td><td class="name">${escapeHtml(r.product || '')}</td><td class="num">${fmt(r.qty)}</td><td class="num strong">${money(r.total)}</td><td class="num">${money(r.refund)}</td><td class="num">${money(debtDrop)}</td></tr></tbody></table><div class="summary"><div><span>إجمالي قيمة المرتجع</span><b>${money(r.total)}</b></div><div><span>المسترد نقداً</span><b>${money(r.refund)}</b></div><div><span>المخصوم من رصيد العميل</span><b>${money(debtDrop)}</b></div><div><span>الفاتورة الأصلية</span><b>#${escapeHtml(String(r.saleId ?? ''))}</b></div></div><div class="foot"><div class="sign">توقيع العميل</div><div class="sign">توقيع المستلم</div></div><div class="print-note">شكراً لتعاملكم مع ${escapeHtml(store)} • ${escapeHtml(r.date || '')}</div></div>`;
}

function printReturn(id) {
  if (!requireAction('sales', 'print')) return;
  const r = (db.returns || []).find((x) => String(x.id) === String(id));
  if (!r) return toast('المرتجع غير موجود', 'error');
  showPrintPreview(
    'معاينة إشعار المرتجع',
    `مرتجع بيع #${r.id} • ${escapeHtml(r.customer || 'عميل نقدي')} • ${money(r.total)}`,
    returnSheet(r),
    true,
  );
}

function printReturnsStatement() {
  if (!requireAction('sales', 'print')) return;
  const items = filteredReturns().sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!items.length) return toast('لا توجد مرتجعات مطابقة للطباعة', 'error');
  const store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    total = items.reduce((n, r) => n + (Number(r.total) || 0), 0),
    refund = items.reduce((n, r) => n + (Number(r.refund) || 0), 0),
    debt = Math.max(0, total - refund),
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    searchLabel = (query ? ` • بحث: ${query}` : '') + ' • الفترة: ' + rangeLabel,
    rows =
      items
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r.date || '')}</td><td class="num">#${r.id}</td><td class="num">#${escapeHtml(String(r.saleId ?? ''))}</td><td>${escapeHtml(r.customer || 'عميل نقدي')}</td><td class="name">${escapeHtml(r.product || '')}</td><td>${warehouseLabel(r.warehouseId)}</td><td class="num">${fmt(r.qty)}</td><td class="num strong">${money(r.total)}</td><td class="num">${money(r.refund)}</td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="9" class="empty">لا توجد مرتجعات مطابقة للفلاتر الحالية</td></tr>',
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان مرتجعات المبيعات</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد المرتجعات</label><b>${fmt(items.length)}</b></div><div><label>الفترة / البحث</label><b>${escapeHtml((query ? 'بحث: ' + query + ' — ' : '') + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد المرتجعات</span><b>${fmt(items.length)}</b></div><div><span>إجمالي قيمة المرتجعات</span><b>${money(total)}</b></div><div><span>المسترد نقداً</span><b>${money(refund)}</b></div><div><span>خصم من أرصدة العملاء</span><b>${money(debt)}</b></div></div><table><thead><tr><th>التاريخ</th><th>المرتجع</th><th>الفاتورة</th><th>العميل</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>القيمة</th><th>المسترد</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="6" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td style="background:#f0f4f1"></td><td class="num strong" style="background:#f0f4f1">${money(total)}</td><td class="num strong" style="background:#f0f4f1">${money(refund)}</td></tr></tfoot></table><div class="foot"><div class="sign">توقيع المحاسب</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}${escapeHtml(searchLabel)}</div></div>`;
  showPrintPreview(
    'معاينة بيان المرتجعات',
    `${items.length === 1 ? 'مرتجع واحد' : fmt(items.length) + ' مرتجع'} • إجمالي ${money(total)} • مسترد ${money(refund)}`,
    sheet,
  );
}

function updateSaleProducts() {
  const sel = document.getElementById('saleProduct'),
    wh = document.getElementById('saleWarehouse')?.value || activeWarehouseId;
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML =
    '<option value="" disabled>— اختر الصنف —</option>' +
    db.products
      .map(
        (p) =>
          `<option value="${p.id}" ${warehouseQty(p, wh) <= 0 ? 'disabled' : ''}>${escapeHtml(p.name)} • متاح ${warehouseQty(p, wh)}</option>`,
      )
      .join('');
  if (prev && [...sel.options].some((o) => o.value === prev && !o.disabled)) sel.value = prev;
  else {
    sel.value = '';
    sel.selectedIndex = 0;
  }
  updateSaleCalc();
}

function toggleInstallment() {
  document
    .getElementById('installmentFields')
    ?.classList.toggle('hide', document.getElementById('saleType').value !== 'تقسيط');
  updateSaleCalc();
}

function updateSaleCalc() {
  const form = document.getElementById('modalForm');
  if (!form) return;
  const f = new FormData(form),
    p = db.products.find((x) => String(x.id) === String(f.get('product')));
  const qty = +f.get('qty') || 0;
  const reset = () => {
    for (const id of ['calcTotal', 'calcInterest', 'calcMonthly']) {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    }
  };
  if (!p || qty <= 0) return reset();
  const base = p.sell * qty,
    interest = f.get('type') === 'تقسيط' ? (base * (+f.get('rate') || 0)) / 100 : 0,
    total = base + interest,
    paid = f.get('type') === 'تقسيط' ? +f.get('down') || 0 : total,
    count = +f.get('count') || 1;
  document.getElementById('calcTotal').textContent = money(total);
  document.getElementById('calcInterest').textContent = money(interest);
  document.getElementById('calcMonthly').textContent =
    f.get('type') === 'تقسيط' ? money(Math.max(0, (total - paid) / count)) : '—';
}

function installmentsWord(n) {
  n = Number(n) || 0;
  if (n <= 0) return 'لا أقساط';
  if (n === 1) return 'قسط واحد';
  if (n === 2) return 'قسطان';
  if (n <= 10) return `${fmt(n)} أقساط`;
  return `${fmt(n)} قسطاً`;
}

function saleRemainingAmount(s) {
  return Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0));
}

function saleInstallmentsLeft(s, remaining) {
  const rem = Math.max(0, Number(remaining) || 0);
  if (!(rem > 0)) return 0;
  const cnt = Math.max(1, Number(s.installments) || 1);
  const monthly = Number(s.monthly) > 0 ? Number(s.monthly) : rem / cnt;
  return Math.min(cnt, Math.max(1, Math.ceil(rem / monthly - 1e-9)));
}

function customerInstallments(cust, pay = 0) {
  const list = db.sales.filter(
    (s) => s.customer === cust?.name && s.type === 'تقسيط' && saleRemainingAmount(s) > 0,
  );
  let left = Math.max(0, Number(pay) || 0),
    count = 0,
    countBefore = 0,
    amount = 0;
  const rows = list.map((s) => {
    const rem = saleRemainingAmount(s),
      applied = Math.min(left, rem);
    left -= applied;
    const remAfter = rem - applied,
      cntBefore = saleInstallmentsLeft(s, rem),
      cntAfter = remAfter > 0 ? saleInstallmentsLeft(s, remAfter) : 0;
    count += cntAfter;
    countBefore += cntBefore;
    amount += remAfter;
    return { s, cnt: cntBefore, cntAfter, remAfter };
  });
  return { rows, count, countBefore, amount };
}
