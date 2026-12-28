'use strict';
// Excel (.xlsx) y PDF generados en el teléfono, sin librerías externas
function zip(archivos) {
  const enc = new TextEncoder(), tabla = [...Array(256)].map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = tabla[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const le = (...p) => { const o = []; for (const [v, n] of p) for (let i = 0; i < n; i++) o.push((v >>> (8 * i)) & 255); return new Uint8Array(o); };
  const partes = [], central = []; let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = enc.encode(nombre), d = enc.encode(texto), c = crc(d);
    const local = le([0x04034b50, 4], [20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [c, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]);
    central.push(le([0x02014b50, 4], [20, 2], [20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [c, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]), n);
    partes.push(local, n, d); pos += local.length + n.length + d.length;
  }
  const tam = central.reduce((a, x) => a + x.length, 0);
  return new Blob([...partes, ...central, le([0x06054b50, 4], [0, 2], [0, 2], [archivos.length, 2], [archivos.length, 2], [tam, 4], [pos, 4], [0, 2])],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function hacerXLSX(r) {
  const x = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const hoja = filas => cab + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="5" width="14" customWidth="1"/></cols><sheetData>' +
    filas.map(f => '<row>' + f.map(v => typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t>${x(v)}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const n = r.hojas.map((_, i) => i + 1);
  return zip([
    ['[Content_Types].xml', cab + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      n.map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', cab + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', cab + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>` + r.hojas.map((h, i) => `<sheet name="${x(h[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + n.map(i => `<Relationship Id="rId${i}" Type="${rel}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('') + '</Relationships>'],
    ...r.hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hoja(h[1])])
  ]);
}
function hacerPDF(r) {
  // Solo caracteres Latin-1 en las fuentes estándar del PDF
  const t = s => String(s).replace(/—/g, '-').replace(/[^\x20-\xff]/g, '?').replace(/[\\()]/g, '\\$&');
  const paginas = []; let c = '', y = 0;
  const linea = (celdas, neg, tam, salto) => {
    if (y < 50) { if (c) paginas.push(c); c = ''; y = 800; }
    celdas.forEach((v, i) => { c += `BT /F${neg ? 2 : 1} ${tam} Tf ${40 + i * 103} ${y} Td (${t(v)}) Tj ET\n`; });
    y -= salto;
  };
  linea([r.titulo], true, 16, 20); linea([r.periodo], false, 11, 28);
  for (const [nombre, filas] of r.hojas) {
    if (y < 110) y = 0;
    linea([nombre], true, 13, 20);
    filas.forEach((f, i) => f.length ? linea(f, i === 0 && f.length > 2, 10, 15) : (y -= 8));
    y -= 14;
  }
  paginas.push(c);
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  paginas.forEach((p, i) => obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${p.length} >>\nstream\n${p}endstream`));
  let s = '%PDF-1.4\n'; const pos = [];
  obj.forEach((o, i) => { pos.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Blob([Uint8Array.from(s, ch => ch.charCodeAt(0) & 255)], { type: 'application/pdf' });
}
