// 镜头：看办公室（可拖动、缩放）、看大楼外面、绕一圈飞进来。
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraRig {
  constructor(world, dom) {
    this.w = world;
    this.cam = world.camera;
    this.mode = "in";
    this.fly = null;
    this.tour = null;
    this.moved = false;
    const c = (this.c = new OrbitControls(this.cam, dom));
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 2.5;
    c.maxDistance = 60;
    c.maxPolarAngle = 1.45;
    c.screenSpacePanning = false;
    // 页面本身要能滚动：滚轮默认留给页面，按住 Ctrl 或点过画面以后才缩放（由界面层控制 enableZoom）
    c.enableZoom = false;
    c.addEventListener("start", () => {
      this.moved = true;
      this.fly = null;
    });
  }
  /** 正好装下整间办公室的机位 */
  #fit() {
    const { w, d } = this.w.sim.plan;
    const target = V(0, 0.55, -0.35);
    const dir = V(0.2, 0.8, 1).normalize();
    const cam = (this._c ||= new THREE.PerspectiveCamera());
    cam.fov = this.cam.fov;
    cam.aspect = this.cam.aspect;
    cam.updateProjectionMatrix();
    const pts = [];
    for (const x of [-w / 2 - 0.2, w / 2 + 0.2])
      pts.push([x, 0, d / 2 + 0.2], [x * 0.6, 4.1, -d / 2 - 1.1], [x, 2.35, -d / 2 - 0.1]);
    const q = V(0, 0, 0);
    for (let k = 6; k < 90; k *= 1.02) {
      cam.position.copy(target).addScaledVector(dir, k);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let x1 = 0;
      let y0 = 9;
      let y1 = -9;
      for (const s of pts) {
        q.set(...s).project(cam);
        x1 = Math.max(x1, Math.abs(q.x));
        y0 = Math.min(y0, q.y);
        y1 = Math.max(y1, q.y);
      }
      if (x1 < 0.97 && y1 < 0.99 && y0 > -0.99) break;
    }
    return { pos: cam.position.clone(), target };
  }
  /** 尺寸变了：没有动过镜头就重新对准 */
  resized() {
    if (this.mode === "in" && !this.moved && !this.fly) this.home(0);
  }
  home(dur = 1.1) {
    this.#limits("in");
    this.moved = false;
    const h = this.#fit();
    this.#go(h.pos, h.target, dur);
  }
  outside(dur = 1.8) {
    this.#limits("out");
    const v = this.w.site.view();
    this.#go(v.pos, v.target, dur);
  }
  look(a) {
    if (this.mode !== "in") this.#limits("in");
    this.moved = true;
    const d = this.cam.position.clone().sub(this.c.target).setY(0);
    if (d.lengthSq() < 0.01) d.set(0.3, 0, 1);
    d.normalize();
    this.#go(V(a.x, 0, a.z).addScaledVector(d, 5.2).setY(3.6), V(a.x, 0.75, a.z), 0.9);
  }
  /** 先绕大楼外面，再飞进办公室；一条曲线走到底 */
  startTour(onEnd) {
    this.#limits("tour");
    const { w, d } = this.w.sim.plan;
    const h = this.#fit();
    const L = [
      ...this.w.site.tour(),
      [V(w * 0.62, 5.2, d * 1.15 + 5), V(0, 1.6, -d * 0.3), 4],
      [V(w * 0.2, 2.7, d * 0.5 + 2.6), V(-w * 0.12, 0.8, -d * 0.1), 4],
      [V(-w * 0.3, 2.3, d * 0.5 + 0.6), V(w * 0.1, 0.8, -d * 0.12), 5],
      [h.pos, h.target, 4],
    ];
    this.fly = null;
    this.tour = {
      p: new THREE.CatmullRomCurve3(
        L.map((q) => q[0]),
        false,
        "centripetal",
      ),
      q: new THREE.CatmullRomCurve3(
        L.map((q) => q[1]),
        false,
        "centripetal",
      ),
      d: L.slice(1).map((q) => q[2]),
      t: 0,
      onEnd,
    };
  }
  stopTour() {
    if (!this.tour) return;
    const end = this.tour.onEnd;
    this.tour = null;
    this.home(0.9);
    end?.();
  }
  #limits(mode) {
    this.mode = mode;
    this.tour = null;
    const c = this.c;
    c.enabled = mode !== "tour";
    c.maxPolarAngle = mode === "in" ? 1.45 : 3;
    c.maxDistance = mode === "in" ? 60 : 160;
  }
  #go(pos, target, dur) {
    if (!dur || this.w.sim.still) {
      this.fly = null;
      this.cam.position.copy(pos);
      this.c.target.copy(target);
      this.c.update();
      return;
    }
    this.fly = {
      p0: this.cam.position.clone(),
      t0: this.c.target.clone(),
      p1: pos.clone(),
      t1: target.clone(),
      k: 0,
      dur,
    };
  }
  update(dt) {
    const c = this.c;
    if (this.tour) {
      this.#tourStep(dt);
      return;
    }
    if (this.fly) {
      const f = this.fly;
      f.k = Math.min(1, f.k + dt / f.dur);
      const e = ease(f.k);
      this.cam.position.lerpVectors(f.p0, f.p1, e);
      c.target.lerpVectors(f.t0, f.t1, e);
      if (f.k >= 1) this.fly = null;
    }
    if (this.mode === "in") {
      const P = this.w.sim.plan;
      const t = c.target;
      const X = P.w / 2 + 1;
      const Z = P.d / 2 + 1;
      const bx = Math.max(-X, Math.min(X, t.x)) - t.x;
      const bz = Math.max(-Z, Math.min(Z, t.z)) - t.z;
      t.x += bx;
      t.z += bz;
      this.cam.position.x += bx;
      this.cam.position.z += bz;
      t.y = Math.max(0, Math.min(2.2, t.y));
    }
    c.update();
    if (this.mode === "in" && this.cam.position.y < 0.4) this.cam.position.y = 0.4;
    this.#shadow(c.target, this.cam.position.distanceTo(c.target) * 0.5);
  }
  #tourStep(dt) {
    const T = this.tour;
    const n = T.d.length;
    const S = T.d.reduce((a, b) => a + b, 0);
    T.t += dt;
    // 起步和停下都是慢慢来
    const e = 1.8;
    const v = S / (S - e);
    const k = Math.min(T.t, S);
    let t =
      k < e
        ? (v * k * k) / (2 * e)
        : k < S - e
          ? v * (k - e / 2)
          : S - (v * (S - k) ** 2) / (2 * e);
    t = Math.min(t, S - 1e-4);
    let i = 0;
    while (i < n - 1 && t > T.d[i]) t -= T.d[i++];
    const u = Math.min(1, (i + Math.min(1, t / T.d[i])) / n);
    T.p.getPoint(u, this.cam.position);
    T.q.getPoint(u, this.c.target);
    this.cam.lookAt(this.c.target);
    this.#shadow(V(0, 0, 0), 99);
    if (T.t < S) return;
    this.tour = null;
    this.#limits("in");
    this.moved = false;
    T.onEnd?.();
  }
  /** 阴影只算镜头附近的范围，看近处时更清楚 */
  #shadow(p, ext) {
    const P = this.w.sim.plan;
    const full = Math.max(P.w, P.d * 1.2) / 2 + 2.2;
    const e = ext >= full * 0.8 ? full : Math.max(5, Math.ceil(ext));
    this.w.focus.set(e === full ? 0 : p.x, 0, e === full ? 0 : p.z);
    this.w.extent = e;
  }
  dispose() {
    this.c.dispose();
  }
}
