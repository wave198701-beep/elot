// 骨架：20 多根骨骼，手脚用两段式反向运动学求解，手能准确落在键盘、杯子和文件夹上。
import * as THREE from "three";
export const B = {
  hips: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  uaL: 5,
  faL: 6,
  haL: 7,
  uaR: 8,
  faR: 9,
  haR: 10,
  thL: 11,
  shL: 12,
  ftL: 13,
  thR: 14,
  shR: 15,
  ftR: 16,
  eyL: 17,
  eyR: 18,
  liL: 19,
  liR: 20,
  brL: 21,
  brR: 22,
  tail: 23,
};
export const NB = 24;
export const HEAD_C = [0, 1.205, 0],
  EYE = { x: 0.088, y: 1.194, z: 0.137, r: 0.064 };
export const D0 = (s) => [s * 0.5, -0.8660254, 0];
export const LEN = { ua: 0.185, fa: 0.175, th: 0.265, sh: 0.25 };
export function joints(k) {
  // 静止姿态的关节位置；k 肩宽
  const J = [];
  J[0] = [0, 0.6, 0];
  J[1] = [0, 0.7, 0];
  J[2] = [0, 0.8, 0];
  J[3] = [0, 0.945, 0];
  J[4] = [0, 0.985, 0];
  for (const [i, s] of [
    [5, 1],
    [8, -1],
  ]) {
    const d = D0(s),
      S = [s * k, 0.888, 0];
    J[i] = S;
    J[i + 1] = S.map((v, q) => v + d[q] * LEN.ua);
    J[i + 2] = S.map((v, q) => v + d[q] * (LEN.ua + LEN.fa));
  }
  for (const [i, s] of [
    [11, 1],
    [14, -1],
  ]) {
    J[i] = [s * 0.072, 0.585, 0];
    J[i + 1] = [s * 0.072, 0.32, 0];
    J[i + 2] = [s * 0.072, 0.07, 0];
  }
  J[17] = J[19] = [EYE.x, EYE.y, EYE.z];
  J[18] = J[20] = [-EYE.x, EYE.y, EYE.z];
  J[21] = [0.09, 1.272, 0.178];
  J[22] = [-0.09, 1.272, 0.178];
  J[23] = [0, 1.28, -0.2];
  return J;
}
// 姿态参数
export const K = {
  hx: 0,
  hy: 1,
  hz: 2,
  lean: 3,
  twist: 4,
  roll: 5,
  nod: 6,
  turn: 7,
  tilt: 8,
  lx: 9,
  ly: 10,
  lz: 11,
  rx: 12,
  ry: 13,
  rz: 14,
  lpx: 15,
  lpy: 16,
  lpz: 17,
  rpx: 18,
  rpy: 19,
  rpz: 20,
  ltw: 21,
  rtw: 22,
  lwr: 23,
  rwr: 24,
  flx: 25,
  fly: 26,
  flz: 27,
  frx: 28,
  fry: 29,
  frz: 30,
  flp: 31,
  frp: 32,
  toe: 33,
  hroll: 34,
  shrug: 35,
  knee: 36,
};
export const NK = 37;
const M3 = () => new Float64Array(9);
const rx = (o, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    o.set([1, 0, 0, 0, c, -s, 0, s, c]);
    return o;
  },
  ry = (o, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    o.set([c, 0, s, 0, 1, 0, -s, 0, c]);
    return o;
  },
  rz = (o, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    o.set([c, -s, 0, s, c, 0, 0, 0, 1]);
    return o;
  };
const mul = (o, a, b) => {
  const r = T9;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  o.set(r);
  return o;
};
const T9 = M3(),
  A = M3(),
  Q = M3(),
  Z = M3();
const app = (m, x, y, z, o, px = 0, py = 0, pz = 0) => {
  o[0] = m[0] * x + m[1] * y + m[2] * z + px;
  o[1] = m[3] * x + m[4] * y + m[5] * z + py;
  o[2] = m[6] * x + m[7] * y + m[8] * z + pz;
  return o;
};
const v3 = () => new Float64Array(3);
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  a[0] /= l;
  a[1] /= l;
  a[2] /= l;
  return a;
};
/** 由方向 d 与弯折方向 p 建立正交基，并乘以静止基的逆 */
function aim(o, d, p, d0, p0) {
  const t = d[0] * p[0] + d[1] * p[1] + d[2] * p[2];
  let px = p[0] - d[0] * t,
    py = p[1] - d[1] * t,
    pz = p[2] - d[2] * t;
  const l = Math.hypot(px, py, pz) || 1;
  px /= l;
  py /= l;
  pz /= l;
  const cx = d[1] * pz - d[2] * py,
    cy = d[2] * px - d[0] * pz,
    cz = d[0] * py - d[1] * px;
  const ex = d0[1] * p0[2] - d0[2] * p0[1],
    ey = d0[2] * p0[0] - d0[0] * p0[2],
    ez = d0[0] * p0[1] - d0[1] * p0[0];
  const a = [d[0], px, cx, d[1], py, cy, d[2], pz, cz],
    b = [d0, p0, [ex, ey, ez]];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      o[i * 3 + j] = a[i * 3] * b[0][j] + a[i * 3 + 1] * b[1][j] + a[i * 3 + 2] * b[2][j];
  return o;
}
export class Rig {
  constructor(shoulder, height) {
    this.k = shoulder;
    this.h = height;
    this.J = joints(shoulder);
    this.R = Array.from({ length: NB }, M3);
    this.P = Array.from({ length: NB }, v3);
    this.q = new Float32Array(NK);
    this.lookX = 0;
    this.lookY = 0;
    this.blink = 0;
    this.browY = 0;
    this.browA = 0;
    this.tail = [0, 0];
    this.tv = [0, 0];
    this.data = new Float32Array(NB * 16 + 16 * 40);
    this.bones = [];
    this.first = true;
    this.pole = [v3(), v3()];
    this.el = v3();
    this.dir = v3();
    this.dir2 = v3();
    this.tmp = v3();
  }
  skeleton() {
    // 自行计算矩阵，绕过逐级骨骼更新
    const bs = Array.from({ length: NB }, () => new THREE.Bone());
    const sk = new THREE.Skeleton(
      bs,
      bs.map(() => new THREE.Matrix4()),
    );
    sk.update = () => {
      if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
    };
    this.sk = sk;
    return sk;
  }
  /** x,y,z,yaw：世界位置；t,dt：时间 */
  solve(x, y, z, yaw, dt) {
    const q = this.q,
      { R, P } = this,
      k = K;
    const hx = q[k.hx],
      hy = q[k.hy],
      hz = q[k.hz];
    mul(R[0], ry(A, q[k.twist] * -0.25), rx(Q, q[k.lean] * 0.25));
    mul(R[0], R[0], rz(Z, q[k.hroll]));
    P[0][0] = hx;
    P[0][1] = hy;
    P[0][2] = hz;
    app(R[0], 0, 0.1, 0, P[1], hx, hy, hz);
    mul(R[1], R[0], rx(A, q[k.lean] * 0.4));
    mul(R[1], R[1], ry(A, q[k.twist] * 0.6));
    app(R[1], 0, 0.1, 0, P[2], ...P[1]);
    mul(R[2], R[1], rx(A, q[k.lean] * 0.35));
    mul(R[2], R[2], ry(A, q[k.twist] * 0.65));
    mul(R[2], R[2], rz(A, q[k.roll] - q[k.hroll]));
    app(R[2], 0, 0.145, 0, P[3], ...P[2]);
    mul(R[4], ry(A, q[k.turn] + q[k.twist] * 0.7), rx(Q, q[k.nod]));
    mul(R[4], R[4], rz(Z, q[k.tilt]));
    for (let i = 0; i < 9; i++) R[3][i] = R[2][i] * 0.6 + R[4][i] * 0.4;
    app(R[3], 0, 0.04, 0, P[4], ...P[3]);
    for (let e = 0; e < 2; e++) {
      // 手臂
      const s = e ? -1 : 1,
        b = e ? 8 : 5,
        o = e ? 3 : 0,
        S = app(R[2], s * this.k, 0.088 + q[k.shrug], 0, P[b], ...P[2]);
      const tx = q[k.lx + o],
        ty = q[k.ly + o],
        tz = q[k.lz + o];
      const d = this.dir;
      d[0] = tx - S[0];
      d[1] = ty - S[1];
      d[2] = tz - S[2];
      let L = Math.hypot(d[0], d[1], d[2]);
      const mx = LEN.ua + LEN.fa - 0.004;
      if (L > mx) {
        d[0] *= mx / L;
        d[1] *= mx / L;
        d[2] *= mx / L;
        L = mx;
      }
      L = Math.max(L, 0.05);
      const n = this.dir2;
      n[0] = d[0] / L;
      n[1] = d[1] / L;
      n[2] = d[2] / L;
      const ph = this.pole[e];
      ph[0] = q[k.lpx + o];
      ph[1] = q[k.lpy + o];
      ph[2] = q[k.lpz + o];
      const t = ph[0] * n[0] + ph[1] * n[1] + ph[2] * n[2];
      ph[0] -= n[0] * t;
      ph[1] -= n[1] * t;
      ph[2] -= n[2] * t;
      nrm(ph);
      const c = (LEN.ua ** 2 + L * L - LEN.fa ** 2) / (2 * L),
        h = Math.sqrt(Math.max(0, LEN.ua ** 2 - c * c)),
        E = P[b + 1],
        H = P[b + 2];
      for (let i = 0; i < 3; i++) {
        E[i] = S[i] + n[i] * c + ph[i] * h;
        H[i] = S[i] + d[i];
      }
      const d0 = D0(s),
        p0 = [0, 0, -1],
        u = this.tmp;
      for (let i = 0; i < 3; i++) u[i] = E[i] - S[i];
      nrm(u);
      aim(R[b], u, ph, d0, p0);
      for (let i = 0; i < 3; i++) u[i] = H[i] - E[i];
      nrm(u);
      aim(R[b + 1], u, ph, d0, p0);
      const tw = q[k.ltw + e] * s,
        wr = q[k.lwr + e];
      const tb = (o, a) => {
        const c1 = Math.cos(a),
          s1 = Math.sin(a),
          x1 = d0[0],
          y1 = d0[1],
          z1 = d0[2],
          v = 1 - c1;
        o.set([
          c1 + x1 * x1 * v,
          x1 * y1 * v - z1 * s1,
          x1 * z1 * v + y1 * s1,
          y1 * x1 * v + z1 * s1,
          c1 + y1 * y1 * v,
          y1 * z1 * v - x1 * s1,
          z1 * x1 * v - y1 * s1,
          z1 * y1 * v + x1 * s1,
          c1 + z1 * z1 * v,
        ]);
        return o;
      };
      mul(R[b + 2], R[b + 1], tb(A, tw));
      mul(R[b + 2], R[b + 2], rz(Q, s * wr));
      mul(R[b + 1], R[b + 1], tb(A, tw * 0.45));
    }
    for (let e = 0; e < 2; e++) {
      // 腿
      const s = e ? -1 : 1,
        b = e ? 14 : 11,
        o = e ? 3 : 0,
        S = app(R[0], s * 0.072, -0.015, 0, P[b], ...P[0]);
      const d = this.dir;
      d[0] = q[k.flx + o] - S[0];
      d[1] = q[k.fly + o] - S[1];
      d[2] = q[k.flz + o] - S[2];
      let L = Math.hypot(d[0], d[1], d[2]);
      const mx = LEN.th + LEN.sh - 0.002;
      if (L > mx) {
        d[0] *= mx / L;
        d[1] *= mx / L;
        d[2] *= mx / L;
        L = mx;
      }
      const n = this.dir2;
      n[0] = d[0] / L;
      n[1] = d[1] / L;
      n[2] = d[2] / L;
      const ph = this.pole[e];
      ph[0] = s * (0.05 + q[k.knee]);
      ph[1] = 0.25;
      ph[2] = 1;
      const t = ph[0] * n[0] + ph[1] * n[1] + ph[2] * n[2];
      ph[0] -= n[0] * t;
      ph[1] -= n[1] * t;
      ph[2] -= n[2] * t;
      nrm(ph);
      const c = (LEN.th ** 2 + L * L - LEN.sh ** 2) / (2 * L),
        h = Math.sqrt(Math.max(0, LEN.th ** 2 - c * c)),
        E = P[b + 1],
        H = P[b + 2];
      for (let i = 0; i < 3; i++) {
        E[i] = S[i] + n[i] * c + ph[i] * h;
        H[i] = S[i] + d[i];
      }
      const d0 = [0, -1, 0],
        p0 = [0, 0, 1],
        u = this.tmp;
      for (let i = 0; i < 3; i++) u[i] = E[i] - S[i];
      nrm(u);
      aim(R[b], u, ph, d0, p0);
      for (let i = 0; i < 3; i++) u[i] = H[i] - E[i];
      nrm(u);
      aim(R[b + 1], u, ph, d0, p0);
      mul(R[b + 2], ry(A, s * q[k.toe]), rx(Q, q[k.flp + e]));
    }
    const J = this.J,
      hc = J[4],
      at = (i, dy = 0) =>
        app(R[4], J[i][0] - hc[0], J[i][1] - hc[1] + dy, J[i][2] - hc[2], P[i], ...P[4]);
    for (let e = 0; e < 2; e++) {
      at(17 + e);
      mul(R[17 + e], R[4], ry(A, this.lookX));
      mul(R[17 + e], R[17 + e], rx(A, this.lookY));
      at(19 + e);
      mul(R[19 + e], R[4], rx(A, this.blink * 0.98 + this.lookY * 0.55));
      at(21 + e, this.browY);
      mul(R[21 + e], R[4], rz(A, (e ? -1 : 1) * this.browA));
    }
    {
      // 马尾轻摆
      const a = Math.min(0.05, dt),
        f = this.pf || [x, z, yaw];
      const vx = (x - f[0]) / Math.max(1e-3, dt),
        vz = (z - f[1]) / Math.max(1e-3, dt);
      this.pf = [x, z, yaw];
      const fwd = Math.max(-2, Math.min(2, vx * Math.sin(yaw) + vz * Math.cos(yaw)));
      const gx =
          fwd * 0.16 +
          Math.sin((this.ph = (this.ph || 0) + a * (2 + Math.abs(fwd) * 5))) *
            0.05 *
            (0.3 + Math.abs(fwd)),
        gz = Math.cos(this.ph * 0.5) * 0.09 * Math.min(1, Math.abs(fwd));
      this.tail[0] += (gx - this.tail[0]) * Math.min(1, a * 7);
      this.tail[1] += (gz - this.tail[1]) * Math.min(1, a * 7);
      at(23);
      mul(R[23], R[4], rx(A, this.tail[0] - q[k.nod] * 0.6));
      mul(R[23], R[23], rz(A, this.tail[1]));
    }
    // 写入世界矩阵（含身高缩放）× 静止逆矩阵
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      h = this.h,
      D = this.sk.boneMatrices;
    for (let i = 0; i < NB; i++) {
      const r = R[i],
        p = P[i],
        j = J[i];
      const m = [
        cy * r[0] + sy * r[6],
        cy * r[1] + sy * r[7],
        cy * r[2] + sy * r[8],
        r[3],
        r[4],
        r[5],
        -sy * r[0] + cy * r[6],
        -sy * r[1] + cy * r[7],
        -sy * r[2] + cy * r[8],
      ];
      const px = (cy * p[0] + sy * p[2]) * h + x,
        py = p[1] * h + y,
        pz = (-sy * p[0] + cy * p[2]) * h + z,
        o = i * 16;
      D[o] = m[0] * h;
      D[o + 1] = m[3] * h;
      D[o + 2] = m[6] * h;
      D[o + 3] = 0;
      D[o + 4] = m[1] * h;
      D[o + 5] = m[4] * h;
      D[o + 6] = m[7] * h;
      D[o + 7] = 0;
      D[o + 8] = m[2] * h;
      D[o + 9] = m[5] * h;
      D[o + 10] = m[8] * h;
      D[o + 11] = 0;
      D[o + 12] = px - (m[0] * j[0] + m[1] * j[1] + m[2] * j[2]) * h;
      D[o + 13] = py - (m[3] * j[0] + m[4] * j[1] + m[5] * j[2]) * h;
      D[o + 14] = pz - (m[6] * j[0] + m[7] * j[1] + m[8] * j[2]) * h;
      D[o + 15] = 1;
    }
  }
  /** 取某骨骼的世界矩阵（用于手持物），local 为骨骼静止位置处的偏移 */
  matrix(i, out) {
    const D = this.sk.boneMatrices,
      o = i * 16;
    return out.fromArray(D, o);
  }
}
