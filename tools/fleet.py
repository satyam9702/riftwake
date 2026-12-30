"""blender -b -t 2 -P tools/fleet.py — build the original ships, one mesh per class."""

import bpy, bmesh, math, random, os
from math import sin, cos, pi

bpy.ops.wm.read_factory_settings(use_empty=True)


def hull(name, low=False):
    random.seed(name)
    small = name in ("fighter", "bomber", "interceptor")
    dark = name in ("bomber", "destroyer", "dread", "interceptor")
    main = 0x56617B if dark else 0xDCE6EA
    secondary = 0x323A51 if dark else 0x8497A9
    metal = 0x283445
    black = 0x0B1422
    accent = 0xEC293D if dark else 0xFF642C
    light = 0xFF4732 if dark else 0x3BEAFF
    verts = []
    faces = []
    colors = []

    def form(pts, fs, c):
        if low and (
            len(pts) > 20 or max(q[2] for q in pts) - min(q[2] for q in pts) < 1.95
        ):
            return
        off = len(verts)
        verts.extend((x, -z, y) for x, y, z in pts)
        faces.extend(tuple(i + off for i in f) for f in fs)
        colors.extend([c] * len(pts))

    def panel(outline, y, h, c, bevel=0.1, dy=0):
        n = len(outline)
        mx = sum(p[0] for p in outline) / n
        mz = sum(p[1] for p in outline) / n
        r = min(
            max(abs(p[0] - mx) for p in outline), max(abs(p[1] - mz) for p in outline)
        )
        k = 1 - min(0.34, bevel / max(r, 0.01))
        pts = (
            [(x, y + dy * z, z) for x, z in outline]
            + [(x, y + h * 0.68 + dy * z, z) for x, z in outline]
            + [
                (mx + (x - mx) * k, y + h + dy * z, mz + (z - mz) * k)
                for x, z in outline
            ]
        )
        fs = [list(reversed(range(n))), list(range(2 * n, 3 * n))]
        for a in (0, n):
            for i in range(n):
                j = (i + 1) % n
                fs.append((a + i, a + j, a + j + n, a + i + n))
        form(pts, fs, c)

    def box(x, y, z, w, h, d, c, b=0.05):
        panel(
            [
                (x - w / 2, z - d / 2),
                (x + w / 2, z - d / 2),
                (x + w / 2, z + d / 2),
                (x - w / 2, z + d / 2),
            ],
            y,
            h,
            c,
            b,
        )

    def cone(x, y, z, r, r2, d, c, n=12):
        pts = [
            (x + cos(i * 2 * pi / n) * rad, y + sin(i * 2 * pi / n) * rad, t)
            for t, rad in [(z, r), (z + d, r2)]
            for i in range(n)
        ]
        form(
            pts,
            [list(reversed(range(n))), list(range(n, 2 * n))]
            + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)],
            c,
        )

    def pipe(x, y, z, r):
        cone(x, y, z - 3 * r, r, 1.08 * r, 2.6 * r, metal)
        for i in range(4):
            cone(
                x, y, z - (i * 0.37 + 0.53) * r, 1.14 * r, 1.12 * r, 0.18 * r, secondary
            )
        cone(x, y, z - 0.35 * r, 1.14 * r, 1 * r, 0.35 * r, black)
        cone(x, y, z - 0.03 * r, 0.87 * r, 0.79 * r, 0.08 * r, light)
        cone(x, y, z, 0.65 * r, 0.58 * r, 0.1 * r, 0xF6FEFF)

    if small:
        w = {"fighter": 1, "bomber": 0.76, "interceptor": 1.06}[name]
        panel(
            [
                (-0.3, -10),
                (0.3, -10),
                (2, 0),
                (2.15, 6.5),
                (0, 8),
                (-2.15, 6.5),
                (-2, 0),
            ],
            -0.76,
            1.63,
            secondary,
            0.14,
        )
        panel(
            [
                (-0.33, -10.2),
                (0.33, -10.2),
                (1.22, 0),
                (0.85, 5),
                (-0.85, 5),
                (-1.22, 0),
            ],
            0.3,
            1,
            main,
            0.16,
            0.05,
        )
        panel(
            [(0, -5.7), (0.91, -2.7), (0.82, 0.25), (-0.82, 0.25), (-0.91, -2.7)],
            1,
            1.03,
            black,
            0.27,
            0.1,
        )
        for a in (-1, 1):

            def wing(pts, y, h, c, b=0.08):
                panel([(a * x * w, z) for x, z in pts], y, h, c, b)

            end = -4 if name == "interceptor" else 5.4
            wing(
                [(1, -5), (3, -3.7), (9, end), (9, end + 1.65), (3, 6.5), (1, 6)],
                -0.47,
                0.81,
                metal,
            )
            wing(
                [
                    (1.8, -4.62),
                    (3.22, -3.61),
                    (8.96, end + 0.04),
                    (8.9, end + 1.27),
                    (3.35, 5.22),
                ],
                0.2,
                0.26,
                main,
            )
            wing(
                [(3.6, -2.94), (4.25, -2.12), (4.25, 5.29), (3.6, 5.24)],
                0.45,
                0.035,
                accent,
                0.01,
            )
            for t in range(4):
                box(
                    a * (4.92 + t * 0.25) * w,
                    0.46,
                    3.36,
                    0.12,
                    0.025,
                    1.5,
                    secondary,
                    0.01,
                )
            box(a * 8.36 * w, 0.1, end - 0.35, 0.46, 0.48, 3.71, secondary)
            cone(a * 8.36 * w, 0.35, end - 3.15, 0.1, 0.18, 1.8, metal)
            wing(
                [(1.3, -3.8), (2, -5.9), (3.15, 0.1), (3.27, 6.55), (1.3, 7.36)],
                -0.78,
                1.96,
                main,
                0.18,
            )
            wing(
                [(1.41, -2.8), (1.65, -3.6), (2.04, 6.21), (1.59, 6.8)],
                1.17,
                0.04,
                accent,
                0.02,
            )
            for j in range(6):
                box(a * 2.32 * w, 1.18, 2.25 + j * 0.42, 0.65, 0.07, 0.17, metal)
            pipe(a * 1.92, -0.03, 8.12, 1.02)
            pipe(a * 5.87 * w, -0.05, 6.05, 0.48)
            box(a * 2.85 * w, 1, 5, 0.28, 1.46, 3.33, secondary, 0.24)
            if name == "bomber":
                box(a * 4.6, -1.42, 2.65, 2.6, 2.6, 9, main, 0.22)
                pipe(a * 4.62, 0.04, 7.58, 1.24)
                box(a * 4.6, 1.16, 3.5, 2.28, 0.09, 1, accent)
            for i in range(20):
                box(
                    a * random.uniform(1.38, 2.59) * w,
                    1.18,
                    random.uniform(0.45, 5.7),
                    random.uniform(0.04, 0.18),
                    0.052,
                    random.uniform(0.05, 0.32),
                    random.choice([secondary, metal]),
                )
        # Recessed heat exchangers, ablative engine collars and light rails.
        for side in (-1, 1):
            x = 1.92 * side
            for i in range(8):
                theta = i * pi / 4
                cone(x + .976*cos(theta), -.03 + .976*sin(theta), 6.3, .09, .075, 1.66, secondary, 6)
            box(side*2.83*w, 2.46, 5, .28, .046, 2.84, accent, .01)
            box(side*2.83*w, 2.49, 6.06, .19, .04, .32, light, 0)
            box(side*1.94*w, 1.18, .2, .69, .06, 2.5, black)
            for j in range(9):
                box(side*1.94*w, 1.23, -.75 + .238*j, .65, .09, .12, secondary, .028)
            box(side*8.36*w, .58, end-.85, .25, .06, .48, light)
            for k in range(4):
                box(side*(3.02+k*.29)*w, .459, 4.58, .15, .032, .8, black, .01)
        box(0, 1.56, 4.46, 0.75, 0.22, 4, metal)
        for i in range(8):
            box(0, 1.775, 2.92+i*.39, .67, .058, .135, secondary, .02)
        box(0,1.77,6.21,.48,.059,.12,light)
    else:
        wide = name in ("dread", "carrier")
        f = 1.32 if wide else 1
        panel(
            [
                (-1, -10),
                (1, -10),
                (2.6 * f, 1.1),
                (2.1 * f, 8.42),
                (-2.1 * f, 8.42),
                (-2.6 * f, 1.1),
            ],
            -1.16,
            2.09,
            metal,
            0.26,
        )
        for a in (-1, 1):

            def plate(pts, y, h, c, b=0.08):
                panel([(a * x * f, z) for x, z in pts], y, h, c, b)

            plate(
                [(0.18, -10.2), (1.39, -9.25), (2.24, -2.83), (2.54, 7.6), (0.24, 8.1)],
                -0.94,
                2.12,
                main,
                0.18,
            )
            plate(
                [(1.54, -3.2), (3.82, 1.4), (4.53, 6.8), (1.55, 6.22)],
                -0.51,
                1.21,
                secondary,
            )
            plate(
                [(1.65, -2.5), (3.66, 1.46), (4.36, 6.1), (1.87, 5.31)],
                0.66,
                0.27,
                main,
            )
            box(a * 1.22 * f, 1.16, 1.84, 0.26, 0.036, 10, accent)
            for i in range(12):
                box(a * 1.78 * f, 1.166, -1.4 + 0.68 * i, 0.62, 0.055, 0.11, metal)
            for i in range(7):
                box(
                    a * 0.7 * f,
                    1.17,
                    -6.98 + i * 1.97,
                    0.87,
                    0.092,
                    1.83,
                    random.choice([main, secondary]),
                    0.05,
                )
            if name == "dread":
                box(5.6 * a, -0.44, 0.7, 8, 0.99, 1.8, metal)
                box(7.57 * a, 0.2, 1.26, 2.84, 0.61, 3.14, accent)
                plate(
                    [(2, -6), (3, -7.84), (3.87, 1.2), (2, 5)], -0.91, 1.85, secondary
                )
            if name == "carrier":
                box(a * 4.66, -0.88, 1, 1.68, 2.25, 12, secondary)
                box(a * 4.66, 1.38, 1, 1.4, 0.1, 11.45, metal)
                for j in (-1, 1):
                    box(a * 4.66 + j * 0.6, 1.48, 1, 0.08, 0.03, 11, light)
            for i in range(64 if wide else 28):
                z = random.uniform(-4.2, 6.79)
                box(
                    random.uniform(0.29, 1.46) * a * f,
                    1.23,
                    z,
                    random.uniform(0.04, 0.29),
                    random.uniform(0.05, 0.22),
                    random.uniform(0.1, 0.75),
                    random.choice([main, secondary, metal, black]),
                )
            for i in range(25):
                box(a * 0.25, 1.29, random.uniform(-7, 7), 0.073, 0.026, 0.116, light)
            for j in (1, 2):
                pipe(a * (0.63 if j == 1 else 1.87) * f, 0, 9.24, 0.72 * f)
        box(0, 1.17, 3.05, 1.13, 1.02, 5, secondary)
        box(0, 2.14, 3.49, 2.27, 0.68, 2.6, main)
        box(0, 2.54, 2.17, 1.93, 0.13, 0.17, light)
        for a in (-1, 1):
            # Secondary hull plumbing, lit observation decks and escape pods.
            box(a*1.12, 2.28, 3.54, .06, .29, 2.15, black)
            for i in range(9):
                box(a*1.156, 2.33, 2.61+.22*i, .024, .13, .14, light, .005)
            for lane in range(2):
                cone(a*(2.45+.18*lane)*f, .98, .32, .081, .084, 4.78, metal, 7)
            for i in range(8):
                z = 1.36+.51*i
                box(a*3.02*f, .91, z, .54, .17, .38, secondary)
                box(a*3.02*f, 1.08, z, .32, .024, .11, light if i%3 else accent, .006)
            for i in range(6):
                box(a*1.94*f,1.17,-2.36+i*.23,.46,.135,.115,metal,.02)
        for a in (-0.4, 0.3, 0.7):
            box(a, 2.7, 3.62, 0.08, 1.76 + a, 0.14, metal)
    if low:
        name += "Lod"
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    col = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    for i, c in enumerate(colors):
        col.data[i].color_srgb = [((c >> s) & 255) / 255 for s in (16, 8, 0)] + [1]
    mesh.color_attributes.active_color = col
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)


for name in [
    "fighter",
    "frigate",
    "dread",
    "destroyer",
    "bomber",
    "interceptor",
    "carrier",
]:
    hull(name)
    hull(name, True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "../public/fleet.glb"
    ),
    export_all_vertex_colors=True,
    export_vertex_color="ACTIVE",
    export_materials="NONE",
)
