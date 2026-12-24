// 办公室外景：月球基地。
import * as THREE from "three";
import { Site, GL, addM, V0, UB } from "./sites.js";
import { Builder } from "./builder.js";
import { U } from "./env.js";
import { canvas, tex } from "./textures.js";
import { B, markCanvas } from "./brand.js";
import { makeRng } from "./rng.js";
const PI = Math.PI,
  { RAW, END, VN } = GL,
  V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Moon extends Site {
  constructor(scene, sh) {
    super(scene, sh);
    const r = this.r,
      rr = makeRng(23),
      craters = [];
    for (let i = 0; i < 46; i++) {
      const a = rr() * PI * 2,
        q = 21 + rr() * 110;
      craters.push([Math.sin(a) * q, Math.cos(a) * q, 2 + rr() * (q > 50 ? 13 : 4.5)]);
    }
    const hs = (a, b) => {
        const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
        return s - Math.floor(s);
      },
      nz = (x, z) => {
        const i = Math.floor(x),
          j = Math.floor(z),
          u = x - i,
          v = z - j,
          a = u * u * (3 - 2 * u),
          b = v * v * (3 - 2 * v);
        return (
          (hs(i, j) * (1 - a) + hs(i + 1, j) * a) * (1 - b) +
          (hs(i, j + 1) * (1 - a) + hs(i + 1, j + 1) * a) * b
        );
      },
      G = (this.G = -1.1),
      hgt = (this.hgt = (x, z) => {
        const q = Math.hypot(x, z);
        let h =
          Math.sin(x * 0.13) * Math.cos(z * 0.11) * 0.7 + Math.sin(x * 0.31 + z * 0.23) * 0.24;
        for (const [a, b, s] of craters) {
          const d = Math.hypot(x - a, z - b) / s;
          if (d < 1.5)
            h += d < 1 ? (d * d - 1) * s * 0.2 + s * 0.05 : s * 0.05 * (1 - (d - 1) * 2) ** 2;
        }
        {
          const m = Math.max(0, q - 62) ** 1.25 * 0.075;
          if (m > 0) {
            let r2 = 0,
              am = 0.55,
              f = 0.026;
            for (let i = 0; i < 5; i++) {
              r2 += am * (1 - Math.abs(nz(x * f + i * 7, z * f - i * 3) * 2 - 1));
              am *= 0.5;
              f *= 2.13;
            }
            h += m * (r2 * 1.75 - 0.55);
          }
        }
        return h * Math.min(1, Math.max(0, (q - 15) / 9));
      });
    const n = 170,
      S = 300,
      g = new THREE.PlaneGeometry(S, S, n, n);
    g.rotateX(-PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i),
        z = p.getZ(i);
      const k = 0.35 + (0.65 * Math.max(Math.abs(x), Math.abs(z))) / (S / 2);
      x *= k;
      z *= k;
      p.setXYZ(i, x, G + hgt(x, z), z);
    }
    g.computeVertexNormals();
    this.mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { sun: U.uSun, sunC: U.uSunCol, brand: UB },
        vertexShader:
          "varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec3 vP, vN; uniform vec3 sun, sunC, brand;\n${VN}void main(){ vec3 n = normalize(vN); vec2 p = vP.xz; float a = vn(p * 0.6), b = vn(p * 3.1), c0 = vn(p * 9.0); n = normalize(n + vec3(vn(p * 2.3) - 0.5, 0.0, vn(p * 2.3 + 40.0) - 0.5) * 0.42); float l = max(dot(n, normalize(sun)), 0.0); vec3 c = vec3(0.42, 0.42, 0.455) * (0.50 + 0.34 * a + 0.22 * b + 0.16 * c0) * (0.72 + 0.5 * vn(p * 0.06)); vec2 g = floor(p * 1.7), f = fract(p * 1.7) - 0.5; float s = step(0.86, h21(g)), d = length(f); c *= 1.0 - s * smoothstep(0.26, 0.1, d) * 0.28; c *= smoothstep(0.05, 0.95, l) * 1.05 + 0.05; c += vec3(0.10, 0.17, 0.30) * 0.35 * max(n.y, 0.0); gl_FragColor = vec4(c, 1.0);${END}`,
      }),
      0,
      0,
      0,
    );
    // 地球
    const eg = new THREE.SphereGeometry(26, 48, 32),
      em = new THREE.ShaderMaterial({
        uniforms: { uTime: U.uTime, sun: { value: V(-0.7, 0.35, 0.6).normalize() } },
        vertexShader:
          "varying vec3 vN, vO, vW; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
        fragmentShader: `varying vec3 vN, vO, vW; uniform float uTime; uniform vec3 sun;\n${VN}float f(vec2 p){ return vn(p) * 0.5 + vn(p * 2.1) * 0.27 + vn(p * 4.7) * 0.15 + vn(p * 9.6) * 0.08; } void main(){ float la = asin(vO.y), lo = atan(vO.z, vO.x) + uTime * 0.01; vec2 u = vec2(cos(lo), sin(lo)) * cos(la) * 2.4 + vec2(la * 2.7, la * 1.3); float land = smoothstep(0.50, 0.545, f(u + 7.0)), cl = smoothstep(0.50, 0.74, f(vec2(cos(lo + uTime * 0.006), sin(lo + uTime * 0.006)) * cos(la) * 3.6 + vec2(la * 5.5, 3.0))); vec3 sea = vec3(0.02, 0.16, 0.42), g = mix(vec3(0.10, 0.34, 0.12), vec3(0.52, 0.42, 0.22), smoothstep(0.45, 0.72, vn(u * 3.0))); vec3 c = mix(sea, g, land); c = mix(c, vec3(0.92), smoothstep(1.12, 1.28, abs(la))); c = mix(c, vec3(1.0), cl * 0.88); vec3 n = normalize(vN); float l = smoothstep(-0.12, 0.55, dot(n, sun)); vec3 v = normalize(cameraPosition - vW); float rim = pow(1.0 - max(dot(v, n), 0.0), 2.6); c = c * (l * 1.15 + 0.012) + vec3(0.25, 0.55, 1.0) * rim * (0.12 + l) * 0.9; gl_FragColor = vec4(c, 1.0);${RAW}`,
      }),
      E = (this.earth = this.mesh(eg, em, -58, 54, -190));
    const hg = new THREE.PlaneGeometry(86, 86),
      hm = addM({
        vertexShader: V0,
        fragmentShader:
          "varying vec2 vU; void main(){ float d = length(vU - 0.5) * 2.0; gl_FragColor = vec4(0.22, 0.5, 1.0, smoothstep(1.0, 0.58, d) * 0.28); }",
      }),
      H = this.mesh(hg, hm, -58, 54, -191);
    H.lookAt(0, 0, 0);
    E.rotation.z = 0.4;
    // 穹顶舱、连接管、太阳能板、天线
    const b = new Builder(),
      gb = new Builder(),
      at = (x, z) => G + hgt(x, z);
    for (const [x, z, R, w2] of [
      [-21, -15, 4.2, 1],
      [-29, -6, 3.0, 0],
      [22, -17, 4.8, 1],
      [-24, 9, 2.8, 0],
      [31, -8, 2.6, 0],
    ]) {
      const y = at(x, z) - 0.2;
      b.cyl(x, y, z, R, R * 1.06, 1.0, "#E4E8EC", { seg: 40 });
      b.torus(x, y + 1.0, z, R, 0.09, "#FFB020", { rx: PI / 2, seg: 50, glow: 1.8 });
      if (w2) {
        gb.geo(domeG(), x, y + 1.0, z, R * 0.98, R * 0.92, R * 0.98, "#fff");
        for (let i = 0; i < 16; i++) {
          const a = i * 2.4,
            q = R * 0.72 * Math.sqrt((i + 0.5) / 16),
            X = x + Math.sin(a) * q,
            Z = z + Math.cos(a) * q;
          b.cyl(X, y + 1, Z, 0.05, 0.07, 0.5, "#8A6D50", { seg: 6 });
          b.ball(X, y + 1.8, Z, 0.42 + (i % 3) * 0.1, ["#5FA25E", "#79B567", "#4E8F52"][i % 3], {
            smooth: 1,
            seg: 9,
          });
        }
      } else {
        b.ball(x, y + 0.9, z, R * 0.985, "#F5F7F9", { smooth: 1, seg: 26, sy: 0.86 });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * PI * 2;
          b.ball(
            x + Math.sin(a) * R * 0.86,
            y + R * 0.46 + 0.6,
            z + Math.cos(a) * R * 0.86,
            R * 0.15,
            "#BFE4FF",
            { smooth: 1, seg: 12, glow: 1.6 },
          );
        }
      }
    }
    const tube = (x0, z1, x1, z2) => {
      const L = Math.hypot(x1 - x0, z2 - z1),
        a = Math.atan2(x1 - x0, z2 - z1);
      for (let i = 0; i < 2; i++)
        b.cyl(
          (x0 + x1) / 2,
          at((x0 + x1) / 2, (z1 + z2) / 2) + 0.45,
          (z1 + z2) / 2,
          0.62 - i * 0.02,
          0.62 - i * 0.02,
          L,
          i ? "#FFB020" : "#D3D9DF",
          { seg: 14, center: 1, rx: PI / 2, ry: a, order: "YXZ" },
        );
    };
    tube(-21, -15, -29, -6);
    tube(22, -17, 31, -8);
    tube(-21, -15, -11, -11);
    tube(22, -17, 11, -11);
    for (let i = 0; i < 8; i++) {
      const x = -16 + (i % 4) * 4.4,
        z = -26 - ((i / 4) | 0) * 4.6,
        y = at(x, z);
      b.cyl(x, y, z, 0.07, 0.09, 1.3, "#8E98A3", { seg: 8 });
      b.box(x, y + 1.35, z, 3.7, 0.06, 2.3, "#1C3F86", { rx: 0.5 });
      for (let k = 0; k < 4; k++)
        b.box(x - 1.4 + k * 0.93, y + 1.39, z, 0.03, 0.06, 2.26, "#8FB3E8", { rx: 0.5 });
    }
    for (let i = 0; i < 70; i++) {
      const a = r() * PI * 2,
        q = 17 + r() * 48,
        x = Math.sin(a) * q,
        z = Math.cos(a) * q,
        s = 0.12 + r() * r() * 0.9;
      b.ball(x, at(x, z) + s * 0.2, z, s, ["#8A8C92", "#75777D", "#9C9EA4"][i % 3], {
        det: 1,
        sy: 0.7,
        ry: r() * 6,
      });
    }
    this.build(b);
    const q = gb.build(this.sh.glass, { cast: false, receive: false });
    q.renderOrder = 5;
    this.g.add(q);
    this.keep(q.geometry);
    {
      const d = (this.dish = new THREE.Group()),
        q2 = new Builder(),
        y = at(21.5, 3);
      q2.cyl(0, 0, 0, 0.16, 0.3, 2.2, "#C9D0D7", { seg: 12 });
      this.build(q2, this.g).position.set(21.5, y, 3);
      const q3 = new Builder();
      q3.geo(bowlG(), 0, 0, 0, 1.9, 1.9, 1.9, "#F5F7F9");
      q3.cyl(0, 0, 0, 0.03, 0.03, 1.5, "#8E98A3", { seg: 6 });
      q3.ball(0, 1.5, 0, 0.13, "#FF4A3C", { smooth: 1, glow: 2.6 });
      const m = this.build(q3, d);
      m.rotation.x = 0.85;
      d.position.set(21.5, y + 2.3, 3);
      this.g.add(d);
      this.anim.push((t) => {
        d.rotation.y = t * 0.16;
      });
    }
    // 月球车和宇航员
    const rv = new THREE.Group(),
      v = new Builder();
    v.box(0, 0.42, 0, 1.25, 0.2, 2.0, "#E8ECEF", { r: 0.05 });
    v.box(0, 0.62, 0.35, 0.95, 0.5, 0.95, "#FFB020", { r: 0.12 });
    v.box(0, 0.76, 0.84, 0.78, 0.28, 0.03, "#BFE4FF", { glow: 1 });
    v.box(0, 0.62, -0.6, 1.0, 0.06, 0.7, "#1C3F86", { rx: -0.1 });
    for (const s of [-1, 1]) {
      for (const e of [-0.72, 0, 0.72])
        v.cyl(s * 0.72, 0.28, e, 0.28, 0.28, 0.2, "#39424D", { seg: 16, rz: PI / 2, center: 1 });
      v.box(s * 0.34, 0.5, 1.02, 0.14, 0.1, 0.04, "#FFF6DE", { glow: 3 });
    }
    this.build(v, rv);
    this.g.add(rv);
    this.anim.push((t) => {
      const a = t * 0.075,
        x = Math.sin(a) * 19.5 + Math.sin(a * 3) * 1.3,
        z = Math.cos(a) * 17.5 + 1;
      const a2 = a + 0.02,
        x2 = Math.sin(a2) * 19.5 + Math.sin(a2 * 3) * 1.3,
        z2 = Math.cos(a2) * 17.5 + 1;
      rv.position.set(x, at(x, z), z);
      rv.rotation.y = Math.atan2(x2 - x, z2 - z);
    });
    this.men = [
      [-13.5, 12.5, 0.5],
      [14.5, 11.8, -0.6],
      [-16.2, -4, 1.4],
    ].map(([x, z, ry], k) => {
      const g2 = new THREE.Group(),
        m = new Builder();
      m.box(0, 0.42, 0, 0.42, 0.46, 0.3, "#F5F7F9", { r: 0.12 });
      m.box(0, 0.44, -0.2, 0.34, 0.42, 0.16, "#C9D0D7", { r: 0.05 });
      m.ball(0, 1.08, 0, 0.27, "#F5F7F9", { smooth: 1, seg: 18 });
      m.ball(0, 1.08, 0.08, 0.225, "#D9912B", { smooth: 1, seg: 16, glow: 0.35 });
      for (const s of [-1, 1]) {
        m.box(s * 0.12, 0, 0, 0.17, 0.44, 0.2, "#E8ECEF", { r: 0.07 });
        m.box(s * 0.3, 0.5, 0.02, 0.14, 0.4, 0.16, "#E8ECEF", { r: 0.06, rz: s * 0.35 });
      }
      m.box(0, 0.7, 0.155, 0.2, 0.1, 0.01, B.look.color, { glow: 1 });
      this.build(m, g2);
      g2.position.set(x, 0, z);
      g2.rotation.y = ry;
      this.g.add(g2);
      return { g: g2, x, z, k };
    });
    this.anim.push((t) => {
      for (const m of this.men) {
        const h = Math.abs(Math.sin(t * 1.05 + m.k * 1.3));
        m.g.position.set(
          m.x + Math.sin(t * 0.13 + m.k) * 0.8,
          at(m.x, m.z) + h * 0.42,
          m.z + Math.cos(t * 0.11 + m.k) * 0.6,
        );
        m.g.rotation.z = Math.sin(t * 1.05 + m.k) * 0.05;
      }
    });
    // 火箭：每两分钟起飞一次，再自己落回来
    const px = (this.px = 12.5),
      pz = (this.pz = -27),
      py = (this.py = at(px, pz));
    const pad = new Builder();
    pad.cyl(px, py - 0.4, pz, 4.2, 4.6, 0.7, "#59636E", { seg: 40 });
    pad.torus(px, py + 0.32, pz, 3.5, 0.08, "#FFB020", { rx: PI / 2, seg: 60, glow: 2 });
    for (let i = 0; i < 4; i++)
      pad.box(
        px + Math.sin((i * PI) / 2 + 0.78) * 3.7,
        py + 0.2,
        pz + Math.cos((i * PI) / 2 + 0.78) * 3.7,
        0.3,
        0.6,
        0.3,
        "#FF5A3C",
        { glow: 2 },
      );
    pad.box(px + 2.7, py + 0.3, pz - 2.2, 0.6, 7.2, 0.6, "#C24F3D");
    for (let i = 0; i < 6; i++) {
      pad.box(px + 2.7, py + 1 + i * 1.15, pz - 2.2, 0.95, 0.1, 0.95, "#E8ECEF");
      if (i % 2)
        pad.box(px + 1.85, py + 1.05 + i * 1.15, pz - 1.5, 1.5, 0.1, 0.28, "#E8ECEF", { ry: 0.7 });
    }
    this.build(pad);
    this.rk = new THREE.Group();
    this.g.add(this.rk);
    const fg = new THREE.ConeGeometry(0.62, 4.6, 20, 1, true);
    fg.rotateX(PI);
    fg.translate(0, -2.3, 0);
    const fm = (this.fm = addM({
      uniforms: { uTime: U.uTime, pow: { value: 0 } },
      vertexShader:
        "varying vec2 vU; uniform float uTime, pow; void main(){ vU = uv; vec3 p = position; p.xz *= 1.0 + 0.16 * sin(uTime * 41.0 + p.y * 5.0); p.y *= 0.25 + pow; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
      fragmentShader:
        "varying vec2 vU; uniform float pow; void main(){ float a = 1.0 - vU.y; gl_FragColor = vec4(mix(vec3(1.0, 0.30, 0.05), vec3(1.0, 0.96, 0.80), a * a) * 1.15, smoothstep(0.0, 0.6, a) * 0.95 * step(0.02, pow)); }",
      blending: THREE.NormalBlending,
    }));
    this.fl = new THREE.Mesh(fg, fm);
    this.fl.frustumCulled = false;
    this.keep(fg, fm);
    const N = 90,
      dm = new THREE.MeshBasicMaterial({
        color: "#C9CBD1",
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
      dust = this.inst(new THREE.SphereGeometry(0.5, 10, 8), dm, N, (o) => o.scale.setScalar(0)),
      D = Array.from({ length: N }, () => ({ t: 9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
    let di = 0;
    this.anim.push((t, dt) => {
      const T = (t + 62) % 120,
        up = T < 14 ? T : T > 36 ? Math.max(0, 50 - T) : -1;
      let y = 0,
        pw = 0;
      if (T < 14) {
        y = Math.max(0, T - 2) ** 2.25 * 0.42;
        pw = Math.min(1, T);
      } else if (T > 36) {
        const s = Math.max(0, 50 - T);
        y = s ** 2 * 0.55;
        pw = T < 50.2 ? 0.85 : 0;
      }
      this.rk.visible = up >= 0;
      this.rk.position.set(px, py + 0.35 + y, pz);
      this.fl.visible = pw > 0;
      fm.uniforms.pow.value = pw;
      this.alt = y;
      const o = this.o,
        near = pw > 0 && y < 9;
      if (near)
        for (let k = 0; k < 2; k++) {
          const q3 = D[(di = (di + 1) % N)],
            a = r() * PI * 2,
            s = 2.2 + r() * 2.6;
          Object.assign(q3, {
            t: 0,
            x: px,
            y: py + 0.4,
            z: pz,
            vx: Math.sin(a) * s,
            vy: 0.3 + r() * 0.8,
            vz: Math.cos(a) * s,
          });
        }
      let any = false;
      for (let i = 0; i < N; i++) {
        const q3 = D[i];
        if (q3.t < 3) {
          any = true;
          q3.t += dt;
          q3.x += q3.vx * dt;
          q3.y += q3.vy * dt;
          q3.z += q3.vz * dt;
          o.position.set(q3.x, q3.y, q3.z);
          o.scale.setScalar((0.4 + q3.t * 0.9) * Math.max(0, 1 - q3.t / 3));
        } else o.scale.setScalar(0);
        o.rotation.set(0, 0, 0);
        o.updateMatrix();
        dust.setMatrixAt(i, o.matrix);
      }
      dust.visible = any;
      dust.instanceMatrix.needsUpdate = true;
    });
  }
  dress(plan) {
    const col = B.look.color,
      { W, E, z0 } = this.terrace(plan, {
        deck: "panel",
        base: "#E4E8EC",
        steel: "#C9D0D7",
        edge: "#8E98A3",
        glow: 2,
        mat: "#2B3947",
        more: (b, g, q) => {
          b.box(0, -1.4, q.z0, q.W - 0.6, 1.2, q.E - 0.6, "#6F7A86");
          for (const s of [-1, 1]) {
            b.box(0, -0.95, q.z0 + s * (q.E / 2 - 0.28), q.W - 1, 0.12, 0.06, col, { glow: 2 });
            b.box(s * (q.W / 2 - 0.28), -0.95, q.z0, 0.06, 0.12, q.E - 1, col, { glow: 2 });
          }
          for (const s of [-1, 1])
            for (const e of [-1, 1]) {
              const x = s * (q.W / 2 + 0.1),
                z = q.z0 + e * (q.E / 2 + 0.1);
              b.box(x, -1.5, z, 0.5, 2.6, 0.5, "#E4E8EC", { r: 0.08 });
              b.ball(x, 1.25, z, 0.2, "#FFF6DE", { smooth: 1, glow: 2.6 });
            }
          b.box(-q.W / 2 + 1, -0.02, q.z0 + q.E / 2 - 1, 0.05, 2.7, 0.05, "#E4E8EC");
        },
      }),
      top = this.top;
    // 旗子
    const fc = canvas(512, 320),
      x = fc.getContext("2d");
    x.fillStyle = "#FFFFFF";
    x.fillRect(0, 0, 512, 320);
    x.fillStyle = col;
    x.fillRect(0, 262, 512, 58);
    const mk = markCanvas(230, col, true);
    x.drawImage(mk, 141, 16);
    const ft = tex(fc, { aniso: 4 }),
      fm = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { map: { value: ft }, uTime: U.uTime },
        vertexShader:
          "varying vec2 vU; varying float vS; uniform float uTime; void main(){ vU = uv; vec3 p = position; float a = uv.x; p.z += sin(uv.x * 7.0 - uTime * 1.6) * 0.09 * a; vS = cos(uv.x * 7.0 - uTime * 1.6) * a; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
        fragmentShader: `varying vec2 vU; varying float vS; uniform sampler2D map; void main(){ vec2 u = vU; if (!gl_FrontFacing) u.x = 1.0 - u.x; gl_FragColor = vec4(texture2D(map, u).rgb * (0.86 + 0.14 * vS), 1.0);${RAW}`,
      }),
      fg = new THREE.PlaneGeometry(1.45, 0.9, 16, 2);
    fg.translate(0.725, 0, 0);
    const f = new THREE.Mesh(fg, fm);
    f.position.set(-W / 2 + 1.03, 2.18, z0 + E / 2 - 1);
    top.add(f);
    this.per.push(ft, fm, fg);
    // 火箭机身带品牌
    for (const m of this.rk.children.slice())
      if (m !== this.fl) {
        this.rk.remove(m);
        m.geometry.dispose();
        if (m.material !== this.vm) {
          m.material.map?.dispose();
          m.material.dispose();
        }
      }
    const b = new Builder();
    b.cyl(0, 0.9, 0, 0.92, 0.92, 4.0, "#F5F7F9", { seg: 28 });
    b.cyl(0, 4.9, 0, 0.5, 0.92, 1.1, "#F5F7F9", { seg: 28 });
    b.cyl(0, 6.0, 0, 0.02, 0.5, 1.0, col, { seg: 28 });
    b.cyl(0, 0.62, 0, 0.93, 0.93, 0.3, col, { seg: 28 });
    b.cyl(0, 0.1, 0, 0.62, 0.42, 0.52, "#39424D", { seg: 20 });
    b.ball(0, 4.55, 0.78, 0.26, "#BFE4FF", { smooth: 1, seg: 14, glow: 1.4 });
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2 + 0.78;
      b.box(Math.sin(a) * 1.18, 0.05, Math.cos(a) * 1.18, 0.1, 1.5, 0.8, col, {
        ry: a,
        rx: 0.16,
        r: 0.03,
      });
    }
    const bm = b.build(this.vm);
    this.rk.add(bm);
    if (!this.fl.parent) {
      this.fl.position.y = 0.1;
      this.rk.add(this.fl);
    }
    const vt = tex(markCanvas(256, col, true));
    for (const ry of [0, -PI / 2, PI / 2]) {
      const cg = new THREE.CylinderGeometry(0.935, 0.935, 1.15, 20, 1, true, -0.62, 1.24),
        m = new THREE.Mesh(
          cg,
          new THREE.MeshBasicMaterial({ map: vt, transparent: true, depthWrite: false }),
        );
      m.position.y = 2.7;
      m.rotation.y = ry;
      m.renderOrder = 2;
      this.rk.add(m);
    }
    this.per.push(vt);
    this.roofSign(plan, { kind: "led", h: 1.6, y: 2.85, steel: "#8E98A3", board: "#141B23" });
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return { pos: V(k * 0.55 + 8, 3.6, k * 1.5 + 14), target: V(-1.5, 5.4, -12) };
  }
  tour() {
    return [
      [V(-34, 7, 38), V(-6, 12, -40), 0.01],
      [V(-13, 4, 30), V(0, 5, -14), 7],
      [V(17, 4.4, 25), V(5, 5, -20), 6],
      [V(6, 5, 20), V(-4, 6, -30), 6],
    ];
  }
}
let DG, BG;
function domeG() {
  return (DG ||= new THREE.SphereGeometry(1, 30, 12, 0, PI * 2, 0, PI / 2));
}
function bowlG() {
  if (BG) return BG;
  const g = new THREE.SphereGeometry(1, 26, 10, 0, PI * 2, PI * 0.62, PI * 0.38);
  g.translate(0, 0.98, 0);
  const h = g.clone();
  h.scale(0.97, 0.97, 0.97);
  h.index.array.reverse();
  h.translate(0, 0.045, 0);
  const p = [...g.attributes.position.array, ...h.attributes.position.array],
    n = [...g.attributes.normal.array, ...h.attributes.normal.array.map((v) => -v)],
    c = g.attributes.position.count,
    q = new THREE.BufferGeometry();
  q.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  q.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  q.setIndex([...g.index.array, ...[...h.index.array].map((i) => i + c)]);
  return (BG = q);
}
