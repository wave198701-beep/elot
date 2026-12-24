// 配件：眼镜、耳麦、手表……
import { mix, dark, smooth, lerp, add, sub, cross, norm } from "./skin.js";
import { B, D0, HEAD_C, LEN } from "./rig.js";
import { headP } from "./character-head.js";
const PI = Math.PI,
  D = PI / 180;
export function acc(S, L, r, f, g, kx, J) {
  for (const k of L.acc) {
    if (k === "crown") {
      // 店长的小皇冠：一圈底座加五个尖
      S.as("plain", 0.3).w = B.head;
      const at = (a, e, off) => headP(a * D, e * D, off);
      const base = Array.from({ length: 13 }, (_, i) => at(-60 + i * 10, 50, 0.05));
      S.tube(
        base,
        () => 0.007,
        () => 0.012,
        "#F5B83D",
        { n: 40, nu: 8, up: () => [0, 1, 0] },
      );
      for (const [i, a] of [-52, -26, 0, 26, 52].entries()) {
        const foot = at(a, 51, 0.05);
        const tip = [foot[0] * 1.12, foot[1] + (i === 2 ? 0.095 : 0.075), foot[2] * 1.02];
        S.tube(
          [foot, tip],
          (t) => 0.024 * (1 - t) + 0.002,
          () => 0.006,
          "#F5B83D",
          { n: 6, nu: 8, up: () => [0, 0, 1] },
        );
        S.ball(tip, [0.012, 0.012, 0.012], i % 2 ? "#378ADD" : "#E24B4A", {});
      }
    }
    if (k === "round" || k === "square") {
      S.as("plain", 0.3).w = B.head;
      const col =
          k === "round"
            ? L.hair === "balding"
              ? "#B78A3E"
              : L.hair === "greybob"
                ? "#8F2F45"
                : "#2A2A30"
            : "#23262C",
        R = 0.066,
        e = k === "square" ? 0.45 : 1;
      const q = (s, a, R1) => {
        const sa = Math.sin(a),
          ca = Math.cos(a),
          x = s * 0.09 + Math.sign(sa) * Math.abs(sa) ** e * R1 * 1.02,
          y = 1.19 + Math.sign(ca) * Math.abs(ca) ** e * R1 * (k === "square" ? 0.82 : 0.98);
        return [x, y, 0.222 - Math.abs(x) * Math.abs(x) * 1.35];
      };
      for (const s of [1, -1]) {
        S.grid(
          36,
          8,
          (u, v) => {
            const a = u * PI * 2,
              b = v * PI * 2,
              p = q(s, a, R + Math.cos(b) * 0.0058);
            p[2] += Math.sin(b) * 0.005;
            return [...p, col];
          },
          { wrap: true },
        );
        const p0 = q(s, (s * PI) / 2, R + 0.004);
        S.tube(
          [p0, [s * 0.196, 1.2, 0.1], [s * 0.214, 1.2, 0.0], [s * 0.213, 1.175, -0.03]],
          () => 0.0042,
          null,
          col,
          { n: 14, nu: 6, up: () => [0, 1, 0] },
        );
      }
      S.tube(
        [
          [-0.026, 1.202, 0.222],
          [0, 1.212, 0.228],
          [0.026, 1.202, 0.222],
        ],
        () => 0.0046,
        null,
        col,
        { n: 8, nu: 6, up: () => [0, 1, 0] },
      );
    }
    if (k === "lanyard") {
      S.as("cloth").w = B.chest;
      for (const s of [1, -1])
        S.tube(
          [
            [s * 0.062, 0.955, 0.0],
            [s * 0.06, 0.925, 0.075],
            [s * 0.03, 0.84, 0.122],
            [0, 0.765, 0.118],
          ],
          () => 0.0065,
          () => 0.0022,
          "#2A7FB8",
          { n: 16, nu: 6, up: (p) => norm([p[0], 0.2, p[2] + 0.02]) },
        );
      S.as("plain", 0.4);
      S.ball([0, 0.725, 0.12], [0.028, 0.038, 0.004], "#FBFAF6", {
        p: 0.4,
        nu: 16,
        nv: 8,
        w: [
          [B.chest, 0.4],
          [B.spine, 0.6],
        ],
      });
      S.ball([0, 0.738, 0.124], [0.012, 0.013, 0.002], "#7FB2D0", {
        w: [
          [B.chest, 0.4],
          [B.spine, 0.6],
        ],
      });
      S.ball([0, 0.709, 0.124], [0.018, 0.003, 0.002], "#6A7478", {
        p: 0.5,
        w: [
          [B.chest, 0.4],
          [B.spine, 0.6],
        ],
      });
    }
    if (k === "watch") {
      S.w = B.faL;
      const d = D0(1),
        c = add(J[5], d, 0.955 * (LEN.ua + LEN.fa)),
        n1 = cross(d, [0, 0, 1]);
      S.as("plain", 0.45);
      S.grid(
        18,
        6,
        (u, v) => {
          const a = u * PI * 2,
            b = v * PI * 2,
            R = 0.04 + Math.sin(b) * 0.003;
          return [
            ...add(
              add(add(c, d, Math.cos(b) * 0.008), n1, Math.cos(a) * R),
              [0, 0, 1],
              Math.sin(a) * R,
            ),
            "#4B3326",
          ];
        },
        { wrap: true },
      );
      S.as("plain", 0.2);
      S.ball(add(c, n1, -0.042), [0.005, 0.016, 0.016], "#E9ECEE", { basis: [n1, d, [0, 0, 1]] });
    }
    if (k === "headset") {
      S.as("plain", 0.4).w = B.head;
      S.tube(
        Array.from({ length: 11 }, (_, i) => {
          const a = lerp(-88, 88, i / 10) * D;
          return [Math.sin(a) * 0.243, 1.205 + Math.cos(a) * 0.262, -0.004];
        }),
        () => 0.016,
        () => 0.0065,
        "#F5F3F0",
        { n: 30, nu: 8, up: (p) => norm(sub(p, HEAD_C)) },
      );
      for (const s of [1, -1]) {
        S.ball([s * 0.24, 1.19, -0.004], [0.024, 0.048, 0.046], "#F5F3F0", { nu: 16, nv: 10 });
        S.ball([s * 0.256, 1.19, -0.004], [0.014, 0.03, 0.029], "#8E6FD0", { nu: 14, nv: 8 });
      }
      S.tube(
        [
          [0.25, 1.165, 0.02],
          [0.235, 1.1, 0.12],
          [0.13, 1.075, 0.225],
          [0.075, 1.083, 0.245],
        ],
        () => 0.0052,
        null,
        "#F5F3F0",
        { n: 16, nu: 6 },
      );
      S.ball([0.068, 1.084, 0.247], [0.014, 0.01, 0.01], "#2F2B38", {});
    }
    if (k === "beret") {
      S.as("cloth").w = B.head;
      const c = L.c5;
      S.grid(
        48,
        18,
        (u, v) => {
          const a = u * PI * 2,
            q = v * PI,
            R = Math.sin(q) ** 0.8 * (q < PI * 0.55 ? 0.25 : lerp(0.25, 0.185, smooth(0.55, 1, v))),
            y = 1.392 + Math.cos(q) * (q < PI / 2 ? 0.075 : 0.05);
          const x = Math.sin(a) * R,
            z = Math.cos(a) * R;
          return [
            x * 1.02 + 0.03 - 0.02 * (y - 1.4),
            y + x * 0.2 - z * 0.24 - 0.012,
            z - 0.03,
            mix(c, dark(c, 0.7), smooth(0.55, 0.95, v)),
          ];
        },
        { wrap: true },
      );
      S.tube(
        [
          [0.035, 1.478, -0.03],
          [0.038, 1.5, -0.034],
          [0.046, 1.518, -0.032],
        ],
        () => 0.007,
        null,
        dark(c, 0.8),
        { n: 6, nu: 6 },
      );
    }
    if (k === "earring") {
      S.as("plain", 0.25).w = B.head;
      for (const s of [1, -1]) {
        const c = [s * 0.222, 1.125, 0.006];
        if (L.top === "dress")
          S.grid(
            18,
            6,
            (u, v) => {
              const a = u * PI * 2,
                b = v * PI * 2,
                R = 0.024 + Math.cos(b) * 0.0036;
              return [
                c[0] + Math.sin(b) * 0.0036,
                c[1] - 0.012 + Math.cos(a) * R,
                c[2] + Math.sin(a) * R,
                "#E3B34A",
              ];
            },
            { wrap: true },
          );
        else S.ball(c, [0.009, 0.013, 0.009], L.top === "blouse" ? "#F3EFE6" : "#E3B34A", {});
      }
    }
    if (k === "goggles") {
      S.as("plain", 0.3).w = B.head;
      S.tube(
        Array.from({ length: 15 }, (_, i) =>
          headP(lerp(-178, 178, i / 14) * D, lerp(41, 16, Math.abs(i / 7 - 1)) * D, 0.052),
        ),
        () => 0.013,
        () => 0.004,
        "#3A3F44",
        { n: 50, nu: 6, up: (p) => norm(sub(p, HEAD_C)) },
      );
      for (const s of [1, -1]) {
        const p = headP(s * 17 * D, 41 * D, 0.066),
          n = norm(sub(p, HEAD_C)),
          bx = norm(cross([0, 1, 0], n)),
          by = cross(n, bx);
        S.ball(p, [0.05, 0.036, 0.02], "#F1A63B", { basis: [bx, by, n], p: 0.7 });
        S.ball(add(p, n, 0.013), [0.038, 0.026, 0.012], "#BFE6EE", { basis: [bx, by, n], p: 0.7 });
      }
    }
    if (k === "scarf") {
      S.as("cloth", 0.7).w = [
        [B.chest, 0.6],
        [B.neck, 0.4],
      ];
      const c = L.c5;
      S.grid(
        32,
        10,
        (u, v) => {
          const a = u * PI * 2,
            b = v * PI * 2,
            R = 0.073 + Math.cos(b) * 0.02 + 0.004 * Math.sin(a * 5 + b);
          return [
            Math.sin(a) * R,
            0.957 + Math.sin(b) * 0.021 - 0.01 * Math.cos(a),
            Math.cos(a) * R,
            mix(c, dark(c, 0.78), 0.5 + 0.5 * Math.sin(a * 5 + b)),
          ];
        },
        { wrap: true },
      );
      S.ball([0.045, 0.94, 0.083], [0.02, 0.018, 0.016], c, {});
      for (const [x, l] of [
        [0.03, 0.1],
        [0.062, 0.08],
      ])
        S.tube(
          [
            [0.045, 0.935, 0.088],
            [x + 0.008, 0.9, 0.112],
            [x + 0.01, 0.93 - l, 0.118],
          ],
          (t) => 0.01 + 0.012 * t,
          () => 0.004,
          (t) => mix(c, "#fff", t > 0.88 ? 0.7 : 0),
          { n: 10, nu: 8, w: B.chest, up: () => [0, 0, 1] },
        );
    }
  }
}
