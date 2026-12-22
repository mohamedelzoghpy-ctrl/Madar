/*
 * Madar — Purchase invoices, product-code sync, purchase returns, and purchase printing.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

const filteredPurchases = () =>
  db.purchases.filter((x) => {
    if (!(x.supplier + ' ' + x.id + ' ' + x.product).includes(query)) return false;
    if (!fromDate && !toDate) return true;
    const d = saleDate(x);
    if (!d) return false;
    const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
      to = toDate ? new Date(toDate + 'T23:59:59.999') : null;
    return (!from || d >= from) && (!to || d <= to);
  });

function purchasesPage() {
  const returnList = db.purchaseReturns || [],
    returnsTotal = returnList.reduce((s, x) => s + (Number(x.total) || 0), 0),
    total = db.purchases.reduce((s, x) => s + (Number(x.total) || 0), 0) - returnsTotal,
    items = filteredPurchases();
  return `${header('إدارة التوريد', 'المشتريات والموردون', 'سجّل فواتير الشراء النقدية والآجلة وحدّث المخزون تلقائياً.', `${can('purchases', 'create') ? `<div class="title-actions"><button class="primary" onclick="openPurchase()">＋　فاتورة شراء</button><button class="ghost" onclick="openPurchaseReturn()">↩　مرتجع مشتريات</button></div>` : ''}`)}<section class="stats"><div class="stat"><div class="stat-head">إجمالي المشتريات <span class="stat-icon">↙</span></div><div class="stat-number">${fmt(total)}</div><div class="stat-foot">جنيه مصري • صافي المشتريات بعد المرتجعات</div></div><div class="stat"><div class="stat-head">عدد الفواتير <span class="stat-icon">▤</span></div><div class="stat-number">${fmt(db.purchases.length)}</div><div class="stat-foot">فاتورة شراء${returnList.length ? ' • ' + fmt(returnList.length) + ' مرتجع' : ''}</div></div><div class="stat"><div class="stat-head">مستحق للموردين <span class="stat-icon" style="color:#ba782e">◷</span></div><div class="stat-number">${fmt(db.suppliers.reduce((s, x) => s + x.balance, 0))}</div><div class="stat-foot">جنيه مصري • أرصدة الموردين</div></div><div class="stat"><div class="stat-head">عدد الموردين <span class="stat-icon">♙</span></div><div class="stat-number">${fmt(db.suppliers.length)}</div><div class="stat-foot">مورد مسجل</div></div></section>${tableShell(`<div class="table-toolbar"><div class="toolbar-right"><input class="search" placeholder="ابحث عن فاتورة أو مورد..." value="${escapeHtml(query)}" oninput="query=this.value;refreshTable()"><label class="date-filter" title="من تاريخ"><span>من</span><input type="date" value="${fromDate}" onchange="setSaleDateRange('from',this.value)"></label><label class="date-filter" title="إلى تاريخ"><span>إلى</span><input type="date" value="${toDate}" onchange="setSaleDateRange('to',this.value)"></label></div><div class="toolbar-left">${can('purchases', 'print') ? `<button class="ghost" onclick="printPurchasesStatement()" title="معاينة وطباعة بيان فواتير الشراء كما في الجدول (حسب البحث والفترة)">⎙　طباعة البيان</button>` : ''}</div></div>`, `<table class="sales-table"><thead><tr><th>التاريخ</th><th>الفاتورة</th><th>المورد</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>الإجمالي</th><th>المدفوع</th><th>الإجراءات</th></tr></thead><tbody>${items.map((x) => `<tr><td class="dim">${escapeHtml(x.date || '')}</td><td class="money">#${x.id}</td><td>${escapeHtml(x.supplier)}</td><td>${escapeHtml(x.product)}</td><td>${warehouseLabel(x.warehouseId)}</td><td>${fmt(x.qty)}</td><td class="money">${money(x.total)}</td><td>${money(x.paid)}</td><td><div class="row-actions"><button class="small-icon edit" type="button" title="تعديل الفاتورة" aria-label="تعديل فاتورة الشراء" onclick="editPurchase(${x.id})" ${can('purchases', 'edit') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="small-icon danger" type="button" title="حذف الفاتورة" aria-label="حذف فاتورة الشراء" onclick="deletePurchase(${x.id})" ${can('purchases', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`).join('') || '<tr><td colspan="9" class="empty">لا توجد فواتير شراء مطابقة. ابدأ بإضافة فاتورة جديدة.</td></tr>'}</tbody></table>`)}${purchaseReturnsSection()}`;
}

function printPurchasesStatement() {
  if (!requireAction('purchases', 'print')) return;
  const items = filteredPurchases();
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
    total = items.reduce((n, x) => n + (Number(x.total) || 0), 0),
    paid = items.reduce((n, x) => n + (Number(x.paid) || 0), 0),
    due = Math.max(0, total - paid),
    qtySum = items.reduce((n, x) => n + (Number(x.qty) || 0), 0),
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    searchLabel = (query ? ` • بحث: ${query}` : '') + ' • الفترة: ' + rangeLabel,
    rows =
      items
        .map(
          (x) =>
            `<tr><td>${escapeHtml(x.date || '')}</td><td class="num">#${x.id}</td><td>${escapeHtml(x.supplier)}</td><td class="name">${escapeHtml(x.product)}</td><td>${warehouseLabel(x.warehouseId)}</td><td class="num">${fmt(x.qty)}</td><td class="num strong">${money(x.total)}</td><td class="num">${money(x.paid)}</td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="8" class="empty">لا توجد فواتير مطابقة للفلاتر الحالية</td></tr>',
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان فواتير الشراء</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد الفواتير</label><b>${fmt(items.length)}</b></div><div><label>الفترة / البحث</label><b>${escapeHtml((query ? 'بحث: ' + query + ' — ' : '') + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد الفواتير</span><b>${fmt(items.length)}</b></div><div><span>إجمالي المشتريات</span><b>${money(total)}</b></div><div><span>المدفوع</span><b>${money(paid)}</b></div><div><span>المتبقي للموردين</span><b>${money(due)}</b></div></div><table><thead><tr><th>التاريخ</th><th>الفاتورة</th><th>المورد</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>الإجمالي</th><th>المدفوع</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="5" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td class="num strong" style="background:#f0f4f1">${fmt(qtySum)}</td><td class="num strong" style="background:#f0f4f1">${money(total)}</td><td class="num strong" style="background:#f0f4f1">${money(paid)}</td></tr></tfoot></table><div class="foot"><div class="sign">توقيع أمين المخزن</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}${escapeHtml(searchLabel)}</div></div>`;
  showPrintPreview(
    'معاينة بيان المشتريات',
    `${items.length === 1 ? 'فاتورة واحدة' : fmt(items.length) + ' فواتير'} • إجمالي ${money(total)} • مدفوع ${money(paid)} • متبقي ${money(due)}`,
    sheet,
  );
}

function openPurchase(purchase = null) {
  if (!requireAction('purchases', purchase ? 'edit' : 'create')) return;
  if (!db.products.length) return toast('أضف أصنافاً أولاً', 'error');
  const editing = !!purchase,
    pu = purchase || {},
    whId = String(pu.warehouseId || activeWarehouseId || db.warehouses[0]?.id || 1),
    pName = pu.product || '',
    supName = pu.supplier || '',
    isCredit = !!pu.id && Number(pu.paid) < Number(pu.total),
    supOptions =
      db.suppliers
        .map(
          (s) => `<option ${s.name === supName ? 'selected' : ''}>${escapeHtml(s.name)}</option>`,
        )
        .join('') || `<option ${supName ? '' : 'selected'}>مورد جديد</option>`;
  modal(
    editing ? `تعديل فاتورة شراء #${pu.id}` : 'فاتورة شراء جديدة',
    editing
      ? 'عدّل بيانات الفاتورة، وسيُعاد ضبط المخزون والخزينة ورصيد المورد تلقائياً.'
      : 'سجّل توريداً من المورد. ستضاف الكمية إلى المخزون تلقائياً.',
    `<div class="form-grid"><div class="field"><label>المورد</label><select name="supplier">${supOptions}</select></div><div class="field"><label>مخزن الاستلام</label><select name="warehouse" id="purchaseWarehouse">${db.warehouses.map((w) => `<option value="${w.id}" ${String(w.id) === whId ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}</select></div><div class="field"><label>كود الصنف</label><input name="productCode" id="purchaseProductCode" list="purchaseCodeList" autocomplete="off" placeholder="اكتب كود الصنف" value="${escapeHtml(pName ? db.products.find((p) => p.name === pName)?.code || '' : '')}" oninput="matchPurchaseCode()"><datalist id="purchaseCodeList">${db.products.map((p) => `<option value="${escapeHtml(p.code)}">${escapeHtml(p.name)}</option>`).join('')}</datalist></div><div class="field"><label>الصنف</label><select name="product" id="purchaseProduct" onchange="syncPurchaseCode();updatePurchaseCalc()" required><option value="" disabled ${editing && pName ? '' : 'selected'}>— اختر الصنف —</option>${db.products.map((p) => `<option value="${p.id}" ${pName === p.name ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></div>${field('الكمية', 'qty', 'أدخل الكمية', 'number', pu.qty || '', 'min="1" step="1" required oninput="updatePurchaseCalc()"')}${field('سعر الشراء للوحدة', 'price', 'أدخل السعر', 'number', pu.price || '', 'min="0" step="0.01" required oninput="updatePurchaseCalc()"')}<div class="field"><label>طريقة السداد</label><select name="type"><option ${isCredit ? '' : 'selected'}>نقدي</option><option ${isCredit ? 'selected' : ''}>آجل</option></select></div><div class="field"><label>المبلغ المدفوع الآن</label><input name="paid" type="number" value="${isCredit && Number(pu.paid) ? Number(pu.paid) : ''}" placeholder="0" min="0" step="0.01"></div></div><div class="calc-box"><div class="calc-item"><span>إجمالي الفاتورة</span><strong id="purchaseTotal">—</strong></div><div class="calc-item"><span>الكمية المضافة</span><strong id="purchaseQty">—</strong></div></div>`,
    editing ? 'حفظ التعديلات' : 'تسجيل فاتورة الشراء',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      p =
        db.products.find((x) => String(x.id) === String(f.get('product'))) ||
        db.products.find(
          (x) =>
            String(x.code || '')
              .trim()
              .toLowerCase() ===
            String(f.get('productCode') || '')
              .trim()
              .toLowerCase(),
        ),
      qty = +f.get('qty'),
      wh = String(f.get('warehouse') || activeWarehouseId),
      price = +f.get('price'),
      type = f.get('type');
    if (!p) return toast('اختر الصنف أولاً', 'error');
    if (!(qty > 0)) return toast('أدخل كمية صحيحة', 'error');
    if (!(price > 0)) return toast('أدخل سعر الشراء', 'error');
    const total = qty * price,
      paid = type === 'نقدي' ? total : +f.get('paid') || 0;
    if (paid > total) return toast('المبلغ المدفوع يتجاوز الإجمالي', 'error');
    const old = editing ? db.purchases.find((x) => x.id === pu.id) : null;
    if (old) {
      const op = db.products.find((x) => x.name === old.product);
      if (op) {
        const ow = String(old.warehouseId || db.warehouses[0].id);
        op.qty = Number(op.qty || 0) - (Number(old.qty) || 0);
        op.stock[ow] = (Number(op.stock[ow]) || 0) - (Number(old.qty) || 0);
      }
      const os = db.suppliers.find((x) => x.name === old.supplier);
      if (os)
        os.balance = Number(os.balance || 0) - ((Number(old.total) || 0) - (Number(old.paid) || 0));
      db.cash = db.cash.filter((c) => !String(c.title || '').startsWith(`فاتورة شراء #${old.id} `));
    }
    p.qty = Number(p.qty || 0) + qty;
    p.stock[wh] = (Number(p.stock[wh]) || 0) + qty;
    p.buy = price;
    const supplier = f.get('supplier'),
      s = db.suppliers.find((x) => x.name === supplier);
    if (s) s.balance = Number(s.balance || 0) + (total - paid);
    const id = old ? old.id : db.seq++,
      date =
        old?.date ||
        new Intl.DateTimeFormat('ar-EG', {
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        }).format(new Date()),
      record = {
        id,
        supplier,
        product: p.name,
        qty,
        total,
        paid,
        price,
        type,
        warehouseId: Number(wh),
        date,
        ts: old?.ts || Date.now(),
      };
    if (old) {
      const i = db.purchases.findIndex((x) => x.id === old.id);
      if (i > -1) db.purchases[i] = record;
    } else db.purchases.unshift(record);
    if (paid)
      db.cash.unshift({
        id: Date.now(),
        vno: nextCashNo(),
        type: 'خارج',
        title: `فاتورة شراء #${id} • ${supplier}`,
        amount: paid,
        method: 'نقدي',
        date,
        ts: Date.now(),
      });
    save();
    closeModal();
    setPage('purchases');
    toast(old ? `تم تعديل فاتورة الشراء #${id}` : `تم تسجيل فاتورة الشراء #${id}`);
  };
  updatePurchaseCalc();
}

function editPurchase(id) {
  const x = db.purchases.find((p) => p.id === id);
  if (!x) return;
  if ((db.purchaseReturns || []).some((r) => String(r.purchaseId) === String(x.id)))
    return toast('هذه الفاتورة لها مرتجعات — احذف المرتجعات أولاً قبل تعديلها', 'error');
  openPurchase(x);
}

function deletePurchase(id) {
  if (!requireAction('purchases', 'delete')) return;
  const x = db.purchases.find((p) => p.id === id);
  if (!x) return;
  if ((db.purchaseReturns || []).some((r) => String(r.purchaseId) === String(x.id)))
    return toast('لا يمكن حذف فاتورة شراء لها مرتجعات — احذف المرتجعات أولاً', 'error');
  if (
    !confirm(
      `حذف فاتورة الشراء #${x.id}؟ ستُخصم الكمية من المخزن وتُلغى حركة الخزينة ورصيد المورد المرتبط بها.`,
    )
  )
    return;
  const p = db.products.find((v) => v.name === x.product);
  if (p) {
    const wh = String(x.warehouseId || db.warehouses[0].id);
    p.qty = Number(p.qty || 0) - (Number(x.qty) || 0);
    p.stock[wh] = (Number(p.stock?.[wh]) || 0) - (Number(x.qty) || 0);
  }
  const s = db.suppliers.find((v) => v.name === x.supplier);
  if (s) s.balance = Number(s.balance || 0) - ((Number(x.total) || 0) - (Number(x.paid) || 0));
  db.cash = db.cash.filter((c) => !String(c.title || '').startsWith(`فاتورة شراء #${x.id} `));
  db.purchases = db.purchases.filter((v) => v.id !== id);
  save();
  render();
  toast(`تم حذف فاتورة الشراء #${id}`);
}

const purchaseReturnedQty = (purchaseId) =>
  (db.purchaseReturns || [])
    .filter((r) => String(r.purchaseId) === String(purchaseId))
    .reduce((n, r) => n + (Number(r.qty) || 0), 0);

const purchaseReturnableQty = (p) => Math.max(0, (Number(p.qty) || 0) - purchaseReturnedQty(p.id));

const filteredPurchaseReturns = () =>
  (db.purchaseReturns || []).filter((r) => {
    if (
      !(
        (r.supplier || '') +
        ' ' +
        (r.id || '') +
        ' ' +
        (r.product || '') +
        ' ' +
        (r.purchaseId || '') +
        ' #' +
        (r.purchaseId || '')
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

function purchaseReturnsSection() {
  const all = [...(db.purchaseReturns || [])].sort(
    (a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0),
  );
  if (!all.length) return '';
  const items = filteredPurchaseReturns().sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0)),
    total = items.reduce((s, r) => s + (Number(r.total) || 0), 0),
    refund = items.reduce((s, r) => s + (Number(r.refund) || 0), 0),
    debt = total - refund;
  return `<div class="panel table-panel" style="margin-top:18px"><div class="panel-head"><div><div class="panel-title">مرتجعات المشتريات</div><div class="panel-sub">${fmt(items.length)} مرتجع${items.length !== all.length ? ` من ${fmt(all.length)}` : ''} • القيمة ${money(total)} • المسترد نقداً ${money(refund)} • خصم من أرصدة الموردين ${money(debt)}</div></div>${can('purchases', 'print') ? `<button class="ghost" onclick="printPurchaseReturnsStatement()" title="معاينة وطباعة بيان مرتجعات المشتريات كما في الجدول (حسب البحث والفترة)">⎙　طباعة البيان</button>` : ''}</div><div class="table-wrap"><table class="sales-table"><thead><tr><th>التاريخ</th><th>المرتجع</th><th>الفاتورة</th><th>المورد</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>القيمة</th><th>المسترد</th><th>الإجراءات</th></tr></thead><tbody>${items.map((r) => `<tr><td class="dim">${escapeHtml(r.date || '')}</td><td class="money">#${r.id}</td><td class="dim">#${escapeHtml(String(r.purchaseId ?? ''))}</td><td>${escapeHtml(r.supplier || '')}</td><td>${escapeHtml(r.product || '')}</td><td>${warehouseLabel(r.warehouseId)}</td><td>${fmt(r.qty)}</td><td class="money">${money(r.total)}</td><td>${money(r.refund)}</td><td><div class="row-actions">${can('purchases', 'print') ? `<button class="small-icon" type="button" title="طباعة إشعار المرتجع" aria-label="طباعة إشعار المرتجع" onclick="printPurchaseReturn('${escapeHtml(String(r.id))}')">⎙</button>` : ''}<button class="small-icon danger" type="button" title="حذف المرتجع" aria-label="حذف المرتجع" onclick="deletePurchaseReturn('${escapeHtml(String(r.id))}')" ${can('purchases', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`).join('') || '<tr><td colspan="10" class="empty">لا توجد مرتجعات مطابقة للبحث أو الفترة</td></tr>'}</tbody></table></div></div>`;
}

function openPurchaseReturn() {
  if (!requireAction('purchases', 'create')) return;
  const purchases = db.purchases
    .filter((p) => purchaseReturnableQty(p) > 0)
    .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!purchases.length) return toast('لا توجد فواتير شراء قابلة للإرجاع', 'error');
  modal(
    'تسجيل مرتجع مشتريات',
    'اختر فاتورة الشراء الأصلية والكمية المرتجعة. ستُخصم الكمية من المخزن ويُعدّل رصيد المورد والخزينة تلقائياً.',
    `<div class="form-grid"><div class="field full"><label>فاتورة الشراء الأصلية</label><select name="purchaseId" id="purchaseReturnSale" onchange="updatePurchaseReturnCalc()">${purchases.map((p) => `<option value="${p.id}">#${p.id} • ${escapeHtml(p.supplier || '')} • ${escapeHtml(p.product)} • متاح للإرجاع ${fmt(purchaseReturnableQty(p))}</option>`).join('')}</select></div>${field('الكمية المرتجعة', 'qty', 'أدخل الكمية', 'number', '', 'min="1" step="1" required oninput="updatePurchaseReturnCalc()"')}<div class="field full"><div class="collect-info" id="purchaseReturnInfo"></div></div></div>`,
    'حفظ المرتجع',
  );
  updatePurchaseReturnCalc();
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      purchase = db.purchases.find((p) => String(p.id) === String(f.get('purchaseId'))),
      qty = Math.floor(+f.get('qty') || 0);
    if (!purchase) return toast('اختر فاتورة الشراء الأصلية', 'error');
    const available = purchaseReturnableQty(purchase);
    if (!(qty > 0) || qty > available)
      return toast(
        available
          ? `أدخل كمية مرتجعة من 1 إلى ${fmt(available)}`
          : 'هذه الفاتورة تم إرجاعها بالكامل',
        'error',
      );
    const p = db.products.find((x) => x.name === purchase.product);
    if (!p) return toast('الصنف المرتجع غير موجود في المخزون', 'error');
    const wh = String(purchase.warehouseId || db.warehouses[0].id),
      onHand = warehouseQty(p, wh);
    if (qty > onHand) return toast(`الكمية غير متوفرة في المخزن — المتاح ${fmt(onHand)}`, 'error');
    const total = round2((Number(purchase.total || 0) * qty) / Number(purchase.qty || 1)),
      refund = round2((Number(purchase.paid || 0) * qty) / Number(purchase.qty || 1)),
      debtDrop = round2(total - refund),
      id = (db.purchaseReturns || []).reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1,
      ts = Date.now(),
      date = new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date()),
      supplier = purchase.supplier || '';
    if (!Array.isArray(db.purchaseReturns)) db.purchaseReturns = [];
    const sup = db.suppliers.find((s) => s.name === purchase.supplier);
    if (sup && debtDrop > Number(sup.balance || 0) + 0.01)
      return toast('رصيد المورد غير كافٍ لتسجيل قيمة المرتجع الآجل', 'error');
    p.qty = Number(p.qty || 0) - qty;
    p.stock = p.stock || {};
    p.stock[wh] = (Number(p.stock[wh]) || 0) - qty;
    if (sup) sup.balance = Number(sup.balance || 0) - debtDrop;
    if (refund >= 0.01)
      db.cash.unshift({
        id: Date.now(),
        vno: nextCashNo(),
        type: 'داخل',
        title: `مرتجع شراء #${id} • ${supplier}`,
        amount: refund,
        method: 'نقدي',
        date,
        ts,
      });
    db.purchaseReturns.unshift({
      id,
      purchaseId: purchase.id,
      supplier,
      product: purchase.product,
      qty,
      total,
      refund,
      type: 'مرتجع',
      warehouseId: Number(purchase.warehouseId || db.warehouses[0].id),
      date,
      ts,
    });
    save();
    closeModal();
    render();
    toast(
      `تم تسجيل مرتجع الشراء #${id} • خُصمت ${fmt(qty)} من المخزن${refund >= 0.01 ? ` • استرداد نقدي ${money(refund)}` : ''}`,
    );
    if (can('purchases', 'print')) printPurchaseReturn(id);
  };
}

function updatePurchaseReturnCalc() {
  const form = document.getElementById('modalForm');
  if (!form) return;
  const purchase = db.purchases.find(
      (p) => String(p.id) === String(document.getElementById('purchaseReturnSale')?.value),
    ),
    info = document.getElementById('purchaseReturnInfo');
  if (!purchase || !info) return;
  const qtyInput = form.querySelector('[name="qty"]'),
    available = purchaseReturnableQty(purchase),
    p = db.products.find((x) => x.name === purchase.product),
    wh = String(purchase.warehouseId || db.warehouses[0].id),
    onHand = p ? warehouseQty(p, wh) : 0;
  const q = Math.floor(+qtyInput?.value || 0),
    sup = db.suppliers.find((s) => s.name === purchase.supplier);
  let total = 0,
    refund = 0;
  if (q > 0 && q <= available) {
    total = round2((Number(purchase.total || 0) * q) / Number(purchase.qty || 1));
    refund = round2((Number(purchase.paid || 0) * q) / Number(purchase.qty || 1));
  }
  const debtDrop = round2(total - refund),
    warn =
      q > available
        ? 'الكمية أكبر من المتاح للإرجاع'
        : q > onHand
          ? `الكمية أكبر من المتوفر في المخزن (المتاح ${fmt(onHand)})`
          : '';
  info.innerHTML = `<div class="ci-line"><span>المورد</span><b>${escapeHtml(purchase.supplier || '')}</b></div><div class="ci-line"><span>الصنف / المخزن</span><b>${escapeHtml(purchase.product)} • ${warehouseLabel(purchase.warehouseId || db.warehouses[0]?.id)}</b></div><div class="ci-line"><span>الكمية المتاحة للإرجاع</span><b>${fmt(available)} من ${fmt(purchase.qty)}</b></div><div class="ci-line"><span>المتوفر في المخزن</span><b>${fmt(onHand)}</b></div>${warn ? `<div class="ci-empty" style="color:#b3453f">${warn}</div>` : q > 0 ? `<div class="ci-line"><span>قيمة المرتجع</span><b>${money(total)}</b></div><div class="ci-line"><span>يُسترد نقداً إلى الخزينة</span><b>${money(refund)}</b></div><div class="ci-line"><span>يُخصم من رصيد المورد</span><b>${money(debtDrop)}</b></div>${sup ? `<div class="ci-line"><span>رصيد المورد بعد المرتجع</span><b>${money(Number(sup.balance || 0) - debtDrop)}</b></div>` : ''}` : `<div class="ci-empty">أدخل الكمية لعرض قيمة المرتجع والمبلغ المسترد.</div>`}`;
}

function deletePurchaseReturn(id) {
  if (!requireAction('purchases', 'delete')) return;
  const r = (db.purchaseReturns || []).find((x) => String(x.id) === String(id));
  if (!r) return;
  if (
    !confirm(
      `حذف مرتجع الشراء #${r.id}؟ ستُعاد الكمية إلى المخزن ويُلغى الاسترداد النقدي ويُعاد رصيد المورد.`,
    )
  )
    return;
  const p = db.products.find((x) => x.name === r.product);
  if (p) {
    const wh = String(r.warehouseId || db.warehouses[0].id);
    p.qty = Number(p.qty || 0) + Number(r.qty || 0);
    p.stock = p.stock || {};
    p.stock[wh] = (Number(p.stock[wh]) || 0) + Number(r.qty || 0);
  }
  const sup = db.suppliers.find((s) => s.name === r.supplier);
  if (sup)
    sup.balance = Number(sup.balance || 0) + ((Number(r.total) || 0) - (Number(r.refund) || 0));
  db.cash = db.cash.filter((c) => !String(c.title || '').startsWith(`مرتجع شراء #${r.id} • `));
  db.purchaseReturns = db.purchaseReturns.filter((x) => String(x.id) !== String(id));
  save();
  render();
  toast(`تم حذف مرتجع الشراء #${r.id}`);
}

function purchaseReturnSheet(r) {
  const store = db.settings?.store || 'مَدار',
    purchase = db.purchases.find((p) => String(p.id) === String(r.purchaseId)),
    debtDrop = Math.max(0, (Number(r.total) || 0) - (Number(r.refund) || 0));
  return `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>إشعار مرتجع مشتريات</h1><span>رقم المرتجع #${r.id} • ${escapeHtml(r.date || '')}</span></div></div><div class="meta"><div><label>المورد</label><b>${escapeHtml(r.supplier || '')}</b></div><div><label>الفاتورة الأصلية</label><b>#${escapeHtml(String(r.purchaseId ?? ''))}${purchase ? ` • ${escapeHtml(purchase.date || '')}` : ''}</b></div><div><label>المخزن</label><b>${warehouseLabel(r.warehouseId)}</b></div></div><table><thead><tr><th style="width:26px">#</th><th>الصنف</th><th style="width:76px">الكمية المرتجعة</th><th>قيمة المرتجع</th><th>المسترد نقداً</th><th>خصم من رصيد المورد</th></tr></thead><tbody><tr><td>1</td><td class="name">${escapeHtml(r.product || '')}</td><td class="num">${fmt(r.qty)}</td><td class="num strong">${money(r.total)}</td><td class="num">${money(r.refund)}</td><td class="num">${money(debtDrop)}</td></tr></tbody></table><div class="summary"><div><span>إجمالي قيمة المرتجع</span><b>${money(r.total)}</b></div><div><span>المسترد نقداً</span><b>${money(r.refund)}</b></div><div><span>المخصوم من رصيد المورد</span><b>${money(debtDrop)}</b></div><div><span>الفاتورة الأصلية</span><b>#${escapeHtml(String(r.purchaseId ?? ''))}</b></div></div><div class="foot"><div class="sign">توقيع المورد</div><div class="sign">توقيع أمين المخزن</div></div><div class="print-note">شكراً لتعاملكم مع ${escapeHtml(store)} • ${escapeHtml(r.date || '')}</div></div>`;
}

function printPurchaseReturn(id) {
  if (!requireAction('purchases', 'print')) return;
  const r = (db.purchaseReturns || []).find((x) => String(x.id) === String(id));
  if (!r) return toast('المرتجع غير موجود', 'error');
  showPrintPreview(
    'معاينة إشعار مرتجع المشتريات',
    `مرتجع شراء #${r.id} • ${escapeHtml(r.supplier || '')} • ${money(r.total)}`,
    purchaseReturnSheet(r),
    true,
  );
}

function printPurchaseReturnsStatement() {
  if (!requireAction('purchases', 'print')) return;
  const items = filteredPurchaseReturns().sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  if (!items.length) return toast('لا توجد مرتجعات مشتريات مطابقة للطباعة', 'error');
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
            `<tr><td>${escapeHtml(r.date || '')}</td><td class="num">#${r.id}</td><td class="num">#${escapeHtml(String(r.purchaseId ?? ''))}</td><td>${escapeHtml(r.supplier || '')}</td><td class="name">${escapeHtml(r.product || '')}</td><td>${warehouseLabel(r.warehouseId)}</td><td class="num">${fmt(r.qty)}</td><td class="num strong">${money(r.total)}</td><td class="num">${money(r.refund)}</td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="9" class="empty">لا توجد مرتجعات مطابقة للفلاتر الحالية</td></tr>',
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان مرتجعات المشتريات</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد المرتجعات</label><b>${fmt(items.length)}</b></div><div><label>الفترة / البحث</label><b>${escapeHtml((query ? 'بحث: ' + query + ' — ' : '') + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد المرتجعات</span><b>${fmt(items.length)}</b></div><div><span>إجمالي قيمة المرتجعات</span><b>${money(total)}</b></div><div><span>المسترد نقداً</span><b>${money(refund)}</b></div><div><span>خصم من أرصدة الموردين</span><b>${money(debt)}</b></div></div><table><thead><tr><th>التاريخ</th><th>المرتجع</th><th>الفاتورة</th><th>المورد</th><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>القيمة</th><th>المسترد</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="6" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td style="background:#f0f4f1"></td><td class="num strong" style="background:#f0f4f1">${money(total)}</td><td class="num strong" style="background:#f0f4f1">${money(refund)}</td></tr></tfoot></table><div class="foot"><div class="sign">توقيع المحاسب</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}${escapeHtml(searchLabel)}</div></div>`;
  showPrintPreview(
    'معاينة بيان مرتجعات المشتريات',
    `${items.length === 1 ? 'مرتجع واحد' : fmt(items.length) + ' مرتجع'} • إجمالي ${money(total)} • مسترد ${money(refund)}`,
    sheet,
  );
}

function updatePurchaseCalc() {
  const f = document.getElementById('modalForm');
  if (!f) return;
  const d = new FormData(f),
    q = +d.get('qty') || 0,
    p = +d.get('price') || 0,
    prod = db.products.find((x) => String(x.id) === String(d.get('product'))),
    priceEl = f.querySelector('[name="price"]');
  if (priceEl)
    priceEl.placeholder = prod ? 'سعر الشراء (آخر سعر ' + fmt(prod.buy) + ')' : 'أدخل السعر';
  const t = document.getElementById('purchaseTotal'),
    qEl = document.getElementById('purchaseQty');
  if (t) t.textContent = q > 0 && p > 0 ? money(q * p) : '—';
  if (qEl) qEl.textContent = q > 0 ? fmt(q) : '—';
}

function matchPurchaseCode() {
  const f = document.getElementById('modalForm');
  if (!f) return;
  const codeInput = document.getElementById('purchaseProductCode'),
    sel = document.getElementById('purchaseProduct');
  if (!codeInput || !sel) return;
  const code = codeInput.value.trim().toLowerCase(),
    p = code
      ? db.products.find(
          (x) =>
            String(x.code || '')
              .trim()
              .toLowerCase() === code,
        )
      : null;
  sel.value = p ? String(p.id) : '';
  updatePurchaseCalc();
}

function syncPurchaseCode() {
  const f = document.getElementById('modalForm');
  if (!f) return;
  const codeInput = document.getElementById('purchaseProductCode'),
    sel = document.getElementById('purchaseProduct');
  if (!codeInput || !sel) return;
  const p = db.products.find((x) => String(x.id) === String(sel.value));
  if (p) codeInput.value = p.code || '';
}
