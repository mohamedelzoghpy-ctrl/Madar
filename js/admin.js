/*
 * Madar — Users, permissions, store settings, backup/restore, and demo reset.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function permissionMatrix(id, selected = []) {
  const allowed = new Set(selected);
  return `<div class="permission-matrix" id="${id}"><div class="permission-matrix-head"><span>القسم</span>${permissionActions.map(([, label]) => `<span>${label}</span>`).join('')}</div>${permissionSections.map(([section, title, sub]) => `<div class="permission-row"><div class="permission-section"><strong>${title}</strong><span>${sub}</span></div>${permissionActions.map(([action, label]) => `<label class="permission-check" title="${label} ${title}"><input type="checkbox" name="permissions" value="${section}.${action}" ${allowed.has(`${section}.${action}`) ? 'checked' : ''}><span aria-hidden="true"></span></label>`).join('')}</div>`).join('')}</div>`;
}

function usersPage() {
  const users = db.users || [],
    activeUsers = users.filter((u) => u.active).length;
  return `${header('إدارة الوصول', 'المستخدمون والصلاحيات', 'تحكّم بصلاحية كل مستخدم في عرض وإضافة وتعديل وحذف وطباعة بيانات النظام.', can('users', 'create') ? `<button class="primary" onclick="openUser()">＋　إضافة مستخدم</button>` : '')}<section class="stats permission-stats"><div class="stat"><div class="stat-head">إجمالي المستخدمين <span class="stat-icon">♙</span></div><div class="stat-number">${fmt(users.length)}</div><div class="stat-foot">حسابات مسجّلة في مدار</div></div><div class="stat"><div class="stat-head">حسابات نشطة <span class="stat-icon">✓</span></div><div class="stat-number">${fmt(activeUsers)}</div><div class="stat-foot">لديهم إمكانية تسجيل الدخول</div></div><div class="stat"><div class="stat-head">صلاحيات مستقلة <span class="stat-icon">▦</span></div><div class="stat-number">${fmt(users.length)}</div><div class="stat-foot">إعدادات محفوظة لكل مستخدم</div></div><div class="stat"><div class="stat-head">مستويات التحكم <span class="stat-icon">◈</span></div><div class="stat-number">٥</div><div class="stat-foot">عرض، إضافة، تعديل، حذف، طباعة</div></div></section><div class="permission-intro"><span class="permission-lock">♧</span><div><strong>إدارة دقيقة وآمنة للوصول</strong><p>يُحفظ التفويض لكل حساب ويُتحقّق منه على الخادم عند كل عملية، وليس بإخفاء الأزرار فقط.</p></div><span class="permission-levels">عرض <i>·</i> إضافة <i>·</i> تعديل <i>·</i> حذف <i>·</i> طباعة</span></div><section class="permission-users">${
    users
      .map((u, index) => {
        const own = (u.permissions || []).length,
          full = permissionSections.length * permissionActions.length;
        return `<article class="permission-user-card"><div class="permission-user-top"><div class="permission-user-identity"><span class="permission-avatar">${escapeHtml((u.name || 'م').trim().charAt(0))}</span><div><div class="permission-name">${escapeHtml(u.name)} ${u.id === auth.id ? '<span class="you-badge">حسابك</span>' : ''}</div><div class="permission-username">@${escapeHtml(u.username)} <span>•</span> ${escapeHtml(u.role)}</div></div></div><span class="badge ${u.active ? 'good' : 'neutral'}">${u.active ? 'نشط' : 'موقوف'}</span></div><div class="permission-user-bottom"><div class="permission-progress"><div class="permission-progress-copy"><span>مستوى الوصول</span><strong>${fmt(own)} <small>من ${fmt(full)} صلاحية</small></strong></div><div class="permission-progress-track"><span style="width:${Math.max(0, Math.min(100, (own / full) * 100))}%"></span></div></div><div class="permission-user-actions">${can('users', 'edit') ? `<button class="ghost permission-edit" onclick="openUser(${u.id})">✎　إدارة الصلاحيات</button>` : ''}${can('users', 'delete') && u.id !== auth.id ? `<button class="small-icon ${u.active ? 'danger' : ''}" aria-label="${u.active ? 'إيقاف' : 'تفعيل'} حساب ${escapeHtml(u.name)}" title="${u.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}" onclick="toggleUser(${u.id},${!u.active})">${u.active ? 'Ⅱ' : '▶'}</button>` : ''}${can('users', 'delete') ? `<button class="small-icon danger" aria-label="حذف المستخدم ${escapeHtml(u.name)}" title="${u.id === auth.id ? 'لا يمكنك حذف حسابك الحالي' : 'حذف المستخدم نهائياً'}" onclick="deleteUser(${u.id})" ${u.id === auth.id ? 'disabled style="opacity:.35;cursor:not-allowed"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>` : ''}</div></div></article>`;
      })
      .join('') || '<div class="empty">لا يوجد مستخدمون لعرضهم.</div>'
  }</section>`;
}

function settingsPage() {
  return `${header('تخصيص النظام', 'الإعدادات', 'عدّل بيانات المتجر والتفضيلات الأساسية.')}<div class="settings-grid"><section class="setting-card"><h3>بيانات المتجر</h3><p>تظهر هذه البيانات في الواجهة والفواتير.</p><form onsubmit="saveSettings(event)"><div class="field"><label>اسم المتجر</label><input name="store" value="${escapeHtml(db.settings.store)}" ${can('settings', 'edit') ? 'required' : 'disabled'}></div><div class="field" style="margin-top:12px"><label>رقم الهاتف</label><input name="phone" value="${escapeHtml(db.settings.phone)}" ${can('settings', 'edit') ? '' : 'disabled'}></div><div class="field" style="margin-top:12px"><label>العملة</label><select name="currency" ${can('settings', 'edit') ? '' : 'disabled'}><option ${db.settings.currency === 'ج.م' ? 'selected' : ''}>ج.م</option><option ${db.settings.currency === 'ر.س' ? 'selected' : ''}>ر.س</option><option ${db.settings.currency === 'د.إ' ? 'selected' : ''}>د.إ</option><option ${db.settings.currency === '$' ? 'selected' : ''}>$</option></select></div>${can('settings', 'edit') ? '<button class="primary" style="margin-top:15px">حفظ الإعدادات</button>' : ''}</form></section>${can('settings', 'print') || can('settings', 'edit') ? `<section class="setting-card"><h3>النسخ الاحتياطي</h3><p>احتفظ بنسخة من بياناتك أو استعد نسخة سابقة.</p>${can('settings', 'print') ? '<button class="ghost" onclick="exportData()">↓　تنزيل نسخة احتياطية</button>' : ''}<div style="height:15px"></div>${can('settings', 'edit') ? '<label class="ghost" style="display:inline-flex;align-items:center;cursor:pointer">↑　استعادة نسخة<input type="file" accept="application/json" hidden onchange="importData(event)"></label>' : ''}<div class="notice">تُحفظ البيانات في قاعدة التطبيق. نزّل نسخة احتياطية بشكل دوري واحفظها في موقع آمن.</div></section>${can('settings', 'edit') ? '<section class="setting-card"><h3>إدارة البيانات</h3><p>إعادة البيانات إلى حالة البداية التجريبية.</p><button class="ghost" onclick="resetData()">إعادة ضبط البيانات التجريبية</button></section>' : ''}` : ''}</div>`;
}

function openUser(id = null) {
  const existing = id ? db.users?.find((u) => Number(u.id) === Number(id)) : null;
  if (id && !existing) return toast('المستخدم غير موجود', 'error');
  if (existing ? !can('users', 'edit') : !can('users', 'create'))
    return requireAction('users', existing ? 'edit' : 'create');
  const selected =
    existing?.permissions || rolePermissionPresets[existing?.role || 'موظف مبيعات'] || [];
  modal(
    existing ? 'إدارة صلاحيات المستخدم' : 'إضافة مستخدم جديد',
    'عيّن الصلاحيات لكل قسم. الدور الوظيفي يوفّر نقطة بداية ويمكنك تخصيص كل خيار بشكل مستقل.',
    `<div class="user-editor"><div class="form-grid">${field('الاسم الكامل', 'name', 'اسم الموظف', 'text', escapeHtml(existing?.name || ''), 'required')}${existing ? `<div class="field"><label>اسم المستخدم</label><input value="${escapeHtml(existing.username)}" disabled></div>` : field('اسم المستخدم', 'username', 'مثال: ahmed', 'text', '', 'required')}<div class="field"><label>الدور الوظيفي</label><select name="role" id="userRole" onchange="applyPermissionRole(this.value,'permissionsEditor')">${['موظف مبيعات', 'مسؤول مخزون', 'محاسب', 'مدير النظام'].map((role) => `<option ${existing?.role === role ? 'selected' : ''}>${role}</option>`).join('')}</select><span class="field-help">اختيار الدور يملأ المصفوفة مبدئياً، ويمكن تخصيصها أدناه.</span></div>${existing ? field('كلمة سر تسجيل الدخول', 'password', 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)', 'password', '', 'minlength="8" autocomplete="new-password"') : field('كلمة سر تسجيل الدخول', 'password', '8 أحرف على الأقل', 'password', '', 'minlength="8" required autocomplete="new-password"')}</div><div class="permission-editor-heading"><div><strong>مصفوفة الصلاحيات</strong><span>اختر المسموح لهذا المستخدم</span></div><div class="permission-bulk"><button type="button" class="text-link" onclick="togglePermissionColumns('permissionsEditor',true)">تحديد الكل</button><button type="button" class="text-link" onclick="togglePermissionColumns('permissionsEditor',false)">مسح الكل</button></div></div>${permissionMatrix('permissionsEditor', selected)}</div>`,
    existing ? 'حفظ الصلاحيات' : 'إنشاء المستخدم',
  );
  document.getElementById('modalForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.permissions = [
      ...e.target.querySelectorAll('#permissionsEditor input[name="permissions"]:checked'),
    ].map((input) => input.value);
    if (!f.password) delete f.password;
    const pwChanged = !!f.password;
    try {
      if (existing) {
        await api('/api/users/' + existing.id, {
          method: 'PATCH',
          body: JSON.stringify(f),
        });
      } else await api('/api/users', { method: 'POST', body: JSON.stringify(f) });
      await loadState();
      closeModal();
      render();
      toast(
        existing
          ? pwChanged
            ? 'تم حفظ الصلاحيات وتحديث كلمة سر تسجيل الدخول'
            : 'تم حفظ الصلاحيات بنجاح'
          : 'تم إنشاء المستخدم وصلاحياته',
      );
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  if (existing?.id === auth.id)
    document
      .querySelector('#permissionsEditor input[value="users.edit"]')
      ?.setAttribute('disabled', 'disabled');
}

function applyPermissionRole(role, id) {
  const container = document.getElementById(id);
  if (!container) return;
  const selected = new Set(rolePermissionPresets[role] || []);
  container
    .querySelectorAll('input[name="permissions"]')
    .forEach((input) => (input.checked = selected.has(input.value)));
}

function togglePermissionColumns(id, checked) {
  document
    .getElementById(id)
    ?.querySelectorAll('input[name="permissions"]')
    .forEach((input) => {
      if (!input.disabled) input.checked = checked;
    });
}

async function updateUser(id, role) {
  if (!requireAction('users', 'edit')) return;
  try {
    await api('/api/users/' + id, {
      method: 'PATCH',
      body: JSON.stringify({
        role,
        permissions: rolePermissionPresets[role] || [],
      }),
    });
    await loadState();
    render();
    toast('تم تحديث الدور والصلاحيات');
  } catch (e) {
    toast(e.message, 'error');
    render();
  }
}

async function deleteUser(id) {
  if (!requireAction('users', 'delete')) return;
  const u = db.users?.find((x) => Number(x.id) === Number(id));
  if (!u) return toast('المستخدم غير موجود', 'error');
  if (Number(id) === Number(auth.id)) return toast('لا يمكنك حذف حسابك الحالي', 'error');
  if (!confirm(`حذف المستخدم «${u.name}» (@${u.username}) نهائياً؟`)) return;
  try {
    await api('/api/users/' + id, { method: 'DELETE' });
    await loadState();
    render();
    toast('تم حذف المستخدم');
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function toggleUser(id, active) {
  try {
    if (!requireAction('users', 'delete')) return;
    await api('/api/users/' + id, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
    await loadState();
    render();
    toast(active ? 'تم تفعيل الحساب' : 'تم إيقاف الحساب');
  } catch (e) {
    toast(e.message, 'error');
  }
}

function showPermissions(role) {
  const roles = {
    'مدير النظام': 'صلاحية كاملة على جميع أقسام النظام وإعداداته.',
    'موظف مبيعات': 'إنشاء فواتير البيع وعرض العملاء والتحصيل.',
    'مسؤول مخزون': 'إدارة الأصناف والكميات والمشتريات.',
    محاسب: 'متابعة التقارير وحركة الخزينة والأرصدة.',
  };
  alert(`${role}\n\n${roles[role] || 'صلاحيات مخصصة حسب دور المستخدم.'}`);
}

function saveSettings(e) {
  e.preventDefault();
  if (!requireAction('settings', 'edit')) return;
  const d = Object.fromEntries(new FormData(e.target));
  db.settings = d;
  save();
  render();
  toast('تم حفظ إعدادات المتجر');
}

async function exportData() {
  if (!can('settings', 'print')) return toast('لا تملك صلاحية طباعة النسخة الاحتياطية', 'error');
  if (
    !['products', 'sales', 'purchases', 'contacts', 'cash', 'settings'].every((section) =>
      can(section, 'view'),
    )
  )
    return toast('يلزم عرض جميع أقسام البيانات لإنشاء نسخة احتياطية كاملة', 'error');
  try {
    await saveQueue;
    const latest = await api('/api/state');
    db = latest.state;
    serverVersion = Number(latest.state.version || 0);
    const payload = { ...db, users: undefined, version: serverVersion },
      url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], {
          type: 'application/json',
        }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = `madar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('تم تنزيل النسخة الاحتياطية');
  } catch (error) {
    toast(error.message || 'تعذر إنشاء النسخة الاحتياطية', 'error');
  }
}

function importData(e) {
  if (!requireAction('settings', 'edit')) return;
  if (
    !['products', 'sales', 'purchases', 'contacts', 'cash', 'settings'].every((section) =>
      can(section, 'view'),
    )
  ) {
    e.target.value = '';
    return toast('يلزم عرض جميع أقسام البيانات لاستعادة نسخة كاملة', 'error');
  }
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) {
    e.target.value = '';
    return toast('الحد الأقصى لحجم النسخة الاحتياطية 20 ميغابايت', 'error');
  }
  if (
    !confirm(
      'استعادة النسخة ستستبدل بيانات المتجر الحالية. أنشئ نسخة احتياطية من البيانات الحالية أولاً. هل تريد المتابعة؟',
    )
  ) {
    e.target.value = '';
    return;
  }
  const r = new FileReader();
  r.onload = async () => {
    try {
      const x = JSON.parse(r.result);
      if (
        !x ||
        !['products', 'customers', 'suppliers', 'sales', 'purchases', 'cash', 'warehouses'].every(
          (key) => Array.isArray(x[key]),
        ) ||
        !x.settings ||
        typeof x.settings !== 'object'
      )
        throw new Error('الملف غير صالح أو غير متوافق؛ تحقق من اكتمال النسخة الاحتياطية');
      const snapshot = { ...x, version: serverVersion };
      delete snapshot.users;
      await saveQueue;
      const result = await api('/api/state', {
        method: 'PUT',
        body: JSON.stringify({ state: snapshot }),
      });
      serverVersion = result.version;
      await loadState();
      render();
      toast('تم استعادة النسخة الاحتياطية');
    } catch (err) {
      toast(err.message, 'error');
      loadState()
        .then(render)
        .catch(() => {});
    } finally {
      e.target.value = '';
    }
  };
  r.onerror = () => {
    e.target.value = '';
    toast('تعذرت قراءة ملف النسخة الاحتياطية', 'error');
  };
  r.readAsText(file);
}

async function resetData() {
  if (!requireAction('settings', 'edit')) return;
  if (!confirm('سيتم استبدال البيانات الحالية بالبيانات التجريبية. هل تريد المتابعة؟')) return;
  try {
    await saveQueue;
    const result = await api('/api/reset-demo', { method: 'POST', body: '{}' });
    serverVersion = result.version;
    await loadState();
    render();
    toast('تمت إعادة البيانات التجريبية');
  } catch (e) {
    toast(e.message, 'error');
    try {
      await loadState();
      render();
    } catch {}
  }
}
