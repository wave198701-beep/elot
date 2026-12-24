// 平面数据。单位米；x 向东，z 向南，原点在房间中心。yaw = 0 时人面向 +z（南）。
// 寻路、工位、家具、灯光全部从这里生成。
const PI = Math.PI;
export const DESK_D = 0.85;
function maker(id, W, D, door) {
  const X = (x) => x - W / 2,
    Z = (y) => y - D / 2;
  const P = {
    id,
    w: W,
    d: D,
    door: [X(door[0]), X(door[1])],
    desks: [],
    items: [],
    spots: [],
    obstacles: [],
    zones: [],
    lamps: [],
    teams: [],
  };
  const loc = (cx, cz, rot, lx, lz) => [
    cx + lx * Math.cos(rot) + lz * Math.sin(rot),
    cz - lx * Math.sin(rot) + lz * Math.cos(rot),
  ];
  const obs = (x0, z0, x1, z1) =>
    P.obstacles.push({
      x0: Math.min(x0, x1),
      z0: Math.min(z0, z1),
      x1: Math.max(x0, x1),
      z1: Math.max(z0, z1),
    });
  const obc = (cx, cz, w, d, rot = 0) => {
    const q = Math.round(Math.abs(rot) / (PI / 2)) % 2,
      a = q ? d : w,
      b = q ? w : d;
    obs(cx - a / 2, cz - b / 2, cx + a / 2, cz + b / 2);
  };
  const spot = (kind, x, z, yaw, pose, ax, az, o = {}) => {
    const s = {
      id: `${kind}${P.spots.length}`,
      kind,
      x,
      z,
      yaw,
      pose,
      ax: ax ?? x,
      az: az ?? z,
      ...o,
    };
    P.spots.push(s);
    return s;
  };
  const item = (type, x, z, rot = 0, o = {}) => {
    P.items.push({ type, x, z, rot, ...o });
  };
  const A = {
    P,
    X,
    Z,
    item,
    spot,
    obs,
    obc,
    loc,
    zone: (zid, name, x, y, w, h) =>
      P.zones.push({ id: zid, name, x0: X(x), z0: Z(y), x1: X(x + w), z1: Z(y + h) }),
    /** cx,cy 为桌面中心（平面图坐标）；rot 0 = 人坐在南侧朝北 */
    desk(role, cx, cy, rot, w = 1.7, d = DESK_D, style = "std", o = {}) {
      const x = X(cx),
        z = Z(cy),
        [sx, sz] = loc(x, z, rot, 0, d / 2 + 0.2),
        [ax, az] = loc(x, z, rot, 0, d / 2 + 0.72),
        [vx, vz] = loc(x, z, rot, o.vx ?? 0.62, d / 2 + 0.62);
      const k = {
        role,
        x,
        z,
        rot,
        w,
        d,
        style,
        seat: {
          id: `desk-${role}`,
          kind: "desk",
          x: sx,
          z: sz,
          yaw: PI + rot,
          ax,
          az,
          pose: "type",
        },
        visitor: { x: vx, z: vz, yaw: Math.atan2(sx - vx, sz - vz) },
      };
      P.desks.push(k);
      obc(x, z, w, d, rot);
      obc(sx, sz, 0.34, 0.3, rot);
      if (o.submit) {
        const [ux, uz] = loc(x, z, rot, 0, -(d / 2 + 0.34));
        k.submit = {
          id: `submit-${role}`,
          dynamic: true,
          kind: "submit",
          x: ux,
          z: uz,
          ax: ux,
          az: uz,
          yaw: rot,
          pose: "give",
        };
      }
      return k;
    },
    taskwall(x, w) {
      item("taskwall", X(x + w / 2), Z(0.09), 0, { w });
      obs(X(x), Z(0), X(x + w), Z(0.2));
      const n = Math.max(3, Math.round(w / 1.5));
      for (let i = 0; i < n; i++) {
        const px = X(x + (w * (i + 0.5)) / n);
        spot("wall", px, Z(0.58), PI, "write", px, Z(0.78), { label: "更新任务墙" });
      }
    },
    library(x, y, w, d = 0.45) {
      item("library", X(x + w / 2), Z(y + d / 2), 0, { w, d });
      obs(X(x), Z(y), X(x + w), Z(y + d));
      const n = Math.max(2, Math.round(w / 1.2));
      for (let i = 0; i < n; i++) {
        const px = X(x + (w * (i + 0.5)) / n);
        spot("library", px, Z(y + d + 0.33), PI, "shelf", px, Z(y + d + 0.5), { label: "查资料" });
      }
    },
    table(room, cx, cy, w, d, n, ends = true, o = {}) {
      const x = X(cx),
        z = Z(cy);
      item("meettable", x, z, 0, { w, d, ...o });
      obc(x, z, w, d);
      const st = (px, pz, yaw, ax, az) => {
        item("chair", px, pz, yaw + PI, { c: o.chair || "#2F7F86" });
        obc(px, pz, 0.34, 0.34);
        spot("meet", px, pz, yaw, "sitmeet", ax, az, { room });
      };
      for (let i = 0; i < n; i++) {
        const px = x + (i - (n - 1) / 2) * (w / n) * 0.98;
        st(px, z - d / 2 - 0.2, 0, px, z - d / 2 - 0.62);
        st(px, z + d / 2 + 0.2, PI, px, z + d / 2 + 0.62);
      }
      if (ends) {
        st(x - w / 2 - 0.2, z, PI / 2, x - w / 2 - 0.62, z);
        st(x + w / 2 + 0.2, z, -PI / 2, x + w / 2 + 0.62, z);
      }
    },
    booth(kind, x, y, w, d, open = "s") {
      const cx = X(x + w / 2),
        cz = Z(y + d / 2);
      item("booth", cx, cz, 0, { w, d, open, kind });
      const t = 0.06;
      obs(X(x), Z(y), X(x + w), Z(y) + t);
      obs(X(x), Z(y), X(x) + t, Z(y + d));
      obs(X(x + w) - t, Z(y), X(x + w), Z(y + d));
      obs(X(x), Z(y + d) - t, X(x + w * 0.24), Z(y + d));
      obs(X(x + w * 0.76), Z(y + d) - t, X(x + w), Z(y + d));
      if (kind === "phone")
        spot("booth", cx, cz - 0.05, 0, "phone", cx, cz + 0.12, { label: "电话间" });
      else {
        spot("quiet", cx, cz - 0.12, 0, "tablet", cx, cz + 0.32, { label: "静音间" });
        obc(cx, cz - 0.16, 0.5, 0.34);
      }
    },
    kitchen(x, y, w, d) {
      const n = Math.floor(w / 0.8);
      const bx = X(x + w / 2);
      item("counter", bx, Z(y + 0.21), 0, { w: w - 0.5, d: 0.42 });
      obs(X(x + 0.25), Z(y), X(x + w - 0.25), Z(y + 0.42));
      for (let i = 0; i < Math.max(2, n - 2); i++) {
        const px = X(x + 0.7 + i * 0.85);
        spot("bar", px, Z(y - 0.32), 0, "order", px, Z(y - 0.4));
      }
      const tw = w - 1.2,
        tz = Z(y + d - 0.42);
      item("longtable", bx, tz, 0, { w: tw, d: 0.62 });
      obc(bx, tz, tw, 0.62);
      const m = Math.max(3, Math.floor(tw / 0.72));
      for (let i = 0; i < m; i++) {
        const px = bx + (i - (m - 1) / 2) * (tw / m);
        item("stool", px, tz - 0.55, 0, {});
        obc(px, tz - 0.55, 0.26, 0.26);
        spot("cafe", px, tz - 0.55, 0, "drink", px, tz - 0.88, { seatTop: true });
      }
    },
    sofa(x, y, w, d, n) {
      const cx = X(x + w / 2),
        z = Z(y + 0.42);
      item("rug", cx, Z(y + d / 2 + 0.1), 0, { w: w + 0.3, d: d + 0.1, c: "#2E8C94", style: 1 });
      item("sofa", cx, z, 0, { w: n * 0.66 + 0.4 });
      obc(cx, z - 0.05, n * 0.66 + 0.4, 0.72);
      for (let i = 0; i < n; i++) {
        const px = cx + (i - (n - 1) / 2) * 0.66;
        spot("rest", px, z + 0.06, 0, "lounge", px, z + 0.56, { label: "沙发区" });
      }
      item("coffeetable", cx, Z(y + d - 0.12), 0, { w: 0.9, d: 0.45 });
      obc(cx, Z(y + d - 0.12), 0.9, 0.45);
    },
    owner(cx, cy, w, d) {
      const x = X(cx),
        z = Z(cy);
      item("owner", x, z, 0, { w, d });
      obc(x, z, w, d);
      obc(x, z + d / 2 + 0.28, 0.46, 0.4);
      P.owner = { x, z, w, d, seat: [x, z + d / 2 + 0.24] };
      for (const k of [-1.7, -0.57, 0.57, 1.7])
        spot(
          "owner",
          x + k * w * 0.24,
          z - d / 2 - 0.36,
          0,
          "give",
          x + k * w * 0.24,
          z - d / 2 - 0.5,
        );
    },
    /** 体验区：跑步机、桌上的手机和手表、瑜伽垫 */
    lab(x, y, w, d, n) {
      const X0 = X(x),
        Z0 = Z(y);
      item("rug", X0 + w / 2, Z0 + d / 2, 0, { w: w + 0.1, d: d + 0.25, c: "#BFE0D6" });
      item("treadmill", X0 + 0.8, Z0 + 0.42, 0, {});
      obc(X0 + 0.8, Z0 + 0.42, 1.5, 0.62);
      spot("lab", X0 + 0.62, Z0 + 0.92, PI, "bench", X0 + 0.62, Z0 + 1.05);
      const tw = n > 2 ? 1.5 : 1.0,
        tx = X0 + (n > 2 ? 2.9 : n > 1 ? 2.55 : 2.5);
      item("gadgets", tx, Z0 + 0.32, 0, { w: tw, d: 0.5 });
      obc(tx, Z0 + 0.32, tw, 0.5);
      const k = n > 2 ? 2 : 1;
      for (let i = 0; i < k; i++) {
        const px = tx + (i - (k - 1) / 2) * 0.75;
        spot("lab", px, Z0 + 0.88, PI, "bench", px, Z0 + 1.05, { label: "在体验区试用产品" });
      }
      if (n > 1) {
        const mx = X0 + w - (n > 2 ? 0.95 : 0.45);
        item("mat", mx, Z0 + (n > 2 ? 0.5 : 0.75), n > 2 ? 0 : PI / 2, {});
        if (n > 2) obc(mx, Z0 + 0.5, 1.5, 0.6);
        else obc(mx, Z0 + 0.75, 0.6, 1.5);
      }
    },
    /** 直播角：背景墙、台子、补光灯和手机架 */
    studio(x, y, w, d) {
      const cx = X(x + w / 2),
        z = Z(y);
      item("backdrop", cx, z, 0, { w: Math.min(w, 3.4) });
      obs(cx - Math.min(w, 3.4) / 2, z - 0.1, cx + Math.min(w, 3.4) / 2, z + 0.12);
      item("rug", cx, z + d * 0.52, 0, { w: Math.min(w, 3.4) - 0.1, d: d * 0.86, c: "#F3C9C2" });
      item("standdesk", cx, z + 1.0, 0, {});
      obc(cx, z + 1.0, 1.0, 0.36);
      spot("studio", cx, z + 0.56, 0, "talk", cx - 0.75, z + 0.56, { label: "在直播角录内容" });
      item("camera", cx, z + d - 0.32, PI, {});
      obc(cx, z + d - 0.32, 0.4, 0.3);
      item("softbox", cx + Math.min(w, 3.4) / 2 - 0.1, z + 0.95, -1.9, {});
      obc(cx + Math.min(w, 3.4) / 2 - 0.1, z + 0.95, 0.3, 0.3);
      const s2 = spot("studio", cx - 0.5, z + d - 0.3, PI, "order", cx - 0.62, z + d - 0.12, {
        label: "在直播角看镜头",
      });
      s2.cam = 1;
    },
    solid(type, x, y, w, d, rot = 0, o = {}) {
      item(type, X(x), Z(y), rot, { w, d, ...o });
      obc(X(x), Z(y), w, d, rot);
    },
    deco: (type, x, y, rot = 0, o = {}) => item(type, X(x), Z(y), rot, o),
    lamp: (x, y, r = 2.6, i = 1, o = {}) =>
      P.lamps.push({ x: X(x), z: Z(y), r, i, color: "#FFC98A", y: 1.95, ...o }),
    team: (tid, x0, y0, x1, y1) =>
      P.teams.push({ id: tid, x0: X(x0), z0: Z(y0), x1: X(x1), z1: Z(y1) }),
  };
  return A;
}
/** 桌组：上排人在北侧，下排人在南侧；两排人数可以不同，各自居中 */
function island(A, cx, y, up, down, w, d) {
  const row = (l, py, rot) =>
    l.forEach((r, i) => A.desk(r, cx + (i - (l.length - 1) / 2) * w, py, rot, w, d));
  row(up, y + d / 2, PI);
  row(down, y + d * 1.5, 0);
}
/** 8 位员工的平面：左边看数据，右边管商品和客户，中间是店长；正前方是你的审批台 */
function eight() {
  const A = maker(8, 18, 11, [1.0, 2.8]);
  A.zone("kitchen", "", 11.5, 7.6, 6.3, 3.2);
  A.library(0.35, 0.16, 2.8);
  A.booth("phone", 3.75, 0.08, 1.65, 1.6);
  A.taskwall(6.0, 6.2);
  A.item("rug", A.X(9.1), A.Z(2.85), 0, { w: 3.7, d: 2.5, c: "#E9B44C" });
  A.table("M1", 9.1, 2.85, 2.1, 0.95, 2);
  A.studio(13.6, 0.15, 4.1, 2.7);
  A.item("rug", A.X(3.4), A.Z(5.4), 0, { w: 4, d: 3.1, c: "#CFE3E2" });
  island(A, 3.4, 4.55, ["analyst", "competitor"], ["finance"], 1.7, 0.85);
  A.item("rug", A.X(14.7), A.Z(5.25), 0, { w: 4, d: 3.1, c: "#F2DCC0" });
  island(A, 14.7, 4.4, ["ops", "design"], ["price", "service"], 1.7, 0.85);
  A.desk("manager", 9.1, 5.4, 0, 1.75, 0.9, "lead");
  A.lab(0.35, 7.4, 3.9, 1.5, 2);
  A.sofa(4.6, 8.3, 2.5, 1.6, 3);
  A.owner(9.15, 8.55, 3.4, 1.2);
  A.kitchen(11.6, 7.95, 6, 2.7);
  A.solid("plant", 5.85, 1.15, 0.4, 0.4, 0, { v: "snake", s: 1 });
  A.solid("plant", 13.0, 0.45, 0.45, 0.45, 0, { v: "olive", s: 1.2 });
  A.solid("plant", 17.55, 3.5, 0.45, 0.45, 0, { v: "monstera", s: 1.1 });
  A.solid("plant", 17.5, 7.1, 0.45, 0.45, 0, { v: "snake", s: 1.05 });
  A.solid("plant", 0.5, 4.3, 0.45, 0.45, 0, { v: "monstera", s: 1.05 });
  A.solid("plant", 11.3, 10.5, 0.5, 0.5, 0, { v: "olive", s: 1.15 });
  A.solid("plant", 3.6, 10.5, 0.45, 0.45, 0, { v: "monstera", s: 1.1 });
  A.solid("coats", 0.38, 9.9, 0.3, 0.9);
  A.solid("floorlamp", 7.2, 10.5, 0.3, 0.3);
  for (const [x, y, r, o] of [
    [3.4, 5.4, 3.2, { long: 2.2 }],
    [14.7, 5.25, 3.2, { long: 2.2 }],
    [9.1, 5.3, 3.4, { long: 3.6 }],
    [9.1, 2.85, 2.6],
    [15.6, 1.6, 3],
    [1.35, 2.7, 2],
    [2.3, 8.1, 2.6],
    [5.85, 9, 2.2],
    [9.15, 8.5, 2.6],
    [14.6, 9.5, 3.4, { long: 2.8 }],
    [7.8, 0.9, 2.4],
    [10.6, 0.9, 2.4],
  ])
    A.lamp(x, y, r, 1, o);
  return A.P;
}
let made;
export const getPlan = () => (made ||= finish(eight()));
function finish(P) {
  // 外墙障碍与寻路边界
  const w = P.w / 2,
    d = P.d / 2;
  P.obstacles.push(
    { x0: -w - 0.3, x1: w + 0.3, z0: -d - 0.3, z1: -d + 0.02 },
    { x0: -w - 0.3, x1: -w + 0.02, z0: -d, z1: d },
    { x0: w - 0.02, x1: w + 0.3, z0: -d, z1: d },
    { x0: -w - 0.3, x1: P.door[0], z0: d - 0.02, z1: d + 0.2 },
    { x0: P.door[1], x1: w + 0.3, z0: d - 0.02, z1: d + 0.2 },
  );
  P.seatOf = Object.fromEntries(P.desks.map((k) => [k.role, k]));
  P.entry = { x: (P.door[0] + P.door[1]) / 2, z: d + 1.1 };
  {
    const q = P.items.find((i) => i.type === "taskwall");
    P.panel = [q.x - q.w / 2 - 0.15, q.x + q.w / 2 + 0.15];
    P.win = [];
  }
  P.bounds = { x0: -w, x1: w, z0: -d, z1: d };
  return P;
}
