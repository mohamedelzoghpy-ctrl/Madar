/*
 * Madar — Dashboard, reports, charts, and report exports.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function dashboardPage() {
  const salesSum = monthSales();
  return `${header(`${new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(new Date())}، أهلاً بك 👋`, `صباح الخير، ${escapeHtml(auth?.name || '')}`, 'إليك ملخص أداء متجرك اليوم. كل أرقامك في مكان واحد.')}<section class="stats"><div class="stat"><div class="stat-head">إجمالي المبيعات <span class="stat-icon">↗</span></div><div class="stat-number">${fmt(salesSum)}</div><div class="stat-foot">جنيه مصري • مبيعات الشهر الحالي</div></div><div class="stat"><div class="stat-head">قيمة المخزون <span class="stat-icon">◈</span></div><div class="stat-number">${fmt(totalStock())}</div><div class="stat-foot">جنيه مصري • ${db.products.length} صنف مسجل</div></div><div class="stat"><div class="stat-head">أصناف تحتاج إعادة طلب <span class="stat-icon" style="color:#ba782e;background:#fff2df">⚠</span></div><div class="stat-number">${fmt(low().length)} <span style="font-size:12px;color:#859189;font-weight:500">صنف</span></div><div class="stat-foot">من أصل ${fmt(db.products.length)} صنف بالمخزون</div></div><div class="stat"><div class="stat-head">رصيد الخزينة <span class="stat-icon">▣</span></div><div class="stat-number">${fmt(cashBalance())}</div><div class="stat-foot">جنيه مصري • الرصيد الحالي</div></div></section><section class="content-grid"><div class="panel"><div class="panel-head"><div><div class="panel-title">حركة المبيعات</div><div class="panel-sub">ملخص المبيعات خلال آخر ٧ أيام</div></div><div class="legend"><i></i> المبيعات</div></div><div class="chart-wrap">${salesChartSvg()}<div class="chart-labels">${salesChartData()
    .map((x) => `<span>${escapeHtml(x.label)}</span>`)
    .join(
      '',
    )}</div></div></div><div class="panel"><div class="panel-head"><div><div class="panel-title">آخر العمليات</div><div class="panel-sub">أحدث ما تم في المتجر</div></div><button class="text-link" onclick="setPage('sales')">عرض الكل ←</button></div><div class="activity">${
    db.sales
      .slice(0, 3)
      .map(
        (s) =>
          `<div class="activity-item"><div class="activity-icon">${s.type === 'نقدي' ? '↗' : '◷'}</div><div class="activity-info"><div class="activity-name">فاتورة بيع #${s.id}</div><div class="activity-desc">${escapeHtml(s.customer)} • ${escapeHtml(s.type)}</div></div><div><div class="activity-amount">${money(s.total)}</div><div class="activity-time">${escapeHtml(s.date || '')}</div></div></div>`,
      )
      .join('') || '<div class="empty">لا توجد عمليات بعد</div>'
  }</div></div></section><section class="content-grid section-gap"><div class="panel table-panel"><div class="panel-head"><div><div class="panel-title">أحدث المبيعات</div><div class="panel-sub">تابع فواتير البيع وحالة السداد</div></div><button class="text-link" onclick="setPage('sales')">كل الفواتير ←</button></div>${salesTable(db.sales.slice(0, 4), false)}</div><div class="panel"><div class="panel-head"><div><div class="panel-title">تنبيه إعادة الطلب</div><div class="panel-sub">أصناف وصلت إلى حد إعادة الطلب</div></div><button class="text-link" onclick="setPage('reports')">التقرير ←</button></div><div class="low-stock-list">${
    low()
      .slice(0, 4)
      .map(
        (p) =>
          `<div class="low-item"><div class="product-thumb">${p.category === 'إطارات' ? '◉' : p.category === 'بطاريات' ? '▰' : '⚙'}</div><div class="low-copy"><div class="low-title">${escapeHtml(p.name)}</div><div class="low-sub">الحد الأدنى ${fmt(p.min)} ${escapeHtml(p.unit)}</div><div class="bar"><span style="width:${Math.max(8, Math.min(100, (p.qty / (p.min || 1)) * 100))}%"></span></div></div><div class="low-count">${fmt(p.qty)} متبقي</div></div>`,
      )
      .join('') || '<div class="empty">المخزون بحالة جيدة ✓</div>'
  }</div></div></section>`;
}

const monthSales = () => {
  const now = new Date();
  return db.sales
    .filter((s) => {
      const d = saleDate(s);
      return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    })
    .reduce((n, s) => n + (Number(s.total) || 0), 0);
};

function salesChartData() {
  const now = new Date(),
    days = Array.from(
      { length: 7 },
      (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i),
    ),
    totals = new Map(days.map((d) => [`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`, 0]));
  for (const s of db.sales) {
    const d = saleDate(s);
    if (!d) continue;
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (totals.has(key)) totals.set(key, totals.get(key) + (Number(s.total) || 0));
  }
  return days.map((d) => ({
    date: d,
    total: totals.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`),
    label: new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(d),
  }));
}

function salesChartSvg() {
  const data = salesChartData(),
    max = Math.max(1, ...data.map((x) => x.total)),
    points = data.map((x, i) => [i * 100, 145 - (x.total / max) * 115]),
    line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' '),
    fill = `M0 160 ${points.map(([x, y]) => `L${x} ${y}`).join(' ')} L600 160 Z`;
  return `<svg class="chart" viewBox="0 0 600 160" preserveAspectRatio="none"><path class="chart-grid" d="M0 25H600M0 65H600M0 105H600M0 145H600"/><path class="chart-fill" d="${fill}"/><path class="chart-line" d="${line}"/></svg>`;
}

function reportsPage() {
  const lows = low();
  return `${header('تحليلات المتجر', 'التقارير', 'مؤشرات تساعدك على اتخاذ قرار الشراء وإدارة المبيعات والمخزون.')}<div class="report-cards"><div class="report-mini"><span>إجمالي قيمة المخزون (شراء)</span><strong>${money(totalStock())}</strong></div><div class="report-mini"><span>قيمة المخزون (بيع)</span><strong>${money(db.products.reduce((s, p) => s + p.qty * p.sell, 0))}</strong></div><div class="report-mini"><span>أصناف تحتاج إعادة طلب</span><strong>${low().length} صنف</strong></div></div><div class="panel table-panel"><div class="panel-head"><div><div class="panel-title">تقرير نقص المخزون</div><div class="panel-sub">الأصناف التي وصلت إلى حد إعادة الطلب أو أقل</div></div>${can('reports', 'print') ? `<button class="ghost" onclick="exportLow()">↓　تصدير التقرير</button>` : ''}</div><div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الكود</th><th>الكمية الحالية</th><th>حد إعادة الطلب</th><th>الكمية المقترحة للشراء</th><th>قيمة إعادة الطلب</th><th>الحالة</th></tr></thead><tbody>${
    lows
      .map((p) => {
        const add = Math.max(p.min * 2 - p.qty, p.min);
        return `<tr><td class="money">${escapeHtml(p.name)}</td><td>${escapeHtml(p.code)}</td><td>${p.qty} ${escapeHtml(p.unit)}</td><td>${p.min} ${escapeHtml(p.unit)}</td><td class="money">${add} ${escapeHtml(p.unit)}</td><td>${money(add * p.buy)}</td><td><span class="badge ${p.qty === 0 ? 'danger' : 'warn'}">${p.qty === 0 ? 'نفد المخزون' : 'إعادة طلب'}</span></td></tr>`;
      })
      .join('') || '<tr><td colspan="7" class="empty">ممتاز! لا توجد أصناف ناقصة حالياً.</td></tr>'
  }</tbody></table></div></div><div class="panel section-gap"><div class="panel-head"><div><div class="panel-title">ملخص أداء المبيعات</div><div class="panel-sub">بناءً على فواتير المبيعات المسجلة</div></div></div><div class="report-cards" style="padding:0 18px 18px;margin:0"><div class="report-mini"><span>إجمالي المبيعات</span><strong>${money(todaySales())}</strong></div><div class="report-mini"><span>المبالغ المحصلة</span><strong>${money(db.sales.reduce((s, x) => s + x.paid, 0) - (db.returns || []).reduce((s, r) => s + (Number(r.refund) || 0), 0))}</strong></div><div class="report-mini"><span>المبالغ المستحقة</span><strong>${money(Math.max(0, db.sales.reduce((s, x) => s + x.total - x.paid, 0) - (db.returns || []).reduce((s, r) => s + (Number(r.total) || 0) - (Number(r.refund) || 0), 0)))}</strong></div></div></div>`;
}

function exportLow() {
  if (!requireAction('reports', 'print')) return;
  const rows = [
      ['الصنف', 'الكود', 'الكمية الحالية', 'حد إعادة الطلب', 'سعر الشراء'],
      ...low().map((p) => [p.name, p.code, p.qty, p.min, p.buy]),
    ],
    a = document.createElement('a'),
    url = URL.createObjectURL(
      new Blob([MadarCsv.csvRows(rows)], { type: 'text/csv;charset=utf-8' }),
    );
  a.href = url;
  a.download = 'low-stock-report.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
