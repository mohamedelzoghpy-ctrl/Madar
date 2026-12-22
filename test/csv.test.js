'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseContactsCsv, csvCell, csvRows } = require('../csv.js');

test('CSV parser preserves quoted commas, escaped quotes, line breaks, and strips UTF-8 BOM', () => {
  const parsed = parseContactsCsv(
    '\ufeffالاسم,الهاتف,ملاحظة\r\n"شركة، فرع","0100","قال ""مرحباً"""\r\n"سطر أول\nسطر ثانٍ",0123,ok\r\n',
  );
  assert.deepEqual(parsed, [
    ['الاسم', 'الهاتف', 'ملاحظة'],
    ['شركة، فرع', '0100', 'قال "مرحباً"'],
    ['سطر أول\nسطر ثانٍ', '0123', 'ok'],
  ]);
});

test('CSV parser rejects malformed quoting instead of silently shifting columns', () => {
  assert.throws(() => parseContactsCsv('name,phone\n"broken,123'), /غير مغلق/);
  assert.throws(() => parseContactsCsv('name,phone\n"closed"tail,123'), /بعد إغلاق/);
});

test('CSV output quotes delimiter content and neutralizes spreadsheet formula cells', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('-3'), '"\'-3"');
  assert.equal(csvCell('اسم, فرع'), '"اسم, فرع"');
  assert.equal(csvCell('قال "نعم"'), '"قال ""نعم"""');
  assert.equal(csvCell(12.5), '12.5');
  assert.equal(
    csvRows([
      ['اسم', 'قيمة'],
      ['=CMD()', 12],
    ]),
    '\ufeff"اسم","قيمة"\r\n"\'=CMD()",12\r\n',
  );
});
