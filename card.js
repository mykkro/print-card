// Geometry and file export for the filament card. No DOM here, so it also runs in Node.
// Units are mm. Origin is the card's bottom-left corner on the print bed.
(function (root, make) {
  if (typeof module !== 'undefined') module.exports = make;
  else root.FilamentCard = make(root.THREE, root.ClipperLib, root.opentype, root.CARD_FONTS);
})(this, function (THREE, ClipperLib, opentype, FONTS) {
  const SCALE = 1e4;
  const q = v => Math.round(v * SCALE) / SCALE;

  const DEFAULTS = {
    material: 'PLA Silk+', brand: 'BAMBU Lab', name: 'Oro Caramella', extra: '', code: '13405',
    cardColor: '#f2b90c', textColor: '#17171a',
    font: 'Varela Round', textSize: 5.2, lineGap: 1.2, bold: 0.12, textHeight: 0.4, inset: false,
    bars: 7, barFirst: 0.2, barStep: 0.2, barFlip: false, barsWidth: 20,
    width: 80, height: 38, floor: 1.6, rimHeight: 0.4, rim: 2, tab: 9, corner: 3, chamfer: 0.4,
    slot: true, slotWidth: 3, slotLength: 10
  };

  // ---------- small mesh helpers ----------
  // A mesh is a flat list of triangles, each [[x,y,z],[x,y,z],[x,y,z]], wound outward.

  // Vertical wall over p->q with the solid on the LEFT. zp and zq are the heights that must be
  // vertices on each side; both start and end at the same height.
  function wall(out, p, r, zp, zr) {
    let i = 0, j = 0;
    const P = k => [p[0], p[1], zp[k]], R = k => [r[0], r[1], zr[k]];
    while (i < zp.length - 1 || j < zr.length - 1) {
      if (j < zr.length - 1 && (i === zp.length - 1 || zr[j + 1] <= zp[i + 1])) { out.push([P(i), R(j), R(j + 1)]); j++; }
      else { out.push([P(i), R(j), P(i + 1)]); i++; }
    }
  }
  const levels = (lo, hi, extra) =>
    [...new Set([lo, hi, ...extra.filter(z => z > lo && z < hi)])].sort((a, b) => a - b);

  // Flat face with holes. Every contour point ends up as a vertex, so faces meet walls exactly.
  function face(out, outer, holes, z, up) {
    const v = pts => pts.map(p => new THREE.Vector2(p[0], p[1]));
    const pts = [outer, ...holes].flat();
    let tris = THREE.ShapeUtils.triangulateShape(v(outer), holes.map(v));
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    tris = tris.filter(t => Math.abs(cross(...t.map(i => pts[i]))) > 1e-9);
    pts.forEach((p, i) => {          // the triangulator may run an edge past collinear points: split it there
      tris = tris.flatMap(t => {
        if (t.includes(i)) return [t];
        for (let k = 0; k < 3; k++) {
          const a = pts[t[k]], b = pts[t[(k + 1) % 3]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const s = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len);
          if (Math.abs(cross(a, b, p)) / len < 1e-6 && s > 1e-9 && s < 1 - 1e-9)
            return [[t[k], i, t[(k + 2) % 3]], [i, t[(k + 1) % 3], t[(k + 2) % 3]]];
        }
        return [t];
      });
    });
    for (const t of tris) {
      const [a, b, c] = t.map(i => pts[i]);
      const ccw = cross(a, b, c) > 0;
      const tri = [a, b, c].map(p => [p[0], p[1], z]);
      out.push(ccw === up ? tri : [tri[0], tri[2], tri[1]]);
    }
  }

  // Counter-clockwise rounded rectangle; `inset` shrinks it but keeps the point count.
  function roundRect(x0, y0, x1, y1, r, inset, seg) {
    const pts = [];
    [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]].forEach(([cx, cy, a0]) => {
      for (let i = 0; i <= seg; i++) {
        const a = (a0 + 90 * i / seg) * Math.PI / 180;
        pts.push([q(cx + (r - inset) * Math.cos(a)), q(cy + (r - inset) * Math.sin(a))]);
      }
    });
    return pts;
  }

  // ---------- layout ----------
  function layout(p) {
    const top = q(p.floor + p.rimHeight);
    const bx1 = q(p.width - p.tab), bx0 = q(bx1 - p.barsWidth);
    const label = { x0: q(p.rim), y0: q(p.rim), x1: q(bx0 - p.rim), y1: q(p.height - p.rim) };
    const heights = Array.from({ length: p.bars }, (_, i) => q(p.barFirst + i * p.barStep));
    if (p.barFlip) heights.reverse();
    const y0 = p.rim, y1 = p.height - p.rim;
    const ys = Array.from({ length: p.bars + 1 }, (_, i) => q(y1 - (y1 - y0) * i / p.bars));
    return { top, label, bars: { x0: bx0, x1: bx1, ys, heights } };
  }

  function check(p) {
    const e = [], L = layout(p), max = Math.max(...L.bars.heights), min = Math.min(...L.bars.heights);
    for (const k of Object.keys(DEFAULTS))
      if (typeof DEFAULTS[k] === 'number' && !Number.isFinite(p[k])) return ['Fill in every number field.'];
    if (!Number.isInteger(p.bars) || p.bars < 1 || p.bars > 20) return ['Use between 1 and 20 bars.'];
    if (p.floor <= 0 || p.rimHeight < 0 || p.textHeight <= 0 || p.rim < 0.4) e.push('Floor and label height must be above 0, and the frame at least 0.4 mm wide.');
    if (p.inset && q(L.top - p.textHeight) < 0.2) e.push(`An inset label ${p.textHeight} mm deep leaves too little card under it. Use a lower label height.`);
    if (min <= 0) e.push('The thinnest bar must be thicker than 0.');
    if (max > L.top) e.push(`The thickest bar (${max} mm) is taller than the card (${L.top} mm). Raise the floor or use fewer bars.`);
    if (p.height - 2 * p.rim < 5 || L.label.x1 - L.label.x0 < 5) e.push('There is no room left for the label. Make the card larger or the bars narrower.');
    if (p.barsWidth < 1) e.push('Bars must be at least 1 mm wide.');
    if (p.tab < 0.4) e.push('The right end must be at least 0.4 mm wide.');
    if (p.corner < 0.2 || p.corner > Math.min(p.height, p.width) / 2 - 0.1) e.push('Corner radius must be between 0.2 mm and half the card height.');
    else if (p.corner > p.rim && p.corner - Math.SQRT2 * (p.corner - p.rim) < p.chamfer + 0.3) e.push('The corner radius cuts into the label area. Reduce it or widen the frame.');
    if (p.chamfer < 0 || p.chamfer > Math.min(L.top / 2 - 0.05, p.rim - 0.2)) e.push('The edge chamfer is too large for this card.');
    if (p.slot) {
      if (p.slotWidth < 0.5 || p.slotLength < p.slotWidth) e.push('The hole must be longer than it is wide.');
      if (p.slotWidth > p.tab - 2 * (p.chamfer + 0.6)) e.push('The hole is too wide for the right end.');
      if (p.slotLength > p.height - 2 * slotInset(p)) e.push('The hole is too long for this card.');
    }
    return e;
  }
  const slotInset = p => Math.max(p.rim + 1, p.corner);

  // ---------- card body ----------
  // `label` is buildLabel's result; an inset label needs matching pockets cut into the card.
  function buildCard(p, label) {
    const out = [], L = layout(p), T = L.top;
    const c = Math.max(0, Math.min(p.chamfer, p.corner - 0.05));
    const ring = d => roundRect(0, 0, p.width, p.height, p.corner, d, 10);
    const rings = c > 0 ? [[ring(c), 0], [ring(0), q(c)], [ring(0), q(T - c)], [ring(c), T]] : [[ring(0), 0], [ring(0), T]];
    for (let k = 0; k < rings.length - 1; k++) {
      const [A, za] = rings[k], [B, zb] = rings[k + 1], n = A.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = [...A[i], za], b = [...A[j], za], d = [...B[j], zb], e = [...B[i], zb];
        out.push([a, b, d], [a, d, e]);
      }
    }
    const edge = rings[0][0], holesTop = [], holesBottom = [];

    if (p.slot) {
      const cx = p.width - p.tab / 2, y1 = p.height - slotInset(p);
      const s = roundRect(cx - p.slotWidth / 2, y1 - p.slotLength, cx + p.slotWidth / 2, y1, p.slotWidth / 2 - 0.001, 0, 10).reverse();
      s.forEach((a, i) => wall(out, a, s[(i + 1) % s.length], [0, T], [0, T]));
      holesTop.push(s); holesBottom.push(s);
    }

    const { x0, y0, x1, y1 } = L.label, F = p.inset ? T : q(p.floor);  // inset: the label area is level with the frame
    const box = [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];          // clockwise: solid on the left
    holesTop.push(box);
    if (F < T) box.forEach((a, i) => wall(out, a, box[(i + 1) % 4], [F, T], [F, T]));
    if (p.inset) {
      const z = label.z0;
      face(out, [...box].reverse(), label.shapes.map(s => [...s.outer].reverse()), T, true);
      for (const { outer, holes } of label.shapes) {
        for (const c of [outer, ...holes]) {
          const k = [...c].reverse();
          k.forEach((a, i) => wall(out, a, k[(i + 1) % k.length], [z, T], [z, T]));
        }
        face(out, outer, holes, z, true);                        // pocket floor
        for (const h of holes) face(out, [...h].reverse(), [], T, true);   // islands such as the middle of an O
      }
    } else face(out, [...box].reverse(), [], F, true);

    const B = L.bars, h = B.heights, n = h.length;
    const near = j => [h[j - 1], h[j]].filter(z => z !== undefined);
    for (let i = 0; i < n; i++) {
      const t = B.ys[i], b = B.ys[i + 1], z = h[i];
      const up = levels(z, T, near(i)), lo = levels(z, T, near(i + 1)), flat = levels(z, T, []);
      wall(out, [B.x0, b], [B.x0, t], lo, up);
      wall(out, [B.x1, t], [B.x1, b], up, lo);
      if (i === 0) wall(out, [B.x0, t], [B.x1, t], flat, flat);
      if (i === n - 1) wall(out, [B.x1, b], [B.x0, b], flat, flat);
      else if (h[i + 1] > z) wall(out, [B.x1, b], [B.x0, b], [z, h[i + 1]], [z, h[i + 1]]);
      else if (h[i + 1] < z) wall(out, [B.x0, b], [B.x1, b], [h[i + 1], z], [h[i + 1], z]);
      face(out, [[B.x0, b], [B.x1, b], [B.x1, t], [B.x0, t]], [], z, true);
    }
    holesTop.push([...[...B.ys].reverse().map(y => [B.x0, y]), ...B.ys.map(y => [B.x1, y])]);
    face(out, edge, holesTop, T, true);
    face(out, edge, holesBottom, 0, false);
    return out;
  }

  // ---------- label ----------
  const parsed = {};
  function fontSet(name) {
    return parsed[name] ||= FONTS[name].map(b64 => {
      const s = atob(b64), u = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      return opentype.parse(u.buffer);
    });
  }

  // One line at size 1: glyph outlines as polylines, plus the ink extent.
  function shapeLine(text, set, missing) {
    const paths = [];
    let x = 0, prev = null, min = Infinity, max = -Infinity;
    for (const ch of text) {
      const f = set.find(f => f.charToGlyphIndex(ch) > 0);
      if (!f) { missing.add(ch); continue; }
      const g = f.charToGlyph(ch), k = 1 / f.unitsPerEm;
      if (prev && prev.f === f) x += f.getKerningValue(prev.g, g) * k;
      let cur = null, at = [0, 0];
      const add = (px, py) => { cur.push([px, py]); min = Math.min(min, px); max = Math.max(max, px); at = [px, py]; };
      for (const c of g.getPath(x, 0, 1).commands) {
        if (c.type === 'M') { cur = []; paths.push(cur); add(c.x, -c.y); }
        else if (c.type === 'L') add(c.x, -c.y);
        else if (c.type === 'Q' || c.type === 'C') {
          const [ax, ay] = at, N = 8;
          for (let i = 1; i <= N; i++) {
            const t = i / N, u = 1 - t;
            if (c.type === 'Q') add(u * u * ax + 2 * u * t * c.x1 + t * t * c.x, -(u * u * -ay + 2 * u * t * c.y1 + t * t * c.y));
            else add(u ** 3 * ax + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, -(u ** 3 * -ay + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y));
          }
        }
      }
      x += g.advanceWidth * k;
      prev = { f, g };
    }
    return { paths, min, max };
  }

  function buildLabel(p) {
    const out = [], notes = [], missing = new Set(), L = layout(p).label;
    const set = fontSet(p.font), pad = 1.6, CAP = 0.72;
    const W = L.x1 - L.x0 - 2 * pad - 2 * p.bold, H = L.y1 - L.y0 - 2 * pad - 2 * p.bold;
    // Five fixed rows: an empty one leaves a gap. Empty rows at the end take no room.
    const rows = [p.material, p.brand, p.name, p.extra, p.code].map(s => s.trim());
    while (rows.length && !rows[rows.length - 1]) rows.pop();
    if (!rows.length) return { mesh: out, shapes: [], z0: 0, notes: ['The label is empty.'] };
    const need = CAP + (rows.length - 1) * p.lineGap;
    let size = p.textSize;
    if (size * need > H) { size = H / need; notes.push(`Text reduced to ${size.toFixed(1)} mm so that all lines fit.`); }
    const all = [];
    const place = (text, base) => {
      const s = shapeLine(text.trim(), set, missing);
      if (!s.paths.length) return;
      let k = size;
      if ((s.max - s.min) * k > W) { k = W / (s.max - s.min); notes.push(`“${text.trim()}” reduced to ${k.toFixed(1)} mm to fit the width.`); }
      const x = L.x0 + pad + p.bold;
      for (const c of s.paths) all.push(c.map(([a, b]) => ({ X: Math.round((x + (a - s.min) * k) * SCALE), Y: Math.round((base + b * k) * SCALE) })));
    };
    const first = L.y1 - pad - p.bold - CAP * size;
    rows.forEach((t, i) => t && place(t, first - i * p.lineGap * size));
    if (missing.size) notes.push(`This font has no ${[...missing].join(' ')} character, so it was left out.`);

    const C = ClipperLib, NZ = C.PolyFillType.pftNonZero;
    const union = (paths, tree) => {
      const c = new C.Clipper(); c.StrictlySimple = true;
      c.AddPaths(paths, C.PolyType.ptSubject, true);
      const r = tree ? new C.PolyTree() : new C.Paths();
      c.Execute(C.ClipType.ctUnion, r, NZ, NZ);
      return r;
    };
    let shapes = union(all);
    if (p.bold > 0) {
      const o = new C.ClipperOffset(2, 0.01 * SCALE), r = new C.Paths();
      o.AddPaths(shapes, C.JoinType.jtRound, C.EndType.etClosedPolygon);
      o.Execute(r, p.bold * SCALE);
      shapes = r;
    }
    shapes = C.Clipper.CleanPolygons(shapes, 0.004 * SCALE).filter(s => s.length > 2);
    const z1 = p.inset ? layout(p).top : q(p.floor + p.textHeight), z0 = q(z1 - p.textHeight), solids = [];
    for (const ex of C.JS.PolyTreeToExPolygons(union(shapes, true))) {
      const pts = (c, ccw) => { const a = c.map(v => [v.X / SCALE, v.Y / SCALE]); return C.Clipper.Orientation(c) === ccw ? a : a.reverse(); };
      const outer = pts(ex.outer, true), holes = ex.holes.map(h => pts(h, false));
      solids.push({ outer, holes });
      for (const c of [outer, ...holes]) c.forEach((a, i) => wall(out, a, c[(i + 1) % c.length], [z0, z1], [z0, z1]));
      face(out, outer, holes, z1, true);
      face(out, outer, holes, z0, false);
    }
    return { mesh: out, shapes: solids, z0, notes };
  }

  // ---------- files ----------
  function stl(...meshes) {
    const tris = meshes.flat(), buf = new ArrayBuffer(84 + tris.length * 50), d = new DataView(buf);
    [...'Filament card, units mm'].forEach((c, i) => d.setUint8(i, c.charCodeAt(0)));
    d.setUint32(80, tris.length, true);
    let o = 84;
    for (const [a, b, c] of tris) {
      const u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
      for (const x of [...n.map(x => x / l), ...a, ...b, ...c]) { d.setFloat32(o, x, true); o += 4; }
      o += 2;
    }
    return buf;
  }

  // Two named parts in one object. Metadata/model_settings.config is what Bambu Studio and OrcaSlicer
  // read to give each part its own filament: card = 1, label = 2.
  function threeMF(card, label, p) {
    const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
    const mesh = tris => {
      const ids = new Map(), vs = [];
      const id = v => { const k = v.join(); if (!ids.has(k)) { ids.set(k, vs.length); vs.push(`<vertex x="${v[0]}" y="${v[1]}" z="${v[2]}"/>`); } return ids.get(k); };
      const ts = tris.map(t => { const [a, b, c] = t.map(id); return `<triangle v1="${a}" v2="${b}" v3="${c}"/>`; });
      return `<mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh>`;
    };
    const title = esc([p.code, p.name].map(s => s.trim()).filter(Boolean).join(' ') || 'Filament card');
    const parts = [['Card', card], ['Label', label]].filter(x => x[1].length);
    const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>
<basematerials id="10"><base name="Card" displaycolor="${p.cardColor.toUpperCase()}FF"/><base name="Label" displaycolor="${p.textColor.toUpperCase()}FF"/></basematerials>
${parts.map(([n, m], i) => `<object id="${i + 1}" name="${n}" type="model" pid="10" pindex="${i}">${mesh(m)}</object>`).join('\n')}
<object id="3" name="${title}" type="model"><components>${parts.map((_, i) => `<component objectid="${i + 1}"/>`).join('')}</components></object>
</resources><build><item objectid="3"/></build></model>`;
    return zip({
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="config" ContentType="text/xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      '3D/3dmodel.model': model,
      'Metadata/model_settings.config': `<?xml version="1.0" encoding="UTF-8"?>
<config>
<object id="3"><metadata key="name" value="${title}"/><metadata key="extruder" value="1"/>
${parts.map(([n], i) => `<part id="${i + 1}" subtype="normal_part"><metadata key="name" value="${n}"/><metadata key="extruder" value="${i + 1}"/></part>`).join('\n')}
</object>
</config>`
    });
  }

  function zip(files) {                 // uncompressed zip
    const enc = new TextEncoder(), body = [], dir = [];
    let at = 0;
    const crc = u => { let c = -1; for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
    const rec = f => { const u = new Uint8Array(f.reduce((s, x) => s + x[0], 0)), d = new DataView(u.buffer); let o = 0; for (const [n, v] of f) { n === 2 ? d.setUint16(o, v, true) : d.setUint32(o, v, true); o += n; } return u; };
    for (const [name, text] of Object.entries(files)) {
      const n = enc.encode(name), u = enc.encode(text), common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc(u)], [4, u.length], [4, u.length], [2, n.length], [2, 0]];
      const head = rec([[4, 0x04034b50], ...common]);
      dir.push(rec([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), n);
      body.push(head, n, u);
      at += head.length + n.length + u.length;
    }
    const size = dir.reduce((s, x) => s + x.length, 0), k = dir.length / 2;
    const parts = [...body, ...dir, rec([[4, 0x06054b50], [2, 0], [2, 0], [2, k], [2, k], [4, size], [4, at], [2, 0]])];
    const all = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
    let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
    return all.buffer;
  }

  return { DEFAULTS, layout, check, buildCard, buildLabel, stl, threeMF };
});
