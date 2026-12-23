import sys, glob, trimesh
bad = 0
for f in sorted(glob.glob(sys.argv[1] + '/*.stl')):
    m = trimesh.load(f)
    ok = m.is_watertight and m.is_winding_consistent and m.volume > 0
    bad += not ok
    print('ok ' if ok else 'BAD', f.split('/')[-1], m.extents.round(3), 'z0', m.bounds[0][2].round(3), 'vol', round(m.volume, 2))
c = trimesh.load(sys.argv[1] + '/default.card.stl')
o = [[60, 34 * (6.5 - i) / 7 + 2, 9] for i in range(7)]
print('bars', [round(float(c.ray.intersects_location([p], [[0, 0, -1]])[0][:, 2].max()), 3) for p in o])
a, b, solid = (trimesh.load(sys.argv[1] + f) for f in ('/inset.card.stl', '/inset.label.stl', '/empty.card.stl'))
fits = abs(a.volume + b.volume - solid.volume) < 1e-2 and abs(a.bounds[1][2] - b.bounds[1][2]) < 1e-6
print('inset label fills its pocket exactly and ends level with the frame:', fits)
sys.exit(bad + (not fits))
