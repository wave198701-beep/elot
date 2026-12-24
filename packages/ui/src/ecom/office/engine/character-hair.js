// 头发。每种发型对应 roles.js 里的 hair。
import { lin, mix, dark, clamp, smooth, lerp, add, sub, norm, curve } from "./skin.js";
import { B, HEAD_C } from "./rig.js";
import { headP, wrapA } from "./character-head.js";
const PI = Math.PI,
  D = PI / 180,
  [, HY] = HEAD_C;
const HL = curve([
  [0, 33],
  [28, 35],
  [50, 31],
  [66, 14],
  [78, -6],
  [88, -4],
  [100, 14],
  [118, -8],
  [140, -33],
  [180, -39],
]);
export function hair(S, L, r, f, hc) {
  S.as("hair").w = B.head;
  const col = (t = 0.5) => {
    const k = lerp(0.7, 1.42, clamp(t)),
      q = lin(hc).clone().multiplyScalar(k);
    const a = 0.004 * clamp(t);
    q.r += a;
    q.g += a;
    q.b += a;
    return q;
  };
  const st = L.hair;
  const shell = (th, o = {}) => {
    const line = o.line || HL,
      n = o.clump ?? 13,
      am = o.amp ?? 0.006;
    S.grid(
      64,
      22,
      (u, v, i, j) => {
        const a = u * PI * 2,
          A = Math.abs(wrapA(a)) / D;
        const e1 = line(A)[0] * D + (o.side ? o.side(wrapA(a) / D) * D : 0);
        if (j === 22) {
          return [...headP(a, e1 - 2 * D, -0.02), dark(hc, 0.6)];
        }
        const t = (v * 22) / 21,
          e = lerp(90 * D, e1, t);
        const ed = smooth(1, 0.8, t);
        let off =
          (typeof th === "function" ? th(A, t, wrapA(a) / D) : th) * lerp(o.edge ?? 0.45, 1, ed) +
          am *
            Math.abs(Math.sin(n * 0.5 * (wrapA(a - (o.part || 0)) + t * (o.swirl ?? 0.35)))) *
            smooth(0.08, 0.35, t) *
            lerp(1, 0.6, t);
        return [
          ...headP(a, e, off + 0.004),
          mix(
            col(0.25 + 0.6 * (1 - t)),
            col(0.9),
            0.35 * Math.abs(Math.sin(n * 0.5 * (a + t * 0.35))),
          ),
        ];
      },
      { wrap: true, about: HEAD_C },
    );
  };
  /** 披发：从侧后方垂到 yEnd */
  const drape = (a0, yEnd, o = {}) => {
    const NV = 18,
      th = o.th ?? 0.026,
      up = o.top ?? 30;
    const pt = (a, s, off) => {
      const e0 = up * D;
      if (s < 0.3) return headP(a, lerp(e0, 0, s / 0.3), off);
      const q = (s - 0.3) / 0.7,
        b = headP(a, 0, off),
        ye = typeof yEnd === "function" ? yEnd(a / D) : yEnd,
        y = lerp(b[1], ye, q);
      const fl = 1 + (o.flare ? o.flare(q, a / D) : 0);
      const wv = (o.wave || 0) * Math.sin(q * 9 + a * 3) * q;
      const k = (Math.hypot(b[0], b[2]) + wv) / Math.hypot(b[0], b[2]);
      return [b[0] * fl * k, y, b[2] * fl * k];
    };
    S.grid(
      38,
      NV * 2 + 1,
      (u, v, i, j) => {
        const a = lerp(a0, 360 - a0, u) * D,
          edge = Math.min(u, 1 - u) * 38,
          tk = smooth(0, 4, edge);
        const inn = j > NV,
          s = inn ? 1 - (j - NV - 1) / NV : j / NV;
        const cl = 0.0065 * Math.abs(Math.sin(a * (o.n || 9) + s * 1.2));
        const off =
          0.012 +
          (inn
            ? 0
            : (0.004 + th * tk * smooth(0, 0.24, s)) * (1 - 0.35 * smooth(0.75, 1, s)) + cl * tk);
        const p = pt(a, s, off);
        const base = col(
          clamp(0.75 - s * 0.45 + 0.35 * Math.abs(Math.sin(a * (o.n || 9) + s * 1.2))),
        );
        return [
          ...p,
          L.tip ? mix(base, L.tip, smooth(0.62, 0.9, s)) : base,
          s > 0.6 && o.body
            ? [
                [B.head, 1 - smooth(0.6, 1, s) * 0.55],
                [B.chest, smooth(0.6, 1, s) * 0.55],
              ]
            : B.head,
        ];
      },
      { about: [0, HY, 0] },
    );
  };
  /** 发束：pts=[[方位°,仰角°,离面]] */
  const lock = (pts, w, h = 0.012, t0 = 0.5, o = {}) =>
    S.tube(
      pts.map((q) => headP(q[0] * D, q[1] * D, q[2])),
      (t) => w * Math.pow(Math.sin(PI * clamp(0.16 + t * 0.84)), 0.8) + 0.0006,
      (t) => h * Math.pow(Math.sin(PI * clamp(0.2 + t * 0.8)), 0.8) + 0.0004,
      (t, a) => col(clamp(t0 + 0.35 * Math.cos(a) - 0.18 * t)),
      { n: o.n || 14, nu: 10, up: (p) => norm(sub(p, HEAD_C)), ...o },
    );
  const free = (pts, w, h, t0 = 0.5, o = {}) =>
    S.tube(
      pts,
      (t) => w * Math.pow(Math.sin(PI * clamp(0.18 + t * 0.82)), 0.75) + 0.0006,
      (t) => h * Math.pow(Math.sin(PI * clamp(0.2 + t * 0.8)), 0.75) + 0.0004,
      (t, a) => {
        const c = col(clamp(t0 + 0.35 * Math.cos(a) - 0.15 * t));
        return o.tip ? mix(c, o.tip, smooth(0.55, 0.9, t)) : c;
      },
      { n: 16, nu: 10, up: (p) => norm(sub(p, HEAD_C)), ...o },
    );
  const fringe = (n, a0, a1, e0, e1, w, o = {}) => {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1),
        a = lerp(a0, a1, t),
        sw = (o.sweep || 0) + (r() - 0.5) * 3,
        en = e1 + (o.arc || 0) * Math.abs(t - 0.5) * 2 + (r() - 0.5) * 3;
      lock(
        [
          [a * 0.55 + (o.root || 0), e0, 0.018],
          [a * 0.85 + sw * 0.3, lerp(e0, en, 0.45), 0.034],
          [a + sw * 0.7, lerp(e0, en, 0.8), 0.026],
          [a + sw, en, 0.013],
        ],
        w,
        o.h || 0.012,
        0.35 + 0.5 * r(),
      );
    }
  };
  switch (st) {
    case "swept":
      shell((A, t) => 0.02 + 0.014 * smooth(110, 40, A) * (1 - t), { swirl: 0.7, clump: 17 });
      for (let i = 0; i < 9; i++) {
        const q = i / 8;
        lock(
          [
            [26 - q * 4, 36 + q * 26, 0.014],
            [14 - q * 14, 50 + q * 14, 0.05 - q * 0.01],
            [-14 - q * 10, 52 + q * 10, 0.055 - q * 0.014],
            [-42 - q * 8, 42 + q * 10, 0.026],
            [-60 - q * 10, 28 + q * 8, 0.014],
          ],
          0.026,
          0.016,
          0.45 + 0.4 * r(),
        );
      }
      for (let i = 0; i < 4; i++)
        lock(
          [
            [28 + i * 3, 38 + i * 9, 0.013],
            [46 + i * 3, 38 + i * 6, 0.028],
            [62 + i * 2, 24 + i * 6, 0.018],
            [72, 8 + i * 5, 0.01],
          ],
          0.022,
          0.012,
          0.5,
        );
      break;
    case "curly":
      shell(0.024, { amp: 0 });
      for (let i = 0; i < 120; i++) {
        const t = (i + 0.5) / 120,
          y = 1 - t * 1.15,
          e = Math.asin(clamp(y, -0.99, 0.99)) / D,
          a = (i * 137.508) % 360,
          A = Math.abs(wrapA(a * D)) / D;
        if (e < HL(A)[0] + 3) continue;
        const q = 0.027 + r() * 0.014,
          c = headP(a * D, e * D, 0.022 + r() * 0.022);
        S.ball(
          c,
          [q, q * 0.92, q],
          (x, y1) => col(clamp(0.45 + 0.4 * Math.sin(y1) + 0.2 * Math.sin(x * 2 + i))),
          { nu: 9, nv: 6, bump: (x, y1) => 0.09 * Math.sin(x * 2 + y1 * 4 + i) },
        );
      }
      for (let i = 0; i < 11; i++) {
        const a = -44 + i * 8.6,
          c = headP(a * D, (31 + r() * 7) * D, 0.024 + r() * 0.01);
        S.ball(c, [0.027, 0.026, 0.024], (x, y) => col(clamp(0.5 + 0.4 * Math.sin(y))), {
          nu: 9,
          nv: 6,
          bump: (x, y) => 0.1 * Math.sin(x * 2 + y * 4 + i),
        });
      }
      break;
    case "messy":
      shell(0.03, { clump: 11, amp: 0.012 });
      for (let i = 0; i < 30; i++) {
        const a = r() * 360 - 180,
          e = 40 + r() * 42,
          d = a + (r() - 0.5) * 70;
        if (Math.abs(a) < 40 && e < 50) continue;
        lock(
          [
            [a, e, 0.018],
            [(a + d) / 2, e - 9, 0.052],
            [d, e - 20, 0.056 + r() * 0.02],
          ],
          0.026,
          0.015,
          0.35 + r() * 0.5,
          { n: 10 },
        );
      }
      fringe(8, -46, 46, 60, 24, 0.026, { sweep: 9, arc: -3, h: 0.015 });
      for (const s of [1, -1])
        lock(
          [
            [s * 50, 40, 0.02],
            [s * 66, 18, 0.03],
            [s * 74, -2, 0.02],
            [s * 76, -14, 0.01],
          ],
          0.024,
          0.012,
          0.5,
        );
      break;
    case "pony":
    case "highpony":
      {
        const hi = st === "highpony";
        shell(0.016, { clump: 26, amp: 0.004, swirl: 0 });
        const y0 = hi ? 1.385 : 1.27,
          z0 = hi ? -0.155 : -0.215;
        S.as("cloth");
        S.ball([0, y0, z0 - 0.012], [0.032, 0.032, 0.026], hi ? "#F2C14A" : "#F4F0E4", {
          nu: 12,
          nv: 8,
        });
        S.as("hair").w = B.tail;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * PI * 2,
            q = i === 0 ? 0 : 0.026,
            L1 = hi ? 0.34 : 0.27;
          free(
            [
              [Math.sin(a) * q * 0.5, y0 + Math.cos(a) * q * 0.4, z0 - 0.015],
              [Math.sin(a) * q * 1.6, y0 + 0.028 + Math.cos(a) * q, z0 - 0.075],
              [Math.sin(a) * q * 1.9, y0 - L1 * 0.36, z0 - (hi ? 0.13 : 0.1) - Math.cos(a) * q],
              [
                Math.sin(a) * q * 1.6,
                y0 - L1 * 0.75,
                z0 - (hi ? 0.115 : 0.085) - Math.cos(a) * q * 0.8,
              ],
              [Math.sin(a) * q * 0.7, y0 - L1, z0 - (hi ? 0.075 : 0.055)],
            ],
            0.03,
            0.026,
            0.3 + r() * 0.5,
            { up: () => [0, 0, -1] },
          );
        }
        S.w = B.head;
        if (hi) {
          for (const s of [1, -1])
            lock(
              [
                [s * 12, 48, 0.014],
                [s * 36, 40, 0.028],
                [s * 56, 18, 0.024],
                [s * 62, -8, 0.02],
                [s * 59, -28, 0.016],
              ],
              0.014,
              0.01,
              0.6,
            );
          lock(
            [
              [4, 52, 0.014],
              [20, 44, 0.04],
              [36, 28, 0.03],
              [44, 18, 0.014],
            ],
            0.02,
            0.012,
            0.6,
          );
        } else {
          fringe(6, 8, -48, 58, 22, 0.024, { root: 14, sweep: -8, arc: -4 });
          lock(
            [
              [18, 56, 0.016],
              [38, 42, 0.03],
              [54, 18, 0.024],
              [60, -8, 0.018],
            ],
            0.022,
            0.012,
            0.55,
          );
        }
      }
      break;
    case "knot":
      shell((A, t) => 0.012 + 0.014 * smooth(70, 40, A) + 0.012 * (1 - t), {
        clump: 24,
        amp: 0.005,
        swirl: 0,
      });
      for (let i = 0; i < 9; i++)
        lock(
          [
            [-40 + i * 10, 38 + 4 * Math.sin(i), 0.012],
            [-34 + i * 8.5, 56, 0.032],
            [-26 + i * 6.5, 74, 0.026],
          ],
          0.024,
          0.012,
          0.4 + 0.4 * r(),
          { n: 10 },
        );
      {
        const c = [0, 1.452, -0.075];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2;
          S.ball(
            add(c, [Math.sin(a) * 0.028, Math.cos(a * 2) * 0.008, Math.cos(a) * 0.028]),
            [0.038, 0.034, 0.038],
            (x, y) => col(clamp(0.5 + 0.4 * Math.sin(y) + 0.15 * Math.sin(x * 3))),
            { nu: 10, nv: 7 },
          );
        }
        S.ball(add(c, [0, 0.02, 0]), [0.04, 0.032, 0.04], col(0.7), {});
        S.as("cloth");
        S.ball([0, 1.422, -0.07], [0.04, 0.012, 0.04], "#2F4E57", {});
        S.as("hair");
      }
      break;
    case "buns":
      shell(0.024, { clump: 17 });
      for (const s of [1, -1]) {
        const c = [s * 0.165, 1.41, -0.045];
        S.ball(
          c,
          [0.07, 0.066, 0.066],
          (x, y) => col(clamp(0.45 + 0.35 * Math.sin(y) + 0.22 * Math.sin(x * 3 + y * 4))),
          { nu: 18, nv: 12, bump: (x, y) => 0.045 * Math.sin(x * 3 + y * 5) },
        );
        S.as("cloth");
        S.ball([s * 0.135, 1.375, -0.037], [0.034, 0.03, 0.036], "#F6C445", { nu: 12, nv: 8 });
        S.as("hair");
      }
      fringe(8, -46, 46, 62, 18, 0.026, { arc: -3 });
      for (const s of [1, -1])
        lock(
          [
            [s * 34, 52, 0.018],
            [s * 54, 32, 0.03],
            [s * 64, 4, 0.026],
            [s * 66, -20, 0.022],
            [s * 60, -36, 0.012],
          ],
          0.02,
          0.012,
          0.6,
        );
      break;
    case "straight":
      shell(0.024, { clump: 22, amp: 0.004 });
      drape(
        66,
        (a) => 0.735 - 0.05 * Math.sin(((a - 66) / 228) * PI) + 0.012 * Math.sin(a * 0.35),
        {
          th: 0.028,
          top: 36,
          body: 1,
          n: 14,
          wave: 0.006,
          flare: (q) => 0.03 * Math.sin(q * PI) - 0.13 * q * q,
        },
      );
      fringe(10, -46, 46, 66, 17.5, 0.024, { arc: -2 });
      for (const s of [1, -1])
        free(
          [
            headP(s * 56 * D, 34 * D, 0.028),
            headP(s * 65 * D, 0, 0.034),
            headP(s * 66 * D, -30 * D, 0.034),
            [s * 0.17, 0.92, 0.095],
            [s * 0.165, 0.76, 0.1],
          ],
          0.03,
          0.017,
          0.55,
          {
            tip: L.tip,
            w: (p) =>
              p[1] < 1
                ? [
                    [B.head, 0.6],
                    [B.chest, 0.4],
                  ]
                : B.head,
          },
        );
      break;
    case "parted":
      shell(0.022, { clump: 24, amp: 0.004, part: 0.5 });
      for (let i = 0; i < 8; i++) {
        const q = i / 7;
        lock(
          [
            [30, 38 + q * 34, 0.012],
            [14 - q * 4, 46 + q * 24, 0.042],
            [-14 - q * 6, 44 + q * 22, 0.042],
            [-38 - q * 10, 34 + q * 16, 0.022],
            [-54 - q * 12, 22 + q * 10, 0.012],
          ],
          0.024,
          0.013,
          0.45 + 0.3 * r(),
        );
      }
      for (let i = 0; i < 4; i++)
        lock(
          [
            [32, 40 + i * 9, 0.011],
            [48, 36 + i * 7, 0.022],
            [64, 20 + i * 5, 0.014],
          ],
          0.02,
          0.01,
          0.5,
          { n: 9 },
        );
      break;
  }
}
