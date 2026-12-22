/*
 * Madar — Warehouses, stock helpers, products page, product export/import.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

const mainWarehouseId = () => String(db?.warehouses?.[0]?.id ?? 1);

const activeWarehouse = () =>
  db?.warehouses?.find((w) => String(w.id) === String(activeWarehouseId)) ||
  db?.warehouses?.[0] ||
  null;

const warehouseQty = (p, wid = activeWarehouseId) => {
  const key = String(wid ?? mainWarehouseId()),
    stock = p?.stock;
  if (stock && Object.prototype.hasOwnProperty.call(stock, key)) return Number(stock[key]) || 0;
  return key === mainWarehouseId() && (!stock || !Object.keys(stock).length)
    ? Number(p?.qty) || 0
    : 0;
};

const lowFor = (wid) => db.products.filter((p) => warehouseQty(p, wid) <= p.min);

const stockValueFor = (wid) => db.products.reduce((s, p) => s + warehouseQty(p, wid) * p.buy, 0);

const warehouseLabel = (id) =>
  escapeHtml(
    db?.warehouses?.find((w) => String(w.id) === String(id))?.name ||
      db?.warehouses?.[0]?.name ||
      'المخزن الرئيسي',
  );

function ensureWarehouseSelection() {
  if (!db) return;
  if (!Array.isArray(db.warehouses) || !db.warehouses.length)
    db.warehouses = [{ id: 1, name: 'المخزن الرئيسي', location: '', phone: '', note: '' }];
  let saved = null;
  try {
    saved = localStorage.getItem('madar_warehouse');
  } catch {}
  if (!db.warehouses.some((w) => String(w.id) === String(activeWarehouseId)))
    activeWarehouseId = db.warehouses.some((w) => String(w.id) === String(saved))
      ? saved
      : db.warehouses[0].id;
  try {
    localStorage.setItem('madar_warehouse', String(activeWarehouseId));
  } catch {}
}

function setWarehouse(value) {
  if (!can('products', 'view') || !db?.warehouses?.some((w) => String(w.id) === String(value)))
    return;
  activeWarehouseId = value;
  try {
    localStorage.setItem('madar_warehouse', String(value));
  } catch {}
  render();
}

const low = () => db.products.filter((p) => p.qty <= p.min);

const totalStock = () => db.products.reduce((s, p) => s + p.qty * p.buy, 0);

function tableShell(toolbar, body) {
  return `<div class="panel table-panel">${toolbar}<div class="table-wrap">${body}</div></div>`;
}

function productTable(items) {
  return `<table><thead><tr><th>الكود</th><th>الصنف</th><th>التصنيف</th><th>سعر الشراء</th><th>سعر البيع</th><th>كمية المخزن</th><th>إجمالي القيمة</th><th>حالة المخزون</th><th>الإجراءات</th></tr></thead><tbody>${
    items
      .map((p) => {
        const qty = warehouseQty(p);
        return `<tr><td class="money">${escapeHtml(p.code)}</td><td><div class="product-cell"><div class="product-thumb">${p.category === 'إطارات' ? '◉' : p.category === 'بطاريات' ? '▰' : '⚙'}</div><div><div class="product-name">${escapeHtml(p.name)}</div></div></div></td><td>${escapeHtml(p.category)}</td><td>${money(p.buy)}</td><td class="money">${money(p.sell)}</td><td>${fmt(qty)} ${escapeHtml(p.unit)}</td><td><div class="money">${money(qty * p.buy)}</div><div class="dim" style="font-size:9px;margin-top:2px">بيع ${money(qty * p.sell)}</div></td><td><span class="badge ${qty === 0 ? 'danger' : qty <= p.min ? 'warn' : 'good'}">${qty === 0 ? 'نفد بالمخزن' : qty <= p.min ? 'إعادة طلب' : 'متوفر'}</span></td><td><div class="row-actions"><button class="small-icon edit" type="button" title="تعديل الصنف" aria-label="تعديل الصنف" onclick="editProduct(${p.id})" ${can('products', 'edit') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="small-icon danger" type="button" title="حذف الصنف" aria-label="حذف الصنف" onclick="deleteProduct(${p.id})" ${can('products', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`;
      })
      .join('') || '<tr><td colspan="9" class="empty">لا توجد أصناف مطابقة</td></tr>'
  }</tbody></table>`;
}

const filteredProducts = () =>
  db.products.filter(
    (p) =>
      (filter === 'all' || (filter === 'low' ? warehouseQty(p) <= p.min : p.category === filter)) &&
      (p.name + ' ' + p.code + ' ' + p.category).includes(query),
  );

function productsPage() {
  const items = filteredProducts();
  return `${header('إدارة الأصناف', 'المخزون والأصناف', 'تابع أرصدة الأصناف وأسعار الشراء والبيع وحدود إعادة الطلب.', `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center"><label class="filter-select" style="display:inline-flex;align-items:center;gap:7px;cursor:pointer">المخزن المحدد <select style="border:0;background:transparent;font:inherit;color:inherit;outline:none;cursor:pointer" onchange="setWarehouse(this.value)" aria-label="المخزن المحدد">${db.warehouses.map((w) => `<option value="${w.id}" ${String(w.id) === String(activeWarehouseId) ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}</select></label>${can('products', 'edit') ? `<button class="ghost" onclick="openWarehouse(${activeWarehouse()?.id ?? ''})" title="تعديل بيانات المخزن المحدد">✎</button>` : ''}${can('products', 'create') ? `<button class="ghost" onclick="openWarehouse()">＋　إضافة مخزن</button><button class="ghost" onclick="downloadProductsTemplate()" title="تنزيل نموذج Excel لإضافة الأصناف إلى المخزن المحدد">↓　نموذج استيراد الأصناف</button><label class="ghost" title="استيراد الأصناف ورصيدها إلى المخزن المحدد" style="display:inline-flex;align-items:center;cursor:pointer">↑　استيراد إلى المخزن المحدد<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onchange="importProducts(event)"></label>` : ''}${can('products', 'create') ? `<button class="primary" onclick="openProduct()">＋　إضافة صنف</button>` : ''}</div>`)}<section class="stats"><div class="stat"><div class="stat-head">إجمالي الأصناف <span class="stat-icon">◈</span></div><div class="stat-number">${fmt(db.products.length)}</div><div class="stat-foot">صنف في قاعدة البيانات</div></div><div class="stat"><div class="stat-head">قيمة المخزون <span class="stat-icon">▣</span></div><div class="stat-number">${fmt(stockValueFor(activeWarehouseId))}</div><div class="stat-foot">جنيه مصري • ${escapeHtml(activeWarehouse()?.name || 'المخزن الرئيسي')}</div></div><div class="stat"><div class="stat-head">تحتاج إعادة طلب <span class="stat-icon" style="color:#bc782b">⚠</span></div><div class="stat-number">${fmt(lowFor(activeWarehouseId).length)}</div><div class="stat-foot">أصناف دون الحد الأدنى في المخزن المحدد</div></div><div class="stat"><div class="stat-head">المخازن <span class="stat-icon">▤</span></div><div class="stat-number">${fmt(db.warehouses.length)}</div><div class="stat-foot">مخزن مسجل في النظام</div></div></section>${tableShell(`<div class="table-toolbar"><div class="toolbar-right"><select class="filter-select" onchange="setWarehouse(this.value)" title="بحث حسب المخزن" aria-label="بحث حسب المخزن" style="min-width:150px">${db.warehouses.map((w) => `<option value="${w.id}" ${String(w.id) === String(activeWarehouseId) ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}</select><input class="search" placeholder="ابحث باسم الصنف أو الكود..." value="${escapeHtml(query)}" oninput="query=this.value;refreshTable()"><select class="filter-select" onchange="filter=this.value;render()"><option value="all">كل التصنيفات</option>${[...new Set(db.products.map((p) => p.category))].map((c) => `<option value="${escapeHtml(c)}" ${filter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}<option value="low" ${filter === 'low' ? 'selected' : ''}>تحتاج إعادة طلب</option></select></div><div class="toolbar-left">${can('products', 'print') ? `<button class="ghost" onclick="printProducts()" title="طباعة بيان الأصناف أو حفظه PDF">⎙　طباعة البيان</button><button class="ghost" onclick="exportProducts()" title="تصدير الأصناف إلى Excel أو PDF">↓　تصدير</button>` : ''}</div></div>`, productTable(items))}`;
}

function downloadProductsTemplate() {
  const wh = activeWarehouse()?.name || 'المخزن الرئيسي',
    sheet =
      ('أصناف ' + wh)
        .replace(/[\\/:*?[\]]/g, ' ')
        .trim()
        .slice(0, 31) || 'الأصناف';
  downloadSheetTemplate('madar-products-template.xlsx', sheet, [
    'اسم الصنف',
    'الكود',
    'التصنيف',
    'سعر الشراء',
    'سعر البيع',
    'الرصيد',
    'حد إعادة الطلب',
    'الوحدة',
  ]);
  toast(`تم تنزيل نموذج أصناف ${wh}`);
}

function exportProductsExcel() {
  if (!requireAction('products', 'print')) return;
  const items = filteredProducts(),
    wh = activeWarehouse()?.name || 'المخزن الرئيسي',
    safe = wh.replace(/[\\/:*?[\]]/g, ' ').trim() || 'المخزن',
    sheet =
      ('أصناف ' + wh)
        .replace(/[\\/:*?[\]]/g, ' ')
        .trim()
        .slice(0, 31) || 'الأصناف';
  downloadSheetTemplate(
    `madar-products-${safe.slice(0, 60)}.xlsx`,
    sheet,
    [
      'اسم الصنف',
      'الكود',
      'التصنيف',
      'سعر الشراء',
      'سعر البيع',
      'الكمية في المخزن',
      'حد إعادة الطلب',
      'الوحدة',
      'قيمة المخزون',
    ],
    items.map((p) => {
      const q = warehouseQty(p);
      return [p.name, p.code, p.category, p.buy, p.sell, q, p.min, p.unit, q * p.buy];
    }),
  );
  toast(`تم تصدير ${items.length} صنف من ${wh} إلى Excel`);
}

function exportProducts() {
  if (!requireAction('products', 'print')) return;
  const count = filteredProducts().length,
    wh = activeWarehouse()?.name || 'المخزن الرئيسي';
  modal(
    'تصدير بيانات الأصناف',
    `اختر صيغة التصدير. سيتم تصدير ${count} صنف من مخزن ${escapeHtml(wh)} حسب الفلاتر الحالية.`,
    `<div style="display:grid;gap:10px"><button type="button" class="ghost" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:13px 16px" onclick="closeModal();exportProductsExcel()"><strong>▦　ملف Excel (.xlsx)</strong><span style="font-size:11px;color:#7d8982;font-weight:400">بيانات الأصناف والأرصدة والأسعار جاهزة للتعديل</span></button><button type="button" class="ghost" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:13px 16px" onclick="closeModal();printProducts()"><strong>⎙　ملف PDF</strong><span style="font-size:11px;color:#7d8982;font-weight:400">بيان منسّق للطباعة أو الحفظ بصيغة PDF</span></button></div>`,
    'إغلاق',
  );
  const form = document.getElementById('modalForm');
  form && (form.querySelector('button[type="submit"]').type = 'button');
}

function printProducts() {
  if (!requireAction('products', 'print')) return;
  const items = filteredProducts(),
    wh = activeWarehouse()?.name || 'المخزن الرئيسي',
    store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    totalQty = items.reduce((s, p) => s + warehouseQty(p), 0),
    buyValue = items.reduce((s, p) => s + warehouseQty(p) * p.buy, 0),
    sellValue = items.reduce((s, p) => s + warehouseQty(p) * p.sell, 0),
    filterLabel =
      filter === 'all' ? 'كل التصنيفات' : filter === 'low' ? 'أصناف تحت حد إعادة الطلب' : filter,
    searchLabel = query ? ` • بحث: ${query}` : '';
  const rows =
    items
      .map((p, i) => {
        const q = warehouseQty(p);
        return `<tr><td>${i + 1}</td><td class="name">${escapeHtml(p.name)}<span class="code">${escapeHtml(p.code)}</span></td><td>${escapeHtml(p.category)}</td><td class="num">${fmt(q)}</td><td>${escapeHtml(p.unit || 'قطعة')}</td><td class="num">${money(p.buy)}</td><td class="num">${money(p.sell)}</td><td class="num strong">${money(q * p.buy)}</td></tr>`;
      })
      .join('') ||
    '<tr><td colspan="8" class="empty">لا توجد أصناف مطابقة للفلاتر الحالية</td></tr>';
  const sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان أصناف المخزون</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>المخزن</label><b>${escapeHtml(wh)}</b></div><div><label>التصنيف / الفلتر</label><b>${escapeHtml(filterLabel + searchLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد الأصناف</span><b>${fmt(items.length)}</b></div><div><span>إجمالي الكميات</span><b>${fmt(totalQty)}</b></div><div><span>قيمة المخزون (شراء)</span><b>${money(buyValue)}</b></div><div><span>قيمة البيع المتوقعة</span><b>${money(sellValue)}</b></div></div><table><thead><tr><th style="width:26px">#</th><th>الصنف</th><th>التصنيف</th><th style="width:52px">الكمية</th><th>الوحدة</th><th>سعر الشراء</th><th>سعر البيع</th><th>إجمالي القيمة</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="3" style="font-weight:700;background:#f0f4f1">الإجمالي</td><td style="background:#f0f4f1"></td><td style="background:#f0f4f1"></td><td style="background:#f0f4f1"></td><td style="background:#f0f4f1"></td><td class="num strong" style="background:#f0f4f1">${money(buyValue)}</td></tr></tfoot></table><div class="foot"><div class="sign">توقيع أمين المخزن</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}</div></div>`;
  document.getElementById('printPreview')?.remove();
  const el = document.createElement('div');
  el.id = 'printPreview';
  el.innerHTML =
    `<div class="preview-bar"><div><strong>معاينة بيان الأصناف</strong><span>${fmt(items.length)} صنف • ${escapeHtml(wh)} • ${escapeHtml(filterLabel + searchLabel)}</span></div><div class="preview-actions"><button type="button" onclick="window.print()">⎙　طباعة / حفظ PDF</button><button type="button" class="alt" onclick="closePrintPreview()">إغلاق</button></div></div>` +
    sheet;
  document.body.append(el);
  document.body.style.overflow = 'hidden';
}

async function importProducts(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!requireAction('products', 'create')) return;
  const wid = String(activeWarehouseId),
    warehouseName = activeWarehouse()?.name || 'المخزن الرئيسي';
  try {
    if (file.size > 15 * 1024 * 1024) throw Error('الحد الأقصى لحجم الملف 15 ميغابايت');
    let rows;
    if (/\.xlsx$/i.test(file.name)) rows = await readXlsxRows(file);
    else if (/\.csv$/i.test(file.name) || file.type === 'text/csv')
      rows = MadarCsv.parseContactsCsv((await file.text()).replace(/^\uFEFF/, ''));
    else throw Error('اختر ملف Excel بصيغة .xlsx أو ملف CSV');
    if (rows.length < 2) throw Error('الملف لا يحتوي على صفوف بيانات');
    const normalizeHeader = (v) => String(v).trim().toLowerCase().replace(/[أإآ]/g, 'ا'),
      headers = rows[0].map(normalizeHeader),
      col = (names) => headers.findIndex((h) => names.map(normalizeHeader).includes(h));
    const c = {
      name: col(['اسم الصنف', 'الصنف', 'الاسم', 'name', 'product']),
      code: col(['الكود', 'كود الصنف', 'باركود', 'code', 'sku']),
      category: col(['التصنيف', 'الفئة', 'category']),
      buy: col(['سعر الشراء', 'تكلفة الشراء', 'buy', 'cost']),
      sell: col(['سعر البيع', 'sell', 'price']),
      qty: col([
        'الرصيد',
        'الكمية',
        'الرصيد الافتتاحي',
        'الكمية الحالية',
        'qty',
        'quantity',
        'stock',
      ]),
      min: col(['حد إعادة الطلب', 'الحد الأدنى', 'min']),
      unit: col(['الوحدة', 'وحدة القياس', 'unit']),
    };
    if (c.name < 0 || c.code < 0 || c.qty < 0)
      throw Error('يجب توفر أعمدة: اسم الصنف، الكود، الرصيد');
    const number = (v, def = 0) => {
      const s = String(v ?? '')
        .trim()
        .replace(/[٬,]/g, '')
        .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace('٫', '.');
      return s === '' ? def : Number(s);
    };
    const known = new Set(
      db.products.flatMap((p) => [
        String(p.code || '')
          .trim()
          .toLowerCase(),
        'name:' +
          String(p.name || '')
            .trim()
            .toLowerCase(),
      ]),
    );
    const incoming = new Set(),
      staged = [];
    let skipped = 0;
    for (const row of rows.slice(1)) {
      const name = String(row[c.name] ?? '').trim(),
        code = String(row[c.code] ?? '').trim(),
        category = String(row[c.category] ?? '').trim() || 'عام',
        unit = String(row[c.unit] ?? '').trim() || 'قطعة',
        qty = number(row[c.qty], NaN),
        buy = number(c.buy < 0 ? '' : row[c.buy]),
        sell = number(c.sell < 0 ? '' : row[c.sell]),
        min = number(c.min < 0 ? '' : row[c.min]);
      const key = code.toLowerCase(),
        nameKey = 'name:' + name.toLowerCase();
      if (
        !name ||
        name.length > 180 ||
        !code ||
        code.length > 80 ||
        !Number.isFinite(qty) ||
        qty < 0 ||
        !Number.isFinite(buy) ||
        buy < 0 ||
        !Number.isFinite(sell) ||
        sell < 0 ||
        !Number.isFinite(min) ||
        min < 0 ||
        unit.length > 40 ||
        category.length > 80 ||
        known.has(key) ||
        known.has(nameKey) ||
        incoming.has(key) ||
        incoming.has(nameKey)
      ) {
        skipped++;
        continue;
      }
      incoming.add(key);
      incoming.add(nameKey);
      staged.push({
        id: Date.now() + staged.length,
        name,
        code,
        category,
        buy,
        sell,
        qty,
        min,
        unit,
        stock: { [wid]: qty },
      });
    }
    if (!staged.length)
      throw Error(`لم يتم العثور على أصناف جديدة صالحة (تم تجاوز ${skipped} صف مكرر أو غير صالح)`);
    await saveQueue;
    const snapshot = JSON.parse(JSON.stringify(db));
    snapshot.products.unshift(...staged);
    snapshot.version = serverVersion;
    const result = await api('/api/state', {
      method: 'PUT',
      body: JSON.stringify({ state: snapshot }),
    });
    serverVersion = result.version;
    db.products = snapshot.products;
    db.version = result.version;
    render();
    toast(
      `تم استيراد ${staged.length} صنف إلى ${warehouseName}${skipped ? `، وتجاوز ${skipped} صف مكرر أو غير صالح` : ''}`,
    );
  } catch (err) {
    try {
      await loadState();
      render();
    } catch {}
    toast(err.message || 'تعذر استيراد ملف الأصناف', 'error');
  } finally {
    event.target.value = '';
  }
}

function openProduct(item = null) {
  if (!requireAction('products', item ? 'edit' : 'create')) return;
  const wid = String(activeWarehouseId),
    whName = activeWarehouse()?.name || 'المخزن الرئيسي';
  modal(
    item ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد',
    `أدخل بيانات الصنف وأسعار الشراء والبيع وحد إعادة الطلب. الكمية تُسجَّل في مخزن ${escapeHtml(whName)}.`,
    `<div class="form-grid"><div class="field full"><label>اسم الصنف</label><input name="name" required value="${escapeHtml(item?.name || '')}" placeholder="مثال: إطار بريدجستون 205/55 R16"></div>${field('كود الصنف', 'code', 'TY-205-16', 'text', item?.code || '')}${field('التصنيف', 'category', 'مثال: إطارات', 'text', item?.category || '')}${field('سعر الشراء', 'buy', '0', 'number', item?.buy || '', 'min="0" required')}${field('سعر البيع', 'sell', '0', 'number', item?.sell || '', 'min="0" required')}${item ? `<div class="field"><label>الكمية في ${escapeHtml(whName)}</label><input type="number" value="${warehouseQty(item)}" disabled title="تُعدَّل الكميات من خلال فواتير الشراء والبيع أو استيراد الأرصدة"></div>` : field('الكمية الحالية', 'qty', '0', 'number', '', 'min="0" required')}${field('حد إعادة الطلب', 'min', '5', 'number', item?.min ?? 5, 'min="0" required')}${field('وحدة القياس', 'unit', 'قطعة', 'text', item?.unit || 'قطعة')}</div>`,
    item ? 'حفظ التعديلات' : 'إضافة الصنف',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    d.buy = +d.buy;
    d.sell = +d.sell;
    d.min = +d.min;
    if (item) {
      Object.assign(item, d);
    } else {
      d.qty = +d.qty;
      db.products.unshift({ id: Date.now(), ...d, stock: { [wid]: d.qty } });
    }
    save();
    closeModal();
    render();
    toast(item ? 'تم تعديل بيانات الصنف' : `تمت إضافة الصنف إلى ${whName}`);
  };
}

function openWarehouse(id = null) {
  const item =
    id == null || id === '' ? null : db.warehouses.find((w) => String(w.id) === String(id));
  if (!requireAction('products', item ? 'edit' : 'create')) return;
  modal(
    item ? 'تعديل بيانات المخزن' : 'إضافة مخزن جديد',
    'أدخل اسم المخزن وبياناته، ثم اختره من صفحة المخزون لعرض أرصدته.',
    `<div class="form-grid">${field('اسم المخزن', 'name', 'مثال: مخزن الفرع الثاني', 'text', item?.name || '', 'required')}${field('الموقع / الفرع', 'location', 'مثال: شارع التحرير', 'text', item?.location || '')}${field('رقم الهاتف', 'phone', '01xxxxxxxxx', 'tel', item?.phone || '')}<div class="field full"><label>ملاحظات</label><input name="note" value="${escapeHtml(item?.note || '')}" placeholder="تفاصيل إضافية عن المخزن"></div></div>`,
    item ? 'حفظ التعديلات' : 'إضافة المخزن',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target)),
      name = String(d.name || '').trim();
    if (!name) return toast('اسم المخزن مطلوب', 'error');
    if (
      db.warehouses.some(
        (w) =>
          String(w.id) !== String(item?.id) && w.name.trim().toLowerCase() === name.toLowerCase(),
      )
    )
      return toast('يوجد مخزن آخر بهذا الاسم', 'error');
    const payload = {
      name,
      location: String(d.location || '').trim(),
      phone: String(d.phone || '').trim(),
      note: String(d.note || '').trim(),
    };
    if (item) Object.assign(item, payload);
    else {
      const wid = Date.now();
      db.warehouses.push({ id: wid, ...payload });
      activeWarehouseId = wid;
      try {
        localStorage.setItem('madar_warehouse', String(wid));
      } catch {}
    }
    save();
    closeModal();
    render();
    toast(item ? 'تم تحديث بيانات المخزن' : `تمت إضافة المخزن ${payload.name}`);
  };
}

function editProduct(id) {
  openProduct(db.products.find((p) => p.id === id));
}

function deleteProduct(id) {
  if (!requireAction('products', 'delete')) return;
  if (confirm('هل تريد حذف هذا الصنف؟')) {
    db.products = db.products.filter((p) => p.id !== id);
    save();
    render();
    toast('تم حذف الصنف');
  }
}
