/*
 * Madar — Customers, suppliers, and their statements/imports.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function downloadContactsTemplate() {
  downloadSheetTemplate('madar-contacts-template.xlsx', 'جهات الاتصال', [
    'الاسم',
    'النوع',
    'رقم الهاتف',
    'الرصيد الافتتاحي',
  ]);
}

async function importContacts(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!requireAction('contacts', 'create')) return;
  try {
    if (file.size > 15 * 1024 * 1024) throw Error('الحد الأقصى لحجم الملف 15 ميغابايت');
    let rows;
    if (/\.xlsx$/i.test(file.name)) rows = await readXlsxRows(file);
    else if (/\.csv$/i.test(file.name) || file.type === 'text/csv')
      rows = MadarCsv.parseContactsCsv((await file.text()).replace(/^\uFEFF/, ''));
    else throw Error('اختر ملف Excel بصيغة .xlsx أو ملف CSV');
    if (rows.length < 2) throw Error('الملف لا يحتوي على صفوف بيانات');
    const normalizeHeader = (v) => String(v).trim().toLowerCase().replace(/[أإآ]/g, 'ا'),
      headers = rows[0].map(normalizeHeader);
    const findHeader = (names) => headers.findIndex((h) => names.map(normalizeHeader).includes(h));
    const nameCol = findHeader([
      'الاسم',
      'اسم العميل',
      'اسم المورد',
      'name',
      'customer',
      'supplier',
    ]);
    const typeCol = findHeader(['النوع', 'type', 'نوع الجهة']);
    const phoneCol = findHeader(['رقم الهاتف', 'الهاتف', 'هاتف', 'phone', 'mobile']);
    const balanceCol = findHeader(['الرصيد الافتتاحي', 'الرصيد', 'balance', 'opening balance']);
    if (nameCol < 0 || phoneCol < 0)
      throw Error('يجب أن يحتوي الصف الأول على عمودَي الاسم ورقم الهاتف');
    const forced = document.getElementById('contactsImportType')?.value || 'auto';
    const staged = { customers: [], suppliers: [] },
      seen = new Set([
        ...db.customers.map((x) => 'عميل:' + x.name.trim().toLowerCase()),
        ...db.suppliers.map((x) => 'مورد:' + x.name.trim().toLowerCase()),
      ]);
    let skipped = 0;
    for (const row of rows.slice(1)) {
      const name = String(row[nameCol] ?? '').trim(),
        phone = String(row[phoneCol] ?? '').trim(),
        type = forced === 'auto' ? String(row[typeCol] ?? '').trim() : forced,
        rawBalance = String(row[balanceCol] ?? '0')
          .trim()
          .replace(/[٬,]/g, '')
          .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
          .replace('٫', '.');
      const balance = rawBalance === '' ? 0 : Number(rawBalance);
      if (
        !name ||
        name.length > 180 ||
        !phone ||
        phone.length > 60 ||
        !['عميل', 'مورد'].includes(type) ||
        !Number.isFinite(balance) ||
        balance < 0
      ) {
        skipped++;
        continue;
      }
      const key = type + ':' + name.toLowerCase();
      if (seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      staged[type === 'عميل' ? 'customers' : 'suppliers'].push({
        id: Date.now() + staged.customers.length + staged.suppliers.length,
        name,
        phone,
        balance,
        type,
        ts: Date.now(),
      });
    }
    const count = staged.customers.length + staged.suppliers.length;
    if (!count) throw Error(`لم يتم العثور على صفوف صالحة للإضافة (تم تجاوز ${skipped} صف)`);
    db.customers.unshift(...staged.customers);
    db.suppliers.unshift(...staged.suppliers);
    const ids = new Set([...staged.customers, ...staged.suppliers].map((x) => String(x.id)));
    await saveQueue;
    const snapshot = JSON.parse(JSON.stringify(db));
    snapshot.version = serverVersion;
    const result = await api('/api/state', {
      method: 'PUT',
      body: JSON.stringify({ state: snapshot }),
    });
    serverVersion = result.version;
    db.version = result.version;
    if ([...db.customers, ...db.suppliers].filter((x) => ids.has(String(x.id))).length !== count)
      throw Error('لم يتم حفظ جميع الجهات؛ أعد تحميل الصفحة وتحقق من البيانات');
    render();
    toast(`تم استيراد ${count} جهة${skipped ? `، وتجاوز ${skipped} صف مكرر أو غير صالح` : ''}`);
  } catch (err) {
    try {
      await loadState();
      render();
    } catch {}
    toast(err.message || 'تعذر استيراد الملف', 'error');
  } finally {
    event.target.value = '';
  }
}

const contactDateLabel = (ts) =>
  ts
    ? new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(ts))
    : '—';

const filteredContacts = () =>
  [...db.customers, ...db.suppliers].filter((x) => {
    if (!(x.name + ' ' + x.phone).includes(query)) return false;
    if (filter !== 'all' && x.type !== filter) return false;
    if (!fromDate && !toDate) return true;
    const d = saleDate(x);
    if (!d) return false;
    const from = fromDate ? new Date(fromDate + 'T00:00:00') : null,
      to = toDate ? new Date(toDate + 'T23:59:59.999') : null;
    return (!from || d >= from) && (!to || d <= to);
  });

function printContactsStatement() {
  if (!requireAction('contacts', 'print')) return;
  const items = filteredContacts();
  if (!items.length) return toast('لا توجد بيانات مطابقة للطباعة', 'error');
  const store = db.settings?.store || 'مَدار',
    currency = db.settings?.currency || 'ج.م',
    now = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()),
    cust = items.filter((x) => x.type === 'عميل').length,
    sup = items.filter((x) => x.type === 'مورد').length,
    custBal = items
      .filter((x) => x.type === 'عميل')
      .reduce((n, x) => n + (Number(x.balance) || 0), 0),
    supBal = items
      .filter((x) => x.type === 'مورد')
      .reduce((n, x) => n + (Number(x.balance) || 0), 0),
    filterLabel =
      filter === 'all' ? 'العملاء والموردون' : filter === 'عميل' ? 'العملاء فقط' : 'الموردون فقط',
    rangeLabel =
      fromDate || toDate ? `${fromDate || 'البداية'} ← ${toDate || 'الآن'}` : 'كل الفترات',
    rows = items
      .map(
        (x) =>
          `<tr><td class="name">${escapeHtml(x.name)}</td><td>${escapeHtml(x.type)}</td><td class="num">${escapeHtml(x.phone || '—')}</td><td class="num strong">${money(x.balance)}</td><td class="num">${contactDateLabel(x.ts)}</td><td>${Number(x.balance) > 0 ? 'رصيد قائم' : 'مسدد'}</td></tr>`,
      )
      .join(''),
    sheet = `<div class="sheet"><div class="head"><div class="brand">${escapeHtml(store)}<small>إدارة الإطارات وقطع الغيار</small></div><div class="doc-title"><h1>بيان العملاء والموردين</h1><span>${escapeHtml(now)}</span></div></div><div class="meta"><div><label>عدد الجهات</label><b>${fmt(items.length)}</b></div><div><label>الفئة / الفترة</label><b>${escapeHtml(filterLabel + (query ? ' • بحث: ' + query : '') + ' • ' + rangeLabel)}</b></div><div><label>العملة</label><b>${escapeHtml(currency)}</b></div></div><div class="summary"><div><span>عدد العملاء</span><b>${fmt(cust)}</b></div><div><span>عدد الموردين</span><b>${fmt(sup)}</b></div><div><span>أرصدة العملاء</span><b>${money(custBal)}</b></div><div><span>أرصدة الموردين</span><b>${money(supBal)}</b></div></div><table><thead><tr><th>الاسم</th><th>النوع</th><th>رقم الهاتف</th><th>الرصيد</th><th>تاريخ الإضافة</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table><div class="foot"><div class="sign">توقيع المحاسب</div><div class="sign">توقيع المدير</div></div><div class="print-note">تم إنشاء هذا البيان بواسطة نظام مَدار • ${escapeHtml(now)}</div></div>`;
  showPrintPreview(
    'معاينة بيان العملاء والموردين',
    `${fmt(items.length)} جهة • عملاء ${fmt(cust)} • موردون ${fmt(sup)} • أرصدة العملاء ${money(custBal)} • أرصدة الموردين ${money(supBal)}`,
    sheet,
  );
}

function deleteContact(id, type) {
  if (!requireAction('contacts', 'delete')) return;
  const list = type === 'مورد' ? db.suppliers : db.customers,
    x = list.find((v) => v.id === id);
  if (!x) return;
  if (Number(x.balance) > 0)
    return toast('لا يمكن حذف جهة لها رصيد قائم. سوِّ الرصيد أولاً.', 'error');
  if (!confirm(`حذف ${type === 'مورد' ? 'المورد' : 'العميل'} «${x.name}»؟`)) return;
  if (type === 'مورد') db.suppliers = db.suppliers.filter((v) => v.id !== id);
  else db.customers = db.customers.filter((v) => v.id !== id);
  save();
  render();
  toast(`تم حذف ${type === 'مورد' ? 'المورد' : 'العميل'}`);
}

function contactsPage() {
  const people = filteredContacts();
  return `${header('دليل التعاملات', 'العملاء والموردون', 'إدارة بيانات العملاء والموردين ومتابعة أرصدتهم المدينة والدائنة.', `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${can('contacts', 'create') ? `<select id="contactsImportType" class="filter-select" aria-label="نوع الجهات في ملف الاستيراد"><option value="auto">النوع من الملف</option><option value="عميل">استيراد كعملاء</option><option value="مورد">استيراد كموردين</option></select><button class="ghost" onclick="downloadContactsTemplate()">↓　قالب Excel</button><label class="ghost" style="display:inline-flex;align-items:center;cursor:pointer">↑　استيراد Excel<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onchange="importContacts(event)"></label>` : ''}${can('contacts', 'create') ? `<button class="primary" onclick="openContact()">＋　إضافة جهة</button>` : ''}</div>`)}<section class="stats"><div class="stat"><div class="stat-head">العملاء <span class="stat-icon">♙</span></div><div class="stat-number">${db.customers.length}</div><div class="stat-foot">عميل مسجل</div></div><div class="stat"><div class="stat-head">الموردون <span class="stat-icon">♧</span></div><div class="stat-number">${db.suppliers.length}</div><div class="stat-foot">مورد مسجل</div></div><div class="stat"><div class="stat-head">أرصدة العملاء <span class="stat-icon" style="color:#ba782e">◷</span></div><div class="stat-number">${fmt(db.customers.reduce((s, x) => s + x.balance, 0))}</div><div class="stat-foot">جنيه مصري • مستحق لك</div></div><div class="stat"><div class="stat-head">أرصدة الموردين <span class="stat-icon">▣</span></div><div class="stat-number">${fmt(db.suppliers.reduce((s, x) => s + x.balance, 0))}</div><div class="stat-foot">جنيه مصري • مستحق عليك</div></div></section>${tableShell(`<div class="table-toolbar"><div class="toolbar-right"><select class="filter-select" onchange="filter=this.value;refreshTable()"><option value="all">الكل</option><option value="عميل" ${filter === 'عميل' ? 'selected' : ''}>العملاء</option><option value="مورد" ${filter === 'مورد' ? 'selected' : ''}>الموردون</option></select><input class="search" placeholder="ابحث بالاسم أو رقم الهاتف..." value="${escapeHtml(query)}" oninput="query=this.value;refreshTable()"><label class="date-filter" title="من تاريخ"><span>من</span><input type="date" value="${fromDate}" onchange="setSaleDateRange('from',this.value)"></label><label class="date-filter" title="إلى تاريخ"><span>إلى</span><input type="date" value="${toDate}" onchange="setSaleDateRange('to',this.value)"></label></div><div class="toolbar-left">${can('contacts', 'print') ? `<button class="ghost" onclick="printContactsStatement()" title="معاينة وطباعة بيان العملاء والموردين كما في الجدول">⎙　طباعة البيان</button>` : ''}</div></div>`, `<table><thead><tr><th>الاسم</th><th>النوع</th><th>رقم الهاتف</th><th>الرصيد</th><th>تاريخ الإضافة</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${people.map((x) => `<tr><td class="money">${escapeHtml(x.name)}</td><td><span class="badge ${x.type === 'عميل' ? 'good' : 'neutral'}">${escapeHtml(x.type)}</span></td><td>${escapeHtml(x.phone)}</td><td>${money(x.balance)}</td><td class="dim">${contactDateLabel(x.ts)}</td><td><span class="badge ${x.balance > 0 ? 'warn' : 'good'}">${x.balance > 0 ? 'رصيد قائم' : 'مسدد'}</span></td><td><div class="row-actions"><button class="small-icon edit" type="button" title="تعديل البيانات" aria-label="تعديل البيانات" onclick="editContact(${x.id},'${x.type}')" ${can('contacts', 'edit') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="small-icon danger" type="button" title="حذف" aria-label="حذف" onclick="deleteContact(${x.id},'${x.type}')" ${can('contacts', 'delete') ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا توجد بيانات مطابقة</td></tr>'}</tbody></table>`)}`;
}

function openContact(item = null, type = null) {
  if (!requireAction('contacts', item ? 'edit' : 'create')) return;
  modal(
    item ? 'تعديل بيانات الجهة' : 'إضافة عميل أو مورد',
    'أدخل بيانات التواصل والرصيد الافتتاحي إن وجد.',
    `<div class="form-grid"><div class="field"><label>نوع الجهة</label><select name="type" ${item ? 'disabled' : ''}><option ${type === 'عميل' ? 'selected' : ''}>عميل</option><option ${type === 'مورد' ? 'selected' : ''}>مورد</option></select></div>${field('الاسم', 'name', 'الاسم الكامل أو اسم الشركة', 'text', item?.name || '', 'required')}${field('رقم الهاتف', 'phone', '01xxxxxxxxx', 'tel', item?.phone || '', 'required')}${field('الرصيد الافتتاحي', 'balance', '0', 'number', item?.balance || 0, 'min="0"')}</div>`,
    item ? 'حفظ التعديلات' : 'إضافة',
  );
  document.getElementById('modalForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      t = item ? type : f.get('type'),
      arr = t === 'عميل' ? db.customers : db.suppliers,
      d = {
        name: f.get('name'),
        phone: f.get('phone'),
        balance: +f.get('balance'),
        type: t,
        ts: item?.ts || Date.now(),
      };
    if (item) Object.assign(item, d);
    else arr.unshift({ id: Date.now(), ...d });
    save();
    closeModal();
    render();
    toast('تم حفظ بيانات الجهة');
  };
}

function editContact(id, type) {
  openContact(
    (type === 'عميل' ? db.customers : db.suppliers).find((x) => x.id === id),
    type,
  );
}
