// 头部表面：发型、五官和头上的配件都贴着它生成。
import { smooth, gs } from "./skin.js";
import { HEAD_C } from "./rig.js";
const PI = Math.PI,
  D = PI / 180,
  [HX, HY, HZ] = HEAD_C;
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** 头部表面点：a 方位角（0 为正前），e 仰角 */
export function headP(a, e, off = 0, f = {}) {
  const ce = Math.cos(e),
    dx = Math.sin(a) * ce,
    dy = Math.sin(e),
    dz = Math.cos(a) * ce;
  const A = Math.abs(wrapA(a)),
    low = smooth(0.05, -1, dy),
    fr = smooth(1.6, 0.5, A);
  let x = 0.213 * dx * (1 - (f.jaw ?? 0.15) * low * low - 0.03 * smooth(0.3, 1, dy)),
    y = (dy < 0 ? 0.212 : 0.224) * dy,
    z = 0.204 * dz * (1 - 0.08 * low * fr) - 0.006 * low;
  let r = 0;
  r += 0.02 * gs(A - 43 * D, 19 * D) * gs(e + 25 * D, 15 * D);
  r += 0.012 * gs(A, 15 * D) * gs(e + 55 * D, 11 * D);
  r -= 0.013 * gs(A - 25 * D, 13 * D) * gs(e + 1 * D, 11 * D);
  r += 0.005 * gs(A - 20 * D, 15 * D) * gs(e - 17 * D, 7 * D);
  const nl = f.nose ?? 1;
  r +=
    0.031 * nl * gs(A, 5.6 * D) * gs(e + 11.5 * D, 5.2 * D) +
    0.012 * nl * gs(A, 4.4 * D) * gs(e - 0, 9 * D) +
    0.009 * nl * gs(A - 6.4 * D, 3.2 * D) * gs(e + 13 * D, 3.4 * D);
  r += 0.004 * gs(A, 14 * D) * gs(e + 28 * D, 7 * D);
  r += off;
  return [HX + x + dx * r, HY + y + dy * r, HZ + z + dz * r];
}
