// 状态墙：画的就是「数字员工」页顶部的四个数字和每位员工现在的状态，内容全部由界面层传进来。
import { FONT } from "./textures.js";
const cut = (x, s, w) => {
  if (x.measureText(s).width <= w) return s;
  while (s.length > 1 && x.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s}…`;
};
/** board: { title, note, counts: [{ label, value, color }], people: [{ name, text, color }] } */
export function drawWall(P, board) {
  const { x, w: W, h: H } = P;
  const k = H / 276;
  const w = W / k;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = "#FFFFFF";
  x.fillRect(0, 0, W, H);
  x.scale(k, k);
  x.textBaseline = "alphabetic";
  const text = (s, X, Y, size, color, weight = 600, align = "left") => {
    x.font = `${weight} ${size}px ${FONT}`;
    x.fillStyle = color;
    x.textAlign = align;
    x.fillText(s, X, Y);
  };
  const card = (X, Y, cw, ch, fill) => {
    x.fillStyle = fill;
    x.beginPath();
    x.roundRect(X, Y, cw, ch, 8);
    x.fill();
  };
  text(board.title, 18, 34, 24, "#1E323F", 800);
  text(board.note, w - 18, 33, 16, "#6A7E88", 600, "right");
  const left = w * 0.36;
  board.counts.forEach((q, i) => {
    const cw = (left - 26) / 2;
    const X = 14 + (i % 2) * (cw + 8);
    const Y = 52 + Math.floor(i / 2) * 106;
    card(X, Y, cw, 98, "#F1F5F4");
    text(q.label, X + 14, Y + 30, 17, "#4E626C", 600);
    text(String(q.value), X + 14, Y + 82, 46, q.value > 0 ? q.color : "#9AA8B0", 800);
  });
  const pw = (w - left - 28) / 2;
  board.people.forEach((q, i) => {
    const X = left + 10 + (i % 2) * (pw + 8);
    const Y = 52 + Math.floor(i / 2) * 53;
    card(X, Y, pw, 46, "#F1F5F4");
    x.fillStyle = q.color;
    x.beginPath();
    x.roundRect(X, Y, 7, 46, 3);
    x.fill();
    text(q.name, X + 18, Y + 30, 19, "#1E323F", 700);
    const nw = x.measureText(q.name).width;
    x.font = `600 17px ${FONT}`;
    text(cut(x, q.text, pw - nw - 48), X + pw - 12, Y + 30, 17, q.color, 600, "right");
  });
  P.done();
}
