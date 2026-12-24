// 大楼和周围的景色：共用的露台、招牌，以及科技大楼。其余几种在 site-*.js。
import * as THREE from "three";
import { Builder } from "./builder.js";
import { U, inject } from "./env.js";
import { floorTexture, tex } from "./textures.js";
import { makeRng } from "./rng.js";
import { B, sign, screenCanvas, markCanvas, dots } from "./brand.js";
export const UB = { value: new THREE.Color("#19C3FF") },
  UBeat = { value: 0 },
  Beat = UBeat; // 品牌色；放歌时跟着节奏跳
export const GL = {};
const PI = Math.PI,
  RAW = "\n#include <colorspace_fragment>\n}",
  END = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  H21 =
    "float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }\n",
  VN =
    H21 +
    "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }\n";
Object.assign(GL, { RAW, END, H21, VN });
export const addM = (o) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    ...o,
  });
export const V0 =
  "varying vec2 vU; varying vec3 vP; void main(){ vU = uv; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }";
export class Site {
  constructor(scene, sh) {
    this.scene = scene;
    this.sh = sh;
    this.g = new THREE.Group();
    scene.add(this.g);
    this.own = [];
    this.anim = [];
    this.r = makeRng(11);
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();
    this.vm = this.keep(
      inject(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), {
        glow: true,
      }),
    );
  }
  keep(...a) {
    this.own.push(...a);
    return a[0];
  }
  mesh(geo, mat, x = 0, y = 0, z = 0, to = this.g) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    to.add(m);
    this.keep(geo, mat);
    return m;
  }
  build(b, to = this.g, o = { cast: false, receive: false }) {
    const m = b.build(this.vm, o);
    m.matrixAutoUpdate = true;
    to.add(m);
    this.keep(m.geometry);
    return m;
  }
  inst(geo, mat, n, f, to = this.g) {
    const m = new THREE.InstancedMesh(geo, mat, n),
      o = this.o;
    for (let i = 0; i < n; i++) {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      f(o, i, m);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.frustumCulled = false;
    to.add(m);
    this.keep(geo, mat);
    return m;
  }
  /** 露台：地面、栏杆、发光边和门口地垫；规模或品牌变了就重做 */
  terrace(plan, o = {}) {
    const { w, d } = plan,
      W = w + 5.2,
      E = d + 6.4,
      z0 = 0.9,
      D = this.top,
      b = new Builder(),
      g = new Builder(),
      col = B.look.color,
      t = floorTexture(o.deck || "slab"),
      s = t.userData.size * 0.8,
      pl = o.round ? new THREE.CircleGeometry(o.round, 72) : new THREE.PlaneGeometry(W, E);
    pl.rotateX(-PI / 2);
    const uv = pl.attributes.uv,
      p = pl.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
    const deck = new THREE.Mesh(
      pl,
      inject(new THREE.MeshStandardMaterial({ map: t, roughness: o.rough ?? 0.6 }), {}),
    );
    deck.position.set(0, -0.03, z0);
    deck.receiveShadow = true;
    D.add(deck);
    this.per.push(pl, deck.material);
    if (!o.round) b.box(0, -0.22, z0, W + 0.12, 0.185, E + 0.12, o.edge || "#1A2530");
    const rail = (cx, cz, len, ry) => {
      b.push(cx, 0, cz, ry);
      g.push(cx, 0, cz, ry);
      g.box(0, 0.08, 0, len, 0.68, 0.015, "#fff");
      b.box(0, -0.04, 0, len, 0.13, 0.14, o.base || "#223040", { r: 0.01 });
      b.box(0, 0.09, 0, len, 0.018, 0.05, col, { glow: o.glow ?? 2 });
      b.box(0, 0.76, 0, len, 0.035, 0.05, o.steel || "#0E151D", { r: 0.01 });
      b.pop();
      g.pop();
    };
    if (!o.round) {
      rail(0, z0 + E / 2 - 0.08, W, 0);
      rail(0, z0 - E / 2 + 0.08, W, 0);
      rail(-W / 2 + 0.08, z0, E, PI / 2);
      rail(W / 2 - 0.08, z0, E, PI / 2);
    } else {
      const n = 28,
        L = 2 * o.round * Math.sin(PI / n) * 1.005;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * PI * 2;
        rail(
          Math.sin(a) * (o.round - 0.12) * Math.cos(PI / n),
          z0 + Math.cos(a) * (o.round - 0.12) * Math.cos(PI / n),
          L,
          a,
        );
      }
    }
    const xd = (plan.door[0] + plan.door[1]) / 2;
    b.box(xd, -0.012, d / 2 + 0.75, 1.2, 0.012, 0.6, o.mat || "#101B29", { r: 0.005 });
    for (const s2 of [-1, 1])
      b.box(xd + s2 * 0.75, -0.02, d / 2 + 1.5, 0.05, 0.012, 2.2, col, { glow: o.glow ?? 2 });
    o.more?.(b, g, { W, E, z0, xd, w, d });
    const m = b.build(this.vm),
      q = g.build(this.sh.glass, { cast: false, receive: false });
    q.renderOrder = 4;
    D.add(m, q);
    this.per.push(m.geometry, q.geometry);
    return { W, E, z0, xd };
  }
  /** 楼顶招牌：立在后墙外面，正对镜头 */
  roofSign(plan, o = {}) {
    const g = sign(plan.w * (o.wide || 0.86), o.h || 1.7, o.kind || "led"),
      b = new Builder(),
      { w: W, h: H } = g.userData,
      z = -plan.d / 2 - (o.back || 1.15),
      y = o.y || 2.75;
    g.position.set(o.x || 0, y + H / 2, z);
    this.top.add(g);
    this.per.push(...g.userData.own);
    const st = o.steel || "#141C25",
      n = Math.max(2, Math.round(W / 1.6));
    for (let i = 0; i <= n; i++) {
      const x = (o.x || 0) - W / 2 + (W * i) / n;
      b.box(x, 0, z - 0.28, 0.045, y + H * 0.8, 0.045, st);
      b.box(x, y + 0.02, z - 0.55, 0.03, 0.03, 0.6, st);
      if (i < n)
        b.box(x + W / n / 2, y + H * 0.36, z - 0.28, 0.025, (W / n) * 1.02, 0.025, st, {
          rz: PI / 2 - 0.35,
          center: 1,
        });
    }
    if (o.board) b.box(o.x || 0, y - 0.12, z - 0.1, W + 0.45, H + 0.24, 0.08, o.board, { r: 0.03 });
    for (const q of [0.12, 0.72]) b.box(o.x || 0, y + H * q, z - 0.25, W + 0.1, 0.045, 0.045, st);
    const m = b.build(this.vm, { cast: false, receive: false });
    this.top.add(m);
    this.per.push(m.geometry);
    this.sign = g;
    return g;
  }
  setPlan(plan) {
    this.plan = plan;
    if (this.top) {
      this.g.remove(this.top);
      for (const q of this.per) q.dispose?.();
    }
    this.top = new THREE.Group();
    this.g.add(this.top);
    this.per = [];
    this.live = [];
    UB.value.set(B.look.color);
    this.dress(plan);
  }
  update(t, dt) {
    if (this.sign && this.sign.userData.kind === "neon") {
      const f = Math.sin(t * 37) * Math.sin(t * 5.3) > 0.93 ? 0.35 : 1;
      this.sign.userData.face.material.color.setScalar(f);
      this.sign.userData.gm.opacity = f * (0.8 + 0.12 * Math.sin(t * 2) + UBeat.value * 0.2);
    } else if (this.sign)
      this.sign.userData.gm.opacity =
        this.sign.userData.kind === "solid"
          ? 0
          : 0.78 + 0.18 * Math.sin(t * 1.4) + UBeat.value * 0.2;
    for (const f of this.anim) f(t, dt);
    for (const f of this.live) f(t, dt);
  }
  dispose() {
    this.scene.remove(this.g);
    for (const q of [...this.own, ...(this.per || [])]) q.dispose?.();
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return {
      pos: new THREE.Vector3(k * 1.15, 3.6, k * 2.05),
      target: new THREE.Vector3(0, 0.6, 0),
    };
  }
}
/** 夜里的玻璃楼：窗格、亮灯、楼层线、角上的光带 */
export const facade = (o = {}) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime,
      brand: UB,
      beat: UBeat,
      night: U.uNight,
      sky: U.uSky,
      fogC: U.uHor,
      sun: U.uSun,
      sunC: U.uSunCol,
      amb: U.uAmb,
      near: { value: o.near ? 1 : 0 },
    },
    vertexShader: `varying vec3 vP, vN, vC; varying float vF, vT; flat varying float vS; void main(){ vec3 p = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vP = p; vN = normal; vC = instanceColor; vS = floor(instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7); vT = instanceMatrix[3].y + instanceMatrix[1].y - p.y; vec4 v = viewMatrix * vec4(p, 1.0); vF = smoothstep(70.0, 330.0, -v.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 vP, vN, vC; varying float vF, vT; flat varying float vS; uniform vec3 brand, sky, fogC, sun, sunC, amb; uniform float uTime, night, near, beat;\n${H21}void main(){ vec3 c; if (abs(vN.y) > 0.5) c = vC * (amb * 1.6 + 0.02); else { vec2 q = vec2(abs(vN.x) > 0.5 ? vP.z : vP.x, vP.y); vec2 k = vec2(near > 0.5 ? 1.25 : 1.9, near > 0.5 ? 2.2 : 2.6), id = floor(q / k), f = fract(q / k); float m = step(0.05, f.x) * step(0.13, f.y); float r = h21(id + vS * 0.37), on = step(near > 0.5 ? 0.52 : 0.62, r); on *= 0.75 + 0.25 * step(0.2, fract(r * 7.0 + uTime * 0.02)); vec3 lit = mix(vec3(1.0, 0.82, 0.55), mix(vec3(0.55, 0.8, 1.0), brand, 0.35), step(0.55, fract(r * 13.0))); vec3 v = normalize(cameraPosition - vP); float fr = pow(1.0 - abs(dot(v, vN)), 2.0); vec3 gl = vC * (amb * 1.4 + sunC * max(dot(vN, sun), 0.0) * 0.8) + sky * (0.10 + 0.35 * fr); c = mix(vC * 0.45 * (amb + sunC * max(dot(vN, sun), 0.0)), gl, m); c += lit * on * m * (0.25 + 0.5 * f.y) * (0.12 + 0.75 * night) * (near > 0.5 ? 0.62 : 0.8); float band = smoothstep(0.35, 0.0, abs(vT - 0.6)); c += (h21(vec2(vS, 3.0)) > 0.55 ? brand : vec3(0.75, 0.45, 1.0)) * band * night * 0.8; } c = mix(c, fogC, vF * 0.8); gl_FragColor = vec4(c, 1.0);${END}`,
  });
export const boxG = () => {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
};
// ==================== 科技大楼 ====================
export class Tower extends Site {
  constructor(scene, sh) {
    super(scene, sh);
    const G = (this.G = -74),
      r = this.r,
      c = this.c;
    const gm = new THREE.PlaneGeometry(760, 760);
    gm.rotateX(-PI / 2); // 地面：街道网格上跑着车灯
    this.mesh(
      gm,
      new THREE.ShaderMaterial({
        uniforms: { uTime: U.uTime, fogC: U.uHor, night: U.uNight },
        vertexShader: V0,
        fragmentShader: `varying vec3 vP; uniform float uTime, night; uniform vec3 fogC;\n${H21}vec3 lane(vec2 p, float s){ float g = 26.0, i = floor(p.x / g + 0.5), d = p.x - i * g; float road = smoothstep(4.2, 3.8, abs(d)); vec3 c = vec3(0.045, 0.05, 0.065) * road; float dir = d > 0.0 ? 1.0 : -1.0, v = 9.0 + 5.0 * h21(vec2(i, s)), y = p.y * dir + uTime * v + i * 31.0; float k = floor(y / 7.0), f = fract(y / 7.0), on = step(0.42, h21(vec2(k, i + s + dir))); float ln = smoothstep(0.55, 0.2, abs(abs(d) - 1.9)); float tail = smoothstep(0.35, 0.0, abs(f - 0.4)); c += (dir > 0.0 ? vec3(1.0, 0.16, 0.08) : vec3(1.0, 0.92, 0.72)) * ln * tail * on * road * 1.5; return c; } void main(){ vec2 p = vP.xz; vec3 c = vec3(0.012, 0.017, 0.028) + lane(p, 1.0) + lane(p.yx, 7.0); float d = length(cameraPosition - vP); c *= 0.25 + 0.75 * night; gl_FragColor = vec4(mix(c, fogC, smoothstep(110.0, 420.0, d) * 0.92), 1.0);${END}`,
      }),
      0,
      G,
      0,
    );
    const lots = [];
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j <= 9; j++) {
        const x = i * 26 + 13,
          z = j * 26 + 13;
        for (const [a, e] of [
          [-5, -5],
          [5, -5],
          [-5, 5],
          [5, 5],
        ]) {
          const X = x + a,
            Z = z + e,
            q = Math.hypot(X, Z);
          if (q < 26 || q > 235 || r() < 0.12) continue;
          const front = Z > 6 && Math.abs(X) < Z * 1.1 + 16,
            hi = q < 60 ? 22 + r() * 34 : 22 + r() * 40 + (r() < 0.2 ? r() * 38 : 0);
          lots.push([X, Z, 7.5 + r() * 2, 7.5 + r() * 2, front ? Math.min(hi, 34 + q * 0.12) : hi]);
        }
      }
    const cols = ["#23303F", "#1D2836", "#2A3342", "#1A2430", "#303A4A"];
    this.fm = facade();
    const bm = this.inst(boxG(), this.fm, lots.length, (o, i, m) => {
      const [x, z, w, d, h] = lots[i];
      o.position.set(x, G, z);
      o.scale.set(w, h, d);
      m.setColorAt(i, c.set(cols[i % 5]));
    });
    bm.instanceColor.needsUpdate = true;
    const rf = new Builder();
    lots.forEach(([x, z, w, d, h], i) => {
      if (Math.hypot(x, z) > 130) return;
      const y = G + h;
      if (i % 3 === 0) rf.cyl(x, y, z, 0.05, 0.12, 5 + r() * 5, "#39495C", { seg: 5 });
      if (i % 4 === 1) rf.box(x, y, z, w * 0.55, 1.5, d * 0.55, "#2A3644");
      rf.box(x, y, z, w * 0.96, 0.25, d * 0.96, "#253140");
    });
    this.build(rf);
    this.tops = lots.filter(([x, z], i) => i % 3 === 0 && Math.hypot(x, z) < 130);
    {
      const n = this.tops.length,
        p = new Float32Array(n * 3);
      this.tops.forEach(([x, z, , , h], i) => p.set([x, G + h + 7.5, z], i * 3));
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      const m = new THREE.Points(
        g,
        addM({
          uniforms: { uTime: U.uTime },
          vertexShader:
            "varying float vA; uniform float uTime; void main(){ vA = step(0.5, fract(uTime * 0.5 + position.x * 0.13)); vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(260.0 / -v.z, 2.0, 12.0); gl_Position = projectionMatrix * v; }",
          fragmentShader:
            "varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.18, 0.12, vA * smoothstep(0.5, 0.0, d)); }",
        }),
      );
      m.frustumCulled = false;
      this.g.add(m);
      this.keep(g, m.material);
    }
    // 楼间飞行车道
    const cg = new THREE.BoxGeometry(1.5, 0.3, 0.55),
      car = this.inst(
        cg,
        new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }),
        46,
        (o, i, m) => m.setColorAt(i, c.set(i % 3 ? "#FFE9C4" : "#FF5A3C").multiplyScalar(1.6)),
      ),
      lanes = [
        [-34, -9, 0],
        [30, -16, 0],
        [-22, -34, 1],
        [-27, 38, 1],
      ];
    this.anim.push((t) => {
      const o = this.o;
      for (let i = 0; i < 46; i++) {
        const [a, y, ax] = lanes[i % 4],
          s = ((i * 23.7 + t * (9 + (i % 5))) % 200) - 100;
        o.rotation.set(0, ax ? 0 : PI / 2, 0);
        o.scale.setScalar(1);
        const w = Math.sin(t * 0.7 + i) * 0.3;
        if (ax) o.position.set(s, y + w - 6, [-34, 38][i % 2] - 4);
        else o.position.set(a, y + w, s);
        o.updateMatrix();
        car.setMatrixAt(i, o.matrix);
      }
      car.instanceMatrix.needsUpdate = true;
    });
    // 探照灯
    const cone = new THREE.ConeGeometry(5.5, 90, 24, 1, true);
    cone.translate(0, -45, 0);
    cone.rotateX(PI);
    const lm = addM({
      uniforms: { brand: UB, night: U.uNight },
      vertexShader: V0,
      fragmentShader:
        "varying vec2 vU; uniform vec3 brand; uniform float night; void main(){ float a = pow(1.0 - vU.y, 0.0) * smoothstep(0.0, 0.08, vU.y) ; a = pow(vU.y, 2.2) * 0.17 * night; gl_FragColor = vec4(mix(brand, vec3(1.0), 0.55), a); }",
    });
    this.beams = [
      [-46, -52],
      [40, -60],
      [66, -14],
    ].map(([x, z], i) => {
      const m = this.mesh(i ? cone : cone, lm, x, -34, z);
      m.renderOrder = 8;
      return m;
    });
    this.anim.push((t) =>
      this.beams.forEach((m, i) => {
        m.rotation.set(Math.sin(t * 0.23 + i * 2) * 0.35, 0, Math.cos(t * 0.19 + i * 1.7) * 0.42);
      }),
    );
    this.#drones();
  }
  /** 无人机编队：标志、名字、圆环、星球轮流拼 */
  #drones() {
    const n = (this.dn = 900),
      g = (this.dg = new THREE.BufferGeometry()),
      S = (this.show = {
        from: new Float32Array(n * 3),
        to: new Float32Array(n * 3),
        k: 1,
        at: -1,
        i: -1,
      });
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const m = (this.sky = new THREE.Points(
      g,
      addM({
        vertexColors: true,
        uniforms: { uTime: U.uTime, beat: UBeat, night: U.uNight },
        vertexShader:
          "varying vec3 vC; varying float vA; uniform float uTime, beat; void main(){ vC = color; vA = 0.72 + 0.28 * sin(uTime * 5.0 + position.x * 9.0); vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp((430.0 + beat * 220.0) / -v.z, 2.0, 15.0); gl_Position = projectionMatrix * v; }",
        fragmentShader:
          "varying vec3 vC; varying float vA; uniform float night; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(mix(vC, vec3(1.0), smoothstep(0.22, 0.0, d)) * 1.3, a * vA * (0.25 + 0.75 * night)); }",
      }),
    ));
    m.frustumCulled = false;
    m.position.set(0, 15, -40);
    m.renderOrder = 9;
    this.g.add(m);
    this.keep(g, m.material);
    this.anim.push((t, dt) => {
      const w = Math.floor(t / 11);
      if (w !== S.at) {
        S.at = w;
        S.i = (S.i + 1) % 4;
        S.from.set(g.attributes.position.array);
        S.k = 0;
        this.#form(S.i);
      }
      if (S.k < 1) {
        S.k = Math.min(1, S.k + dt / 3.2);
        const a = g.attributes.position.array;
        for (let i = 0; i < n; i++) {
          const q = Math.min(1, Math.max(0, S.k * 1.6 - ((i % 97) / 97) * 0.6)),
            e = q * q * (3 - 2 * q),
            b = Math.sin(q * PI) * 2.6;
          for (let j = 0; j < 3; j++)
            a[i * 3 + j] =
              S.from[i * 3 + j] +
              (S.to[i * 3 + j] - S.from[i * 3 + j]) * e +
              b * Math.sin(i * 1.7 + j * 2.1);
        }
        g.attributes.position.needsUpdate = true;
      }
      m.rotation.y = S.i > 1 ? t * 0.35 : Math.sin(t * 0.4) * 0.16;
    });
  }
  #form(i) {
    const n = this.dn,
      to = this.show.to,
      col = this.dg.attributes.color.array,
      bc = UB.value;
    if (i < 2) {
      const q = this.shapes?.[i] || dots(i ? "name" : "mark", n),
        k = i ? Math.min(9, 30 / q.w) : 15;
      for (let j = 0; j < n; j++) {
        to[j * 3] = q.p[j * 3] * k;
        to[j * 3 + 1] = q.p[j * 3 + 1] * k + (i ? 3 : 1);
        to[j * 3 + 2] = 0;
        for (let h = 0; h < 3; h++)
          col[j * 3 + h] =
            i || !B.img ? [bc.r, bc.g, bc.b][h] * 0.75 + 0.25 : Math.max(0.15, q.col[j * 3 + h]);
      }
    } else
      for (let j = 0; j < n; j++) {
        const a = j * 2.39996,
          y = 1 - (2 * (j + 0.5)) / n;
        if (i === 2) {
          const R = 7.5,
            q = Math.sqrt(1 - y * y);
          to.set([Math.cos(a) * q * R, y * R + 1, Math.sin(a) * q * R], j * 3);
        } else {
          const L = j % 3,
            R = 5 + L * 2.6,
            b = (j / n) * PI * 2 * 3;
          to.set(
            [
              Math.cos(b) * R,
              Math.sin(b) * R * (L === 1 ? 0.35 : 0.12) + 1 + (L - 1) * 2.4,
              Math.sin(b) * R,
            ],
            j * 3,
          );
        }
        const w = (Math.sin(a) + 1) / 2;
        col.set([bc.r * w + (1 - w) * 0.6, bc.g * w + (1 - w) * 0.4, bc.b * w + (1 - w)], j * 3);
      }
    this.dg.attributes.color.needsUpdate = true;
  }
  dress(plan) {
    const { W, E, z0 } = this.terrace(plan, {
        deck: "slab",
        more: (b, g, q) => {
          const col = B.look.color;
          for (const s of [-1, 1])
            for (const e of [-1, 1]) {
              const x = s * (q.W / 2 + 0.16),
                z = q.z0 + e * (q.E / 2 + 0.16),
                h = e < 0 ? 4.6 : 1.1;
              b.box(x, -1, z, 0.34, h + 1, 0.34, "#17212C", { r: 0.02 });
              b.box(x - s * 0.18, 0, z, 0.02, h - 0.1, 0.1, col, { glow: 2.2 });
              b.box(x, h, z, 0.4, 0.05, 0.4, col, { glow: 2.2 });
            }
          for (let i = 0; i < 6; i++) {
            const z = q.z0 + q.E / 2 - 1.0,
              x = -q.W / 2 + 1.2 + (i * (q.W * 0.42)) / 6;
            b.box(x, -0.02, z, 0.6, 0.38, 0.5, "#1B2735", { r: 0.03 });
            for (let k = 0; k < 7; k++)
              b.ball(
                x - 0.2 + k * 0.066,
                0.42 + (k % 3) * 0.05,
                z + (((k * 7) % 3) - 1) * 0.1,
                0.11,
                ["#2E6E5C", "#3C8A6E", "#245A54"][k % 3],
                { smooth: 1, seg: 7 },
              );
          }
          {
            const x = q.W / 2 - 1.5,
              z = q.z0 + q.E / 2 - 1.6;
            b.cyl(x, -0.02, z, 0.95, 1.02, 0.1, "#202C3A", { seg: 40 });
            b.torus(x, 0.09, z, 0.86, 0.02, col, { rx: PI / 2, seg: 48, glow: 2.2 });
            b.box(x - 0.2, 0.085, z, 0.09, 0.012, 0.62, "#EAF6FF", { glow: 1.6 });
            b.box(x + 0.2, 0.085, z, 0.09, 0.012, 0.62, "#EAF6FF", { glow: 1.6 });
            b.box(x, 0.085, z, 0.4, 0.012, 0.09, "#EAF6FF", { glow: 1.6 });
          }
        },
      }),
      top = this.top,
      per = this.per,
      H = -this.G - 0.22;
    const m = new THREE.InstancedMesh(boxG(), facade({ near: true }), 1),
      o = this.o;
    o.position.set(0, this.G, z0);
    o.rotation.set(0, 0, 0);
    o.scale.set(W - 0.1, H, E - 0.1);
    o.updateMatrix();
    m.setMatrixAt(0, o.matrix);
    m.setColorAt(0, this.c.set("#1F2C3B"));
    m.frustumCulled = false;
    top.add(m);
    per.push(m.geometry, m.material);
    // 角上流动的光带、整圈楼层灯
    const fl = addM({
      uniforms: { uTime: U.uTime, brand: UB, beat: UBeat },
      vertexShader: V0,
      fragmentShader:
        "varying vec3 vP; uniform float uTime, beat; uniform vec3 brand; void main(){ float f = fract(vP.y * 0.045 - uTime * 0.35); float a = 0.35 + 1.6 * smoothstep(0.75, 1.0, f) + beat; gl_FragColor = vec4(brand * a, 1.0); }",
    });
    per.push(fl);
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        const q = new THREE.BoxGeometry(0.22, H, 0.22),
          k = new THREE.Mesh(q, fl);
        k.position.set((s * W) / 2, this.G + H / 2, z0 + (e * E) / 2);
        top.add(k);
        per.push(q);
      }
    const rg = new THREE.BoxGeometry(1, 1, 1),
      rm = addM({
        uniforms: { uTime: U.uTime, brand: UB },
        vertexShader:
          "varying float vY; void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }",
        fragmentShader:
          "varying float vY; uniform float uTime; uniform vec3 brand; void main(){ float a = 0.12 + 0.9 * smoothstep(0.72, 1.0, sin(vY * 0.35 + uTime * 1.7) * 0.5 + 0.5); gl_FragColor = vec4(brand * a, 1.0); }",
      }),
      rn = 11,
      rings = new THREE.InstancedMesh(rg, rm, rn);
    for (let i = 0; i < rn; i++) {
      o.position.set(0, -2.4 - i * 6.6, z0);
      o.scale.set(W + 0.12, 0.09, E + 0.12);
      o.updateMatrix();
      rings.setMatrixAt(i, o.matrix);
    }
    rings.frustumCulled = false;
    top.add(rings);
    per.push(rg, rm);
    // 正面和侧面的大屏幕
    const face = (w, h, x, y, z, ry) => {
      const cv = screenCanvas(w > h ? 1024 : 512, Math.round(((w > h ? 1024 : 512) * h) / w)),
        t = tex(cv, { aniso: 8 }),
        sm = new THREE.ShaderMaterial({
          uniforms: {
            map: { value: t },
            uTime: U.uTime,
            brand: UB,
            beat: UBeat,
            res: { value: new THREE.Vector2(w * 9, h * 9) },
          },
          vertexShader: V0,
          fragmentShader: `varying vec2 vU; uniform sampler2D map; uniform float uTime, beat; uniform vec3 brand; uniform vec2 res;\n${H21}void main(){ vec2 u = vU; float g = step(0.985, h21(vec2(floor(uTime * 9.0), floor(u.y * 22.0)))) * step(0.9, fract(uTime * 0.11)); u.x += g * 0.03; vec3 c = texture2D(map, u).rgb; float sw = fract(uTime * 0.09) * 1.8 - 0.4; float l = u.x * 0.35 + u.y; c += brand * smoothstep(0.16, 0.0, abs(l - sw * 1.2)) * 0.5; float b = floor(u.x * 26.0), e = h21(vec2(b, floor(uTime * 5.0))) * (0.07 + beat * 0.12) + 0.015; c += brand * step(u.y, e) * 0.9; vec2 p = fract(vU * res) - 0.5; float d = smoothstep(0.62, 0.3, length(p)); float px = fwidth(vU.x * res.x); c *= mix(0.72 + 0.42 * d, 1.0, smoothstep(0.4, 1.1, px)); gl_FragColor = vec4(c * 1.12, 1.0);${RAW}`,
        }),
        q = new THREE.PlaneGeometry(w, h),
        k = new THREE.Mesh(q, sm);
      k.position.set(x, y, z);
      k.rotation.y = ry;
      top.add(k);
      per.push(t, sm, q);
      const fr = new Builder();
      fr.push(x, y, z, ry);
      for (const [a, b2, ww, hh] of [
        [0, h / 2, w + 0.3, 0.14],
        [0, -h / 2 - 0.14, w + 0.3, 0.14],
        [-w / 2 - 0.08, -h / 2, 0.14, h],
        [w / 2 + 0.08, -h / 2, 0.14, h],
      ])
        fr.box(a, b2, 0.03, ww, hh, 0.2, "#0C131B");
      fr.pop();
      const f = fr.build(this.vm, { cast: false, receive: false });
      top.add(f);
      per.push(f.geometry);
    };
    const wide = Math.min(W * 0.78, 17);
    face(wide, wide * 0.5, 0, -1.6 - wide * 0.25, z0 + E / 2 + 0.09, 0);
    face(Math.min(E * 0.52, 9), 26, W / 2 + 0.09, -17, z0, PI / 2);
    face(Math.min(E * 0.52, 9), 26, -W / 2 - 0.09, -17, z0, -PI / 2);
    // 悬浮光环
    const R = Math.hypot(W, E) / 2 + 1.6,
      ring = new THREE.Group();
    ring.position.set(0, -3.4, z0);
    for (const [q, th, a] of [
      [R, 0.09, 0],
      [R + 0.9, 0.05, 0.4],
    ]) {
      const tg = new THREE.TorusGeometry(q, th, 6, 120);
      tg.rotateX(PI / 2);
      const k = new THREE.Mesh(
        tg,
        addM({
          uniforms: { uTime: U.uTime, brand: UB, off: { value: a } },
          vertexShader: V0,
          fragmentShader:
            "varying vec2 vU; uniform float uTime, off; uniform vec3 brand; void main(){ float s = fract(vU.x * 3.0 + off - uTime * 0.12); float a = 0.18 + 1.5 * smoothstep(0.55, 1.0, s); gl_FragColor = vec4(mix(brand, vec3(1.0), smoothstep(0.96, 1.0, s)) * a, 1.0); }",
        }),
      );
      ring.add(k);
      per.push(tg, k.material);
    }
    top.add(ring);
    this.roofSign(plan, { kind: "led", h: 1.9 });
    this.shapes = [dots("mark", this.dn), dots("name", this.dn)];
    this.show.at = -1;
    this.show.i = -1;
    this.holo(plan);
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return {
      pos: new THREE.Vector3(k * 0.9 + 9, -5.5, k * 1.9 + 17),
      target: new THREE.Vector3(0, -0.8, -1),
    };
  }
  tour() {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    return [
      [V(-46, -34, 62), V(0, -20, 0), 0.01],
      [V(-20, -16, 40), V(0, -9, 0), 7],
      [V(16, -3, 30), V(0, 2, -2), 6],
      [V(5, 7.5, 21), V(0, 11, -40), 6],
      [V(-4, 11, 21), V(0, 13.5, -40), 7],
    ];
  }
}
/** 室内的全息投影：悬在会议桌上方 */
Site.prototype.holo = function (plan) {
  const t = plan.items.find((i) => i.type === "meettable") || { x: 0, z: 0 },
    g = new THREE.Group(),
    y = 1.78;
  g.position.set(t.x, 0, t.z);
  const mt = tex(markCanvas(384, "#FFFFFF", true), { aniso: 2 }),
    hm = addM({
      uniforms: {
        map: { value: mt },
        uTime: U.uTime,
        brand: UB,
        beat: UBeat,
        own: { value: B.img ? 1 : 0 },
      },
      vertexShader: V0,
      fragmentShader: `varying vec2 vU; uniform sampler2D map; uniform float uTime, beat, own; uniform vec3 brand;\n${H21}void main(){ vec2 u = vU; float j = step(0.97, h21(vec2(floor(uTime * 12.0), floor(u.y * 14.0)))); u.x += j * 0.04; vec4 c = texture2D(map, u); float s = 0.62 + 0.38 * sin(vU.y * 150.0 - uTime * 9.0); vec3 k = mix(brand * 1.2, c.rgb, own * 0.75); gl_FragColor = vec4(k * (1.0 + beat), c.a * s * 0.85); }`,
    });
  for (const a of [0, PI / 2]) {
    const q = new THREE.PlaneGeometry(1.05, 1.05),
      k = new THREE.Mesh(q, hm);
    k.rotation.y = a;
    k.position.y = y;
    k.renderOrder = 8;
    g.add(k);
    this.per.push(q);
  }
  const cg = new THREE.CylinderGeometry(0.62, 0.07, 0.85, 32, 1, true),
    cm = addM({
      uniforms: { brand: UB, uTime: U.uTime },
      vertexShader: V0,
      fragmentShader:
        "varying vec2 vU; uniform vec3 brand; uniform float uTime; void main(){ gl_FragColor = vec4(brand, (1.0 - vU.y) * 0.34 * (0.85 + 0.15 * sin(uTime * 11.0 + vU.y * 20.0))); }",
    }),
    cone = new THREE.Mesh(cg, cm);
  cone.position.y = 0.98;
  cone.renderOrder = 7;
  g.add(cone);
  const rg = new THREE.TorusGeometry(0.72, 0.012, 6, 64);
  rg.rotateX(PI / 2);
  const rm = new THREE.MeshBasicMaterial({ color: B.look.color, fog: false }),
    r1 = new THREE.Mesh(rg, rm),
    r2 = new THREE.Mesh(rg, rm);
  r1.position.y = y - 0.55;
  r2.position.y = y + 0.6;
  r2.scale.setScalar(0.72);
  g.add(r1, r2);
  this.top.add(g);
  this.per.push(mt, hm, cg, cm, rg, rm);
  this.live.push((q) => {
    g.children[0].rotation.y = q * 0.7;
    g.children[1].rotation.y = q * 0.7 + PI / 2;
    r1.rotation.z = Math.sin(q) * 0.06;
    r2.position.y = y + 0.6 + Math.sin(q * 1.3) * 0.03;
  });
};
