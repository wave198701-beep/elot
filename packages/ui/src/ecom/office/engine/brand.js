// 品牌：把名字和标志画成贴图、描成立体字，挂到大楼、屏幕、飞艇和旗子上。
import * as THREE from "three";
import { canvas, tex, FONT } from "./textures.js";
import { dress } from "./styles.js";
const isDark = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 < 150;
};
export const B = {
  look: { name: "我的公司", slogan: "", color: "#19C3FF", logo: "" },
  img: null,
  rev: 0,
};
/** 读进标志图片；读不出来就用名字的第一个字 */
export async function setBrand(look, url) {
  let img = null;
  if (url)
    img = await new Promise((r) => {
      const i = new Image();
      i.onload = () => r(i.naturalWidth ? i : null);
      i.onerror = () => r(null);
      i.src = url;
    });
  B.look = dress(look);
  B.img = img;
  B.rev++;
}
/** 没有标志图片时，用名字的第一个字做一个 */
function mark(x, cx, cy, s, ink, hole) {
  if (B.img) {
    const k = Math.min(s / B.img.naturalWidth, s / B.img.naturalHeight),
      w = B.img.naturalWidth * k,
      h = B.img.naturalHeight * k;
    x.drawImage(B.img, cx - w / 2, cy - h / 2, w, h);
    return w;
  }
  const n = [...B.look.name][0] || "我";
  x.save();
  x.fillStyle = ink;
  x.beginPath();
  x.roundRect(cx - s / 2, cy - s / 2, s, s, s * 0.24);
  x.fill();
  x.globalCompositeOperation = hole ? "destination-out" : "source-over";
  x.fillStyle = hole ? "#000" : isDark(ink) ? "#fff" : "#13202A";
  x.font = `800 ${s * 0.62}px ${FONT}`;
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  const m = x.measureText(n);
  x.fillText(
    n,
    cx - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2,
    cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  );
  x.restore();
  return s;
}
/** 横幅：标志 + 名字。返回画布，四周留 pad 像素 */
export function lockup({ h = 220, ink = "#FFFFFF", pad = 24, tint = null, neon = false } = {}) {
  const c0 = canvas(8, 8),
    m = c0.getContext("2d"),
    fs = h * 0.78;
  m.font = `800 ${fs}px ${FONT}`;
  const name = B.look.name,
    tw = m.measureText(name).width,
    iw = B.img ? h * Math.min(2.2, B.img.naturalWidth / B.img.naturalHeight) : h * 0.92,
    gap = h * 0.24,
    W = Math.ceil(iw + gap + tw + pad * 2),
    H = Math.ceil(h + pad * 2),
    c = canvas(W, H),
    x = c.getContext("2d");
  if (neon && !B.img) {
    x.lineJoin = "round";
    const s = h * 0.86,
      X = pad + h * 0.06,
      Y = pad + (h - s) / 2;
    for (const [w, col, bl] of [
      [h * 0.075, tint, h * 0.12],
      [h * 0.05, tint, h * 0.05],
      [h * 0.022, "#FFFFFF", 0],
    ]) {
      x.lineWidth = w;
      x.strokeStyle = col;
      x.shadowColor = tint;
      x.shadowBlur = bl;
      x.beginPath();
      x.roundRect(X, Y, s, s, s * 0.26);
      x.stroke();
    }
    x.shadowBlur = 0;
    x.font = `800 ${s * 0.6}px ${FONT}`;
    x.textAlign = "center";
    x.fillStyle = "#FFFFFF";
    x.shadowColor = tint;
    x.shadowBlur = h * 0.1;
    const n = [...name][0] || "我",
      q = x.measureText(n);
    x.fillText(
      n,
      X + s / 2 - (q.actualBoundingBoxRight - q.actualBoundingBoxLeft) / 2,
      Y + s / 2 + (q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2,
    );
    x.shadowBlur = 0;
  } else mark(x, pad + iw / 2, pad + h / 2, h * 0.92, tint || ink, true);
  x.font = `800 ${fs}px ${FONT}`;
  x.textAlign = "left";
  x.textBaseline = "alphabetic";
  const q = x.measureText(name),
    y = pad + h / 2 + (q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2,
    X = pad + iw + gap;
  if (neon) {
    x.lineJoin = "round";
    for (const [w, col, bl] of [
      [h * 0.055, ink, h * 0.13],
      [h * 0.035, ink, h * 0.05],
      [h * 0.016, "#FFFFFF", 0],
    ]) {
      x.lineWidth = w;
      x.strokeStyle = col;
      x.shadowColor = ink;
      x.shadowBlur = bl;
      x.strokeText(name, X, y);
    }
    x.shadowBlur = 0;
  } else {
    x.fillStyle = ink;
    x.fillText(name, X, y);
  }
  return c;
}
export function markCanvas(s = 512, ink = B.look.color, hole = true) {
  const c = canvas(s, s);
  mark(c.getContext("2d"), s / 2, s / 2, s * 0.9, ink, hole);
  return c;
}
/** 把画布上不透明的部分描成多边形（走方格），再抽掉多余的点 */
export function trace(c, { res = 300, cut = 118.5, eps = 0.5 } = {}) {
  const k = res / c.height,
    W = Math.ceil(c.width * k) + 2,
    H = res + 2,
    s = canvas(W, H),
    x = s.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(c, 1, 1, W - 2, H - 2);
  const a = x.getImageData(0, 0, W, H).data,
    v = (X, Y) => (X < 0 || Y < 0 || X >= W || Y >= H ? 0 : a[(Y * W + X) * 4 + 3]),
    next = new Map(),
    key = (p) => Math.round(p[0] * 512) * 1048576 + Math.round(p[1] * 512),
    lp = (a0, a1) => (cut - a0) / (a1 - a0);
  for (let Y = -1; Y < H; Y++)
    for (let X = -1; X < W; X++) {
      const p = v(X, Y),
        q = v(X + 1, Y),
        r = v(X + 1, Y + 1),
        t = v(X, Y + 1),
        id = (p > cut ? 8 : 0) | (q > cut ? 4 : 0) | (r > cut ? 2 : 0) | (t > cut ? 1 : 0);
      if (!id || id === 15) continue;
      const T = [X + lp(p, q), Y],
        R = [X + 1, Y + lp(q, r)],
        D = [X + lp(t, r), Y + 1],
        L = [X, Y + lp(p, t)],
        put = (m, n) => {
          next.set(key(m), [m, n]);
        };
      switch (id) {
        case 1:
          put(D, L);
          break;
        case 2:
          put(R, D);
          break;
        case 3:
          put(R, L);
          break;
        case 4:
          put(T, R);
          break;
        case 5:
          put(T, L);
          put(D, R);
          break;
        case 6:
          put(T, D);
          break;
        case 7:
          put(T, L);
          break;
        case 8:
          put(L, T);
          break;
        case 9:
          put(D, T);
          break;
        case 10:
          put(L, D);
          put(R, T);
          break;
        case 11:
          put(R, T);
          break;
        case 12:
          put(L, R);
          break;
        case 13:
          put(D, R);
          break;
        case 14:
          put(L, D);
      }
    }
  const loops = [];
  while (next.size) {
    const [k0] = next.keys(),
      l = [];
    let kk = k0,
      g = 0;
    while (next.has(kk) && g++ < 60000) {
      const [p, q] = next.get(kk);
      next.delete(kk);
      l.push(p);
      kk = key(q);
    }
    if (l.length > 8) loops.push(l);
  }
  const rdp = (l) => {
      const n = l.length,
        keep = new Uint8Array(n),
        st = [];
      let far = 0,
        fd = 0;
      for (let i = 1; i < n; i++) {
        const d = Math.hypot(l[i][0] - l[0][0], l[i][1] - l[0][1]);
        if (d > fd) {
          fd = d;
          far = i;
        }
      }
      keep[0] = keep[far] = 1;
      st.push([0, far], [far, n]);
      while (st.length) {
        const [i, j] = st.pop(),
          A = l[i],
          Z = l[j % n],
          dx = Z[0] - A[0],
          dy = Z[1] - A[1],
          q = Math.hypot(dx, dy) || 1;
        let m = -1,
          md = eps;
        for (let k2 = i + 1; k2 < j; k2++) {
          const d = Math.abs((l[k2][0] - A[0]) * dy - (l[k2][1] - A[1]) * dx) / q;
          if (d > md) {
            md = d;
            m = k2;
          }
        }
        if (m > 0) {
          keep[m] = 1;
          st.push([i, m], [m, j]);
        }
      }
      return l.filter((_, i) => keep[i]);
    },
    area = (l) => {
      let s2 = 0;
      for (let i = 0; i < l.length; i++) {
        const p = l[i],
          q = l[(i + 1) % l.length];
        s2 += p[0] * q[1] - q[0] * p[1];
      }
      return s2 / 2;
    },
    inside = (p, l) => {
      let r = false;
      for (let i = 0, j = l.length - 1; i < l.length; j = i++)
        if (
          l[i][1] > p[1] !== l[j][1] > p[1] &&
          p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]
        )
          r = !r;
      return r;
    };
  const L = loops
      .map(rdp)
      .filter((l) => l.length > 2 && Math.abs(area(l)) > 1.5)
      .map((l) => ({ l, a: Math.abs(area(l)) }))
      .sort((p, q) => q.a - p.a),
    out = [];
  for (const q of L) {
    const up = L.filter((o) => o !== q && o.a > q.a && inside(q.l[0], o.l));
    q.deep = up.length;
    q.up = up[up.length - 1];
  }
  for (const q of L)
    if (q.deep % 2 === 0) {
      const V2 = (p) => new THREE.Vector2((p[0] - W / 2) / res, (H / 2 - p[1]) / res);
      const sh = new THREE.Shape(q.l.map(V2));
      for (const h of L)
        if (h.deep === q.deep + 1 && h.up === q) sh.holes.push(new THREE.Path(h.l.map(V2)));
      out.push(sh);
    }
  return { shapes: out, w: (W - 2) / res, h: 1 };
}
/** 立体发光字：正面用贴图，侧面深色，背后一圈柔光。kind：led 发光字，solid 实心字，neon 灯管 */
export function sign(width, height, kind = "led") {
  const g = new THREE.Group(),
    col = B.look.color,
    own = [],
    pad = 24;
  const white = kind === "solid" ? col : kind === "neon" ? col : "#FFFFFF",
    c = lockup({
      ink: white,
      tint: kind === "solid" ? col : col,
      pad: kind === "neon" ? 60 : pad,
      neon: kind === "neon",
    }),
    asp = c.width / c.height,
    H = Math.min(height, width / asp),
    W = H * asp,
    fat = canvas(c.width, c.height),
    fx = fat.getContext("2d");
  if (kind !== "neon")
    for (let i = 0; i < 12; i++)
      fx.drawImage(c, Math.cos(i * 0.5236) * 5, Math.sin(i * 0.5236) * 5);
  fx.drawImage(c, 0, 0);
  /* 边缘多铺一圈颜色，立体字的边才不会发黑 */ const map = tex(fat, { aniso: 4 });
  own.push(map);
  const glow = canvas(Math.round(c.width / 3) + 80, Math.round(c.height / 3) + 80),
    gx = glow.getContext("2d");
  gx.filter = "blur(15px)";
  const tc = canvas(c.width, c.height),
    tx = tc.getContext("2d");
  tx.drawImage(c, 0, 0);
  tx.globalCompositeOperation = "source-atop";
  tx.fillStyle = col;
  tx.globalAlpha = 0.75;
  tx.fillRect(0, 0, c.width, c.height);
  gx.drawImage(tc, 40, 40, c.width / 3, c.height / 3);
  gx.drawImage(tc, 40, 40, c.width / 3, c.height / 3);
  const gt = tex(glow, { aniso: 1 }),
    gm = new THREE.MeshBasicMaterial({
      map: gt,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: kind === "solid" ? 0 : 0.95,
      fog: false,
    }),
    gp = new THREE.Mesh(
      new THREE.PlaneGeometry(
        (W * (c.width / 3 + 80)) / (c.width / 3),
        (H * (c.height / 3 + 80)) / (c.height / 3),
      ),
      gm,
    );
  gp.renderOrder = 6;
  own.push(gt, gm, gp.geometry);
  let face;
  if (kind === "neon") {
    face = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    face.renderOrder = 7;
    face.position.z = 0.05;
    gp.position.z = -0.02;
    own.push(face.geometry, face.material);
    g.add(gp, face);
  } else {
    const T = trace(c),
      geo = new THREE.ExtrudeGeometry(T.shapes, {
        depth: 0.13,
        bevelEnabled: false,
        curveSegments: 1,
      }),
      p = geo.attributes.position,
      uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / T.w + 0.5, p.getY(i) + 0.5);
    face = new THREE.Mesh(geo, [
      kind === "solid"
        ? new THREE.MeshStandardMaterial({
            map,
            roughness: 0.5,
            emissive: "#ffffff",
            emissiveMap: map,
            emissiveIntensity: 0.28,
          })
        : new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }),
      new THREE.MeshStandardMaterial({
        color: kind === "solid" ? "#FFFFFF" : new THREE.Color(col).multiplyScalar(0.35),
        emissive: kind === "solid" ? "#000000" : col,
        emissiveIntensity: 0.35,
        roughness: 0.6,
      }),
    ]);
    face.scale.set(H, H, H);
    face.castShadow = kind === "solid";
    gp.position.z = 0.02;
    own.push(geo, ...face.material);
    g.add(gp, face);
  }
  g.userData = { w: W, h: H, face, gm, own, kind };
  return g;
}
/** 大屏幕画面：标志在上，名字和口号在下 */
export function screenCanvas(w, h, { bg = null } = {}) {
  const c = canvas(w, h),
    x = c.getContext("2d"),
    col = B.look.color,
    tall = h > w;
  if (bg !== "none") {
    const g = x.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, bg || "#07111C");
    g.addColorStop(1, new THREE.Color(col).multiplyScalar(0.28).getStyle());
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  const s = tall ? w * 0.56 : h * 0.5;
  mark(x, tall ? w / 2 : h * 0.44, tall ? h * 0.3 : h / 2, s, B.img ? "#fff" : col, false);
  let fs = tall ? w * 0.2 : h * 0.28;
  const fit = (t, px, max) => {
    let k = px;
    do {
      x.font = `800 ${k}px ${FONT}`;
      k -= 2;
    } while (x.measureText(t).width > max && k > 10);
  };
  x.fillStyle = "#FFFFFF";
  x.textAlign = tall ? "center" : "left";
  fit(B.look.name, fs, tall ? w * 0.88 : w - h * 0.92);
  x.fillText(
    B.look.name,
    tall ? w / 2 : h * 0.82,
    tall ? h * 0.62 : h * (B.look.slogan ? 0.52 : 0.6),
  );
  if (B.look.slogan) {
    fit(B.look.slogan, fs * 0.5, tall ? w * 0.84 : w - h * 0.92);
    x.fillStyle = new THREE.Color(col).lerp(new THREE.Color("#fff"), 0.45).getStyle();
    x.fillText(B.look.slogan, tall ? w / 2 : h * 0.82, tall ? h * 0.71 : h * 0.72);
  }
  return c;
}
/** 把品牌拆成一群亮点的位置，给无人机编队用 */
export function dots(kind, n) {
  const c =
      kind === "mark"
        ? markCanvas(120, "#fff")
        : lockup({ h: 60, ink: "#fff", tint: "#fff", pad: 2 }),
    x = c.getContext("2d", { willReadFrequently: true }),
    a = x.getImageData(0, 0, c.width, c.height).data,
    p = [];
  for (let Y = 0; Y < c.height; Y++)
    for (let X = 0; X < c.width; X++) if (a[(Y * c.width + X) * 4 + 3] > 130) p.push([X, Y]);
  const o = new Float32Array(n * 3),
    k = 1 / c.height,
    col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const q = p[Math.floor(((i * 0.61803399) % 1) * p.length)] || [0, 0],
      j = Math.sin(i * 12.9898) * 43758.5453,
      r = j - Math.floor(j);
    o[i * 3] = (q[0] - c.width / 2 + r - 0.5) * k;
    o[i * 3 + 1] = (c.height / 2 - q[1] + ((r * 7) % 1) - 0.5) * k;
    const at = (q[1] * c.width + q[0]) * 4;
    col[i * 3] = a[at] / 255;
    col[i * 3 + 1] = a[at + 1] / 255;
    col[i * 3 + 2] = a[at + 2] / 255;
  }
  return { p: o, col, w: c.width * k };
}
