// 角色网格工具：所有零件由参数曲面生成，合成一个带骨骼权重与表情变形的网格。
import * as THREE from "three";
const cc = new Map();
export const lin = (h) => {
  if (h.isColor) return h;
  let c = cc.get(h);
  if (!c) cc.set(h, (c = new THREE.Color(h)));
  return c;
};
export const mix = (a, b, t) =>
  lin(a)
    .clone()
    .lerp(lin(b), Math.max(0, Math.min(1, t)));
export const dark = (a, k) => lin(a).clone().multiplyScalar(k);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const gs = (x, s) => Math.exp((-x * x) / (2 * s * s));
export const V = (x, y, z) => [x, y, z];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const curve = (tab) => (x) => {
  // 平滑插值表 [[x, ...v]]
  if (x <= tab[0][0]) return tab[0].slice(1);
  const n = tab.length;
  if (x >= tab[n - 1][0]) return tab[n - 1].slice(1);
  let i = 0;
  while (x > tab[i + 1][0]) i++;
  const p0 = tab[Math.max(0, i - 1)],
    p1 = tab[i],
    p2 = tab[i + 1],
    p3 = tab[Math.min(n - 1, i + 2)],
    h = p2[0] - p1[0],
    t = (x - p1[0]) / h,
    r = [];
  for (let k = 1; k < p1.length; k++) {
    const m1 = p2[0] === p0[0] ? 0 : ((p2[k] - p0[k]) / (p2[0] - p0[0])) * h,
      m2 = p3[0] === p1[0] ? 0 : ((p3[k] - p1[k]) / (p3[0] - p1[0])) * h,
      t2 = t * t,
      t3 = t2 * t;
    r.push(
      (2 * t3 - 3 * t2 + 1) * p1[k] +
        (t3 - 2 * t2 + t) * m1 +
        (-2 * t3 + 3 * t2) * p2[k] +
        (t3 - t2) * m2,
    );
  }
  return r;
};
export const KIND = {
  plain: 0,
  skin: 1,
  cloth: 2,
  hair: 3,
  denim: 4,
  knit: 5,
  plaid: 6,
  eye: 7,
  lamp: 8,
};
/** 细节：远处的人物用简化网格，走近了才换成精细的 */
let DET = 1;
export const setDetail = (k) => {
  DET = k;
};
export const MORPHS = ["open", "smile", "frown", "round"];
export class Skin {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.mat = [];
    this.si = [];
    this.sw = [];
    this.ix = [];
    this.mor = [];
    this.w = 4;
    this.m = [0.8, 0];
    this.n = 0;
  }
  /** 设置随后零件的材质：粗糙度与种类 */
  as(kind, rough) {
    this.m = [
      rough ??
        {
          skin: 0.52,
          cloth: 0.92,
          hair: 0.62,
          denim: 0.95,
          knit: 1,
          plaid: 0.92,
          plain: 0.6,
          eye: 0.08,
          lamp: 0.5,
        }[kind],
      KIND[kind],
    ];
    return this;
  }
  /** 参数曲面：f(u,v,i,j) → [x,y,z,color,weights?] ；o: wrap 首尾相接, about 法线参考中心 */
  grid(nu, nv, f, o = {}) {
    if (o.wrap && nu > 17) nu = Math.round(nu * 0.8);
    if (DET < 1 && !o.raw) {
      // 简化网格：列数直接减；按行查表的零件保留首尾几行，中间隔行取
      if (f.length < 3) {
        nu = Math.max(Math.min(nu, 5), Math.round(nu * DET));
        nv = Math.max(Math.min(nv, 3), Math.round(nv * DET));
      } else {
        nu = Math.max(Math.min(nu, 7), Math.round(nu * Math.max(DET, 0.42)));
        if (nv > 11) {
          const R = [],
            N0 = nv,
            g0 = f;
          for (let j = 0; j <= N0; j++) if (j < 3 || j > N0 - 3 || j % 2 === 0) R.push(j);
          nv = R.length - 1;
          f = (u, v, i, j) => g0(u, R[j] / N0, i, R[j]);
        }
      }
    }
    const P = [],
      C = [],
      W = [],
      base = this.n,
      cu = o.wrap ? nu : nu + 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < cu; i++) {
        const r = f(i / nu, j / nv, i, j);
        P.push([r[0], r[1], r[2]]);
        C.push(lin(r[3]));
        W.push(r[4] ?? this.w);
      }
    const tri = [];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * cu + i,
          b = j * cu + ((i + 1) % cu),
          c = a + cu,
          d = b + cu;
        tri.push([a, b, d], [a, d, c]);
      }
    const ctr = o.about || P.reduce((s, p) => add(s, p, 1 / P.length), [0, 0, 0]);
    const fn = tri.map((t) => cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])));
    let vol = 0;
    tri.forEach((t, k) => {
      vol += dot(fn[k], sub(P[t[0]], ctr));
    });
    const sg = (vol < 0 ? -1 : 1) * (o.flip ? -1 : 1);
    const N = P.map(() => [0, 0, 0]);
    tri.forEach((t, k) => {
      for (const v of t) {
        N[v][0] += fn[k][0] * sg;
        N[v][1] += fn[k][1] * sg;
        N[v][2] += fn[k][2] * sg;
      }
    });
    const weld = new Map();
    if (!o.sharp)
      P.forEach((p, i) => {
        const k = `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;
        const e = weld.get(k);
        if (e) {
          e.n = add(e.n, N[i]);
          e.l.push(i);
        } else weld.set(k, { n: N[i], l: [i] });
      });
    for (const e of weld.values()) if (e.l.length > 1) for (const i of e.l) N[i] = e.n;
    P.forEach((p, i) => {
      const nn = Math.hypot(...N[i]) > 1e-12 ? norm(N[i]) : norm(sub(p, ctr));
      this.pos.push(...p);
      this.nor.push(...nn);
      this.col.push(C[i].r, C[i].g, C[i].b);
      this.mat.push(...this.m);
      this.#wgt(W[i]);
    });
    for (const t of tri) {
      const [i1, i2] = sg > 0 ? [t[1], t[2]] : [t[2], t[1]];
      this.ix.push(base + t[0], base + i1, base + i2);
    }
    if (o.morph)
      for (const [name, g] of Object.entries(o.morph)) {
        const d = [];
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i < cu; i++) {
            const q = g(i / nu, j / nv, i, j),
              p = P[j * cu + i];
            d.push(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          }
        this.mor.push([MORPHS.indexOf(name), base, d]);
      }
    this.n += P.length;
    return this;
  }
  #wgt(w) {
    const a = typeof w === "number" ? [[w, 1]] : w.filter((q) => q[1] > 0.001).slice(0, 4);
    let s = 0;
    for (const q of a) s += q[1];
    for (let k = 0; k < 4; k++) {
      this.si.push(a[k]?.[0] ?? 0);
      this.sw.push((a[k]?.[1] ?? 0) / s);
    }
  }
  /** 椭球；p<1 更方 */
  ball(c, r, color, o = {}) {
    const R = o.basis || [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      nu = Math.max(5, Math.round((o.nu || 12) * 0.84)),
      nv = Math.max(4, Math.round((o.nv || 8) * 0.82)),
      e = o.p || 1,
      pw = (x) => Math.sign(x) * Math.abs(x) ** e;
    return this.grid(
      nu,
      nv,
      (u, v) => {
        const a = u * Math.PI * 2,
          b = (v - 0.5) * Math.PI;
        const x = r[0] * pw(Math.cos(b)) * pw(Math.sin(a)),
          y = r[1] * pw(Math.sin(b)),
          z = r[2] * pw(Math.cos(b)) * pw(Math.cos(a));
        const k = o.bump ? 1 + o.bump(a, b) : 1;
        return [
          c[0] + (R[0][0] * x + R[1][0] * y + R[2][0] * z) * k,
          c[1] + (R[0][1] * x + R[1][1] * y + R[2][1] * z) * k,
          c[2] + (R[0][2] * x + R[1][2] * y + R[2][2] * z) * k,
          typeof color === "function" ? color(a, b) : color,
          o.w,
        ];
      },
      { wrap: true, about: c },
    );
  }
  /** 沿路径的管：pts [[x,y,z]]，w/h(t) 半宽与半厚，up(p,t) 厚度方向 */
  tube(pts, w, h, color, o = {}) {
    const q0_ = DET < 1 ? Math.max(0.5, DET) : 1,
      n = Math.max(3, Math.round((o.n || pts.length * 3) * 0.7 * q0_)),
      nu = Math.max(DET < 1 ? 4 : 5, Math.round((o.nu || 8) * 0.8 * q0_)),
      tab = pts.map((p, i) => [i / (pts.length - 1), ...p]),
      cv = curve(tab);
    const fr = [];
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        p = cv(t),
        q0 = cv(Math.max(0, t - 0.02)),
        q1 = cv(Math.min(1, t + 0.02)),
        T = norm(sub(q1, q0));
      let U = o.up ? o.up(p, t) : [0, 0, 1];
      U = norm(add(U, T, -dot(U, T)));
      if (!isFinite(U[0]) || Math.hypot(...U) < 0.5) U = [1, 0, 0];
      fr.push({ p, U, B: cross(T, U), t });
    }
    const H = h || w;
    return this.grid(
      nu,
      n,
      (u, v, i, j) => {
        const f = fr[j],
          a = u * Math.PI * 2,
          ww = w(f.t),
          hh = H(f.t);
        const q = add(add(f.p, f.B, Math.sin(a) * ww), f.U, Math.cos(a) * hh);
        return [
          ...q,
          typeof color === "function" ? color(f.t, a) : color,
          typeof o.w === "function" ? o.w(q, f.t) : o.w,
        ];
      },
      { wrap: true, about: o.about, raw: true },
    );
  }
  geometry() {
    const g = new THREE.BufferGeometry(),
      F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute("position", F(this.pos, 3));
    g.setAttribute("normal", F(this.nor, 3));
    g.setAttribute("color", F(this.col, 3));
    g.setAttribute("aMat", F(this.mat, 2));
    g.setAttribute("aRest", F(this.pos, 3));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute("skinWeight", F(this.sw, 4));
    g.setIndex(this.ix);
    g.morphTargetsRelative = true;
    g.morphAttributes.position = MORPHS.map((_, k) => {
      const a = new Float32Array(this.pos.length);
      for (const [m, b, d] of this.mor) if (m === k) a.set(d, b * 3);
      return new THREE.BufferAttribute(a, 3);
    });
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 60);
    return g;
  }
}
