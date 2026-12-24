// 办公室外景：云端总部。
import * as THREE from "three";
import { Site, GL, V0 } from "./sites.js";
import { Builder } from "./builder.js";
import { U } from "./env.js";
import { canvas, tex } from "./textures.js";
import { B, lockup, markCanvas } from "./brand.js";
const PI = Math.PI,
  { RAW, END, VN } = GL,
  V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Cloud extends Site {
  constructor(scene, sh) {
    super(scene, sh);
    const G = (this.G = -11),
      r = this.r,
      pg = new THREE.PlaneGeometry(900, 900);
    pg.rotateX(-PI / 2);
    this.mesh(
      pg,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: U.uTime,
          sky: U.uSky,
          hor: U.uHor,
          sun: U.uSun,
          sunC: U.uSunCol,
          night: U.uNight,
        },
        vertexShader: V0,
        fragmentShader: `varying vec3 vP; uniform float uTime, night; uniform vec3 sky, hor, sun, sunC;\n${VN}float f(vec2 p){ return vn(p) * 0.52 + vn(p * 2.1 + 3.0) * 0.28 + vn(p * 4.3 + 9.0) * 0.2; } void main(){ vec2 p = vP.xz * 0.045 + vec2(uTime * 0.012, uTime * 0.006); float h = f(p); vec2 e = vec2(0.09, 0.0); vec3 n = normalize(vec3(f(p - e.xy) - f(p + e.xy), 0.30, f(p - e.yx) - f(p + e.yx))); float l = max(dot(n, normalize(sun + vec3(0.0, 0.25, 0.0))), 0.0); vec3 shade = mix(sky * 0.75 + vec3(0.10, 0.08, 0.16), hor * 0.8, 0.35), lit = vec3(1.0, 0.95, 0.91) * (0.86 + sunC * 0.55); vec3 c = mix(shade, lit, smoothstep(0.12, 0.95, l) * smoothstep(0.2, 0.75, h)); c *= mix(1.0, 0.30, night); float d = length(cameraPosition - vP); gl_FragColor = vec4(mix(c, hor, smoothstep(110.0, 430.0, d)), 1.0);${END}`,
      }),
      0,
      G,
      0,
    );
    // 一团团立体的云
    const pg2 = new Builder();
    for (const [x, y, z, s] of [
      [0, 0, 0, 1],
      [1.05, -0.12, 0.15, 0.74],
      [-1.0, -0.15, -0.1, 0.78],
      [0.45, 0.42, -0.2, 0.7],
      [-0.45, 0.3, 0.3, 0.62],
      [1.75, -0.32, -0.05, 0.46],
      [-1.7, -0.32, 0.12, 0.48],
    ])
      pg2.ball(x, y, z, s, "#fff", { smooth: 1, seg: 14, sy: 0.86 });
    const cm = new THREE.ShaderMaterial({
        uniforms: { sun: U.uSun, sunC: U.uSunCol, sky: U.uSky, hor: U.uHor, night: U.uNight },
        vertexShader:
          "varying vec3 vN, vP; varying float vY; void main(){ vN = normalize(mat3(instanceMatrix) * normal); vY = position.y; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
        fragmentShader: `varying vec3 vN, vP; varying float vY; uniform vec3 sun, sunC, sky, hor; uniform float night; void main(){ vec3 n = normalize(vN); float l = dot(n, normalize(sun + vec3(0.0, 0.35, 0.0))) * 0.5 + 0.5; vec3 a = mix(hor * 0.72 + vec3(0.10, 0.05, 0.10), sky * 0.9 + 0.08, 0.4), b = vec3(1.0, 0.97, 0.95) * (0.92 + sunC * 0.55); vec3 c = mix(a, b, smoothstep(0.30, 0.86, l)); c = mix(c, a, smoothstep(0.1, -0.75, vY) * 0.6) * mix(1.0, 0.32, night); float rim = pow(1.0 - max(dot(normalize(cameraPosition - vP), n), 0.0), 3.0); c += rim * 0.16; gl_FragColor = vec4(mix(c, hor, smoothstep(90.0, 380.0, length(cameraPosition - vP)) * 0.8), 1.0);${END}`,
      }),
      P = [];
    for (let i = 0; i < 74; i++) {
      const a = r() * PI * 2,
        q = 15 + Math.pow(r(), 0.7) * 95,
        near = q < 30;
      P.push([
        Math.sin(a) * q,
        G + (near ? 0.6 + r() * 2.0 : 1 + r() * 5),
        Math.cos(a) * q * 0.95,
        (near ? 2 : 3) + r() * (q * 0.09),
        r() * 6,
        0.1 + r() * 0.25,
      ]);
    }
    const clouds = this.inst(pg2.geometry(), cm, P.length, () => {});
    this.anim.push((t) => {
      const o = this.o;
      for (let i = 0; i < P.length; i++) {
        const q = P[i];
        o.position.set(
          q[0] + Math.sin(t * 0.05 * q[5] * 4 + i) * 2.5,
          q[1] + Math.sin(t * 0.3 + i * 1.7) * 0.18,
          q[2],
        );
        o.rotation.set(0, q[4], 0);
        o.scale.set(q[3] * 1.3, q[3] * 0.62, q[3]);
        o.updateMatrix();
        clouds.setMatrixAt(i, o.matrix);
      }
      clouds.instanceMatrix.needsUpdate = true;
    });
    // 浮岛
    this.isles = [
      [-33, -3, -24, 5.2, 0],
      [31, -5, -29, 6.4, 1],
      [40, -7, 8, 4.4, 2],
      [-40, -8, 10, 4.8, 3],
      [6, -2.5, -46, 7, 4],
    ].map(([x, y, z, s, k]) => {
      const g = new THREE.Group(),
        b = new Builder();
      b.cyl(0, -0.25, 0, 1, 0.96, 0.25, "#8CC77A", { seg: 22 });
      b.cyl(0, -0.75, 0, 0.96, 0.62, 0.5, "#C39A73", { seg: 11 });
      b.cyl(0, -1.35, 0, 0.62, 0.2, 0.6, "#A97F5C", { seg: 9 });
      b.cyl(0, -1.75, 0, 0.2, 0.02, 0.4, "#8E694C", { seg: 7 });
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1 + k,
          q = 0.35 + (i % 3) * 0.2,
          X = Math.sin(a) * q,
          Z = Math.cos(a) * q;
        b.cyl(X, 0, Z, 0.025, 0.035, 0.2, "#8A6D50", { seg: 6 });
        b.ball(X, 0.32, Z, 0.16, ["#5FA25E", "#79B567", "#F2A7B8"][(i + k) % 3], {
          smooth: 1,
          seg: 9,
          sy: 1.15,
        });
      }
      if (k % 2 === 0) {
        b.box(0, 0, 0, 0.36, 0.24, 0.3, "#FFFFFF", { r: 0.02 });
        b.cyl(0, 0.24, 0, 0.02, 0.3, 0.18, "#F2784B", { seg: 4, ry: PI / 4 });
        b.box(0, 0.05, 0.151, 0.08, 0.13, 0.004, "#FFE3A8", { glow: 1.5 });
      } else {
        b.cyl(0, 0, 0, 0.09, 0.14, 0.7, "#FFFFFF", { seg: 12 });
        b.cyl(0, 0.7, 0, 0.1, 0.1, 0.12, "#FFE3A8", { seg: 12, glow: 2 });
        b.cyl(0, 0.82, 0, 0.01, 0.13, 0.12, "#F2784B", { seg: 12 });
      }
      this.build(b, g);
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      this.g.add(g);
      return { g, y, k };
    });
    this.anim.push((t) => {
      for (const q of this.isles) {
        q.g.position.y = q.y + Math.sin(t * 0.35 + q.k * 1.9) * 0.55;
        q.g.rotation.y = t * 0.02 * (q.k % 2 ? 1 : -1);
      }
    });
    // 热气球和飞鸟
    this.balloons = [
      [-20, 4, -30, "#F2784B", "#FFF1DC"],
      [22, 7, -36, "#5FA8D3", "#FFFFFF"],
      [-34, 1, -8, "#F7B84B", "#E2656B"],
      [36, 0, -14, "#79B567", "#FFF1DC"],
    ].map(([x, y, z, a, b2], k) => {
      const g = new THREE.Group(),
        b = new Builder();
      for (let i = 0; i < 10; i++) {
        const q = (i / 10) * PI * 2;
        b.ball(Math.sin(q) * 0.46, 2.3, Math.cos(q) * 0.46, 0.78, i % 2 ? a : b2, {
          smooth: 1,
          seg: 9,
          sy: 1.25,
        });
      }
      b.cyl(0, 1.02, 0, 0.42, 0.2, 0.42, a, { seg: 14, open: true });
      for (let i = 0; i < 4; i++)
        b.box(
          Math.sin((i * PI) / 2 + 0.78) * 0.22,
          0.3,
          Math.cos((i * PI) / 2 + 0.78) * 0.22,
          0.015,
          0.75,
          0.015,
          "#8A6D50",
        );
      b.box(0, 0, 0, 0.42, 0.32, 0.42, "#C98F55", { r: 0.05 });
      this.build(b, g);
      g.position.set(x, y, z);
      g.scale.setScalar(1.5);
      this.g.add(g);
      return { g, x, y, z, k };
    });
    this.anim.push((t) => {
      for (const q of this.balloons)
        q.g.position.set(
          q.x + Math.sin(t * 0.07 + q.k * 2) * 5,
          q.y + Math.sin(t * 0.21 + q.k) * 1.1,
          q.z + Math.cos(t * 0.06 + q.k) * 3,
        );
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [0, 0, 0.1, 0.62, 0.0, -0.1, 0, 0, -0.14, 0, 0, 0.1, 0, 0, -0.14, -0.62, 0.0, -0.1],
        3,
      ),
    );
    const birds = this.inst(
      wg,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uTime: U.uTime, night: U.uNight },
        vertexShader:
          "uniform float uTime; void main(){ vec3 p = position; p.y += abs(p.x) * sin(uTime * 5.0 + float(gl_InstanceID) * 1.7) * 0.42; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }",
        fragmentShader: `uniform float night; void main(){ gl_FragColor = vec4(vec3(1.0, 0.98, 0.95) * mix(1.0, 0.3, night), 1.0);${RAW}`,
      }),
      13,
      () => {},
    );
    this.anim.push((t) => {
      const o = this.o;
      for (let i = 0; i < 13; i++) {
        const s = i === 0 ? 0 : i % 2 ? 1 : -1,
          k = Math.ceil(i / 2),
          a = t * 0.11 - k * 0.055,
          R = 40 + s * k * 0.7;
        o.position.set(Math.sin(a) * R, 7.5 + Math.sin(t * 0.5 + i) * 0.25, Math.cos(a) * R - 5);
        o.rotation.set(0, a + PI / 2, 0);
        o.scale.setScalar(0.9);
        o.updateMatrix();
        birds.setMatrixAt(i, o.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;
    });
    this.ship = new THREE.Group();
    this.g.add(this.ship);
    this.anim.push((t) => {
      const a = t * 0.055 + 2.6,
        R = 26;
      this.ship.position.set(
        Math.sin(a) * R,
        5.4 + Math.sin(t * 0.4) * 0.4,
        Math.cos(a) * R * 0.75 - 7,
      );
      this.ship.rotation.set(
        0,
        Math.atan2(Math.cos(a) * R, -Math.sin(a) * R * 0.75) - PI / 2,
        Math.sin(t * 0.3) * 0.02,
      );
    });
  }
  dress(plan) {
    const R = Math.hypot(plan.w / 2 + 2.6, plan.d / 2 + 2.6) + 0.5,
      { z0 } = this.terrace(plan, {
        round: R,
        deck: "whitedeck",
        base: "#FFFFFF",
        steel: "#C9D2D8",
        glow: 1.1,
        mat: "#F2784B",
        more: (b, g, q) => {
          b.cyl(0, -0.62, q.z0, R + 0.25, R + 0.05, 0.6, "#FFFFFF", { seg: 72 });
          b.cyl(0, -1.5, q.z0, R * 0.92, R * 0.7, 0.9, "#E6EBEE", { seg: 60 });
          b.cyl(0, -3.6, q.z0, R * 0.62, R * 0.34, 2.1, "#F4F6F7", { seg: 48 });
          b.cyl(0, -5.2, q.z0, R * 0.3, R * 0.12, 1.6, "#D7DEE3", { seg: 36 });
          b.torus(0, -1.55, q.z0, R * 0.8, 0.12, B.look.color, { rx: PI / 2, seg: 90, glow: 1.6 });
          b.torus(0, -3.65, q.z0, R * 0.48, 0.1, B.look.color, { rx: PI / 2, seg: 72, glow: 1.6 });
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * PI * 2 + 0.2,
              x = Math.sin(a) * (R - 1.0),
              z = q.z0 + Math.cos(a) * (R - 1.0);
            if (Math.abs(x) < q.w / 2 + 0.7 && Math.abs(z) < q.d / 2 + 0.7) continue;
            if (Math.abs(a - PI) < 0.5) continue;
            b.cyl(x, -0.02, z, 0.34, 0.28, 0.36, "#FFFFFF", { seg: 18 });
            for (let k = 0; k < 6; k++)
              b.ball(
                x + Math.sin(k * 1.05) * 0.14,
                0.5 + (k % 2) * 0.13,
                z + Math.cos(k * 1.05) * 0.14,
                0.19,
                ["#79B567", "#8CC77A", "#F2A7B8", "#5FA25E"][(k + i) % 4],
                { smooth: 1, seg: 8 },
              );
          }
        },
      });
    const top = this.top;
    {
      const zf = plan.d / 2 + (R + z0 - plan.d / 2) * 0.5,
        s = Math.min(3.6, (R + z0 - plan.d / 2) * 0.78),
        t = tex(padCanvas(B.look.color), { aniso: 4 }),
        g = new THREE.PlaneGeometry(s, s),
        mt = new THREE.MeshStandardMaterial({
          map: t,
          transparent: true,
          roughness: 0.7,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          depthWrite: false,
        });
      g.rotateX(-PI / 2);
      const m = new THREE.Mesh(g, mt);
      m.position.set(0, 0.012, zf);
      m.receiveShadow = true;
      top.add(m);
      this.per.push(t, g, mt);
    } /* 平台地面上的停机坪标志 */
    for (const m of this.ship.children.slice()) {
      this.ship.remove(m);
      m.geometry?.dispose();
      m.material?.map?.dispose();
      if (m.material !== this.vm) m.material?.dispose();
    }
    const b = new Builder(),
      col = B.look.color;
    b.ball(0, 0, 0, 1, "#FFF8EE", { smooth: 1, seg: 26 });
    const g0 = b.geometry();
    g0.scale(3.7, 1.35, 1.35);
    const b2 = new Builder();
    b2.box(0, -1.85, 0, 1.7, 0.5, 0.66, "#C98F55", { r: 0.1 });
    for (let i = 0; i < 4; i++)
      b2.box(-0.6 + i * 0.4, -1.68, 0.335, 0.24, 0.2, 0.01, "#FFE3A8", { glow: 2 });
    for (const s of [-1, 1]) {
      b2.box(-3.35, 0, s * 0.75, 0.95, 0.06, 0.95, col, { r: 0.02 });
      b2.box(-3.35, s * 0.75, 0, 0.95, 0.95, 0.06, col, { r: 0.02 });
      b2.box(s * 0.62, -1.5, 0, 0.03, 0.5, 0.03, "#8A6D50");
    }
    b2.torus(1.5, 0, 0, 1.25, 0.05, col, { ry: PI / 2, seg: 40 });
    b2.torus(-1.5, 0, 0, 1.25, 0.05, col, { ry: PI / 2, seg: 40 });
    for (const g of [g0, b2.geometry()]) this.ship.add(new THREE.Mesh(g, this.vm));
    const lc = lockup({ h: 150, ink: col, tint: col, pad: 10 }),
      lt = tex(lc, { aniso: 4 }),
      lw = 3.5,
      lh = (lw * lc.height) / lc.width,
      lm = new THREE.MeshBasicMaterial({
        map: lt,
        transparent: true,
        fog: false,
        depthWrite: false,
      });
    for (const s of [1, -1]) {
      const g = new THREE.PlaneGeometry(lw, lh, 20, 4),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          q = Math.sqrt(Math.max(0.05, 1 - (x / 3.72) ** 2 - (y / 1.37) ** 2));
        p.setZ(i, 1.37 * q + 0.012);
      }
      const m = new THREE.Mesh(g, lm);
      if (s < 0) m.rotation.y = PI;
      m.renderOrder = 3;
      this.ship.add(m);
    }
    const fc = canvas(1024, 190),
      fx = fc.getContext("2d");
    fx.fillStyle = col;
    fx.fillRect(0, 0, 1024, 190);
    const lk = lockup({ h: 110, ink: "#FFFFFF", tint: "#FFFFFF", pad: 6 }),
      k = Math.min(1, 900 / lk.width);
    fx.drawImage(lk, 40, 95 - (lk.height * k) / 2, lk.width * k, lk.height * k);
    const ft = tex(fc, { aniso: 4 }),
      fm = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { map: { value: ft }, uTime: U.uTime, night: U.uNight },
        vertexShader:
          "varying vec2 vU; uniform float uTime; void main(){ vU = uv; vec3 p = position; float k = 1.0 - uv.x; p.z += sin(p.x * 1.1 + uTime * 3.0) * 0.32 * k; p.y += sin(p.x * 0.7 + uTime * 2.1) * 0.14 * k; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
        fragmentShader: `varying vec2 vU; uniform sampler2D map; uniform float night; void main(){ vec2 u = vU; if (!gl_FrontFacing) u.x = 1.0 - u.x; gl_FragColor = vec4(texture2D(map, u).rgb * mix(1.0, 0.75, night), 1.0);${RAW}`,
      }),
      fg = new THREE.PlaneGeometry(8.6, 1.6, 40, 4);
    fg.translate(-4.3 - 4.3, 0, 0);
    this.ship.add(new THREE.Mesh(fg, fm));
    this.per.push(ft, lt);
    this.roofSign(plan, { kind: "solid", h: 1.6, y: 2.7, steel: "#D9E0E4" });
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return { pos: V(k * 0.75 + 7, 2.6, k * 1.65 + 13), target: V(0, 0.3, -3) };
  }
  tour() {
    return [
      [V(-46, 3, 40), V(0, 0, -6), 0.01],
      [V(-15, 1.5, 31), V(0, 0.5, -4), 7],
      [V(13, 6, 25), V(0, 1.6, -8), 6],
    ];
  }
}
function padCanvas(col) {
  const c = canvas(512, 512),
    x = c.getContext("2d");
  x.strokeStyle = col;
  x.lineWidth = 16;
  x.beginPath();
  x.arc(256, 256, 240, 0, 7);
  x.stroke();
  x.lineWidth = 5;
  x.beginPath();
  x.arc(256, 256, 214, 0, 7);
  x.stroke();
  const m = markCanvas(250, col, true);
  x.drawImage(m, 256 - m.width / 2, 256 - m.height / 2);
  return c;
}
