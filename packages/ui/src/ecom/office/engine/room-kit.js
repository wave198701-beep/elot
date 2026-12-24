// 房间用色、海报和电商样品区的陈设。
import * as THREE from "three";
import * as TX from "./textures.js";
import { SKIN } from "./styles.js";
export const C = {
    wall: "#F1F4F2",
    trim: "#FFFFFF",
    steel: "#2E3A42",
    oak: "#DDB684",
    oakD: "#B98A58",
    oakL: "#EBCFA5",
    teal: "#2F7F86",
    navy: "#24425C",
    mustard: "#E9B44C",
    coral: "#E2656B",
    white: "#F8FAF9",
    grey: "#AEB9BD",
    leaf: ["#4E8F52", "#5FA25E", "#3F7C4B", "#79B567"],
    pot: ["#E9EDEC", "#D9764F", "#2F7F86", "#E9B44C"],
    back: "#CFDCDA",
    owner: "#B9783F",
    owner2: "#A86A36",
    owner3: "#C08348",
    sofa: "#DD7A5C",
    sofa2: "#E58D70",
    lead: "#C68E58",
    booth: "#7FA6C9",
    door: "#36909A",
    rug: 1,
    floor: "plank",
    kitchen: "terrazzo",
    lamp: null,
  },
  C0 = { ...C };
/** 换风格：室内颜色整套换掉。要在建房间之前调用 */
export function skin(style) {
  Object.assign(C, C0, SKIN[style] || {});
  if (SKIN[style]?.teal)
    C.door = "#" + new THREE.Color(C.teal).lerp(new THREE.Color("#ffffff"), 0.16).getHexString();
}
export const H = 2.3,
  DH = 0.54;
export const BOOKS = [
  "#D9574F",
  "#E9B44C",
  "#2F7F86",
  "#24425C",
  "#8A6BB5",
  "#F0EBDD",
  "#5FA25E",
  "#E08A4A",
  "#C7D3D8",
];
export function poster(x, W, H, p) {
  const poly = (c, l) => {
      x.fillStyle = c;
      x.beginPath();
      l.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H)));
      x.fill();
    },
    disc = (c, a, b, r) => {
      x.fillStyle = c;
      x.beginPath();
      x.arc(a * W, b * H, r * H, 0, 7);
      x.fill();
    },
    rect = (c, a, b, w, h) => {
      x.fillStyle = c;
      x.fillRect(a * W, b * H, w * W, h * H);
    };
  let ink = "#FFF6EC";
  {
    rect("#F2A541", 0, 0, 1, 1);
    disc("#F7C36F", 0.72, 0.62, 0.52);
    for (const [a, b, s, c, d] of [
      [0.5, 0.62, 0.22, "#C9834A", "#E0A066"],
      [0.73, 0.56, 0.28, "#B96F3B", "#D18F54"],
      [0.6, 0.34, 0.2, "#D99556", "#EDB47C"],
    ]) {
      const w = (s * H) / W;
      rect(c, a, b, w, s);
      poly(d, [
        [a, b],
        [a + w * 0.18, b - s * 0.2],
        [a + w * 1.18, b - s * 0.2],
        [a + w, b],
      ]);
      poly("#9A5A2D", [
        [a + w, b],
        [a + w * 1.18, b - s * 0.2],
        [a + w * 1.18, b + s * 0.8],
        [a + w, b + s],
      ]);
      rect("#F6E3C5", a + w * 0.42, b, w * 0.16, s);
    }
    rect("#2B4A6B", 0, 0.9, 1, 0.1);
    for (let i = 0; i < 12; i++) rect("#FFF6EC", i / 12 + 0.02, 0.94, 0.045, 0.02);
    ink = "#23303B";
  }
  x.fillStyle = ink;
  x.textAlign = "left";
  const fit = (t, px, y, w8, room) => {
    let k = px;
    do {
      x.font = `${w8} ${Math.round(H * k)}px ${TX.FONT}`;
      k -= 0.004;
    } while (x.measureText(t).width > W * room && k > 0.03);
    x.fillText(t, W * 0.07, H * y);
  };
  fit(p.a || "", 0.13, 0.27, 800, 0.6);
  fit(p.b || "", 0.062, 0.385, 600, 0.56);
}
const box = (b, x, y, z, w, h, d, i = 0) => {
  const c = ["#C98F55", "#B97B45", "#D6A06A"][i % 3];
  b.box(x, y, z, w, h, d, c, { r: 0.008 });
  b.box(x, y + h, z, w * 0.18, 0.002, d, "#EAD9BC");
  b.box(x, y + h * 0.35, z + d / 2 + 0.001, w * 0.34, h * 0.3, 0.002, "#F6F1E6");
};
export const bench = (b, o) => {
  const w = o.w;
  b.box(0, DH - 0.04, 0, w, 0.04, o.d, C.white, { r: 0.015 });
  for (const q of [-1, 1])
    b.box(q * (w / 2 - 0.08), 0, 0, 0.05, DH - 0.04, o.d - 0.1, C.oak, { r: 0.012 });
  b.box(0, 0.16, 0, w - 0.2, 0.025, o.d - 0.12, C.oak, { r: 0.008 });
};
/** 电商样品区：货架、打包台、纸箱堆 */
export const KIT = {
  big(b) {
    for (const x of [-0.72, 0.72])
      for (const z of [-0.2, 0.2]) b.box(x, 0, z, 0.035, 1.3, 0.035, C.steel);
    [0.1, 0.5, 0.9, 1.28].forEach((y, k) => {
      b.box(0, y, 0, 1.5, 0.025, 0.46, "#8FA3AB", { r: 0.004 });
      if (k > 2) return;
      let x = -0.62,
        i = k;
      while (x < 0.6) {
        const w = 0.2 + ((i * 7) % 3) * 0.06,
          h = 0.17 + ((i * 5) % 3) * 0.05;
        box(b, x + w / 2 - 0.05, y + 0.025, 0, w, h, 0.32, i++);
        x += w + 0.035;
      }
    });
  },
  top(b, w) {
    box(b, -w * 0.3, DH, 0, 0.24, 0.15, 0.22, 1);
    box(b, -w * 0.3, DH + 0.152, 0.01, 0.17, 0.1, 0.16, 2);
    b.box(w * 0.02, DH, -0.03, 0.2, 0.12, 0.18, "#3A454C", { r: 0.015 });
    b.box(w * 0.02, DH + 0.045, 0.075, 0.12, 0.004, 0.09, "#FFFFFF");
    b.torus(w * 0.26, DH + 0.055, 0.04, 0.05, 0.02, "#D9A24B", { seg: 20 });
    b.box(w * 0.38, DH, -0.06, 0.16, 0.05, 0.2, C.grey, { r: 0.01 });
    for (let i = 0; i < 3; i++)
      box(b, -w * 0.28 + i * w * 0.26, 0.185, 0, 0.2, 0.12 + (i % 2) * 0.04, 0.24, i);
  },
  low(b) {
    for (const z of [-0.2, 0, 0.2]) b.box(0, 0.02, z, 1.36, 0.05, 0.1, "#B98A55");
    b.box(0, 0.07, 0, 1.36, 0.025, 0.54, "#C99A63");
    let i = 0;
    for (const [x, y, w, h] of [
      [-0.42, 0.095, 0.44, 0.3],
      [0.08, 0.095, 0.46, 0.26],
      [0.5, 0.095, 0.32, 0.22],
      [-0.36, 0.395, 0.38, 0.24],
      [0.1, 0.355, 0.36, 0.2],
    ])
      box(b, x, y, 0, w, h, 0.42, i++);
  },
};
/** 一片叶子，盆栽共用 */
let LF;
export function leaf() {
  if (LF) return LF;
  const g = new THREE.SphereGeometry(0.5, 8, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5,
      x = p.getX(i),
      z = p.getZ(i);
    p.setXYZ(i, x * (1 - 0.35 * y), y, z * 0.16 + 0.22 * y * y);
  }
  g.computeVertexNormals();
  return (LF = g.toNonIndexed());
}
