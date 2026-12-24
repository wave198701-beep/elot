// 人物显示：姿态、表情、手持物。只读取仿真状态，不产生数据。
import * as THREE from "three";
import { Rig, K, NK, B } from "./rig.js";
import { buildCharacter } from "./character.js";
import { setDetail } from "./skin.js";
import { toonMaterial } from "./toon.js";
import { Builder } from "./builder.js";
import { inject, U } from "./env.js";
import { TEAMS } from "./roles.js";
import { pose, T } from "./pose.js";
const s = Math.sin,
  c = Math.cos,
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const MOODS = {
  calm: [0, 0.25, 0, 0, 0, 0, 0],
  happy: [0, 0.95, 0, 0, 0.006, 0.02, -0.06],
  talk: null,
  focus: [0, 0.1, 0, 0, -0.007, -0.12, 0.12],
  worry: [0, 0, 0.8, 0, 0.004, 0.24, 0],
  think: [0, 0, 0.15, 0.25, 0.006, 0.1, 0.02],
  sleep: [0, 0.35, 0, 0, 0.002, 0.05, 1],
};
export class People {
  constructor(scene) {
    this.g = new THREE.Group();
    scene.add(this.g);
    this.mat = toonMaterial();
    this.cache = new Map();
    this.list = [];
    this.#props();
  }
  #props() {
    const M = inject(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), {
      glow: true,
    });
    this.pm = M;
    const G = (f) => {
      const b = new Builder();
      f(b);
      return b.geometry();
    };
    this.cupG = G((b) => {
      b.cyl(0, -0.03, 0, 0.036, 0.029, 0.082, "#FFFFFF", { seg: 20 });
      b.cyl(0, 0.049, 0, 0.032, 0.032, 0.004, "#6B4024", { seg: 20 });
      b.torus(-0.036, 0.004, 0, 0.018, 0.005, "#FFFFFF", {
        seg: 16,
        ts: 8,
        arc: Math.PI,
        rz: Math.PI / 2,
      });
      b.cyl(0, -0.02, 0, 0.0358, 0.0318, 0.024, "#2AA6A0", { seg: 20 });
    });
    this.folderG = {};
    for (const [k, t] of Object.entries(TEAMS))
      this.folderG[k] = G((b) => {
        b.box(0, -0.09, 0, 0.235, 0.175, 0.016, t.color, { r: 0.013 });
        b.box(-0.05, 0.08, 0, 0.09, 0.022, 0.014, t.color, { r: 0.013 });
        b.box(0.004, -0.076, 0.0, 0.215, 0.17, 0.0165, "#FFFDF7", { r: 0.013 });
        b.box(0, -0.09, -0.008, 0.235, 0.16, 0.006, t.color);
        b.box(0.02, -0.03, -0.0125, 0.12, 0.045, 0.002, "#FFFDF7");
      });
    this.tabG = G((b) => {
      b.box(0, -0.075, 0, 0.21, 0.15, 0.012, "#2B3138", { r: 0.013 });
      b.box(0, -0.065, -0.0072, 0.19, 0.13, 0.002, "#BFE3EC", { glow: 0.7 });
    });
    this.paperG = G((b) => {
      b.box(0, -0.08, 0, 0.15, 0.2, 0.004, "#FFFDF6");
      for (let i = 0; i < 6; i++)
        b.box(
          -0.008 * (i % 2),
          0.085 - i * 0.027,
          -0.0032,
          0.11 - 0.02 * (i % 3),
          0.006,
          0.001,
          "#9AA8B0",
        );
    });
    const sg = new THREE.CircleGeometry(0.24, 28);
    sg.rotateX(-Math.PI / 2);
    this.shG = sg;
    this.shM = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uNight: U.uNight },
      vertexShader:
        "varying vec2 vU; void main(){ vU = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying vec2 vU; void main(){ float d = length(vU) * 2.0; gl_FragColor = vec4(0.09, 0.07, 0.08, 0.42 * pow(max(0.0, 1.0 - d), 1.4)); }",
    });
    const rg = new THREE.RingGeometry(0.27, 0.32, 48);
    rg.rotateX(-Math.PI / 2);
    this.sel = new THREE.Mesh(
      rg,
      new THREE.MeshBasicMaterial({
        color: "#FFC83D",
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.sel.renderOrder = 4;
    this.sel.visible = false;
    this.g.add(this.sel);
  }
  body(role) {
    // 生成一次后缓存，切换规模时不重建
    let e = this.cache.get(role.id);
    if (e) return e;
    setDetail(0.34);
    const { geo, k, verts } = buildCharacter(role);
    setDetail(1);
    const m = new THREE.SkinnedMesh(geo, this.mat);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.renderOrder = -3;
    const rig = new Rig(k, role.look.h);
    m.bind(rig.skeleton(), new THREE.Matrix4());
    m.morphTargetInfluences = [0, 0, 0, 0];
    const mk = (g) => {
      const q = new THREE.Mesh(g, this.pm);
      q.castShadow = true;
      q.visible = false;
      this.g.add(q);
      return q;
    };
    const sh = new THREE.Mesh(this.shG, this.shM);
    sh.renderOrder = 1;
    e = {
      role,
      mesh: m,
      lo: geo,
      hi: null,
      rig,
      verts,
      cup: mk(this.cupG),
      folder: mk(this.folderG[role.team]),
      tablet: mk(this.tabG),
      paper: mk(this.paperG),
      sh,
      mood: new Float32Array(7),
      look: [0, 0],
      first: true,
    };
    this.g.add(m, sh);
    this.cache.set(role.id, e);
    return e;
  }
  /** 流畅画质下只保留脚下的软影子 */
  shadows(v) {
    this.cast = v;
    for (const e of this.cache.values()) e.mesh.castShadow = v;
  }
  /** 画面上足够大的人物才换精细网格；每次最多新做一个，避免卡顿 */
  detail(cam, hpx, min) {
    const f = (hpx * 1.25) / (2 * Math.tan((cam.fov * Math.PI) / 360));
    let room = 1;
    for (const e of this.list) {
      const a = e.a,
        px =
          f /
          Math.max(
            0.3,
            Math.hypot(a.x - cam.position.x, 0.8 - cam.position.y, a.z - cam.position.z),
          ),
        want = px > (e.mesh.geometry === e.hi ? min * 0.8 : min);
      if (want && !e.hi && room) {
        room = 0;
        e.hi = buildCharacter(e.role).geo;
      }
      const g = want && e.hi ? e.hi : e.lo;
      if (e.mesh.geometry !== g) e.mesh.geometry = g;
    }
  }
  setAgents(agents) {
    for (const e of this.cache.values())
      for (const k of ["mesh", "cup", "folder", "tablet", "paper", "sh"]) e[k].visible = false;
    this.list = agents.map((a) => {
      const e = this.body(a.role);
      e.a = a;
      e.first = true;
      a.view = e;
      return e;
    });
  }
  moodOf(a) {
    const v = a.vis;
    if (a.mood && a.mood !== "auto") return a.mood;
    if (v === "sleep") return "sleep";
    if (v === "stuck" || v === "raise") return "worry";
    if (a.talk || v === "talk" || v === "present" || v === "phone") return "talk";
    if (
      v === "cheer" ||
      v === "tread" ||
      v === "wave" ||
      v === "drink" ||
      v === "lounge" ||
      v === "give"
    )
      return "happy";
    if (v === "type" || v === "check" || v === "read" || v === "bench" || v === "write")
      return s(this.t * 0.21 + a.phase * 3) > 0.1 ? "focus" : "calm";
    return "calm";
  }
  update(t, dt, { hidden = null, selected = null, eye = null } = {}) {
    this.t = t;
    const M = (this._m ||= new THREE.Matrix4()),
      v = (this._v ||= new THREE.Vector3());
    for (const e of this.list) {
      const a = e.a,
        show =
          a.visible !== false &&
          a !== hidden &&
          !(eye && Math.hypot(a.x - eye.x, a.z - eye.z) < 0.5);
      e.mesh.visible = e.sh.visible = show;
      if (!show) {
        e.cup.visible = e.folder.visible = e.tablet.visible = e.paper.visible = false;
        continue;
      }
      const q = e.rig.q,
        tg = pose(a, a.vis, t, T),
        k1 = e.first ? 1 : 1 - Math.exp(-dt * (a.vis === "walk" ? 22 : 8));
      for (let i = 0; i < NK; i++) q[i] += (tg[i] - q[i]) * k1;
      const ks = e.first ? 1 : 1 - Math.exp(-dt * 7);
      let lk = 0;
      if (a.lookAt) {
        let d = Math.atan2(a.lookAt.x - a.x, a.lookAt.z - a.z) - a.yaw;
        d = Math.atan2(s(d), c(d));
        lk = clamp(d, -1.2, 1.2);
      }
      a.look = (a.look || 0) + (lk - (a.look || 0)) * ks;
      const t0 = q[K.turn],
        w0 = q[K.twist];
      q[K.turn] = t0 * (1 - Math.min(1, Math.abs(a.look) * 2)) + a.look * 0.75;
      q[K.twist] = w0 + a.look * 0.22;
      // 表情
      const md = this.moodOf(a);
      let m = MOODS[md];
      if (md === "talk") {
        const j = Math.max(0, s(t * 13 + a.phase) * 0.55 + s(t * 7.3 + a.phase * 2) * 0.45);
        m = [
          j * 0.85,
          0.35,
          0,
          Math.max(0, s(t * 5.1 + a.phase)) * 0.35 * (1 - j),
          0.004 + s(t * 2.3) * 0.003,
          0.02,
          0,
        ];
      }
      for (let i = 0; i < 7; i++)
        e.mood[i] +=
          (m[i] - e.mood[i]) *
          (e.first ? 1 : 1 - Math.exp(-dt * (i < 4 && md === "talk" ? 26 : 9)));
      const inf = e.mesh.morphTargetInfluences;
      for (let i = 0; i < 4; i++) inf[i] = e.mood[i];
      e.rig.browY = e.mood[4];
      e.rig.browA = e.mood[5];
      const bp = (t * 0.27 + a.phase * 0.63) % 1,
        bl =
          bp < 0.03
            ? s((bp / 0.03) * Math.PI)
            : bp > 0.5 && bp < 0.525 && a.phase % 1 > 0.5
              ? s(((bp - 0.5) / 0.025) * Math.PI)
              : 0;
      e.rig.blink = Math.max(e.mood[6], bl);
      const sac = Math.floor(t * 0.8 + a.phase * 3),
        gx = ((Math.sin(sac * 12.9898) * 43758.5453) % 1) * 0.16,
        gy = ((Math.sin(sac * 78.233) * 12543.123) % 1) * 0.07;
      const td = a.vis === "type" ? 0.08 : ["check", "read", "tablet"].includes(a.vis) ? 0.24 : 0;
      e.look[0] += (gx + a.look * 0.12 - e.look[0]) * (1 - Math.exp(-dt * 24));
      e.look[1] += (gy + td - e.look[1]) * (1 - Math.exp(-dt * 24));
      e.rig.lookX = e.look[0];
      e.rig.lookY = e.look[1];
      const x = a.x + (a.ox || 0),
        z = a.z + (a.oz || 0),
        y = a.y || 0;
      e.rig.solve(x, y, z, a.yaw, dt);
      q[K.turn] = t0;
      q[K.twist] = w0;
      e.first = false;
      e.mesh.skeleton.update();
      e.sh.position.set(x, 0.022, z);
      e.sh.scale.setScalar(
        [
          "type",
          "check",
          "read",
          "sleep",
          "raise",
          "stuck",
          "sitmeet",
          "sitidle",
          "lounge",
          "tablet",
          "drink",
        ].includes(a.vis)
          ? 1.5
          : 1,
      );
      // 手持物
      const H = e.role.look.h,
        cy = c(a.yaw),
        sy = s(a.yaw),
        put = (o, lx, ly, lz, rx) => {
          o.position.set(x + (cy * lx + sy * lz) * H, y + ly * H, z + (-sy * lx + cy * lz) * H);
          o.rotation.set(rx, a.yaw, 0, "YXZ");
          o.scale.setScalar(H);
          o.visible = true;
        };
      if ((e.folder.visible = a.carry === "folder"))
        put(
          e.folder,
          (q[K.lx] + q[K.rx]) / 2,
          (q[K.ly] + q[K.ry]) / 2 + 0.045,
          (q[K.lz] + q[K.rz]) / 2 + 0.036,
          -0.28,
        );
      if ((e.tablet.visible = a.vis === "tablet"))
        put(e.tablet, 0, (q[K.ly] + q[K.ry]) / 2 + 0.03, q[K.lz] + 0.04, -0.9);
      if ((e.paper.visible = a.vis === "read"))
        put(e.paper, 0, (q[K.ly] + q[K.ry]) / 2 + 0.03, q[K.lz] + 0.045, -0.45);
      if ((e.cup.visible = a.carry === "cup" || a.vis === "drink")) {
        e.rig.matrix(B.haR, M);
        const j = e.rig.J[B.haR];
        v.set(
          j[0] - 0.0 + 0.5 * -0.048 + 0.034,
          j[1] - 0.866 * 0.048 - 0.0,
          j[2] + 0.004,
        ).applyMatrix4(M);
        e.cup.position.copy(v);
        e.cup.rotation.set(
          a.vis === "drink" ? -Math.max(0, q[K.ry] - 0.72) * 2.2 : 0,
          a.yaw,
          0,
          "YXZ",
        );
        e.cup.scale.setScalar(H);
      }
    }
    if (selected && selected.visible !== false && selected !== hidden) {
      this.sel.visible = true;
      this.sel.position.set(selected.x + (selected.ox || 0), 0.03, selected.z + (selected.oz || 0));
      const k = 1 + s(t * 4) * 0.05;
      this.sel.scale.set(k, 1, k);
    } else this.sel.visible = false;
  }
}
