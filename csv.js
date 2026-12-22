'use strict';

function parseContactsCsv(text) {
  text = String(text).replace(/^\ufeff/, '');
  const rows = [];
  let row = [],
    cell = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else cell += ch;
    } else if (ch === '"' && !cell && !closed) {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
      closed = false;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      closed = false;
    } else if (closed) {
      if (/\s/.test(ch)) continue;
      throw new Error('يوجد نص بعد إغلاق حقل CSV');
    } else {
      if (ch === '"') throw new Error('علامات الاقتباس في ملف CSV غير متطابقة');
      cell += ch;
    }
  }
  if (quoted) throw new Error('يوجد حقل نصي غير مغلق بعلامة اقتباس في ملف CSV');
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((values) => values.some((value) => value.trim()));
}

function csvCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = String(value ?? '');
  if (/^[\t\r\n ]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function csvRows(rows) {
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

if (typeof module !== 'undefined' && module.exports)
  module.exports = { parseContactsCsv, csvCell, csvRows };
if (typeof window !== 'undefined') window.MadarCsv = { parseContactsCsv, csvCell, csvRows };
