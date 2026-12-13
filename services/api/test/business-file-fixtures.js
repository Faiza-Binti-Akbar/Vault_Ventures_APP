async function imageFixture(color = '#216c58', width = 400, height = 220) {
  return require('sharp')({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}

function pdfFixture() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R >>',
    '<< /Length 30 >>\nstream\n0.16 0.34 0.26 rg 40 40 320 120 re f\nendstream',
  ];
  objects[3] = objects[3].replace('/Length 30', '/Length ' + Buffer.byteLength(objects[3].split('stream\n')[1].split('\nendstream')[0] + '\n'));
  let content = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(content);
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = Buffer.byteLength(content);
  content += 'xref\n0 5\n0000000000 65535 f \n' + offsets.map((offset) =>
    String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(content + `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

module.exports = { imageFixture, pdfFixture };
