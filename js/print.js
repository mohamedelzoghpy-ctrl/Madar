/*
 * Madar — Shared print-preview overlay helpers.
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function closePrintPreview() {
  document.getElementById('printPreview')?.remove();
  document.body.style.overflow = '';
}

function showPrintPreview(title, sub, html, autoPrint = false) {
  document.getElementById('printPreview')?.remove();
  const el = document.createElement('div');
  el.id = 'printPreview';
  el.innerHTML =
    `<div class="preview-bar"><div><strong>${title}</strong><span>${sub}</span></div><div class="preview-actions"><button type="button" data-action="print-window">⎙　طباعة / حفظ PDF</button><button type="button" class="alt" data-action="close-print-preview">إغلاق</button></div></div>` +
    html;
  document.body.append(el);
  applyProgressWidths(el);
  document.body.style.overflow = 'hidden';
  if (autoPrint)
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => window.print(), 250)));
}
