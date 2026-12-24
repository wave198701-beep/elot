// 全部贴图由程序在画布上绘制，无外部素材。
import * as THREE from "three";
import { makeRng } from "./rng.js";
export const FONT =
  '"PingFang SC","Microsoft YaHei","HarmonyOS Sans SC","Noto Sans CJK SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
export const QUALITY = { aniso: 8 };
export function tex(c, { repeat = false, srgb = true, aniso = 8, mip = true } = {}) {
  aniso = Math.min(aniso, QUALITY.aniso);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (!mip) {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  return t;
}
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const shade = (hex, k) => {
  const [r, g, b] = rgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};
function noise(ctx, w, h, amt, rng) {
  const d = ctx.getImageData(0, 0, w, h),
    a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const n = (rng() - 0.5) * amt;
    a[i] += n;
    a[i + 1] += n;
    a[i + 2] += n;
  }
  ctx.putImageData(d, 0, 0);
}

const FLOORS = {
  carpet(ctx, S, base, r) {
    const n = 4,
      q = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = shade(base, 0.975 + r() * 0.05);
        ctx.fillRect(i * q, j * q, q, q);
        ctx.globalAlpha = 0.045;
        ctx.strokeStyle = (i + j) % 2 ? "#fff" : "#000";
        ctx.lineWidth = 2;
        for (let k = 4; k < q; k += 8) {
          ctx.beginPath();
          if ((i + j) % 2) {
            ctx.moveTo(i * q + k, j * q);
            ctx.lineTo(i * q + k, j * q + q);
          } else {
            ctx.moveTo(i * q, j * q + k);
            ctx.lineTo(i * q + q, j * q + k);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    noise(ctx, S, S, 16, r);
  },
  wood(ctx, S, base, r) {
    const rows = 16,
      h = S / rows;
    for (let i = 0; i < rows; i++) {
      let x = -r() * S * 0.4;
      while (x < S) {
        const w = S * (0.28 + r() * 0.3);
        ctx.fillStyle = shade(base, 0.86 + r() * 0.24);
        ctx.fillRect(x, i * h, w - 1.5, h - 1.5);
        ctx.globalAlpha = 0.07;
        ctx.strokeStyle = "#3A2410";
        for (let k = 0; k < 4; k++) {
          const y = i * h + r() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.bezierCurveTo(x + w * 0.3, y + r() * 5 - 2, x + w * 0.6, y - r() * 5 + 2, x + w, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        x += w;
      }
    }
    noise(ctx, S, S, 7, r);
  },
  plank(ctx, S, base, r) {
    const rows = 12,
      h = S / rows;
    for (let i = 0; i < rows; i++) {
      let x = -((i * 0.37) % 1) * S * 0.5;
      while (x < S) {
        const w = S * 0.5;
        ctx.fillStyle = shade(base, 0.93 + r() * 0.12);
        ctx.fillRect(x, i * h, w - 1, h - 1);
        for (let k = 0; k < 7; k++) {
          ctx.globalAlpha = 0.05 + r() * 0.05;
          ctx.strokeStyle = r() > 0.5 ? "#7a5230" : "#fff3dd";
          ctx.lineWidth = 1 + r();
          const y = i * h + 3 + r() * (h - 6);
          ctx.beginPath();
          ctx.moveTo(x + 2, y);
          ctx.bezierCurveTo(
            x + w * 0.3,
            y + (r() - 0.5) * 5,
            x + w * 0.6,
            y + (r() - 0.5) * 5,
            x + w - 3,
            y,
          );
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(80,50,26,.34)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x, i * h, w, h);
        x += w;
      }
    }
    noise(ctx, S, S, 5, r);
  },
  terrazzo(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    const cs = ["#C8A27C", "#8D8A86", "#B9BDB4", "#D9B9A2", "#6F7F83", "#FFFFFF", "#A8643F"];
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = cs[(r() * cs.length) | 0];
      ctx.globalAlpha = 0.5 + r() * 0.4;
      const x = r() * S,
        y = r() * S,
        q = 1.5 + r() * r() * 7;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * 6.28 + r();
        ctx.lineTo(
          x + Math.cos(a) * q * (0.6 + r() * 0.6),
          y + Math.sin(a) * q * (0.6 + r() * 0.6),
        );
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(150,130,105,.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, S, S);
    noise(ctx, S, S, 6, r);
  },
  concrete(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) {
      const x = r() * S,
        y = r() * S,
        q = 30 + r() * 110;
      for (const ox of [0, S, -S])
        for (const oy of [0, S, -S]) {
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q);
          const v = r() > 0.5 ? "255,255,255" : "60,60,60";
          g.addColorStop(0, `rgba(${v},.045)`);
          g.addColorStop(1, `rgba(${v},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, S, S);
        }
    }
    ctx.strokeStyle = "rgba(60,60,60,.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, S, S);
    noise(ctx, S, S, 8, r);
  },
  dark(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    noise(ctx, S, S, 7, r);
    ctx.strokeStyle = "rgba(120,200,190,.20)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo((i * S) / 4, 0);
      ctx.lineTo((i * S) / 4, S);
      ctx.moveTo(0, (i * S) / 4);
      ctx.lineTo(S, (i * S) / 4);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(140,230,215,.45)";
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.arc((i * S) / 4, (j * S) / 4, 3, 0, 7);
        ctx.fill();
      }
  },
  tech(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        ctx.fillStyle = shade(base, 0.92 + r() * 0.16);
        ctx.fillRect((i * S) / 4 + 1, (j * S) / 4 + 1, S / 4 - 2, S / 4 - 2);
      }
    noise(ctx, S, S, 5, r);
    ctx.strokeStyle = "rgba(90,200,255,.30)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) {
      ctx.strokeRect((i * S) / 2, (i * S) / 2, S / 2, S / 2);
    }
    ctx.strokeStyle = "rgba(160,190,220,.10)";
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo((i * S) / 4, 0);
      ctx.lineTo((i * S) / 4, S);
      ctx.moveTo(0, (i * S) / 4);
      ctx.lineTo(S, (i * S) / 4);
      ctx.stroke();
    }
  },
  check(ctx, S, base, r) {
    const n = 6,
      q = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = shade((i + j) % 2 ? base : "#D9CDC6", 0.94 + r() * 0.1);
        ctx.fillRect(i * q, j * q, q - 1, q - 1);
      }
    noise(ctx, S, S, 7, r);
  },
  marble(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = `rgba(150,160,172,${0.05 + r() * 0.12})`;
      ctx.lineWidth = 1 + r() * 3;
      let x = r() * S,
        y = -10;
      ctx.beginPath();
      ctx.moveTo(x, y);
      while (y < S + 10) {
        x += (r() - 0.45) * 46;
        y += 14 + r() * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(150,160,172,.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, S / 2, S / 2);
    ctx.strokeRect(S / 2, S / 2, S / 2, S / 2);
    noise(ctx, S, S, 4, r);
  },
  panel(ctx, S, base, r) {
    const n = 4,
      q = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = shade(base, 0.93 + r() * 0.12);
        ctx.fillRect(i * q, j * q, q, q);
        ctx.strokeStyle = "rgba(40,50,62,.42)";
        ctx.lineWidth = 2;
        ctx.strokeRect(i * q + 1, j * q + 1, q - 2, q - 2);
        ctx.fillStyle = "rgba(40,50,62,.35)";
        for (const a of [9, q - 9])
          for (const b of [9, q - 9]) {
            ctx.beginPath();
            ctx.arc(i * q + a, j * q + b, 2.4, 0, 7);
            ctx.fill();
          }
        if (r() < 0.2) {
          ctx.fillStyle = "rgba(255,176,32,.6)";
          for (let k = 0; k < 5; k++) ctx.fillRect(i * q + 22 + k * 14, j * q + q - 18, 7, 6);
        }
      }
    noise(ctx, S, S, 6, r);
  },
  grass(ctx, S, base, r) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = shade(base, 0.82 + r() * 0.42);
      ctx.fillRect(r() * S, r() * S, 1.5, 3 + r() * 5);
    }
    noise(ctx, S, S, 12, r);
  },
  paving(ctx, S, base, r) {
    const n = 8,
      q = S / n;
    ctx.fillStyle = shade(base, 0.8);
    ctx.fillRect(0, 0, S, S);
    for (let i = -1; i <= n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = shade(base, 0.93 + r() * 0.13);
        ctx.fillRect(i * q + ((j % 2) * q) / 2 + 1, j * q + 1, q - 2, q - 2);
      }
    noise(ctx, S, S, 9, r);
  },
};
export const FLOOR_DEF = {
  carpetBlue: ["carpet", "#7C93B2", 4],
  carpetTeal: ["carpet", "#7FA8A2", 4],
  carpetSand: ["carpet", "#D2B48F", 4],
  carpetPlum: ["carpet", "#A396BC", 4],
  oak: ["wood", "#B98455", 4],
  pine: ["wood", "#DDB98A", 4],
  terrazzo: ["terrazzo", "#EEF0EC", 3],
  plank: ["plank", "#D9B382", 4],
  deck: ["wood", "#B08A66", 4],
  epoxy: ["concrete", "#C9CEC6", 4],
  concrete: ["concrete", "#8E9396", 5],
  dark: ["dark", "#3B504D", 4],
  corridor: ["concrete", "#E2DACC", 3],
  grass: ["grass", "#7E9A58", 8],
  paving: ["paving", "#D8CCB9", 4],
  asphalt: ["concrete", "#63666B", 8],
  tech: ["tech", "#4A5B6E", 4],
  slab: ["concrete", "#6B7987", 5],
  darkwood: ["wood", "#6A4436", 4],
  check: ["check", "#4E3A48", 3],
  wet: ["concrete", "#2F2B36", 5],
  marble: ["marble", "#F3F4F5", 4],
  whitedeck: ["wood", "#EAE4DA", 4],
  panel: ["panel", "#A9B2BC", 4],
};
const fc = {};
export function floorTexture(name) {
  if (fc[name]) return fc[name];
  const [k, base, size] = FLOOR_DEF[name];
  const S = 512,
    c = canvas(S, S),
    ctx = c.getContext("2d", { willReadFrequently: true });
  FLOORS[k](ctx, S, base, makeRng(name.length * 977 + base.charCodeAt(2)));
  const t = tex(c, { repeat: true, aniso: 16 });
  t.userData.size = size;
  return (fc[name] = t);
}

/** 俯视 AO：家具与墙脚的接触阴影 */
export function aoTexture(rect, obstacles) {
  const [x0, z0, w, h] = rect,
    k = Math.min(90, 2048 / w),
    W = Math.round(w * k),
    H = Math.round(h * k);
  const c = canvas(W, H),
    ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  const pass = (blur, grow, a) => {
    const m = canvas(W, H),
      x = m.getContext("2d");
    x.fillStyle = "rgb(38,26,24)";
    for (const o of obstacles)
      x.fillRect(
        (o.x0 - grow - x0) * k,
        (o.z0 - grow - z0) * k,
        (o.x1 - o.x0 + grow * 2) * k,
        (o.z1 - o.z0 + grow * 2) * k,
      );
    ctx.filter = `blur(${blur}px)`;
    ctx.globalAlpha = a;
    ctx.drawImage(m, 0, 0);
    ctx.globalAlpha = 1;
  };
  pass(k * 0.26, 0.06, 0.42);
  pass(k * 0.07, -0.02, 0.36);
  ctx.filter = "none";
  return tex(c, { srgb: false, aniso: 4 });
}
/** 俯视灯光图 */
export function lampTexture(rect, lamps, b) {
  const [x0, z0, w, h] = rect,
    k = Math.min(48, 1024 / w),
    W = Math.round(w * k),
    H = Math.round(h * k);
  const c = canvas(W, H),
    ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgb(112,94,78)";
  ctx.fillRect((b.x0 - x0) * k, (b.z0 - z0) * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k);
  ctx.globalCompositeOperation = "lighter";
  for (const l of lamps) {
    const [r, g, q] = rgb(l.color),
      i = l.i ?? 1,
      L = l.long || 0;
    for (const u of L ? [-0.35, 0, 0.35] : [0]) {
      const cx = (l.x + u * L - x0) * k,
        cz = (l.z - z0) * k,
        gr = ctx.createRadialGradient(cx, cz, 0, cx, cz, l.r * k),
        s = (a) => `rgba(${r},${g},${q},${a * i * (L ? 0.5 : 0.92)})`;
      gr.addColorStop(0, s(0.62));
      gr.addColorStop(0.3, s(0.4));
      gr.addColorStop(0.65, s(0.13));
      gr.addColorStop(1, s(0));
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, W, H);
    }
  }
  return tex(c, { srgb: true, aniso: 1 });
}

// ---------- 屏幕图集 4×4 ----------
export function screenAtlas() {
  const CW = 512,
    CH = 320,
    c = canvas(CW * 4, CH * 4),
    ctx = c.getContext("2d"),
    r = makeRng(42);
  const cell = (i, f) => {
    ctx.save();
    ctx.translate((i % 4) * CW, ((i / 4) | 0) * CH);
    ctx.beginPath();
    ctx.rect(0, 0, CW, CH);
    ctx.clip();
    f();
    ctx.restore();
  };
  const bg = (col) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, CW, CH);
  };
  const R = (x, y, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };
  const code = (b, cols) => {
    bg(b);
    let ind = 0;
    for (let y = 10; y < CH; y += 16) {
      ind = Math.max(0, Math.min(5, ind + ((r() * 3) | 0) - 1));
      R(10, y, 14, 7, "rgba(140,160,180,.35)");
      let x = 40 + ind * 22;
      const n = 1 + ((r() * 5) | 0);
      for (let k = 0; k < n; k++) {
        const w = 18 + r() * 74;
        if (x + w > CW - 16) break;
        R(x, y, w, 7, cols[(r() * cols.length) | 0]);
        x += w + 9;
      }
    }
  };
  cell(0, () =>
    code("#14202B", ["#7CC7FF", "#E6C07B", "#98D8AA", "#D7DEE6", "#D7DEE6", "#F08A9B"]),
  );
  cell(1, () => code("#10261F", ["#8CF0C0", "#CFF5E2", "#5FB892", "#F4E3A1"]));
  cell(2, () => {
    bg("#F4F1EC");
    R(0, 0, CW, 26, "#2C2F36");
    R(0, 26, 74, CH, "#E6E1D8");
    R(CW - 92, 26, 92, CH, "#ECE8E0");
    for (let i = 0; i < 8; i++) R(12, 42 + i * 32, 50, 18, i === 2 ? "#E4577B" : "#CFC8BC");
    R(108, 58, 122, 220, "#fff");
    R(250, 58, 122, 220, "#fff");
    R(116, 66, 106, 84, "#F3A7B8");
    R(116, 160, 80, 9, "#444");
    R(116, 178, 100, 6, "#BBB");
    R(116, 192, 92, 6, "#BBB");
    R(116, 236, 106, 26, "#E4577B");
    R(258, 66, 106, 50, "#8FC1C9");
    R(258, 124, 50, 60, "#F4C95D");
    R(314, 124, 50, 60, "#5E7CE2");
    R(258, 194, 106, 9, "#444");
    R(258, 212, 80, 6, "#BBB");
    for (let i = 0; i < 6; i++)
      R(
        CW - 80,
        44 + i * 40,
        68,
        24,
        ["#E4577B", "#F4C95D", "#5E7CE2", "#8FC1C9", "#2C2F36", "#F3A7B8"][i],
      );
  });
  cell(3, () => {
    bg("#26282E");
    const g = ctx.createLinearGradient(60, 30, 440, 290);
    g.addColorStop(0, "#F6B78E");
    g.addColorStop(1, "#E4577B");
    ctx.fillStyle = g;
    ctx.fillRect(70, 34, 372, 236);
    ctx.fillStyle = "#FCE9D7";
    ctx.beginPath();
    ctx.arc(330, 110, 44, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#8C3355";
    ctx.beginPath();
    ctx.moveTo(70, 270);
    ctx.lineTo(170, 150);
    ctx.lineTo(250, 230);
    ctx.lineTo(320, 170);
    ctx.lineTo(442, 270);
    ctx.fill();
    R(0, 0, 40, CH, "#1B1D22");
    for (let i = 0; i < 9; i++) R(9, 14 + i * 32, 22, 20, "#4B4F59");
    R(456, 0, 60, CH, "#1B1D22");
  });
  cell(4, () => {
    bg("#FFF9F2");
    const v = [70, 110, 90, 150, 130, 180, 165, 205];
    v.forEach((h, i) => R(24 + i * 38, 270 - h, 24, h, i > 5 ? "#EE6C3A" : "#F7C3A6"));
    ctx.strokeStyle = "#1F8F8A";
    ctx.lineWidth = 5;
    ctx.beginPath();
    v.forEach((h, i) => ctx.lineTo(36 + i * 38, 240 - h * 0.7));
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      R(350, 54 + i * 58, 140, 44, "#FBE8DB");
      R(360, 64 + i * 58, 50 + r() * 60, 10, "#EE6C3A");
      R(360, 82 + i * 58, 90, 6, "#D8B9A6");
    }
  });
  cell(5, () => {
    bg("#F7F3EE");
    R(0, 0, CW, 30, "#EE6C3A");
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 4; j++) {
        R(14 + i * 70, 44 + j * 68, 62, 60, "#fff");
        if (r() > 0.45)
          R(
            18 + i * 70,
            66 + j * 68,
            54,
            12,
            ["#F4C95D", "#EE6C3A", "#8FC1C9", "#C9C2FF"][(r() * 4) | 0],
          );
        if (r() > 0.6) R(18 + i * 70, 84 + j * 68, 40, 12, "#A7C7B7");
      }
  });
  cell(6, () => {
    bg("#FBFCFA");
    R(0, 0, CW, 24, "#1F8F8A");
    for (let j = 0; j < 17; j++)
      for (let i = 0; i < 7; i++) {
        ctx.strokeStyle = "#DDE5E1";
        ctx.strokeRect(i * 73, 24 + j * 18, 73, 18);
        R(
          i * 73 + (i ? 26 : 8),
          30 + j * 18,
          i ? 20 + r() * 22 : 50,
          6,
          j === 0 ? "#1F8F8A" : i === 6 && r() > 0.7 ? "#D9694F" : "#8C9A95",
        );
      }
  });
  cell(7, () => {
    bg("#0F2B2A");
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ["#5FE0C9", "#F4C95D", "#7C9EA0"][k];
      ctx.lineWidth = 4;
      ctx.beginPath();
      let y = 200 - k * 34;
      for (let x = 20; x < 492; x += 26) {
        y += (r() - 0.55) * 26;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) R(26 + i * 40, 294 - r() * 40, 20, 40, "rgba(95,224,201,.3)");
  });
  cell(8, () => {
    bg("#F6F3FB");
    for (let y = 8, i = 0; y < CH - 20; i++) {
      const L = i % 2 === 0,
        w = 120 + r() * 200,
        h = 26 + (r() > 0.6 ? 16 : 0);
      R(L ? 16 : CW - 16 - w, y, w, h, L ? "#fff" : "#8A63D2");
      R((L ? 16 : CW - 16 - w) + 12, y + 10, w * 0.7, 6, L ? "#B9AFCB" : "#E6DBFA");
      y += h + 12;
    }
  });
  cell(9, () => {
    bg("#231B33");
    for (let i = 0; i < 9; i++) {
      R(12, 10 + i * 35, CW - 24, 28, "#32274A");
      R(22, 18 + i * 35, 12, 12, ["#7FE3B0", "#F4C95D", "#F08A9B"][(r() * 3) | 0]);
      R(48, 20 + i * 35, 100 + r() * 160, 8, "#CFC2EA");
      R(400, 20 + i * 35, 70, 8, "#8A63D2");
    }
  });
  cell(10, () => {
    bg("#12301F");
    ctx.strokeStyle = "#D6B24A";
    ctx.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      let x = r() * CW,
        y = r() * CH;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        if (r() > 0.5) x += (r() - 0.5) * 160;
        else y += (r() - 0.5) * 120;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++)
      R(30 + r() * 420, 20 + r() * 250, 28 + r() * 40, 20 + r() * 26, "#1C1F22");
    R(210, 120, 90, 90, "#1C1F22");
    for (let i = 0; i < 9; i++) {
      R(214 + i * 9.5, 112, 5, 8, "#E9E2C8");
      R(214 + i * 9.5, 210, 5, 8, "#E9E2C8");
    }
  });
  cell(11, () => {
    bg("#0B1D1B");
    ctx.strokeStyle = "rgba(120,200,170,.25)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 43, 0);
      ctx.lineTo(i * 43, CH);
      ctx.moveTo(0, i * 32);
      ctx.lineTo(CW, i * 32);
      ctx.stroke();
    }
    ["#C8F05A", "#6FE7E0"].forEach((col, k) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let x = 0; x <= CW; x += 4) {
        const p = ((x + k * 50) % 170) / 170;
        const y = k
          ? 230 + Math.sin(x / 16) * 34
          : 100 - (p > 0.4 && p < 0.44 ? 60 : p >= 0.44 && p < 0.49 ? -30 : Math.sin(p * 9) * 7);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  });
  cell(12, () => {
    bg("#1D2126");
    R(100, 10, 312, 150, "#35506B");
    R(100, 100, 312, 60, "#D98C5F");
    ctx.fillStyle = "#F7E3B5";
    ctx.beginPath();
    ctx.arc(320, 70, 24, 0, 7);
    ctx.fill();
    for (let j = 0; j < 5; j++) {
      let x = 8;
      while (x < CW - 10) {
        const w = 30 + r() * 110;
        R(x, 178 + j * 27, w - 3, 22, ["#22A0C4", "#3E7A8D", "#7AB98F", "#B58A4A", "#5F6B78"][j]);
        x += w + (r() > 0.8 ? 24 : 0);
      }
    }
    R(230, 170, 3, 150, "#FF5D5D");
  });
  cell(13, () => {
    bg("#16181C");
    const g = ctx.createLinearGradient(0, 20, 0, 190);
    g.addColorStop(0, "#2C4F78");
    g.addColorStop(0.6, "#E8A877");
    g.addColorStop(1, "#3B2C33");
    ctx.fillStyle = g;
    ctx.fillRect(110, 16, 292, 164);
    for (let k = 0; k < 3; k++) {
      const x = 100 + k * 156,
        y = 254;
      const q = ctx.createRadialGradient(x, y, 4, x, y, 44);
      q.addColorStop(0, "#888");
      q.addColorStop(1, ["#C4504A", "#4AA36A", "#4A6FC4"][k]);
      ctx.fillStyle = q;
      ctx.beginPath();
      ctx.arc(x, y, 44, 0, 7);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x + r() * 20 - 10, y + r() * 20 - 10, 5, 0, 7);
      ctx.fill();
    }
  });
  cell(14, () => {
    bg("#2A2118");
    for (let i = 0; i < 3; i++) {
      R(20 + i * 160, 54, 148, 76, "#3B2F22");
      R(32 + i * 160, 70, 60 + r() * 40, 16, "#E8C88A");
      R(32 + i * 160, 100, 90, 8, "#8A755A");
    }
    ctx.strokeStyle = "#E8C88A";
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) ctx.lineTo(26 + i * 56, 280 - i * 9 - r() * 50);
    ctx.stroke();
  });
  cell(15, () => {
    bg("#0C1514");
    ctx.strokeStyle = "rgba(140,230,215,.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, CW - 32, CH - 32);
    ctx.textAlign = "center";
    ctx.textAlign = "left";
  });
  return tex(c, { aniso: 8 });
}

export function panel(w, h) {
  const c = canvas(w, h),
    t = tex(c, { aniso: 8 });
  return {
    c,
    x: c.getContext("2d"),
    t,
    w,
    h,
    done() {
      t.needsUpdate = true;
    },
  };
}
