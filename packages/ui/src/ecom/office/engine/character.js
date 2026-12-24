// 小卡通人：头、五官、头发、衣服、手脚全部由程序生成，每人一个网格。
import { Skin, lin, mix, dark, clamp, smooth, lerp, gs, add, sub, cross, norm } from "./skin.js";
import { B, HEAD_C, EYE, joints } from "./rig.js";
import { makeRng } from "./rng.js";
import { headP } from "./character-head.js";
import { hair } from "./character-hair.js";
import { body } from "./character-body.js";
import { acc } from "./character-acc.js";
const PI = Math.PI,
  D = PI / 180,
  [, HY] = HEAD_C;
export function buildCharacter(role) {
  const L = role.look,
    S = new Skin(),
    r = makeRng(role.id.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)),
    f = L.b === "f",
    g = L.g,
    sk = L.skin,
    hc = L.hc;
  const kx = (f ? 0.134 : 0.15) * (0.6 + 0.4 * g);
  const J = joints(kx);
  const blushC = mix(sk, "#F0525A", 0.34),
    lipC = mix(sk, "#B23A48", f ? 0.62 : 0.4);
  // ---------- 头 ----------
  const au = (u) => {
    const q = u * 2 - 1;
    return PI * (0.42 * q + 0.58 * q * q * q);
  };
  const nose = f ? 0.86 : 1.06,
    jaw = f ? 0.17 : 0.09;
  S.as("skin").w = B.head;
  S.grid(
    62,
    46,
    (u, v) => {
      const a = au(u),
        e = (v - 0.5) * PI * 0.995,
        p = headP(a, e, 0, { nose, jaw });
      const A = Math.abs(a);
      let c = mix(
        sk,
        blushC,
        0.62 * gs(A - 42 * D, 12 * D) * gs(e + 20 * D, 9 * D) +
          0.3 * gs(A, 6 * D) * gs(e + 11 * D, 5 * D),
      );
      c = mix(c, dark(sk, 0.72), 0.4 * smooth(-50 * D, -82 * D, e));
      c = mix(c, mix(sk, "#A85A50", 0.5), 0.16 * gs(A - 25 * D, 15 * D) * gs(e - 6 * D, 11 * D));
      return [
        ...p,
        c,
        e < -62 * D
          ? [
              [B.head, 1 - smooth(-62 * D, -88 * D, e) * 0.5],
              [B.neck, smooth(-62 * D, -88 * D, e) * 0.5],
            ]
          : B.head,
      ];
    },
    { about: HEAD_C },
  );
  S.w = [
    [B.neck, 0.7],
    [B.chest, 0.3],
  ];
  S.grid(
    16,
    6,
    (u, v) => {
      const a = u * PI * 2,
        y = lerp(0.9, 1.035, v),
        R = lerp(0.056, 0.05, v) * (f ? 0.9 : 1.08);
      return [
        Math.sin(a) * R,
        y,
        Math.cos(a) * R - 0.004,
        mix(dark(sk, 0.8), sk, 1 - v * 0.7),
        [
          [B.chest, 1 - v],
          [B.neck, 0.35 + v * 0.4],
          [B.head, v * 0.6],
        ],
      ];
    },
    { wrap: true },
  );
  S.w = B.head;
  for (const s of [1, -1]) {
    const c = [s * 0.21, HY - 0.012, -0.008];
    S.ball(c, [0.03, 0.05, 0.016], () => mix(sk, blushC, 0.35), {
      basis: [[0, 0, 1], norm([s * 0.12, 1, -0.1]), norm([s, -0.1, 0.25])],
      nu: 14,
      nv: 10,
    });
    S.ball(
      add(c, [s * 0.011, 0.002, 0.006]),
      [0.017, 0.032, 0.01],
      mix(dark(sk, 0.82), "#C4574E", 0.3),
      { basis: [[0, 0, 1], norm([s * 0.12, 1, -0.1]), norm([s, -0.1, 0.25])], nu: 12, nv: 8 },
    );
  }
  // ---------- 眼睛 ----------
  const ir = lin(L.eye);
  for (const s of [1, -1]) {
    const E = s > 0 ? 0 : 1,
      C = [s * EYE.x, EYE.y, EYE.z],
      tw = s * 9 * D;
    const rot = (x, y, z) => [
      C[0] + x * Math.cos(tw) + z * Math.sin(tw),
      C[1] + y,
      C[2] - x * Math.sin(tw) + z * Math.cos(tw),
    ];
    const st = [
      [0, "#0B0A0C"],
      [19, "#0B0A0C"],
      [19.01, dark(ir, 1.5)],
      [27, ir],
      [38, dark(ir, 0.6)],
      [41, dark(ir, 0.16)],
      [41.01, "#FBFAF7"],
      [60, "#F4F0EC"],
      [100, "#CFC4BF"],
    ];
    S.as("eye").w = E ? B.eyR : B.eyL;
    S.grid(
      28,
      st.length - 1,
      (u, v, i, j) => {
        const th = st[j][0] * D,
          a = u * PI * 2,
          R = EYE.r * (j < 6 ? 1.012 : 1);
        return [
          ...rot(
            Math.sin(th) * Math.sin(a) * R,
            Math.sin(th) * Math.cos(a) * R * 1.1,
            Math.cos(th) * R,
          ),
          st[j][1],
        ];
      },
      { wrap: true, about: C, flip: false },
    );
    S.as("lamp");
    for (const [hx, hy, hr] of [
      [-15, 15, 0.0125],
      [13, -13, 0.006],
    ]) {
      const px = Math.sin(hx * D),
        py = Math.sin(hy * D),
        R = EYE.r * 1.035;
      const n = norm([px, py, Math.sqrt(1 - px * px - py * py)]);
      const ux = norm(cross([0, 1, 0], n)),
        uy = cross(n, ux);
      S.grid(
        12,
        1,
        (u, v) => {
          const a = u * PI * 2,
            k = v * hr;
          const q = add(
            add(
              n.map((t) => t * R),
              ux,
              Math.sin(a) * k,
            ),
            uy,
            Math.cos(a) * k,
          );
          return [...rot(q[0], q[1] * 1.1, q[2]), "#FFFFFF"];
        },
        { wrap: true, about: C },
      );
    }
    // 眼皮：以眼角连线为轴，眨眼时整体转动
    const lidP = (al, be, R) =>
      rot(
        Math.sin(be) * R * 1.02,
        Math.cos(be) * Math.sin(al) * R * 1.1,
        Math.cos(be) * Math.cos(al) * R,
      );
    const open = (f ? 41 : 35) * D,
      RL = EYE.r * 1.075;
    S.as("skin").w = E ? B.liR : B.liL;
    const shadow = mix(sk, f ? "#B5605E" : "#9C5B46", f ? 0.34 : 0.2);
    S.grid(
      18,
      8,
      (u, v) => {
        const be = lerp(-86, 86, u) * D,
          ed = open - 0.12 * Math.pow(Math.abs(be) / (86 * D), 2),
          al = lerp(ed, 128 * D, v);
        return [...lidP(al, be, RL * (v === 0 ? 0.985 : 1)), mix(shadow, sk, smooth(0, 0.6, v))];
      },
      { about: C },
    );
    S.as("hair", 0.5);
    const lash = f ? "#1D1315" : mix(hc, "#1D1315", 0.7);
    S.tube(
      Array.from({ length: 9 }, (_, i) => {
        const be = lerp(-80, 80, i / 8) * D;
        return lidP(open - 0.12 * Math.pow(Math.abs(be) / (86 * D), 2) - 0.02, be, RL * 1.02);
      }),
      (t) => {
        const o = s > 0 ? t : 1 - t;
        return (f ? 0.0052 : 0.0034) * (0.35 + 0.95 * Math.sin(PI * clamp(o * 0.86 + 0.04)));
      },
      null,
      lash,
      { n: 18, nu: 6, about: undefined },
    );
    if (f)
      for (const [k, l] of [
        [0.86, 0.02],
        [0.95, 0.024],
      ]) {
        const o = s > 0 ? k : 1 - k,
          be = lerp(-80, 80, o) * D,
          a0 = open - 0.12 * Math.pow(Math.abs(be) / (86 * D), 2),
          p = lidP(a0, be, RL * 1.02);
        S.tube(
          [p, add(p, [s * l * 0.55, l * 0.18, 0.004]), add(p, [s * l * 0.95, l * 0.62, -0.001])],
          (t) => 0.0034 * (1 - t * 0.9),
          null,
          lash,
          { n: 6, nu: 5 },
        );
      }
    S.as("skin").w = B.head;
    S.grid(
      16,
      4,
      (u, v) => {
        const be = lerp(-84, 84, u) * D,
          al = lerp(-49, -100, v) * D + 0.1 * Math.pow(Math.abs(be) / (84 * D), 2);
        return [...lidP(al, be, EYE.r * 1.03), mix(mix(sk, shadow, 0.3), sk, smooth(0, 0.35, v))];
      },
      { about: C },
    );
    // 眉毛
    S.as("hair").w = E ? B.brR : B.brL;
    const bc =
      L.brow ||
      (["#8E9296", "#B8BCC4", "#B9B7B2"].includes(hc)
        ? "#7F8388"
        : hc === "#E8788A"
          ? "#A8505E"
          : dark(hc, 0.8));
    const thick = f ? 0.0072 : 0.0105;
    S.tube(
      [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const a = lerp(10.5, 41, t) * D * s,
          e = (f ? 22.5 : 21) * D + Math.sin(t * PI * 0.82) * 4.6 * D - t * 3.2 * D;
        return headP(a, e, 0.006);
      }),
      (t) => thick * (0.42 + 0.72 * Math.sin(PI * clamp(0.18 + t * 0.8))),
      () => 0.0055,
      bc,
      { n: 14, nu: 8, up: (p) => norm(sub(p, HEAD_C)) },
    );
  }
  // ---------- 嘴 ----------
  S.as("plain", 0.45).w = B.head;
  {
    const e0 = -29.5 * D,
      NM = 20;
    const rows = [0, 0.1, 0.1, 0.36, 0.36, 0.62, 0.62, 0.92, 0.92, 1],
      cl = [
        lipC,
        dark(lipC, 0.8),
        "#FFFDF8",
        "#F4EFE8",
        "#5A1820",
        "#4A1219",
        "#D9606A",
        "#E47A80",
        dark(lipC, 0.85),
        lipC,
      ];
    const M = (w, cv, op, base) => (u, v, i, j) => {
      const s = u * 2 - 1,
        q = Math.pow(1 - s * s, 0.55);
      const a = s * w * D;
      let t = rows[j];
      if (base) t = t < 0.5 ? (j <= 1 ? t * 5 : 0.5) : j >= 8 ? 1 - (1 - t) * 5 : 0.5;
      const mid = e0 + cv * D * (s * s - 0.35),
        up = mid + op * D * 0.34 * q + 0.55 * D * q,
        dn = mid - op * D * 0.66 * q - 0.55 * D * q;
      return [
        ...headP(a, lerp(up, dn, t), 0.0045 - (j > 1 && j < 8 && !base ? 0.0015 : 0), {
          nose,
          jaw,
        }),
      ];
    };
    const b0 = M(11.5, 5.2, 0.3, true);
    S.grid(NM, 9, (u, v, i, j) => [...b0(u, v, i, j), cl[j]], {
      sharp: true,
      about: [0, HY, 0],
      morph: {
        open: M(9.5, 4, 11, false),
        smile: M(15.5, 9.5, 8.5, false),
        frown: M(9.5, -5, 0.25, true),
        round: M(5.2, 0, 9, false),
      },
    });
  }
  if (L.freckle) {
    S.as("skin");
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1,
        a = s * (18 + r() * 34) * D,
        e = (-19 + r() * 15) * D,
        c = headP(a, e, 0.0012),
        q = 0.0022 + r() * 0.0018;
      S.ball(c, [q, q, q * 0.5], mix(sk, "#A5552F", 0.55), { nu: 6, nv: 4 });
    }
  }
  // ---------- 头发 ----------
  hair(S, L, r, f, hc);
  body(S, L, r, f, g, kx, J);
  acc(S, L, r, f, g, kx, J);
  return { geo: S.geometry(), k: kx, verts: S.n };
}
