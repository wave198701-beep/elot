// 栅格寻路：A* + 视线拉直。
const CELL = 0.16,
  R = 0.17;
export class Nav {
  constructor(plan) {
    const X0 = (this.X0 = -plan.w / 2 - 0.6),
      Z0 = (this.Z0 = -plan.d / 2 - 0.6),
      X1 = (this.X1 = plan.w / 2 + 0.6),
      Z1 = (this.Z1 = plan.d / 2 + 2.2);
    const NX = (this.NX = Math.ceil((X1 - X0) / CELL)),
      NZ = (this.NZ = Math.ceil((Z1 - Z0) / CELL));
    const OBSTACLES = plan.obstacles;
    this.seed = [plan.entry.x, plan.d / 2 - 0.6];
    this.block = new Uint8Array(NX * NZ);
    this.cost = new Uint8Array(NX * NZ);
    for (const o of OBSTACLES) this.#fill(o, R, this.block, 1);
    for (const o of OBSTACLES) this.#fill(o, R + 0.22, this.cost, 1);
    this.g = new Float32Array(NX * NZ);
    this.from = new Int32Array(NX * NZ);
    this.mark = new Uint32Array(NX * NZ);
    this.closed = new Uint32Array(NX * NZ);
    this.stamp = 0;
    this.heap = new Int32Array(NX * NZ);
    this.f = new Float32Array(NX * NZ);
    this.#reach();
  }
  #fill(o, r, arr, v) {
    const { X0, Z0, NX, NZ } = this;
    const i0 = Math.max(0, Math.ceil((o.x0 - r - X0) / CELL - 0.5)),
      i1 = Math.min(NX - 1, Math.floor((o.x1 + r - X0) / CELL - 0.5));
    const j0 = Math.max(0, Math.ceil((o.z0 - r - Z0) / CELL - 0.5)),
      j1 = Math.min(NZ - 1, Math.floor((o.z1 + r - Z0) / CELL - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) arr[j * NX + i] = v;
  }
  #reach() {
    // 从门口洪泛，只保留可到达区域
    const { NX, NZ } = this;
    const seen = new Uint8Array(NX * NZ),
      st = [this.cell(...this.seed)];
    seen[st[0]] = 1;
    while (st.length) {
      const c = st.pop(),
        i = c % NX,
        j = (c / NX) | 0;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = i + a,
          z = j + b;
        if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
        const n = z * NX + x;
        if (!seen[n] && !this.block[n]) {
          seen[n] = 1;
          st.push(n);
        }
      }
    }
    this.reach = seen;
  }
  cell(x, z) {
    const { X0, Z0, NX, NZ } = this;
    const i = Math.min(NX - 1, Math.max(0, Math.floor((x - X0) / CELL))),
      j = Math.min(NZ - 1, Math.max(0, Math.floor((z - Z0) / CELL)));
    return j * NX + i;
  }
  cx(c) {
    return this.X0 + ((c % this.NX) + 0.5) * CELL;
  }
  cz(c) {
    return this.Z0 + (((c / this.NX) | 0) + 0.5) * CELL;
  }
  free(x, z) {
    return (
      x > this.X0 && x < this.X1 && z > this.Z0 && z < this.Z1 && this.reach[this.cell(x, z)] === 1
    );
  }
  nearest(x, z, maxR = 14) {
    const { NX, NZ } = this;
    const c = this.cell(x, z);
    if (this.reach[c]) return c;
    const i0 = c % NX,
      j0 = (c / NX) | 0;
    let best = -1,
      bd = 1e9;
    for (let r = 1; r <= maxR; r++) {
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (
            i < 0 ||
            j < 0 ||
            i >= NX ||
            j >= NZ ||
            Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r
          )
            continue;
          const n = j * NX + i;
          if (!this.reach[n]) continue;
          const d = (this.cx(n) - x) ** 2 + (this.cz(n) - z) ** 2;
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0),
      n = Math.ceil(d / (CELL * 0.2));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const c = this.cell(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      if (!this.reach[c]) return false;
    }
    return true;
  }
  path(x0, z0, x1, z1) {
    const { NX, NZ } = this;
    const s = this.nearest(x0, z0),
      e = this.nearest(x1, z1);
    if (s < 0 || e < 0) return null;
    if (s === e) return [[x1, z1]];
    const st = ++this.stamp,
      { g, f, from, mark, closed, heap, reach, cost } = this;
    const ex = e % NX,
      ez = (e / NX) | 0;
    let n = 0;
    const H = (c) => {
      const a = Math.abs((c % NX) - ex),
        b = Math.abs(((c / NX) | 0) - ez);
      return (a > b ? a + 0.414 * b : b + 0.414 * a) * 1.02;
    };
    const push = (c) => {
      let i = n++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[heap[p]] <= f[c]) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = c;
    };
    const pop = () => {
      const top = heap[0],
        last = heap[--n];
      let i = 0;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && f[heap[c + 1]] < f[heap[c]]) c++;
        if (f[heap[c]] >= f[last]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
      return top;
    };
    g[s] = 0;
    f[s] = H(s);
    mark[s] = st;
    from[s] = -1;
    push(s);
    let ok = false;
    while (n > 0) {
      const c = pop();
      if (closed[c] === st) continue;
      closed[c] = st;
      if (c === e) {
        ok = true;
        break;
      }
      const i = c % NX,
        j = (c / NX) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const x = i + di,
            z = j + dj;
          if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
          const m = z * NX + x;
          if (!reach[m] || closed[m] === st) continue;
          if (di && dj && (!reach[j * NX + x] || !reach[z * NX + i])) continue;
          const ng = g[c] + (di && dj ? 1.414 : 1) * (cost[m] ? 1.7 : 1);
          if (mark[m] !== st || ng < g[m]) {
            mark[m] = st;
            g[m] = ng;
            f[m] = ng + H(m);
            from[m] = c;
            if (n < heap.length) push(m);
          }
        }
    }
    if (!ok) return null;
    const cells = [];
    for (let c = e; c !== -1; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => [this.cx(c), this.cz(c)]);
    pts[pts.length - 1] = [x1, z1];
    // 每段最多合并 14 格，保留贴墙代价带来的自然走线
    const out = [];
    let a = 0;
    while (a < pts.length - 1) {
      let b = Math.min(pts.length - 1, a + 14);
      while (b > a + 1 && !this.los(pts[a][0], pts[a][1], pts[b][0], pts[b][1])) b--;
      out.push(pts[b]);
      a = b;
    }
    return out;
  }
}
