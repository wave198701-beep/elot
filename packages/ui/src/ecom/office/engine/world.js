// 场景装配与每帧更新。
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { setBrand } from "./brand.js";
import { CameraRig } from "./camera.js";
import { DayLight, U } from "./env.js";
import { People } from "./people.js";
import { Room, sharedMaterials } from "./room.js";
import { skin } from "./room-kit.js";
import { Sim } from "./sim.js";
import { Cloud } from "./site-cloud.js";
import { Loft } from "./site-loft.js";
import { Moon } from "./site-moon.js";
import { Neon } from "./site-neon.js";
import { Tower } from "./sites.js";
import { STYLES } from "./styles.js";
import { drawWall } from "./wall.js";

const SITES = { loft: Loft, tower: Tower, neon: Neon, cloud: Cloud, moon: Moon };
const BOOST = { tower: 1.28, neon: 1.3, cloud: 1.14, moon: 0.92 };
const PIXEL_RATIO = { low: 0.8, mid: 1.25 };

export class World {
  /** options: { look: { style, name, slogan }, dark, labels, quality } */
  constructor(canvas, options) {
    const opt = {
      canvas,
      alpha: false,
      antialias: true,
      stencil: false,
      powerPreference: "high-performance",
    };
    const r = (this.renderer = new THREE.WebGLRenderer(opt));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.level = options.quality || "mid";
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.08, 700);
    this.light = new DayLight(this.scene);
    this.scene.fog = new THREE.Fog(0xffffff, 90, 420);
    const pm = new THREE.PMREMGenerator(r);
    const env = new RoomEnvironment();
    this.env = pm.fromScene(env, 0.04);
    this.scene.environment = this.env.texture;
    env.dispose();
    pm.dispose();
    this.shared = sharedMaterials();
    this.labels = options.labels;
    this.dark = options.dark;
    this.sim = new Sim();
    this.people = new People(this.scene);
    this.people.setAgents(this.sim.agents);
    this.selected = null;
    this.board = null;
    this.focus = new THREE.Vector3();
    this.extent = 12;
    this.frame = 0;
    this.time = 0;
    this.clock = 0;
    this.frozen = !!options.frozen;
    this.anim = 0;
    this.dim = 1;
    this.syncAt = -9;
    this.#build(options.look);
    this.quality(this.level);
    this.rig = new CameraRig(this, canvas);
  }
  #build(look) {
    this.look = look;
    setBrand(look);
    skin(look.style);
    const S = SITES[look.style] || Loft;
    this.light.skyU.space.value = look.style === "moon" ? 1 : 0;
    this.light.boost = BOOST[look.style] || 1;
    this.site = new S(this.scene, this.shared);
    this.site.setPlan(this.sim.plan);
    this.room = new Room(this.scene, this.sim.plan, this.shared, this.labels);
    this.room.activate();
    this.shadowKey = null;
    this.syncAt = -9;
    this.wallDirty = true;
  }
  setLook(look) {
    const old = this.look;
    if (old.style === look.style && old.name === look.name) return;
    this.room.dispose();
    this.site.dispose();
    this.#build(look);
    if (this.rig.mode === "out") this.rig.outside(0);
  }
  setBoard(board) {
    this.board = board;
    this.wallDirty = true;
  }
  quality(level) {
    this.level = level;
    const s = this.light.sun.shadow;
    const n = level === "low" ? 1024 : 2048;
    if (s.mapSize.x !== n) {
      s.mapSize.set(n, n);
      s.map?.dispose();
      s.map = null;
    }
    this.shadowKey = null;
    this.people.shadows(level !== "low");
    if (this.width) this.resize(this.width, this.height);
  }
  resize(w, h) {
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(
      Math.min(globalThis.devicePixelRatio || 1, PIXEL_RATIO[this.level]),
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig?.resized();
  }
  /** 现在按几点打光：带固定灯光的外观用自己的；原木屋顶跟着软件的浅色 / 深色主题 */
  get hour() {
    return STYLES[this.look.style]?.light ?? (this.dark ? 21.5 : 10);
  }
  advance(real) {
    const dt = this.frozen ? 0 : real;
    this.clock += real;
    this.time += dt;
    U.uTime.value = this.time;
    this.sim.step(dt);
    const calm = this.sim.still ? 0.35 : 1;
    this.anim += dt * calm;
    for (const a of this.sim.agents) {
      const d = Math.hypot(a.x - (a.px ?? a.x), a.z - (a.pz ?? a.z));
      a.px = a.x;
      a.pz = a.z;
      const turn = Math.min(d / 0.482, dt * 2.6) * Math.PI * 2;
      a.gait = (a.gait || 0) + (a.vis === "walk" ? turn : 0);
    }
    this.people.update(this.anim, dt || 1e-4, { selected: this.selected });
    this.site.update(this.time, dt);
    this.rig.update(real);
    if (this.clock - this.syncAt < 0.25) return;
    this.syncAt = this.clock;
    this.room.sync(this.sim);
    if (!this.wallDirty || !this.board) return;
    this.wallDirty = false;
    drawWall(this.room.wallP, this.board);
  }
  render() {
    const r = this.renderer;
    this.light.update(this.hour, this.focus, this.extent);
    r.toneMappingExposure = this.light.exposure * this.dim;
    this.light.sky.position.copy(this.camera.position);
    this.room.cut(this.camera.position);
    if (++this.frame % 6 === 0)
      this.people.detail(this.camera, r.domElement.height, this.level === "low" ? 300 : 210);
    // 影子：均衡画质隔一帧更新；流畅画质只在太阳或房间变了才更新
    const d = this.light.dir;
    const key = [d.x, d.y, d.z].map((v) => Math.round(v * 90)).join();
    const now = `${key},${this.extent},${this.level},${this.room.cutKey || ""}`;
    r.shadowMap.needsUpdate =
      (this.level === "mid" && this.frame % 2 === 0) || now !== this.shadowKey;
    this.shadowKey = now;
    r.render(this.scene, this.camera);
  }
  /** 点到了谁；没点到返回 null。nx, ny 为 -1～1 */
  pick(nx, ny) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const foot = new THREE.Vector3();
    const top = new THREE.Vector3();
    const p = new THREE.Vector3();
    let best = null;
    let near = 1e9;
    for (const a of this.sim.agents) {
      if (!a.visible) continue;
      foot.set(a.x + a.ox, 0.2, a.z + a.oz);
      top.set(a.x + a.ox, this.headY(a) - 0.1, a.z + a.oz);
      const d2 = ray.ray.distanceSqToSegment(foot, top, p);
      const dist = p.distanceTo(ray.ray.origin);
      const rad = 0.24 + dist * 0.004;
      if (d2 < rad * rad && dist < near) {
        near = dist;
        best = a;
      }
    }
    return best;
  }
  /** 点到的是不是审批台 */
  pickApprovalDesk(nx, ny) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = this.sim.plan.owner;
    const box = new THREE.Box3(
      new THREE.Vector3(o.x - o.w / 2, 0, o.z - o.d / 2),
      new THREE.Vector3(o.x + o.w / 2, 0.75, o.z + o.d / 2),
    );
    return ray.ray.intersectsBox(box);
  }
  headY(a) {
    const e = a.view;
    if (!e) return 1.5;
    const m = e.mesh.skeleton.boneMatrices;
    const o = 64;
    return m[o + 5] * 1.44 + m[o + 13];
  }
  /** 每位员工的名牌该画在画面的哪个位置（像素）；没上岗的画在空工位上 */
  anchors() {
    const p = new THREE.Vector3();
    return this.sim.agents.map((a) => {
      if (a.visible) p.set(a.x + a.ox, this.headY(a) + 0.16, a.z + a.oz);
      else p.set(a.desk.x, 0.95, a.desk.z);
      const depth = p.distanceTo(this.camera.position);
      p.project(this.camera);
      return {
        id: a.id,
        x: ((p.x + 1) / 2) * this.width,
        y: ((1 - p.y) / 2) * this.height,
        depth,
        inView: p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05,
      };
    });
  }
  dispose() {
    this.rig.dispose();
    this.room.dispose();
    this.site.dispose();
    this.scene.traverse((m) => {
      m.geometry?.dispose();
      m.skeleton?.dispose?.();
      for (const q of [m.material].flat()) q?.dispose?.();
    });
    this.env.dispose();
    this.light.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
