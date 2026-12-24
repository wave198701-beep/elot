// 家具：每种一段，由 plans.js 里的平面数据决定放在哪。
import * as THREE from "three";
import { C, DH, BOOKS, KIT, bench, leaf } from "./room-kit.js";
const PI = Math.PI;
export function drawItem(room, o) {
  const b = room.b,
    g = room.gl,
    r = room.r;
  b.push(o.x, 0, o.z, o.rot);
  g.push(o.x, 0, o.z, o.rot);
  switch (o.type) {
    case "taskwall": {
      const w = o.w,
        y = 0.82,
        h = 1.06;
      b.box(0, y - 0.04, -0.02, w + 0.1, h + 0.08, 0.05, C.trim, { r: 0.015 });
      b.box(0, y - 0.075, 0.05, w * 0.7, 0.02, 0.1, C.trim, { r: 0.006 });
      for (let i = 0; i < 6; i++)
        b.cyl(-w * 0.3 + i * 0.09, y - 0.045, 0.06, 0.009, 0.009, 0.09, BOOKS[i], {
          seg: 8,
          rz: PI / 2,
          center: 1,
        });
      b.box(0, y + h + 0.13, 0.09, w, 0.03, 0.05, C.steel, { r: 0.01 });
      b.box(0, y + h + 0.124, 0.09, w - 0.08, 0.008, 0.032, "#FFF1DC", { glow: 1.8 });
      room.wall = { x: o.x, y: y + h / 2, z: o.z + 0.012, w, h };
      break;
    }
    case "library": {
      const w = o.w,
        h = 1.62,
        n = Math.round(w / 0.62),
        sw = w / n;
      b.box(0, 0, -o.d / 2 + 0.015, w, h, 0.02, C.back);
      for (let i = 0; i <= n; i++)
        b.box(-w / 2 + i * sw, 0, 0.01, 0.03, h, o.d, C.oak, { r: 0.006 });
      for (let k = 0; k <= 5; k++)
        b.box(0, (k * (h - 0.03)) / 5, 0.01, w, 0.03, o.d, C.oak, { r: 0.006 });
      room.books = [];
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 5; k++) {
          let x = -w / 2 + i * sw + 0.03;
          const y = (k * (h - 0.03)) / 5 + 0.03,
            end = -w / 2 + (i + 1) * sw - 0.03,
            keep = k === 2;
          if (r() < 0.16 && !keep) {
            b.push((x + end) / 2, y, 0.06);
            room.pot(b, 0.06, 0.08, (i + k) % 4);
            b.pop();
            continue;
          }
          while (x < end - 0.05) {
            const bw = 0.024 + r() * 0.024,
              bh = 0.17 + r() * 0.09;
            if (keep) {
              room.books.push({
                x: o.x + x + 0.016,
                y,
                z: o.z + 0.13,
                w: 0.03,
                h: 0.2 + (room.books.length % 3) * 0.02,
              });
              x += 0.035;
            } else {
              if (r() < 0.08) {
                x += 0.08;
                continue;
              }
              b.box(x + bw / 2, y, 0.11, bw - 0.003, bh, 0.17, r.pick(BOOKS), {
                r: 0.004,
                rz: r() < 0.05 ? 0.12 : 0,
              });
              x += bw;
            }
          }
        }
      b.box(0, h, 0, w + 0.03, 0.03, o.d + 0.02, C.oak, { r: 0.008 });
      for (let i = 0; i < Math.floor(w / 1.1); i++) {
        b.push(-w / 2 + 0.45 + i * 1.1, h + 0.03, 0);
        room.pot(b, 0.085, 0.11, i, ["fern", "snake"][i % 2]);
        b.pop();
      }
      break;
    }
    case "meettable": {
      const L = o.w,
        D = o.d;
      b.box(0, DH - 0.04, 0, L, 0.04, D, C.oakL, { r: 0.018 });
      for (const s of [-1, 1]) {
        b.box(s * (L / 2 - 0.28), 0, 0, 0.07, DH - 0.04, D * 0.5, C.white, { r: 0.02 });
        b.box(s * (L / 2 - 0.28), 0, 0, 0.09, 0.025, D * 0.72, C.white, { r: 0.01 });
      }
      b.push(0, DH, 0);
      room.pot(b, 0.06, 0.07, 1, "fern");
      b.pop();
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * L * 0.24,
          z = (i % 2 ? 1 : -1) * D * 0.24;
        b.box(x, DH, z, 0.14, 0.008, 0.19, i % 2 ? "#FFFFFF" : r.pick(BOOKS), {
          ry: (r() - 0.5) * 0.5,
        });
      }
      room.mug(b, L * 0.16, -D * 0.12, C.mustard);
      room.mug(b, -L * 0.2, D * 0.1, C.coral);
      break;
    }
    case "chair": {
      b.push(0, 0, 0, 0);
      const c = o.c;
      b.box(0, 0.255, 0, 0.35, 0.045, 0.34, c, { r: 0.021 });
      b.box(0, 0.4, 0.17, 0.34, 0.24, 0.035, c, { r: 0.017, rx: 0.14 });
      for (const sx of [-1, 1]) {
        b.box(sx * 0.14, 0, -0.13, 0.022, 0.26, 0.022, C.oakD, { r: 0.005, rz: sx * 0.06 });
        b.box(sx * 0.14, 0, 0.15, 0.022, 0.42, 0.022, C.oakD, { r: 0.005, rx: 0.06 });
      }
      b.pop();
      break;
    }
    case "stool": {
      const y = 0.47;
      b.cyl(0, y - 0.035, 0, 0.145, 0.135, 0.035, C.oak, { seg: 24 });
      for (let i = 0; i < 4; i++) {
        const a = PI / 4 + (i * PI) / 2;
        b.box(Math.sin(a) * 0.115, 0, Math.cos(a) * 0.115, 0.02, y - 0.03, 0.02, C.steel, {
          rz: -Math.sin(a) * 0.09,
          rx: Math.cos(a) * 0.09,
        });
      }
      b.torus(0, 0.17, 0, 0.13, 0.008, C.steel, { rx: PI / 2, seg: 24 });
      break;
    }
    case "longtable": {
      const y = 0.74;
      b.box(0, y - 0.045, 0, o.w, 0.045, o.d, C.oak, { r: 0.018 });
      for (const s of [-1, 1]) {
        b.box(s * (o.w / 2 - 0.2), 0, 0, 0.05, y - 0.045, o.d * 0.7, C.steel, { r: 0.01 });
      }
      b.box(0, 0.16, 0.0, o.w - 0.4, 0.03, 0.04, C.steel);
      const n = Math.floor(o.w / 0.9);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.9;
        if (i % 2 === 0) {
          b.push(x, y, 0.1);
          room.pot(b, 0.055, 0.09, i, "flower");
          b.pop();
        } else {
          b.cyl(x, y, 0.08, 0.13, 0.08, 0.05, C.white, { seg: 24 });
          for (let k = 0; k < 6; k++)
            b.ball(
              x + Math.sin(k * 1.05) * 0.06,
              y + 0.065,
              0.08 + Math.cos(k * 1.05) * 0.06,
              0.036,
              k % 2 ? "#F2A03D" : "#E9C53F",
              { smooth: 1, seg: 10 },
            );
        }
      }
      break;
    }
    case "counter": {
      const w = o.w,
        y = 0.68;
      b.box(0, 0.05, 0, w, y - 0.09, o.d - 0.06, C.teal, { r: 0.008 });
      b.box(0, 0, 0, w - 0.08, 0.05, o.d - 0.14, C.steel);
      const n = Math.round(w / 0.55);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / n;
        for (const s of [-1, 1]) {
          b.box(x, 0.08, s * (o.d / 2 - 0.029), w / n - 0.03, y - 0.16, 0.008, C.door, {
            r: 0.004,
          });
          b.box(x, y - 0.14, s * (o.d / 2 - 0.021), 0.1, 0.012, 0.014, C.mustard);
        }
      }
      b.box(0, y - 0.04, 0, w + 0.05, 0.04, o.d + 0.03, "#FFFFFF", { r: 0.012 }); // 咖啡机
      {
        const x = -w / 2 + 0.55;
        b.box(x, y, 0.03, 0.42, 0.05, 0.3, "#D9434E", { r: 0.015 });
        b.box(x, y + 0.05, 0.1, 0.4, 0.22, 0.15, "#D9434E", { r: 0.02 });
        b.box(x, y + 0.22, 0.0, 0.42, 0.09, 0.3, "#D9434E", { r: 0.03 });
        b.box(x, y + 0.31, 0.02, 0.38, 0.012, 0.24, C.grey);
        for (const s of [-1, 1]) {
          b.cyl(x + s * 0.09, y + 0.17, -0.07, 0.03, 0.03, 0.05, C.grey, { seg: 14 });
          b.box(x + s * 0.09, y + 0.18, -0.15, 0.02, 0.02, 0.11, "#2B2522", { r: 0.008 });
          b.cyl(x + s * 0.09, y + 0.05, -0.07, 0.026, 0.022, 0.05, C.white, { seg: 14 });
        }
        for (let i = 0; i < 5; i++)
          b.cyl(x - 0.14 + i * 0.07, y + 0.322, 0.02, 0.026, 0.023, 0.05, C.white, { seg: 12 });
        b.cyl(x + 0.32, y, 0.02, 0.05, 0.06, 0.12, C.steel, { seg: 14 });
        b.cyl(x + 0.32, y + 0.12, 0.02, 0.06, 0.04, 0.1, "#8A5A3A", { seg: 14 });
      }
      b.push(w / 2 - 0.3, y, 0);
      room.pot(b, 0.075, 0.09, 1, "fern");
      b.pop();
      b.cyl(w / 2 - 0.62, y, 0.02, 0.09, 0.09, 0.012, C.oakD, { seg: 22 });
      for (let k = 0; k < 4; k++)
        b.ball(
          w / 2 - 0.66 + (k % 2) * 0.075,
          y + 0.035,
          0.0 + (k > 1 ? 0.06 : -0.01),
          0.035,
          "#C98B4E",
          { smooth: 1, sy: 0.7, seg: 10 },
        );
      break;
    }
    case "sofa": {
      const w = o.w,
        c = C.sofa;
      b.box(0, 0.07, 0.02, w, 0.14, 0.66, c, { r: 0.05 });
      b.box(0, 0.12, -0.29, w, 0.44, 0.17, c, { r: 0.07, rx: -0.12 });
      for (const s of [-1, 1])
        b.box(s * (w / 2 - 0.07), 0.07, 0.02, 0.17, 0.36, 0.68, c, { r: 0.07 });
      const n = Math.round((w - 0.4) / 0.66);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * ((w - 0.32) / n);
        b.box(x, 0.19, 0.05, (w - 0.32) / n - 0.02, 0.1, 0.54, C.sofa2, { r: 0.04 });
        b.box(x, 0.28, -0.19, (w - 0.32) / n - 0.04, 0.27, 0.12, C.sofa2, { r: 0.05, rx: -0.2 });
      }
      b.box(-w / 2 + 0.27, 0.29, -0.1, 0.25, 0.22, 0.09, C.mustard, {
        r: 0.04,
        rx: -0.3,
        rz: 0.12,
      });
      b.box(w / 2 - 0.29, 0.29, -0.1, 0.23, 0.21, 0.09, C.teal, { r: 0.04, rx: -0.3, rz: -0.16 });
      for (const s of [-1, 1])
        for (const z of [-0.24, 0.27])
          b.cyl(s * (w / 2 - 0.12), 0, z, 0.018, 0.012, 0.08, C.oakD, { seg: 8 });
      break;
    }
    case "coffeetable":
      b.box(0, 0.24, 0, o.w, 0.035, o.d, C.oakL, { r: 0.016 });
      for (const s of [-1, 1])
        for (const z of [-1, 1])
          b.cyl(s * (o.w / 2 - 0.09), 0, z * (o.d / 2 - 0.08), 0.014, 0.01, 0.24, C.steel, {
            seg: 8,
          });
      b.box(-0.2, 0.275, 0.02, 0.17, 0.014, 0.22, C.coral, { ry: 0.3 });
      b.box(-0.19, 0.289, 0.02, 0.15, 0.012, 0.2, C.white, { ry: 0.1 });
      b.push(0.2, 0.275, 0);
      room.pot(b, 0.05, 0.06, 2, "cactus");
      b.pop();
      break;
    case "rug": {
      const c =
        "#" + new THREE.Color(o.c).lerp(new THREE.Color(C.wall), (1 - C.rug) * 0.9).getHexString();
      b.box(0, 0.004, 0, o.w, 0.012, o.d, c, { r: 0.005 });
      const c2 = new THREE.Color(c).lerp(new THREE.Color("#fff"), 0.42);
      if (o.style) {
        for (let i = 0; i < 7; i++)
          b.box(0, 0.0165, -o.d / 2 + ((i + 0.5) * o.d) / 7, o.w - 0.12, 0.0015, 0.05, c2);
      } else {
        for (const s of [-1, 1]) {
          b.box(0, 0.0165, s * (o.d / 2 - 0.12), o.w - 0.2, 0.0015, 0.035, c2);
          b.box(s * (o.w / 2 - 0.12), 0.0165, 0, 0.035, 0.0015, o.d - 0.24, c2);
        }
      }
      break;
    }
    case "owner": {
      const w = o.w,
        D = o.d;
      b.box(0, DH - 0.045, 0, w, 0.045, D, C.owner, { r: 0.02 });
      for (const s of [-1, 1]) {
        b.box(s * (w / 2 - 0.3), 0, 0, 0.5, DH - 0.05, D - 0.16, C.owner2, { r: 0.015 });
        for (let i = 0; i < 3; i++) {
          b.box(s * (w / 2 - 0.3), 0.04 + i * 0.15, D / 2 - 0.077, 0.44, 0.13, 0.012, C.owner3, {
            r: 0.005,
          });
          b.box(s * (w / 2 - 0.3), 0.1 + i * 0.15, D / 2 - 0.068, 0.13, 0.014, 0.016, C.mustard);
        }
      }
      b.box(0, 0.12, -D / 2 + 0.1, w - 1, 0.36, 0.02, C.owner2);
      room.lampDesk(b, -w / 2 + 0.24, -0.16, C.teal);
      b.box(0, DH, 0.18, 0.46, 0.012, 0.28, C.navy, { r: 0.005 });
      b.box(0.0, DH + 0.012, 0.18, 0.3, 0.012, 0.2, "#C9D2D5", { r: 0.005 });
      b.box(0, DH + 0.02, 0.075, 0.3, 0.19, 0.01, "#C9D2D5", { r: 0.005, rx: -0.24 });
      room.inbox = { x: o.x + w * 0.27, y: DH, z: o.z - 0.02 };
      b.box(w * 0.27, DH, -0.02, 0.34, 0.014, 0.26, C.mustard, { r: 0.005 });
      b.box(-w * 0.2, DH, -D / 2 + 0.12, 0.5, 0.1, 0.05, C.white, { r: 0.01, rx: 0.2 });
      room.plate = { x: o.x - w * 0.2, y: DH + 0.057, z: o.z - D / 2 + 0.09, w: 0.48, h: 0.095 };
      b.push(0, 0, D / 2 + 0.28, 0, 1.12);
      room.chair(b, "#7A4B35", { arms: 1 });
      b.box(0, 0.62, 0.245, 0.26, 0.12, 0.05, "#7A4B35", { r: 0.024, rx: 0.13 });
      b.pop();
      break;
    }
    case "booth": {
      const w = o.w,
        d = o.d,
        h = 1.95,
        c = o.kind === "phone" ? C.mustard : C.booth,
        t = 0.07;
      b.box(0, 0.004, 0, w, 0.02, d, "#5C6C74", { r: 0.005 });
      b.box(0, h, 0, w, 0.08, d, c, { r: 0.02 });
      b.box(0, 0, -d / 2 + t / 2, w, h, t, c, { r: 0.012 });
      for (const s of [-1, 1]) {
        b.box(s * (w / 2 - t / 2), 0, -d * 0.16, t, h, d * 0.66, c, { r: 0.012 });
        b.box(s * (w / 2 - t / 2), 0, d / 2 - 0.04, t, h, 0.08, c, { r: 0.012 });
        g.box(s * (w / 2 - t / 2), 0.1, d * 0.32, 0.015, h - 0.15, d * 0.26, "#fff");
        b.box(s * w * 0.375, 0, d / 2 - 0.03, w * 0.26, 0.07, 0.05, c);
        b.box(s * w * 0.255, 0, d / 2 - 0.03, 0.04, h, 0.05, C.steel);
        g.box(s * w * 0.37, 0.07, d / 2 - 0.03, w * 0.22, h - 0.12, 0.012, "#fff");
      }
      b.box(0, h - 0.13, d / 2 - 0.03, w, 0.13, 0.05, c);
      for (let i = 0; i < 7; i++)
        b.box(
          (i - 3) * w * 0.12,
          0.3,
          -d / 2 + t + 0.012,
          w * 0.1,
          h - 0.5,
          0.025,
          i % 2 ? "#4B5B63" : "#566870",
          { r: 0.01 },
        );
      if (o.kind === "phone") {
        b.box(0, 0.62, -d / 2 + 0.2, w * 0.62, 0.03, 0.24, C.oakL, { r: 0.01 });
        b.box(-0.12, 0.65, -d / 2 + 0.18, 0.13, 0.045, 0.1, C.steel, { r: 0.012 });
        b.box(-0.12, 0.695, -d / 2 + 0.18, 0.17, 0.03, 0.04, C.steel, { r: 0.014 });
        room.phone = { x: o.x, y: h - 0.065, z: o.z + d / 2 - 0.002 };
      } else {
        b.box(0, 0.05, -0.16, 0.56, 0.24, 0.4, "#3F5A73", { r: 0.05 });
        b.box(0, 0.26, -0.36, 0.56, 0.36, 0.1, "#3F5A73", { r: 0.045 });
      }
      room.boothSigns ||= [];
      room.boothSigns.push({
        x: o.x,
        y: h - 0.065,
        z: o.z + d / 2 - 0.0035,
        w: w * 0.8,
        text: room.labels.booth,
      });
      b.cyl(0, h - 0.01, -0.05, 0.13, 0.13, 0.012, "#FFE6C2", { seg: 24, glow: 1.4 });
      break;
    }
    case "plant": {
      const s = o.s || 1;
      b.push(0, 0, 0, r() * 6, s);
      const c = C.pot[(Math.abs(Math.round(o.x * 3)) + (o.v === "olive" ? 0 : 1)) % 4];
      if (o.v === "olive") {
        b.cyl(0, 0, 0, 0.17, 0.13, 0.28, c, { seg: 24 });
        b.cyl(0, 0.265, 0, 0.155, 0.155, 0.01, "#4B3A2C", { seg: 20 });
        b.cyl(0, 0.27, 0, 0.018, 0.028, 0.5, "#8A6D50", { seg: 8, rz: 0.06 });
        b.cyl(-0.02, 0.6, 0, 0.01, 0.016, 0.3, "#8A6D50", { seg: 7, rz: 0.4 });
        b.cyl(0.02, 0.62, 0.01, 0.01, 0.016, 0.28, "#8A6D50", { seg: 7, rz: -0.45 });
        for (let i = 0; i < 70; i++) {
          const a = r() * 6.28,
            e = Math.acos(1 - 2 * r()),
            q = 0.29 * Math.cbrt(0.25 + 0.75 * r());
          b.ball(
            Math.sin(a) * Math.sin(e) * q,
            1.03 + Math.cos(e) * q * 0.95,
            Math.cos(a) * Math.sin(e) * q,
            0.05 + r() * 0.022,
            r.pick(["#7FA077", "#6B9068", "#93B189", "#5C8260"]),
            { smooth: 1, seg: 6, sy: 0.5, ry: a, rx: r() * 2 },
          );
        }
      } else if (o.v === "snake") {
        b.cyl(0, 0, 0, 0.15, 0.12, 0.24, c, { seg: 24 });
        b.cyl(0, 0.225, 0, 0.135, 0.135, 0.01, "#4B3A2C", { seg: 20 });
        for (let i = 0; i < 15; i++) {
          const a = i * 2.4,
            q = 0.02 + 0.09 * Math.sqrt(i / 15),
            h = 0.42 + r() * 0.42;
          b.geo(
            leaf(),
            Math.sin(a) * q,
            0.22,
            Math.cos(a) * q,
            0.055,
            h,
            0.055,
            i % 3 ? "#4B8A55" : "#8DBB63",
            { ry: a, rx: 0.1 + q * 0.9 },
          );
        }
      } else {
        b.cyl(0, 0, 0, 0.17, 0.14, 0.26, c, { seg: 24 });
        b.cyl(0, 0.245, 0, 0.155, 0.155, 0.01, "#4B3A2C", { seg: 20 });
        for (let i = 0; i < 17; i++) {
          const a = i * 2.4,
            h = 0.3 + 0.55 * (1 - i / 17) + r() * 0.1,
            q = 0.1 + 0.24 * (i / 17) + r() * 0.05,
            x = Math.sin(a) * q,
            z = Math.cos(a) * q;
          b.geo(
            new THREE.CylinderGeometry(0.006, 0.009, 1, 5).toNonIndexed(),
            x / 2,
            0.24 + h / 2,
            z / 2,
            1,
            Math.hypot(h, q),
            1,
            "#5B8A4E",
            { ry: a, rx: Math.atan2(q, h) },
          );
          b.geo(leaf(), x, 0.24 + h, z, 0.17 + r() * 0.05, 0.3 + r() * 0.07, 0.17, r.pick(C.leaf), {
            ry: a,
            rx: 1.15 + r() * 0.5,
          });
        }
      }
      b.pop();
      break;
    }
    case "arrow": {
      const w = o.w;
      b.box(-0.09, 0.012, 0, w - 0.18, 0.006, 0.09, o.c);
      for (const q of [-1, 1])
        b.box(w / 2 - 0.13, 0.012, q * 0.075, 0.27, 0.006, 0.085, o.c, { ry: q * 0.72 });
      break;
    }
    case "treadmill":
      KIT.big(b);
      break;
    case "gadgets":
      bench(b, o);
      KIT.top(b, o.w);
      break;
    case "mat":
      KIT.low(b);
      break;
    case "backdrop": {
      const w = o.w;
      b.box(0, 0.12, 0.03, w, 1.95, 0.05, C.white, { r: 0.015 });
      for (const q of [-1, 1])
        b.box(q * (w / 2 - 0.2), 0, 0.05, 0.3, 0.12, 0.14, C.steel, { r: 0.01 });
      room.stage = { x: o.x, y: 1.095, z: o.z + 0.058, w: w - 0.08, h: 1.87 };
      break;
    }
    case "standdesk":
      b.box(0, 0.66, 0, 1.0, 0.04, 0.36, C.white, { r: 0.018 });
      b.box(0, 0, 0, 0.8, 0.66, 0.26, C.coral, { r: 0.02 });
      b.box(0, 0.28, 0.135, 0.5, 0.05, 0.006, "#FFF6EC");
      b.box(-0.28, 0.7, 0.0, 0.09, 0.17, 0.014, "#20282E", { r: 0.006, rx: -0.15 });
      b.box(-0.28, 0.715, 0.009, 0.075, 0.14, 0.003, "#BFEBE2", { rx: -0.15, glow: 0.9 });
      b.push(0.34, 0.7, 0);
      room.pot(b, 0.05, 0.07, 2, "flower");
      b.pop();
      break;
    case "camera":
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.5;
        b.box(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 0.018, 0.92, 0.018, C.steel, {
          ry: a,
          rx: -0.26,
        });
      }
      b.cyl(0, 0.86, 0, 0.012, 0.012, 0.14, C.steel, { seg: 8 });
      b.torus(0, 1.16, 0.02, 0.17, 0.018, "#FFF1DE", { seg: 36, glow: 1.9 });
      b.box(0, 1.07, 0.02, 0.09, 0.18, 0.014, "#20282E", { r: 0.006 });
      b.box(0, 1.085, 0.011, 0.076, 0.15, 0.003, "#FCE0A6", { glow: 0.8 });
      break;
    case "softbox":
      b.cyl(0, 0, 0, 0.012, 0.012, 1.5, C.steel, { seg: 8 });
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094;
        b.box(Math.sin(a) * 0.09, 0.01, Math.cos(a) * 0.09, 0.015, 0.012, 0.2, C.steel, { ry: a });
      }
      b.box(0, 1.34, 0.03, 0.27, 0.27, 0.08, "#DDE6E5", { r: 0.03, rx: 0.3 });
      b.box(0, 1.352, 0.08, 0.24, 0.24, 0.012, "#FFF6E6", { rx: 0.3, glow: 1.6 });
      break;
    case "coats": {
      b.box(-0.06, 1.18, 0, 0.03, 0.08, o.d, C.oak, { r: 0.01 });
      const n = 4;
      for (let i = 0; i < n; i++) {
        const z = ((i - 1.5) * o.d) / n;
        b.cyl(-0.02, 1.2, z, 0.009, 0.009, 0.07, C.steel, { rz: PI / 2, center: 1, seg: 8 });
        if (i !== 2) {
          b.box(
            0.01,
            0.62 + (i % 2) * 0.1,
            z,
            0.1,
            0.56 - (i % 2) * 0.1,
            0.18,
            [C.navy, "#D9764F", "", C.mustard][i],
            { r: 0.04 },
          );
        } else {
          b.box(0.02, 0.86, z, 0.1, 0.26, 0.2, "#8A5A3A", { r: 0.03 });
          b.torus(0.0, 1.14, z, 0.05, 0.007, "#6A4128", { ry: PI / 2 });
        }
      }
      b.box(0.02, 0.0, 0, 0.26, 0.2, o.d, C.oakL, { r: 0.02 });
      break;
    }
    case "floorlamp":
      b.cyl(0, 0, 0, 0.12, 0.13, 0.02, C.steel, { seg: 24 });
      b.cyl(0, 0.02, 0, 0.009, 0.009, 1.2, C.steel, { seg: 8 });
      b.cyl(0, 1.15, 0, 0.1, 0.16, 0.22, "#FFF3E0", { seg: 28, open: true, glow: 0.9 });
      b.ball(0, 1.24, 0, 0.05, "#FFE6C2", { smooth: 1, glow: 2 });
      break;
  }
  b.pop();
  g.pop();
}
