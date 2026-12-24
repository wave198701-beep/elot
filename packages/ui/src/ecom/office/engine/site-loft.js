// 办公室外景：原木屋顶。
import * as THREE from "three";
import { City } from "./city.js";
import { Site } from "./sites.js";
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Loft extends Site {
  constructor(scene, sh) {
    super(scene, sh);
    this.city = new City(scene, sh);
  }
  dress(plan) {
    this.city.setPlan(plan);
    this.roofSign(plan, { kind: "solid", h: 1.25, wide: 0.6, y: 2.6, steel: "#C9A36F" });
  }
  dispose() {
    this.scene.remove(this.city.g);
    this.city.g.traverse((m) => m.geometry?.dispose());
    super.dispose();
  }
  view() {
    const { w, d } = this.plan,
      k = Math.max(w, d * 1.2);
    return { pos: V(k * 0.9 + 6, 6, k * 1.7 + 12), target: V(0, -1, 0) };
  }
  tour() {
    return [
      [V(-38, 16, 44), V(0, -4, 0), 0.01],
      [V(-14, 9, 32), V(0, 0, 0), 7],
      [V(12, 5, 24), V(0, 1.4, -3), 6],
    ];
  }
}
