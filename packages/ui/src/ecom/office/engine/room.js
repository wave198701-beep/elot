// 小办公室：由平面数据生成房间与家具。外墙会在镜头转到背后时自动隐藏，方便看清室内。
import * as THREE from "three";
import { Builder } from "./builder.js";
import { U, inject } from "./env.js";
import * as TX from "./textures.js";
import { makeRng } from "./rng.js";
import { TEAMS, ROLE } from "./roles.js";
import { C, H, DH, BOOKS, poster } from "./room-kit.js";
import { drawItem } from "./room-items.js";
const PI = Math.PI;
/** 每人屏幕上画哪一格示意图 */
const SCREEN = {
  manager: 14,
  analyst: 4,
  competitor: 9,
  service: 8,
  finance: 6,
  ops: 2,
  price: 7,
  design: 3,
};
export class Room {
  constructor(scene, plan, shared, labels) {
    this.labels = labels;
    this.scene = scene;
    this.plan = plan;
    this.g = new THREE.Group();
    scene.add(this.g);
    this.r = makeRng(plan.id * 17 + 3);
    this.sh = shared;
    this.b = new Builder();
    this.gl = new Builder();
    this.walls = [];
    this.screens = [];
    this.lampAt = [];
    this.own = [];
    this.drawFloor();
    this.drawWalls();
    for (const d of plan.desks) this.desk(d);
    for (const i of plan.items) drawItem(this, i);
    this.drawLamps();
    this.drawCeiling();
    this.drawScreens();
    this.statusLamps();
    const m = this.b.build(shared.mat);
    m.renderOrder = -2;
    this.g.add(m);
    this.own.push(m.geometry);
    if (this.gl.pos.length) {
      const q = this.gl.build(shared.glass, { cast: false, receive: false });
      q.renderOrder = 5;
      this.g.add(q);
      this.own.push(q.geometry);
    }
    this.tris = this.b.ix.length / 3;
    this.b = this.gl = null;
    const w = plan.w / 2 + 3,
      d = plan.d / 2 + 3,
      rect = [-w, -d, w * 2, d * 2];
    this.rect = rect;
    this.ao = TX.aoTexture(rect, plan.obstacles);
    this.lamp = TX.lampTexture(
      rect,
      C.lamp ? plan.lamps.map((l) => ({ ...l, color: C.lamp })) : plan.lamps,
      plan.bounds,
    );
  }
  activate() {
    const [x, z, w, h] = this.rect;
    U.uRect.value.set(x, z, 1 / w, 1 / h);
    U.uAO.value = this.ao;
    U.uLampMap.value = this.lamp;
    this.g.visible = true;
  }
  dispose() {
    this.scene.remove(this.g);
    for (const q of this.own) q.dispose?.();
    this.ao.dispose();
    this.lamp.dispose();
  }
  plane(x0, x1, z0, z1, y, name, o = {}) {
    const t = TX.floorTexture(name),
      s = (o.s || 1) * t.userData.size,
      g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(-PI / 2);
    const uv = g.attributes.uv,
      p = g.attributes.position;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (p.getX(i) + (x0 + x1) / 2) / s, -(p.getZ(i) + (z0 + z1) / 2) / s);
    const m = new THREE.Mesh(g, this.sh.floor(name));
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.g.add(m);
    this.own.push(g);
    return m;
  }
  drawFloor() {
    const { w, d } = this.plan,
      b = this.b;
    this.plane(-w / 2, w / 2, -d / 2, d / 2, 0, C.floor, { s: 0.75 });
    const k = this.plan.zones.find((z) => z.id === "kitchen");
    this.plane(k.x0, w / 2, k.z0 + 0.25, d / 2, 0.006, C.kitchen, { s: 0.7 });
    b.box(k.x0, 0, (k.z0 + 0.25 + d / 2) / 2, 0.03, 0.012, d / 2 - k.z0 - 0.25, C.oakD);
  }
  // ---------- 墙与窗 ----------
  drawWalls() {
    const { w, d, door } = this.plan,
      T = 0.14;
    const side = (name, len, holes, place, opt = {}) => {
      const b = new Builder(),
        g = new Builder();
      holes = holes.sort((p, q) => p.a - q.a);
      let x = -len / 2;
      const col = opt.c || C.wall;
      const seg = (a0, a1, y0, y1) => {
        if (a1 - a0 > 0.005 && y1 - y0 > 0.005)
          b.box((a0 + a1) / 2, y0, -T / 2, a1 - a0, y1 - y0, T, col);
      };
      for (const h of holes) {
        seg(x, h.a, 0, H);
        seg(h.a, h.b, 0, h.y0);
        seg(h.a, h.b, h.y1, H);
        x = h.b;
        const cx = (h.a + h.b) / 2,
          L = h.b - h.a,
          hh = h.y1 - h.y0;
        if (h.door) {
          b.box(h.a - 0.03, 0, -T / 2, 0.06, h.y1, T + 0.05, C.steel);
          b.box(h.b + 0.03, 0, -T / 2, 0.06, h.y1, T + 0.05, C.steel);
          b.box(cx, h.y1, -T / 2, L + 0.12, 0.06, T + 0.05, C.steel);
          g.box(h.a + L * 0.25, 0.04, 0.42, 0.02, h.y1 - 0.08, L * 0.48, "#fff");
          b.box(h.a + 0.02, 0.0, 0.42, 0.04, 0.05, L * 0.5, C.steel);
          b.box(h.a + 0.02, h.y1 - 0.05, 0.42, 0.04, 0.05, L * 0.5, C.steel);
          continue;
        }
        g.box(cx, h.y0, -T / 2, L, hh, 0.012, "#fff");
        const fr = (px, py, sw, sh, dp = 0.05) => b.box(px, py, -T / 2, sw, sh, dp, C.steel);
        fr(cx, h.y0 - 0.005, L, 0.04);
        fr(cx, h.y1 - 0.035, L, 0.04);
        fr(h.a + 0.02, h.y0, 0.04, hh);
        fr(h.b - 0.02, h.y0, 0.04, hh);
        const n = Math.max(1, Math.round(L / 0.85));
        for (let i = 1; i < n; i++) fr(h.a + (L * i) / n, h.y0, 0.028, hh);
        fr(cx, h.y0 + hh * 0.68, L, 0.026);
        b.box(cx, h.y0 - 0.045, 0.045, L + 0.12, 0.045, 0.17, C.trim, { r: 0.012 });
        if (h.plants)
          for (let i = 0; i < h.plants; i++) {
            b.push(h.a + (L * (i + 0.5)) / h.plants, h.y0, 0.05);
            this.pot(b, 0.055, 0.07, i);
            b.pop();
          }
      }
      seg(x, len / 2, 0, H);
      b.box(0, H, -T / 2, len + T * 2, 0.05, T + 0.04, C.trim);
      b.box(0, 0, 0.012, len, 0.07, 0.024, C.trim);
      for (const h of holes)
        if (h.door) {
          /* 门洞处不做踢脚线：用地垫盖住 */ b.box(
            (h.a + h.b) / 2,
            0.005,
            0.5,
            h.b - h.a - 0.2,
            0.012,
            0.62,
            C.navy,
            { r: 0.005 },
          );
        }
      opt.extra?.(b, g);
      const m = b.build(this.sh.mat),
        q = g.build(this.sh.glass, { cast: false, receive: false });
      q.renderOrder = 5;
      if (opt.noCast) m.castShadow = false;
      const G = new THREE.Group();
      G.add(m, q);
      place(G);
      G.updateMatrixWorld(true);
      m.matrixWorldNeedsUpdate = q.matrixWorldNeedsUpdate = true;
      this.g.add(G);
      this.own.push(m.geometry, q.geometry);
      const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(G.quaternion),
        pos = G.position.clone();
      this.walls.push({ name, G, m, nrm, pos, noCast: opt.noCast });
    };
    const north = this.plan.win.map(([a, b]) => ({ a, b, y0: 0.72, y1: 2.0, plants: 0 }));
    side(
      "n",
      w,
      north,
      (G) => {
        G.position.set(0, 0, -d / 2);
      },
      {
        extra: (b) => {
          const t = this.plan.panel;
          b.box((t[0] + t[1]) / 2, 0.07, 0.004, t[1] - t[0], H - 0.07, 0.012, C.teal);
        },
      },
    );
    const we = (skip) => {
      const n = Math.floor((d - 1.2) / 2.4),
        out = [],
        L = (d - 1.2) / n;
      for (let i = 0; i < n; i++) {
        const a = -d / 2 + 0.6 + i * L + 0.22;
        out.push({ a, b: a + L - 0.44, y0: 0.62, y1: 2.0, plants: (i + skip) % 2 ? 3 : 0 });
      }
      return out;
    };
    side(
      "w",
      d,
      we(0),
      (G) => {
        G.position.set(-w / 2, 0, 0);
        G.rotation.y = PI / 2;
      },
      { noCast: false },
    );
    side("e", d, we(1), (G) => {
      G.position.set(w / 2, 0, 0);
      G.rotation.y = -PI / 2;
    });
    const sh = [{ a: -door[1], b: -door[0], y0: 0, y1: 1.95, door: true }];
    {
      const from = door[1] + 0.7,
        n = Math.max(1, Math.floor((w / 2 - 0.4 - from) / 2.6)),
        L = (w / 2 - 0.4 - from) / n;
      for (let i = 0; i < n; i++)
        sh.push({ a: -(from + (i + 1) * L - 0.25), b: -(from + i * L + 0.25), y0: 0.62, y1: 2.0 });
    }
    side(
      "s",
      w,
      sh,
      (G) => {
        G.position.set(0, 0, d / 2);
        G.rotation.y = PI;
      },
      { noCast: true },
    );
  }
  drawCeiling() {
    const { w, d } = this.plan,
      b = new Builder();
    const n = Math.round(w / 2);
    for (let i = 1; i < n; i++)
      b.box(-w / 2 + (i * w) / n, H - 0.11, 0, 0.1, 0.14, d, C.oak, { r: 0.01 });
    const m = b.build(this.sh.mat, { cast: false, receive: false });
    const sl = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.04, d),
      (this.ceilM = new THREE.MeshStandardMaterial({
        color: C.trim,
        emissive: C.trim,
        roughness: 1,
      })),
    );
    sl.position.y = H + 0.05;
    m.add(sl);
    m.matrixAutoUpdate = true;
    this.ceil = m;
    m.visible = false;
    this.g.add(m);
    this.own.push(m.geometry, sl.geometry, this.ceilM);
  }
  drawLamps() {
    const b = new Builder();
    for (const l of this.plan.lamps) {
      if (l.long) {
        b.box(l.x, 1.86, l.z, l.long, 0.05, 0.11, C.steel, { r: 0.02 });
        b.box(l.x, 1.853, l.z, l.long - 0.06, 0.012, 0.075, "#FFE6C2", { glow: 2.2 });
        for (const s of [-1, 1])
          b.cyl(l.x + s * l.long * 0.42, 1.9, l.z, 0.005, 0.005, H - 1.9, C.steel, { seg: 5 });
      } else if ((l.i ?? 1) >= 1) {
        b.cyl(l.x, 1.95, l.z, 0.005, 0.005, H - 1.95, C.steel, { seg: 5 });
        b.cyl(l.x, 1.8, l.z, 0.035, 0.15, 0.13, (l.x * 7) % 2 > 0 ? C.mustard : C.white, {
          seg: 24,
          open: true,
        });
        b.cyl(l.x, 1.93, l.z, 0.03, 0.036, 0.035, C.steel, { seg: 14 });
        b.ball(l.x, 1.82, l.z, 0.05, "#FFE6C2", { smooth: 1, seg: 14, glow: 2.4 });
      }
    }
    const m = b.build(this.sh.mat, { cast: false });
    m.visible = false;
    this.lampM = m;
    this.g.add(m);
    this.own.push(m.geometry);
  }
  // ---------- 工位 ----------
  chair(b, col, o = {}) {
    // 面向 -z 的转椅
    const y = 0.3;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2;
      b.box(Math.sin(a) * 0.09, 0.028, Math.cos(a) * 0.09, 0.026, 0.018, 0.18, C.steel, { ry: a });
      b.ball(Math.sin(a) * 0.175, 0.02, Math.cos(a) * 0.175, 0.02, "#20272C", {
        smooth: 1,
        seg: 8,
      });
    }
    b.cyl(0, 0.04, 0, 0.02, 0.024, 0.2, C.grey, { seg: 10 });
    b.box(0, y - 0.06, 0, 0.36, 0.06, 0.35, col, { r: 0.028 });
    b.box(0, y + 0.0, 0.165, 0.045, 0.16, 0.022, C.steel, { rx: 0.12 });
    b.box(0, y + 0.1, 0.2, 0.33, 0.3, 0.045, col, { r: 0.022, rx: 0.13 });
    if (o.arms)
      for (const s of [-1, 1]) {
        b.box(s * 0.19, y - 0.03, 0.02, 0.02, 0.14, 0.025, C.steel);
        b.box(s * 0.19, y + 0.1, 0.0, 0.045, 0.022, 0.2, C.steel, { r: 0.01 });
      }
  }
  desk(d) {
    const b = this.b,
      R = ROLE[d.role],
      col = TEAMS[R.team].color;
    const W = d.w - 0.05,
      D = d.d - 0.03;
    b.push(d.x, 0, d.z, d.rot);
    const top = d.style === "lead" ? C.lead : C.oakL;
    b.box(0, DH - 0.035, 0, W, 0.035, D, top, { r: 0.012 });
    for (const s of [-1, 1]) {
      b.box(s * (W / 2 - 0.09), 0, D / 2 - 0.09, 0.032, DH - 0.035, 0.032, C.steel, { r: 0.006 });
      b.box(s * (W / 2 - 0.09), 0, -D / 2 + 0.09, 0.032, DH - 0.035, 0.032, C.steel, { r: 0.006 });
      b.box(s * (W / 2 - 0.09), DH - 0.075, 0, 0.026, 0.026, D - 0.2, C.steel);
    }
    b.box(W / 2 - 0.24, 0.05, -0.03, 0.27, 0.4, 0.42, C.white, { r: 0.012 });
    for (let i = 0; i < 3; i++) {
      b.box(W / 2 - 0.24, 0.08 + i * 0.125, 0.182, 0.245, 0.11, 0.008, "#E8EDEB", { r: 0.004 });
      b.box(W / 2 - 0.24, 0.135 + i * 0.125, 0.189, 0.08, 0.01, 0.012, col);
    }
    b.box(0, DH - 0.18, -D / 2 + 0.05, W - 0.5, 0.13, 0.014, col);
    // 键盘鼠标垫
    b.box(0, DH, 0.24, 0.5, 0.004, 0.2, "#38454D", { r: 0 });
    b.box(-0.03, DH + 0.004, 0.24, 0.32, 0.013, 0.11, "#F3F6F6", { r: 0.005 });
    for (let i = 0; i < 4; i++)
      b.box(-0.03, DH + 0.017, 0.2 + i * 0.026, 0.3, 0.005, 0.019, i === 3 ? "#C8D2D5" : "#DDE4E6");
    b.box(0.2, DH + 0.004, 0.25, 0.042, 0.018, 0.066, "#F3F6F6", { r: 0.009 });
    const mon = (x, z, ry, mw, mh, cell) => {
      b.push(x, DH, z, ry);
      b.box(0, 0, -0.03, 0.17, 0.01, 0.12, C.steel, { r: 0.005 });
      b.box(0, 0, -0.05, 0.03, 0.15, 0.02, C.steel);
      b.box(0, 0.09, -0.018, mw + 0.022, mh + 0.022, 0.022, "#20282E", { r: 0.008 });
      b.pop();
      const wx = d.x + (x * Math.cos(d.rot) + z * Math.sin(d.rot)),
        wz = d.z + (-x * Math.sin(d.rot) + z * Math.cos(d.rot));
      this.screens.push({
        role: d.role,
        x: wx,
        y: DH + 0.101 + mh / 2,
        z: wz,
        ry: d.rot + ry,
        w: mw,
        h: mh,
        cell,
        off: 0.0,
      });
    };
    const c = SCREEN[d.role] ?? 0;
    if (d.role === "design") mon(0, -0.17, 0, 0.66, 0.36, c);
    else if (d.role === "analyst") {
      mon(-0.235, -0.15, 0.2, 0.43, 0.27, c);
      mon(0.235, -0.15, -0.2, 0.43, 0.27, 6);
    } else mon(0, -0.16, 0, 0.5, 0.31, c);
    // 个人物品
    const kit = {
      manager: () => {
        this.lampDesk(b, -W / 2 + 0.17, -0.2, C.mustard);
        this.stack(b, W / 2 - 0.2, 0.12, 3);
        b.box(-W / 2 + 0.2, DH, 0.2, 0.2, 0.014, 0.15, "#7A4B35", { r: 0.004 });
      },
      analyst: () => {
        for (const [i, q] of ["#D9574F", "#FFFFFF", "#24425C"].entries()) {
          b.cyl(W / 2 - 0.24 + i * 0.07, DH, -0.18, 0.0035, 0.0035, 0.17, C.grey, { seg: 5 });
          b.box(W / 2 - 0.212 + i * 0.07, DH + 0.12, -0.18, 0.055, 0.042, 0.004, q);
        }
        this.stack(b, -W / 2 + 0.17, -0.1, 3);
      },
      competitor: () => {
        b.push(-W / 2 + 0.16, DH, -0.17);
        this.pot(b, 0.05, 0.07, 3, "snake");
        b.pop();
        this.mug(b, W / 2 - 0.17, 0.08, "#D85A30");
      },
      service: () => {
        this.lampDesk(b, W / 2 - 0.17, -0.18, "#1D9E75");
        for (let i = 0; i < 3; i++)
          b.box(
            -W / 2 + 0.17,
            DH,
            -0.2 + i * 0.05,
            0.12,
            0.06 + i * 0.012,
            0.012,
            ["#FFF", "#F6C445", "#1D9E75"][i],
          );
      },
      finance: () => {
        this.stack(b, -W / 2 + 0.16, -0.12, 7);
        this.stack(b, W / 2 - 0.17, -0.1, 6);
      },
      ops: () => {
        for (const [x, z, h, q] of [
          [0, 0, 0.09, "#D9A866"],
          [0.09, 0.02, 0.06, "#C99655"],
        ])
          b.box(W / 2 - 0.24 + x, DH, -0.12 + z, 0.085, h, 0.09, q);
        this.mug(b, -W / 2 + 0.17, -0.05, "#BA7517");
      },
      price: () => {
        for (let i = 0; i < 6; i++)
          b.box(
            -W / 2 + 0.13 + (i % 3) * 0.05,
            DH + (i > 2 ? 0.045 : 0),
            -0.15,
            0.045,
            0.045,
            0.045,
            BOOKS[i],
            { r: 0.006 },
          );
        this.stack(b, W / 2 - 0.17, -0.1, 3);
      },
      design: () => {
        for (let i = 0; i < 5; i++)
          b.box(
            W / 2 - 0.2 + (i % 2) * 0.02,
            DH + i * 0.004,
            0.08,
            0.13,
            0.004,
            0.17,
            ["#E2656B", "#E9B44C", "#2F7F86", "#8A6BB5", "#fff"][i],
            { ry: i * 0.16 - 0.3 },
          );
        this.cup(b, -W / 2 + 0.16, -0.12);
      },
    };
    kit[d.role]?.();
    this.lampAt.push({
      role: d.role,
      x: d.x + (W / 2 - 0.06) * Math.cos(d.rot) - (D / 2 - 0.06) * Math.sin(d.rot),
      z: d.z - (W / 2 - 0.06) * Math.sin(d.rot) - (D / 2 - 0.06) * Math.cos(d.rot),
    });
    b.push(0, 0, d.d / 2 + 0.2);
    this.chair(b, d.style === "lead" ? C.navy : col, { arms: d.style === "lead" });
    b.pop();
    b.pop();
  }
  mug(b, x, z, c) {
    b.cyl(x, DH, z, 0.027, 0.024, 0.06, c, { seg: 16 });
    b.cyl(x, DH + 0.056, z, 0.022, 0.022, 0.003, "#5B3A24", { seg: 16 });
    b.torus(x + 0.032, DH + 0.032, z, 0.015, 0.0045, c, { seg: 14 });
  }
  cup(b, x, z) {
    b.cyl(x, DH, z, 0.03, 0.027, 0.075, C.navy, { seg: 14 });
    for (let i = 0; i < 6; i++)
      b.cyl(
        x + Math.sin(i) * 0.013,
        DH + 0.03,
        z + Math.cos(i * 2) * 0.013,
        0.004,
        0.004,
        0.1 + (i % 3) * 0.012,
        BOOKS[i],
        { seg: 5, rz: Math.sin(i * 1.7) * 0.18, rx: Math.cos(i * 2.3) * 0.18 },
      );
  }
  stack(b, x, z, n) {
    let y = DH;
    for (let i = 0; i < n; i++) {
      const h = 0.016 + this.r() * 0.013;
      b.box(x, y, z, 0.13 + this.r() * 0.02, h, 0.18 + this.r() * 0.02, this.r.pick(BOOKS), {
        r: 0.004,
        ry: (this.r() - 0.5) * 0.4,
      });
      y += h;
    }
  }
  globe(b, x, z) {
    b.cyl(x, DH, z, 0.035, 0.04, 0.012, C.oakD, { seg: 16 });
    b.cyl(x, DH, z, 0.005, 0.005, 0.05, C.grey, { seg: 6 });
    b.ball(x, DH + 0.105, z, 0.058, "#4FA3C7", { smooth: 1, seg: 18 });
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        e = Math.sin(i * 1.9) * 0.8;
      b.ball(
        x + Math.sin(a) * Math.cos(e) * 0.044,
        DH + 0.105 + Math.sin(e) * 0.044,
        z + Math.cos(a) * Math.cos(e) * 0.044,
        0.021,
        "#7DB567",
        { smooth: 1, seg: 8 },
      );
    }
    b.torus(x, DH + 0.105, z, 0.066, 0.004, C.mustard, { seg: 28, ry: 0.5 });
  }
  lampDesk(b, x, z, c) {
    b.cyl(x, DH, z, 0.045, 0.05, 0.014, C.steel, { seg: 18 });
    b.box(x, DH + 0.01, z, 0.012, 0.18, 0.012, C.steel, { rz: 0.2 });
    b.box(x - 0.005, DH + 0.18, z + 0.02, 0.01, 0.012, 0.11, C.steel);
    b.cyl(x - 0.005, DH + 0.145, z + 0.08, 0.02, 0.048, 0.055, c, { seg: 18, open: true });
    b.ball(x - 0.005, DH + 0.155, z + 0.08, 0.02, "#FFE6C2", { smooth: 1, glow: 2 });
  }
  /** 小盆栽 */
  pot(b, R, h, i, kind) {
    const c = C.pot[i % 4],
      r = this.r;
    b.cyl(0, 0, 0, R, R * 0.78, h, c, { seg: 18 });
    b.cyl(0, h - 0.006, 0, R * 0.9, R * 0.9, 0.004, "#4B3A2C", { seg: 16 });
    kind ||= ["fern", "cactus", "flower", "snake"][i % 4];
    if (kind === "cactus") {
      b.ball(0, h + R * 0.8, 0, R * 0.72, "#5FA25E", { smooth: 1, sy: 1.35, seg: 14 });
      b.ball(R * 0.6, h + R * 1.1, 0, R * 0.32, "#6DB06A", { smooth: 1, sy: 1.3 });
      b.ball(0, h + R * 1.75, 0, R * 0.2, "#F29BB4", { smooth: 1 });
    } else if (kind === "snake")
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9;
        b.box(
          Math.sin(a) * R * 0.4,
          h,
          Math.cos(a) * R * 0.4,
          R * 0.34,
          R * (2.2 + r() * 1.4),
          R * 0.08,
          k % 2 ? "#4E8F52" : "#79B567",
          { ry: a, rx: 0.16, r: R * 0.035 > 0.004 ? 0.004 : 0 },
        );
      }
    else {
      for (let k = 0; k < 13; k++) {
        const a = k * 2.4,
          q = 0.3 + r() * 0.7;
        b.ball(
          Math.sin(a) * R * q * 1.2,
          h + R * (0.45 + (1 - q) * 1.5 + r() * 0.3),
          Math.cos(a) * R * q * 1.2,
          R * 0.42,
          r.pick(C.leaf),
          { smooth: 1, seg: 7, sy: 0.55, ry: a, rx: 0.5 },
        );
      }
      if (kind === "flower")
        for (let k = 0; k < 6; k++) {
          const a = k * 1.1;
          b.ball(
            Math.sin(a) * R * 0.85,
            h + R * (1.7 + r() * 0.5),
            Math.cos(a) * R * 0.85,
            R * 0.27,
            r.pick(["#F29BB4", "#F6C445", "#E2656B", "#FFFFFF"]),
            { smooth: 1, seg: 8 },
          );
        }
    }
  }
  drawScreens() {
    // 屏幕：正在干活的人那块才亮
    const n = this.screens.length,
      g = new THREE.PlaneGeometry(1, 1),
      at = this.sh.atlas;
    const cell = new Float32Array(n),
      lit = (this.lit = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(0.2), 1));
    this.screens.forEach((s, i) => {
      cell[i] = s.cell;
    });
    g.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 1));
    g.setAttribute("aLit", lit);
    const m = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { map: { value: at } },
        vertexShader:
          "attribute float aCell, aLit; varying vec2 vU; varying float vL; void main(){ vU = (uv + vec2(mod(aCell, 4.0), 3.0 - floor(aCell / 4.0 + 0.01))) / 4.0; vL = aLit; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform sampler2D map; varying vec2 vU; varying float vL; void main(){ vec3 c = texture2D(map, vU).rgb; gl_FragColor = vec4(mix(vec3(0.045, 0.06, 0.07), c, vL), 1.0);\n#include <colorspace_fragment>\n}",
      }),
      n,
    );
    const o = new THREE.Object3D();
    this.screens.forEach((s, i) => {
      o.position.set(s.x + Math.sin(s.ry) * -0.004, s.y, s.z + Math.cos(s.ry) * -0.004);
      o.rotation.set(0, s.ry, 0);
      o.scale.set(s.w, s.h, 1);
      o.translateZ(0.0015);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.frustumCulled = false;
    this.g.add(m);
    this.own.push(g, m.material);
    const pn = (d, w, h, tilt = 0) => {
      const p = TX.panel(w, h),
        k = new THREE.Mesh(
          new THREE.PlaneGeometry(d.w, d.h),
          inject(new THREE.MeshStandardMaterial({ map: p.t, roughness: 0.6 }), {}),
        );
      k.position.set(d.x, d.y, d.z);
      k.rotation.x = tilt;
      k.receiveShadow = true;
      this.g.add(k);
      this.own.push(k.geometry, k.material, p.t);
      return p;
    };
    this.wallP = pn(
      { ...this.wall, z: this.wall.z + 0.0 },
      Math.round(this.wall.w * 260),
      Math.round(this.wall.h * 260),
    );
    {
      const p = pn(this.plate, 480, 95, -0.2);
      const { x } = p;
      this.g.children.at(-1).rotation.set(0.2, PI, 0, "YXZ");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, 480, 95);
      x.fillStyle = "#24425C";
      x.font = `700 58px ${TX.FONT}`;
      x.textAlign = "center";
      x.fillText(this.labels.desk, 240, 68);
      p.done();
    }
    if (this.stage) {
      const p = pn(this.stage, Math.round(this.stage.w * 220), Math.round(this.stage.h * 220)),
        { x, w: PW, h: PH } = p;
      poster(x, PW, PH, this.labels.poster);
      p.done();
    }
    for (const s of this.boothSigns || []) {
      const p = pn({ ...s, h: 0.11, z: s.z + 0.002 }, 360, 48);
      p.x.fillStyle = "#E9B44C";
      p.x.fillRect(0, 0, 360, 48);
      p.x.fillStyle = "#1E323F";
      p.x.font = `700 36px ${TX.FONT}`;
      p.x.textAlign = "center";
      p.x.fillText(s.text, 180, 37);
      p.done();
    }
    // 审批台上的文件（一份 = 一件等你批）和资料架上的书
    const stack = (max, w, h, d) => {
      const q = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), this.sh.plain, max);
      q.count = 0;
      q.castShadow = true;
      q.frustumCulled = false;
      this.g.add(q);
      this.own.push(q.geometry);
      return q;
    };
    this.inboxM = stack(12, 0.25, 0.018, 0.19);
    this.bookM = stack(60, 1, 1, 1);
    if (this.phone) {
      this.phoneL = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 14, 10),
        new THREE.MeshBasicMaterial({ color: "#59666C" }),
      );
      this.phoneL.position.set(this.phone.x + 0.42, this.phone.y + 0.17, this.phone.z - 0.1);
      this.g.add(this.phoneL);
      this.own.push(this.phoneL.geometry, this.phoneL.material);
    }
  }
  /** 桌角的状态灯：颜色由 sim 给 */
  statusLamps() {
    const n = this.lampAt.length,
      geo = new THREE.SphereGeometry(0.032, 16, 12),
      m = (this.stateM = new THREE.InstancedMesh(
        geo,
        new THREE.MeshBasicMaterial({ toneMapped: false }),
        n,
      )),
      o = new THREE.Object3D();
    this.lampAt.forEach((q, i) => {
      o.position.set(q.x, DH + 0.03, q.z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, new THREE.Color("#8A949B"));
    });
    m.frustumCulled = false;
    this.g.add(m);
    this.own.push(geo, m.material);
  }
  /** 根据真实状态刷新会变的部分 */
  sync(sim) {
    const c = (this._c ||= new THREE.Color()),
      o = (this._o ||= new THREE.Object3D());
    this.screens.forEach((s, i) => {
      this.lit.array[i] = sim.screenOf(s.role);
    });
    this.lit.needsUpdate = true;
    this.lampAt.forEach((q, i) => this.stateM.setColorAt(i, c.set(sim.lampOf(q.role))));
    this.stateM.instanceColor.needsUpdate = true;
    const list = sim.papers();
    this.inboxM.count = Math.min(12, list.length);
    for (let i = 0; i < this.inboxM.count; i++) {
      o.position.set(this.inbox.x, this.inbox.y + 0.009 + i * 0.017, this.inbox.z);
      o.rotation.set(0, Math.sin(i * 2.3) * 0.08, 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      this.inboxM.setMatrixAt(i, o.matrix);
      this.inboxM.setColorAt(i, c.set(TEAMS[ROLE[list[i]].team].color));
    }
    this.inboxM.instanceMatrix.needsUpdate = true;
    if (this.inboxM.instanceColor) this.inboxM.instanceColor.needsUpdate = true;
    if (this.booked) return;
    this.booked = true;
    const n = (this.bookM.count = Math.min(this.books.length, 60));
    for (let i = 0; i < n; i++) {
      const q = this.books[i];
      o.position.set(q.x, q.y + q.h / 2, q.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(q.w, q.h, 0.17);
      o.updateMatrix();
      this.bookM.setMatrixAt(i, o.matrix);
      this.bookM.setColorAt(i, c.set(BOOKS[i % BOOKS.length]));
    }
    this.bookM.instanceMatrix.needsUpdate = true;
    if (this.bookM.instanceColor) this.bookM.instanceColor.needsUpdate = true;
  }
  /** 镜头在墙外时隐藏那面墙；进到室内时全部显示并加上天花板 */
  cut(cam) {
    const { w, d } = this.plan,
      inside = Math.abs(cam.x) < w / 2 && Math.abs(cam.z) < d / 2 && cam.y < H;
    this.ceil.visible = this.lampM.visible = inside;
    if (inside) this.ceilM.emissiveIntensity = 0.42 - 0.24 * U.uNight.value;
    for (const q of this.walls)
      q.G.visible = inside || (cam.x - q.pos.x) * q.nrm.x + (cam.z - q.pos.z) * q.nrm.z > 0.05;
    this.cutKey = inside + this.walls.map((q) => +q.G.visible).join("");
    return inside;
  }
}
export function sharedMaterials() {
  const mat = inject(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }),
    { glow: true },
  );
  const glass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uNight: U.uNight, uSky: U.uSky },
    vertexShader:
      "varying vec3 vP, vN; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }",
    fragmentShader:
      "varying vec3 vP, vN; uniform float uNight; uniform vec3 uSky; void main(){ vec3 v = normalize(cameraPosition - vP); float f = pow(1.0 - abs(dot(v, normalize(vN))), 3.0); vec3 c = mix(vec3(0.80, 0.92, 0.94), uSky, 0.3 + 0.4 * f) * (1.0 - uNight * 0.5); float s = smoothstep(0.93, 0.95, sin((vP.x + vP.z) * 2.2 + vP.y * 2.0)) * 0.05; gl_FragColor = vec4(c, 0.10 + 0.38 * f + s);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  });
  const fl = {};
  return {
    mat,
    glass,
    plain: inject(new THREE.MeshStandardMaterial({ roughness: 0.7 }), {}),
    atlas: TX.screenAtlas(),
    floor: (n) =>
      (fl[n] ||= inject(
        new THREE.MeshStandardMaterial({
          map: TX.floorTexture(n),
          roughness: { terrazzo: 0.35, tech: 0.3, wet: 0.18, marble: 0.3 }[n] ?? 0.62,
        }),
        { floor: true },
      )),
  };
}
