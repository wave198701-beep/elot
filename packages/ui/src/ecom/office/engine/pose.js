// 人物姿态：每种动作的关节位置。
import { K, NK } from "./rig.js";
export const DESK_H = 0.54,
  SEAT_H = 0.3,
  SIT = 0.372;
const s = Math.sin,
  c = Math.cos;
export const T = new Float32Array(NK);
const hands = (o, lx, ly, lz, rx, ry, rz) => {
  o[K.lx] = lx;
  o[K.ly] = ly;
  o[K.lz] = lz;
  o[K.rx] = rx;
  o[K.ry] = ry;
  o[K.rz] = rz;
};
const poles = (o, x, y, z) => {
  o[K.lpx] = x;
  o[K.lpy] = y;
  o[K.lpz] = z;
  o[K.rpx] = -x;
  o[K.rpy] = y;
  o[K.rpz] = z;
};
const feet = (o, x, z, y = 0.07) => {
  o[K.flx] = x;
  o[K.fly] = y;
  o[K.flz] = z;
  o[K.frx] = -x;
  o[K.fry] = y;
  o[K.frz] = z;
};
function stand(o) {
  o.fill(0);
  o[K.hy] = 0.594;
  hands(o, 0.212, 0.568, 0.03, -0.212, 0.568, 0.03);
  poles(o, 0.35, 0, -1);
  feet(o, 0.082, 0);
  o[K.toe] = 0.22;
  o[K.ltw] = o[K.rtw] = 0.9;
}
function sit(o) {
  o.fill(0);
  o[K.hy] = SIT;
  o[K.lean] = 0.04;
  hands(o, 0.1, 0.47, 0.17, -0.1, 0.47, 0.17);
  poles(o, 0.8, -0.6, -0.5);
  feet(o, 0.085, 0.235);
  o[K.toe] = 0.12;
  o[K.ltw] = o[K.rtw] = 1.2;
  o[K.knee] = 0.05;
}
/** 目标姿态 */
export function pose(a, v, t, o) {
  const w = a.phase,
    br = s(t * 1.7 + w) * 0.004;
  switch (v) {
    case "walk": {
      stand(o);
      const f = a.gait || 0,
        st = 0.135,
        lf = 0.085;
      const leg = (p, side) => {
        const q = (((p / (Math.PI * 2)) % 1) + 1) % 1;
        let z, y, r;
        if (q < 0.56) {
          const u = q / 0.56;
          z = st * (1 - 2 * u);
          y = 0.07 + Math.max(0, u - 0.72) * 0.09;
          r = Math.max(0, u - 0.62) * 1.5 - Math.max(0, 0.14 - u) * 1.8;
        } else {
          const u = (q - 0.56) / 0.44;
          z = -st + 2 * st * (0.5 - 0.5 * c(Math.PI * u));
          y = 0.07 + s(Math.PI * u) * lf + 0.022 * (1 - u);
          r = 0.6 * (1 - u) - 0.22 * u;
        }
        if (side) {
          o[K.frx] = -0.066;
          o[K.fry] = y;
          o[K.frz] = z;
          o[K.frp] = r;
        } else {
          o[K.flx] = 0.066;
          o[K.fly] = y;
          o[K.flz] = z;
          o[K.flp] = r;
        }
      };
      leg(f, 0);
      leg(f + Math.PI, 1);
      o[K.hy] = 0.572 + Math.abs(s(f + 0.7)) * 0.022;
      o[K.hx] = c(f) * 0.012;
      o[K.hroll] = c(f) * 0.05;
      o[K.lean] = 0.07;
      o[K.twist] = -c(f) * 0.16;
      o[K.roll] = -c(f) * 0.03;
      o[K.turn] = c(f) * 0.08;
      o[K.nod] = 0.02;
      o[K.toe] = 0.08;
      const sw = c(f) * 0.15;
      hands(
        o,
        0.225,
        0.6 + Math.abs(sw) * 0.25,
        0.035 - sw,
        -0.225,
        0.6 + Math.abs(sw) * 0.25,
        0.035 + sw,
      );
      poles(o, 0.45, -0.1, -1);
      o[K.ltw] = o[K.rtw] = 0.1;
      if (a.carry === "folder") carryFolder(o);
      if (a.carry === "cup") {
        o[K.rx] = -0.15;
        o[K.ry] = 0.8;
        o[K.rz] = 0.22;
        o[K.rpx] = -0.8;
        o[K.rpy] = -1;
        o[K.rtw] = 0.1;
      }
      break;
    }
    case "tread": {
      const g0 = a.gait;
      a.gait = t * 5.6 + w;
      const cr = a.carry;
      a.carry = null;
      pose(a, "walk", t, o);
      a.carry = cr;
      a.gait = g0;
      break;
    }
    case "rise":
      stand(o);
      o[K.hy] = 0.5;
      o[K.lean] = 0.35;
      o[K.hz] = -0.05;
      feet(o, 0.085, 0.06);
      hands(o, 0.17, 0.52, 0.16, -0.17, 0.52, 0.16);
      break;
    case "type": {
      sit(o);
      const q = s(t * 11 + w),
        q2 = s(t * 13.3 + w * 2),
        th = s(t * 0.23 + w);
      o[K.lean] = 0.14;
      const y = DESK_H + 0.052;
      hands(
        o,
        0.088 + s(t * 0.9 + w) * 0.016,
        y + Math.max(0, q) * 0.012,
        0.325,
        -0.088 + s(t * 1.1 + w) * 0.02,
        y + Math.max(0, q2) * 0.012,
        0.325,
      );
      poles(o, 0.9, -0.8, -0.25);
      o[K.ltw] = o[K.rtw] = 1.45;
      o[K.lwr] = o[K.rwr] = 0;
      o[K.nod] = 0.06 + s(t * 0.7 + w) * 0.035;
      o[K.turn] = s(t * 0.31 + w) * 0.16;
      o[K.tilt] = s(t * 0.21 + w * 2) * 0.05;
      if (th > 0.84) {
        o[K.rx] = -0.045;
        o[K.ry] = 0.835;
        o[K.rz] = 0.2;
        o[K.rpx] = -0.6;
        o[K.rpy] = -1;
        o[K.rpz] = 0.1;
        o[K.rtw] = 0.4;
        o[K.nod] = 0.1;
        o[K.tilt] = -0.12;
      } else if (th < -0.9) {
        o[K.lean] = -0.14;
        o[K.hz] = -0.02;
        hands(o, 0.13, 1.18, -0.16, -0.13, 1.18, -0.16);
        poles(o, 1, 0.2, 0.2);
        o[K.nod] = -0.1;
      } else if (s(t * 0.17 + w * 3) > 0.8) {
        hands(o, 0.09, y, 0.325, -0.24, y - 0.004, 0.34);
        o[K.rtw] = 1.5;
      }
      break;
    }
    case "read":
      sit(o);
      o[K.lean] = 0.1;
      hands(o, 0.1, DESK_H + 0.17, 0.27, -0.1, DESK_H + 0.17, 0.27);
      poles(o, 0.9, -0.9, -0.2);
      o[K.ltw] = o[K.rtw] = 0.35;
      o[K.nod] = 0.24 + s(t * 0.8 + w) * 0.03;
      o[K.turn] = s(t * 0.9 + w) * 0.1;
      break;
    case "check": {
      sit(o);
      o[K.lean] = 0.2;
      const p = (t * 0.22 + w) % 1,
        y = DESK_H + 0.05;
      const up = p > 0.78 ? s(((p - 0.78) / 0.22) * Math.PI) : 0;
      hands(o, 0.12, y, 0.27, -0.06 + s(t * 0.9) * 0.05, y + 0.03 + up * 0.14, 0.31);
      poles(o, 0.9, -0.7, -0.3);
      o[K.ltw] = 1.45;
      o[K.rtw] = 0.9;
      o[K.nod] = 0.3 + s(t * 1.1 + w) * 0.04;
      o[K.turn] = s(t * 0.6 + w) * 0.12;
      break;
    }
    case "sitmeet":
    case "sitlisten":
      sit(o);
      o[K.lean] = 0.1;
      hands(o, 0.1, DESK_H + 0.045, 0.27, -0.075, DESK_H + 0.045, 0.285);
      poles(o, 0.9, -0.7, -0.3);
      o[K.ltw] = o[K.rtw] = 1.2;
      o[K.nod] = 0.02 + s(t * 0.9 + w) * 0.05;
      o[K.turn] = s(t * 0.27 + w) * 0.3;
      if (a.talk) {
        o[K.lean] = 0.16;
        hands(
          o,
          0.17 + s(t * 2.1 + 1) * 0.04,
          0.74 + s(t * 3.1) * 0.05,
          0.25,
          -0.16 - s(t * 2.6) * 0.05,
          0.77 + s(t * 3.7) * 0.06,
          0.26,
        );
        o[K.ltw] = o[K.rtw] = 0.2;
        o[K.nod] = s(t * 4.1) * 0.06;
        o[K.tilt] = s(t * 1.3) * 0.07;
      } else if (s(t * 0.4 + w * 2) > 0.7) {
        o[K.rx] = -0.05;
        o[K.ry] = 0.83;
        o[K.rz] = 0.2;
        o[K.rpx] = -0.6;
        o[K.rpy] = -1;
        o[K.rtw] = 0.4;
      }
      break;
    case "sitidle":
      sit(o);
      o[K.lean] = -0.04;
      o[K.turn] = s(t * 0.4 + w) * 0.4;
      hands(o, 0.09, 0.47, 0.19, -0.09, 0.47, 0.19);
      break;
    case "sleep": {
      sit(o);
      o[K.lean] = 0.52;
      o[K.hz] = -0.02;
      hands(o, 0.07, DESK_H + 0.04, 0.33, -0.09, DESK_H + 0.045, 0.31);
      poles(o, 1, -0.3, 0);
      o[K.ltw] = o[K.rtw] = 1.3;
      o[K.nod] = 0.72 + s(t * 0.9 + w) * 0.02;
      o[K.tilt] = 0.35;
      o[K.turn] = 0.35;
      break;
    }
    case "raise":
      sit(o);
      hands(o, 0.1, DESK_H + 0.05, 0.27, -0.33 + s(t * 5) * 0.02, 1.13, 0.07);
      o[K.ltw] = 1.4;
      o[K.rpx] = -1;
      o[K.rpy] = -0.2;
      o[K.rpz] = 0.3;
      o[K.rtw] = -1;
      o[K.roll] = -0.06;
      o[K.tilt] = 0.08;
      break;
    case "stuck":
      sit(o);
      o[K.lean] = 0.24;
      hands(o, 0.13, 1.03, 0.19, -0.13, 1.03, 0.19);
      poles(o, 0.8, -1, 0.2);
      o[K.nod] = 0.3;
      o[K.turn] = s(t * 1.4 + w) * 0.1;
      o[K.ltw] = o[K.rtw] = 0.4;
      break;
    case "lounge":
      sit(o);
      o[K.hy] = 0.33;
      o[K.lean] = -0.24;
      o[K.hz] = -0.04;
      feet(o, 0.1, 0.3);
      hands(o, 0.12, 0.46, 0.16, -0.12, 0.46, 0.16);
      o[K.nod] = 0.05;
      o[K.turn] = s(t * 0.3 + w) * 0.45;
      if (a.talk) {
        hands(o, 0.12, 0.46, 0.16, -0.19 + s(t * 2.4) * 0.05, 0.72 + s(t * 3.3) * 0.05, 0.2);
        o[K.nod] = s(t * 3.9) * 0.06;
        o[K.rtw] = 0;
      }
      break;
    case "tablet":
      sit(o);
      o[K.hy] = 0.33;
      o[K.lean] = -0.1;
      o[K.hz] = -0.04;
      feet(o, 0.09, 0.28);
      hands(o, 0.095, 0.58, 0.225, -0.095, 0.58, 0.225);
      poles(o, 0.9, -0.9, -0.2);
      o[K.ltw] = o[K.rtw] = 0.5;
      o[K.nod] = 0.3 + s(t * 0.7 + w) * 0.03;
      break;
    case "drink": {
      sit(o);
      const p = (t * 0.15 + w) % 1,
        up = p < 0.26 ? s((p / 0.26) * Math.PI) ** 0.8 : 0;
      o[K.lean] = 0.06 - up * 0.06;
      hands(
        o,
        0.12,
        a.seatTop ? 0.62 : 0.47,
        0.2,
        -0.13 + up * 0.075,
        (a.seatTop ? 0.66 : 0.56) + up * (a.seatTop ? 0.2 : 0.3),
        0.24 - up * 0.01,
      );
      poles(o, 0.8, -0.9, -0.3);
      o[K.ltw] = 1.2;
      o[K.rtw] = 0.1;
      o[K.nod] = 0.02 - up * 0.14;
      o[K.turn] = s(t * 0.33 + w) * 0.4 * (1 - up);
      if (a.seatTop) {
        o[K.hy] = SIT + 0.17;
        feet(o, 0.075, 0.17, 0.225);
      }
      if (a.talk && !up) {
        o[K.lx] = 0.18;
        o[K.ly] = 0.78 + s(t * 3.2) * 0.05;
        o[K.lz] = 0.23;
        o[K.ltw] = 0.1;
      }
      break;
    }
    case "order":
      stand(o);
      o[K.hy] = 0.59 + br;
      o[K.lean] = 0.1;
      hands(o, 0.13, 0.66, 0.27, -0.13 + s(t * 1.9 + w) * 0.04, 0.7 + s(t * 2.3 + w) * 0.03, 0.29);
      poles(o, 0.8, -1, -0.3);
      o[K.ltw] = o[K.rtw] = 0.7;
      o[K.nod] = 0.2;
      o[K.turn] = s(t * 0.6 + w) * 0.25;
      break;
    case "talk":
      stand(o);
      o[K.hy] += br;
      hands(
        o,
        0.17 + s(t * 1.9 + w) * 0.03,
        0.72,
        0.17,
        -0.17 - s(t * 2.3 + w) * 0.05,
        0.78 + s(t * 3.1 + w) * 0.06,
        0.2,
      );
      poles(o, 0.7, -0.8, -0.6);
      o[K.ltw] = o[K.rtw] = 0;
      o[K.nod] = s(t * 2.7 + w) * 0.05;
      o[K.twist] = s(t * 0.8 + w) * 0.12;
      o[K.tilt] = s(t * 1.1 + w) * 0.06;
      break;
    case "listen":
      stand(o);
      o[K.hy] += br;
      hands(o, 0.075, 0.72, 0.14, -0.05, 0.73, 0.155);
      poles(o, 1, -0.7, -0.4);
      o[K.ltw] = o[K.rtw] = 0.8;
      o[K.nod] = 0.03 + Math.max(0, s(t * 2.1 + w)) * 0.07;
      o[K.tilt] = s(t * 0.5 + w) * 0.08;
      break;
    case "write":
      stand(o);
      o[K.hy] += br;
      hands(
        o,
        0.12,
        0.7,
        0.13,
        -0.09 + s(t * 1.1 + w) * 0.09,
        1.08 + s(t * 0.7 + w) * 0.08 + s(t * 5.1) * 0.012,
        0.27,
      );
      poles(o, 0.8, -0.7, -0.4);
      o[K.rpx] = -1;
      o[K.rpy] = -0.6;
      o[K.rtw] = 0.7;
      o[K.ltw] = 0.7;
      o[K.nod] = -0.08;
      o[K.turn] = s(t * 0.9 + w) * 0.12;
      break;
    case "shelf":
      stand(o);
      {
        const u = 0.5 + 0.5 * s(t * 0.8 + w);
        hands(o, 0.12, 0.72, 0.15, -0.1, 0.9 + u * 0.24, 0.25);
        poles(o, 0.8, -0.7, -0.4);
        o[K.rtw] = 0.4;
        o[K.ltw] = 0.5;
        o[K.nod] = -0.12 * u;
        o[K.turn] = s(t * 0.5 + w) * 0.25;
        o[K.hy] = 0.594 - 0.01 * (1 - u);
      }
      break;
    case "bench":
      stand(o);
      o[K.lean] = 0.22;
      hands(o, 0.12 + s(t * 2.1) * 0.02, 0.63, 0.29, -0.12 + s(t * 2.9) * 0.03, 0.64, 0.3);
      poles(o, 0.8, -0.8, -0.4);
      o[K.ltw] = o[K.rtw] = 1.2;
      o[K.nod] = 0.24;
      o[K.turn] = s(t * 0.5 + w) * 0.2;
      break;
    case "give":
      stand(o);
      if (a.carry === "folder") {
        carryFolder(o);
        o[K.lz] = o[K.rz] = 0.31 + s(t * 1.6) * 0.012;
        o[K.ly] = o[K.ry] = 0.78;
        o[K.lean] = 0.14;
      } else {
        hands(o, 0.21, 0.58, 0.05, -0.17, 0.82 + s(t * 2.5) * 0.05, 0.22);
        o[K.rtw] = 0;
        o[K.nod] = s(t * 3) * 0.07;
      }
      break;
    case "phone":
      stand(o);
      o[K.hy] += br;
      hands(o, 0.13, 0.7, 0.16, -0.215, 1.13, 0.06);
      o[K.lpx] = 0.8;
      o[K.lpy] = -0.8;
      o[K.rpx] = -0.7;
      o[K.rpy] = -1;
      o[K.rpz] = 0.4;
      o[K.rtw] = -0.4;
      o[K.tilt] = -0.14;
      o[K.nod] = s(t * 1.8) * 0.05;
      o[K.turn] = s(t * 0.5) * 0.25;
      break;
    case "cheer":
      stand(o);
      {
        const j = Math.abs(s(t * 6));
        o[K.hy] = 0.56 + j * 0.05;
        o[K.fly] = o[K.fry] = 0.07 + Math.max(0, j - 0.72) * 0.18;
        hands(o, 0.35, 1.08 + j * 0.05, 0.08, -0.35, 1.08 + j * 0.05, 0.08);
        poles(o, 0.6, -1, 0.1);
        o[K.ltw] = o[K.rtw] = -0.8;
        o[K.nod] = -0.08;
      }
      break;
    case "wave":
      stand(o);
      o[K.hy] += br;
      o[K.rx] = -0.37 - s(t * 7) * 0.045;
      o[K.ry] = 1.07;
      o[K.rz] = 0.12;
      o[K.rpx] = -0.8;
      o[K.rpy] = -0.8;
      o[K.rpz] = 0.1;
      o[K.rtw] = -1.35;
      o[K.tilt] = 0.1;
      o[K.hroll] = 0.03;
      break;
    default:
      stand(o);
      o[K.hy] += br;
      o[K.turn] = s(t * 0.4 + w) * 0.35;
      o[K.hx] = s(t * 0.35 + w) * 0.014;
      o[K.hroll] = s(t * 0.35 + w) * 0.03;
  }
  return o;
}
function carryFolder(o) {
  hands(o, 0.135, 0.72, 0.185, -0.135, 0.72, 0.185);
  poles(o, 0.8, -0.9, -0.5);
  o[K.ltw] = o[K.rtw] = 0.15;
}
