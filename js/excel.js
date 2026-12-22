/*
 * Madar — Minimal XLSX/CSV spreadsheet template writer and reader (no external runtime dependencies).
 * Classic script: loaded in dependency order by index.html and shares the global scope.
 */

function downloadSheetTemplate(filename, sheetName, headers, rows = []) {
  const enc = new TextEncoder(),
    colName = (i) => {
      let s = '';
      i++;
      while (i > 0) {
        const m = (i - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        i = Math.floor((i - 1) / 26);
      }
      return s;
    },
    cell = (ref, v) =>
      typeof v === 'number' && Number.isFinite(v)
        ? `<c r="${ref}"><v>${v}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t>${escapeHtml(String(v ?? ''))}</t></is></c>`,
    sheetData = [headers, ...rows]
      .map(
        (row, ri) =>
          `<row r="${ri + 1}">` +
          row.map((v, ci) => cell(colName(ci) + (ri + 1), v)).join('') +
          '</row>',
      )
      .join(''),
    files = [
      [
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ],
      [
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ],
      [
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' +
          escapeHtml(sheetName) +
          '" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ],
      [
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ],
      [
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
          sheetData +
          '</sheetData></worksheet>',
      ],
    ];
  let crcTable;
  const crc32 = (bytes) => {
    if (!crcTable)
      crcTable = Array.from({ length: 256 }, (_, n) => {
        for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
        return n >>> 0;
      });
    let crc = 0xffffffff;
    for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  const locals = [],
    central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name),
      data = enc.encode(text),
      crc = crc32(data),
      local = new Uint8Array(30 + n.length + data.length),
      lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    local.set(data, 30 + n.length);
    locals.push(local);
    const dir = new Uint8Array(46 + n.length),
      dv = new DataView(dir.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x800, true);
    dv.setUint16(10, 0, true);
    dv.setUint32(16, crc, true);
    dv.setUint32(20, data.length, true);
    dv.setUint32(24, data.length, true);
    dv.setUint16(28, n.length, true);
    dv.setUint32(42, offset, true);
    dir.set(n, 46);
    central.push(dir);
    offset += local.length;
  }
  const centralSize = central.reduce((sum, x) => sum + x.length, 0),
    end = new Uint8Array(22),
    ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const blob = new Blob([...locals, ...central, end], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function readXlsxRows(file) {
  const bytes = await file.arrayBuffer(),
    view = new DataView(bytes),
    decoder = new TextDecoder();
  let eocd = -1;
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65558); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw Error('ملف Excel غير صالح');
  const count = view.getUint16(eocd + 10, true),
    cdOffset = view.getUint32(eocd + 16, true),
    entries = new Map();
  let pos = cdOffset;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) throw Error('تعذر قراءة ملف Excel');
    const method = view.getUint16(pos + 10, true),
      size = view.getUint32(pos + 20, true),
      nameLen = view.getUint16(pos + 28, true),
      extraLen = view.getUint16(pos + 30, true),
      commentLen = view.getUint16(pos + 32, true),
      local = view.getUint32(pos + 42, true),
      name = decoder.decode(new Uint8Array(bytes, pos + 46, nameLen));
    entries.set(name, { method, size, local });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  async function entry(name) {
    const x = entries.get(name);
    if (!x) return null;
    if (x.size > 20 * 1024 * 1024) throw Error('حجم ورقة Excel كبير جداً');
    const n = view.getUint16(x.local + 26, true),
      e = view.getUint16(x.local + 28, true),
      start = x.local + 30 + n + e,
      compressed = bytes.slice(start, start + x.size);
    if (x.method === 0) return decoder.decode(compressed);
    if (x.method !== 8) throw Error('تنسيق ضغط Excel غير مدعوم');
    const reader = new Blob([compressed])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader(),
      chunks = [];
    let total = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 30 * 1024 * 1024) {
        await reader.cancel();
        throw Error('محتوى ملف Excel كبير جداً');
      }
      chunks.push(part.value);
    }
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return decoder.decode(output);
  }
  const sheet = await entry('xl/worksheets/sheet1.xml');
  if (!sheet) throw Error('لم يتم العثور على ورقة البيانات الأولى');
  const sharedXml = await entry('xl/sharedStrings.xml'),
    shared = [];
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml');
    for (const si of doc.getElementsByTagName('si'))
      shared.push(
        Array.from(si.getElementsByTagName('t'))
          .map((t) => t.textContent)
          .join(''),
      );
  }
  const doc = new DOMParser().parseFromString(sheet, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('محتوى ورقة Excel غير صالح');
  return Array.from(doc.getElementsByTagName('row'))
    .map((row) => {
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const ref = c.getAttribute('r') || '',
          col = ref.match(/[A-Z]+/i)?.[0] || 'A';
        let index = 0;
        for (const ch of col.toUpperCase()) index = index * 26 + ch.charCodeAt(0) - 64;
        index--;
        const type = c.getAttribute('t'),
          value =
            type === 'inlineStr'
              ? Array.from(c.getElementsByTagName('t'))
                  .map((t) => t.textContent)
                  .join('')
              : c.getElementsByTagName('v')[0]?.textContent || '';
        cells[index] = type === 's' ? shared[Number(value)] || '' : value;
      }
      return cells.map((x) => x || '');
    })
    .filter((r) => r.some((x) => String(x).trim()));
}
