// 室外：顶楼露台、白色楼群、棕榈与海。
import * as THREE from "three";
import { Builder } from "./builder.js";
import { U, inject } from "./env.js";
import { floorTexture, canvas, tex } from "./textures.js";
import { makeRng } from "./rng.js";
const G = -13;
export class City {
  constructor(scene, shared) {
    this.g = new THREE.Group();
    scene.add(this.g);
    this.sh = shared;
    const r = makeRng(5),
      o = new THREE.Object3D(),
      c = new THREE.Color();
    const plane = (w, d, x, y, z, mat) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.receiveShadow = false;
      this.g.add(m);
      return m;
    };
    const L = (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 1 });
    plane(700, 700, 130, G, 0, L("#B9BDB4"));
    plane(26, 700, -92, G + 0.05, 0, L("#EBD9B4")); // 沙滩在西边
    this.sea = plane(
      420,
      760,
      -312,
      G + 0.12,
      0,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: U.uTime,
          uNight: U.uNight,
          uSky: U.uSky,
          uHor: U.uHor,
          uSun: U.uSun,
          uSunCol: U.uSunCol,
        },
        vertexShader:
          "varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: `varying vec3 vP; uniform float uTime, uNight; uniform vec3 uSky, uHor, uSun, uSunCol; void main(){ vec3 v = normalize(cameraPosition - vP); float w = sin(vP.x * 0.55 + uTime * 0.8 + sin(vP.z * 0.13) * 2.0) * 0.5 + sin(vP.z * 0.42 - uTime * 0.5 + vP.x * 0.2) * 0.5; vec3 n = normalize(vec3(w * 0.10, 1.0, cos(vP.z * 0.6 + uTime) * 0.06)); float f = pow(1.0 - max(dot(v, n), 0.0), 3.0); float sh = smoothstep(-150.0, -102.0, vP.x); vec3 deep = mix(vec3(0.03, 0.24, 0.36), vec3(0.16, 0.56, 0.60), sh) * mix(1.0, 0.16, uNight); vec3 c = mix(deep, uSky, 0.25 + 0.6 * f); float fo = smoothstep(0.55, 0.9, sin((vP.x + 104.0) * 0.55 - uTime * 0.6 + sin(vP.z * 0.09) * 1.6)) * smoothstep(-122.0, -103.5, vP.x); c = mix(c, vec3(0.95) * mix(1.0, 0.3, uNight), fo * 0.75); c += uSunCol * pow(max(dot(reflect(-v, n), uSun), 0.0), 60.0) * 0.4; float d = length(cameraPosition - vP); c = mix(c, uHor, smoothstep(140.0, 480.0, d)); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      }),
    );
    // 街道网格与楼
    const lots = [];
    for (let i = -6; i <= 9; i++)
      for (let j = -8; j <= 8; j++) {
        const x = i * 15 + 4,
          z = j * 14;
        if (x < -74) continue;
        if (Math.abs(x - 0) < 22 && Math.abs(z) < 18) continue;
        lots.push([x + (r() - 0.5) * 1.5, z + (r() - 0.5) * 1.5]);
      }
    const st = plane(1, 1, 0, G + 0.03, 0, L("#8D9390"));
    st.visible = false;
    const N = lots.length,
      bg = new THREE.BoxGeometry(1, 1, 1);
    bg.translate(0, 0.5, 0);
    const city = new THREE.InstancedMesh(bg, this.#facade(), N),
      cs = ["#F7F7F2", "#EFEDE4", "#FBFAF6", "#E9E4D6", "#F3EDE6", "#E4EAE9", "#F2E3D3"];
    const roof = new Builder();
    this.tops = [];
    lots.forEach(([x, z], i) => {
      const w = 8 + r() * 3,
        d = 7.5 + r() * 3,
        q = Math.hypot(x, z),
        h = 4.5 + r() * 5 + (q > 60 ? Math.pow(r(), 5) * 42 : 0);
      o.position.set(x, G, z);
      o.scale.set(w, h, d);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      city.setMatrixAt(i, o.matrix);
      city.setColorAt(i, c.set(r.pick(cs)));
      const y = G + h;
      if (q < 85) {
        roof.box(x, y, z, w - 0.5, 0.06, d - 0.5, r.pick(["#D8D9D2", "#CFCFC8", "#E3E0D6"]));
        for (const [a, b, l, ry] of [
          [0, d / 2 - 0.12, w, 0],
          [0, -d / 2 + 0.12, w, 0],
          [w / 2 - 0.12, 0, d, 1],
          [-w / 2 + 0.12, 0, d, 1],
        ])
          roof.box(x + a, y, z + b, ry ? 0.24 : l, 0.55, ry ? l : 0.24, "#FBFBF7");
        const n = 1 + r.int(3);
        for (let k = 0; k < n; k++) {
          const tx = x + (r() - 0.5) * w * 0.6,
            tz = z + (r() - 0.5) * d * 0.6;
          roof.cyl(tx, y + 0.5, tz, 0.34, 0.34, 0.95, "#FFFFFF", { seg: 12 });
          roof.box(tx + 0.8, y + 0.1, tz, 1.0, 0.05, 1.3, "#29445C", { rx: 0.5 });
        }
        if (r() < 0.45)
          roof.box(
            x + (r() - 0.5) * w * 0.4,
            y,
            z + (r() - 0.5) * d * 0.4,
            2.4,
            1.9,
            2.2,
            "#F7F7F2",
          );
        if (r() < 0.35)
          for (let k = 0; k < 5; k++)
            roof.ball(
              x - w * 0.3 + k * 0.7,
              y + 0.5,
              z - d * 0.32,
              0.34 + r() * 0.2,
              r.pick(["#5F9A57", "#7FAE62", "#4B8550"]),
              { det: 1 },
            );
      }
    });
    city.frustumCulled = false;
    this.g.add(
      city,
      new THREE.Mesh(
        roof.geometry(),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
      ),
    );
    // 行道树与棕榈
    const tree = (far) => {
      const T = new Builder();
      T.cyl(0, 0, 0, 0.12, 0.18, 2, "#8A6D50", { seg: far ? 4 : 6 });
      for (let i = 0; i < (far ? 4 : 6); i++)
        T.ball(
          Math.sin(i * (far ? 1.6 : 1.1)) * 0.9,
          2.6 + (i % 3) * 0.6,
          Math.cos(i * (far ? 1.6 : 1.1)) * 0.9,
          far ? 1.25 : 1.1,
          ["#5F9A57", "#76AB5E", "#4B8550"][i % 3],
          far ? { smooth: 1, seg: 6, sy: 0.85 } : { det: 1, sy: 0.85 },
        );
      return T.geometry();
    };
    const P = new Builder();
    P.cyl(0, 0, 0, 0.13, 0.22, 6.2, "#A88A64", { seg: 7 });
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28;
      for (let k = 0; k < 4; k++)
        P.box(
          Math.sin(a) * (0.35 + k * 0.58),
          6.25 + 0.28 * Math.sin((k + 0.6) * 0.95) - k * k * 0.1,
          Math.cos(a) * (0.35 + k * 0.58),
          0.42 - k * 0.07,
          0.03,
          0.7,
          k % 2 ? "#5F9A57" : "#6DA85C",
          { ry: a, rx: 0.12 + k * 0.32 },
        );
    }
    const vm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
      inst = (g, pts, s0, s1) => {
        const m = new THREE.InstancedMesh(g, vm, pts.length);
        pts.forEach((p, i) => {
          o.position.set(p[0], G, p[1]);
          o.rotation.set(0, r() * 6.28, 0);
          o.scale.setScalar(s0 + r() * s1);
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
        });
        m.frustumCulled = false;
        this.g.add(m);
      };
    const tp = [],
      pp = [];
    for (let i = -5; i <= 9; i++)
      for (let j = -8; j < 8; j++) {
        const x = i * 15 + 11.5,
          z = j * 14 + 7;
        if (r() < 0.8) tp.push([x + (r() - 0.5) * 2, z + (r() - 0.5) * 8]);
        if (r() < 0.5) tp.push([x - 7 + r() * 4, z]);
      }
    for (let j = -30; j < 30; j++) pp.push([-80 + (r() - 0.5) * 3, j * 9]);
    {
      const all = tp.filter((p) => Math.abs(p[0]) > 20 || Math.abs(p[1]) > 17),
        near = (p) => Math.hypot(p[0], p[1]) < 42;
      inst(tree(false), all.filter(near), 0.8, 0.6);
      inst(
        tree(true),
        all.filter((p) => !near(p)),
        0.8,
        0.6,
      );
    }
    inst(P.geometry(), pp, 0.9, 0.5);
    this.dynamic = null;
  }
  #facade() {
    const S = 32,
      c = canvas(S * 4, S * 4),
      x = c.getContext("2d"),
      r = makeRng(8);
    x.fillStyle = "#000";
    x.fillRect(0, 0, S * 4, S * 4);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const on = r() > 0.55 ? 110 + r() * 145 : 0;
        x.fillStyle = `rgb(255,${on | 0},0)`;
        x.fillRect(i * S + 5, j * S + 9, S - 10, S - 19);
        if (r() > 0.4) {
          x.fillStyle = "rgb(0,0,255)";
          x.fillRect(i * S + 2, j * S + 24, S - 4, 6);
        }
      }
    const t = tex(c, { repeat: true, srgb: false, aniso: 4 });
    return new THREE.ShaderMaterial({
      uniforms: {
        win: { value: t },
        uNight: U.uNight,
        sun: U.uSun,
        sunCol: U.uSunCol,
        amb: U.uAmb,
        fogCol: U.uHor,
      },
      vertexShader:
        "varying vec2 vU; varying vec3 vL, vC; varying float vF, vW; uniform vec3 sun, sunCol, amb; void main(){ vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz; vec3 n = normal; float s = floor(instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7); vU = vec2((abs(n.x) > 0.5 ? p.z : p.x) / 9.6 + s * 0.25, p.y / 11.2 + s * 0.25); vW = abs(n.y) > 0.5 ? 0.0 : 1.0; vL = amb * 2.5 + sunCol * max(dot(n, sun), 0.0); vC = instanceColor; vec4 v = viewMatrix * vec4(p, 1.0); vF = smoothstep(60.0, 260.0, -v.z); gl_Position = projectionMatrix * v; }",
      fragmentShader:
        "uniform sampler2D win; uniform float uNight; uniform vec3 fogCol; varying vec2 vU; varying vec3 vL, vC; varying float vF, vW; void main(){ vec3 w = texture2D(win, vU).rgb * vW; vec3 c = vC * vL; c = mix(c, vec3(0.26, 0.40, 0.47) * (vL * 0.7 + 0.1), w.r * 0.85); c = mix(c, vC * vL * 1.06, w.b * (1.0 - w.r)); c += vec3(1.0, 0.72, 0.38) * w.g * w.r * uNight * 0.95; c = mix(c, fogCol, vF * 0.82); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
  }
  /** 随规模变化的露台与楼身 */
  setPlan(plan) {
    if (this.dynamic) {
      this.g.remove(this.dynamic);
      this.dynamic.traverse((m) => m.geometry?.dispose());
    }
    const D = (this.dynamic = new THREE.Group());
    this.g.add(D);
    const { w, d } = plan,
      b = new Builder(),
      g = new Builder(),
      r = makeRng(plan.id),
      W = w + 5.2,
      E = d + 6.4,
      z0 = 0.9;
    b.box(0, G, z0, W, -G - 0.16, E, "#F7F7F2");
    for (let k = 0; k < 4; k++) {
      const y = -2.9 - k * 2.7;
      for (const s of [-1, 1]) {
        b.box(0, y, z0 + s * (E / 2 + 0.01), W - 1.6, 1.25, 0.04, "#5C7E8C");
        b.box(s * (W / 2 + 0.01), y, z0, 0.04, 1.25, E - 1.6, "#5C7E8C");
      }
      b.box(0, y - 0.72, z0 + E / 2 + 0.5, W * 0.62, 0.62, 1.1, "#FFFFFF", { r: 0.2 });
      b.box(0, y - 0.1, z0 + E / 2 + 0.5, W * 0.6, 0.02, 1.0, "#DDE3E0");
    }
    const t = floorTexture("deck"),
      s = t.userData.size * 0.7,
      pl = new THREE.PlaneGeometry(W, E);
    pl.rotateX(-Math.PI / 2);
    const uv = pl.attributes.uv,
      p = pl.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
    const deck = new THREE.Mesh(
      pl,
      (this.deckM ||= inject(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), {})),
    );
    deck.position.set(0, -0.03, z0);
    deck.receiveShadow = true;
    D.add(deck);
    b.box(0, -0.2, z0, W + 0.1, 0.165, E + 0.1, "#F7F7F2");
    const rail = (cx, cz, len, ry) => {
      b.push(cx, 0, cz, ry);
      g.push(cx, 0, cz, ry);
      b.box(0, -0.04, 0, len, 0.16, 0.16, "#FFFFFF", { r: 0.01 });
      g.box(0, 0.12, 0, len, 0.68, 0.015, "#fff");
      b.box(0, 0.79, 0, len, 0.035, 0.05, "#2E3A42", { r: 0.01 });
      const n = Math.round(len / 1.5);
      for (let i = 0; i <= n; i++)
        b.box(-len / 2 + (i * len) / n, 0.1, 0, 0.03, 0.7, 0.03, "#2E3A42");
      b.pop();
      g.pop();
    };
    rail(0, z0 + E / 2 - 0.08, W, 0);
    rail(0, z0 - E / 2 + 0.08, W, 0);
    rail(-W / 2 + 0.08, z0, E, Math.PI / 2);
    rail(W / 2 - 0.08, z0, E, Math.PI / 2);
    const planter = (x, z, len, ry) => {
      b.push(x, 0, z, ry);
      b.box(0, -0.03, 0, len, 0.36, 0.4, "#FFFFFF", { r: 0.02 });
      const n = Math.round(len * 5);
      for (let i = 0; i < n; i++) {
        const q = -len / 2 + ((i + 0.5) * len) / n;
        b.ball(
          q,
          0.4 + r() * 0.08,
          (r() - 0.5) * 0.14,
          0.13 + r() * 0.06,
          r.pick(["#5F9A57", "#76AB5E", "#4B8550"]),
          { smooth: 1, seg: 8 },
        );
        if (r() < 0.6)
          b.ball(
            q,
            0.54 + r() * 0.06,
            (r() - 0.5) * 0.2,
            0.045,
            r.pick(["#E9508A", "#F277A6", "#FFFFFF", "#F6C445"]),
            { smooth: 1, seg: 7 },
          );
      }
      b.pop();
    };
    const zf = d / 2 + 1.9,
      xd = (plan.door[0] + plan.door[1]) / 2;
    planter(xd + (w / 2 - xd) * 0.62, zf + 0.35, (w / 2 - xd) * 0.7, 0);
    planter(-W / 2 + 0.55, 0, d * 0.6, Math.PI / 2);
    planter(W / 2 - 0.55, 0, d * 0.6, Math.PI / 2);
    for (const z of [-d / 2 - 1]) planter(0, z, w * 0.6, 0);
    {
      const x = w / 2 + 1.35,
        z = d / 2 - 0.4;
      b.cyl(x, 0, z, 0.02, 0.02, 0.5, "#2E3A42", { seg: 8 });
      b.cyl(x, 0.48, z, 0.36, 0.36, 0.03, "#FFFFFF", { seg: 26 });
      for (const s of [-1, 1]) {
        b.push(x + s * 0.68, 0, z, (-s * Math.PI) / 2);
        b.box(0, 0.26, 0, 0.36, 0.04, 0.35, "#E9B44C", { r: 0.018 });
        b.box(0, 0.42, 0.18, 0.34, 0.22, 0.03, "#E9B44C", { r: 0.014, rx: 0.14 });
        for (const a of [-1, 1])
          for (const q of [-0.14, 0.15]) b.box(a * 0.14, 0, q, 0.02, 0.27, 0.02, "#2E3A42");
        b.pop();
      }
      b.cyl(x, 0.5, z, 0.014, 0.014, 1.5, "#FFFFFF", { seg: 8 });
      b.cyl(x, 1.8, z, 0.02, 1.0, 0.3, "#FFFFFF", { seg: 10 });
      b.cyl(x, 1.815, z, 0.02, 0.72, 0.29, "#2F8E96", { seg: 10 });
    }
    b.box(xd, -0.012, d / 2 + 0.75, 1.2, 0.012, 0.6, "#24425C", { r: 0.005 });
    const m = b.build(this.sh.mat),
      q = g.build(this.sh.glass, { cast: false, receive: false });
    q.renderOrder = 4;
    D.add(m, q);
  }
}
