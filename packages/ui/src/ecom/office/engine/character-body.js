// 身体、衣服、手和鞋。
import { mix, dark, clamp, smooth, lerp, gs, add, cross, norm, curve } from "./skin.js";
import { B, D0, LEN } from "./rig.js";
import { wrapA } from "./character-head.js";
import { hands, shoes } from "./character-limbs.js";
const PI = Math.PI,
  D = PI / 180;
export function body(S, L, r, f, g, kx, J) {
  const T = curve(
    f
      ? [
          [0.53, 0.118, 0.1],
          [0.575, 0.132, 0.108],
          [0.62, 0.126, 0.1],
          [0.685, 0.108, 0.086],
          [0.76, 0.117, 0.094],
          [0.82, 0.127, 0.106],
          [0.87, 0.13, 0.1],
          [0.905, 0.122, 0.086],
          [0.93, 0.094, 0.07],
          [0.95, 0.064, 0.056],
          [0.97, 0.05, 0.05],
        ]
      : [
          [0.53, 0.118, 0.1],
          [0.575, 0.128, 0.104],
          [0.62, 0.126, 0.1],
          [0.685, 0.123, 0.097],
          [0.76, 0.132, 0.102],
          [0.82, 0.143, 0.106],
          [0.87, 0.147, 0.1],
          [0.905, 0.136, 0.088],
          [0.93, 0.104, 0.074],
          [0.95, 0.072, 0.062],
          [0.97, 0.056, 0.056],
        ],
  );
  const gk = (y) => lerp(1, g, smooth(0.93, 0.8, y)),
    belly = (y) => Math.max(0, g - 1.04) * 0.55 * gs(y - 0.7, 0.07);
  const wT = (y) => {
    const a = smooth(0.64, 0.74, y),
      b = smooth(0.75, 0.86, y);
    return [
      [B.hips, 1 - a],
      [B.spine, a * (1 - b)],
      [B.chest, a * b],
    ];
  };
  /** 躯干表面点 */ const P = (a, y, off = 0) => {
    const [rx, rz] = T(y),
      k = gk(y),
      z = Math.cos(a),
      p = 0.86,
      sg = (v) => Math.sign(v) * Math.pow(Math.abs(v), p);
    return [
      sg(Math.sin(a)) * (rx * k + off),
      y,
      sg(z) * (rz * k + off + (z > 0 ? belly(y) : 0)) - 0.004,
    ];
  };
  const vest = (y0, y1, off, color, o = {}) => {
    const ny = o.ny || 20,
      ys = o.ys || Array.from({ length: ny + 1 }, (_, j) => lerp(y0, y1, j / ny));
    const rows = [
      [ys[0] + 0.012, off - 0.012],
      [ys[0], off - 0.004],
      ...ys.map((y) => [y, off + (o.off ? o.off(y) : 0)]),
      [ys[ys.length - 1] + 0.001, off - 0.012],
    ];
    const a0 = o.gap || 0;
    S.grid(
      o.nu || 36,
      rows.length - 1,
      (u, v, i, j) => {
        const [y, of] = rows[j];
        let ga = typeof a0 === "function" ? a0(y) : a0;
        const a = ga ? lerp(ga, PI * 2 - ga, u) : u * PI * 2;
        const pl = o.pleat ? o.pleat(a, y) : 0;
        return [
          ...P(a, y, of + pl),
          typeof color === "function" ? color(a, y, j) : color,
          o.w ? o.w(y, a) : wT(y),
        ];
      },
      { wrap: !o.gap, about: [0, 0.75, 0] },
    );
    if (o.gap)
      for (const s of [1, -1])
        S.tube(
          ys
            .filter((_, i) => i % 2 === 0 || i === ys.length - 1)
            .map((y) => P(s * (typeof a0 === "function" ? a0(y) : a0), y, off - 0.001)),
          () => 0.0075,
          () => 0.007,
          typeof color === "function"
            ? (t) => color(0, lerp(ys[0], ys[ys.length - 1], t), 0)
            : color,
          { n: 20, nu: 7, w: (p) => wT(p[1]), up: (p) => norm([p[0], 0, p[2]]) },
        );
  };
  const ring = (y, off, w, h, color) =>
    S.grid(
      36,
      8,
      (u, v) => {
        const a = u * PI * 2,
          q = v * PI * 2;
        return [...P(a, y + Math.cos(q) * h, off + Math.sin(q) * w), color, wT(y)];
      },
      { wrap: true },
    );
  /** 贴着躯干走的窄条：pts=[[方位°,y]] */ const strip = (pts, w, h, off, color, o = {}) =>
    S.tube(
      pts.map((q) => P(q[0] * D, q[1], off + (q[2] || 0))),
      typeof w === "function" ? w : () => w,
      typeof h === "function" ? h : () => h,
      color,
      {
        n: o.n || pts.length * 4,
        nu: o.nu || 8,
        w: (p) => wT(p[1]),
        up: (p) => norm([p[0], 0.05, p[2]]),
        ...o,
      },
    );
  const dotOn = (a, y, off, q, color) =>
    S.ball(P(a * D, y, off), [q, q, q * 0.6], color, { nu: 9, nv: 6, w: wT(y) });
  // 手臂
  const wA = (e, t) => {
    const u = e ? B.uaR : B.uaL,
      l = u + 1,
      q = smooth(0.4, 0.62, t),
      k = smooth(0.17, -0.09, t);
    return [
      [B.chest, k],
      [u, (1 - q) * (1 - k)],
      [l, q],
    ];
  };
  const arm = (e, t0, t1, rad, color, o = {}) => {
    const s = e ? -1 : 1,
      d = D0(s),
      S0 = J[5 + e * 3],
      LN = LEN.ua + LEN.fa,
      n1 = cross(d, [0, 0, 1]),
      nn = o.n || 16;
    const rows = [
      [t0, 0.05],
      ...Array.from({ length: nn + 1 }, (_, j) => {
        const t = lerp(t0, t1, j / nn);
        return [
          t,
          t0 < 0 ? Math.sqrt(clamp(1 - Math.pow(clamp((0.06 - t) / (0.06 - t0)), 2) * 0.97)) : 1,
        ];
      }),
      [t1 + 0.002, 0.86],
      [t1 - 0.02, 0.6],
      [t1 - 0.02, 0.1],
    ];
    S.grid(
      18,
      rows.length - 1,
      (u, v, i, j) => {
        const [t, k] = rows[j],
          a = u * PI * 2,
          R =
            rad(clamp((t - t0) / (t1 - t0)), t) *
            k *
            (o.fold
              ? 1 +
                0.045 * Math.sin(t * 60) * smooth(0.35, 0.5, t) * smooth(0.75, 0.6, t) +
                0.04 * Math.sin(t * 75) * smooth(0.78, 0.95, t)
              : 1);
        const c = add(S0, d, t * LN);
        return [
          ...add(add(c, n1, Math.cos(a) * R), [0, 0, 1], Math.sin(a) * R * 0.96),
          typeof color === "function" ? color(t, a, j) : color,
          wA(e, t),
        ];
      },
      { wrap: true },
    );
  };
  const cuff = (e, t, R, w, color) => {
    const s = e ? -1 : 1,
      d = D0(s),
      n1 = cross(d, [0, 0, 1]),
      c = add(J[5 + e * 3], d, t * (LEN.ua + LEN.fa));
    S.grid(
      18,
      8,
      (u, v) => {
        const a = u * PI * 2,
          q = v * PI * 2,
          Q = R + Math.sin(q) * 0.006,
          h = Math.cos(q) * w;
        return [
          ...add(add(add(c, d, h), n1, Math.cos(a) * Q), [0, 0, 1], Math.sin(a) * Q),
          color,
          wA(e, t),
        ];
      },
      { wrap: true },
    );
  };
  const ag = lerp(1, g, 0.6) * (f ? 0.86 : 1);
  const bare = (from) => {
    S.as("skin");
    for (const e of [0, 1])
      arm(
        e,
        from,
        1.03,
        (q, t) => ag * lerp(0.042, 0.031, smooth(0.2, 1, t)) * (1 - 0.5 * smooth(0.99, 1.03, t)),
        L.skin,
        { n: 20 },
      );
  };
  const sleeve = (kind, R0, R1, t1, color, o = {}) => {
    S.as(kind);
    for (const e of [0, 1])
      arm(
        e,
        -0.12,
        t1,
        (q, t) =>
          ag *
          lerp(R0, R1, smooth(0, 0.95, t)) *
          (t < 0.05 ? lerp(0.86, 1, smooth(-0.12, 0.05, t)) : 1),
        color,
        { fold: true, n: 17, ...o },
      );
  };
  // 下装
  const trouser = (kind, R0, R1, y1, color, o = {}) => {
    S.as(kind);
    S.w = B.hips;
    {
      const RW = [
        [0.672, 0.86],
        [0.668, 1],
        [0.64, 1],
        [0.61, 1],
        [0.585, 1],
        [0.565, 0.985],
        [0.548, 0.93],
        [0.532, 0.8],
        [0.52, 0.58],
        [0.512, 0.3],
        [0.51, 0.02],
      ];
      S.grid(
        36,
        RW.length - 1,
        (u, v, i, j) => {
          const [y, k] = RW[j],
            a = u * PI * 2,
            p = P(a, Math.max(0.545, y), o.po ?? 0.0065),
            q = smooth(0.61, 0.54, y) * 0.6,
            L1 = clamp(0.5 + Math.sin(a) * 1.2);
          return [
            p[0] * k,
            y,
            p[2] * k,
            o.pel || color,
            [
              [B.hips, 1 - q],
              [B.thL, q * L1],
              [B.thR, q * (1 - L1)],
            ],
          ];
        },
        { wrap: true },
      );
    }
    for (const e of [0, 1]) {
      const s = e ? -1 : 1,
        x = s * 0.067,
        nn = 16,
        rows = [
          [0.606, 0.1],
          ...Array.from({ length: nn + 1 }, (_, j) => {
            const y = lerp(0.605, y1, j / nn);
            return [y, Math.sqrt(clamp(1 - Math.pow(clamp((y - 0.55) / 0.06), 2) * 0.9))];
          }),
          [y1 + 0.004, 0.86],
          [y1 + 0.03, 0.75],
        ];
      S.grid(
        20,
        rows.length - 1,
        (u, v, i, j) => {
          const [y, k] = rows[j],
            a = u * PI * 2,
            q = smooth(0.6, y1, y);
          let R = lerp(R0 * lerp(1, g, 0.8), R1, q) * k;
          R *=
            1 +
            0.035 * Math.sin(y * 120) * smooth(0.42, 0.33, y) * smooth(0.22, 0.3, y) +
            (o.bunch ? 0.05 * Math.sin(y * 170) * smooth(0.2, 0.1, y) : 0);
          const kn = smooth(0.37, 0.27, y);
          return [
            x + s * 0.008 * q + Math.sin(a) * R,
            y,
            Math.cos(a) * R * 1.04,
            typeof color === "function" ? color(a, y) : color,
            [
              [B.hips, 0.45 * smooth(0.55, 0.61, y)],
              [e ? B.thR : B.thL, (1 - kn) * (1 - 0.45 * smooth(0.55, 0.61, y))],
              [e ? B.shR : B.shL, kn],
            ],
          ];
        },
        { wrap: true },
      );
      if (o.cuff)
        S.grid(
          20,
          8,
          (u, v) => {
            const a = u * PI * 2,
              q = v * PI * 2,
              R = R1 + 0.004 + Math.sin(q) * 0.006,
              y = y1 + 0.018 + Math.cos(q) * 0.02;
            return [
              x + s * 0.008 + Math.sin(a) * R,
              y,
              Math.cos(a) * R * 1.04,
              o.cuff,
              e ? B.shR : B.shL,
            ];
          },
          { wrap: true },
        );
      if (o.pocket)
        S.ball([x + s * (R0 * 0.93), 0.45, 0], [0.012, 0.045, 0.036], dark(color, 0.88), {
          p: 0.6,
          w: e ? B.thR : B.thL,
        });
    }
    S.w = B.hips;
  };
  const c3 = L.c3;
  if (L.leg === "trouser") trouser("cloth", 0.076, 0.052, 0.082, c3);
  if (L.leg === "jean") trouser("denim", 0.076, 0.056, 0.1, c3, { cuff: mix(c3, "#fff", 0.35) });
  if (L.leg === "jogger")
    trouser("cloth", 0.08, 0.048, 0.105, c3, { bunch: 1, cuff: dark(c3, 0.8) });
  if (L.leg === "cargo") trouser("cloth", 0.082, 0.058, 0.088, c3, { pocket: 1 });
  if (["skirt", "legging", "short"].includes(L.leg)) {
    trouser(
      L.leg === "short" ? "skin" : "cloth",
      0.064,
      0.038,
      0.075,
      L.leg === "legging"
        ? "#3A3540"
        : L.leg === "short"
          ? L.skin
          : mix(dark(c3, 0.3), "#2A2328", 0.6),
      { pel: L.leg === "short" ? c3 : undefined, po: L.leg === "short" ? 0.0065 : 0.001 },
    );
  }
  const skirt = (y0, y1, flare, kind, color, n) => {
    S.as(kind);
    const nv = 14;
    S.grid(
      48,
      nv + 2,
      (u, v, i, j) => {
        const a = u * PI * 2,
          inn = j > nv,
          t = inn ? 1 : j / nv,
          y = lerp(y0, y1, t) + (j === nv + 1 ? 0.004 : j === nv + 2 ? 0.05 : 0);
        const b = P(a, Math.max(0.575, y), 0.0065),
          k = 1 + flare * Math.pow(t, 1.1) + 0.03 * Math.sin(a * n) * t - (j === nv + 2 ? 0.1 : 0);
        const lw = smooth(-0.05, 0.5, t) * (0.8 + 0.19 * smooth(-0.06, 0.06, b[2])),
          L1 = clamp(0.5 + b[0] * 9);
        return [
          b[0] * k,
          y,
          b[2] * k,
          typeof color === "function"
            ? color(a, y)
            : mix(color, dark(color, 0.8), 0.5 + 0.5 * Math.sin(a * n + PI)),
          [
            [B.hips, 1 - lw],
            [B.thL, lw * L1],
            [B.thR, lw * (1 - L1)],
          ],
        ];
      },
      { wrap: true, about: [0, 0.55, 0] },
    );
  };
  if (L.leg === "skirt") skirt(0.67, 0.385, 0.42, "cloth", c3, 14);
  // 上装
  const c1 = L.c1,
    c2 = L.c2;
  const neckline = (y, h, off, color, w = 0.008) => ring(y, off, w, h, color);
  const shirtCollar = (color, off = 0.006) => {
    for (const s of [1, -1]) {
      S.grid(12, 6, (u, v) => {
        const a = s * lerp(8, 176, u) * D,
          y = 0.95 + Math.sin(v * PI) * 0.026 - 0.004 * u,
          o = off + 0.006 + (v - 0.5) * 0.022 * (v > 0.5 ? 1 : 0.4) + 0.004;
        const p = P(a, y, o);
        return [p[0], p[1] - (v > 0.5 ? (v - 0.5) * 0.03 : 0), p[2], color, wT(0.95)];
      });
      S.tube(
        [
          P(s * 7 * D, 0.958, off + 0.012),
          P(s * 20 * D, 0.942, off + 0.02),
          P(s * 17 * D, 0.913, off + 0.011),
        ],
        (t) => 0.021 * (1 - t * 0.85),
        () => 0.0045,
        color,
        { n: 8, nu: 8, w: wT(0.93), up: () => norm([s * 0.3, 0.2, 1]) },
      );
    }
  };

  const lapel = (color, gap, off) => {
    for (const s of [1, -1])
      S.grid(
        8,
        14,
        (u, v) => {
          const y = lerp(0.95, 0.755, v),
            g0 = gap(y) / D,
            wd =
              25 * Math.sin(PI * clamp(0.22 + v * 0.78)) ** 0.8 * (v > 0.28 && v < 0.33 ? 0.78 : 1),
            a = s * (g0 - 1 + wd * u) * D;
          return [
            ...P(a, y, off + 0.011 + 0.005 * Math.sin(u * PI)),
            mix(color, dark(color, 0.82), u > 0.9 ? 0.5 : 0),
            wT(y),
          ];
        },
        { flip: false, about: [0, 0.85, 0] },
      );
  };
  const pocket = (a, y, w, h, off, color) => {
    S.grid(
      8,
      6,
      (u, v) => {
        const q = (u - 0.5) * 2,
          t = (v - 0.5) * 2,
          e = Math.max(Math.abs(q), Math.abs(t));
        return [
          ...P(a * D + q * w, y + t * h, off + (e > 0.98 ? -0.002 : 0.005)),
          v > 0.8 ? dark(color, 0.82) : dark(color, 0.94),
          wT(y),
        ];
      },
      { about: [0, y, 0] },
    );
  };
  switch (L.top) {
    case "hoodie":
      S.as("cloth");
      vest(0.6, 0.95, 0.014, c1);
      ring(0.608, 0.013, 0.009, 0.018, dark(c1, 0.88));
      S.grid(
        30,
        10,
        (u, v) => {
          const a = u * PI * 2,
            q = v * PI * 2,
            bk = smooth(60 * D, 150 * D, Math.abs(wrapA(a)));
          const R = 0.012 + bk * 0.02,
            p = P(a, 0.945 + bk * 0.004, 0.012 + bk * 0.02);
          const n = norm([p[0], 0, p[2]]);
          return [
            p[0] + n[0] * Math.sin(q) * R,
            p[1] + Math.cos(q) * R * (1.1 + bk * 0.7) + bk * 0.012,
            p[2] + n[2] * Math.sin(q) * R,
            mix(c1, dark(c1, 0.85), 0.5 - 0.5 * Math.cos(q)),
            wT(0.95),
          ];
        },
        { wrap: true },
      );
      S.ball([0, 0.92, -0.115], [0.09, 0.06, 0.036], mix(c1, "#fff", 0.05), {
        w: B.chest,
        nu: 16,
        nv: 10,
      });
      {
        S.grid(
          14,
          8,
          (u, v) => {
            const q = (u - 0.5) * 2,
              t = v,
              w = lerp(48, 30, t),
              e = Math.max(Math.abs(q), Math.abs(t - 0.5) * 2);
            const y = lerp(0.632, 0.72, t);
            return [...P(q * w * D, y, e > 0.98 ? 0.013 : 0.023), dark(c1, 0.93), wT(y)];
          },
          { about: [0, 0.68, 0] },
        );
      }
      for (const s of [1, -1]) {
        strip(
          [
            [s * 9, 0.938],
            [s * 10, 0.9],
            [s * (9 + s), 0.86 - (s > 0 ? 0.012 : 0)],
          ],
          0.0035,
          0.0035,
          0.021,
          c2,
          { nu: 6 },
        );
        dotOn(s * (9 + s), 0.857 - (s > 0 ? 0.012 : 0), 0.021, 0.0052, c2);
      }
      sleeve("cloth", 0.064, 0.05, 0.95, c1);
      S.as("cloth");
      for (const e of [0, 1]) cuff(e, 0.94, ag * 0.049, 0.015, dark(c1, 0.88));
      break;
    case "blouse":
      S.as("cloth", 0.6);
      vest(0.62, 0.95, 0.0115, c1, {
        pleat: (a, y) => 0.002 * Math.sin(a * 16) * smooth(0.95, 0.8, y),
      });
      S.ball(P(0, 0.945, 0.016), [0.016, 0.014, 0.012], dark(c1, 0.9), { w: wT(0.94) });
      for (const s of [1, -1]) {
        S.ball(P(s * 15 * D, 0.948, 0.018), [0.03, 0.02, 0.011], mix(c1, "#fff", 0.1), {
          w: wT(0.94),
          basis: [norm([1, s * 0.3, 0]), norm([-s * 0.3, 1, 0]), [0, 0, 1]],
        });
        strip(
          [
            [s * 3, 0.94],
            [s * 6, 0.9],
            [s * 9, 0.86],
          ],
          (t) => 0.009 + t * 0.006,
          0.003,
          0.014,
          mix(c1, "#fff", 0.06),
        );
      }
      ring(0.952, 0.006, 0.008, 0.01, dark(c1, 0.9));
      sleeve("cloth", 0.058, 0.056, 0.86, c1);
      S.as("cloth");
      for (const e of [0, 1]) cuff(e, 0.87, ag * 0.044, 0.014, dark(c1, 0.92));
      bare(0.8);
      break;
    case "blazer":
    case "jacket":
      {
        S.as("cloth");
        vest(0.65, 0.95, 0.002, c2);
        neckline(0.947, 0.008, 0.004, dark(c2, 0.92), 0.006);
        const gp =
          L.top === "blazer"
            ? (y) => (8 + 24 * smooth(0.74, 0.95, y) + 10 * smooth(0.7, 0.57, y)) * D
            : (y) => (13 + 12 * smooth(0.75, 0.95, y)) * D;
        const kd = L.top === "jacket" ? "denim" : "cloth";
        S.as(kd);
        vest(L.top === "blazer" ? 0.545 : 0.6, 0.945, 0.015, c1, {
          gap: gp,
          nu: 36,
          off: (y) => 0.006 * smooth(0.65, 0.55, y),
        });
        if (L.top === "blazer") {
          lapel(mix(c1, "#fff", 0.05), gp, 0.014);
          S.tube(
            [P(-160 * D, 0.968, 0.014), P(180 * D, 0.972, 0.014), P(160 * D, 0.968, 0.014)],
            () => 0.018,
            () => 0.007,
            c1,
            { n: 8, w: wT(0.95), up: (p) => norm([p[0], 0.1, p[2]]) },
          );
          S.tube(
            [-150, -100, -60, -34].map((a) =>
              P(a * D, 0.956 + 0.012 * smooth(-60, -150, a), 0.018),
            ),
            () => 0.017,
            () => 0.006,
            c1,
            { n: 12, w: wT(0.95), up: (p) => norm([p[0], 0.15, p[2]]) },
          );
          S.tube(
            [150, 100, 60, 34].map((a) => P(a * D, 0.956 + 0.012 * smooth(60, 150, a), 0.018)),
            () => 0.017,
            () => 0.006,
            c1,
            { n: 12, w: wT(0.95), up: (p) => norm([p[0], 0.15, p[2]]) },
          );
          S.as("plain", 0.35);
          dotOn(9.5, 0.735, 0.02, 0.008, f ? "#E9C36A" : "#C9CDD2");
          S.as("cloth");
          for (const s of [1, -1])
            strip(
              [
                [s * 32, 0.64],
                [s * 45, 0.643],
                [s * 58, 0.64],
              ],
              0.011,
              0.004,
              0.02,
              dark(c1, 0.88),
            );
          if (!f) S.ball(P(38 * D, 0.862, 0.018), [0.018, 0.012, 0.006], "#F3F1EA", { w: B.chest });
        } else {
          ring(0.612, 0.018, 0.008, 0.018, dark(c1, 0.88));
          for (const s of [1, -1]) {
            S.tube(
              [
                P(s * 165 * D, 0.968, 0.017),
                P(s * 100 * D, 0.966, 0.02),
                P(s * 50 * D, 0.952, 0.024),
                P(s * 25 * D, 0.915, 0.02),
              ],
              (t) => 0.023 * (1 - 0.35 * t),
              () => 0.0065,
              mix(c1, "#fff", 0.08),
              { n: 16, nu: 8, w: wT(0.94), up: (p) => norm([p[0], 0.15, p[2]]) },
            );
            pocket(s * 42, 0.838, 0.22, 0.028, 0.017, c1);
            strip(
              [
                [s * 34, 0.863],
                [s * 42, 0.862],
                [s * 50, 0.863],
              ],
              0.009,
              0.004,
              0.021,
              mix(c1, "#fff", 0.08),
            );
          }
          S.as("plain", 0.35);
          for (let i = 0; i < 5; i++) dotOn(17, 0.63 + i * 0.062, 0.021, 0.006, "#D9B566");
        }
        sleeve(kd, 0.063, 0.05, 0.93, c1);
        S.as(kd);
        for (const e of [0, 1])
          cuff(
            e,
            0.925,
            ag * 0.05,
            0.016,
            L.top === "jacket" ? mix(c1, "#fff", 0.1) : dark(c1, 0.92),
          );
      }
      break;
    case "vest":
      S.as("cloth");
      vest(0.61, 0.95, 0.005, c2);
      shirtCollar(mix(c2, "#fff", 0.4), 0.006);
      sleeve("cloth", 0.058, 0.046, 0.9, c2);
      S.as("cloth");
      for (const e of [0, 1]) cuff(e, 0.92, ag * 0.044, 0.016, mix(c2, "#fff", 0.4));
      S.as("knit");
      vest(0.585, 0.905, 0.014, c1, { nu: 40, gap: (y) => (1.5 + 36 * smooth(0.8, 0.92, y)) * D });
      S.as("plain", 0.4);
      for (let i = 0; i < 4; i++) dotOn(3.5, 0.63 + i * 0.05, 0.02, 0.0065, "#D9B566");
      S.as("knit");
      for (const s of [1, -1])
        strip(
          [
            [s * 32, 0.655],
            [s * 44, 0.658],
            [s * 56, 0.655],
          ],
          0.01,
          0.004,
          0.019,
          dark(c1, 0.85),
        );
      break;
    case "cardigan":
      S.as("cloth");
      vest(0.65, 0.95, 0.002, c2);
      ring(0.948, 0.006, 0.008, 0.009, dark(c2, 0.95));
      const cy = L.leg === "skirt" ? 0.615 : 0.56;
      S.as("knit");
      vest(cy, 0.94, 0.017, c1, { gap: (y) => (12 + 18 * smooth(0.78, 0.94, y)) * D, nu: 36 });
      for (const s of [1, -1])
        strip(
          [
            [s * 12, cy + 0.005],
            [s * 12, 0.7],
            [s * 15, 0.8],
            [s * 24, 0.89],
            [s * 32, 0.94],
            [s * 90, 0.962],
            [s * 176, 0.968],
          ],
          0.0135,
          0.008,
          0.02,
          mix(c1, "#fff", 0.14),
          { n: 34 },
        );
      ring(cy + 0.006, 0.019, 0.008, 0.016, dark(c1, 0.9));
      S.as("plain", 0.5);
      for (let i = 0; i < 4; i++) dotOn(12, cy + 0.04 + i * 0.05, 0.031, 0.007, "#FFF3DC");
      S.as("knit");
      for (const s of [1, -1]) pocket(s * 46, cy + 0.08, 0.24, 0.032, 0.019, c1);
      sleeve("knit", 0.064, 0.052, 0.94, c1);
      S.as("knit");
      for (const e of [0, 1]) cuff(e, 0.93, ag * 0.051, 0.017, dark(c1, 0.9));
      break;
    case "overall":
      S.as("cloth");
      vest(0.6, 0.95, 0.004, c2);
      ring(0.95, 0.008, 0.008, 0.01, dark(c2, 0.94));
      sleeve("cloth", 0.057, 0.056, 0.45, c2);
      S.as("cloth");
      for (const e of [0, 1]) cuff(e, 0.45, ag * 0.057, 0.01, dark(c2, 0.93));
      bare(0.4);
      S.as("denim");
      vest(0.575, 0.7, 0.012, c1, { ny: 8 });
      ring(0.7, 0.012, 0.005, 0.008, mix(c1, "#fff", 0.14));
      S.grid(
        16,
        12,
        (u, v) => {
          const q = (u - 0.5) * 2,
            t = v,
            w = lerp(62, 40, smooth(0, 0.6, t)),
            e = Math.max(Math.abs(q), t),
            y = lerp(0.69, 0.86, t);
          return [
            ...P(q * w * D, y, e > 0.99 ? 0.006 : 0.014),
            e > 0.9 ? mix(c1, "#fff", 0.16) : c1,
            wT(y),
          ];
        },
        { about: [0, 0.77, 0] },
      );
      pocket(0, 0.79, 0.3, 0.03, 0.013, c1);
      for (const s of [1, -1]) {
        strip(
          [
            [s * 33, 0.848],
            [s * 38, 0.9],
            [s * 60, 0.944],
            [s * 120, 0.945],
            [s * 150, 0.88],
            [s * 165, 0.7],
          ],
          0.0135,
          0.0045,
          0.014,
          c1,
          { n: 34 },
        );
        S.as("plain", 0.3);
        dotOn(s * 33, 0.848, 0.021, 0.009, "#E5BE62");
        S.as("denim");
      }
      break;
  }
  hands(S, L, J);
  shoes(S, L);
}
