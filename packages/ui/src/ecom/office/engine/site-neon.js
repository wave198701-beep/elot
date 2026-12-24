// 办公室外景：霓虹街区。
import * as THREE from "three";
import { Site, GL, addM, V0, UB, UBeat, boxG } from "./sites.js";
import { Builder } from "./builder.js";
import { U } from "./env.js";
import { canvas, tex, FONT } from "./textures.js";
import { B, lockup } from "./brand.js";
const PI = Math.PI,
  { RAW, END, H21, VN } = GL,
  V = (x, y, z) => new THREE.Vector3(x, y, z);
const WORDS = [
  "唱片行",
  "录音棚",
  "夜宵",
  "电台",
  "24H",
  "LIVE",
  "花店",
  "咖啡",
  "影院",
  "乐器",
  "拉面",
  "书店",
  "OPEN",
  "台球",
  "旅馆",
  "理发",
];
const NC = ["#FF4FA3", "#35E0FF", "#FFD23F", "#8CFF66", "#B36BFF", "#FF7A3D"];
function neonAtlas() {
  const S = 256,
    c = canvas(S * 4, S * 4),
    x = c.getContext("2d");
  WORDS.forEach((w, i) => {
    const col = NC[i % 6],
      X = (i % 4) * S,
      Y = ((i / 4) | 0) * S;
    x.save();
    x.beginPath();
    x.rect(X, Y, S, S);
    x.clip();
    x.translate(X + S / 2, Y + S / 2);
    const tall = i % 3 === 0 && w.length > 1 && !/[A-Z0-9]/.test(w),
      n = [...w];
    x.lineJoin = "round";
    const draw = (f) => {
      for (const [lw, k, bl] of [
        [13, col, 26],
        [8, col, 9],
        [3.2, "#FFFFFF", 0],
      ]) {
        x.lineWidth = lw;
        x.strokeStyle = k;
        x.shadowColor = col;
        x.shadowBlur = bl;
        f();
      }
    };
    const fs = tall
      ? 190 / n.length
      : Math.min(96, 205 / (n.length * (/[A-Z0-9]/.test(w) ? 0.66 : 1)));
    x.font = `800 ${fs}px ${FONT}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    draw(() => {
      if (tall) n.forEach((q, k) => x.strokeText(q, 0, (k - (n.length - 1) / 2) * fs * 1.06));
      else x.strokeText(w, 0, 0);
    });
    const bw = tall ? fs * 1.5 : 226,
      bh = tall ? 236 : fs * 1.7;
    if (i % 5 !== 1)
      draw(() => {
        x.beginPath();
        x.roundRect(-bw / 2, -bh / 2, bw, bh, 20);
        x.stroke();
      });
    x.restore();
  });
  return c;
}
export class Neon extends Site {
  constructor(scene, sh) {
    super(scene, sh);
    const G = (this.G = -6.2),
      r = this.r,
      c = this.c,
      blocks = [];
    for (const [x, z, w, d, h] of [
      [-21, -21, 13, 12, 15],
      [-6, -23, 13, 13, 11.5],
      [9, -22, 13, 12, 17],
      [24, -21, 13, 13, 12.5],
      [-28, -5, 12, 14, 10.5],
      [28, -4, 12, 14, 11],
      [-29, 12, 12, 14, 4.6],
      [29, 13, 12, 14, 4.4],
      [-24, 29, 14, 11, 3.6],
      [-8, 31, 14, 11, 3.1],
      [8, 31, 13, 11, 3.8],
      [24, 30, 14, 12, 3.2],
      [-40, -22, 14, 14, 21],
      [41, -22, 15, 14, 23],
      [-14, -40, 16, 14, 25],
      [6, -42, 16, 14, 30],
      [26, -40, 16, 14, 22],
      [-44, -2, 13, 16, 17],
      [44, 0, 13, 16, 16],
      [-36, -42, 16, 15, 28],
      [46, -42, 16, 15, 33],
    ])
      blocks.push({ x, z, w, d, h });
    const brick = (() => {
      const cv = canvas(256, 256),
        x = cv.getContext("2d");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, 256, 256);
      for (let j = 0; j < 16; j++)
        for (let i = -1; i < 8; i++) {
          const v = 150 + r() * 70;
          x.fillStyle = `rgb(${v},${v},${v})`;
          x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14);
        }
      return tex(cv, { repeat: true, aniso: 4 });
    })();
    this.keep(brick);
    // 砖楼：窗、灯、招牌的反光
    const bm = (this.bm = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: brick },
        amb: U.uAmb,
        night: U.uNight,
        uTime: U.uTime,
        fogC: U.uHor,
        sun: U.uSun,
        sunC: U.uSunCol,
        G: { value: G },
      },
      vertexShader:
        "varying vec3 vP, vN, vC; flat varying float vS; void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = p.xyz; vN = normal; vC = instanceColor; vS = floor(instanceMatrix[3].x * 3.0 + instanceMatrix[3].z); gl_Position = projectionMatrix * viewMatrix * p; }",
      fragmentShader: `varying vec3 vP, vN, vC; flat varying float vS; uniform sampler2D map; uniform vec3 amb, fogC, sun, sunC; uniform float night, uTime, G;\n${H21}void main(){ vec3 c; if (abs(vN.y) > 0.5) c = vC * 0.55 * (amb * 1.8 + 0.03 + sunC * max(sun.y, 0.0)); else { vec2 q = vec2(abs(vN.x) > 0.5 ? vP.z : vP.x, vP.y - G); vec3 b = vC * texture2D(map, q / 2.6).rgb; vec2 k = vec2(2.3, 2.7), id = floor(q / k), f = fract(q / k); float w = step(0.24, f.x) * step(f.x, 0.76) * step(0.26, f.y) * step(f.y, 0.80), on = step(0.60, h21(id + vS)) * (0.35 + 0.65 * h21(id * 3.1 + vS)); float fr = w * (1.0 - step(0.27, f.x) * step(f.x, 0.73) * step(0.29, f.y) * step(f.y, 0.77)); vec3 lt = amb * 1.7 + 0.02 + sunC * max(dot(vN, sun), 0.0); vec3 g = vec3(0.7, 0.18, 0.5) * smoothstep(7.0, 0.0, q.y) * 0.30 * night + vec3(0.05, 0.25, 0.4) * smoothstep(0.0, 14.0, q.y) * 0.18 * night; c = b * (lt + g); c = mix(c, vec3(0.02, 0.025, 0.05) + amb * 0.3 + mix(vec3(1.0, 0.52, 0.20), vec3(0.34, 0.62, 1.0), step(0.76, h21(id * 1.7 + vS))) * on * (0.10 + 0.62 * night) * (0.35 + 0.65 * smoothstep(0.26, 0.8, f.y)), w); c = mix(c, vec3(0.03), fr * 0.8); if (q.y < 2.75) { float i2 = floor(q.x / 3.3), x2 = fract(q.x / 3.3), rs = h21(vec2(i2, vS)), gl = step(0.05, x2) * step(x2, 0.95) * step(0.4, q.y) * step(q.y, 2.1), sh = fract(q.y * 1.75), it = h21(floor(vec2(q.x * 5.0, q.y * 1.75)) + i2) * step(0.12, fract(q.x * 5.0)) * step(sh, 0.35 + 0.5 * h21(vec2(floor(q.x * 5.0), i2))); vec3 sc = rs < 0.45 ? vec3(1.0, 0.46, 0.14) : rs < 0.7 ? vec3(1.0, 0.14, 0.42) : vec3(0.08, 0.52, 0.95); vec3 inn = sc * (0.22 + 0.50 * night) * (0.45 + 0.55 * smoothstep(0.2, 2.1, q.y)); inn *= 1.0 - 0.78 * step(0.02, it); inn *= 0.35 + 0.65 * step(0.025, abs(x2 - 0.5)); c = mix(b * lt * 0.6, inn, gl); float aw = step(2.1, q.y) * step(q.y, 2.62); c = mix(c, mix(sc, vec3(0.9, 0.85, 0.82), step(0.5, fract(q.x * 1.3))) * (0.10 + 0.20 * night), aw); } } float d = length(cameraPosition - vP); gl_FragColor = vec4(mix(c, fogC, smoothstep(60.0, 190.0, d) * 0.7), 1.0);${END}`,
    }));
    const cs = ["#8A4F48", "#6E4A5E", "#7A5348", "#5A4A66", "#83594A"];
    this.inst(boxG(), bm, blocks.length, (o, i, m) => {
      const q = blocks[i];
      o.position.set(q.x, G, q.z);
      o.scale.set(q.w, q.h, q.d);
      m.setColorAt(i, c.set(cs[i % 5]));
    });
    const rf = new Builder();
    for (const q of blocks) {
      const y = G + q.h;
      for (const [a, b, l, ry] of [
        [0, q.d / 2, q.w, 0],
        [0, -q.d / 2, q.w, 0],
        [q.w / 2, 0, q.d, 1],
        [-q.w / 2, 0, q.d, 1],
      ])
        rf.box(q.x + a, y - 0.1, q.z + b, ry ? 0.3 : l + 0.3, 0.6, ry ? l + 0.3 : 0.3, "#3A2A35");
      if (r() < 0.75) {
        const x = q.x + (r() - 0.5) * q.w * 0.5,
          z = q.z + (r() - 0.5) * q.d * 0.4;
        for (const s of [-0.5, 0.5])
          for (const e of [-0.5, 0.5]) rf.box(x + s, y, z + e, 0.08, 1.1, 0.08, "#2A2028");
        rf.cyl(x, y + 1.1, z, 0.85, 0.85, 1.5, "#6B4636", { seg: 14 });
        rf.cyl(x, y + 2.6, z, 0.06, 0.95, 0.55, "#3A2A35", { seg: 14 });
      }
      for (let k = 0; k < 2; k++)
        rf.box(
          q.x + (r() - 0.5) * q.w * 0.7,
          y,
          q.z + (r() - 0.5) * q.d * 0.6,
          1.2,
          0.7,
          0.9,
          "#55505C",
          { r: 0.05 },
        );
    }
    for (let i = 0; i < 9; i++) {
      const x = -26 + i * 6.5,
        z = 13.4 + (i % 2) * 7.2;
      rf.cyl(x, G, z, 0.05, 0.07, 4.4, "#2A2028", { seg: 7 });
      rf.box(x, G + 4.35, z + (i % 2 ? -0.4 : 0.4), 0.1, 0.08, 0.9, "#2A2028");
      rf.ball(x, G + 4.28, z + (i % 2 ? -0.8 : 0.8), 0.16, "#FFD9A0", { smooth: 1, glow: 2.6 });
    }
    this.build(rf);
    // 招牌：真身加上湿路面里的倒影
    const at = tex(neonAtlas(), { aniso: 4 });
    this.keep(at);
    const S = [];
    const put = (x, y, z, ry, w, i) => S.push({ x, y, z, ry, w, i });
    let k = 0;
    for (const q of blocks.slice(0, 12)) {
      const f = q.z < 5 && Math.abs(q.x) < 26,
        n = f ? 6 : 5;
      for (let j = 0; j < n; j++) {
        const y = G + 3.9 + r() * Math.max(0.2, q.h - 5.4),
          w = 1.9 + r() * 1.9;
        if (q.z > 20)
          put(q.x + (r() - 0.5) * q.w * 0.7, y, q.z - q.d / 2 - 0.12, PI, w * 0.9, k++ % 16);
        else if (Math.abs(q.x) > 26)
          put(
            q.x - Math.sign(q.x) * (q.w / 2 + 0.12),
            y,
            q.z + (r() - 0.5) * q.d * 0.7,
            (-Math.sign(q.x) * PI) / 2,
            w,
            k++ % 16,
          );
        else
          put(
            q.x - q.w / 2 + 1.7 + ((j + r() * 0.4) * (q.w - 3)) / n,
            y,
            q.z + q.d / 2 + 0.12,
            0,
            w,
            k++ % 16,
          );
      }
    }
    const sm = (mir) =>
        addM({
          uniforms: { map: { value: at }, uTime: U.uTime, night: U.uNight, beat: UBeat },
          vertexShader:
            "attribute float aI; varying vec2 vU; flat varying float vI; varying vec3 vP; void main(){ vI = aI; vU = (uv + vec2(mod(aI, 4.0), 3.0 - floor(aI / 4.0 + 0.01))) / 4.0; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
          fragmentShader: `varying vec2 vU; flat varying float vI; varying vec3 vP; uniform sampler2D map; uniform float uTime, night, beat;\n${H21}void main(){ vec2 u = vU; ${mir ? "u.x += sin(vP.y * 5.0 + uTime * 2.2) * 0.0035;" : ""} vec4 c = texture2D(map, u${mir ? ", 2.2" : ""}); float s = h21(vec2(vI, floor(uTime * 11.0))), f = vI == 3.0 || vI == 9.0 ? step(0.16, s) * 0.8 + 0.2 : 0.9 + 0.1 * sin(uTime * 3.0 + vI); vec4 b1 = texture2D(map, u, 3.0), b2 = texture2D(map, u, 4.6); f *= (0.3 + 0.7 * night) * (1.0 + beat * 0.6); vec3 n = c.rgb * c.a * ${mir ? "0.6" : "1.05"} + (b1.rgb * b1.a * 0.30 + b2.rgb * b2.a * 0.16) * ${mir ? "0.5" : "1.0"}; gl_FragColor = vec4(n * f, ${mir ? "smoothstep(0.0, 0.5, b2.a) * 0.6" : "smoothstep(0.03, 0.30, b2.a) * 0.88"});${RAW}`,
        }),
      ai = new Float32Array(S.map((q) => q.i));
    const mk = (mir) => {
      const g = new THREE.PlaneGeometry(1, 1);
      g.setAttribute("aI", new THREE.InstancedBufferAttribute(ai, 1));
      const m = this.inst(g, sm(mir), S.length, (o, i) => {
        const q = S[i];
        o.position.set(q.x, mir ? 2 * G - q.y : q.y, q.z);
        o.rotation.set(0, q.ry, 0);
        o.scale.set(q.w, mir ? -q.w : q.w, 1);
      });
      m.renderOrder = mir ? -9 : 3;
      Object.assign(m.material, {
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      return m;
    };
    mk(0);
    // 倒影画在路面下面，路面半透明盖上去
    mk(1);
    const bg = new THREE.PlaneGeometry(220, 220);
    bg.rotateX(-PI / 2);
    const under = this.mesh(
      bg,
      new THREE.MeshBasicMaterial({ color: "#0A0810", fog: false }),
      0,
      G - 30,
      0,
    );
    under.renderOrder = -10;
    const wet = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: U.uTime,
        amb: U.uAmb,
        night: U.uNight,
        fogC: U.uHor,
        brand: UB,
        bx: {
          value: (this.bx = [
            new THREE.Vector4(0, 0.9, 9, 7),
            ...blocks.slice(0, 12).map((q) => new THREE.Vector4(q.x, q.z, q.w / 2, q.d / 2)),
          ]),
        },
      },
      vertexShader: V0,
      fragmentShader: `varying vec3 vP; uniform float uTime, night; uniform vec3 amb, fogC, brand; uniform vec4 bx[13];\n${VN}void main(){ vec2 p = vP.xz; float e = 99.0; for (int i = 0; i < 13; i++) { vec2 a = abs(p - bx[i].xy) - bx[i].zw; e = min(e, max(a.x, a.y)); } float side = smoothstep(1.72, 1.66, e), pud = smoothstep(0.42, 0.62, vn(p * 0.35) * 0.7 + vn(p * 1.1) * 0.3); vec2 tl = abs(fract(p * 1.6) - 0.5); vec3 c = mix(mix(vec3(0.085, 0.075, 0.09), vec3(0.035, 0.03, 0.05), pud), vec3(0.20, 0.175, 0.19) * (0.8 + 0.2 * h21(floor(p * 1.6))) * (1.0 - 0.45 * step(0.455, max(tl.x, tl.y))), side) * (amb * 2.4 + 0.34); c += vec3(0.30, 0.27, 0.27) * smoothstep(0.09, 0.04, abs(e - 1.72)) * 0.35; pud *= 1.0 - 0.7 * side; float ln = max(smoothstep(0.12, 0.06, abs(p.y - 17.0)) * step(0.45, fract(p.x * 0.25)), smoothstep(0.12, 0.06, abs(abs(p.x) - 16.0)) * step(0.45, fract(p.y * 0.25)) * step(-11.0, p.y)) * step(1.9, e); c += vec3(0.5, 0.46, 0.36) * ln * 0.4; vec2 g = floor(p * 2.3), f = fract(p * 2.3) - 0.5; float ph = fract(uTime * 0.9 + h21(g)), rp = smoothstep(0.05, 0.0, abs(length(f) - ph * 0.45)) * (1.0 - ph) * step(0.45, h21(g + floor(uTime * 0.9 + h21(g)))); c += rp * 0.22 * pud; float d = length(p); float hu = vn(p * 0.22 + 7.0); vec3 gl = mix(mix(vec3(1.0, 0.42, 0.12), vec3(0.95, 0.12, 0.42), smoothstep(0.40, 0.52, hu)), vec3(0.06, 0.45, 0.9), smoothstep(0.58, 0.68, hu)) * exp(-max(e, 0.0) * 0.42) * 0.42; c += gl * night * (0.5 + 0.8 * pud); gl_FragColor = vec4(mix(c, fogC * 0.5, smoothstep(60.0, 150.0, d)), mix(0.93, 0.50, pud));${END}`,
    });
    const wg = new THREE.PlaneGeometry(220, 220);
    wg.rotateX(-PI / 2);
    this.mesh(wg, wet, 0, G, 0).renderOrder = -8;
    // 雨
    const N = 1500,
      rp = new Float32Array(N * 6),
      rk = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (r() - 0.5) * 84,
        y = r() * 26,
        z = (r() - 0.5) * 76;
      rp.set([x, y, z, x, y + 0.75, z], i * 6);
      rk[i * 2] = rk[i * 2 + 1] = 0.8 + r() * 0.5;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(rp, 3));
    rg.setAttribute("aK", new THREE.BufferAttribute(rk, 1));
    this.rain = addM({
      uniforms: { uTime: U.uTime, box: { value: new THREE.Vector2(8, 6) }, G: { value: G } },
      vertexShader:
        "attribute float aK; uniform float uTime, G; uniform vec2 box; varying float vA; void main(){ vec3 p = position; float top = floor(p.y * 100.0); float y = mod(p.y - uTime * 19.0 * aK, 26.0); vec3 q = vec3(p.x + y * 0.05, G + y, p.z); vA = 0.20; if (abs(q.x) < box.x && abs(q.z) < box.y && q.y > -0.4) vA = 0.0; vec4 v = viewMatrix * vec4(q, 1.0); vA *= smoothstep(2.0, 7.0, -v.z); gl_Position = projectionMatrix * v; }",
      fragmentShader: "varying float vA; void main(){ gl_FragColor = vec4(0.62, 0.74, 1.0, vA); }",
    });
    const rm = new THREE.LineSegments(rg, this.rain);
    rm.frustumCulled = false;
    rm.renderOrder = 8;
    this.g.add(rm);
    this.keep(rg, this.rain);
    // 高架列车
    const tr = new THREE.Group(),
      tb = new Builder();
    for (let i = 0; i < 5; i++) {
      const x = i * 6.4;
      tb.box(x, 0, 0, 6.1, 2.1, 2.0, "#C9CDD6", { r: 0.12 });
      tb.box(x, 0.35, 1.0, 6.12, 0.18, 0.04, "#FF4FA3", { glow: 1.2 });
      for (let k2 = 0; k2 < 6; k2++)
        tb.box(x - 2.5 + k2, 0.8, 1.005, 0.74, 0.8, 0.03, "#FFE3A8", { glow: 2.2 });
    }
    this.build(tb, tr);
    this.g.add(tr);
    const vb = new Builder();
    vb.box(0, 1.55, -13.7, 160, 0.5, 2.6, "#3B3040");
    vb.box(0, 2.05, -12.5, 160, 0.3, 0.12, "#4B3E52");
    for (let i = -7; i <= 7; i++) vb.box(i * 10.5, G, -13.7, 0.8, 1.6 - G, 1.0, "#33283A");
    this.vb = this.build(vb);
    this.tr = tr;
    this.anim.push((t) => {
      const q = (t % 34) / 34;
      tr.position.set(-110 + q * 260 * 1.6, 2.1, -13.7 + (this.push || 0));
      tr.visible = q < 0.62;
    });
  }
  dress(plan) {
    this.push = Math.min(0, 8.6 - plan.d / 2 - 1);
    this.vb.position.z = this.push - 1.5;
    this.push -= 1.5;
    const { W, E, z0 } = this.terrace(plan, {
        deck: "wet",
        rough: 0.2,
        base: "#3A2A35",
        steel: "#1B1520",
        edge: "#4A3340",
        glow: 1.6,
        more: (b, g, q) => {
          const y = 2.5;
          for (const s of [-1, 1])
            for (const e of [-1, 1])
              b.box(
                s * (q.W / 2 - 0.25),
                0,
                e > 0 ? q.z0 + q.E / 2 - 0.25 : q.d / 2 + 0.5,
                0.06,
                y,
                0.06,
                "#1B1520",
              );
          for (const [x0, z1, x1, z2] of [
            [-q.W / 2 + 0.25, q.z0 + q.E / 2 - 0.25, q.W / 2 - 0.25, q.z0 + q.E / 2 - 0.25],
            [-q.W / 2 + 0.25, q.d / 2 + 0.5, -q.W / 2 + 0.25, q.z0 + q.E / 2 - 0.25],
            [q.W / 2 - 0.25, q.d / 2 + 0.5, q.W / 2 - 0.25, q.z0 + q.E / 2 - 0.25],
          ]) {
            const L = Math.hypot(x1 - x0, z2 - z1),
              n = Math.round(L / 0.55);
            for (let i = 0; i <= n; i++) {
              const u = i / n,
                sag = Math.sin(u * PI * Math.max(1, Math.round(L / 5))) ** 2 * 0.34;
              b.ball(
                x0 + (x1 - x0) * u,
                y - sag - 0.05,
                z1 + (z2 - z1) * u,
                0.05,
                i % 5 === 2 ? "#FF7FB8" : "#FFD9A0",
                { smooth: 1, seg: 6, glow: 2.6 },
              );
              if (i < n) {
                const u2 = (i + 1) / n,
                  s2 = Math.sin(u2 * PI * Math.max(1, Math.round(L / 5))) ** 2 * 0.34,
                  dx = (x1 - x0) / n,
                  dz = (z2 - z1) / n;
                b.box(
                  x0 + dx * (i + 0.5),
                  y - (sag + s2) / 2,
                  z1 + dz * (i + 0.5),
                  dz ? 0.012 : 0.56,
                  0.012,
                  dz ? 0.56 : 0.012,
                  "#1B1520",
                  { rz: dz ? 0 : Math.atan2(sag - s2, 0.55) },
                );
              }
            }
          }
        },
      }),
      o = this.o,
      top = this.top;
    this.rain.uniforms.box.value.set(W / 2, E / 2 + 0.9);
    this.bx[0].set(0, z0, W / 2, E / 2);
    const m = new THREE.InstancedMesh(boxG(), this.bm, 1);
    o.position.set(0, this.G, z0);
    o.rotation.set(0, 0, 0);
    o.scale.set(W - 0.2, -this.G - 0.22, E - 0.2);
    o.updateMatrix();
    m.setMatrixAt(0, o.matrix);
    m.setColorAt(0, this.c.set("#94554A"));
    m.frustumCulled = false;
    top.add(m);
    this.per.push(m.geometry);
    const cv = lockup({ h: 260, ink: "#FFFFFF", tint: B.look.color, pad: 70, neon: true }),
      t = tex(cv, { aniso: 4 }),
      sm = new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        toneMapped: false,
        fog: false,
        depthWrite: false,
      }),
      wd = Math.min(W * 0.8, (3.0 * cv.width) / cv.height),
      sg = new THREE.PlaneGeometry(wd, (wd * cv.height) / cv.width);
    for (const [x, z, ry] of [
      [0, z0 + E / 2 + 0.08, 0],
      [W / 2 + 0.08, z0, PI / 2],
      [-W / 2 - 0.08, z0, -PI / 2],
    ]) {
      const k = new THREE.Mesh(sg, sm);
      k.position.set(x, this.G + 4.0, z);
      k.rotation.y = ry;
      if (ry) k.scale.setScalar(Math.min(1, (E * 0.8) / wd));
      k.renderOrder = 4;
      top.add(k);
    }
    this.per.push(t, sm, sg);
    const aw = new Builder(),
      sh2 = (wd * cv.height) / cv.width;
    aw.box(0, this.G + 4.0 - sh2 * 0.4, z0 + E / 2 + 0.01, wd * 0.94, sh2 * 0.8, 0.08, "#130B14");
    {
      const q = Math.min(1, (E * 0.8) / wd);
      for (const s of [-1, 1])
        aw.box(
          s * (W / 2 + 0.01),
          this.G + 4.0 - sh2 * 0.4 * q,
          z0,
          0.08,
          sh2 * 0.8 * q,
          wd * 0.94 * q,
          "#130B14",
        );
    }
    aw.box(0, this.G + 2.3, z0 + E / 2 + 0.55, 4.6, 0.08, 1.2, B.look.color, {
      rx: 0.2,
      glow: 0.35,
    });
    aw.box(0, this.G + 0.02, z0 + E / 2 + 0.02, 3.0, 2.1, 0.08, "#FFD9A0", { glow: 1.1 });
    for (const s of [-1, 0, 1])
      aw.box(s * 1.0, this.G + 0.02, z0 + E / 2 + 0.07, 0.07, 2.1, 0.04, "#2A2028");
    const am = aw.build(this.vm, { cast: false });
    top.add(am);
    this.per.push(am.geometry);
    this.roofSign(plan, { kind: "neon", h: 2.1, wide: 0.9, y: 2.7 });
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return { pos: V(k * 0.75 + 7.5, 2.2, k * 1.2 + 13.5), target: V(-0.6, -1.4, -2) };
  }
  tour() {
    return [
      [V(-17.5, -4.4, -11), V(-13, -3.6, 8), 0.01],
      [V(-16.5, -4.2, 17), V(-2, -2.6, 0), 8],
      [V(2, -3.6, 23), V(0, -1.2, 0), 6],
      [V(16, 2.4, 23), V(0, 0, -2), 6],
    ];
  }
}
