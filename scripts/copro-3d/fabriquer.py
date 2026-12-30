# Le fabricant des immeubles de l'onglet Copropriété (29 déc. 2026, Jules : « c'est pas la bonne méthode, le collage des
# images ; claude.ai a fait autrement »). La méthode de claude.ai et des visites de Nancy et de la Fnac : l'immeuble écrit
# en code dans Blender, des matières en recettes (aucune photo plaquée), le soleil et le ciel calculés par Cycles, des
# rendus aux angles des photos pour comparer, puis la lumière cuite dans les textures et un fichier léger pour la page.
#
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/copro-3d/fabriquer.py -- <immeuble.py> <sortie/> \
#       [--brouillon] [--comparer] [--sans-cuisson]
#
# <immeuble.py> : la forme de CET immeuble, écrite par Claude avec les fonctions ci-dessous (voir docs/recette-copro-3d.md).
# Sortie : maquette.glb (lumière cuite), zones.json, index.html (la page, toujours la même), compare-<vue>.png.
# --comparer : rend les vues déclarées par vue_photo(), pour les mettre à côté des photos ; --sans-cuisson : rien d'autre.
# --brouillon : petites textures et peu d'échantillons, pour vérifier en quelques minutes.
#
# Repères (Blender) : mètres, x le long de la rue (vers la droite vu de la rue), y vers le fond (la façade sur rue est en
# y = 0, la rue en y négatif), z vers le haut. La page les reçoit tournés pour three.js : (x, z, -y).

import bpy, bmesh, sys, os, json, math, time, shutil
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SOURCE, SORTIE = ARGS[0], ARGS[1]
OPT = {a[2:]: True for a in ARGS[2:] if a.startswith('--')}
BROUILLON = bool(OPT.get('brouillon'))
T0 = time.time()
def dire(*a): print('[copro-3d %5.1fs]' % (time.time() - T0), *a, flush=True)
os.makedirs(SORTIE, exist_ok=True)

# --- La scène -------------------------------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
COLL = SC.collection
SC.render.engine = 'CYCLES'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices: d.use = d.type != 'CPU'
    SC.cycles.device = 'GPU'
except Exception as e:
    dire('pas de GPU :', e)
CY = SC.cycles
CY.use_adaptive_sampling = True
CY.use_denoising = True
for k, v in (('denoiser', 'OPENIMAGEDENOISE'), ('denoising_use_gpu', True), ('use_auto_tile', True), ('tile_size', 1024)):
    try: setattr(CY, k, v)
    except Exception: pass
CY.max_bounces = 5; CY.diffuse_bounces = 3; CY.glossy_bounces = 2; CY.transmission_bounces = 2
CY.sample_clamp_indirect = 5.0
SC.view_settings.view_transform = 'Standard'   # la page fait elle-même la courbe de tons : ce qui est cuit reste linéaire
SC.view_settings.exposure = 0.0

def rgb(h):
    if isinstance(h, (tuple, list)): return tuple(h[:3]) + (1.0,)
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)

CIEL = {'haut': '#6f9fd6', 'bas': '#dde8f1', 'force': 0.9}
SOLEIL = {'vers': (-0.45, -0.75, 0.62), 'force': 3.2}
EXPO = {'v': -1.0}
def exposition(v):
    """Le réglage de pose des rendus et des textures cuites (en diaphragmes : -1, deux fois moins de lumière)."""
    EXPO['v'] = v
def ciel(haut=None, bas=None, force=None): CIEL.update({k: v for k, v in (('haut', haut), ('bas', bas), ('force', force)) if v is not None})
def soleil(vers=None, force=None):
    if vers: SOLEIL['vers'] = vers
    if force: SOLEIL['force'] = force

def monter_lumiere():
    w = bpy.data.worlds.new('ciel'); SC.world = w; w.use_nodes = True
    N, L = w.node_tree.nodes, w.node_tree.links
    bg = N['Background']; bg.inputs['Strength'].default_value = CIEL['force']
    v = Vector(SOLEIL['vers']).normalized()
    try:
        # Le ciel physique de Blender (diffusion multiple), sans disque : le soleil, c'est la lampe ci-dessous.
        sk = N.new('ShaderNodeTexSky'); sk.sky_type = 'MULTIPLE_SCATTERING'; sk.sun_disc = False
        sk.sun_elevation = math.asin(max(0.05, v.z)); sk.sun_rotation = math.atan2(v.x, v.y)
        sk.air_density = 1.0; sk.aerosol_density = 1.2
        L.new(sk.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = CIEL['force'] * 0.22
    except Exception as e:
        dire('ciel en dégradé :', e)
        tc = N.new('ShaderNodeTexCoord'); sx = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sx.inputs[0])
        r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.5; r.color_ramp.elements[0].color = rgb(CIEL['bas'])
        r.color_ramp.elements[1].position = 0.85; r.color_ramp.elements[1].color = rgb(CIEL['haut'])
        L.new(sx.outputs[2], r.inputs[0]); L.new(r.outputs[0], bg.inputs['Color'])
    ld = bpy.data.lights.new('soleil', 'SUN'); ld.energy = SOLEIL['force']; ld.angle = math.radians(2.5); ld.color = (1, 0.95, 0.88)
    o = bpy.data.objects.new('soleil', ld); o.rotation_euler = Vector(SOLEIL['vers']).normalized().to_track_quat('Z', 'Y').to_euler()
    COLL.objects.link(o)

# --- Les matières : des recettes, calées sur les couleurs des photos -----------------------------------------------------
MATS = {}
def matiere(nom, couleur='#bbbbbb', rugosite=None, echelle=1.0):
    """enduit, pierre, brique, ardoise, tuiles, zinc, verre, peint, metal, bois, beton, asphalte, paves, trottoir, store,
    lames (volet roulant), tissu (rideau, store banne), feuillage, lumiere (plafonnier, néon), uni."""
    k = (nom, str(couleur), rugosite, echelle)
    if k in MATS: return MATS[k]
    m = bpy.data.materials.new('%s-%d' % (nom, len(MATS))); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    b = N['Principled BSDF']; c = rgb(couleur)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rugosite if rugosite is not None else 0.85
    tc = N.new('ShaderNodeTexCoord')
    # Coordonnées « de façade » : la somme x + y court le long des murs quelle que soit leur orientation, z monte.
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs[0])
    ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'; L.new(sep.outputs[0], ad.inputs[0]); L.new(sep.outputs[1], ad.inputs[1])
    fa = N.new('ShaderNodeCombineXYZ'); L.new(ad.outputs[0], fa.inputs[0]); L.new(sep.outputs[2], fa.inputs[1])
    sol = N.new('ShaderNodeCombineXYZ'); L.new(sep.outputs[0], sol.inputs[0]); L.new(sep.outputs[1], sol.inputs[1])
    def ramp(fac, ecart):
        r = N.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].color = tuple(max(0, x * (1 - ecart)) for x in c[:3]) + (1,)
        r.color_ramp.elements[1].color = tuple(min(1, x * (1 + ecart)) for x in c[:3]) + (1,)
        L.new(fac, r.inputs['Fac']); return r.outputs['Color']
    def relief(h, force):
        bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = force; bu.inputs['Distance'].default_value = 0.02
        L.new(h, bu.inputs['Height']); L.new(bu.outputs['Normal'], b.inputs['Normal'])
    def bruit(echelle_, detail=6, vec=None):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = echelle_ * echelle; n.inputs['Detail'].default_value = detail
        L.new(vec or tc.outputs['Object'], n.inputs['Vector']); return n
    def briques(l, h, mortier, vec, ecart=0.1, mc=None, offset=0.5):
        br = N.new('ShaderNodeTexBrick'); br.offset = offset
        br.inputs['Scale'].default_value = 1.0 * echelle; br.inputs['Brick Width'].default_value = l; br.inputs['Row Height'].default_value = h
        br.inputs['Mortar Size'].default_value = mortier; br.inputs['Bias'].default_value = 0.0
        br.inputs['Color1'].default_value = tuple(x * (1 + ecart) for x in c[:3]) + (1,)
        br.inputs['Color2'].default_value = tuple(x * (1 - ecart) for x in c[:3]) + (1,)
        br.inputs['Mortar'].default_value = mc or tuple(x * 0.55 for x in c[:3]) + (1,)
        L.new(vec, br.inputs['Vector']); return br
    def vieillir(couleur, force=1.0):
        """Ce qui fait vrai : les recoins plus sombres (occlusion), les coulures sous les appuis, le pied de mur sali."""
        ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.35; ao.samples = 8
        inv = N.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0; L.new(ao.outputs['AO'], inv.inputs[1])
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (7, 7, 0.35); L.new(tc.outputs['Object'], mp.inputs[0])
        co = N.new('ShaderNodeTexNoise'); co.inputs['Scale'].default_value = 3.0; co.inputs['Detail'].default_value = 4; L.new(mp.outputs[0], co.inputs['Vector'])
        cr = N.new('ShaderNodeMapRange'); cr.inputs['From Min'].default_value = 0.52; cr.inputs['From Max'].default_value = 0.75; L.new(co.outputs['Fac'], cr.inputs['Value'])
        pied = N.new('ShaderNodeMapRange'); pied.inputs['From Min'].default_value = 1.1; pied.inputs['From Max'].default_value = 0.0
        pied.inputs['To Min'].default_value = 0.0; pied.inputs['To Max'].default_value = 1.0; L.new(sep.outputs[2], pied.inputs['Value'])
        def fois(a, k):
            m_ = N.new('ShaderNodeMath'); m_.operation = 'MULTIPLY'; L.new(a, m_.inputs[0]); m_.inputs[1].default_value = k; return m_.outputs[0]
        def plus(a, b_):
            m_ = N.new('ShaderNodeMath'); m_.operation = 'ADD'; L.new(a, m_.inputs[0]); L.new(b_, m_.inputs[1]); return m_.outputs[0]
        d = plus(plus(fois(inv.outputs[0], 0.55 * force), fois(cr.outputs['Result'], 0.10 * force)), fois(pied.outputs['Result'], 0.14 * force))
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(d, mx.inputs[0]); L.new(couleur, mx.inputs[6])
        mx.inputs[7].default_value = tuple(x * 0.42 for x in c[:3]) + (1,)
        L.new(mx.outputs[2], b.inputs['Base Color'])
    if nom == 'enduit':
        n = bruit(2.5, 8); vieillir(ramp(n.outputs['Fac'], 0.06)); relief(bruit(60, 4).outputs['Fac'], 0.15)
    elif nom == 'beton':
        # des panneaux un peu différents les uns des autres, un grain, l'usure
        v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 0.6 * echelle; L.new(fa.outputs[0], v.inputs['Vector'])
        n = bruit(1.5, 8); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = 0.5
        L.new(ramp(v.outputs['Color'], 0.05), mx.inputs[6]); L.new(ramp(n.outputs['Fac'], 0.08), mx.inputs[7])
        vieillir(mx.outputs[2], 1.2); relief(bruit(40, 3).outputs['Fac'], 0.12)
    elif nom == 'pierre':
        br = briques(0.6, 0.32, 0.006, fa.outputs[0], 0.06, mc=tuple(min(1, x * 1.08) for x in c[:3]) + (1,))
        vieillir(br.outputs['Color']); relief(br.outputs['Fac'], 0.25)
    elif nom == 'lames':
        w = N.new('ShaderNodeTexWave'); w.bands_direction = 'Z'; w.inputs['Scale'].default_value = 9 * echelle; L.new(tc.outputs['Object'], w.inputs['Vector'])
        L.new(ramp(w.outputs['Fac'], 0.1), b.inputs['Base Color']); relief(w.outputs['Fac'], 0.3); b.inputs['Roughness'].default_value = 0.5
    elif nom == 'tissu':
        w = N.new('ShaderNodeTexWave'); w.bands_direction = 'X'; w.inputs['Scale'].default_value = 14; L.new(fa.outputs[0], w.inputs['Vector'])
        L.new(ramp(w.outputs['Fac'], 0.12), b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.95
    elif nom == 'feuillage':
        n = bruit(3.0, 6); v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 9; L.new(tc.outputs['Object'], v.inputs['Vector'])
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = 0.5
        L.new(ramp(n.outputs['Fac'], 0.35), mx.inputs[6]); L.new(ramp(v.outputs['Distance'], 0.4), mx.inputs[7])
        L.new(mx.outputs[2], b.inputs['Base Color']); relief(v.outputs['Distance'], 0.9); b.inputs['Roughness'].default_value = 0.8
    elif nom == 'lumiere':
        b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = 6.0
    elif nom == 'brique':
        br = briques(0.23, 0.075, 0.012, fa.outputs[0], 0.14, mc=(0.62, 0.6, 0.56, 1))
        L.new(br.outputs['Color'], b.inputs['Base Color']); relief(br.outputs['Fac'], 0.3)
    elif nom in ('ardoise', 'tuiles'):
        l, h = (0.3, 0.115) if nom == 'ardoise' else (0.24, 0.16)
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1.35, 1); L.new(fa.outputs[0], mp.inputs[0])
        br = briques(l, h, 0.008, mp.outputs[0], 0.18, mc=tuple(x * 0.45 for x in c[:3]) + (1,))
        n = bruit(0.8, 4); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = 0.25
        L.new(br.outputs['Color'], mx.inputs[6]); L.new(ramp(n.outputs['Fac'], 0.15), mx.inputs[7])
        vieillir(mx.outputs[2], 0.8); relief(br.outputs['Fac'], 0.5)
        b.inputs['Roughness'].default_value = rugosite if rugosite is not None else (0.55 if nom == 'ardoise' else 0.8)
    elif nom == 'zinc':
        w = N.new('ShaderNodeTexWave'); w.bands_direction = 'X'; w.inputs['Scale'].default_value = 1.8 * echelle; L.new(fa.outputs[0], w.inputs['Vector'])
        relief(w.outputs['Fac'], 0.15); b.inputs['Metallic'].default_value = 0.6; b.inputs['Roughness'].default_value = 0.42
    elif nom == 'verre':
        b.inputs['Base Color'].default_value = tuple(x for x in c[:3]) + (1,) if couleur != '#bbbbbb' else (0.03, 0.04, 0.05, 1)
        b.inputs['Roughness'].default_value = 0.04; b.inputs['Metallic'].default_value = 0.0
        # La lumière passe : la pièce derrière est éclairée à la cuisson, et se voit sur les rendus de comparaison.
        for nm_, v_ in (('Specular IOR Level', 0.9), ('Transmission Weight', 0.85)):
            try: b.inputs[nm_].default_value = v_
            except Exception: pass
    elif nom == 'peint':
        b.inputs['Roughness'].default_value = rugosite if rugosite is not None else 0.45
    elif nom == 'metal':
        b.inputs['Metallic'].default_value = 0.75; b.inputs['Roughness'].default_value = rugosite if rugosite is not None else 0.38
    elif nom == 'bois':
        w = N.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'Z'; w.inputs['Scale'].default_value = 6 * echelle
        w.inputs['Distortion'].default_value = 4; L.new(tc.outputs['Object'], w.inputs['Vector']); L.new(ramp(w.outputs['Fac'], 0.18), b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.6
    elif nom == 'asphalte':
        n = bruit(30, 6, sol.outputs[0]); L.new(ramp(n.outputs['Fac'], 0.2), b.inputs['Base Color']); relief(n.outputs['Fac'], 0.2)
    elif nom == 'paves':
        br = briques(0.14, 0.14, 0.012, sol.outputs[0], 0.2, offset=0.5); L.new(br.outputs['Color'], b.inputs['Base Color']); relief(br.outputs['Fac'], 0.4)
    elif nom == 'trottoir':
        br = briques(0.6, 0.6, 0.004, sol.outputs[0], 0.04, mc=tuple(x * 0.8 for x in c[:3]) + (1,), offset=0.0)
        L.new(br.outputs['Color'], b.inputs['Base Color']); relief(bruit(50, 3, sol.outputs[0]).outputs['Fac'], 0.1)
    elif nom == 'store':
        w = N.new('ShaderNodeTexWave'); w.bands_direction = 'X'; w.inputs['Scale'].default_value = 8; L.new(fa.outputs[0], w.inputs['Vector'])
        L.new(ramp(w.outputs['Fac'], 0.12), b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.9
    m['verre'] = nom == 'verre'
    MATS[k] = m
    return m

# --- La géométrie : tout s'accumule par matière, puis un objet par matière -------------------------------------------------
BUF = {}
def poly(pts, m, groupe='batiment'):
    """Une face (liste de points 3D)."""
    # Le verre n'est pas cuit : la page le rend en vrai verre, avec ses reflets selon l'angle.
    if m.get('verre') and groupe != 'sol': groupe = 'verre'
    b = BUF.setdefault((m.name, groupe), {'m': m, 'v': [], 'f': [], 'g': groupe})
    k = len(b['v']); b['v'].extend(tuple(p) for p in pts); b['f'].append(tuple(range(k, k + len(pts))))

def boite(x0, x1, y0, y1, z0, z1, m, groupe='batiment'):
    if x1 < x0: x0, x1 = x1, x0
    if y1 < y0: y0, y1 = y1, y0
    if z1 < z0: z0, z1 = z1, z0
    P = lambda i, j, k: ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k])
    for f in (((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)), ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)), ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)),
              ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)), ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)), ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1))):
        poly([P(*q) for q in f], m, groupe)

def prisme(profil, x0, x1, m, groupe='batiment'):
    """Un profil dessiné dans le plan (y, z), tiré le long de x de x0 à x1 (toits, corniches, frontons)."""
    n = len(profil)
    poly([(x0, y, z) for y, z in reversed(profil)], m, groupe); poly([(x1, y, z) for y, z in profil], m, groupe)
    for i in range(n):
        (ya, za), (yb, zb) = profil[i], profil[(i + 1) % n]
        poly([(x0, ya, za), (x0, yb, zb), (x1, yb, zb), (x1, ya, za)], m, groupe)

def prisme_y(profil, y0, y1, m, groupe='batiment'):
    """Un profil dans le plan (x, z), tiré le long de y (pignons, lucarnes vues de face)."""
    n = len(profil)
    poly([(x, y0, z) for x, z in profil], m, groupe); poly([(x, y1, z) for x, z in reversed(profil)], m, groupe)
    for i in range(n):
        (xa, za), (xb, zb) = profil[i], profil[(i + 1) % n]
        poly([(xa, y0, za), (xa, y1, za), (xb, y1, zb), (xb, y0, zb)], m, groupe)

def mur(u0, u1, z0, z1, w, ep, m, trous=(), axe='x', groupe='batiment'):
    """Un mur percé. axe 'x' : le long de x, face avant en y = w (vers la rue), épaisseur vers +y. axe 'y' : le long de y,
    face en x = w, épaisseur vers +x. trous : [(u0, u1, z0, z1)], sans chevauchement."""
    P = (lambda u, z, ww: (u, ww, z)) if axe == 'x' else (lambda u, z, ww: (ww, u, z))
    us = sorted({u0, u1, *[t[0] for t in trous], *[t[1] for t in trous]}); zs = sorted({z0, z1, *[t[2] for t in trous], *[t[3] for t in trous]})
    us = [u for u in us if u0 <= u <= u1]; zs = [z for z in zs if z0 <= z <= z1]
    dedans = lambda u, z: any(t[0] < u < t[1] and t[2] < z < t[3] for t in trous)
    for i in range(len(us) - 1):
        for j in range(len(zs) - 1):
            a, bb, c, d = us[i], us[i + 1], zs[j], zs[j + 1]
            if dedans((a + bb) / 2, (c + d) / 2): continue
            poly([P(a, c, w), P(bb, c, w), P(bb, d, w), P(a, d, w)], m, groupe)
            poly([P(a, c, w + ep), P(a, d, w + ep), P(bb, d, w + ep), P(bb, c, w + ep)], m, groupe)
    for (a, bb, c, d) in trous:   # les tableaux
        for q in (((a, c), (bb, c)), ((bb, c), (bb, d)), ((bb, d), (a, d)), ((a, d), (a, c))):
            (ua, za), (ub, zb) = q
            poly([P(ua, za, w), P(ua, za, w + ep), P(ub, zb, w + ep), P(ub, zb, w)], m, groupe)
    for q in (((u0, z0), (u1, z0)), ((u1, z0), (u1, z1)), ((u1, z1), (u0, z1)), ((u0, z1), (u0, z0))):
        (ua, za), (ub, zb) = q
        poly([P(ua, za, w), P(ub, zb, w), P(ub, zb, w + ep), P(ua, za, w + ep)], m, groupe)

def menuiserie(x0, x1, z0, z1, y, cadre, vitre, vantaux=2, traverses=0, e=0.06, axe='x', groupe='batiment'):
    """Un châssis dans une baie : dormant, vitrage, montants et traverses. Dans le plan y (axe 'x') ou x = y (axe 'y')."""
    B = (lambda a, b, c, d, p, q, mm: boite(a, b, p, q, c, d, mm, groupe)) if axe == 'x' else (lambda a, b, c, d, p, q, mm: boite(p, q, a, b, c, d, mm, groupe))
    B(x0, x1, z0, z1, y + 0.03, y + 0.04, vitre)
    for (a, b, c, d) in ((x0, x0 + e, z0, z1), (x1 - e, x1, z0, z1), (x0, x1, z0, z0 + e), (x0, x1, z1 - e, z1)): B(a, b, c, d, y - 0.01, y + 0.06, cadre)
    for i in range(1, vantaux):
        xm = x0 + (x1 - x0) * i / vantaux; B(xm - e * 0.6, xm + e * 0.6, z0, z1, y - 0.005, y + 0.055, cadre)
    for i in range(1, traverses + 1):
        zm = z0 + (z1 - z0) * i / (traverses + 1); B(x0, x1, zm - e * 0.4, zm + e * 0.4, y, y + 0.05, cadre)

def garde_corps(x0, x1, y, z, h, m, pas=0.11, axe='x', groupe='batiment'):
    B = (lambda a, b, p, q, c, d: boite(a, b, p, q, c, d, m, groupe)) if axe == 'x' else (lambda a, b, p, q, c, d: boite(p, q, a, b, c, d, m, groupe))
    B(x0, x1, y - 0.025, y + 0.025, z + h - 0.04, z + h)
    B(x0, x1, y - 0.015, y + 0.015, z + 0.08, z + 0.11)
    n = max(1, int((x1 - x0) / pas))
    for i in range(n + 1):
        xx = x0 + (x1 - x0) * i / n; B(xx - 0.009, xx + 0.009, y - 0.009, y + 0.009, z + 0.02, z + h)

def toit(x0, x1, y0, y1, egout, faitage, m, debord=0.35, ep=0.16, pignons=None, faitiere=None, groupe='batiment'):
    """Un toit à deux pans, faîtage le long de x. pignons : la matière des triangles aux deux bouts (None : ouverts)."""
    ym = (y0 + y1) / 2; s = (faitage - egout) / (ym - y0)
    for (ye, sens) in ((y0 - debord, 1), (y1 + debord, -1)):
        ze = egout - s * debord
        prisme([(ye, ze), (ym, faitage), (ym, faitage + ep), (ye, ze + ep)] if sens > 0 else [(ym, faitage), (ye, ze), (ye, ze + ep), (ym, faitage + ep)],
               x0 - debord * 0.6, x1 + debord * 0.6, m, groupe)
    if pignons:
        for x in (x0, x1 - 0.2): prisme([(y0, egout), (y1, egout), (ym, faitage)], x, x + 0.2, pignons, groupe)
    if faitiere: boite(x0 - debord * 0.6, x1 + debord * 0.6, ym - 0.12, ym + 0.12, faitage + ep - 0.02, faitage + ep + 0.1, faitiere, groupe)
    return lambda y: egout + s * min(y - y0, y1 - y)   # la hauteur du toit à une profondeur y

def lucarne(xc, y, z0, largeur, hauteur, profondeur, joues, cadre, vitre, chapeau, groupe='batiment'):
    """Une lucarne : façade percée d'une fenêtre, joues et chapeau. y : sa face avant ; elle s'enfonce dans le toit vers +y."""
    l = largeur / 2
    mur(xc - l, xc + l, z0, z0 + hauteur, y, 0.12, joues, trous=[(xc - l + 0.2, xc + l - 0.2, z0 + 0.25, z0 + hauteur - 0.25)], groupe=groupe)
    menuiserie(xc - l + 0.2, xc + l - 0.2, z0 + 0.25, z0 + hauteur - 0.25, y + 0.05, cadre, vitre, vantaux=2, groupe=groupe)
    boite(xc - l, xc - l + 0.1, y + 0.12, y + profondeur, z0, z0 + hauteur, joues, groupe); boite(xc + l - 0.1, xc + l, y + 0.12, y + profondeur, z0, z0 + hauteur, joues, groupe)
    boite(xc - l - 0.08, xc + l + 0.08, y - 0.1, y + profondeur, z0 + hauteur, z0 + hauteur + 0.12, chapeau, groupe)
    boite(xc - l + 0.2, xc + l - 0.2, y - 0.04, y + 0.12, z0 + 0.17, z0 + 0.25, chapeau, groupe)

def cheminee(x, y, z0, z1, m, l=0.7, p=1.0, chapeau=None, pots=None, groupe='batiment'):
    boite(x - l / 2, x + l / 2, y - p / 2, y + p / 2, z0, z1, m, groupe)
    boite(x - l / 2 - 0.06, x + l / 2 + 0.06, y - p / 2 - 0.06, y + p / 2 + 0.06, z1, z1 + 0.1, chapeau or m, groupe)
    if pots:
        for d in (-p / 4, p / 4): boite(x - 0.09, x + 0.09, y + d - 0.09, y + d + 0.09, z1 + 0.1, z1 + 0.42, pots, groupe)


# --- Les détails : ce qui fait passer d'une maquette à un immeuble ----------------------------------------------------------
import random
HASARD = random.Random(7)

def cylindre(a, b, r, m, n=14, groupe='batiment'):
    """Un cylindre de a à b (points 3D), rayon r : tuyaux, colliers, poteaux, troncs, roues."""
    a, b = Vector(a), Vector(b); d = (b - a).normalized()
    u = d.orthogonal().normalized(); v = d.cross(u)
    pa = [a + (u * math.cos(2 * math.pi * i / n) + v * math.sin(2 * math.pi * i / n)) * r for i in range(n)]
    pb = [p + (b - a) for p in pa]
    for i in range(n):
        j = (i + 1) % n; poly([pa[i], pa[j], pb[j], pb[i]], m, groupe)
    poly(list(reversed(pa)), m, groupe); poly(pb, m, groupe)

def sphere(c, r, m, sub=2, ecrase=(1, 1, 1), groupe='batiment'):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for f in bm.faces: poly([(c[0] + v.co.x * ecrase[0], c[1] + v.co.y * ecrase[1], c[2] + v.co.z * ecrase[2]) for v in f.verts], m, groupe)
    bm.free()

def moulure(x0, x1, y, z, profil, m, groupe='batiment'):
    """Une moulure le long de x : profil [(dy, dz)] dessiné depuis le nu du mur (dy négatif : vers la rue)."""
    prisme([(y + dy, z + dz) for dy, dz in profil], x0, x1, m, groupe)
CORNICHE = [(0, 0), (-0.06, 0), (-0.06, 0.06), (-0.14, 0.1), (-0.2, 0.18), (-0.34, 0.24), (-0.36, 0.32), (0, 0.32)]
BANDEAU = [(0, 0), (-0.05, 0), (-0.06, 0.02), (-0.06, 0.16), (-0.05, 0.18), (0, 0.18)]

def descente(x, y, z0, z1, m, r=0.05, colliers=None, groupe='batiment'):
    """Une descente d'eau pluviale, ses colliers tous les 1,8 m et son dauphin en pied."""
    cylindre((x, y, z0 + 0.35), (x, y, z1), r, m, 10, groupe)
    cylindre((x, y, z0 + 0.35), (x, y - 0.12, z0 + 0.05), r * 1.1, m, 10, groupe)
    z = z0 + 1.0
    while z < z1 - 0.2:
        boite(x - r - 0.015, x + r + 0.015, y - r - 0.015, y + 0.06, z - 0.025, z + 0.025, colliers or m, groupe); z += 1.8

def fenetre(x0, x1, z0, z1, y, ep, cadre, vitre, appui=None, coffre=None, volet=0.0, rideau=None, vantaux=2, traverses=0, interieur=None, groupe='batiment'):
    """Une fenêtre complète dans une baie du mur (y : nu extérieur, ep : épaisseur) : appui saillant avec larmier, coffre
    et volet roulant (volet : part fermée, 0 à 1), rideau ou voilage (une couleur), la pièce sombre derrière."""
    yj = y + min(0.14, ep * 0.45)
    if appui is not None:
        boite(x0 - 0.07, x1 + 0.07, y - 0.07, yj, z0 - 0.08, z0, appui, groupe)
        boite(x0 - 0.07, x1 + 0.07, y - 0.07, y - 0.05, z0 - 0.1, z0 - 0.08, appui, groupe)
    zc = z1
    if coffre is not None:
        zc = z1 - 0.2; boite(x0, x1, yj - 0.02, y + ep, zc, z1, coffre, groupe)
        if volet > 0:
            zv = zc - (zc - z0) * volet; boite(x0 + 0.02, x1 - 0.02, yj - 0.05, yj - 0.03, zv, zc, matiere('lames', '#e8e6e1'), groupe)
            boite(x0 + 0.02, x1 - 0.02, yj - 0.06, yj - 0.03, zv - 0.03, zv, cadre, groupe)
    menuiserie(x0, x1, z0, zc, yj, cadre, vitre, vantaux=vantaux, traverses=traverses, groupe=groupe)
    if rideau:
        t = matiere('tissu', rideau)
        if HASARD.random() < 0.5: boite(x0 + 0.05, x1 - 0.05, yj + 0.18, yj + 0.19, z0 + 0.05, zc - 0.05, t, groupe)   # voilage
        else:
            l = (x1 - x0) * HASARD.uniform(0.18, 0.3)
            boite(x0 + 0.04, x0 + 0.04 + l, yj + 0.16, yj + 0.24, z0 - 0.05, zc - 0.02, t, groupe); boite(x1 - 0.04 - l, x1 - 0.04, yj + 0.16, yj + 0.24, z0 - 0.05, zc - 0.02, t, groupe)
    # La pièce derrière : un fond sombre et chaud, pour que la vitre ne montre pas le vide.
    fond = interieur or matiere('uni', '#2b2622')
    boite(x0 - 0.3, x1 + 0.3, y + ep + 2.2, y + ep + 2.25, z0 - 1.0, zc + 0.4, fond, groupe)
    boite(x0 - 0.3, x1 + 0.3, y + ep, y + ep + 2.25, zc + 0.35, zc + 0.4, matiere('uni', '#d9d4cc'), groupe)

def vitrine(x0, x1, z0, z1, y, cadre, vitre, genre='boutique', profondeur=4.0, sol='#bdb6aa', murs='#e9e5dd', accent='#c0392b', banne=None, groupe='batiment'):
    """Une devanture habitée : châssis, et derrière, le magasin (sol, murs, plafond lumineux, rayonnages, présentoirs ou
    bureaux) que la vitre laisse voir. genre : boutique, bureau, vide. banne : la couleur d'un store banne déroulé."""
    menuiserie(x0, x1, z0, z1, y, cadre, vitre, vantaux=max(1, round((x1 - x0) / 1.6)), e=0.07, groupe=groupe)
    yi, yf = y + 0.1, y + profondeur; h = z1 + 0.3
    boite(x0, x1, yi, yf, -0.02, 0.0, matiere('trottoir', sol), groupe)
    boite(x0, x1, yf, yf + 0.05, 0, h, matiere('peint', murs, 0.8), groupe)
    boite(x0, x1, yi, yf, h, h + 0.05, matiere('peint', '#f1efe9', 0.9), groupe)
    for xx in [x0 + 0.8 + 1.6 * i for i in range(max(1, int((x1 - x0 - 0.4) / 1.6)))]:
        boite(xx - 0.5, xx + 0.5, yi + 1.0, yi + 1.15, h - 0.04, h, matiere('lumiere', '#fff3df'), groupe)
        if xx + 2 < x1: boite(xx - 0.5, xx + 0.5, yi + 2.6, yi + 2.75, h - 0.04, h, matiere('lumiere', '#fff3df'), groupe)
    if genre == 'boutique':
        cols = [matiere('peint', k, 0.7) for k in ('#d9d3c7', '#3d4a5c', accent, '#e8e1d0', '#7d6a55', '#2f2f33')]
        for k in range(4):
            zz = 0.4 + k * 0.5; boite(x0 + 0.2, x1 - 0.2, yf - 0.45, yf - 0.05, zz, zz + 0.03, matiere('bois', '#b08a62'), groupe)
            xx = x0 + 0.3
            while xx < x1 - 0.5:
                w = HASARD.uniform(0.15, 0.45); boite(xx, xx + w, yf - 0.4, yf - 0.12, zz + 0.03, zz + HASARD.uniform(0.18, 0.42), HASARD.choice(cols), groupe); xx += w + 0.05
        for xx in [x0 + 1.2 + 2.4 * i for i in range(max(1, int((x1 - x0 - 0.6) / 2.4)))]:
            boite(xx - 0.5, xx + 0.5, yi + 1.2, yi + 1.9, 0, 0.9, matiere('peint', '#efe9df', 0.6), groupe)
            for d in (-0.3, 0, 0.3): boite(xx + d - 0.1, xx + d + 0.1, yi + 1.4, yi + 1.7, 0.9, 0.9 + HASARD.uniform(0.1, 0.35), HASARD.choice(cols), groupe)
    elif genre == 'bureau':
        for xx in [x0 + 1.2 + 2.2 * i for i in range(max(1, int((x1 - x0 - 0.6) / 2.2)))]:
            boite(xx - 0.7, xx + 0.7, yi + 1.4, yi + 2.2, 0.72, 0.76, matiere('peint', '#f2f0ec', 0.5), groupe)
            boite(xx - 0.65, xx - 0.6, yi + 1.45, yi + 2.15, 0, 0.72, matiere('metal', '#9a9ea3'), groupe); boite(xx + 0.6, xx + 0.65, yi + 1.45, yi + 2.15, 0, 0.72, matiere('metal', '#9a9ea3'), groupe)
            boite(xx - 0.25, xx + 0.25, yi + 2.0, yi + 2.04, 0.78, 1.1, matiere('peint', '#1c1d20', 0.3), groupe)
            boite(xx - 0.25, xx + 0.25, yi + 2.5, yi + 2.95, 0.45, 0.5, matiere('peint', accent, 0.6), groupe); boite(xx - 0.25, xx + 0.25, yi + 2.9, yi + 2.95, 0.5, 1.0, matiere('peint', accent, 0.6), groupe)
        for xx in [x0 + 0.9 + 1.8 * i for i in range(max(1, int((x1 - x0 - 0.6) / 1.8)))]:
            boite(xx - 0.4, xx + 0.4, yf - 0.02, yf, 1.3, 2.3, matiere('peint', '#d8dde3', 0.5), groupe)    # affiches
    if banne:
        t = matiere('store', banne); prisme([(y - 1.6, z1 + 0.05), (y, z1 + 0.65), (y, z1 + 0.72), (y - 1.6, z1 + 0.12)], x0, x1, t, groupe)
        boite(x0, x1, y - 1.62, y - 1.58, z1 - 0.15, z1 + 0.12, t, groupe)

# --- La rue : ce qui la fait vivre ---------------------------------------------------------------------------------------------
def arbre(x, y, h=7.0, r=2.4, feuillage='#56703f', tronc='#5b4c3e', groupe='decor'):
    """Un arbre d'alignement. feuillage=None : l'arbre d'hiver, nu, tout en branches."""
    if feuillage is None:
        mt = matiere('bois', tronc)
        def branche(a, d, l, r_, n):
            b_ = a + d * l; cylindre(a, b_, r_, mt, 6, groupe)
            if n == 0: return
            for _ in range(3 if n > 1 else 2):
                nd = (d + Vector((HASARD.uniform(-0.9, 0.9), HASARD.uniform(-0.9, 0.9), HASARD.uniform(0.0, 0.6)))).normalized()
                branche(b_, nd, l * HASARD.uniform(0.55, 0.75), r_ * 0.62, n - 1)
        branche(Vector((x, y, 0)), Vector((0, 0, 1)), h * 0.42, 0.14, 4); return
    cylindre((x, y, 0), (x, y, h * 0.5), 0.16, matiere('bois', tronc), 10, groupe)
    for _ in range(3): cylindre((x, y, h * 0.42), (x + HASARD.uniform(-1, 1) * r * 0.5, y + HASARD.uniform(-1, 1) * r * 0.5, h * 0.72), 0.07, matiere('bois', tronc), 8, groupe)
    f = matiere('feuillage', feuillage)
    for _ in range(9):
        a = HASARD.uniform(0, 2 * math.pi); d = HASARD.uniform(0.2, 0.75) * r
        sphere((x + math.cos(a) * d, y + math.sin(a) * d, h * HASARD.uniform(0.6, 0.85)), r * HASARD.uniform(0.45, 0.65), f, 2, (1, 1, 0.85), groupe)

def voiture(x, y, couleur='#b8bcc0', sens=1, groupe='decor'):
    """Une voiture garée le long de x (sens 1 ou -1), 4,2 m sur 1,8 m."""
    k = sens; car = matiere('peint', couleur, 0.25); vit = matiere('peint', '#141a20', 0.08); pneu = matiere('uni', '#1a1a1a')
    prof = [(-2.1, 0.32), (2.1, 0.32), (2.12, 0.62), (2.0, 0.8), (1.25, 0.9), (0.55, 1.36), (-1.0, 1.4), (-1.85, 1.0), (-2.12, 0.85)]
    prisme_y([(x + k * px, z) for px, z in (prof if k > 0 else list(reversed(prof)))], y - 0.86, y + 0.86, car, groupe)
    vt = [(1.18, 0.92), (0.58, 1.31), (-0.95, 1.35), (-1.75, 1.0)]
    prisme_y([(x + k * px, z) for px, z in (vt if k > 0 else list(reversed(vt)))], y - 0.875, y + 0.875, vit, groupe)
    for dx in (-1.35, 1.35):
        for sg in (-1, 1):
            cylindre((x + dx, y + sg * 0.7, 0.32), (x + dx, y + sg * 0.9, 0.32), 0.32, pneu, 16, groupe)
            cylindre((x + dx, y + sg * 0.9, 0.32), (x + dx, y + sg * 0.905, 0.32), 0.2, matiere('metal', '#c4c7ca', 0.3), 16, groupe)
    for sg in (-1, 1):   # les phares, les feux
        boite(x + k * 2.08 - 0.03, x + k * 2.12 + 0.03, y + sg * 0.55 - 0.15, y + sg * 0.55 + 0.15, 0.62, 0.72, matiere('peint', '#e9eef2', 0.1), groupe)
        boite(x - k * 2.13 - 0.03, x - k * 2.1 + 0.03, y + sg * 0.6 - 0.14, y + sg * 0.6 + 0.14, 0.7, 0.82, matiere('peint', '#9b1c1c', 0.2), groupe)

def lampadaire(x, y, h=6.0, m=None, groupe='decor'):
    m = m or matiere('metal', '#3a3d40'); cylindre((x, y, 0), (x, y, h), 0.07, m, 10, groupe)
    cylindre((x, y, h), (x, y - 0.8, h + 0.15), 0.04, m, 8, groupe); boite(x - 0.18, x + 0.18, y - 1.1, y - 0.6, h + 0.05, h + 0.2, m, groupe)

def panneau(x, y, h=2.5, couleur='#2462a8', groupe='decor'):
    m = matiere('metal', '#8d9196'); cylindre((x, y, 0), (x, y, h), 0.035, m, 8, groupe)
    cylindre((x, y - 0.03, h), (x, y - 0.05, h), 0.32, matiere('peint', couleur, 0.4), 20, groupe)

def borne(x, y, groupe='decor'):
    cylindre((x, y, 0), (x, y, 0.9), 0.07, matiere('metal', '#3a3d40'), 10, groupe)

def marquage(x0, x1, y0, y1, groupe='sol'):
    boite(x0, x1, y0, y1, 0.02, 0.028, matiere('peint', '#e9e9e4', 0.6), groupe)

EXTRAS = []
def texte(chaine, x, y, z, taille, m, epaisseur=0.02, groupe='batiment'):
    """Des lettres en relief (enseignes), centrées en x, posées sur le plan y, tournées vers la rue."""
    cu = bpy.data.curves.new('texte', 'FONT'); cu.body = chaine; cu.size = taille; cu.extrude = epaisseur; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('texte', cu); COLL.objects.link(o); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, y - epaisseur, z)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.view_layer.objects.active; o.data.materials.clear(); o.data.materials.append(m); o['groupe'] = groupe
    EXTRAS.append(o)

# --- Les vues, les zones ----------------------------------------------------------------------------------------------------
VUES = {'depart': None, 'photos': []}
ZONES = []
def vue_depart(position, cible): VUES['depart'] = (position, cible)
def vue_photo(nom, position, cible, focale=24): VUES['photos'].append((nom, position, cible, focale))
def zone(id, nom, boites, vue, cacher=False):
    """Une partie visée par une résolution : boites [(x0, x1, y0, y1, z0, z1)] en repères Blender, vue (position, cible)."""
    ZONES.append({'id': id, 'nom': nom, 'boites': boites, 'vue': vue, 'cacher': cacher})

# --- L'immeuble de ce projet ---------------------------------------------------------------------------------------------------
API = {k: v for k, v in globals().items() if k in (
    'matiere', 'poly', 'boite', 'texte', 'cylindre', 'sphere', 'moulure', 'CORNICHE', 'BANDEAU', 'descente', 'fenetre', 'vitrine',
    'arbre', 'voiture', 'lampadaire', 'panneau', 'borne', 'marquage', 'HASARD', 'prisme', 'prisme_y', 'mur', 'menuiserie', 'garde_corps', 'toit', 'lucarne', 'cheminee',
    'vue_depart', 'vue_photo', 'zone', 'ciel', 'soleil', 'exposition', 'rgb', 'math')}
exec(compile(open(SOURCE).read(), SOURCE, 'exec'), dict(API))
monter_lumiere()
objets = {}
for (nm, g), b in BUF.items():
    me = bpy.data.meshes.new(nm); me.from_pydata(b['v'], [], b['f']); me.validate(); me.update()
    o = bpy.data.objects.new(nm, me); o.data.materials.append(b['m']); o['groupe'] = g; COLL.objects.link(o)
    objets.setdefault(g, []).append(o)
BUF.clear()
for o in EXTRAS: objets.setdefault(o['groupe'], []).append(o)
dire('immeuble :', {g: sum(len(o.data.polygons) for o in l) for g, l in objets.items()}, 'faces')

# --- Comparer avec les photos ----------------------------------------------------------------------------------------------------
def camera(position, cible, focale):
    cd = bpy.data.cameras.new('cam'); cd.lens = focale; cd.clip_end = 2000
    co = bpy.data.objects.new('cam', cd); COLL.objects.link(co); SC.camera = co
    co.location = position; co.rotation_euler = (Vector(cible) - Vector(position)).to_track_quat('-Z', 'Y').to_euler()
    return co

if OPT.get('comparer') or OPT.get('sans-cuisson'):
    # Le même rendu de tons que la texture cuite, et un sol jusqu'à l'horizon (pour la comparaison seulement, pas exporté).
    SC.view_settings.view_transform = 'AgX'; SC.view_settings.exposure = EXPO['v']
    try: SC.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    me = bpy.data.meshes.new('_loin'); me.from_pydata([(-900, -900, -0.02), (900, -900, -0.02), (900, 900, -0.02), (-900, 900, -0.02)], [], [(0, 1, 2, 3)])
    loin = bpy.data.objects.new('_loin', me); loin.data.materials.append(matiere('uni', '#8f8d88')); COLL.objects.link(loin)
    CY.samples = 24 if BROUILLON else 96
    SC.render.resolution_x, SC.render.resolution_y = (960, 600) if BROUILLON else (1440, 900)
    SC.render.image_settings.file_format = 'PNG'
    for nom, pos, cib, foc in (VUES['photos'] or [('depart',) + tuple(VUES['depart']) + (30,)]):
        camera(pos, cib, foc); SC.render.filepath = os.path.join(SORTIE, 'compare-%s.png' % nom)
        bpy.ops.render.render(write_still=True); dire('rendu', nom)
    SC.view_settings.view_transform = 'Standard'; SC.view_settings.look = 'None'; SC.view_settings.exposure = 0.0
    bpy.data.objects.remove(loin)
if OPT.get('sans-cuisson'):
    dire('fini (sans cuisson)'); sys.exit(0)

# --- Cuire la lumière dans les textures ------------------------------------------------------------------------------------------
def joindre(liste, nom):
    bpy.ops.object.select_all(action='DESELECT')
    for o in liste: o.select_set(True)
    bpy.context.view_layer.objects.active = liste[0]
    if len(liste) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = nom
    return o

def cuire(o, cote, echantillons):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    uv = o.data.uv_layers.new(name='cuisson'); o.data.uv_layers.active = uv
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0015, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    try: bpy.ops.uv.pack_islands(margin=0.0015, rotate=True)
    except Exception: pass
    bpy.ops.object.mode_set(mode='OBJECT')
    im = bpy.data.images.new(o.name + '-lumiere', cote, cote, alpha=False, float_buffer=True)
    for m in o.data.materials:
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
    CY.samples = echantillons; CY.use_denoising = False
    SC.render.bake.margin = 6; SC.render.bake.use_clear = True
    t = time.time(); bpy.ops.object.bake(type='COMBINED'); dire('cuisson', o.name, '%dx%d' % (cote, cote), '%.0fs' % (time.time() - t))
    return im

def debruiter(im):
    """Le grain de la cuisson s'efface (OpenImageDenoise, par le compositeur, dans une scène vide à part)."""
    try:
        sc = bpy.data.scenes.get('debruit') or bpy.data.scenes.new('debruit')
        sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.render.use_compositing = True
        sc.render.resolution_x, sc.render.resolution_y = im.size[0], im.size[1]; sc.render.resolution_percentage = 100
        g = bpy.data.node_groups.new('debruit', 'CompositorNodeTree'); sc.compositing_node_group = g
        g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        n = g.nodes.new('CompositorNodeImage'); n.image = im
        d = g.nodes.new('CompositorNodeDenoise'); o = g.nodes.new('NodeGroupOutput')
        g.links.new(n.outputs['Image'], d.inputs['Image']); g.links.new(d.outputs[0], o.inputs[0])
        t = time.time(); bpy.ops.render.render(scene=sc.name); dire('débruitage', im.name, '%.0fs' % (time.time() - t))
        # Le résultat n'existe que pour sa scène : on le garde en EXR (linéaire, sans perte), relu comme une image.
        sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'
        chemin = os.path.join(SORTIE, '_%s.exr' % im.name)
        bpy.data.images['Render Result'].save_render(chemin, scene=sc)
        return bpy.data.images.load(chemin)
    except Exception as e:
        dire('débruitage impossible, texture gardée telle quelle :', e); return im

def figer(o, im, chemin):
    """La lumière cuite devient la seule matière de l'objet : une texture JPEG, lue par la page sans calcul."""
    # Enregistrée avec la courbe de tons des rendus (AgX) : la page l'affiche telle quelle, sans la retoucher.
    SC.view_settings.view_transform = 'AgX'; SC.view_settings.exposure = EXPO['v']
    try: SC.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    SC.render.image_settings.file_format = 'JPEG'; SC.render.image_settings.quality = 88
    im.save_render(chemin, scene=SC)
    SC.view_settings.view_transform = 'Standard'; SC.view_settings.exposure = 0.0
    img = bpy.data.images.load(chemin)
    m = bpy.data.materials.new(o.name + '-cuit'); m.use_nodes = True
    N = m.node_tree.nodes; b = N['Principled BSDF']; t = N.new('ShaderNodeTexImage'); t.image = img
    uvn = N.new('ShaderNodeUVMap'); uvn.uv_map = 'cuisson'; m.node_tree.links.new(uvn.outputs[0], t.inputs[0])
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    o.data.materials.clear(); o.data.materials.append(m)
    for l in [l for l in o.data.uv_layers if l.name != 'cuisson']: o.data.uv_layers.remove(l)

bat = joindre([o for g, l in objets.items() if g not in ('sol', 'verre', 'decor') for o in l], 'batiment')
verres = joindre(objets['verre'], 'verre') if objets.get('verre') else None
sol = joindre(objets['sol'], 'sol') if objets.get('sol') else None
decor = joindre(objets['decor'], 'decor') if objets.get('decor') else None
cuits = []
for o, cote, ech in ((bat, 2048 if BROUILLON else 4096, 24 if BROUILLON else 256), (sol, 1024 if BROUILLON else 2048, 16 if BROUILLON else 64),
                     (decor, 1024 if BROUILLON else 2048, 16 if BROUILLON else 96)):
    if not o: continue
    im = cuire(o, cote, ech)
    figer(o, debruiter(im), os.path.join(SORTIE, '_%s.jpg' % o.name)); cuits.append(o)

bpy.ops.object.select_all(action='DESELECT')
for o in cuits + ([verres] if verres else []): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(SORTIE, 'maquette.glb'), export_format='GLB', use_selection=True, export_yup=True,
                          export_image_format='JPEG', export_materials='EXPORT', export_texcoords=True, export_normals=False, export_apply=True)
for f in os.listdir(SORTIE):
    if f.startswith('_'): os.remove(os.path.join(SORTIE, f))

# --- Les zones et la page --------------------------------------------------------------------------------------------------------
T3 = lambda p: [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]
def boite3(b):
    x0, x1, y0, y1, z0, z1 = b
    return [round(min(x0, x1), 3), round(max(x0, x1), 3), round(min(z0, z1), 3), round(max(z0, z1), 3), round(-max(y0, y1), 3), round(-min(y0, y1), 3)]
dep = VUES['depart'] or ((-20, -30, 10), (0, 5, 6))
json.dump({'vue': {'position': T3(dep[0]), 'cible': T3(dep[1])},
           'zones': [{'id': z['id'], 'nom': z['nom'], 'boites': [boite3(b) for b in z['boites']], 'vue': {'position': T3(z['vue'][0]), 'cible': T3(z['vue'][1])}, 'cacher': bool(z['cacher'])} for z in ZONES]},
          open(os.path.join(SORTIE, 'zones.json'), 'w'), ensure_ascii=False)
open(os.path.join(SORTIE, 'index.html'), 'w').write("""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"></head><body>
<script type="module">
// Fabriquée par scripts/copro-3d/fabriquer.py : la maquette cuite dans Blender, ses zones, le kit commun.
import { monter } from "/scene-3d/kit.js";
const Z = await (await fetch("zones.json")).json();
const k = monter({ vue: Z.vue });
const m = await k.maquette("maquette.glb");
for (const z of Z.zones) k.zone({ ...z, cacher: z.cacher ? [m.batiment] : [] });
k.pret();
</script></body></html>
""")
dire('fini :', os.path.getsize(os.path.join(SORTIE, 'maquette.glb')) // 1024, 'Ko')
