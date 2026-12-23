// node test/run.js <node_modules-like folder> <output folder>: writes sample files for test/check.py
const fs = require('fs'), [, , lib, out] = process.argv;
const need = n => require(require('path').resolve(lib, n));
const F = require('../card.js')(need('three/build/three.cjs'), need('clipper-lib'), need('opentype.js'), require('../fonts.js'));
const cases = {
  default: {}, flip: { barFlip: true }, flat: { rimHeight: 0, chamfer: 0 }, flush: { bars: 10 }, equal: { barStep: 0 },
  noslot: { slot: false, corner: 1 }, nunito: { font: 'Nunito ExtraBold', name: 'Žluťoučký & 8%', material: 'Жовтий PETG' },
  bold0: { bold: 0, name: 'Rosso Caramella @ßgg' }, long: { name: 'A very long colour name indeed', bold: 0.3 }, one: { bars: 1 },
  odd: { width: 91.37, height: 41.11, bars: 9, barFirst: 0.12, barStep: 0.16 }, square: { corner: 0.2 },
  five: { extra: 'Ø 1.75 mm' }, inset: { inset: true }, insetfive: { inset: true, extra: '& 8% @Bg', font: 'Nunito ExtraBold', bold: 0.2 },
  insetflat: { inset: true, rimHeight: 0, textHeight: 0.8 }, empty: { inset: true, material: '', brand: '', name: '', code: '' }
};
for (const [n, o] of Object.entries(cases)) {
  const p = { ...F.DEFAULTS, ...o }, err = F.check(p), l = F.buildLabel(p), c = F.buildCard(p, l);
  console.log(n, err, l.notes);
  fs.writeFileSync(`${out}/${n}.card.stl`, Buffer.from(F.stl(c)));
  if (l.mesh.length) fs.writeFileSync(`${out}/${n}.label.stl`, Buffer.from(F.stl(l.mesh)));
  fs.writeFileSync(`${out}/${n}.3mf`, Buffer.from(F.threeMF(c, l.mesh, p)));
}
