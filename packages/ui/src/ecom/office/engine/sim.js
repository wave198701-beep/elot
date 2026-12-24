// 办公室行为：人物只按界面层传进来的真实状态行动，这里不产生任何任务、进度或数字。
// 状态：running 进行中 / waiting 等你批 / human 要你处理 / failed 失败 / idle 在岗 / request 你发起才干活 / off 没上岗。
import { getPlan } from "./plans.js";
import { Nav } from "./nav.js";
import { makeRng } from "./rng.js";
import { ROLES } from "./roles.js";
const TAU = Math.PI * 2;
const wrap = (a) => {
  a = (a + Math.PI) % TAU;
  return a < 0 ? a + Math.PI : a - Math.PI;
};
const FOREVER = 1e9;
const LAMP = {
  running: "#2F9BFF",
  waiting: "#FF9F1A",
  human: "#FF9F1A",
  failed: "#FF3B30",
  idle: "#35C46A",
  request: "#35C46A",
  off: "#8A949B",
};
/** 坐在工位上的几种状态各用什么姿态 */
const AT_DESK = { running: "type", human: "raise", failed: "stuck" };

export class Sim {
  constructor(seed = 11) {
    this.plan = getPlan();
    this.nav = new Nav(this.plan);
    this.rng = makeRng(seed);
    this.t = 0;
    /** 不走动：全部暂停，或系统设了「减少动态效果」 */
    this.still = false;
    this.occupied = new Map();
    this.agents = ROLES.map((role, index) => {
      const desk = this.plan.seatOf[role.id];
      const s = desk.seat;
      return {
        id: role.id,
        role,
        index,
        desk,
        x: s.x,
        z: s.z,
        y: 0,
        yaw: s.yaw,
        at: null,
        act: null,
        path: null,
        pi: 0,
        vis: "sitidle",
        speed: 0.98 + this.rng() * 0.2,
        carry: null,
        lookAt: null,
        talk: 0,
        phase: (index * 7.31 + 2) % 19,
        ox: 0,
        oz: 0,
        visible: false,
        status: null,
        waiting: 0,
      };
    });
    this.byId = new Map(this.agents.map((a) => [a.id, a]));
  }

  /** 换成最新的真实状态。list: [{ id, status, waiting, finished }] */
  setState(list, still) {
    const stopped = still && !this.still;
    const resumed = !still && this.still;
    this.still = still;
    for (const next of list) {
      const a = this.byId.get(next.id);
      if (!a) continue;
      const before = a.status;
      a.waiting = next.waiting;
      a.status = next.status;
      if (before === null) this.#place(a);
      else if (still) {
        if (stopped || before !== next.status) this.#place(a);
      } else if (before !== next.status) {
        // 刚做完一个任务（执行记录里是「完成」）才庆祝一下
        if (before === "running" && next.finished && next.status !== "off") this.#cheer(a);
        else this.#decide(a);
      } else if (resumed) this.#decide(a);
    }
  }

  screenOf(id) {
    const a = this.byId.get(id);
    if (!a?.visible || !a.act) return 0;
    return a.act.kind === "work" && a.act.phase === "do" ? 1 : 0.06;
  }
  lampOf(id) {
    return LAMP[this.byId.get(id)?.status] || LAMP.off;
  }
  /** 审批台上的文件：一件等你批 = 一份 */
  papers() {
    return this.agents.flatMap((a) => Array.from({ length: a.waiting }, () => a.id));
  }

  // ---------- 去哪、做什么 ----------
  #free(s) {
    return !this.occupied.has(s.id);
  }
  #release(a) {
    for (const [k, v] of this.occupied) if (v === a.id) this.occupied.delete(k);
  }
  #spot(kind) {
    const l = this.plan.spots.filter((s) => s.kind === kind && this.#free(s));
    return l.length ? this.rng.pick(l) : null;
  }
  /** 这个状态该待的位置 */
  #target(a) {
    if (a.status === "waiting") {
      const mine = a.act?.kind === "approve" ? a.act.spot : null;
      const s = mine || this.plan.spots.find((q) => q.kind === "owner" && this.#free(q));
      if (s) return { kind: "approve", spot: s, vis: "give", carry: "folder" };
    }
    const vis = AT_DESK[a.status] || "sitidle";
    return {
      kind: a.status === "running" ? "work" : "desk",
      spot: a.desk.seat,
      vis,
      carry: null,
    };
  }
  /** 直接到位，不走动 */
  #place(a) {
    this.#release(a);
    a.path = null;
    a.ox = a.oz = 0;
    if (a.status === "off") {
      a.visible = false;
      a.act = null;
      a.at = null;
      return;
    }
    const g = this.#target(a);
    const s = g.spot;
    this.occupied.set(s.id, a.id);
    Object.assign(a, { x: s.x, z: s.z, yaw: s.yaw, at: s, carry: g.carry, visible: true });
    a.y = s.y || 0;
    a.vis = g.vis;
    const end = this.still ? FOREVER : this.t + this.rng.range(3, 20);
    a.act = { kind: g.kind, spot: s, phase: "do", vis: g.vis, end };
  }
  #begin(a, kind, spot, dur, data = {}) {
    this.#release(a);
    this.occupied.set(spot.id, a.id);
    if (!a.visible) {
      a.x = this.plan.entry.x;
      a.z = this.plan.entry.z;
      a.yaw = Math.PI;
      a.at = null;
      a.visible = true;
    }
    a.act = { kind, spot, dur, end: 0, phase: "travel", k: 0, ...data };
    if (a.at === spot) this.#arrive(a);
    else if (a.at)
      Object.assign(a.act, {
        phase: "exit",
        fromX: a.x,
        fromZ: a.z,
        exitTo: [a.at.ax, a.at.az],
      });
    else this.#route(a);
  }
  #route(a) {
    const s = a.act.spot;
    a.path = this.nav.path(a.x, a.z, s.ax, s.az) || [[s.ax, s.az]];
    a.pi = 0;
    a.act.phase = "travel";
    a.at = null;
  }
  #arrive(a) {
    const s = a.act.spot;
    Object.assign(a.act, { phase: "do", end: this.t + a.act.dur });
    a.at = s;
    a.x = s.x;
    a.z = s.z;
    a.path = null;
    if (a.act.kind === "leave") {
      a.visible = false;
      a.act = null;
      a.at = null;
      this.#release(a);
    }
  }
  #decide(a) {
    if (a.act?.next && a.status === a.act.forStatus) {
      const next = a.act.next;
      a.act.next = null;
      next();
      return;
    }
    if (a.status === "off") {
      if (!a.visible) return;
      const e = this.plan.entry;
      a.carry = null;
      const door = { id: `door-${a.id}`, x: e.x, z: e.z, ax: e.x, az: e.z, yaw: 0, pose: "walk" };
      this.#begin(a, "leave", door, 0);
      return;
    }
    if (a.status === "idle" || a.status === "request") {
      this.#idle(a);
      return;
    }
    const g = this.#target(a);
    a.carry = g.carry;
    this.#begin(a, g.kind, g.spot, FOREVER, { vis: g.vis });
  }
  #cheer(a) {
    a.act = {
      ...a.act,
      kind: "cheer",
      phase: "do",
      vis: "cheer",
      end: this.t + 2.6,
      next: null,
    };
  }
  /** 在岗但现在没活：喝咖啡、坐沙发、翻资料，或者就在工位待着。头上不显示任务 */
  #idle(a) {
    const r = this.rng();
    a.carry = null;
    if (r < 0.3) {
      const bar = this.#spot("bar");
      const seat = this.#spot("cafe");
      if (bar && seat) {
        const forStatus = a.status;
        const sit = () => {
          a.carry = "cup";
          const s = this.#free(seat) ? seat : this.#spot("cafe");
          if (!s) return this.#idle(a);
          this.#begin(a, "coffee", s, this.rng.range(20, 45), { vis: "drink" });
        };
        this.#begin(a, "coffee", bar, this.rng.range(4, 7), { vis: "order", next: sit, forStatus });
        return;
      }
    }
    if (r < 0.52) {
      const s = this.#spot("rest");
      if (s) return this.#begin(a, "rest", s, this.rng.range(25, 50), { vis: "lounge" });
    }
    if (r < 0.66) {
      const s = this.#spot("library");
      if (s) return this.#begin(a, "library", s, this.rng.range(8, 16), { vis: "shelf" });
    }
    this.#begin(a, "desk", a.desk.seat, this.rng.range(25, 55), { vis: "sitidle" });
  }

  // ---------- 推进 ----------
  step(dt) {
    if (this.still) {
      this.t += dt;
      return;
    }
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 0.25);
      this.#tick(h);
      left -= h;
    }
  }
  #tick(h) {
    this.t += h;
    const walking = [];
    for (const a of this.agents) {
      const act = a.act;
      if (!act) continue;
      const s = act.spot;
      let yawTo = a.yaw;
      if (act.phase !== "do") a.y = 0;
      if (act.phase === "exit") {
        act.k += h / 0.5;
        const k = Math.min(1, act.k);
        a.x = act.fromX + (act.exitTo[0] - act.fromX) * k;
        a.z = act.fromZ + (act.exitTo[1] - act.fromZ) * k;
        a.vis = k > 0.45 ? "walk" : "rise";
        if (k >= 1) this.#route(a);
      } else if (act.phase === "travel") {
        yawTo = this.#walk(a, act, h);
        walking.push(a);
      } else if (act.phase === "enter") {
        act.k += h / 0.45;
        const k = Math.min(1, act.k);
        a.x = act.fromX + (s.x - act.fromX) * k;
        a.z = act.fromZ + (s.z - act.fromZ) * k;
        yawTo = s.yaw;
        a.vis = k < 0.5 ? "walk" : act.vis || s.pose;
        if (k >= 1) this.#arrive(a);
      } else {
        yawTo = act.vis === "cheer" ? a.yaw : s.yaw;
        a.y = s.y || 0;
        a.seatTop = !!s.seatTop;
        a.vis = act.vis || s.pose;
        if (this.t >= act.end) this.#decide(a);
      }
      const dy = wrap(yawTo - a.yaw);
      a.yaw = wrap(a.yaw + dy * Math.min(1, h * 9));
    }
    this.#avoid(walking, h);
  }
  #walk(a, act, h) {
    let left = a.speed * h;
    let yaw = a.yaw;
    a.vis = "walk";
    while (left > 0 && a.path && a.pi < a.path.length) {
      const [tx, tz] = a.path[a.pi];
      const dx = tx - a.x;
      const dz = tz - a.z;
      const d = Math.hypot(dx, dz);
      if (d <= left + 1e-6) {
        a.x = tx;
        a.z = tz;
        left -= d;
        a.pi++;
      } else {
        a.x += (dx / d) * left;
        a.z += (dz / d) * left;
        left = 0;
      }
      if (d > 1e-3) yaw = Math.atan2(dx, dz);
    }
    if (!a.path || a.pi >= a.path.length)
      Object.assign(act, { phase: "enter", k: 0, fromX: a.x, fromZ: a.z });
    return yaw;
  }
  /** 迎面走来时互相让一让 */
  #avoid(walking, h) {
    for (const a of walking) {
      let px = 0;
      let pz = 0;
      for (const b of walking) {
        if (a === b) continue;
        const dx = a.x + a.ox - b.x - b.ox;
        const dz = a.z + a.oz - b.z - b.oz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.36 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const f = (0.6 - d) / d;
          px += dx * f;
          pz += dz * f;
        } else if (d2 <= 1e-6) px += a.index % 2 ? 0.1 : -0.1;
      }
      const nx = a.ox + px * h * 5;
      const nz = a.oz + pz * h * 5;
      if ((px || pz) && this.nav.free(a.x + nx, a.z + nz) && Math.hypot(nx, nz) < 0.45) {
        a.ox = nx;
        a.oz = nz;
      }
    }
    const slow = Math.exp(-h * 1.6);
    const fast = Math.exp(-h * 8);
    for (const a of this.agents) {
      const q = a.act?.phase === "travel" ? slow : fast;
      a.ox *= q;
      a.oz *= q;
    }
  }
}
