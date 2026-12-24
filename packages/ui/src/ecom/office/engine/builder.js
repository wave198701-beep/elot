// 合批几何体：把大量静态零件写进同一个网格（顶点色 + 夜间发光强度）。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
const cache = new Map();
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _c = new THREE.Color(),
  _v = new THREE.Vector3(),
  _n = new THREE.Vector3(),
  _nm = new THREE.Matrix3();
const get = (k, f) => {
  let g = cache.get(k);
  if (!g) {
    g = f();
    g.deleteAttribute("uv");
    g = mergeVertices(g, 1e-5);
    cache.set(k, g); /* 共用顶点，显卡少算几倍 */
  }
  return g;
};
export class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.glow = [];
    this.ix = [];
    this.stack = [new THREE.Matrix4()];
  }
  get m() {
    return this.stack[this.stack.length - 1];
  }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(s, s, s));
    this.stack.push(this.m.clone().multiply(_m));
    return this;
  }
  pop() {
    this.stack.pop();
    return this;
  }
  geo(g, x, y, z, sx, sy, sz, color, o = {}) {
    _m.compose(
      _p.set(x, y, z),
      _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || "YXZ")),
      _s.set(sx, sy, sz),
    );
    const M = this.m.clone().multiply(_m);
    _nm.getNormalMatrix(M);
    _c.set(color);
    const P = g.attributes.position,
      N = g.attributes.normal,
      gl = o.glow || 0,
      base = this.pos.length / 3,
      I = g.index;
    for (let i = 0, n = I ? I.count : P.count; i < n; i++) this.ix.push(base + (I ? I.getX(i) : i));
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(M);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(_c.r, _c.g, _c.b);
      this.glow.push(gl);
    }
    return this;
  }
  /** 盒子：y 为底面高度 */
  box(x, y, z, w, h, d, color, o = {}) {
    const r = o.r || 0;
    if (r < 0.004)
      return this.geo(
        get("box", () => new THREE.BoxGeometry(1, 1, 1)),
        x,
        y + h / 2,
        z,
        w,
        h,
        d,
        color,
        o,
      );
    const k = `rb${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${r},${o.seg || 0}`;
    return this.geo(
      get(
        k,
        () =>
          new RoundedBoxGeometry(
            w,
            h,
            d,
            o.seg || (r > 0.03 && Math.max(w, h, d) > 0.45 ? 2 : 1),
            r,
          ),
      ),
      x,
      y + h / 2,
      z,
      1,
      1,
      1,
      color,
      o,
    );
  }
  cyl(x, y, z, rt, rb, h, color, o = {}) {
    const seg = o.seg || 14,
      k = `cy${(rt / Math.max(rb, 1e-3)).toFixed(2)},${seg},${o.open ? 1 : 0}`;
    const R = Math.max(rb, 1e-3);
    return this.geo(
      get(k, () => new THREE.CylinderGeometry(rt / R, 1, 1, seg, 1, !!o.open)),
      x,
      y + (o.center ? 0 : h / 2),
      z,
      R,
      h,
      R,
      color,
      o,
    );
  }
  ball(x, y, z, r, color, o = {}) {
    const d = o.det ?? 1;
    const g = o.smooth
      ? get(
          "sp" + (o.seg || 12),
          () => new THREE.SphereGeometry(1, o.seg || 12, Math.round((o.seg || 12) * 0.7)),
        )
      : get("ico" + d, () => new THREE.IcosahedronGeometry(1, d));
    return this.geo(g, x, y, z, r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1), color, o);
  }
  torus(x, y, z, R, r, color, o = {}) {
    return this.geo(
      get(
        `to${(r / R).toFixed(3)},${o.arc || 6.2832}`,
        () => new THREE.TorusGeometry(1, r / R, o.ts || 8, o.seg || 24, o.arc || Math.PI * 2),
      ),
      x,
      y,
      z,
      R,
      R,
      R,
      color,
      o,
    );
  }
  build(mat, { cast = true, receive = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aGlow", new THREE.Float32BufferAttribute(this.glow, 1));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  geometry() {
    const m = this.build(null);
    return m.geometry;
  }
}
