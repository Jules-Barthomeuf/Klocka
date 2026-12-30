# Le fabricant des visites virtuelles (28 déc. 2026, Jules : « exactement la même qualité que celle de Nancy, mais plus
# rapidement : 15 à 20 minutes, à terme 5 »). Claude n'écrit plus la scène à la main : il écrit une fiche (fiche.json,
# quelques Ko : contours, cloisons, sols, plafond, lumières, mobilier, points de vue) et ce script fait le reste dans
# Blender, toujours de la même façon : la scène, les panoramas à 360° (Cycles sur le processeur graphique, débruités),
# les maquettes par niveau, visite.json, les vraies photos. Le format est celui de l'afficheur
# (src/lib/visite-3d-moteur.js) et de server/visite-3d.js (visiteValide). Recette : docs/recette-visite-3d.md.
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/visite-3d/fabriquer.py -- <fiche.json> <sortie/> \
#       [--photos <dossier des photos>] [--seulement salle1,salle2] [--brouillon]
#
# --seulement : ne rend que ces points de vue (une retouche : seules les pièces touchées) ; --brouillon : 1024 px et peu
# d'échantillons, pour vérifier une fiche en une minute avant le vrai rendu.
#
# Repères : la fiche est en mètres, x vers la droite et y vers le bas du plan (comme le SVG du plan), z vers le haut.
# Blender garde ces axes ; l'image est retournée à l'écriture pour tomber juste dans l'afficheur.

import bpy, bmesh, sys, os, json, math, time, random, base64, struct, shutil, hashlib
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FICHE, SORTIE = ARGS[0], ARGS[1]
OPT = {ARGS[i][2:]: (ARGS[i + 1] if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--') else True) for i in range(2, len(ARGS)) if ARGS[i].startswith('--')}
BROUILLON = bool(OPT.get('brouillon'))
SEULEMENT = set(str(OPT['seulement']).split(',')) if OPT.get('seulement') else None
F = json.load(open(FICHE))
T0 = time.time()
def dire(*a): print('[fabriquer %5.1fs]' % (time.time() - T0), *a, flush=True)

# --- Couleurs et matières -----------------------------------------------------------------------------------------
def rgb(h, defaut='#808080'):
    h = (h or defaut).lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)

MATS = {}
def mat(cle, couleur, rugosite=0.6, metal=0.0, emission=0.0, verre=False, matiere=None, echelle=1.0):
    k = (cle, couleur, rugosite, metal, emission, verre, matiere, echelle)
    if k in MATS: return MATS[k]
    m = bpy.data.materials.new(cle)
    m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']
    c = rgb(couleur)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rugosite
    b.inputs['Metallic'].default_value = metal
    if emission:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = emission
    if verre:
        b.inputs['Transmission Weight'].default_value = 1.0
        b.inputs['Roughness'].default_value = 0.02
        b.inputs['IOR'].default_value = 1.45
        b.inputs['Base Color'].default_value = (0.92, 0.95, 0.96, 1)
        # Une vitre mince : ce qui est derrière passe tout droit (le soleil aussi), avec un reflet selon l'angle. Bien moins
        # de bruit et de calcul qu'un vrai bloc de verre.
        tr = N.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (0.93, 0.96, 0.96, 1)
        gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.02
        fr = N.new('ShaderNodeLayerWeight'); fr.inputs['Blend'].default_value = 0.12
        mx = N.new('ShaderNodeMixShader'); L.new(fr.outputs['Fresnel'], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2])
        L.new(mx.outputs[0], N['Material Output'].inputs['Surface'])
    coord = None
    def tc():
        nonlocal coord
        if coord is None:
            t = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
            mp.inputs['Scale'].default_value = (echelle, echelle, echelle)
            L.new(t.outputs['Object'], mp.inputs['Vector']); coord = mp.outputs['Vector']
        return coord
    def varier(fac_out, ecart=0.12):
        # la couleur de base, plus claire ou plus sombre selon fac_out (0..1)
        r = N.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].color = tuple(max(0, x * (1 - ecart)) for x in c[:3]) + (1,)
        r.color_ramp.elements[1].color = tuple(min(1, x * (1 + ecart)) for x in c[:3]) + (1,)
        L.new(fac_out, r.inputs['Fac']); L.new(r.outputs['Color'], b.inputs['Base Color'])
    if matiere in ('beton', 'beton_cire', 'resine'):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.0; n.inputs['Detail'].default_value = 8
        L.new(tc(), n.inputs['Vector']); varier(n.outputs['Fac'], 0.18 if matiere == 'beton' else 0.10)
    elif matiere == 'parquet':
        br = N.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 1.0
        br.offset = 0.5; br.squash = 1.0
        br.inputs['Brick Width'].default_value = 1.2; br.inputs['Row Height'].default_value = 0.14; br.inputs['Mortar Size'].default_value = 0.003
        br.inputs['Color1'].default_value = c; br.inputs['Color2'].default_value = tuple(x * 0.82 for x in c[:3]) + (1,)
        br.inputs['Mortar'].default_value = tuple(x * 0.5 for x in c[:3]) + (1,)
        L.new(tc(), br.inputs['Vector']); L.new(br.outputs['Color'], b.inputs['Base Color'])
    elif matiere in ('carrelage', 'tomettes', 'dalles_sol'):
        br = N.new('ShaderNodeTexBrick'); br.offset = 0.0
        taille = 0.6 if matiere == 'carrelage' else (0.2 if matiere == 'tomettes' else 0.5)
        br.inputs['Scale'].default_value = 1.0; br.inputs['Brick Width'].default_value = taille; br.inputs['Row Height'].default_value = taille
        br.inputs['Mortar Size'].default_value = 0.004
        br.inputs['Color1'].default_value = c; br.inputs['Color2'].default_value = tuple(x * 0.93 for x in c[:3]) + (1,)
        br.inputs['Mortar'].default_value = tuple(min(1, x * 1.1 + 0.05) for x in c[:3]) + (1,)
        L.new(tc(), br.inputs['Vector']); L.new(br.outputs['Color'], b.inputs['Base Color'])
    elif matiere == 'moquette':
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 180; L.new(tc(), n.inputs['Vector']); varier(n.outputs['Fac'], 0.25)
    elif matiere == 'bac_acier':
        w = N.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 1.6; w.bands_direction = 'X'
        L.new(tc(), w.inputs['Vector'])
        bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.5
        L.new(w.outputs['Fac'], bu.inputs['Height']); L.new(bu.outputs['Normal'], b.inputs['Normal'])
    elif matiere == 'brique':
        br = N.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 1.0
        br.inputs['Brick Width'].default_value = 0.24; br.inputs['Row Height'].default_value = 0.075; br.inputs['Mortar Size'].default_value = 0.01
        br.inputs['Color1'].default_value = c; br.inputs['Color2'].default_value = tuple(x * 0.85 for x in c[:3]) + (1,)
        br.inputs['Mortar'].default_value = (0.7, 0.68, 0.64, 1)
        L.new(tc(), br.inputs['Vector']); L.new(br.outputs['Color'], b.inputs['Base Color'])
    elif matiere == 'pierre':
        v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 2.2; L.new(tc(), v.inputs['Vector']); varier(v.outputs['Distance'], 0.15)
    MATS[k] = m
    return m

# --- Géométrie ----------------------------------------------------------------------------------------------------
COLL = None
# Toute la géométrie s'accumule par (matière, groupe) puis devient un objet par paire à la fin (fusionner) : quelques
# dizaines d'objets au lieu de milliers, la scène se prépare en une fraction du temps à chaque rendu.
BUF = {}
def objet(nom, verts, faces, m, groupe='decor', uvs=None):
    b = BUF.setdefault((m.name, groupe), {'m': m, 'v': [], 'f': [], 'uv': []})
    k = len(b['v'])
    for i, f in enumerate(faces): b['uv'].extend(uvs[i] if uvs else ((0.0, 0.0),) * len(f))
    b['v'].extend(tuple(v) for v in verts)
    b['f'].extend(tuple(i + k for i in f) for f in faces)

def fusionner():
    for (nm, groupe), b in BUF.items():
        me = bpy.data.meshes.new(nm)
        me.from_pydata(b['v'], [], b['f'])
        couche = me.uv_layers.new(name='uv')
        couche.data.foreach_set('uv', [x for q in b['uv'] for x in q])
        me.update()
        o = bpy.data.objects.new(nm, me)
        o.data.materials.append(b['m'])
        o['groupe'] = groupe
        COLL.objects.link(o)
    BUF.clear()

def pave(nom, x, y, z, l, p, h, m, rot=0.0, groupe='mobilier'):
    """Un pavé centré en (x, y) au sol z, de largeur l (le long de rot), profondeur p, hauteur h."""
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    pts = []
    for dz in (0, h):
        for dx, dy in ((-l / 2, -p / 2), (l / 2, -p / 2), (l / 2, p / 2), (-l / 2, p / 2)):
            pts.append((x + dx * ca - dy * sa, y + dx * sa + dy * ca, z + dz))
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return objet(nom, pts, faces, m, groupe)

def cylindre(nom, x, y, z, r, h, m, n=20, groupe='mobilier'):
    pts = [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z + dz) for dz in (0, h) for i in range(n)]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return objet(nom, pts, faces, m, groupe)

def sphere(nom, x, y, z, r, m, groupe='mobilier'):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    verts = [(v.co.x + x, v.co.y + y, v.co.z + z) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    objet(nom, verts, faces, m, groupe)

def polygone(nom, pts, z, m, groupe='sol', bas=False):
    verts = [(x, y, z) for x, y in pts]
    face = tuple(range(len(pts)))
    o = objet(nom, verts, [face[::-1] if bas else face], m, groupe)
    return o

def aire(pts):
    return abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) / 2

def mur(nom, a, b, z0, h, ep, m, ouvertures=(), verre=None, groupe='murs'):
    """Un mur de a à b ; ouvertures = [{de, a (mètres le long du mur), bas, haut, verre}]."""
    ax, ay = a; bx, by = b
    L = math.hypot(bx - ax, by - ay)
    if L < 0.01: return
    ux, uy = (bx - ax) / L, (by - ay) / L
    nx, ny = -uy * ep / 2, ux * ep / 2
    def bloc(t0, t1, zb, zh, mm, g=groupe):
        if t1 - t0 < 0.005 or zh - zb < 0.005: return
        p0 = (ax + ux * t0, ay + uy * t0); p1 = (ax + ux * t1, ay + uy * t1)
        pts = [(p0[0] - nx, p0[1] - ny, zb), (p1[0] - nx, p1[1] - ny, zb), (p1[0] + nx, p1[1] + ny, zb), (p0[0] + nx, p0[1] + ny, zb)]
        pts += [(x, y, zh) for x, y, _ in pts]
        objet(nom, pts, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mm, g)
    ouv = sorted(ouvertures, key=lambda o: o['de'])
    t = 0.0
    for o in ouv:
        d, f = max(0, o['de']), min(L, o['a'])
        bloc(t, d, z0, z0 + h, m)
        bas, haut = o.get('bas', 0.0), min(h, o.get('haut', 2.1))
        bloc(d, f, z0, z0 + bas, m)
        bloc(d, f, z0 + haut, z0 + h, m)
        if o.get('verre') and verre is not None:
            # la vitre, mince, et les montants tous les 1,5 m environ
            bloc(d, f, z0 + bas, z0 + haut, verre, 'verre')
            n = max(1, round((f - d) / 1.5))
            menuis = mat('menuiserie', o.get('menuiserie', '#2b2d30'), 0.4, 0.6)
            for k in range(n + 1):
                tt = d + (f - d) * k / n
                bloc(max(d, tt - 0.03), min(f, tt + 0.03), z0 + bas, z0 + haut, menuis, 'murs')
        t = f
    bloc(t, L, z0, z0 + h, m)

def projeter(p, a, b):
    ax, ay = a; bx, by = b
    L2 = (bx - ax) ** 2 + (by - ay) ** 2
    if L2 == 0: return 0, 1e9
    t = ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / L2
    t = max(0, min(1, t))
    q = (ax + t * (bx - ax), ay + t * (by - ay))
    return t * math.sqrt(L2), math.hypot(p[0] - q[0], p[1] - q[1])

# --- Le mobilier : une bibliothèque de formes simples, assemblées ---------------------------------------------------
PRODUITS = ['#d8d8d4', '#2a2c30', '#c8312b', '#ececea', '#3a5f8f', '#e0a526', '#5b6b62', '#f2f2f0', '#1d1f22', '#b9bcc0', '#8a3a2a', '#4e7d4a']

def rangee_produits(nom, x0, y0, z, l, p, h, rot, rnd, densite=0.85, couleurs=None, sorte='boites'):
    """Des produits sur une tablette : boîtes de tailles variées (ou bouteilles, livres, appareils)."""
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    t = -l / 2 + 0.02
    while t < l / 2 - 0.05:
        w = rnd.uniform(0.08, 0.32) if sorte != 'livres' else rnd.uniform(0.02, 0.05)
        if t + w > l / 2: break
        if rnd.random() < densite:
            hh = h * rnd.uniform(0.55, 0.95)
            pp = p * rnd.uniform(0.6, 0.95)
            cx = x0 + (t + w / 2) * ca; cy = y0 + (t + w / 2) * sa
            col = rnd.choice(couleurs or PRODUITS)
            if sorte == 'bouteilles':
                cylindre(nom, cx, cy, z, min(w, pp) / 2.2, hh, mat('bouteille', col, 0.15, 0.0), 10)
            else:
                pave(nom, cx, cy, z, w * 0.94, pp, hh, mat('produit', col, rnd.choice((0.35, 0.5, 0.7))), rot)
        t += w
    return

def meuble(m, rnd, z0):
    ty = m.get('type'); x, y = m.get('x', 0), m.get('y', 0); rot = m.get('rot', 0)
    l, p, h = m.get('l'), m.get('p'), m.get('h')
    col = m.get('couleur')
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    def loc(dx, dy): return x + dx * ca - dy * sa, y + dx * sa + dy * ca
    blanc = mat('melamine', col or '#f1f1ef', 0.45)
    if ty in ('gondole', 'rayonnage', 'etagere'):
        l, p, h = l or 2.0, p or (0.9 if ty == 'gondole' else 0.45), h or (1.6 if ty == 'gondole' else 2.0)
        pave('socle', x, y, z0, l, p, 0.12, mat('socle', '#d9d9d6', 0.5), rot)
        dos = 0.04
        if ty == 'gondole':
            pave('dos', x, y, z0 + 0.12, l, dos, h - 0.12, blanc, rot)
            faces = (-1, 1)
        else:
            bx, by = loc(0, p / 2 - dos / 2); pave('dos', bx, by, z0, l, dos, h, blanc, rot); faces = (-1,)
        n = m.get('tablettes', 4)
        for s in faces:
            off = s * (p / 4 + dos / 4) if ty == 'gondole' else -dos / 2
            pp = p / 2 - dos if ty == 'gondole' else p - dos
            for k in range(n):
                zz = z0 + 0.15 + k * (h - 0.25) / n
                cx, cy = loc(0, off)
                pave('tablette', cx, cy, zz, l, pp, 0.025, blanc, rot)
                if m.get('produits', True):
                    rangee_produits('produit', cx, cy, zz + 0.025, l, pp * 0.9, (h - 0.25) / n - 0.05, rot, rnd,
                                    couleurs=m.get('couleurs'), sorte=m.get('sorte', 'boites'))
        if m.get('enseigne'):
            ex, ey = loc(0, 0); pave('enseigne', ex, ey, z0 + h + 0.05, l * 0.9, 0.03, 0.28, mat('enseigne', m['enseigne'], 0.4), rot)
    elif ty == 'table_presentation' or ty == 'table':
        l, p, h = l or 1.6, p or 0.8, h or 0.9
        ep = 0.05
        pave('plateau', x, y, z0 + h - ep, l, p, ep, mat('plateau', col or '#d6c3a5', 0.5, matiere='parquet' if (col or '').lower() in ('', '#d6c3a5') else None), rot)
        if ty == 'table_presentation':
            pave('caisson', x, y, z0, l * 0.96, p * 0.9, h - ep, blanc, rot)
            for k in range(int(l / 0.45)):
                t = -l / 2 + 0.25 + k * 0.45
                cx, cy = loc(t, 0)
                if m.get('appareils', 'portables') == 'portables':
                    pave('portable', cx, cy, z0 + h, 0.33, 0.23, 0.015, mat('alu', '#9a9da2', 0.3, 0.8), rot)
                    ex, ey = loc(t, -0.1)
                    pave('ecran', ex, ey, z0 + h + 0.01, 0.33, 0.012, 0.22, mat('ecran', '#1a2a44', 0.2, emission=0.6), rot)
                else:
                    pave('objet', cx, cy, z0 + h, 0.18, 0.18, rnd.uniform(0.1, 0.3), mat('produit', rnd.choice(PRODUITS), 0.5), rot)
        else:
            for dx in (-l / 2 + 0.06, l / 2 - 0.06):
                for dy in (-p / 2 + 0.06, p / 2 - 0.06):
                    cx, cy = loc(dx, dy); pave('pied', cx, cy, z0, 0.05, 0.05, h - ep, mat('pied', '#2a2a2a', 0.4, 0.7), rot)
    elif ty in ('comptoir', 'caisse', 'bar'):
        l, p, h = l or 2.4, p or 0.7, h or 1.05
        pave('comptoir', x, y, z0, l, p, h - 0.04, mat('comptoir', col or '#2b2b2e', 0.45), rot)
        pave('dessus', x, y, z0 + h - 0.04, l + 0.04, p + 0.04, 0.04, mat('dessus', m.get('dessus', '#e9e7e2'), 0.3), rot)
        if ty == 'caisse':
            cx, cy = loc(l / 4, 0); pave('terminal', cx, cy, z0 + h, 0.32, 0.05, 0.25, mat('ecran', '#111318', 0.2, emission=0.3), rot)
    elif ty in ('chaise', 'tabouret'):
        hh = 0.46 if ty == 'chaise' else 0.75
        pave('assise', x, y, z0 + hh - 0.04, 0.44, 0.44, 0.04, mat('assise', col or '#c45a2c', 0.6), rot)
        for dx in (-0.19, 0.19):
            for dy in (-0.19, 0.19):
                cx, cy = loc(dx, dy); pave('pied', cx, cy, z0, 0.03, 0.03, hh - 0.04, mat('pied', '#2a2a2a', 0.4, 0.7), rot)
        if ty == 'chaise':
            cx, cy = loc(0, 0.2); pave('dossier', cx, cy, z0 + hh, 0.42, 0.03, 0.42, mat('assise', col or '#c45a2c', 0.6), rot)
    elif ty in ('fauteuil', 'canape', 'banquette'):
        l = l or (0.85 if ty == 'fauteuil' else 2.0); p = p or 0.85
        tissu = mat('tissu', col or '#e8b923', 0.9)
        pave('assise', x, y, z0 + 0.1, l, p, 0.35, tissu, rot)
        cx, cy = loc(0, p / 2 - 0.1); pave('dossier', cx, cy, z0 + 0.1, l, 0.2, 0.75, tissu, rot)
        if ty != 'banquette':
            for s in (-1, 1):
                cx, cy = loc(s * (l / 2 - 0.08), 0); pave('accoudoir', cx, cy, z0 + 0.1, 0.16, p, 0.55, tissu, rot)
        pave('pieds', x, y, z0, l * 0.9, p * 0.9, 0.1, mat('pied', '#3a3a3a', 0.5, 0.6), rot)
    elif ty in ('mur_ecrans', 'ecrans'):
        l = l or 6.0; h = h or 2.4; n = m.get('n', max(2, int(l / 1.4)))
        pave('fond', x, y, z0, l, 0.08, h, mat('fond_ecrans', col or '#3b3e42', 0.6), rot)
        rangs = m.get('rangs', 2)
        for r_ in range(rangs):
            for k in range(n):
                t = -l / 2 + (k + 0.5) * l / n
                w = l / n * 0.86
                cx, cy = loc(t, -0.06)
                img = rnd.choice(('#2b6cb0', '#3d8f5a', '#c26a2d', '#4b3f8f', '#2a7f9e', '#7a8f3d'))
                zc = z0 + 0.9 + r_ * (h - 0.9) / rangs
                pave('tele', cx, cy, zc, w, 0.04, w * 0.56, mat('cadre_tele', '#0d0d0f', 0.3), rot)
                cx2, cy2 = loc(t, -0.085)
                pave('image', cx2, cy2, zc + 0.02, w * 0.95, 0.005, w * 0.52, mat('image_tele', img, 0.2, emission=2.5), rot)
    elif ty in ('electromenager', 'machines'):
        l = l or 3.0; n = m.get('n', max(1, int(l / 0.65)))
        for k in range(n):
            t = -l / 2 + (k + 0.5) * l / n
            cx, cy = loc(t, 0)
            pave('machine', cx, cy, z0 + 0.1, 0.6, 0.6, 0.85, mat('emaille', rnd.choice(('#f4f4f2', '#f4f4f2', '#2a2b2e', '#c9cbcd')), 0.25), rot)
            hx, hy = loc(t, -0.3); cylindre('hublot', hx, hy, z0 + 0.45, 0.17, 0.02, mat('hublot', '#1a1c20', 0.1, 0.5), 16)
        pave('estrade', x, y, z0, l + 0.1, 0.7, 0.1, mat('socle', '#d9d9d6', 0.5), rot)
    elif ty in ('cartons', 'piles'):
        n = m.get('n', 6)
        for k in range(n):
            cx, cy = loc(rnd.uniform(-(l or 1) / 2, (l or 1) / 2), rnd.uniform(-(p or 1) / 2, (p or 1) / 2))
            hh = rnd.uniform(0.4, 1.0)
            pave('carton', cx, cy, z0, rnd.uniform(0.35, 0.6), rnd.uniform(0.35, 0.6), hh,
                 mat('carton', rnd.choice(m.get('couleurs') or ('#f0f0ee', '#d33a2f', '#e8e6e0', '#2f3439')), 0.7), rot + rnd.uniform(-8, 8))
    elif ty == 'poteau':
        r = m.get('r')
        if r: cylindre('poteau', x, y, z0, r, h or 4, mat('poteau', col or '#2a2a2c', 0.5))
        else: pave('poteau', x, y, z0, l or 0.5, p or 0.5, h or 4, mat('poteau', col or '#2a2a2c', 0.5), rot)
    elif ty == 'plante':
        hh = h or 1.4
        cylindre('pot', x, y, z0, 0.22, 0.45, mat('pot', m.get('pot', '#e9e6df'), 0.6))
        sphere('feuillage', x, y, z0 + 0.45 + hh * 0.45, hh * 0.38, mat('feuillage', col or '#3f6b35', 0.8))
    elif ty == 'tapis':
        pave('tapis', x, y, z0, l or 3, p or 2, 0.012, mat('tapis', col or '#3f7d3a', 0.95, matiere='moquette'), rot)
    elif ty in ('panneau', 'banniere', 'affiche'):
        zz = m.get('z', 2.8 if ty == 'banniere' else 1.4)
        pave('panneau', x, y, z0 + zz, l or 1.0, 0.02, h or 1.2, mat('panneau', col or '#d63b2f', 0.5, emission=m.get('lumineux', 0)), rot)
    elif ty == 'presentoir':
        l, p, h = l or 0.6, p or 0.6, h or 1.6
        pave('presentoir', x, y, z0, l, p, h, mat('presentoir', col or '#d63b2f', 0.5), rot)
        if m.get('produits', True):
            rangee_produits('produit', x, y, z0 + h, l, p * 0.8, 0.3, rot, rnd)
    elif ty == 'bloc':
        pave('bloc', x, y, z0 + m.get('z', 0), l or 1, p or 1, h or 1, mat('bloc', col or '#cccccc', m.get('rugosite', 0.5), m.get('metal', 0.0), emission=m.get('lumineux', 0)), rot)
    elif ty == 'rangee':
        # une rangée de meubles identiques : {type: rangee, modele: {...}, n, pas, dx, dy}
        for k in range(m.get('n', 1)):
            mm = dict(m['modele']); mm['x'] = x + k * m.get('dx', 0); mm['y'] = y + k * m.get('dy', 0); mm.setdefault('rot', rot)
            meuble(mm, rnd, z0)

# --- La scène -----------------------------------------------------------------------------------------------------
def scene():
    global COLL
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    COLL = sc.collection
    sc.render.engine = 'CYCLES'
    try:
        if OPT.get('cpu'): raise RuntimeError('--cpu demandé')
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'METAL'; pr.get_devices()
        for d in pr.devices: d.use = d.type != 'CPU'  # le processeur graphique seul : avec le CPU en plus, c'est plus lent sur Mac
        sc.cycles.device = 'GPU'
        dire('appareils :', [d.name for d in pr.devices if d.use])
    except Exception as e:
        dire('pas de GPU :', e)
    cy = sc.cycles
    cy.samples = 48 if BROUILLON else int(OPT.get('echantillons') or F.get('rendu', {}).get('echantillons', 256))
    cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.04 if BROUILLON else 0.02
    cy.use_denoising = True
    # Débruitage sur le processeur graphique et image rendue par tuiles : un Mac de 8 Go ne tient pas le reste en mémoire.
    for k, v in (('denoiser', 'OPENIMAGEDENOISE'), ('denoising_use_gpu', True), ('denoising_prefilter', 'FAST'), ('use_auto_tile', True), ('tile_size', 1024)):
        try: setattr(cy, k, v)
        except Exception: pass
    cy.max_bounces = 6; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 6; cy.transparent_max_bounces = 8
    cy.sample_clamp_indirect = 6.0
    try: cy.use_light_tree = True
    except Exception: pass
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = F.get('rendu', {}).get('look', 'AgX - Medium High Contrast')
    except Exception: pass
    sc.view_settings.exposure = float(F.get('rendu', {}).get('exposition', 0.0))
    w = bpy.data.worlds.new('monde'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    if F.get('nuages'):
        # un ciel bleu dégradé et des nuages, sans image
        N, L = w.node_tree.nodes, w.node_tree.links
        tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 2.6)
        no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 2.3; no.inputs['Detail'].default_value = 9; no.inputs['Roughness'].default_value = 0.58
        L.new(tc.outputs['Generated'], mp.inputs[0]); L.new(mp.outputs[0], no.inputs['Vector'])
        cr = N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.44; cr.color_ramp.elements[1].position = 0.68
        cr.color_ramp.elements[0].color = (0, 0, 0, 1); cr.color_ramp.elements[1].color = (0.9, 0.9, 0.9, 1); L.new(no.outputs['Fac'], cr.inputs[0])
        sx = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sx.inputs[0])
        bl = N.new('ShaderNodeValToRGB'); bl.color_ramp.elements[0].color = rgb('#cfe0ee'); bl.color_ramp.elements[1].color = rgb('#5f97d0'); bl.color_ramp.elements[1].position = 0.7
        L.new(sx.outputs[2], bl.inputs[0])
        mi = N.new('ShaderNodeMix'); mi.data_type = 'RGBA'; L.new(cr.outputs[0], mi.inputs[0]); L.new(bl.outputs[0], mi.inputs[6]); mi.inputs[7].default_value = (0.95, 0.96, 0.98, 1)
        L.new(mi.outputs[2], bg.inputs['Color'])
    so = F.get('soleil')
    if so:
        ld = bpy.data.lights.new('soleil', 'SUN'); ld.energy = so.get('force', 3.0); ld.angle = math.radians(1.5); ld.color = (1, 0.95, 0.87)
        o = bpy.data.objects.new('soleil', ld); v = Vector(so['vers']).normalized(); o.rotation_euler = v.to_track_quat('Z', 'Y').to_euler(); COLL.objects.link(o)
    bg.inputs['Color'].default_value = rgb(F.get('ciel', '#bcd3ea')); bg.inputs['Strength'].default_value = float(F.get('rendu', {}).get('ciel_force', 0.7))
    return sc

def construire():
    rnd = random.Random(F.get('graine', 7))
    verre = mat('vitre', '#ffffff', verre=True)
    if F.get('decor'):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
        import atelier
        atelier.ouvrir(globals(), os.path.join(os.path.dirname(os.path.abspath(FICHE)), 'images'))
        for d in F['decor']: atelier.poser(d)
    for i, niv in enumerate(F['niveaux']):
        if niv.get('exterieur'): continue  # un niveau qui n'existe que dans la maquette : l'immeuble vu du dehors
        z0 = niv.get('sol', 0.0); h = niv.get('hauteur', 3.0)
        contour = niv['contour']
        s = niv.get('sol_matiere', {}) or {}
        polygone('sol%d' % i, contour, z0, mat('sol', s.get('couleur', '#5a5c5f'), s.get('rugosite', 0.3), matiere=s.get('matiere', 'beton_cire')), 'sol')
        for k, z in enumerate(niv.get('zones', [])):
            # chaque zone un peu au-dessus de la précédente : deux sols à la même hauteur bloquent la lumière (noir)
            zs = z.get('sol', {})
            polygone('zone', z['forme'], z0 + 0.003 * (k + 1), mat('zone', zs.get('couleur', '#444'), zs.get('rugosite', 0.6), matiere=zs.get('matiere')), 'sol')
        pf = niv.get('plafond', {}) or {}
        # un plafond pour tout le niveau, ou plusieurs (une partie basse et une halle haute) : {forme, hauteur, type…}
        plafonds = niv.get('plafonds') or [{**pf, 'forme': contour, 'hauteur': h}]
        for pz in plafonds:
            if pz.get('sans'): continue  # la charpente de l'atelier porte le toit
            polygone('plafond%d' % i, pz['forme'], z0 + pz.get('hauteur', h), mat('plafond', pz.get('couleur', '#d9dadb'), 0.7, matiere=pz.get('type', 'platre')), 'plafond', bas=True)
            for pl in pz.get('lanterneaux', []):
                # un puits de lumière : une ouverture lumineuse au plafond
                pave('lanterneau', pl[0], pl[1], z0 + pz.get('hauteur', h) - 0.03, pl[2], pl[3], 0.02, mat('lanterneau', '#e8f1fb', 0.2, emission=4.0), 0, 'plafond')
        mm = niv.get('murs', {}) or {}
        mmat = mat('mur', mm.get('couleur', '#ecebe8'), mm.get('rugosite', 0.8), matiere=mm.get('matiere'))
        ouvertures = niv.get('ouvertures', [])
        n = len(contour)
        for k in range(n):
            a, b = contour[k], contour[(k + 1) % n]
            ouv = []
            for o in ouvertures:
                t0, d0 = projeter(o['de'], a, b); t1, d1 = projeter(o['a'], a, b)
                if d0 < 0.3 and d1 < 0.3:
                    ouv.append({**o, 'de': min(t0, t1), 'a': max(t0, t1), 'verre': o.get('type', 'vitrine') == 'vitrine'})
            mur('mur', a, b, z0, h, 0.25, mmat, ouv, verre)
        for c in niv.get('cloisons', []):
            cm = mat('cloison', c.get('couleur', mm.get('couleur', '#ecebe8')), 0.8, matiere=c.get('matiere'))
            mur('cloison', c['de'], c['a'], z0, c.get('hauteur', h), c.get('epaisseur', 0.12), cm,
                [{**o, 'verre': o.get('type') == 'vitrine'} for o in c.get('ouvertures', [])], verre)
        # Le plafond : poutres, chemins de câbles, gaines selon le type
        xs = [p[0] for p in contour]; ys = [p[1] for p in contour]
        cadre_niv = (min(xs), max(xs), min(ys), max(ys))
        for pz in plafonds:
            poutres(pz, z0, pz.get('hauteur', h), pz['forme'])
        for g in pf.get('gaines', []) + [g for pz in niv.get('plafonds', []) for g in pz.get('gaines', [])]:
            a, b = g['de'], g['a']; L = math.hypot(b[0] - a[0], b[1] - a[1]); rr = g.get('r', 0.25)
            ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
            pave('gaine', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z0 + g.get('z', h - 0.35) - rr, L, rr * 2, rr * 2, mat('gaine', g.get('couleur', '#b8bcc0'), 0.35, 0.8), ang, 'plafond')
        for lu in niv.get('lumieres', []):
            lumieres(lu, z0, h, cadre_niv)
        for m in niv.get('mobilier', []):
            meuble(m, rnd, z0)

def poutres(pf, z0, h, forme):
    xs = [p[0] for p in forme]; ys = [p[1] for p in forme]
    x0_, x1_, y0_, y1_ = min(xs), max(xs), min(ys), max(ys)
    if pf.get('poutres'):
            pas = pf.get('poutres_pas', 6.0); sens = pf.get('poutres_sens', 'y')
            pm = mat('poutre', pf.get('poutres_couleur', '#26282b'), 0.5, 0.4)
            if sens == 'y':
                xx = x0_ + pas
                while xx < x1_ - 0.5:
                    pave('poutre', xx, (y0_ + y1_) / 2, z0 + h - 0.5, 0.25, y1_ - y0_, 0.5, pm, 0, 'plafond'); xx += pas
            else:
                yy = y0_ + pas
                while yy < y1_ - 0.5:
                    pave('poutre', (x0_ + x1_) / 2, yy, z0 + h - 0.5, x1_ - x0_, 0.25, 0.5, pm, 0, 'plafond'); yy += pas

def lumieres(lu, z0, h, cadre):
    ty = lu.get('type', 'reglettes')
    temp = lu.get('temperature', 4000)
    # couleur d'une température (approximation de Blackbody, sans nœud pour la maquette)
    k = temp / 100
    r = 1.0 if k <= 66 else min(1, 329.7 * (k - 60) ** -0.1332 / 255)
    g = (99.47 * math.log(k) - 161.1) / 255 if k <= 66 else 288.1 * (k - 60) ** -0.0755 / 255
    b = 1.0 if k >= 66 else (0 if k <= 19 else (138.5 * math.log(k - 10) - 305) / 255)
    coul = tuple(max(0, min(1, v)) for v in (r, g, b))
    hex_ = '#%02x%02x%02x' % tuple(int(v * 255) for v in coul)
    x0, x1, y0, y1 = lu.get('cadre', cadre)
    zl = z0 + lu.get('z', h - 0.3)
    force = lu.get('force', 1.0)
    if ty == 'reglettes':
        pas = lu.get('espacement', 2.5); sens = lu.get('sens', 'x'); longueur = lu.get('longueur', None)
        em = mat('led', hex_, 0.5, emission=12 * force)
        lignes = []
        if sens == 'x':
            yy = y0 + pas / 2
            while yy < y1: lignes.append(((x0 + 0.5, yy), (x1 - 0.5, yy))); yy += pas
        else:
            xx = x0 + pas / 2
            while xx < x1: lignes.append(((xx, y0 + 0.5), (xx, y1 - 0.5))); xx += pas
        for a, b in lignes:
            L = math.hypot(b[0] - a[0], b[1] - a[1]); ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
            pave('reglette', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zl, L, 0.06, 0.04, mat('boitier', '#1c1d1f', 0.5), ang, 'lumiere')
            pave('diffuseur', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zl - 0.005, L, 0.05, 0.006, em, ang, 'lumiere')
            # la lumière qui éclaire vraiment : une source surfacique le long de la réglette
            ld = bpy.data.lights.new('reglette', 'AREA'); ld.shape = 'RECTANGLE'; ld.size = L; ld.size_y = 0.3
            ld.energy = L * 5 * force; ld.color = coul  # environ 2 700 lumens par mètre
            o = bpy.data.objects.new('reglette', ld); o.location = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zl - 0.02)
            o.rotation_euler = (0, 0, math.radians(ang)); COLL.objects.link(o)  # une source surfacique éclaire vers -Z, le sol
    elif ty in ('spots', 'suspensions'):
        pas = lu.get('espacement', 2.0)
        xx = x0 + pas / 2
        while xx < x1:
            yy = y0 + pas / 2
            while yy < y1:
                if ty == 'suspensions':
                    cylindre('cable', xx, yy, zl, 0.005, z0 + h - zl, mat('cable', '#111', 0.5), 6, 'lumiere')
                    cylindre('abat', xx, yy, zl - 0.25, 0.22, 0.25, mat('abat', lu.get('couleur', '#1e1e1e'), 0.4, 0.3), 20, 'lumiere')
                    zz = zl - 0.25
                else:
                    cylindre('spot', xx, yy, z0 + h - 0.02, 0.06, 0.02, mat('spot', hex_, 0.3, emission=20 * force), 12, 'lumiere'); zz = z0 + h - 0.05
                ld = bpy.data.lights.new('spot', 'SPOT' if ty == 'spots' else 'POINT')
                ld.energy = (10 if ty == 'spots' else 12) * force; ld.color = coul
                if ty == 'spots': ld.spot_size = math.radians(70); ld.spot_blend = 0.6
                o = bpy.data.objects.new('spot', ld); o.location = (xx, yy, zz); COLL.objects.link(o)
                yy += pas
            xx += pas
    elif ty == 'bande':
        # une bande lumineuse (néon, cadre rouge…) de a à b
        a, b = lu['de'], lu['a']; L = math.hypot(b[0] - a[0], b[1] - a[1]); ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        pave('bande', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zl, L, 0.05, 0.05, mat('bande', lu.get('couleur', '#ff2a2a'), 0.4, emission=8 * force), ang, 'lumiere')

# --- Les rendus ---------------------------------------------------------------------------------------------------
def camera(sc):
    cd = bpy.data.cameras.new('panorama'); cd.type = 'PANO'
    cd.panorama_type = 'EQUIRECTANGULAR'
    cd.clip_start = 0.05; cd.clip_end = 300
    co = bpy.data.objects.new('panorama', cd); COLL.objects.link(co); sc.camera = co
    return co

def rendre(sc, co, pv, chemin, cote):
    niv = F['niveaux'][pv.get('niveau', 0)]
    co.location = (pv['x'], pv['y'], pv.get('sol', niv.get('sol', 0)) + pv.get('oeil', 1.6))
    sc.view_settings.exposure = float(pv.get('exposition', F.get('rendu', {}).get('exposition', 0.0)))
    # avant = +X ; l'image est retournée ensuite (voir l'en-tête)
    co.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    sc.render.resolution_x = cote; sc.render.resolution_y = cote // 2; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    tmp = chemin + '.png'
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    return tmp

def ecrire_jpeg(png, sortie, cote, qualite=86, retourner=True):
    im = bpy.data.images.load(png)
    w, h = im.size
    if retourner:
        import numpy as np
        px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)[:, ::-1, :].copy()
        im.pixels.foreach_set(px.ravel())
    if w != cote:
        im.scale(cote, cote // 2)
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = qualite
    try: sc.render.image_settings.color_management = 'OVERRIDE'; sc.render.image_settings.view_settings.view_transform = 'Standard'
    except Exception: pass
    im.save_render(sortie, scene=sc)
    bpy.data.images.remove(im)

# --- La maquette : sans plafond, couleurs par face, et les images plaquées sur une seule feuille --------------------
def feuille(noms, chemin):
    """Les images rangées sur une feuille carrée ; renvoie {nom: (u0, v0, largeur, hauteur)} et l'écrit en JPEG."""
    import numpy as np
    T = 4096 if noms else 8
    px = np.full((T, T, 4), 0.5, dtype=np.float32); px[:, :, 3] = 1; ou = {}; x = y = rang = 0
    tailles = []
    for n in noms:
        im = bpy.data.images[n + '.jpg']; w, h = im.size; k = min(1, (1360 if n in ('livres', 'cartons', 'petits', 'electro', 'ecrans', 'drapeaux') else 500) / max(w, h))
        tailles.append((n, max(4, int(w * k)), max(4, int(h * k))))
    for n, w, h in sorted(tailles, key=lambda t: -t[2]):
        if x + w > T: x = 0; y += rang + 4; rang = 0
        if y + h > T: dire('feuille pleine, sans', n); continue
        c = bpy.data.images[n + '.jpg'].copy(); c.scale(w, h); q = np.empty(w * h * 4, dtype=np.float32); c.pixels.foreach_get(q); bpy.data.images.remove(c)
        px[y:y + h, x:x + w] = q.reshape(h, w, 4); ou[n] = (x / T, y / T, w / T, h / T); x += w + 4; rang = max(rang, h)
    im = bpy.data.images.new('feuille', T, T); im.pixels.foreach_set(px.ravel()); im.filepath_raw = chemin; im.file_format = 'JPEG'; im.save(quality=82) if T > 8 else im.save()
    bpy.data.images.remove(im)
    return ou

def maquette(i, chemin):
    niv = F['niveaux'][i]
    z0 = niv.get('sol', 0); h = niv.get('hauteur', 3); ext = niv.get('exterieur')
    cx_ = [p[0] for p in niv['contour']]; cy_ = [p[1] for p in niv['contour']]; marge = niv.get('marge', 1.0)
    cadre = (min(cx_) - marge, max(cx_) + marge, min(cy_) - marge, max(cy_) + marge)
    zmax = 99 if ext else z0 + niv.get('coupe', h)
    pos, col, idx, tp, tuv = [], [], [], [], []
    soleil = Vector((0.4, -0.6, 0.7)).normalized()
    exclus = ('plafond', 'lumiere', 'rue', 'mobilier', 'sol', 'murs', 'verre', 'plafond') if ext else ('plafond', 'lumiere', 'etages', 'rue', 'abords')
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.get('groupe') not in exclus]
    if niv.get('sans_images'): noms = []
    else: noms = sorted({o.data.materials[0].get('image') for o in objs if o.data.materials[0].get('image')})
    ou = feuille(noms, chemin + '.jpg')
    for o in objs:
        me = o.data; m = me.materials[0]; nom = m.get('image'); uv = me.uv_layers[0].data if me.uv_layers else None
        c = (0.7, 0.7, 0.7)
        b = m.node_tree.nodes.get('Principled BSDF')
        if b: c = tuple(b.inputs['Base Color'].default_value)[:3]
        if o.get('groupe') == 'verre': c = (0.55, 0.68, 0.75)
        cs = tuple(min(1, x ** (1 / 2.2)) for x in c)
        for poly in me.polygons:
            vs = [me.vertices[v].co for v in poly.vertices]
            if min(v.z for v in vs) > zmax - 0.02: continue
            if not any(cadre[0] <= v.x <= cadre[1] and cadre[2] <= v.y <= cadre[3] for v in vs): continue
            if nom in ou:
                u0, v0, lu, lv = ou[nom]; q = [uv[l].uv for l in poly.loop_indices]
                for t in range(1, len(vs) - 1):
                    for k in (0, t, t + 1): tp += [vs[k].x, min(vs[k].z, zmax), vs[k].y]; tuv += [u0 + q[k][0] * lu, v0 + q[k][1] * lv]
                continue
            ombre = 0.62 + 0.38 * max(0, abs(poly.normal.dot(soleil)))
            k0 = len(pos) // 3
            for v in vs:
                pos += [v.x, min(v.z, zmax), v.y]  # vers les axes de three.js : (x, hauteur, y)
                col += [int(255 * min(1, cc * ombre)) for cc in cs]
            for t in range(1, len(vs) - 1): idx += [k0, k0 + t, k0 + t + 1]
    if not pos: return None
    tout = pos + tp; o_ = 1.0 - min(tout)
    e = max(1, min(2000, int(65000 / (max(tout) + o_ + 1))))
    enc = lambda vals, fmt: base64.b64encode(struct.pack('<%d%s' % (len(vals), fmt), *vals)).decode()
    q16 = lambda vals: [max(0, min(65535, round((v + o_) * e))) for v in vals]
    j = {'p': enc(q16(tp), 'H'), 'u': enc([max(0, min(65535, round(v * 65535))) for v in tuv], 'H'), 'q': enc(q16(pos), 'H'), 'i': enc(idx, 'I'), 'c': enc(col, 'B'), 'e': e, 'o': o_}
    json.dump(j, open(chemin + '.json', 'w'))
    dire('maquette %s : %d faces, %d plaquées' % (niv['nom'], len(idx) // 3, len(tp) // 9))
    xs = pos[0::3]; ys = pos[1::3]; zs = pos[2::3]
    centre = [(min(cx_) + max(cx_)) / 2, (min(cy_) + max(cy_)) / 2, min(6.0, (min(ys) + max(ys)) / 2)]
    rayon = min(58, max(max(xs) - min(xs), max(zs) - min(zs)) * 1.05)
    return centre, rayon

# --- visite.json ----------------------------------------------------------------------------------------------------
def chemin_svg(pts):
    return 'M' + 'L'.join('%g %g' % (round(x, 2), round(y, 2)) for x, y in pts) + 'Z'

def visite_json(centres, rayons, photos_r):
    pieces = []
    for pv in F['points_de_vue']:
        niv = F['niveaux'][pv.get('niveau', 0)]
        pieces.append({k: v for k, v in {
            'id': pv['id'], 'nom': pv['nom'], 'sous': pv.get('sous', ''), 'niveau': pv.get('niveau', 0),
            'x': pv['x'], 'y': pv['y'], 'sol': pv.get('sol', niv.get('sol', 0)), 'oeil': pv.get('oeil', 1.6), 'cap': pv.get('cap', 0),
            'inclinaison': pv.get('inclinaison'), 'photos': pv.get('photos', []), 'hors_plan': pv.get('hors_plan'),
        }.items() if v is not None})
    liens = F.get('liens')
    if liens is None:
        # chaque point relié à ses deux plus proches voisins du même niveau
        liens = set()
        for a in pieces:
            voisins = sorted([b for b in pieces if b is not a and b['niveau'] == a['niveau']], key=lambda b: math.hypot(a['x'] - b['x'], a['y'] - b['y']))[:2]
            for b in voisins: liens.add(tuple(sorted((a['id'], b['id']))))
        liens = [list(l) for l in sorted(liens)]
    tous = [p for n in F['niveaux'] for p in n['contour']]
    if len(F['niveaux']) > 1 and all(centres):  # « Ensemble », le dernier bouton de la maquette
        centres = centres + [[centres[0][0], centres[0][1], 4.0]]; rayons = rayons + [min(60, max(rayons) * 1.25)]
    xs = [p[0] for p in tous]; ys = [p[1] for p in tous]
    niveaux = []
    for i, n in enumerate(F['niveaux']):
        d = {'nom': n['nom'], 'plan': chemin_svg(n['contour']) + ''.join('M%g %gL%g %g' % (c['de'][0], c['de'][1], c['a'][0], c['a'][1]) for c in n.get('cloisons', []))}
        if centres[i] is not None: d['maquette'] = n.get('maquette', 'n%d' % i)
        if n.get('indicatif'): d['indicatif'] = True
        niveaux.append(d)
    surfaces = F.get('surfaces') or {
        'total': round(sum(aire(n['contour']) for n in F['niveaux']), 2),
        'note': 'Surfaces calculées sur le contour de la maquette, à vérifier sur un plan ou un métré.',
        'niveaux': [{'nom': n['nom'], 'lignes': [[n['nom'], round(aire(n['contour']), 2)]]} for n in F['niveaux']],
    }
    V = {
        'titre': F.get('titre', ''), 'sous_titre': F.get('sous_titre', ''), 'depart': F.get('depart', pieces[0]['id']),
        'plan_vue': '%g %g %g %g' % (min(xs) - 0.6, min(ys) - 0.5, max(xs) - min(xs) + 1.2, max(ys) - min(ys) + 1.0),
        'niveaux': niveaux, 'pieces': pieces, 'liens': liens, 'escaliers': F.get('escaliers', []),
        'photos': photos_r, 'surfaces': surfaces, 'a_verifier': F.get('a_verifier', {'intro': '', 'points': []}),
        'maquette': {
            'centres': [c for c in centres if c is not None], 'rayons': [r for r in rayons if r is not None],
            'decalages': [i * 6.0 for i in range(len(F['niveaux']))], 'depart': F.get('maquette_depart', {'a': -2.2, 'b': 0.9}),
        },
    }
    return V

def principal():
    os.makedirs(os.path.join(SORTIE, 'p'), exist_ok=True); os.makedirs(os.path.join(SORTIE, 'm'), exist_ok=True)
    sc = scene(); construire(); fusionner(); co = camera(sc)
    dire('scène : %d objets, %d lumières' % (len([o for o in sc.objects if o.type == 'MESH']), len([o for o in sc.objects if o.type == 'LIGHT'])))
    cote = 1024 if BROUILLON else int(OPT.get('cote') or F.get('rendu', {}).get('cote', 4096))
    durees = {}
    for pv in F['points_de_vue']:
        if SEULEMENT and pv['id'] not in SEULEMENT: continue
        t = time.time()
        base = os.path.join(SORTIE, 'p', pv['id'])
        if OPT.get('reprendre') and os.path.exists(base + '.jpg') and os.path.exists(base + '-s.jpg'):
            continue  # --reprendre : les panoramas déjà faits sont gardés
        png = rendre(sc, co, pv, base, cote)
        ecrire_jpeg(png, base + '.jpg', cote)
        ecrire_jpeg(png, base + '-s.jpg', 1024, 80)
        os.remove(png)
        durees[pv['id']] = round(time.time() - t, 1)
        dire('panorama %s : %.0f s' % (pv['id'], durees[pv['id']]))
    centres, rayons = [], []
    if not SEULEMENT or OPT.get('maquette'):
        for i, n in enumerate(F['niveaux']):
            r = maquette(i, os.path.join(SORTIE, 'm', n.get('maquette', 'n%d' % i)))
            centres.append(r[0] if r else None); rayons.append(r[1] if r else None)
    # les vraies photos, en JPEG de 1600 px au plus
    photos_r = []
    if OPT.get('photos'):
        os.makedirs(os.path.join(SORTIE, 'r'), exist_ok=True)
        for k, ph in enumerate(F.get('photos_reelles', [])):
            src = os.path.join(OPT['photos'], ph['fichier'])
            if not os.path.exists(src): continue
            nom = 'r/%s.jpg' % (ph.get('id') or 'photo%d' % k)
            im = bpy.data.images.load(src); w, h = im.size
            if max(w, h) > 1600: im.scale(int(w * 1600 / max(w, h)), int(h * 1600 / max(w, h)))
            sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 84
            im.save_render(os.path.join(SORTIE, nom), scene=sc); bpy.data.images.remove(im)
            photos_r.append({'src': nom, 'legende': ph.get('legende', '')})
    if not SEULEMENT:
        V = visite_json(centres, rayons, photos_r)
        json.dump(V, open(os.path.join(SORTIE, 'visite.json'), 'w'), ensure_ascii=False)
    dire('fini : %.0f s au total, panoramas %s' % (time.time() - T0, json.dumps(durees)))

principal()
