"""
Céu Roxo · estúdio do Blender

Modela os ingredientes de verdade (fatia de banana com a estrela de sementes, morango cortado ao meio,
kiwi, manga em cubo, granola de aveia, paçoca, amendoim, flocos, confete, coco ralado, pó, creme e as
caldas), renderiza a foto de cada nuvem no Cycles e exporta as peças pro copo 3D do site (GLB).

    blender -b --factory-startup -P blender/estudio.py -- <config.json>

Quem chama é o ferramentas/blender.mjs (lê o src/lib/loja.ts e monta o config). Saídas:
    public/modelos/ingredientes.glb          peças pro copo 3D (lib/3d/montador3d.ts)
    public/midia/ingredientes/<id>.webp      foto de cada ingrediente (nuvens do montador)
    public/midia/copos/<id>.webp             foto de cada tamanho
    public/midia/bases/<id>.webp             foto de cada base
    blender/folha.png                        todas as fotos numa folha só, pra conferir

Unidade: 1 = 1 cm. As texturas são pintadas em numpy (cor + relevo → normal map), então o mesmo
material sai igual no Cycles e no glTF.
"""
import bpy
import bmesh
import json
import math
import os
import sys
import tempfile

import numpy as np
from mathutils import Vector, Matrix, Euler

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
CONFIG = json.load(open(ARGV[0], encoding='utf-8')) if ARGV else {}
RAIZ = CONFIG.get('raiz', os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
LADO = CONFIG.get('lado', 384)
AMOSTRAS = CONFIG.get('amostras', 128)
SO = set(CONFIG.get('so') or [])
ETAPAS = set(CONFIG.get('etapas') or ['ingredientes', 'camadas'])
PASTA_TEX = os.path.join(tempfile.gettempdir(), 'ceu-roxo-texturas')
os.makedirs(PASTA_TEX, exist_ok=True)
TAU = math.pi * 2


def log(*a):
    print('[estudio]', *a, flush=True)


# =============================================================================================
# Cor
# =============================================================================================
def hex_rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_hex(h):
    r, g, b = linear(hex_rgb(h))
    return (float(r), float(g), float(b), 1.0)


# =============================================================================================
# Pintura em numpy: arrays [linha de cima → baixo, coluna], X pra direita e Y pra cima em −1..1
# =============================================================================================
def grade(n, m=None):
    m = m or n
    x = (np.arange(m) + 0.5) / m * 2 - 1
    y = 1 - (np.arange(n) + 0.5) / n * 2
    return np.meshgrid(x, y)


def ruido(n, celulas, oitavas=4, sem=0, persist=0.5, m=None):
    """value noise fractal 0..1 (n linhas × m colunas)"""
    m = m or n
    rng = np.random.default_rng(sem)
    total = np.zeros((n, m), np.float32)
    amp, soma = 1.0, 0.0
    for o in range(oitavas):
        cy = max(2, int(round(celulas * (2 ** o))))
        cx = max(2, int(round(celulas * (2 ** o) * m / n)))
        g = rng.random((cy + 1, cx + 1)).astype(np.float32)
        ty = np.linspace(0, cy, n, endpoint=False)
        tx = np.linspace(0, cx, m, endpoint=False)
        iy, ix = ty.astype(int), tx.astype(int)
        fy, fx = ty - iy, tx - ix
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[iy][:, ix]
        b = g[iy][:, ix + 1]
        c = g[iy + 1][:, ix]
        d = g[iy + 1][:, ix + 1]
        fx_, fy_ = fx[None, :], fy[:, None]
        total += ((a * (1 - fx_) + b * fx_) * (1 - fy_) + (c * (1 - fx_) + d * fx_) * fy_) * amp
        soma += amp
        amp *= persist
    return total / soma


def suave(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def desfoque(img, sigma):
    """gaussiano por FFT (bordas dão a volta, o que serve pra textura)"""
    if sigma <= 0:
        return img
    n, m = img.shape[:2]
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(m)[None, :]
    g = np.exp(-2 * (math.pi ** 2) * (sigma ** 2) * (fx ** 2 + fy ** 2))
    if img.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(img) * g)).astype(np.float32)
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., k]) * g)) for k in range(img.shape[2])], -1).astype(np.float32)


def rampa(t, paradas):
    """paradas: [(pos, '#hex'), ...] → rgb"""
    t = np.clip(t, 0, 1)
    ps = np.array([p for p, _ in paradas], np.float32)
    cs = np.stack([hex_rgb(c) for _, c in paradas])
    out = np.zeros(t.shape + (3,), np.float32)
    for k in range(3):
        out[..., k] = np.interp(t, ps, cs[:, k])
    return out


def misturar(base, cor, alfa):
    cor = hex_rgb(cor) if isinstance(cor, str) else cor
    a = np.clip(alfa, 0, 1)[..., None]
    return base * (1 - a) + cor * a


def manchas(n, m, pontos, raio_px, sem=0, forma=None):
    """máscara 0..1 com N pontos (elipses suaves); pontos = lista de (x, y, rx, ry, ang) em pixels"""
    mascara = np.zeros((n, m), np.float32)
    for (cx, cy, rx, ry, ang) in pontos:
        x0, x1 = int(max(0, cx - max(rx, ry) - 3)), int(min(m, cx + max(rx, ry) + 4))
        y0, y1 = int(max(0, cy - max(rx, ry) - 3)), int(min(n, cy + max(rx, ry) + 4))
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        dx, dy = xx + 0.5 - cx, yy + 0.5 - cy
        ca, sa = math.cos(ang), math.sin(ang)
        u = (dx * ca + dy * sa) / max(rx, 0.5)
        v = (-dx * sa + dy * ca) / max(ry, 0.5)
        d = np.sqrt(u * u + v * v)
        val = np.clip(1.0 - (d - 0.75) / 0.5, 0, 1) if forma is None else forma(d)
        mascara[y0:y1, x0:x1] = np.maximum(mascara[y0:y1, x0:x1], val)
    return mascara


def normal_de_altura(h, forca=2.0):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5      # v pra cima = linha pra baixo
    nx, ny, nz = -gx * forca * h.shape[1] / 64, -gy * forca * h.shape[0] / 64, np.ones_like(h)
    comp = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / comp, ny / comp, nz / comp], -1) * 0.5 + 0.5


def imagem(nome, rgb, alfa=None, dados=False):
    n, m = rgb.shape[:2]
    rgba = np.ones((n, m, 4), np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)
    if alfa is not None:
        rgba[..., 3] = np.clip(alfa, 0, 1)
    img = bpy.data.images.new(nome, m, n, alpha=alfa is not None)
    img.colorspace_settings.name = 'Non-Color' if dados else 'sRGB'
    img.pixels.foreach_set(np.flipud(rgba).ravel())
    caminho = os.path.join(PASTA_TEX, nome + '.png')
    img.filepath_raw = caminho
    img.file_format = 'PNG'
    img.save()
    return img


# =============================================================================================
# Materiais (Principled: o que o exportador de glTF entende vira PBR no three.js)
# =============================================================================================
def material(nome, cor='#FFFFFF', rugosidade=0.5, normal=None, forca_normal=1.0, sss=0.0, raio_sss=(1, 0.4, 0.2),
             escala_sss=0.15, verniz=0.0, verniz_rug=0.1, brilho_tecido=0.0, tom_tecido='#FFFFFF', transmissao=0.0,
             ior=1.45, parede_fina=False, especular=0.5, alfa_img=False):
    m = bpy.data.materials.new(nome)
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    if isinstance(cor, bpy.types.Image):
        tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = cor
        nt.links.new(tx.outputs['Color'], b.inputs['Base Color'])
        if alfa_img:
            nt.links.new(tx.outputs['Alpha'], b.inputs['Alpha'])
    else:
        b.inputs['Base Color'].default_value = lin_hex(cor)
    b.inputs['Roughness'].default_value = rugosidade
    b.inputs['IOR'].default_value = ior
    b.inputs['Specular IOR Level'].default_value = especular
    if normal is not None:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = normal
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = forca_normal
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss * 0.5
        b.inputs['Subsurface Radius'].default_value = raio_sss
        b.inputs['Subsurface Scale'].default_value = escala_sss * 0.4
    if verniz:
        b.inputs['Coat Weight'].default_value = verniz
        b.inputs['Coat Roughness'].default_value = verniz_rug
    if brilho_tecido:
        b.inputs['Sheen Weight'].default_value = brilho_tecido
        b.inputs['Sheen Tint'].default_value = lin_hex(tom_tecido)
    if transmissao:
        b.inputs['Transmission Weight'].default_value = transmissao
    if parede_fina:
        b.inputs['Thin Wall'].default_value = True
    if alfa_img:
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return m


# =============================================================================================
# Geometria
# =============================================================================================
def objeto(nome, bm, materiais, colecao=None):
    me = bpy.data.meshes.new(nome)
    bm.to_mesh(me)
    bm.free()
    for mat in materiais:
        me.materials.append(mat)
    ob = bpy.data.objects.new(nome, me)
    (colecao or bpy.context.scene.collection).objects.link(ob)
    return ob


def revolucao(perfil, segs, k_ang=None, ang=(0.0, TAU), uv=None, mat_de=None, bm=None):
    """Superfície de revolução em volta de Z. perfil: [(r, z)] do polo de baixo ao de cima.
    uv(i, frac_ang, ponto) → (u, v) e mat_de(i) → material, os dois pela faixa i→i+1 da face."""
    bm = bm or bmesh.new()
    uvl = bm.loops.layers.uv.verify()
    completo = abs((ang[1] - ang[0]) - TAU) < 1e-6
    n_ang = segs if completo else segs + 1
    aneis = []
    for (r, z) in perfil:
        if r <= 1e-7:
            v = bm.verts.new((0, 0, z))
            aneis.append([v] * n_ang)
            continue
        linha = []
        for j in range(n_ang):
            a = ang[0] + (ang[1] - ang[0]) * j / segs
            k = k_ang(a) if k_ang else 1.0
            linha.append(bm.verts.new((math.cos(a) * r * k, math.sin(a) * r * k, z)))
        aneis.append(linha)
    for i in range(len(perfil) - 1):
        for j in range(segs):
            j2 = (j + 1) % n_ang if completo else j + 1
            cantos = [(i, j, j), (i, j2, j + 1), (i + 1, j2, j + 1), (i + 1, j, j)]
            vs, us = [], []
            for (ii, jj, jf) in cantos:
                v = aneis[ii][jj]
                if v in vs:
                    continue
                vs.append(v)
                us.append((i, jf / segs, v.co.copy()))
            if len(vs) < 3:
                continue
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.smooth = True
            f.material_index = mat_de(i) if mat_de else 0
            if uv:
                for loop, (ii, fr, p) in zip(f.loops, us):
                    loop[uvl].uv = uv(ii, fr, p)
    bm.normal_update()
    return bm


def remexer(bm, quanto, escala=1.0, sem=0):
    """desloca cada vértice ao longo da normal com ruído suave (pedaço irregular, não bola de gude)"""
    from mathutils import noise
    off = Vector((sem * 13.1, sem * 7.7, sem * 3.3))
    bm.normal_update()
    for v in bm.verts:
        d = noise.noise(v.co * escala + off)
        v.co += v.normal * d * quanto
    bm.normal_update()


def caixa_redonda(tam, cortes=6, potencia=6.0):
    """cubo subdividido arredondado (superelipsoide) com UV por face (cada face pega a textura toda)"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cortes, use_grid_fill=True)
    bm.normal_update()
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        eixo = max(range(3), key=lambda k: abs(n[k]))
        a, b = [k for k in range(3) if k != eixo]
        for loop in f.loops:
            p = loop.vert.co
            loop[uvl].uv = ((p[a] + 1) / 2, (p[b] + 1) / 2)
        f.smooth = True
    for v in bm.verts:
        p = v.co
        norma = (abs(p.x) ** potencia + abs(p.y) ** potencia + abs(p.z) ** potencia) ** (1 / potencia)
        v.co = Vector((p.x / norma * tam[0] / 2, p.y / norma * tam[1] / 2, p.z / norma * tam[2] / 2))
    bm.normal_update()
    return bm


def esfera(raio, seg=24, aneis=14, escala=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=aneis, radius=raio, calc_uvs=True)
    bmesh.ops.scale(bm, vec=Vector(escala), verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    return bm


# =============================================================================================
# Ingredientes: cada função devolve uma lista de objetos-modelo (variantes) já com material
# =============================================================================================
COL_MODELOS = None


def guardar(ob):
    for c in ob.users_collection:
        c.objects.unlink(ob)
    COL_MODELOS.objects.link(ob)
    return ob


def disco_fruta(nome, raio, espessura, domo, k_ang, mats, cantinho=0.1, segs=72):
    """fatia (banana, kiwi): tampa de cima e de baixo com a textura da fruta, lateral arredondada"""
    R, T, c = raio, espessura, cantinho
    perfil = []
    for k in range(7):                                   # tampa de baixo (polo → beira)
        r = (R - c) * k / 6
        perfil.append((r, -T / 2 - domo * 0.4 * (1 - (r / R) ** 2)))
    for k in range(1, 6):                                # canto de baixo
        a = -math.pi / 2 + (math.pi / 2) * k / 5
        perfil.append((R - c + c * math.cos(a), -T / 2 + c + c * math.sin(a)))
    for k in range(1, 6):                                # canto de cima
        a = (math.pi / 2) * k / 5
        perfil.append((R - c + c * math.cos(a), T / 2 - c + c * math.sin(a)))
    for k in range(1, 7):                                # tampa de cima (beira → polo)
        r = (R - c) * (1 - k / 6)
        perfil.append((r, T / 2 + domo * (1 - (r / R) ** 2)))
    n_baixo, n_lado = 6, 10

    def mat_de(i):
        return 2 if i < n_baixo else (0 if i < n_baixo + n_lado else 1)

    def uv(i, fr, p):
        if i < n_baixo or i >= n_baixo + n_lado:
            return (0.5 + p.x / (2.04 * R), 0.5 + p.y / (2.04 * R))
        return (fr, (p.z + T / 2) / T)
    bm = revolucao(perfil, segs, k_ang=k_ang, uv=uv, mat_de=mat_de)
    return objeto(nome, bm, mats)


# ---------------------------------------------------------------------------------------------
# Banana: miolo creme translúcido, a "estrela" de três gomos no meio com as sementinhas pretas,
# fibras saindo do centro e a beira levemente pentagonal (a banana tem cinco quinas)
# ---------------------------------------------------------------------------------------------
def textura_banana(n=1024):
    X, Y = grade(n)
    r = np.sqrt(X * X + Y * Y)
    ang = np.arctan2(Y, X)
    cor = rampa(r, [(0, '#D8B35E'), (0.12, '#E6C878'), (0.24, '#F1DA92'), (0.55, '#F4DE98'), (0.8, '#EDD285'), (0.9, '#E3C26E'), (0.97, '#D4AC55'), (1.0, '#C09440')])
    alt = 0.5 + 0.03 * ruido(n, 6, 4, 2)
    fibras = ruido(n, 3, 3, 5, m=n)
    raios = 0.5 + 0.5 * np.sin(ang * 90 + fibras * 6)
    cor = misturar(cor, '#FBF0CC', 0.22 * raios * suave(0.3, 0.9, r))
    alt += 0.02 * raios * suave(0.3, 0.9, r)
    # estrela de 3 gomos
    gomos = np.zeros_like(r)
    for k in range(3):
        a = k * TAU / 3 + 0.35
        cx, cy = math.cos(a) * 0.1, math.sin(a) * 0.1
        dx, dy = X - cx, Y - cy
        u = (dx * math.cos(a) + dy * math.sin(a)) / 0.13
        v = (-dx * math.sin(a) + dy * math.cos(a)) / 0.045
        gomos = np.maximum(gomos, np.clip(1.2 - np.sqrt(u * u + v * v), 0, 1))
    gomos = suave(0, 0.6, gomos)
    cor = misturar(cor, '#A9864A', 0.7 * gomos)
    alt -= 0.08 * gomos
    # sementinhas pretas em volta da estrela
    rng = np.random.default_rng(21)
    pts = []
    for _ in range(34):
        a, rr = rng.random() * TAU, 0.06 + rng.random() * 0.17
        px, py = (math.cos(a) * rr + 1) / 2 * n, (1 - (math.sin(a) * rr + 1) / 2) * n
        pts.append((px, py, n * 0.009, n * 0.006, a))
    sem = manchas(n, n, pts, 1)
    cor = misturar(cor, '#2A1A0C', 0.92 * sem)
    alt -= 0.05 * sem
    # brilho de suco e granulação fininha
    cor *= (0.97 + 0.06 * ruido(n, 40, 2, 9))[..., None]
    return imagem('banana_cor', cor), imagem('banana_normal', normal_de_altura(desfoque(alt, 1.2), 3), dados=True)


def textura_lado_banana(n=256, m=1024):
    X, Y = grade(n, m)
    lin = ruido(n, 2, 3, 4, m=m)
    cor = rampa(lin * 0.6 + 0.2, [(0, '#DDBF6E'), (1, '#EED692')])
    estrias = 0.5 + 0.5 * np.sin(X * 180 + ruido(n, 4, 2, 7, m=m) * 8)
    cor = misturar(cor, '#D8BC72', 0.18 * estrias)
    alt = 0.5 + 0.04 * estrias
    return imagem('banana_lado_cor', cor), imagem('banana_lado_normal', normal_de_altura(alt, 2), dados=True)


def modelo_banana():
    c, nrm = textura_banana()
    cl, nl = textura_lado_banana()
    topo = material('banana_miolo', c, 0.45, nrm, 0.8, sss=0.45, raio_sss=(1.0, 0.75, 0.35), escala_sss=0.2, verniz=0.12, verniz_rug=0.3)
    lado = material('banana_lado', cl, 0.5, nl, 0.5, sss=0.35, raio_sss=(1.0, 0.7, 0.3), escala_sss=0.2)
    modelos = []
    for k, sem in enumerate((3, 8)):
        rng = np.random.default_rng(sem)
        f1, f2 = rng.random() * TAU, rng.random() * TAU

        def k_ang(a, f1=f1, f2=f2):
            return 1 + 0.028 * math.cos(5 * a + f1) + 0.012 * math.sin(9 * a + f2)
        modelos.append(guardar(disco_fruta(f'banana_{k}', 1.55 + 0.08 * k, 0.72, 0.05, k_ang, [lado, topo, topo])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Kiwi: miolo branco, raios claros, anel de sementes pretas, polpa verde translúcida e a casca marrom
# ---------------------------------------------------------------------------------------------
def textura_kiwi(n=1024):
    X, Y = grade(n)
    Ye = Y / 0.86                               # a fatia é oval: o miolo e o anel também
    r = np.sqrt(X * X + Ye * Ye)
    ang = np.arctan2(Ye, X)
    cor = rampa(r, [(0, '#F2EFC6'), (0.09, '#EDEBBE'), (0.15, '#B8D25E'), (0.24, '#7FB52C'), (0.6, '#5E9C1C'), (0.86, '#4E8A16'), (0.94, '#3D7012'), (0.975, '#5E4C26'), (1, '#4E3B1E')])
    alt = 0.5 + 0.02 * ruido(n, 8, 3, 3)
    raios = np.clip(np.sin(ang * 46 + ruido(n, 6, 2, 1) * 3), 0, 1) ** 6 * suave(0.18, 0.3, r) * (1 - suave(0.7, 0.9, r))
    cor = misturar(cor, '#E8F2C4', 0.45 * raios)
    alt += 0.03 * raios
    rng = np.random.default_rng(9)
    pts = []
    for k in range(120):
        a = k / 120 * TAU + rng.random() * 0.04
        rr = 0.19 + rng.random() * 0.1
        px, py = (math.cos(a) * rr + 1) / 2 * n, (1 - (math.sin(a) * rr * 0.86 + 1) / 2) * n
        pts.append((px, py, n * 0.016, n * 0.0065, -a))
    sem = manchas(n, n, pts, 1)
    cor = misturar(cor, '#120C06', 0.95 * sem)
    alt -= 0.06 * sem
    cor *= (0.96 + 0.08 * ruido(n, 30, 2, 4))[..., None]
    return imagem('kiwi_cor', cor), imagem('kiwi_normal', normal_de_altura(desfoque(alt, 1.0), 3), dados=True)


def textura_casca_kiwi(n=256, m=1024):
    base = ruido(n, 6, 4, 2, m=m)
    cor = rampa(base, [(0, '#5E4527'), (0.5, '#7B5D36'), (1, '#957548')])
    pelos = ruido(n, 60, 2, 8, m=m)
    alt = 0.5 + 0.2 * pelos
    return imagem('kiwi_casca_cor', cor), imagem('kiwi_casca_normal', normal_de_altura(alt, 2), dados=True)


def modelo_kiwi():
    c, nrm = textura_kiwi()
    cc, nc = textura_casca_kiwi()
    polpa = material('kiwi_polpa', c, 0.22, nrm, 0.5, sss=0.35, raio_sss=(0.6, 1.0, 0.3), escala_sss=0.15, verniz=0.6, verniz_rug=0.12)
    casca = material('kiwi_casca', cc, 0.85, nc, 0.6, brilho_tecido=1.0, tom_tecido='#B89C6C')

    def k_ang(a):
        return 1 / math.sqrt((math.cos(a) / 1.0) ** 2 + (math.sin(a) / 0.86) ** 2)
    return [guardar(disco_fruta('kiwi_0', 2.0, 0.55, 0.03, k_ang, [casca, polpa, polpa], cantinho=0.08))]


# ---------------------------------------------------------------------------------------------
# Morango cortado ao meio: casca vermelha com os aquênios em covinhas, e o corte com o miolo branco,
# a polpa rosada e as fibras saindo do centro
# ---------------------------------------------------------------------------------------------
PERFIL_MORANGO = [(0, 0), (0.16, 0.07), (0.36, 0.24), (0.6, 0.58), (0.84, 1.02), (1.05, 1.55), (1.22, 2.1), (1.31, 2.55), (1.29, 2.9), (1.1, 3.2), (0.76, 3.38), (0.36, 3.46), (0, 3.48)]
L_MORANGO = 3.48


def raio_morango(z):
    zs = [p[1] for p in PERFIL_MORANGO]
    rs = [p[0] for p in PERFIL_MORANGO]
    return float(np.interp(z, zs, rs))


def textura_morango_casca(n=1024, m=1024):
    X, Y = grade(n, m)
    v = (Y + 1) / 2                      # 0 = ponta, 1 = topo
    cor = rampa(v, [(0, '#9C0A22'), (0.4, '#B8102A'), (0.75, '#C81631'), (0.92, '#D23A4E'), (1, '#E59A8E')])
    cor *= (0.9 + 0.2 * ruido(n, 10, 3, 3, m=m))[..., None]
    alt = np.full((n, m), 0.5, np.float32)
    # aquênios: fileiras alternadas, mais juntos perto da ponta (o raio é menor)
    pts, covas = [], []
    passo = 0.21
    linhas = int(L_MORANGO / passo)
    rng = np.random.default_rng(14)
    for k in range(1, linhas):
        z = k * passo + rng.random() * 0.05
        r = raio_morango(z)
        if r < 0.12:
            continue
        quantos = max(2, int(round(math.pi * r / passo)))
        for q in range(quantos):
            u = (q + 0.5 * (k % 2) + rng.random() * 0.2) / quantos
            px, py = u * m, (1 - z / L_MORANGO) * n
            rx = 0.032 / (math.pi * r) * m
            ry = 0.048 / L_MORANGO * n
            pts.append((px, py, rx, ry, 0.0))
            covas.append((px, py, rx * 2.2, ry * 2.0, 0.0))
    cova = manchas(n, m, covas, 1, forma=lambda d: np.clip(1 - d, 0, 1) ** 1.5)
    semente = manchas(n, m, pts, 1)
    cor = misturar(cor, '#5E0614', 0.6 * cova)
    cor = misturar(cor, '#E2BA4E', 1.0 * semente)
    alt -= 0.35 * cova
    alt += 0.3 * semente
    return imagem('morango_casca_cor', cor), imagem('morango_casca_normal', normal_de_altura(desfoque(alt, 1.0), 2.5), dados=True)


def textura_morango_corte(n=1024):
    X, Y = grade(n)
    # u = 0.5 + x / 2.9 ; v = z / L
    x = X * 1.45
    z = (Y + 1) / 2 * L_MORANGO
    borda = np.array([raio_morango(zz) for zz in z[:, 0]], np.float32)[:, None]
    dist = np.abs(x) / np.maximum(borda, 1e-3)           # 0 no eixo, 1 na casca
    # miolo: gota branca comprida no meio
    zc = (z - 1.9) / 1.35
    miolo = np.sqrt((x / 0.3) ** 2 + (zc * 1.15) ** 2)
    cor = rampa(dist, [(0, '#EE8E96'), (0.25, '#DE4C60'), (0.55, '#CC2A42'), (0.8, '#BC1832'), (1.0, '#9C0C24')])
    cor = misturar(cor, '#F8D6D2', suave(1.0, 0.4, miolo) * 0.9)
    # fibras: do miolo pra casca, em leque
    ang = np.arctan2(z - 1.9, x)
    fib = np.clip(np.sin(ang * 34 + ruido(n, 4, 2, 2) * 4), 0, 1) ** 8
    fib *= suave(0.35, 0.6, dist) * (1 - suave(0.9, 1.0, dist))
    cor = misturar(cor, '#F6B4B8', 0.5 * fib)
    # pontinhos da casca no corte (os aquênios vistos de lado)
    anel = suave(0.9, 0.97, dist) * (1 - suave(0.98, 1.0, dist))
    pontos = (ruido(n, 60, 1, 6) > 0.72) * anel
    cor = misturar(cor, '#F2D36A', 0.7 * pontos)
    cor *= (0.95 + 0.1 * ruido(n, 40, 2, 11))[..., None]
    alt = 0.5 + 0.04 * fib - 0.03 * suave(1.0, 0.5, miolo) + 0.02 * ruido(n, 30, 3, 5)
    return imagem('morango_corte_cor', cor), imagem('morango_corte_normal', normal_de_altura(desfoque(alt, 1.2), 2.5), dados=True)


def modelo_morango():
    cc, nc = textura_morango_casca()
    co, no = textura_morango_corte()
    casca = material('morango_casca', cc, 0.25, nc, 0.9, sss=0.3, raio_sss=(1.0, 0.25, 0.2), escala_sss=0.12, verniz=0.7, verniz_rug=0.08)
    corte = material('morango_corte', co, 0.42, no, 0.9, sss=0.5, raio_sss=(1.0, 0.45, 0.4), escala_sss=0.18, verniz=0.25, verniz_rug=0.25)
    modelos = []
    for k, (larg, comp) in enumerate(((1.0, 1.0), (0.92, 0.9))):
        perfil = [(r * larg, z * comp) for (r, z) in PERFIL_MORANGO]

        def uv(i, fr, p, comp=comp):
            return (fr, p.z / (L_MORANGO * comp))
        bm = revolucao(perfil, 28, ang=(0.0, math.pi), uv=uv, mat_de=lambda i: 0)
        # o corte: polígono no plano y = 0, fileira por fileira
        uvl = bm.loops.layers.uv.verify()
        esq, dir_ = [], []
        for (r, z) in perfil:
            dir_.append(bm.verts.new((r, 0, z)))
            esq.append(bm.verts.new((-r, 0, z)))
        for i in range(len(perfil) - 1):
            vs = []
            for v in (dir_[i + 1], esq[i + 1], esq[i], dir_[i]):
                if all((v.co - w.co).length > 1e-6 for w in vs):
                    vs.append(v)
            if len(vs) < 3:
                continue
            f = bm.faces.new(vs)
            f.material_index = 1
            f.smooth = False
            for loop in f.loops:
                p = loop.vert.co
                loop[uvl].uv = (0.5 + p.x / 2.9, p.z / (L_MORANGO * comp))
        bm.normal_update()
        ob = objeto(f'morango_{k}', bm, [casca, corte])
        ob.data.transform(Matrix.Translation((0, 0, -L_MORANGO * comp / 2)))
        modelos.append(guardar(ob))
    return modelos


# ---------------------------------------------------------------------------------------------
# Manga em cubo: laranja suculenta, fibras finas, molhada
# ---------------------------------------------------------------------------------------------
def modelo_manga():
    n = 512
    X, Y = grade(n)
    fib = ruido(n, 3, 2, 19)
    linhas = 0.5 + 0.5 * np.sin(Y * 70 + fib * 10)
    cor = rampa(ruido(n, 3, 3, 4), [(0, '#E8770A'), (0.5, '#F5900F'), (1, '#FFA826')])
    cor = misturar(cor, '#FFC04A', 0.25 * linhas)
    alt = 0.5 + 0.05 * linhas + 0.03 * ruido(n, 20, 3, 8)
    mat = material('manga', imagem('manga_cor', cor), 0.2, imagem('manga_normal', normal_de_altura(alt, 2), dados=True), 0.5,
                   sss=0.5, raio_sss=(1.0, 0.55, 0.15), escala_sss=0.2, verniz=0.8, verniz_rug=0.08)
    modelos = []
    for k, tam in enumerate(((1.5, 1.35, 1.4), (1.3, 1.4, 1.2))):
        bm = caixa_redonda(tam, 6, 5.0)
        remexer(bm, 0.1, 1.0, sem=k + 2)
        remexer(bm, 0.03, 4.0, sem=k + 12)
        modelos.append(guardar(objeto(f'manga_{k}', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Granola: cacho de flocos de aveia grudados, com castanha e uma uva-passa
# ---------------------------------------------------------------------------------------------
def modelo_granola():
    """cacho: um miolo de aveia grudada (mel tostado) com flocos de aveia colados por fora e uma castanha"""
    n = 256
    aveia_cor = rampa(ruido(n, 6, 4, 3), [(0, '#A8692C'), (0.5, '#C68A45'), (1, '#DDB070')])
    aveia_cor = misturar(aveia_cor, '#7E4A1C', 0.4 * suave(0.62, 0.9, ruido(n, 12, 2, 9)))
    alt = 0.5 + 0.12 * ruido(n, 18, 3, 5)
    aveia = material('granola_aveia', imagem('aveia_cor', aveia_cor), 0.62, imagem('aveia_normal', normal_de_altura(alt, 2.5), dados=True), 0.8, verniz=0.35, verniz_rug=0.35)
    miolo_cor = rampa(ruido(n, 10, 4, 6), [(0, '#7A4318'), (0.5, '#9C5C26'), (1, '#BC7E3E')])
    miolo = material('granola_miolo', imagem('granola_miolo_cor', miolo_cor), 0.5, imagem('granola_miolo_normal', normal_de_altura(0.5 + 0.25 * ruido(n, 24, 3, 2), 3), dados=True), 1.0, verniz=0.5, verniz_rug=0.3)
    cast_cor = rampa(ruido(n, 4, 3, 2), [(0, '#B07A48'), (0.6, '#C9966A'), (1, '#E0B78E')])
    castanha = material('granola_castanha', imagem('castanha_cor', cast_cor), 0.55, imagem('castanha_normal', normal_de_altura(0.5 + 0.1 * ruido(n, 10, 3, 3), 2), dados=True), 0.6)
    modelos = []
    for k in range(3):
        rng = np.random.default_rng(30 + k)
        bm = bmesh.new()
        partes = []
        nucleo = esfera(0.42, 16, 10, (1.0 + 0.2 * k, 0.85, 0.55))
        remexer(nucleo, 0.12, 2.4, sem=k + 20)
        remexer(nucleo, 0.04, 7.0, sem=k + 21)
        partes.append((nucleo, Matrix.Identity(4), 1))
        for q in range(12 + 2 * k):
            d = Vector((rng.normal(), rng.normal(), abs(rng.normal()) * 0.8 + 0.1)).normalized()
            pos = Vector((d.x * (0.42 + 0.2 * k), d.y * 0.36, d.z * 0.24))
            f = esfera(0.2 + 0.04 * rng.random(), 12, 6, (1.0, 0.75, 0.13))
            remexer(f, 0.02, 6.0, sem=q + 10 * k)
            rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4() @ \
                Euler(((rng.random() - 0.5) * 0.9, (rng.random() - 0.5) * 0.9, rng.random() * TAU)).to_matrix().to_4x4()
            partes.append((f, Matrix.Translation(pos) @ rot, 0))
        c = caixa_redonda((0.55, 0.36, 0.26), 3, 3.0)
        remexer(c, 0.03, 4.0, sem=k + 40)
        partes.append((c, Matrix.Translation((-0.25 + 0.2 * k, 0.12, 0.26)) @ Euler((0.3, 0.2, rng.random() * TAU)).to_matrix().to_4x4(), 2))
        for (pb, m, mi) in partes:
            me = bpy.data.meshes.new('tmp')
            bmesh.ops.transform(pb, matrix=m, verts=pb.verts)
            for f in pb.faces:
                f.material_index = mi
            pb.to_mesh(me)
            pb.free()
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
        bm.normal_update()
        modelos.append(guardar(objeto(f'granola_{k}', bm, [aveia, miolo, castanha])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Paçoca: bloquinho esfarelado de amendoim
# ---------------------------------------------------------------------------------------------
def modelo_pacoca():
    """paçoca esfarelada: torrões de tamanhos diferentes, bem irregulares"""
    n = 256
    cor = rampa(ruido(n, 10, 4, 2), [(0, '#B57D45'), (0.5, '#C99560'), (1, '#DDB07C')])
    graos = suave(0.62, 0.75, ruido(n, 40, 1, 3))
    cor = misturar(cor, '#EBCB9A', 0.45 * graos)
    cor = misturar(cor, '#7A4422', 0.6 * suave(0.8, 0.86, ruido(n, 30, 1, 4)))
    alt = 0.5 + 0.2 * ruido(n, 30, 3, 6) + 0.1 * graos
    mat = material('pacoca', imagem('pacoca_cor', cor), 0.95, imagem('pacoca_normal', normal_de_altura(alt, 3), dados=True), 1.0)
    modelos = []
    for k, tam in enumerate(((1.1, 0.85, 0.6), (0.75, 0.6, 0.45), (0.45, 0.4, 0.32))):
        bm = caixa_redonda(tam, 8, 3.0)
        remexer(bm, 0.16 * tam[0], 2.0 / tam[0], sem=k + 5)
        remexer(bm, 0.05 * tam[0], 6.0 / tam[0], sem=k + 9)
        modelos.append(guardar(objeto(f'pacoca_{k}', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Amendoim: metade do grão (lado de dentro liso com o germe), parte ainda com a pelinha
# ---------------------------------------------------------------------------------------------
def modelo_amendoim():
    """amendoim torrado e quebrado: metades (o lado de dentro liso) e pedaços menores"""
    n = 256
    pele = suave(0.6, 0.66, ruido(n, 4, 3, 7))
    cor = rampa(ruido(n, 5, 3, 2), [(0, '#C07E42'), (0.5, '#D49A5C'), (1, '#E4B67A')])
    cor = misturar(cor, '#8A3A1E', 0.8 * pele)
    rugas = np.abs(np.sin(grade(n)[1] * 40 + ruido(n, 3, 2, 5) * 9))
    cor = misturar(cor, '#9E6232', 0.25 * (1 - rugas))
    alt = 0.5 + 0.06 * ruido(n, 16, 3, 3) + 0.03 * pele + 0.05 * rugas
    mat = material('amendoim', imagem('amendoim_cor', cor), 0.42, imagem('amendoim_normal', normal_de_altura(alt, 2), dados=True), 0.5, verniz=0.35, verniz_rug=0.3)
    modelos = []
    for k, (esc, corte) in enumerate((((0.52, 0.42, 0.7), None), ((0.48, 0.4, 0.62), 0.05))):
        bm = esfera(1.0, 22, 14, esc)
        for v in bm.verts:
            if v.co.y < 0:
                v.co.y *= 0.15                   # a metade aberta, quase plana
            if corte is not None and v.co.z > corte:
                v.co.z = corte + (v.co.z - corte) * 0.1   # pedaço quebrado
        # o germe: calombinho numa ponta do lado de dentro
        for v in bm.verts:
            dz = v.co.z - esc[2] * 0.7
            if v.co.y <= 0 and abs(dz) < 0.18 and abs(v.co.x) < 0.14:
                v.co.y -= 0.035 * (1 - abs(dz) / 0.18)
        remexer(bm, 0.02, 3.0, sem=k + 3)
        modelos.append(guardar(objeto(f'amendoim_{k}', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Flocos de arroz/milho: lâmina fina, borda irregular, curvada, tostada com bolhinhas
# ---------------------------------------------------------------------------------------------
def modelo_flocos():
    n = 512
    X, Y = grade(n)
    r = np.sqrt(X * X + Y * Y)
    cor = rampa(ruido(n, 4, 3, 4), [(0, '#CC8424'), (0.5, '#DE9C34'), (1, '#EDB650')])
    bolhas = suave(0.6, 0.7, ruido(n, 14, 2, 8))
    cor = misturar(cor, '#F4CB78', 0.4 * bolhas)
    cor = misturar(cor, '#8E4A12', 0.65 * suave(0.65, 1.0, r))
    cor = misturar(cor, '#9A5419', 0.4 * suave(0.78, 0.86, ruido(n, 20, 1, 2)))
    alt = 0.5 + 0.15 * bolhas + 0.05 * ruido(n, 40, 2, 3)
    mat = material('flocos', imagem('flocos_cor', cor), 0.45, imagem('flocos_normal', normal_de_altura(alt, 2.5), dados=True), 0.8, verniz=0.4, verniz_rug=0.25)
    modelos = []
    for k in range(2):
        rng = np.random.default_rng(41 + k)
        fases = rng.random(4) * TAU
        R, T, segs, aneis = 1.0 + 0.15 * k, 0.07, 40, 8

        def raio(a):
            return R * (1 + 0.1 * math.sin(3 * a + fases[0]) + 0.06 * math.sin(7 * a + fases[1]) + 0.04 * math.sin(11 * a + fases[2]))

        def altura(x, y):
            return 0.35 * (x * x) / (R * R) - 0.22 * (y * y) / (R * R)
        bm = bmesh.new()
        uvl = bm.loops.layers.uv.verify()
        cima, baixo = [], []
        for camada, lista in ((1, cima), (-1, baixo)):
            centro = bm.verts.new((0, 0, altura(0, 0) + camada * T / 2))
            lista.append([centro])
            for a_i in range(1, aneis + 1):
                linha = []
                for s in range(segs):
                    a = s / segs * TAU
                    rr = raio(a) * a_i / aneis
                    x, y = math.cos(a) * rr, math.sin(a) * rr
                    linha.append(bm.verts.new((x, y, altura(x, y) + camada * T / 2 * (1 - 0.6 * (a_i / aneis) ** 4))))
                lista.append(linha)

        def face(vs, inverter):
            f = bm.faces.new(list(reversed(vs)) if inverter else vs)
            f.smooth = True
            for loop in f.loops:
                p = loop.vert.co
                loop[uvl].uv = (0.5 + p.x / (2.6 * R), 0.5 + p.y / (2.6 * R))
        for lista, inv in ((cima, False), (baixo, True)):
            for s in range(segs):
                face([lista[0][0], lista[1][s], lista[1][(s + 1) % segs]], inv)
            for a_i in range(1, aneis):
                for s in range(segs):
                    s2 = (s + 1) % segs
                    face([lista[a_i][s], lista[a_i + 1][s], lista[a_i + 1][s2], lista[a_i][s2]], inv)
        for s in range(segs):                    # borda
            s2 = (s + 1) % segs
            face([cima[aneis][s], baixo[aneis][s], baixo[aneis][s2], cima[aneis][s2]], False)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        remexer(bm, 0.02, 3.0, sem=k + 50)
        modelos.append(guardar(objeto(f'flocos_{k}', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Confete: lentilha de chocolate com casca de açúcar brilhante. Branco: a cor vem por instância
# ---------------------------------------------------------------------------------------------
CORES_CONFETE = ['#E63946', '#F4A261', '#2A9D8F', '#3A86FF', '#FFD60A', '#8338EC', '#FF70A6']


def mat_confete(cor='#FFFFFF', nome='confete'):
    return material(nome, cor, 0.22, verniz=1.0, verniz_rug=0.05, sss=0.05)


def modelo_confete():
    bm = esfera(0.62, 32, 18, (1, 1, 0.48))
    for v in bm.verts:                       # borda da lentilha um pouco mais marcada
        r = math.hypot(v.co.x, v.co.y)
        v.co.z *= 1 - 0.18 * (r / 0.62) ** 4
    bm.normal_update()
    return [guardar(objeto('confete_0', bm, [mat_confete()]))]


# ---------------------------------------------------------------------------------------------
# Coco ralado: fitinhas finas enroladas
# ---------------------------------------------------------------------------------------------
def modelo_coco():
    mat = material('coco', '#FBF6EA', 0.7, sss=0.6, raio_sss=(1, 1, 0.9), escala_sss=0.05, brilho_tecido=0.4)
    modelos = []
    for k in range(2):
        rng = np.random.default_rng(60 + k)
        comp, larg, esp, n = 0.42 + 0.12 * k, 0.07, 0.022, 12
        bm = bmesh.new()
        fases = rng.random(3) * TAU
        secoes = []
        for i in range(n + 1):
            t = i / n
            x = (t - 0.5) * comp
            y = 0.1 * math.sin(t * 7 + fases[0])
            z = 0.08 * math.sin(t * 6 + fases[1])
            torce = t * 1.6 + fases[2]
            lado = Vector((0, math.cos(torce), math.sin(torce))) * (larg / 2)
            cima = Vector((0, -math.sin(torce), math.cos(torce))) * (esp / 2)
            c = Vector((x, y, z))
            secoes.append([bm.verts.new(c + lado + cima), bm.verts.new(c - lado + cima), bm.verts.new(c - lado - cima), bm.verts.new(c + lado - cima)])
        for i in range(n):
            for q in range(4):
                q2 = (q + 1) % 4
                f = bm.faces.new([secoes[i][q], secoes[i + 1][q], secoes[i + 1][q2], secoes[i][q2]])
                f.smooth = True
        for s, inv in ((secoes[0], True), (secoes[-1], False)):
            bm.faces.new(list(reversed(s)) if inv else s)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        modelos.append(guardar(objeto(f'coco_{k}', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Pó (leite em pó, whey, Ninho): montinho com grão fino + um grão solto pra espalhar em volta
# ---------------------------------------------------------------------------------------------
def mat_po(cor='#FFFFFF', nome='po'):
    n = 256
    alt = 0.5 + 0.25 * ruido(n, 64, 2, 3) + 0.1 * ruido(n, 16, 2, 4)
    nrm = bpy.data.images.get('po_normal') or imagem('po_normal', normal_de_altura(alt, 3), dados=True)
    return material(nome, cor, 0.95, nrm, 1.0, brilho_tecido=0.6, sss=0.2, raio_sss=(1, 1, 1), escala_sss=0.03)


def modelo_po():
    modelos = []
    mat = mat_po()
    for k in range(2):
        R, H = 1.3 - 0.2 * k, 0.75 - 0.15 * k
        aneis, segs = 16, 48
        rng = np.random.default_rng(70 + k)
        f = rng.random(3) * TAU
        perfil = []
        for i in range(aneis + 1):
            r = R * (1 - i / aneis)
            perfil.append((r, H * (1 - (r / R) ** 2) ** 1.4))

        def k_ang(a):
            return 1 + 0.08 * math.sin(3 * a + f[0]) + 0.05 * math.sin(5 * a + f[1])

        def uv(i, fr, p):
            return (0.5 + p.x / (2.4 * R), 0.5 + p.y / (2.4 * R))
        bm = revolucao([(R * 1.02, -0.02)] + perfil, segs, k_ang=k_ang, uv=uv)
        remexer(bm, 0.05, 2.5, sem=k + 71)
        modelos.append(guardar(objeto(f'po_{k}', bm, [mat])))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.06)
    remexer(bm, 0.02, 20, sem=3)
    modelos.append(guardar(objeto('po_grao', bm, [mat])))
    return modelos


# ---------------------------------------------------------------------------------------------
# Creme (bico pitanga): rosa de creme torcida com oito gomos
# ---------------------------------------------------------------------------------------------
def mat_creme(cor='#FFF6E6', nome='creme'):
    return material(nome, cor, 0.4, sss=0.6, raio_sss=(1, 0.9, 0.7), escala_sss=0.2, verniz=0.15, verniz_rug=0.3, brilho_tecido=0.3)


def modelo_creme():
    pts = [(0, 0)]
    for i in range(41):
        t = i / 40
        r = 1.85 * (1 - t) ** 0.72 * (1 + 0.08 * math.sin(t * 24)) + (0 if i else 0.02)
        pts.append((max(0.004, r), t * 2.35))
    pts.append((0, 2.38))
    bm = revolucao(pts, 96, uv=lambda i, fr, p: (fr, p.z / 2.4))
    for v in bm.verts:
        a = v.co.z * 1.6
        c, s = math.cos(a), math.sin(a)
        ang = math.atan2(v.co.y, v.co.x)
        gomo = 1 + 0.22 * abs(math.sin(ang * 4 + v.co.z * 0.6)) ** 0.5
        x, y = v.co.x * gomo, v.co.y * gomo
        v.co.x, v.co.y = x * c - y * s, x * s + y * c
    bm.normal_update()
    return [guardar(objeto('creme_0', bm, [mat_creme()]))]


# =============================================================================================
# Caldas (só foto: no copo 3D a calda é feita na hora, seguindo o monte): fio caindo, enrolando
# numa poça. Metaballs = líquido de verdade, as bolas se fundem sozinhas.
# =============================================================================================
def mat_calda(item):
    cor = item.get('cor') or '#FFF3DC'
    nome = (item.get('nome') or '').lower() + ' ' + item['id']
    if 'mel' in nome:
        return material('calda_' + item['id'], cor, 0.04, transmissao=0.85, ior=1.5, verniz=0.3, verniz_rug=0.02, sss=0.2, raio_sss=(1, 0.5, 0.1))
    if 'morango' in nome:
        return material('calda_' + item['id'], cor, 0.06, transmissao=0.35, ior=1.45, verniz=0.6, verniz_rug=0.03)
    if item.get('grossa'):
        return material('calda_' + item['id'], cor, 0.32, verniz=0.4, verniz_rug=0.2)
    return material('calda_' + item['id'], cor, 0.12, sss=0.3, raio_sss=(1, 0.9, 0.6), escala_sss=0.08, verniz=0.6, verniz_rug=0.05)


def cena_calda(item, colecao):
    grossa = bool(item.get('grossa'))
    mb = bpy.data.metaballs.new('calda')
    mb.resolution = 0.06
    mb.render_resolution = 0.025
    mb.threshold = 0.6
    rng = np.random.default_rng(5)
    # poça: elipsoides achatados em volta do centro, contorno orgânico
    for k in range(9):
        a = k / 9 * TAU + rng.random() * 0.4
        d = 0.55 + rng.random() * 0.5
        e = mb.elements.new(type='ELLIPSOID')
        e.co = (math.cos(a) * d, math.sin(a) * d, 0.05)
        e.radius = 0.75
        e.size_x, e.size_y, e.size_z = 1.0, 0.8, 0.12
    e = mb.elements.new(type='ELLIPSOID')
    e.co = (0, 0, 0.06)
    e.radius = 1.0
    e.size_x, e.size_y, e.size_z = 1.0, 1.0, 0.14
    # o fio enrolando no meio (dobras empilhadas) e subindo até sair do quadro
    grosso = 0.27 if grossa else 0.2
    voltas, passos = 2.4, 90
    for i in range(passos):
        t = i / passos
        a = t * voltas * TAU
        rr = 0.55 * (1 - t) + 0.12
        e = mb.elements.new(type='BALL')
        e.co = (math.cos(a) * rr, math.sin(a) * rr, 0.18 + t * 0.55)
        e.radius = grosso * (1.25 - 0.3 * t)
    for i in range(40):
        t = i / 39
        e = mb.elements.new(type='BALL')
        e.co = (0.12 * (1 - t), 0.0, 0.8 + t * 2.6)
        e.radius = grosso * (0.75 - 0.35 * t)
    ob = bpy.data.objects.new('calda', mb)
    colecao.objects.link(ob)
    mb.materials.append(mat_calda(item))
    return [ob]


# =============================================================================================
# Purê (açaí, cupuaçu): a bola de sorvete da foto do botão
# =============================================================================================
def cor_rica(cor):
    """a cor do loja.ts é a do purê visto pelo plástico; na foto a bola pede mais saturação (roxo de açaí de verdade)"""
    import colorsys
    r, g, b = hex_rgb(cor)
    h, sat, v = colorsys.rgb_to_hsv(r, g, b)
    if v < 0.5:
        sat, v = min(1, sat * 1.45), v * 0.85
    r, g, b = colorsys.hsv_to_rgb(h, sat, v)
    return '#%02X%02X%02X' % (int(r * 255), int(g * 255), int(b * 255))


def mat_pure(cor):
    """purê: roxo profundo, cremoso, com brilho macio (não espelho)"""
    n = 512
    alt = 0.5 + 0.3 * ruido(n, 5, 4, 3) + 0.08 * ruido(n, 40, 2, 4)
    nrm = bpy.data.images.get('pure_normal') or imagem('pure_normal', normal_de_altura(desfoque(alt, 1.5), 2.5), dados=True)
    rica = cor_rica(cor)
    return material('pure_' + rica.strip('#'), rica, 0.48, nrm, 0.8, sss=0.25, raio_sss=(1, 0.5, 0.8), escala_sss=0.3, verniz=0.3, verniz_rug=0.22)


def cena_base(base, colecao):
    """bola de açaí (ou cupuaçu) com as dobras da colher de sorvete"""
    perfil = [(0, 0)]
    for i in range(1, 32):
        a = -math.pi / 2 + math.pi * i / 32
        r = 1.6 * math.cos(a)
        z = 1.45 * (1 + math.sin(a))
        perfil.append((r * (0.9 if z < 0.12 else 1), z))
    perfil.append((0, 2.9))
    bm = revolucao(perfil, 96, uv=lambda i, fr, p: (fr, p.z / 2.9))
    for v in bm.verts:
        ang = math.atan2(v.co.y, v.co.x)
        z = v.co.z
        # dobras da colher (espiral) e a "saia" amassada embaixo, onde a bola encostou
        k = 1 + 0.07 * math.sin(ang * 2 + z * 3.2) * min(1, z / 0.6) + (0.12 * max(0, 0.45 - z) / 0.45) * (0.6 + 0.4 * math.sin(ang * 9))
        v.co.x *= k
        v.co.y *= k
    remexer(bm, 0.1, 1.1, sem=4)
    remexer(bm, 0.035, 3.5, sem=5)
    return [objeto('bola', bm, [mat_pure(base['cor'])], colecao)]


# =============================================================================================
# Física: as peças caem e assentam de verdade (montinho natural, sem peça atravessando a outra)
# =============================================================================================
def simular(obs, quadros=160, longe=3.2):
    cena = bpy.context.scene
    with bpy.context.temp_override(scene=cena):
        if cena.rigidbody_world is None:
            bpy.ops.rigidbody.world_add()
    rbw = cena.rigidbody_world
    rbw.substeps_per_frame = 30
    rbw.solver_iterations = 30
    rbw.point_cache.frame_start = 1
    rbw.point_cache.frame_end = quadros + 5
    chao_me = bpy.data.meshes.new('chao_fisica')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
    bm.to_mesh(chao_me)
    bm.free()
    chao = bpy.data.objects.new('chao_fisica', chao_me)
    cena.collection.objects.link(chao)
    todos = [chao] + obs
    for o in todos:
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.rigidbody.object_add(type='PASSIVE' if o is chao else 'ACTIVE')
        rb = o.rigid_body
        rb.collision_shape = 'MESH' if o is chao else 'CONVEX_HULL'
        rb.friction = 0.9
        rb.restitution = 0.0
        rb.use_margin = True
        rb.collision_margin = 0.004
        rb.linear_damping = 0.4
        rb.angular_damping = 0.6
    cena.frame_set(1)
    for f in range(1, quadros + 1):
        cena.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    finais = {o.name: o.evaluated_get(dg).matrix_world.copy() for o in obs}
    with bpy.context.temp_override(scene=cena):
        bpy.ops.rigidbody.world_remove()
    for o in obs:
        if o.rigid_body:
            with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
                bpy.ops.rigidbody.object_remove()
        o.matrix_world = finais[o.name]
    bpy.data.objects.remove(chao)
    bpy.data.meshes.remove(chao_me)
    cena.frame_set(1)
    ficam = []
    for o in obs:
        p = o.matrix_world.translation
        if math.hypot(p.x, p.y) > longe or p.z < -0.5:
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            ficam.append(o)
    return ficam


def soltar(modelos, n, colecao, raio=1.2, altura=1.0, sem=0, cores=None, escala=(0.9, 1.1), girar=True, por_camada=1):
    """N cópias (malha compartilhada) caindo uma por uma num círculo. Nascem empilhadas sem encostar
    uma na outra: peça nascendo por dentro da outra faz a física explodir o monte."""
    rng = np.random.default_rng(sem)
    obs = []
    z = altura
    for i in range(n):
        m = modelos[i % len(modelos)]
        o = m.copy()
        colecao.objects.link(o)
        s_ = escala[0] + (escala[1] - escala[0]) * rng.random()
        diam = max(m.dimensions) * s_
        a, d = rng.random() * TAU, raio * math.sqrt(rng.random())
        if por_camada > 1:                       # várias por andar, num anel sem encostar
            a = (i % por_camada) / por_camada * TAU + (i // por_camada) * 0.7
            d = raio * (0.25 + 0.75 * ((i * 0.618) % 1))
            if i % por_camada == 0:
                z += diam * 1.1
            o.location = (math.cos(a) * d, math.sin(a) * d, z)
        else:
            z += diam * 0.55
            o.location = (math.cos(a) * d, math.sin(a) * d, z)
            z += diam * 0.55
        o.rotation_euler = Euler((rng.random() * TAU, rng.random() * TAU, rng.random() * TAU)) if girar else Euler((0, 0, rng.random() * TAU))
        o.scale = (s_, s_, s_)
        if cores:
            o.data = o.data.copy()
            o.data.materials.clear()
            o.data.materials.append(cores[i % len(cores)])
        obs.append(o)
    return obs


# =============================================================================================
# Estúdio: luz de foto de comida (janela grande e macia na frente-esquerda, rebatedor, contraluz
# lilás da marca), câmera 3/4, sombra no chão invisível (PNG transparente com a sombra)
# =============================================================================================
def preparar_cena():
    cena = bpy.context.scene
    cena.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for tipo in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = tipo
                prefs.get_devices()
                usaveis = [d for d in prefs.devices if d.type == tipo]
                if usaveis:
                    for d in prefs.devices:
                        d.use = d.type == tipo
                    cena.cycles.device = 'GPU'
                    log('render na GPU:', tipo, usaveis[0].name)
                    break
            except Exception:
                continue
    except Exception as e:
        log('GPU indisponível, vai na CPU:', e)
    cena.cycles.samples = AMOSTRAS
    cena.cycles.use_denoising = True
    try:
        cena.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    cena.cycles.max_bounces = 10
    cena.cycles.transmission_bounces = 10
    cena.cycles.transparent_max_bounces = 10
    cena.render.film_transparent = True
    cena.render.resolution_x = LADO
    cena.render.resolution_y = LADO
    cena.render.resolution_percentage = 100
    cena.render.image_settings.file_format = 'WEBP'
    cena.render.image_settings.color_mode = 'RGBA'
    cena.render.image_settings.quality = 90
    cena.view_settings.view_transform = CONFIG.get('visao', 'AgX')
    if cena.view_settings.view_transform == 'AgX':
        cena.view_settings.look = CONFIG.get('look', 'AgX - Punchy')
    cena.view_settings.exposure = CONFIG.get('exposicao', -0.7)
    mundo = bpy.data.worlds.new('mundo')
    cena.world = mundo
    fundo = mundo.node_tree.nodes.get('Background')
    fundo.inputs['Color'].default_value = lin_hex('#C9B8E8')
    fundo.inputs['Strength'].default_value = 0.18
    return cena


def estudio(colecao, alvo, raio, elevacao=0.55, azimute=-0.5, lente=70, folga=1.12, chao=True, orto=False):
    """câmera e luzes em volta da esfera (alvo, raio). orto: câmera ortográfica (peças das camadas)"""
    cena = bpy.context.scene
    cam_d = bpy.data.cameras.new('cam')
    cam_d.lens = lente
    cam_d.sensor_width = 36
    fov = 2 * math.atan(18 / lente)
    dist = raio / math.sin(fov / 2) * folga
    if orto:
        cam_d.type = 'ORTHO'
        cam_d.ortho_scale = 2 * raio * folga
    cam = bpy.data.objects.new('cam', cam_d)
    colecao.objects.link(cam)
    direcao = Vector((math.cos(elevacao) * math.sin(azimute), -math.cos(elevacao) * math.cos(azimute), math.sin(elevacao)))
    cam.location = alvo + direcao * dist
    cam.rotation_euler = (alvo - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_d.clip_start = dist * 0.05
    cam_d.clip_end = dist * 10
    cena.camera = cam

    def luz(nome, pos, tam, energia, cor):
        ld = bpy.data.lights.new(nome, 'AREA')
        ld.shape = 'DISK'
        ld.size = tam
        ld.energy = energia
        ld.color = linear(hex_rgb(cor)).tolist()
        o = bpy.data.objects.new(nome, ld)
        colecao.objects.link(o)
        o.location = alvo + pos
        o.rotation_euler = (alvo - o.location).to_track_quat('-Z', 'Y').to_euler()
        return o
    s = raio
    luz('chave', Vector((-2.4, -2.2, 3.0)) * s, 2.6 * s, 300 * s * s, '#FFF1E0')
    luz('rebate', Vector((2.8, -1.8, 0.9)) * s, 4.0 * s, 70 * s * s, '#FFE9F2')
    luz('contra', Vector((-2.6, 2.1, 1.7)) * s, 1.6 * s, 240 * s * s, '#D9C6FF')
    luz('cima', Vector((0.2, 0.3, 4.2)) * s, 3.0 * s, 50 * s * s, '#FFFFFF')
    if not chao:
        return cam
    chao_me = bpy.data.meshes.new('chao')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=raio * 30)
    bm.to_mesh(chao_me)
    bm.free()
    chao = bpy.data.objects.new('chao', chao_me)
    chao.is_shadow_catcher = True
    colecao.objects.link(chao)
    return cam


def caixa_de(obs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in obs:
        oe = o.evaluated_get(dg)
        if o.type == 'META':
            me = oe.to_mesh()
            pts += [oe.matrix_world @ v.co for v in me.vertices]
            oe.to_mesh_clear()
        else:
            pts += [oe.matrix_world @ Vector(c) for c in oe.bound_box]
    arr = np.array([[p.x, p.y, p.z] for p in pts])
    mn, mx = arr.min(0), arr.max(0)
    centro = Vector(((mn + mx) / 2).tolist())
    raio = float(np.linalg.norm(mx - mn) / 2)
    return centro, raio, mn, mx


def limpar(colecao):
    for o in list(colecao.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(colecao)


def renderizar(caminho, montar, **kw):
    """montar(colecao) → objetos da foto. Enquadra, ilumina, renderiza e limpa."""
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    col = bpy.data.collections.new('foto')
    bpy.context.scene.collection.children.link(col)
    obs = montar(col)
    centro, raio, mn, mx = caixa_de(obs)
    if kw.pop('raio_fixo', None):
        raio = kw.pop('raio_valor')
    else:
        kw.pop('raio_valor', None)
    alvo_z = kw.pop('alvo_z', None)
    if alvo_z is not None:
        centro.z = alvo_z
    estudio(col, centro, raio, **kw)
    bpy.context.scene.render.filepath = caminho
    bpy.ops.render.render(write_still=True)
    limpar_sombra(caminho)
    log('foto', os.path.relpath(caminho, RAIZ))
    limpar(col)


def limpar_sombra(caminho):
    """O chão invisível pega um pouquinho de sombra até a borda do quadro (as luzes são grandes): na
    nuvem isso aparecia como um quadrado acinzentado em volta da foto. Corta o véu fraco e apaga a sombra
    perto da borda; a peça em si (alfa ~1) não muda."""
    img = bpy.data.images.load(caminho)
    w, h = img.size
    px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
    a = px[..., 3]
    X, Y = grade(h, w)
    borda = suave(1.0, 0.72, np.sqrt(X * X + Y * Y))
    sombra = a < 0.97
    a2 = np.clip((a - 0.05) / 0.95, 0, 1) * borda
    px[..., 3] = np.where(sombra, np.minimum(a, a2), a)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = caminho
    img.file_format = 'WEBP'
    try:
        img.save(quality=90)
    except TypeError:
        img.save()
    bpy.data.images.remove(img)


# =============================================================================================
# Fotos de cada ingrediente
# =============================================================================================
def arrumar_morangos(modelos, col):
    """metades com o corte pra cima (é o que diz \"morango\" de longe) e uma deitada de costas"""
    poses = [
        (modelos[0], (-0.95, -0.35), (-math.pi / 2, 0, 0.35), 1.0),
        (modelos[1], (1.05, 0.05), (-math.pi / 2 - 0.25, 0, -0.75), 0.95),
        (modelos[0], (0.2, 1.25), (math.pi / 2, 0, 2.1), 0.85),
    ]
    obs = []
    for m, (x, y), rot, esc in poses:
        o = m.copy()
        col.objects.link(o)
        o.rotation_euler = rot
        o.scale = (esc, esc, esc)
        o.location = (x, y, 0)
        bpy.context.view_layer.update()
        menor = min((o.matrix_world @ Vector(c)).z for c in o.bound_box)
        o.location.z -= menor
        obs.append(o)
    return obs


def foto_ingrediente(item, MOD):
    v = item['visual']
    caminho = os.path.join(RAIZ, 'public', 'midia', 'ingredientes', item['id'] + '.webp')

    def montar(col):
        if v == 'banana':
            obs = soltar(MOD['banana'], 4, col, raio=1.9, altura=0.4, sem=3, girar=False)
            for o in obs:
                o.rotation_euler.x += 0.25
            return simular(obs, longe=4.5)
        if v == 'kiwi':
            obs = soltar(MOD['kiwi'], 3, col, raio=1.7, altura=0.4, sem=4, girar=False)
            for o in obs:
                o.rotation_euler.y += 0.3
            return simular(obs, longe=4.5)
        if v == 'morango':
            return arrumar_morangos(MOD['morango'], col)
        if v == 'manga':
            obs = soltar(MOD['manga'], 8, col, raio=1.2, altura=1.0, sem=7)
            return simular(obs)
        if v == 'granola':
            obs = soltar(MOD['granola'], 10, col, raio=1.0, altura=0.3, sem=8)
            return simular(obs)
        if v == 'pacoca':
            obs = soltar(MOD['pacoca'], 12, col, raio=1.1, altura=0.3, sem=9)
            return simular(obs)
        if v == 'amendoim':
            obs = soltar(MOD['amendoim'], 16, col, raio=1.0, altura=0.3, sem=10)
            return simular(obs)
        if v == 'flocos':
            obs = soltar(MOD['flocos'], 12, col, raio=1.2, altura=0.6, sem=11)
            return simular(obs)
        if v == 'confete':
            mats = [mat_confete(c, 'confete_' + c.strip('#')) for c in CORES_CONFETE]
            obs = soltar(MOD['confete'], 12, col, raio=1.2, altura=0.7, sem=12, cores=mats)
            return simular(obs)
        if v == 'coco':
            obs = soltar(MOD['coco'], 150, col, raio=0.9, altura=0.15, sem=13, por_camada=12)
            return simular(obs, 220)
        if v == 'po':
            mat = mat_po(item.get('cor') or '#FFFFFF', 'po_' + item['id'])
            monte = MOD['po'][0].copy()
            monte.data = monte.data.copy()
            monte.data.materials.clear()
            monte.data.materials.append(mat)
            monte.scale = (1.15, 1.15, 1.15)
            col.objects.link(monte)
            obs = [monte]
            rng = np.random.default_rng(3)
            grao = MOD['po'][-1]
            for i in range(90):
                g = grao.copy()
                col.objects.link(g)
                a, d = rng.random() * TAU, 1.45 + rng.random() ** 2 * 0.9
                g.location = (math.cos(a) * d, math.sin(a) * d, 0.03)
                g.scale = [0.8 + rng.random() * 0.8] * 3
                g.material_slots[0].link = 'OBJECT'
                g.material_slots[0].material = mat
                obs.append(g)
            return obs
        if v == 'creme':
            o = MOD['creme'][0].copy()
            o.data = o.data.copy()
            o.data.materials.clear()
            o.data.materials.append(mat_creme(item.get('cor') or '#FFF6E6', 'creme_' + item['id']))
            col.objects.link(o)
            o.rotation_euler.z = 0.5
            return [o]
        if v == 'calda':
            return cena_calda(item, col)
        if v == 'acai':
            return cena_base(item, col)
        return []
    if v == 'acai':
        renderizar(caminho, montar, elevacao=0.45, azimute=-0.4, folga=1.08)
    elif v == 'calda':
        renderizar(caminho, montar, elevacao=0.42, azimute=-0.35, folga=1.02)
    elif v in ('banana', 'kiwi'):
        renderizar(caminho, montar, elevacao=0.85, azimute=-0.4, folga=0.88)
    else:
        renderizar(caminho, montar, elevacao=0.6, azimute=-0.45, folga=0.9)


# =============================================================================================
# Peças das camadas (o copo desenhado do site): cada peça sozinha, sem chão, em câmera ortográfica.
# 8 por peça, 160 px, lado a lado em public/midia/camadas/<visual>.webp: 0–3 de frente (encostadas
# no plástico, a cara do corte pra fora) e 4–7 vistas de cima (no montinho do topo). Todas as fotos
# da mesma peça usam a mesma escala: o pedaço pequeno de paçoca sai pequeno.
# =============================================================================================
LADO_PECA = 160


def rot(rx=0.0, ry=0.0, rz=0.0):
    return Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')


def poses_pecas(visual, n_mod, rng):
    """[(modelo, matriz, vista)]: vista 'frente' (câmera na horizontal) ou 'cima' (câmera a 55°)"""
    poses = []
    for k in range(8):
        vista = 'frente' if k < 4 else 'cima'
        m = k % n_mod
        inclina = rot((rng.random() - 0.5) * 0.45, (rng.random() - 0.5) * 0.45, 0)
        if visual in ('banana', 'kiwi'):
            # fatia: a cara (+Z) olhando pra câmera (−Y); deitada no montinho
            gira = Matrix.Rotation(rng.random() * TAU, 4, 'Z')
            pe = Matrix.Rotation(math.pi / 2, 4, 'X') if vista == 'frente' else Matrix.Identity(4)
            poses.append((m, inclina @ pe @ gira, vista))
        elif visual == 'morango':
            # o corte já olha pra −Y; de frente a ponta vai pra cima ou pro lado; no montinho, corte pra cima
            if vista == 'frente':
                poses.append((m, inclina @ Matrix.Rotation((rng.random() - 0.5) * 1.2 + (math.pi if k % 2 else 0), 4, 'Y'), vista))
            else:
                poses.append((m, Matrix.Rotation(rng.random() * TAU, 4, 'Z') @ inclina @ Matrix.Rotation(-math.pi / 2, 4, 'X'), vista))
        else:
            poses.append((m, rot(rng.random() * TAU, rng.random() * TAU, rng.random() * TAU), vista))
    return poses


def sprites_camadas(MOD):
    cena = bpy.context.scene
    pasta = os.path.join(RAIZ, 'public', 'midia', 'camadas')
    os.makedirs(pasta, exist_ok=True)
    antes = (cena.render.resolution_x, cena.render.resolution_y, cena.cycles.samples)
    cena.render.resolution_x = cena.render.resolution_y = LADO_PECA
    cena.cycles.samples = min(AMOSTRAS, 64)
    tmp = os.path.join(tempfile.gettempdir(), 'ceu-roxo-peca.webp')
    feitas = []
    for visual, modelos in MOD.items():
        if visual in ('po', 'creme') or (SO and visual not in SO):
            continue
        rng = np.random.default_rng(sum(map(ord, visual)))
        bpy.context.view_layer.layer_collection.children['modelos'].exclude = False
        raio = max(caixa_de([m])[1] for m in modelos)
        bpy.context.view_layer.layer_collection.children['modelos'].exclude = True
        quadros = []
        for k, (m, matriz, vista) in enumerate(poses_pecas(visual, len(modelos), rng)):
            col = bpy.data.collections.new('peca')
            cena.collection.children.link(col)
            o = modelos[m].copy()
            col.objects.link(o)
            o.matrix_world = matriz
            if visual == 'confete':
                o.material_slots[0].link = 'OBJECT'
                cor = CORES_CONFETE[k % len(CORES_CONFETE)]
                o.material_slots[0].material = bpy.data.materials.get('confete_' + cor.strip('#')) or mat_confete(cor, 'confete_' + cor.strip('#'))
            centro = caixa_de([o])[0]
            estudio(col, centro, raio, elevacao=0.08 if vista == 'frente' else 0.95, azimute=0.0, folga=1.04, chao=False, orto=True)
            cena.render.filepath = tmp
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(tmp)
            quadros.append(np.array(img.pixels[:], np.float32).reshape(LADO_PECA, LADO_PECA, 4))
            bpy.data.images.remove(img)
            limpar(col)
        tira = np.concatenate(quadros, axis=1)
        caminho = os.path.join(pasta, visual + '.webp')
        img = bpy.data.images.new('pecas_' + visual, tira.shape[1], tira.shape[0], alpha=True)
        img.pixels.foreach_set(tira.ravel())
        img.filepath_raw = caminho
        img.file_format = 'WEBP'
        try:
            img.save(quality=88)
        except TypeError:
            img.save()
        bpy.data.images.remove(img)
        log('peças', os.path.relpath(caminho, RAIZ), f'{os.path.getsize(caminho) / 1024:.0f} KB')
        feitas.append(caminho)
    cena.render.resolution_x, cena.render.resolution_y, cena.cycles.samples = antes
    return feitas


def folha_de_contato(caminhos, destino, colunas=6):
    imgs = []
    for c in caminhos:
        if not os.path.exists(c):
            continue
        im = bpy.data.images.load(c)
        w, h = im.size
        px = np.array(im.pixels[:], np.float32).reshape(h, w, 4)
        imgs.append(px)
    if not imgs:
        return
    t = imgs[0].shape[0]
    linhas = math.ceil(len(imgs) / colunas)
    folha = np.zeros((linhas * t, colunas * t, 4), np.float32)
    fundo = np.array(hex_rgb('#F3E4F2').tolist() + [1.0], np.float32)
    folha[:] = fundo
    for k, px in enumerate(imgs):
        lin, col = divmod(k, colunas)
        y0 = (linhas - 1 - lin) * t
        a = px[..., 3:4]
        folha[y0:y0 + t, col * t:col * t + t, :3] = fundo[:3] * (1 - a) + px[..., :3] * a
    img = bpy.data.images.new('folha', colunas * t, linhas * t)
    img.pixels.foreach_set(folha.ravel())
    img.filepath_raw = destino
    img.file_format = 'PNG'
    img.save()
    log('folha', os.path.relpath(destino, RAIZ))


def folha_de_tiras(caminhos, destino):
    """as tiras das peças uma embaixo da outra, num fundo lilás (pra conferir)"""
    tiras = []
    for c in caminhos:
        im = bpy.data.images.load(c)
        w, h = im.size
        tiras.append(np.array(im.pixels[:], np.float32).reshape(h, w, 4))
        bpy.data.images.remove(im)
    if not tiras:
        return
    w = max(t.shape[1] for t in tiras)
    fundo = np.array(hex_rgb('#3A1748').tolist() + [1.0], np.float32)
    folha = np.zeros((sum(t.shape[0] for t in tiras), w, 4), np.float32)
    folha[:] = fundo
    y = folha.shape[0]
    for t in tiras:
        y -= t.shape[0]
        a = t[..., 3:4]
        folha[y:y + t.shape[0], :t.shape[1], :3] = fundo[:3] * (1 - a) + t[..., :3] * a
    img = bpy.data.images.new('folha_pecas', w, folha.shape[0])
    img.pixels.foreach_set(folha.ravel())
    img.filepath_raw = destino
    img.file_format = 'PNG'
    img.save()
    log('folha', os.path.relpath(destino, RAIZ))


# =============================================================================================
def principal():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COL_MODELOS
    COL_MODELOS = bpy.data.collections.new('modelos')
    bpy.context.scene.collection.children.link(COL_MODELOS)
    preparar_cena()
    MOD = {
        'banana': modelo_banana(), 'morango': modelo_morango(), 'kiwi': modelo_kiwi(), 'manga': modelo_manga(),
        'granola': modelo_granola(), 'pacoca': modelo_pacoca(), 'amendoim': modelo_amendoim(), 'flocos': modelo_flocos(),
        'confete': modelo_confete(), 'coco': modelo_coco(), 'po': modelo_po(), 'creme': modelo_creme(),
    }
    log('modelos prontos:', ', '.join(f'{k}×{len(v)}' for k, v in MOD.items()))
    # os modelos saem da cena: nas fotos só aparecem as cópias de cada uma
    bpy.context.view_layer.layer_collection.children['modelos'].exclude = True

    fotos = []
    if 'ingredientes' in ETAPAS:
        for item in CONFIG.get('itens', []):
            if SO and item['id'] not in SO:
                continue
            foto_ingrediente(item, MOD)
            fotos.append(os.path.join(RAIZ, 'public', 'midia', 'ingredientes', item['id'] + '.webp'))
    if fotos:
        folha_de_contato(fotos, os.path.join(RAIZ, 'blender', 'folha.png'))
    if 'camadas' in ETAPAS:
        folha_de_tiras(sprites_camadas(MOD), os.path.join(RAIZ, 'blender', 'folha-pecas.png'))


principal()
