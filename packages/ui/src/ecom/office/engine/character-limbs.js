// 手和鞋。
import { mix, dark, smooth, lerp, add, cross } from "./skin.js";
import { B, D0 } from "./rig.js";
const PI = Math.PI;
const blushC2 = (sk) => mix(sk, "#E8545A", 0.4);
export function hands(S, L, J) {
  for (const e of [0, 1]) {
    const s = e ? -1 : 1,
      d = D0(s),
      W0 = J[7 + e * 3],
      pn = cross([0, 0, 1], d).map((q) => q * -s),
      w = e ? B.haR : B.haL;
    /* pn 指向掌心（朝身体） */ const Bz = [[0, 0, 1], d, pn];
    const at = (l, z, n) => add(add(add(W0, d, l), [0, 0, 1], z), pn, n);
    S.as("skin").w = w;
    S.ball(at(0.03, 0.001, 0.001), [0.031, 0.038, 0.017], () => mix(L.skin, blushC2(L.skin), 0.2), {
      basis: Bz,
      p: 0.86,
      nu: 14,
      nv: 10,
      w,
    });
    S.ball(at(-0.002, 0, 0), [0.026, 0.022, 0.021], L.skin, {
      basis: Bz,
      w: [
        [w, 0.6],
        [w - 1, 0.4],
      ],
    });
    [
      [-0.021, 0.03, 0.0088],
      [-0.0075, 0.0365, 0.0094],
      [0.0075, 0.036, 0.0094],
      [0.021, 0.031, 0.0088],
    ].forEach(([z, l, q]) =>
      S.tube(
        [at(0.05, z, 0.001), at(0.056 + l * 0.5, z * 1.08, 0.004), at(0.055 + l, z * 1.1, 0.0125)],
        (t) => q * (t > 0.8 ? Math.sqrt(Math.max(0.02, 1 - ((t - 0.8) / 0.2) ** 2)) : 1),
        null,
        (t) => mix(L.skin, blushC2(L.skin), 0.15 + 0.4 * smooth(0.7, 1, t)),
        { n: 10, nu: 8, up: () => pn, w },
      ),
    );
    S.tube(
      [at(0.014, 0.02, 0.004), at(0.03, 0.039, 0.01), at(0.049, 0.044, 0.017)],
      (t) => 0.0104 * (t > 0.8 ? Math.sqrt(Math.max(0.02, 1 - ((t - 0.8) / 0.2) ** 2)) : 1),
      null,
      (t) => mix(L.skin, blushC2(L.skin), 0.15 + 0.4 * smooth(0.7, 1, t)),
      { n: 10, nu: 8, up: () => pn, w },
    );
  }
}
export function shoes(S, L) {
  for (const e of [0, 1]) {
    const s = e ? -1 : 1,
      x = s * 0.075,
      w = e ? B.ftR : B.ftL,
      c4 = L.c4,
      t = L.shoe;
    S.w = w;
    const sole = t === "sneaker" ? "#FBFAF5" : t === "boot" ? "#3A2C22" : dark(c4, 0.55);
    S.as("plain", 0.7);
    S.ball([x, 0.015, 0.028], [0.049, 0.016, 0.092], sole, { p: 0.55, nu: 22, nv: 8 });
    S.as(
      t === "sneaker" ? "cloth" : "plain",
      t === "loafer" ? 0.35 : t === "boot" ? 0.6 : undefined,
    );
    S.grid(
      24,
      16,
      (u, v) => {
        const a = u * PI * 2,
          q = v,
          y = lerp(0.018, t === "boot" ? 0.125 : 0.092, q),
          op = smooth(0.15, 1, q);
        const fz = lerp(0.112, 0.036, Math.pow(op, 0.72)),
          bz = lerp(-0.056, -0.043, op),
          rx = lerp(0.046, 0.041, op),
          cz = (fz + bz) / 2,
          rz = (fz - bz) / 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        return [
          x + Math.sign(sa) * Math.abs(sa) ** 0.85 * rx,
          y,
          cz + Math.sign(ca) * Math.abs(ca) ** 0.9 * rz,
          t === "sneaker" && ca > 0.45 && y < 0.05 ? mix(c4, "#fff", 0.35) : c4,
        ];
      },
      { wrap: true, about: [x, 0.05, 0.02] },
    );
    S.ball(
      [x, t === "boot" ? 0.122 : 0.09, -0.003],
      [0.04, 0.012, 0.039],
      t === "boot" ? mix(c4, "#fff", 0.15) : dark(c4, 0.8),
      { nu: 16, nv: 6 },
    );
    if (t !== "loafer") {
      S.as("cloth");
      for (let i = 0; i < 3; i++) {
        const y = 0.062 + i * 0.014,
          z = 0.083 - i * 0.016;
        S.tube(
          [
            [x - 0.019, y - 0.003, z - 0.004],
            [x, y + 0.004, z + 0.003],
            [x + 0.019, y - 0.003, z - 0.004],
          ],
          () => 0.0036,
          null,
          t === "boot" ? "#E9DDBE" : "#FFFFFF",
          { n: 6, nu: 6, up: () => [0, 1, 0.4] },
        );
      }
    } else
      S.tube(
        [
          [x - 0.036, 0.055, 0.052],
          [x, 0.071, 0.062],
          [x + 0.036, 0.055, 0.052],
        ],
        () => 0.009,
        () => 0.004,
        dark(c4, 0.8),
        { n: 8, nu: 6, up: () => [0, 1, 0.5] },
      );
  }
}
