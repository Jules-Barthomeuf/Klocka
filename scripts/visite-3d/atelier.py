# L'atelier des visites virtuelles (28 déc. 2026, Jules : « le dehors du bâtiment », « comparé à Nancy ») : ce que le
# fabricant (fabriquer.py) ne savait pas faire. Façades percées (fenêtres, vitrines, loggias), rue, immeubles voisins,
# arbres, charpente, rayons garnis d'images (images.mjs), écrans allumés, enseignes. La fiche l'appelle par « decor » :
# [{ "t": "<fonction sans d_>", "x", "y", "rot", "z", ... }] ; x, y : le centre ; rot 0 : la face avant regarde y décroissant
# (le haut du plan), 90 : x croissant, 180 : y croissant, -90 : x décroissant.
#
# Repère d'un objet (R) : t le long, d vers l'avant (l'extérieur), z vers le haut. L'image finale est retournée par le
# fabricant : une image se pose donc avec sa gauche du côté des t croissants.
import bpy, math, os, json, random
import numpy as np

G = None          # les outils du fabricant : objet, mat, rgb, MATS
DOSSIER = ''      # les images de la fiche
PLANCHES = {}
IMAGES = {}       # nom → petit tableau (moyennes) pour les teintes
rnd = random.Random(5)

def ouvrir(outils, dossier):
    global G, DOSSIER, PLANCHES
    G = outils; DOSSIER = dossier
    f = os.path.join(dossier, 'planches.json')
    if os.path.exists(f): PLANCHES = json.load(open(f))

# --- Matières ---------------------------------------------------------------------------------------------------------
def m_image(nom, em=0.0, rug=0.45):
    k = ('image', nom, em, rug)
    if k in G['MATS']: return G['MATS'][k]
    m = bpy.data.materials.new('image_%s_%g' % (nom, em)); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(DOSSIER, nom + '.jpg'), check_existing=True)
    b = N['Principled BSDF']; b.inputs['Roughness'].default_value = rug
    L.new(t.outputs['Color'], b.inputs['Base Color'])
    if em:
        L.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = em
    m['image'] = nom
    G['MATS'][k] = m
    return m

def mu(genre, couleur, rug=0.8):
    """Une matière à motif ; ses motifs suivent les UV en mètres posés par R.boite et sol()."""
    k = ('mu', genre, couleur, rug)
    if k in G['MATS']: return G['MATS'][k]
    m = bpy.data.materials.new('%s_%s' % (genre, couleur)); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    b = N['Principled BSDF']; c = G['rgb'](couleur)
    b.inputs['Base Color'].default_value = c; b.inputs['Roughness'].default_value = rug
    tc = N.new('ShaderNodeTexCoord'); uv, ob = tc.outputs['UV'], tc.outputs['Object']
    f = lambda x, k_: tuple(min(1, v * k_) for v in x[:3]) + (1,)
    def bosse(h, force, dist=0.02):
        bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = force; bu.inputs['Distance'].default_value = dist
        L.new(h, bu.inputs['Height']); L.new(bu.outputs['Normal'], b.inputs['Normal'])
    def bruit(ech, detail=6, vec=ob):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = ech; n.inputs['Detail'].default_value = detail
        L.new(vec, n.inputs['Vector']); return n.outputs['Fac']
    def rampe(fac, a, z, p0=0.3, p1=0.7):
        r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = a; r.color_ramp.elements[1].color = z
        r.color_ramp.elements[0].position = p0; r.color_ramp.elements[1].position = p1
        L.new(fac, r.inputs['Fac']); return r.outputs['Color']
    def fois(x, y):
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        L.new(x, mx.inputs[6]); L.new(y, mx.inputs[7]); return mx.outputs[2]
    if genre in ('pierre', 'paves', 'dalles', 'brique'):
        br = N.new('ShaderNodeTexBrick'); L.new(uv, br.inputs['Vector']); br.offset = 0.5
        l, h, j, e = {'pierre': (0.62, 0.31, 0.006, 0.80), 'paves': (0.24, 0.15, 0.012, 0.72), 'dalles': (0.8, 0.5, 0.006, 0.86), 'brique': (0.22, 0.07, 0.01, 0.8)}[genre]
        for n_, v in (('Scale', 1.0), ('Brick Width', l), ('Row Height', h), ('Mortar Size', j)): br.inputs[n_].default_value = v
        br.inputs['Color1'].default_value = c; br.inputs['Color2'].default_value = f(c, e); br.inputs['Mortar'].default_value = f(c, 0.45)
        L.new(fois(br.outputs['Color'], rampe(bruit(1.7), (0.78, 0.78, 0.78, 1), (1, 1, 1, 1))), b.inputs['Base Color'])
        bosse(br.outputs['Fac'], -0.4, 0.01)
    elif genre == 'enduit':
        L.new(rampe(bruit(0.6), f(c, 0.93), c), b.inputs['Base Color']); bosse(bruit(60, 3), 0.12, 0.01)
    elif genre == 'asphalte':
        L.new(rampe(bruit(2.0), f(c, 0.8), f(c, 1.15)), b.inputs['Base Color']); bosse(bruit(90, 3), 0.3, 0.01)
    elif genre == 'moellon':
        v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 4.5; L.new(ob, v.inputs['Vector'])
        w = N.new('ShaderNodeTexVoronoi'); w.feature = 'DISTANCE_TO_EDGE'; w.inputs['Scale'].default_value = 4.5; L.new(ob, w.inputs['Vector'])
        bw = N.new('ShaderNodeRGBToBW'); L.new(v.outputs['Color'], bw.inputs[0])
        L.new(fois(rampe(bw.outputs[0], f(c, 0.6), f(c, 1.15), 0.1, 0.9), rampe(w.outputs[0], (0.9, 0.88, 0.82, 1), (1, 1, 1, 1), 0.0, 0.06)), b.inputs['Base Color'])
        bosse(w.outputs[0], 0.7, 0.04)
    elif genre == 'bois':
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.5, 22, 22); L.new(uv, mp.inputs['Vector'])
        L.new(rampe(bruit(1.0, 6, mp.outputs[0]), f(c, 0.72), f(c, 1.15)), b.inputs['Base Color'])
    elif genre == 'bac':
        sx = N.new('ShaderNodeSeparateXYZ'); L.new(uv, sx.inputs[0])
        w = N.new('ShaderNodeMath'); w.operation = 'PINGPONG'; w.inputs[1].default_value = 0.11; L.new(sx.outputs[0], w.inputs[0])
        r = rampe(w.outputs[0], f(c, 0.55), c, 0.02, 0.05); L.new(r, b.inputs['Base Color']); b.inputs['Metallic'].default_value = 0.3
    elif genre == 'beton_cire':
        L.new(rampe(bruit(0.55, 9), f(c, 0.62), f(c, 1.35), 0.32, 0.68), b.inputs['Base Color'])
        rr = N.new('ShaderNodeMapRange'); rr.inputs[3].default_value = max(0.05, rug - 0.08); rr.inputs[4].default_value = rug + 0.12
        L.new(bruit(1.8, 8), rr.inputs[0]); L.new(rr.outputs[0], b.inputs['Roughness'])
    elif genre == 'beton':
        L.new(rampe(bruit(0.9, 10), f(c, 0.7), f(c, 1.15), 0.35, 0.65), b.inputs['Base Color']); bosse(bruit(12, 8), 0.2, 0.02)
    G['MATS'][k] = m
    return m

def uni(c, rug=0.5, metal=0.0, em=0.0): return G['mat']('uni', c, rug, metal, em)
ALU = lambda: uni('#33393f', 0.4, 0.3)
def vitre(): return G['mat']('vitre', '#ffffff', verre=True)
def vitre_sombre(): return uni('#26313b', 0.06, 0.55)

# --- Le repère et ses formes --------------------------------------------------------------------------------------------
class R:
    def __init__(s, x, y, rot=0.0, z=0.0, g='mobilier'):
        a = math.radians(rot); s.x, s.y, s.z, s.g, s.rot = x, y, z, g, rot
        s.ux, s.uy = math.cos(a), math.sin(a); s.nx, s.ny = s.uy, -s.ux
    def pt(s, t, d, z): return (s.x + s.ux * t + s.nx * d, s.y + s.uy * t + s.ny * d, s.z + z)
    def sous(s, t, d, z=0.0, rot=0.0):
        p = s.pt(t, d, z); return R(p[0], p[1], s.rot + rot, p[2], s.g)
    def boite(s, t0, t1, d0, d1, z0, z1, m, g=None, faces='tout'):
        if t1 - t0 < 1e-4 or z1 - z0 < 1e-4 or d1 - d0 < 1e-4: return
        P = [s.pt(t, d, z) for z in (z0, z1) for d in (d0, d1) for t in (t0, t1)]
        F_ = {'av': ((2, 3, 7, 6), ((t0, z0), (t1, z0), (t1, z1), (t0, z1))), 'ar': ((0, 1, 5, 4), ((t0, z0), (t1, z0), (t1, z1), (t0, z1))),
              'g': ((0, 2, 6, 4), ((d0, z0), (d1, z0), (d1, z1), (d0, z1))), 'd': ((1, 3, 7, 5), ((d0, z0), (d1, z0), (d1, z1), (d0, z1))),
              'h': ((4, 5, 7, 6), ((t0, d0), (t1, d0), (t1, d1), (t0, d1))), 'b': ((0, 1, 3, 2), ((t0, d0), (t1, d0), (t1, d1), (t0, d1)))}
        ks = list(F_) if faces == 'tout' else faces.split()
        G['objet']('b', P, [F_[k][0] for k in ks], m, g or s.g, [F_[k][1] for k in ks])
    def face(s, pts, m, g=None, uv=None):
        P = [s.pt(*p) for p in pts]
        G['objet']('f', P, [tuple(range(len(P)))], m, g or s.g, [uv or [(p[0], p[2]) for p in pts]])
    def image(s, t0, t1, z0, z1, d, nom, case=None, em=0.0, g=None, haut_d=None, rug=0.45):
        """L'image vue de l'avant ; haut_d : le bord haut plus ou moins avancé (écran incliné) ; case : dans une planche."""
        dh = d if haut_d is None else haut_d
        u0, u1, v0, v1 = 0, 1, 0, 1
        if nom in PLANCHES:
            C, L_ = PLANCHES[nom]; n = (case if case is not None else rnd.randrange(C * L_)) % (C * L_)
            c, l = n % C, n // C; e = 0.004
            u0, u1, v0, v1 = (c + e) / C, (c + 1 - e) / C, 1 - (l + 1 - e) / L_, 1 - (l + e) / L_
        s.face([(t1, d, z0), (t0, d, z0), (t0, dh, z1), (t1, dh, z1)], m_image(nom, em, rug), g, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    def cyl(s, t, d, z, r, h, m, n=12, g=None):
        x, y, zz = s.pt(t, d, z); G['cylindre']('c', x, y, zz, r, h, m, n, g or s.g)
    def barre(s, p, q, e, m, g=None):
        """Une barre carrée de p à q (t, d, z), de côté e : arbalétriers, contreventements, mâts penchés."""
        a, b = np.array(s.pt(*p)), np.array(s.pt(*q)); v = b - a; L_ = np.linalg.norm(v)
        if L_ < 1e-4: return
        v = v / L_; w = np.cross(v, (0, 0, 1.0)); w = np.array((1.0, 0, 0)) if np.linalg.norm(w) < 1e-3 else w / np.linalg.norm(w)
        k = np.cross(w, v); ew, ek = (e if isinstance(e, tuple) else (e, e))
        P = [tuple(o + w * ew / 2 * i + k * ek / 2 * j) for o in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        G['objet']('barre', P, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, g or s.g)

def rep(k, g='mobilier'): return R(k.get('x', 0), k.get('y', 0), k.get('rot', 0), k.get('z', 0), k.get('g', g))

# --- Façades et rue -------------------------------------------------------------------------------------------------------
def garde_corps(r, t0, t1, d, z, h=1.0, pas=0.12):
    a = ALU()
    r.boite(t0, t1, d - 0.02, d + 0.02, z + h - 0.04, z + h, a); r.boite(t0, t1, d - 0.012, d + 0.012, z + 0.06, z + 0.09, a)
    n = max(1, round((t1 - t0) / pas))
    for k in range(n + 1):
        t = t0 + (t1 - t0) * k / n; r.boite(t - 0.008, t + 0.008, d - 0.008, d + 0.008, z, z + h, a, faces='av g d')

def d_paroi(k):
    """Un mur de « l » mètres depuis (x, y), épaisseur e0..e1 vers l'extérieur, percé de « trous » [t0, t1, z0, z1, genre, options]."""
    r = rep(k, 'facade'); m = mu(k.get('matiere', 'enduit'), k['couleur'], k.get('rug', 0.85))
    e0, e1, l, z0, z1 = k.get('e0', 0.0), k.get('e1', 0.3), k['l'], k['z0'], k['z1']
    T = k.get('trous', []); a0 = k.get('t0', 0.0)
    ts = sorted({a0, l, *[v for q in T for v in q[:2]]}); zs = sorted({z0, z1, *[v for q in T for v in q[2:4]]})
    for a, b in zip(ts, ts[1:]):
        debut = None
        for c, d in list(zip(zs, zs[1:])) + [(z1, z1)]:
            plein = c < z1 and not any(q[0] <= a + 1e-6 and q[1] >= b - 1e-6 and q[2] <= c + 1e-6 and q[3] >= d - 1e-6 for q in T)
            if plein and debut is None: debut = c
            if not plein and debut is not None: r.boite(a, b, e0, e1, debut, c, m); debut = None
    for q in T:
        t0, t1, y0, y1, ge = q[:5]; o = q[5] if len(q) > 5 else {}
        if ge == 'fenetre': fenetre(r, t0, t1, y0, y1, e0, e1, o)
        elif ge == 'vitrine': vitrine(r, t0, t1, y0, y1, e0, e1, o)
        elif ge == 'loggia': loggia(r, t0, t1, y0, y1, e0, e1, o)

def fenetre(r, t0, t1, z0, z1, e0, e1, o):
    a = uni(o.get('cadre', '#33393f'), 0.4, 0.2); d = e1 - 0.2
    r.boite(t0, t1, d - 0.03, d, z0, z1, vitre_sombre())
    e = 0.06
    r.boite(t0, t0 + e, d, d + 0.04, z0, z1, a); r.boite(t1 - e, t1, d, d + 0.04, z0, z1, a)
    r.boite(t0, t1, d, d + 0.04, z1 - e, z1, a); r.boite(t0, t1, d, d + 0.04, z0, z0 + e, a)
    n = o.get('vantaux', 2 if t1 - t0 > 1 else 1)
    for i in range(1, n): t = t0 + (t1 - t0) * i / n; r.boite(t - 0.035, t + 0.035, d, d + 0.04, z0, z1, a)
    for i in range(1, o.get('traverses', 1)): z = z0 + (z1 - z0) * i / o['traverses']; r.boite(t0, t1, d, d + 0.03, z - 0.02, z + 0.02, a)
    r.boite(t0 - 0.03, t1 + 0.03, d, e1 + 0.05, z0 - 0.05, z0, uni(o.get('appui', '#4a525a'), 0.6))
    if o.get('balcon'):
        s = o['balcon']; r.boite(t0 - 0.12, t1 + 0.12, e1 - 0.02, e1 + s, z0 - 0.2, z0 - 0.02, ALU())
        garde_corps(r, t0 - 0.1, t1 + 0.1, e1 + s - 0.03, z0 - 0.02)
        for t in (t0 - 0.1, t1 + 0.1): r.boite(t - 0.01, t + 0.01, e1, e1 + s, z0 + 0.95, z0 + 0.98, ALU())
    if o.get('appuyee'): garde_corps(r, t0, t1, e1 - 0.05, z0, 0.95)
    if o.get('volets'):
        v = uni(o['volets'], 0.7); w = (t1 - t0) / 2
        for x0, x1 in ((t0 - w - 0.03, t0 - 0.03), (t1 + 0.03, t1 + w + 0.03)):
            r.boite(x0, x1, e1, e1 + 0.04, z0, z1, v)
            for i in range(int((z1 - z0) / 0.12)): r.boite(x0 + 0.05, x1 - 0.05, e1 + 0.04, e1 + 0.05, z0 + 0.06 + i * 0.12, z0 + 0.12 + i * 0.12, v, faces='av h b')
    if o.get('encadrement'):
        c = uni(o['encadrement'], 0.85); w = 0.14
        r.boite(t0 - w, t1 + w, e1, e1 + 0.03, z1, z1 + 0.2, c)
        for x in (t0 - w, t1): r.boite(x, x + w, e1, e1 + 0.025, z0, z1, c)

def vitrine(r, t0, t1, z0, z1, e0, e1, o):
    a = ALU(); d = o.get('d', e0 + 0.06); n = o.get('n', max(1, round((t1 - t0) / 0.95))); imp = o.get('imposte')
    r.face([(t0, d, z0), (t1, d, z0), (t1, d, z1), (t0, d, z1)], vitre(), 'verre')
    for i in range(n + 1):
        t = t0 + 0.03 + (t1 - t0 - 0.06) * i / n; r.boite(t - 0.03, t + 0.03, d - 0.06, d + 0.05, z0, z1, a)
    for z in (z0 + 0.04, z1 - 0.04, *([imp] if imp else [])): r.boite(t0, t1, d - 0.05, d + 0.04, z - 0.04, z + 0.04, a)
    if o.get('adhesif'): r.image(t0 + 0.06, t1 - 0.06, z0 + 0.1, z0 + o.get('adhesif_h', 1.9), d + 0.012, o['adhesif'], rug=0.3)
    if o.get('poignees'):
        for s in (-1, 1): t = (t0 + t1) / 2 + s * 0.12; r.cyl(t, d + 0.12, z0 + 0.7, 0.018, 1.3, uni('#c8ccd0', 0.25, 0.9))
    if o.get('bandeau'): r.image(t0, t1, o['bandeau_z'], z1, d + 0.07, o['bandeau'])

def loggia(r, t0, t1, z0, z1, e0, e1, o):
    p = o.get('prof', 1.3); bois = mu('bois', '#c98d55', 0.6); blanc = mu('enduit', '#eceae5'); f = -p
    r.boite(t0, t1, f - 0.05, f, z0, z1, mu('enduit', o.get('fond', '#d9a07c')), faces='av')
    r.boite(t0 - 0.02, t0, f, e0, z0, z1, blanc, faces='d g'); r.boite(t1, t1 + 0.02, f, e0, z0, z1, blanc, faces='g d')
    r.boite(t0, t1, f, e1, z1 - 0.04, z1, bois); r.boite(t0, t1, f, e1 + 0.08, z0 - 0.16, z0, ALU())
    w = min(1.9, (t1 - t0) * 0.7); tm = (t0 + t1) / 2
    r.boite(tm - w / 2, tm + w / 2, f, f + 0.03, z0 + 0.05, z0 + 2.2, vitre_sombre()); r.boite(tm - 0.03, tm + 0.03, f + 0.03, f + 0.06, z0 + 0.05, z0 + 2.2, ALU())
    garde_corps(r, t0, t1, e1 - 0.02, z0)
    for a, b in o.get('claustras', []):
        x0, x1 = t0 + (t1 - t0) * a, t0 + (t1 - t0) * b
        for x in (x0, x1 - 0.05): r.boite(x, x + 0.05, e1 - 0.14, e1 - 0.09, z0, z1 - 0.04, bois)
        n = int((z1 - z0 - 0.1) / 0.125)
        for i in range(n): r.boite(x0, x1, e1 - 0.13, e1 - 0.1, z0 + 0.05 + i * 0.125, z0 + 0.13 + i * 0.125, bois)

def d_boite(k):
    m = mu(k['matiere'], k['couleur'], k.get('rug', 0.85)) if k.get('matiere') else uni(k['couleur'], k.get('rug', 0.6), k.get('metal', 0), k.get('em', 0))
    rep(k, 'rue').boite(-k['l'] / 2, k['l'] / 2, -k['p'] / 2, k['p'] / 2, 0, k['h'], m)

def d_balcon(k):
    r = rep(k, 'etages'); l, p = k['l'], k['p']
    r.boite(0, l, 0, p, -0.2, 0, uni('#a9a49b', 0.9)); r.boite(0, l, p, p + 0.04, -0.22, 0.02, ALU()); garde_corps(r, 0, l, p, 0)
    for t in (0, l): q = r.sous(t, 0, 0, 90); garde_corps(q, -p, 0, 0, 0)

def d_sol(k):
    """Un sol en pente ou plat : quatre points [x, y, z] ou plus."""
    G['objet']('sol', k['pts'], [tuple(range(len(k['pts'])))], mu(k['matiere'], k['couleur'], k.get('rug', 0.85)), k.get('g', 'rue'), [[(p[0], p[1]) for p in k['pts']]])

def d_garde_corps(k): garde_corps(rep(k, k.get('g', 'rue')), 0, k['l'], 0, 0, k.get('h', 1.0), k.get('pas', 0.12))

def d_enseigne(k):
    r = rep(k, 'rue'); l, h = k['l'], k['h']; e = k.get('e', 0.06)
    r.boite(-l / 2, l / 2, -e, 0, 0, h, uni(k.get('fond', '#1a1b1e'), 0.5)); r.image(-l / 2, l / 2, 0, h, 0.004, k['image'], k.get('case'), k.get('em', 0))
    if k.get('double'): r.sous(0, -e, 0, 180).image(-l / 2, l / 2, 0, h, 0.004, k['image'], k.get('case'), k.get('em', 0))
    if k.get('fils'):
        for t in (-l / 2 + 0.05, l / 2 - 0.05): r.boite(t - 0.004, t + 0.004, -e / 2 - 0.004, -e / 2 + 0.004, h, h + k['fils'], uni('#222222'))

def d_oriflamme(k):
    r = rep(k, 'rue'); h = k.get('h', 3.4)
    r.boite(-0.35, 0.35, -0.25, 0.25, 0, 0.08, uni('#17181a', 0.7)); r.cyl(0.36, 0, 0, 0.018, h, uni('#d5d8db', 0.3, 0.8))
    for s in (r.sous(0, 0.005), r.sous(0, -0.005, 0, 180)): s.image(-0.36, 0.36, 0.55, h, 0, 'oriflamme')

def d_ancien(k):
    """Un immeuble ancien : l mètres depuis (x, y), n étages, volets, toit d'ardoise à lucarnes, boutiques au rez-de-chaussée."""
    r = rep(k, 'rue'); l, n = k['l'], k.get('etages', 3); hr, he = 3.7, k.get('he', 3.0); H = hr + n * he; pas = k.get('pas', 2.5)
    nt = max(1, int(l / pas)); mg = (l - nt * pas) / 2; trous = []
    for e in range(n):
        for i in range(nt):
            t = mg + (i + 0.5) * pas; z = hr + e * he + 0.75
            trous.append([t - 0.48, t + 0.48, z, z + 1.65 - 0.1 * e, 'fenetre', {'cadre': '#e9e7e1', 'volets': k.get('volets'), 'encadrement': k.get('encadrement'), 'traverses': 3, 'appui': '#a39c90'}])
    base = {x: k[x] for x in ('x', 'y', 'rot', 'z') if x in k}
    d_paroi({**base, 'g': 'rue', 'l': l, 'z0': hr, 'z1': H, 'couleur': k['couleur'], 'matiere': k.get('matiere', 'enduit'), 'trous': trous})
    r.boite(0, l, -k.get('prof', 9), -0.02, -1.2, H, mu('enduit', k['couleur']))
    nb = max(1, round(l / 6)); w = l / nb; tons = k.get('boutiques', ['#5b2a2c', '#2f4a45', '#2d3b52', '#6b5a3c'])
    for i in range(nb):
        c = uni(tons[i % len(tons)], 0.5); a = i * w
        r.boite(a, a + w, 0, 0.3, 3.0, hr, c); r.boite(a, a + 0.35, 0, 0.3, -1.2, 3.0, c); r.boite(a + w - 0.35, a + w, 0, 0.3, -1.2, 3.0, c)
        r.boite(a + 0.35, a + w - 0.35, 0, 0.12, -1.2, 0.45, c)
        r.boite(a + 0.35, a + w - 0.35, 0, 0.1, 0.45, 3.0, uni(('#6d5b43', '#51606b', '#75654d')[i % 3], 0.08, 0.35, 0.12))
        for t in (0.33, 0.66): r.boite(a + w * t - 0.03, a + w * t + 0.03, 0.1, 0.16, 0.45, 3.0, c)
    if k.get('enseigne'): r.image(l / 2 - 2.6, l / 2 + 2.6, 3.02, hr - 0.02, 0.31, k['enseigne'])
    r.boite(-0.1, l + 0.1, -0.1, 0.42, H, H + 0.22, uni('#b3aa9b', 0.9))
    ar = mu('brique', k.get('toit', '#4b5159'), 0.6); ht, rec = 2.6, 1.7
    r.face([(-0.1, 0.42, H + 0.22), (l + 0.1, 0.42, H + 0.22), (l + 0.1, -rec, H + ht), (-0.1, -rec, H + ht)], ar)
    r.boite(-0.1, l + 0.1, -k.get('prof', 9), -rec, H + 0.2, H + ht, ar)
    for i in range(0, nt, 1 if nt < 4 else 2):
        t = mg + (i + 0.5) * pas
        r.boite(t - 0.6, t + 0.6, -1.6, 0.05, H + 0.5, H + 1.95, mu('enduit', k['couleur'])); r.boite(t - 0.4, t + 0.4, 0.05, 0.07, H + 0.65, H + 1.75, vitre_sombre())
        r.face([(t - 0.8, 0.25, H + 1.9), (t, 0.25, H + 2.4), (t, -1.7, H + 2.4), (t - 0.8, -1.7, H + 1.9)], ar); r.face([(t + 0.8, 0.25, H + 1.9), (t, 0.25, H + 2.4), (t, -1.7, H + 2.4), (t + 0.8, -1.7, H + 1.9)], ar)

def d_arbre(k):
    r = rep(k, 'rue'); h = k.get('h', 7.5); ec = uni('#5a4a3c', 0.95); al = random.Random(k['x'] * 7 + k['y'])
    r.cyl(0, 0, 0, 0.16, h * 0.5, ec, 9)
    boules = [(al.gauss(0, h * 0.13), al.gauss(0, h * 0.13), h * al.uniform(0.45, 0.88), h * al.uniform(0.12, 0.19)) for _ in range(15)]
    for a, b, c, _ in boules: r.barre((0, 0, h * 0.38), (a, b, c), 0.05, ec)
    F_ = {}
    for a, b, c, q in boules:
        for _ in range(380):
            v = np.array([al.gauss(0, 1) for _ in range(3)]); v = v / (np.linalg.norm(v) + 1e-6) * q * al.uniform(0.6, 1.05)
            p = np.array((a, b, c)) + v; e = np.array([al.uniform(-1, 1) for _ in range(3)]) * 0.12; f = np.array([al.uniform(-1, 1) for _ in range(3)]) * 0.12
            F_.setdefault(al.choice(k.get('tons', ['#5d7a35', '#6f8a3c', '#49662c', '#8a8a3a'])), []).append([tuple(p - e), tuple(p + f), tuple(p + e), tuple(p - f)])
    for ton, fs in F_.items():
        P = [r.pt(*q) for f in fs for q in f]; G['objet']('feuilles', P, [tuple(range(i * 4, i * 4 + 4)) for i in range(len(fs))], uni(ton, 0.8), r.g)

def d_lampadaire(k):
    r = rep(k, 'rue'); a = uni('#23272b', 0.5, 0.5); h = k.get('h', 4.6)
    r.cyl(0, 0, 0, 0.1, 0.7, a); r.cyl(0, 0, 0.7, 0.045, h - 0.7, a); r.cyl(0, 0, h, 0.2, 0.42, uni('#e9ecec', 0.2, 0, 0.3), 6); r.cyl(0, 0, h + 0.42, 0.26, 0.07, a, 6)

def d_terrasse(k):
    r = rep(k, 'rue'); no = uni('#1d2023', 0.45, 0.3)
    r.cyl(0, 0, 0.72, 0.36, 0.03, mu('bois', '#a5713f', 0.4), 24); r.cyl(0, 0, 0.02, 0.03, 0.7, no); r.cyl(0, 0, 0, 0.22, 0.02, no, 20)
    r.cyl(0.1, 0.06, 0.75, 0.035, 0.09, uni('#f4f4f2', 0.3)); r.cyl(-0.12, -0.05, 0.75, 0.03, 0.13, uni('#c98f3c', 0.1))
    for a in k.get('chaises', (0, 95, 200)):
        q = R(r.x + 0.72 * math.sin(math.radians(a)), r.y - 0.72 * math.cos(math.radians(a)), a + 180, r.z, r.g); chaise(q, uni(k.get('couleur', '#25282b'), 0.5))

def chaise(q, m):
    q.boite(-0.21, 0.21, -0.21, 0.21, 0.44, 0.47, m)
    for t in (-0.19, 0.19):
        for d in (-0.19, 0.19): q.barre((t, d, 0.45), (t * 1.15, d * 1.15, 0), 0.025, m)
        q.barre((t, -0.2, 0.45), (t, -0.27, 0.86), 0.025, m)
    for z in (0.58, 0.68, 0.78): q.boite(-0.2, 0.2, -0.26, -0.24, z, z + 0.06, m)

def d_voiture(k):
    r = rep(k, 'rue'); c = uni(k.get('couleur', '#1f6fb5'), 0.18, 0.25); v = uni('#141a20', 0.05, 0.4); w = 0.86
    def ext(pr, m, l0, l1):
        n = len(pr); P = [r.pt(t, l0, z) for t, z in pr] + [r.pt(t, l1, z) for t, z in pr]
        G['objet']('auto', P, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], m, r.g)
    ext([(-2.0, 0.28), (2.0, 0.28), (2.03, 0.62), (1.9, 0.82), (1.0, 0.96), (-1.75, 0.98), (-2.03, 0.8)], c, -w, w)
    ext([(1.05, 0.95), (0.35, 1.42), (-1.2, 1.46), (-1.85, 0.97)], v, -w + 0.1, w - 0.1); ext([(0.4, 1.42), (0.3, 1.47), (-1.15, 1.51), (-1.3, 1.45)], c, -w + 0.12, w - 0.12)
    for t in (-1.25, 1.27):
        for s in (-1, 1):
            for ray, e, m in ((0.32, 0.0, uni('#121314', 0.9)), (0.2, 0.012, uni('#b9bdc1', 0.3, 0.8))):
                n = 20; d = s * (w - 0.18); d2 = s * (w + 0.02 + e); cz = 0.32
                P = [r.pt(t + ray * math.cos(2 * math.pi * i / n), q, cz + ray * math.sin(2 * math.pi * i / n)) for q in (d, d2) for i in range(n)]
                G['objet']('roue', P, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], m, r.g)
    for s in (-1, 1): r.boite(1.96, 2.04, s * 0.62 - 0.16, s * 0.62 + 0.16, 0.62, 0.74, uni('#eef2f5', 0.1, 0, 0.4)); r.boite(-2.05, -1.97, s * 0.66 - 0.12, s * 0.66 + 0.12, 0.68, 0.84, uni('#8e1616', 0.2))

# --- Le magasin -----------------------------------------------------------------------------------------------------------
RATIO = {'livres': 0.75, 'cartons': 0.75, 'petits': 0.75, 'electro': 0.70}
def moyenne(nom, case):
    if nom not in IMAGES:
        im = bpy.data.images.load(os.path.join(DOSSIER, nom + '.jpg'), check_existing=True); w, h = im.size
        px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(h, w, 4)[::8, ::8, :3]
        C, L_ = PLANCHES[nom]; hh, ww = px.shape[:2]
        IMAGES[nom] = [np.median(px[int(hh * (1 - (n // C + 1) / L_)):int(hh * (1 - (n // C) / L_)), int(ww * (n % C) / C):int(ww * (n % C + 1) / C)].reshape(-1, 3), axis=0) for n in range(C * L_)]
    return '#' + ''.join('%02x' % (min(15, max(0, round(float(v) * 15))) * 17) for v in IMAGES[nom][case])

def produit(r, t, w, d0, d1, z, h, pl, case=None):
    """Une boîte dont la face avant est une case de la planche."""
    C, L_ = PLANCHES[pl]; n = rnd.randrange(C * L_) if case is None else case
    r.boite(t - w / 2, t + w / 2, d0, d1, z, z + h, uni(moyenne(pl, n), 0.55), faces='g d h ar'); r.image(t - w / 2, t + w / 2, z, z + h, d1, pl, n)

def garnir(r, l, d0, d1, z, h, pl, taille, plein=0.93):
    t = -l / 2 + 0.03
    while True:
        hh = min(h, taille * rnd.uniform(0.82, 1.08)); w = hh * RATIO[pl] * rnd.uniform(0.92, 1.1)
        if t + w > l / 2 - 0.02: break
        if rnd.random() < plein:
            pr = min(d1 - d0, w * 0.8 if pl != 'livres' else 0.12); produit(r, t + w / 2, w, d1 - pr - rnd.uniform(0, 0.02), d1 - rnd.uniform(0, 0.02), z, hh, pl)
        t += w + rnd.uniform(0.008, 0.04)

def etageres(r, l, p, h, n, pl, taille, d0=0.0, prix=True):
    b = uni('#f0f0ee', 0.4); r.boite(-l / 2, l / 2, d0, d0 + p + 0.06, 0, 0.12, b); e = (h - 0.12) / n
    for i in range(n):
        z = 0.12 + i * e; pp = p if i else p + 0.04
        if i: r.boite(-l / 2, l / 2, d0, d0 + pp, z - 0.025, z, b)
        if prix: r.boite(-l / 2, l / 2, d0 + pp, d0 + pp + 0.008, z - 0.035, z + 0.01, uni('#dfe1e2', 0.4), faces='av')
        garnir(r, l, d0 + 0.02, d0 + pp - 0.02, z, e - 0.07, pl[i % len(pl)] if isinstance(pl, list) else pl, taille)

def d_gondole(k):
    r = rep(k); l, h, p = k.get('l', 4), k.get('h', 1.5), k.get('p', 0.42); b = uni('#f0f0ee', 0.4)
    r.boite(-l / 2, l / 2, -0.03, 0.03, 0, h, b)
    for q in (r, r.sous(0, 0, 0, 180)): etageres(q, l, p, h, k.get('n', 4), k.get('pl', 'cartons'), k.get('taille', 0.28), 0.03)
    if k.get('tete', True):
        for s in (90, -90):
            q = r.sous(l / 2 * (1 if s == -90 else -1), 0, 0, 0); q = R(q.x, q.y, r.rot + (90 if s == -90 else -90), r.z, r.g)
            etageres(q, 0.86, 0.32, h, k.get('n', 4), k.get('pl', 'cartons'), k.get('taille', 0.28), 0.0)

def d_mural(k):
    """Un rayon le long d'un mur : fond blanc rainuré, tablettes ou broches, bandeau d'enseignes au-dessus."""
    r = rep(k); l, h, zb = k['l'], k.get('h', 2.1), k.get('bandeau', 2.45)
    r.boite(-l / 2, l / 2, 0, 0.05, 0, zb + 0.5, uni('#ededeb', 0.5))
    etageres(r, l, k.get('p', 0.42), h, k.get('n', 5), k.get('pl', 'petits'), k.get('taille', 0.26), 0.05)
    e = k.get('enseignes', []); w = l / max(1, len(e))
    for i, nom in enumerate(e): r.image(l / 2 - (i + 1) * w, l / 2 - i * w, zb, zb + min(0.5, w * 0.16), 0.07, nom)

def d_machines(k):
    r = rep(k); n = k.get('n', 8); w = 0.66; l = n * w
    r.boite(-l / 2 - 0.05, l / 2 + 0.05, -0.68, 0.04, 0, 0.12, uni('#e9e9e7', 0.4))
    for i in range(n):
        t = -l / 2 + (i + 0.5) * w; c = rnd.choice((0, 0, 1, 1, 2, 3)) if k.get('genre') != 'four' else 5
        r.boite(t - 0.3, t + 0.3, -0.62, 0, 0.12, 0.97, uni(moyenne('electro', c), 0.25), faces='g d h ar'); r.image(t - 0.3, t + 0.3, 0.12, 0.97, 0, 'electro', c, rug=0.2)
        if rnd.random() < 0.7: r.image(t - 0.09, t + 0.09, 1.0, 1.16, -0.1, 'bonplan', haut_d=-0.16)
    if k.get('fronton', True): r.boite(-l / 2, l / 2, -0.7, -0.66, 0, 1.3, uni('#f0f0ee', 0.4))

def portable(q, z, i):
    a = uni(rnd.choice(('#2b2d31', '#8f9398', '#1b1c1f')), 0.3, 0.6)
    q.boite(-0.17, 0.17, -0.02, 0.21, z, z + 0.016, a); q.boite(-0.145, 0.145, 0.02, 0.12, z + 0.016, z + 0.018, uni('#0f1012', 0.6), faces='h')
    q.face([(-0.17, -0.02, z + 0.015), (0.17, -0.02, z + 0.015), (0.17, -0.095, z + 0.235), (-0.17, -0.095, z + 0.235)], a)
    q.image(-0.16, 0.16, z + 0.03, z + 0.225, -0.018, 'ecrans', i, 1.6, haut_d=-0.085)

def d_ilot(k):
    """Une table longue en bois clair : ordinateurs ou téléphones des deux côtés, accessoires accrochés dessous."""
    r = rep(k); l, p, h = k.get('l', 4.5), k.get('p', 1.3), 0.95
    r.boite(-l / 2, l / 2, -p / 2, p / 2, h - 0.05, h, mu('bois', '#d9c7a8', 0.45)); r.boite(-l / 2 + 0.05, l / 2 - 0.05, -0.03, 0.03, 0.12, h - 0.05, uni('#f0f0ee', 0.4))
    r.boite(-l / 2, l / 2, -p / 2, p / 2, 0, 0.12, uni('#f0f0ee', 0.4))
    for q in (r, r.sous(0, 0, 0, 180)):
        for z in (0.16, 0.42, 0.67): garnir(q, l - 0.1, 0.1, p / 2 - 0.12, z, 0.22, 'petits', 0.22, 0.97)
        for i in range(int(l / 0.55)):
            t = -l / 2 + 0.32 + i * 0.55
            if k.get('genre') == 'telephones':
                q.boite(t - 0.06, t + 0.06, 0.28, 0.4, h, h + 0.05, uni('#e4e4e2')); q.image(t - 0.04, t + 0.04, h + 0.05, h + 0.2, 0.36, 'ecrans', i, 1.3, haut_d=0.26)
            else: portable(q.sous(t, 0.27), h, i)
            q.image(t + 0.18, t + 0.27, h, h + 0.09, p / 2 - 0.05, 'bonplan', haut_d=p / 2 - 0.1)

def d_moniteurs(k):
    r = rep(k); l = k.get('l', 4); b = uni('#f0f0ee', 0.4); r.boite(-l / 2, l / 2, -0.03, 0.03, 0, 1.25, b)
    for q in (r, r.sous(0, 0, 0, 180)):
        etageres(q, l, 0.45, 0.9, 2, 'cartons', 0.34, 0.03); q.boite(-l / 2, l / 2, 0.03, 0.48, 0.9, 0.93, b)
        for i in range(int(l / 0.7)):
            t = -l / 2 + 0.38 + i * 0.7; q.boite(t - 0.1, t + 0.1, 0.15, 0.33, 0.93, 0.945, uni('#17181a')); q.boite(t - 0.02, t + 0.02, 0.2, 0.23, 0.94, 1.1, uni('#17181a'))
            q.boite(t - 0.31, t + 0.31, 0.22, 0.25, 1.05, 1.42, uni('#0d0e10', 0.3)); q.image(t - 0.3, t + 0.3, 1.065, 1.405, 0.252, 'ecrans', i + 2, 1.6)

def d_mur_teles(k):
    r = rep(k); l = k['l']; r.boite(-l / 2, l / 2, 0, 0.05, 0, 3.0, uni('#d9dadb', 0.5)); r.boite(-l / 2, l / 2, 0.05, 0.5, 0, 0.14, uni('#f0f0ee', 0.4))
    e = k.get('enseignes', []); w = l / max(1, len(e))
    for i, nom in enumerate(e): r.image(l / 2 - (i + 1) * w, l / 2 - i * w, 2.62, 2.62 + min(0.42, w * 0.17), 0.07, nom)
    for rang, (z, larg) in enumerate(((0.55, 1.45), (1.65, 1.45))):
        n = int(l / (larg + 0.1)); p = l / n
        r.boite(-l / 2, l / 2, 0.05, 0.4, z - 0.08, z - 0.05, uni('#f0f0ee', 0.4))
        for i in range(n):
            t = -l / 2 + (i + 0.5) * p; h = larg * 0.5625; r.boite(t - larg / 2, t + larg / 2, 0.2, 0.25, z, z + h + 0.03, uni('#0c0d0f', 0.25))
            r.image(t - larg / 2 + 0.015, t + larg / 2 - 0.015, z + 0.02, z + h + 0.01, 0.252, 'ecrans', 0 if (i // 4) % 2 == 0 else 2 + rang, 1.8, rug=0.15)
            r.image(t + larg / 2 - 0.2, t + larg / 2 - 0.02, z - 0.12, z, 0.41, 'bonplan')
    n = int(l / 0.9)
    for i in range(n):
        if rnd.random() < 0.6: t = -l / 2 + (i + 0.5) * 0.9; produit(r, t, 0.62, 0.3, 0.48, 0.14, 0.3, 'cartons', rnd.choice((3, 1, 13)))

def d_salon(k):
    """Le salon télé : tapis, terrain de football, deux fauteuils, téléviseur géant, enceintes. L'avant regarde l'écran."""
    r = rep(k); r.boite(-2.4, 2.4, -2.0, 2.3, 0, 0.03, uni('#cfc8b8', 0.95)); r.boite(-1.75, 1.75, -0.55, 1.6, 0.03, 0.04, uni('#26282a', 0.9))
    r.face([(-1.7, 1.55, 0.043), (1.7, 1.55, 0.043), (1.7, -0.5, 0.043), (-1.7, -0.5, 0.043)], m_image('foot', 0, 0.95), None, [(0, 1), (1, 1), (1, 0), (0, 0)])
    j = uni('#e3b23c', 0.75)
    for t in (-0.95, 0.95):
        q = r.sous(t, -1.2)
        q.boite(-0.45, 0.45, -0.4, 0.42, 0.16, 0.44, j); q.boite(-0.45, 0.45, -0.52, -0.3, 0.16, 0.84, j)
        for s in (-1, 1): q.boite(min(s * 0.45, s * 0.62), max(s * 0.45, s * 0.62), -0.52, 0.42, 0.16, 0.62, j)
        for a in (-0.55, 0.55):
            for b in (-0.45, 0.36): q.boite(a - 0.02, a + 0.02, b - 0.02, b + 0.02, 0.03, 0.16, uni('#b9bdc1', 0.3, 0.8))
    r.cyl(0, -1.15, 0.03, 0.04, 0.42, uni('#e9e9e7')); r.cyl(0, -1.15, 0.45, 0.3, 0.03, uni('#f1f1ef', 0.3), 24); r.cyl(0, -1.15, 0.48, 0.05, 0.16, uni('#2b2d30', 0.3))
    for i in range(14): x, y, z = r.pt(rnd.uniform(-0.12, 0.12), -1.15 + rnd.uniform(-0.12, 0.12), rnd.uniform(0.72, 1.0)); G['sphere']('fleur', x, y, z, 0.03, uni('#e9c9d8', 0.7), r.g)
    q = r.sous(0, 2.0, 0.03, 180); q.boite(-1.1, 1.1, -0.2, 0.25, 0.36, 0.42, mu('bois', '#cdb893', 0.5))
    for t in (-1.05, 1.05): q.boite(t - 0.03, t + 0.03, -0.2, 0.25, 0, 0.36, uni('#17181a'))
    q.boite(-0.9, 0.9, -0.04, 0.02, 0.5, 1.56, uni('#0b0c0e', 0.25)); q.image(-0.88, 0.88, 0.52, 1.54, 0.022, 'ecrans', 4, 2.2, rug=0.15); q.boite(-0.3, 0.3, -0.12, 0.12, 0.42, 0.5, uni('#0b0c0e'))
    for t in (-1.42, 1.42): q.boite(t - 0.12, t + 0.12, -0.15, 0.15, 0, 1.1, uni('#eeeeec', 0.35)); q.boite(t - 0.09, t + 0.09, 0.15, 0.155, 0.25, 1.05, uni('#17181a', 0.8))

def d_cartons(k):
    r = rep(k); w, h = k.get('w', 0.42), k.get('h', 0.56)
    for i in range(k.get('nx', 3)):
        for j in range(k.get('ny', 2)):
            for z in range(rnd.randint(1, k.get('nz', 3))):
                c = k['case'] if 'case' in k else rnd.randrange(24); q = r.sous((i - (k.get('nx', 3) - 1) / 2) * (w + 0.03), (j - (k.get('ny', 2) - 1) / 2) * (w + 0.03), z * h, rnd.uniform(-3, 3))
                q.boite(-w / 2, w / 2, -w / 2, w / 2, 0, h, uni(moyenne('cartons', c), 0.6), faces='h b')
                for a in (0, 90, 180, 270): R(q.x, q.y, q.rot + a, q.z, q.g).image(-w / 2, w / 2, 0, h, w / 2, 'cartons', c)

def d_guirlande(k):
    a, b = k['de'], k['a']; L_ = math.hypot(b[0] - a[0], b[1] - a[1]); r = R(a[0], a[1], math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])), 0)
    z = lambda t: k.get('z', 3.4) - 1.6 * k.get('fleche', 0.25) * (1 - ((2 * t / L_ - 1) ** 2)); n = int(L_ / 0.55); bl = uni('#f4f4f2')
    for i in range(n):
        t0, t1 = L_ * i / n, L_ * (i + 1) / n; r.barre((t0, 0, z(t0)), (t1, 0, z(t1)), 0.015, bl); tm = (t0 + t1) / 2; c = rnd.randrange(16)
        for q, x in ((r, tm), (R(r.pt(0, 0, 0)[0], r.pt(0, 0, 0)[1], r.rot + 180), -tm)): q.image(x - 0.19, x + 0.19, z(tm) - 0.27, z(tm) - 0.01, 0.002, 'drapeaux', c)

def d_portique(k):
    r = rep(k); l, h = k.get('l', 3.0), 2.5; ro = uni('#c8242a', 0.45)
    for t in (-l / 2, l / 2):
        r.boite(t - 0.28, t + 0.28, -0.12, 0.12, 0, h, ro)
        for q, s in ((r, t), (r.sous(0, 0, 0, 180), -t)): q.image(s - 0.28, s + 0.28, 0.05, h, 0.125, 'marques_v')
        r.boite(t - 0.45, t + 0.45, -0.4, 0.4, 0, 0.03, uni('#f0f0ee'))
    r.boite(-l / 2 - 0.28, l / 2 + 0.28, -0.12, 0.12, h, h + 0.55, ro)
    for q in (r, r.sous(0, 0, 0, 180)): q.image(-l / 2 - 0.28, l / 2 + 0.28, h, h + 0.55, 0.125, 'marques')

def d_borne(k):
    r = rep(k); r.boite(-0.42, 0.42, -0.06, 0.06, 0.35, 1.9, uni('#0c0d0f', 0.3)); r.image(-0.39, 0.39, 0.42, 1.84, 0.062, 'borne', None, 1.4); r.boite(-0.45, 0.45, -0.3, 0.3, 0, 0.05, uni('#1a1b1e')); r.boite(-0.1, 0.1, -0.04, 0.04, 0.05, 0.35, uni('#1a1b1e'))

def d_antivol(k):
    r = rep(k)
    for i in range(k.get('n', 3)):
        t = i * 1.2; g = uni('#c9ccce', 0.3, 0.7)
        for d in (-0.28, 0.28): r.boite(t - 0.02, t + 0.02, d - 0.025, d + 0.025, 0, 1.55, g)
        for z in (0.1, 0.6, 1.1, 1.52): r.boite(t - 0.015, t + 0.015, -0.28, 0.28, z, z + 0.03, g)

def d_bac(k):
    """Un présentoir blanc en gradins, livres et disques posés à plat et de face, affichette au-dessus."""
    r = rep(k); l = k.get('l', 1.8); b = uni('#f1f1ef', 0.4)
    for q in (r, r.sous(0, 0, 0, 180)):
        for i, (d, h) in enumerate(((0.62, 0.34), (0.42, 0.62), (0.22, 0.9))):
            q.boite(-l / 2, l / 2, 0, d, 0, h, b); garnir(q, l, d - 0.18, d - 0.03, h, 0.24, 'livres', 0.24, 0.97)
        n = max(1, int(l / 0.7))
        for i in range(n): t = -l / 2 + (i + 0.5) * l / n; q.image(t - 0.3, t + 0.3, 1.2, 1.5, 0.02, 'bonplan')
    r.boite(-l / 2, l / 2, -0.015, 0.015, 0.9, 1.52, b)

def d_tourniquet(k):
    r = rep(k); g = uni('#d5d7d9', 0.3, 0.6); r.cyl(0, 0, 0, 0.26, 0.04, g, 20); r.cyl(0, 0, 0, 0.02, 1.8, g)
    for a in range(0, 360, 60):
        q = R(r.x, r.y, a, r.z, r.g)
        for i in range(6): q.image(-0.11, 0.11, 0.3 + i * 0.25, 0.52 + i * 0.25, 0.24, 'livres', haut_d=0.2)

def d_pilier(k):
    r = rep(k); l, h = k.get('l', 0.5), k['h']; j = k.get('jaune'); no = uni('#1d1e21', 0.6)
    r.boite(-l / 2, l / 2, -l / 2, l / 2, 0, h, no)
    if j:
        e = l / 2 + 0.02; r.boite(-e, e, -e, e, 0, 2.35, uni('#e8a81e', 0.6))
        for a in (0, 90, 180, 270): R(r.x, r.y, a, r.z, r.g).boite(-0.33, 0.33, e, e + 0.03, 1.15, 2.1, no); R(r.x, r.y, a, r.z, r.g).image(-0.3, 0.3, 1.18, 2.07, e + 0.032, 'affiche')

def d_pouf(k): r = rep(k); w = k.get('l', 0.6); r.boite(-w / 2, w / 2, -0.3, 0.3, 0.03, 0.46, uni('#ecb11f', 0.7)); r.boite(-w / 2 + 0.04, w / 2 - 0.04, -0.26, 0.26, 0, 0.03, uni('#1a1a1a'))

def d_caisse(k):
    r = rep(k); l = k.get('l', 3.4); r.boite(-l / 2, l / 2, -0.4, 0.3, 0, 1.0, uni('#26282c', 0.5)); r.boite(-l / 2 - 0.03, l / 2 + 0.03, -0.45, 0.36, 1.0, 1.04, mu('bois', '#d9c7a8', 0.4))
    for t in (-l / 4, l / 4):
        q = r.sous(t, -0.1, 1.04, 180); q.boite(-0.03, 0.03, -0.03, 0.03, 0, 0.16, uni('#17181a')); q.boite(-0.19, 0.19, -0.02, 0.01, 0.14, 0.42, uni('#17181a')); q.image(-0.18, 0.18, 0.15, 0.41, 0.012, 'ecrans', 2, 1.2)
        r.boite(t + 0.3, t + 0.42, 0, 0.18, 1.04, 1.1, uni('#17181a'))
    r.image(-0.7, 0.7, 0.3, 0.82, 0.304, k.get('image', 'fnac_noir'))

# --- Plafonds -------------------------------------------------------------------------------------------------------------
def d_charpente(k):
    """Une halle : toit à deux pentes en bac acier (faîtage le long de x), portiques noirs, pannes, contreventements, chemins de câbles."""
    x0, x1, y0, y1 = k['cadre']; he, hf = k['egout'], k['faitage']; ym = (y0 + y1) / 2; g = 'plafond'; r = R(0, 0, 0, 0, g); bac = mu('bac', k.get('couleur', '#b9bcbe'), 0.55)
    zt = lambda y: he + (hf - he) * (1 - abs(y - ym) / (ym - y0)); no = uni('#1c1e21', 0.5, 0.3); gr = uni('#6d7276', 0.5, 0.5)
    for a, b in ((y0, ym), (ym, y1)):
        P = [(x0, a, zt(a)), (x1, a, zt(a)), (x1, b, zt(b)), (x0, b, zt(b))]; G['objet']('toit', P, [(0, 1, 2, 3)], bac, g, [[(p[0], p[1]) for p in P]])
    for x in (x0, x1): G['objet']('pignon', [(x, y0, he - 0.05), (x, y1, he - 0.05), (x, ym, hf)], [(0, 1, 2)], bac, g, [[(y0, 0), (y1, 0), (ym, 1)]])
    p = lambda x, y, dz=0.0: (x, -y, zt(y) + dz)
    n = max(1, round((x1 - x0) / k.get('pas', 5.7))); xs = [x0 + (x1 - x0) * i / n for i in range(n + 1)]
    for x in xs:
        x = min(max(x, x0 + 0.2), x1 - 0.2)
        for a, b in ((y0, ym), (ym, y1)): r.barre(p(x, a, -0.42), p(x, b, -0.42), (0.2, 0.42), no)
        for y in (y0 + 0.25, y1 - 0.25): r.boite(x - 0.12, x + 0.12, -y - 0.18, -y + 0.18, 0, he, no)
    ny = 6
    for i in range(1, 2 * ny):
        y = y0 + (y1 - y0) * i / (2 * ny); r.barre(p(x0, y, -0.12), p(x1, y, -0.12), (0.08, 0.16), gr)
    for a, b in list(zip(xs, xs[1:]))[::2]: r.barre(p(a, y0 + 1, -0.3), p(b, ym - 1, -0.3), 0.05, no); r.barre(p(b, y0 + 1, -0.3), p(a, ym - 1, -0.3), 0.05, no); r.barre(p(a, y1 - 1, -0.3), p(b, ym + 1, -0.3), 0.05, no)
    for y in k.get('cables', []): chemin_cables(R(x0, y, 0, zt(y) - 1.0, g), x1 - x0)
    for x, y, w in k.get('puits', []):
        s = 1 if y < ym else -1; P = [(x + a, y + b, zt(y + b) - 0.02) for a, b in ((-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2))]
        G['objet']('puits', P, [(0, 1, 2, 3)], uni('#dfeaf6', 0.2, 0, k.get('puits_force', 5)), g)

def chemin_cables(r, l):
    m = uni('#a9adb0', 0.35, 0.8)
    for d in (-0.15, 0.15): r.boite(0, l, d - 0.01, d + 0.01, 0, 0.07, m)
    for i in range(int(l / 0.16)): r.boite(i * 0.16, i * 0.16 + 0.09, -0.15, 0.15, 0, 0.006, m, faces='b h')
    for t in np.arange(1, l, 3): r.boite(t - 0.006, t + 0.006, -0.17, -0.155, 0, 0.95, m)
def d_cables(k): chemin_cables(rep(k, 'plafond'), k['l'])

def d_rail(k):
    """Un cadre de rails noirs suspendu, avec sa ligne de lumière et ses projecteurs."""
    x0, x1, y0, y1 = k['cadre']; z = k['z']; no = uni('#131416', 0.5, 0.3); c = k.get('couleur', '#fff3e2'); em = uni(c, 0.5, 0, k.get('force', 9))
    for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        L_ = math.hypot(b[0] - a[0], b[1] - a[1]); r = R(a[0], a[1], math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])), z, 'plafond')
        r.boite(-0.03, L_ + 0.03, -0.03, 0.03, 0, 0.07, no); r.boite(0, L_, -0.018, 0.018, -0.006, 0, em)
        for t in np.arange(0.8, L_, 3.2): r.boite(t - 0.004, t + 0.004, -0.004, 0.004, 0.07, k.get('haut', 0.5), no)
        if k.get('spots'):
            for t in np.arange(1.0, L_, 1.8):
                r.barre((t, 0.0, -0.02), (t + 0.08, -0.12, -0.24), 0.09, no); r.barre((t + 0.08, -0.12, -0.24), (t + 0.083, -0.125, -0.25), 0.07, uni('#fff1dc', 0.3, 0, 25))

def poser(d):
    f = globals().get('d_' + d['t'])
    if not f: print('decor inconnu :', d['t']); return
    f({k: v for k, v in d.items() if k != 't'})
