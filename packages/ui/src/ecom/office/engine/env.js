// 全局环境：昼夜光照、室内灯光图、统一材质注入。
import * as THREE from "three";
export const U = {
  uNight: { value: 0 },
  uTime: { value: 0 },
  uLampMap: { value: null },
  uAO: { value: null },
  uRect: { value: new THREE.Vector4(-9, -8, 1 / 18, 1 / 16) },
  uSky: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3() },
  uSunCol: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() },
  uHor: { value: new THREE.Color() },
};
const VH = `varying vec3 vWPos; varying float vGlow; varying vec3 vWNor;\n#ifdef HAS_GLOW\nattribute float aGlow;\n#endif\n`;
const VB = `
vec4 wp_ = vec4(transformed, 1.0); vec3 wn_ = objectNormal;
#ifdef USE_INSTANCING
wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
#endif
vWPos = (modelMatrix * wp_).xyz; vWNor = mat3(modelMatrix) * wn_;
#ifdef HAS_GLOW
vGlow = aGlow;
#else
vGlow = 0.0;
#endif
`;
const FH = `varying vec3 vWPos; varying float vGlow; varying vec3 vWNor; uniform float uNight; uniform float uTime; uniform sampler2D uLampMap; uniform sampler2D uAO; uniform vec4 uRect;\n`;
const FA = `
vec2 luv_ = (vWPos.xz - uRect.xy) * uRect.zw; luv_.y = 1.0 - luv_.y;
#ifdef IS_FLOOR
diffuseColor.rgb *= mix(1.0, texture2D(uAO, luv_).r, 0.85);
#else
diffuseColor.rgb *= 0.80 + 0.20 * smoothstep(0.0, 0.55, vWPos.y);
#endif
`;
const FE = `
vec3 lamp_ = texture2D(uLampMap, luv_).rgb; float ny_ = normalize(vWNor).y;
float hf_ = 1.0 - 0.55 * smoothstep(1.2, 3.6, vWPos.y);
totalEmissiveRadiance += diffuseColor.rgb * lamp_ * (0.10 + 1.30 * uNight) * (0.55 + 0.45 * ny_) * hf_ * LAMP_GAIN;
totalEmissiveRadiance += vColorGlow_ * vGlow * (0.35 + 0.9 * uNight);
`;
/** 给标准材质注入：灯光图、地面 AO、夜间自发光 */
export function inject(mat, { glow = false, floor = false, gain = 1.0, person = false } = {}) {
  mat.defines = { ...mat.defines, LAMP_GAIN: gain.toFixed(2) };
  if (glow) mat.defines.HAS_GLOW = 1;
  if (floor) mat.defines.IS_FLOOR = 1;
  mat.onBeforeCompile = (s) => {
    for (const k of ["uNight", "uTime", "uLampMap", "uAO", "uRect"]) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\n" + VH)
      .replace("#include <project_vertex>", VB + "#include <project_vertex>");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FH)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nvec3 vColorGlow_ = diffuseColor.rgb;\n" + FA,
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + FE);
  };
  mat.customProgramCacheKey = () => `inj${glow}${floor}${gain}${person}`;
  return mat;
}

// 时间关键帧：小时, 太阳高度角, 方位角, 太阳色, 强度, 天光上, 天光下, 天光强度, 天顶, 地平线, 夜晚系数, 曝光
const K = [
  [0, 46, -40, "#8FA9E0", 0.55, "#4A5C90", "#262E44", 0.95, "#070C1E", "#1B2747", 1.0, 1.05],
  [4.8, 30, 40, "#8FA9E0", 0.45, "#4A5C90", "#262E44", 0.95, "#0A1128", "#2A3658", 1.0, 1.05],
  [5.8, 9, 84, "#FFB184", 0.9, "#8D93B8", "#5A4A48", 1.1, "#33508A", "#F0A987", 0.6, 1.05],
  [7, 20, 72, "#FFD2A0", 2.4, "#B9CDE8", "#8A7A6A", 1.45, "#5C93CF", "#F7D9B8", 0.12, 1.0],
  [9.5, 42, 46, "#FFF0D8", 3.2, "#CFE2F5", "#A79A86", 1.5, "#4E90D6", "#D7E8F2", 0.0, 0.98],
  [13, 60, 8, "#FFF8EA", 3.4, "#D6E6F6", "#AFA28D", 1.5, "#3F86D2", "#D3E6F3", 0.0, 0.98],
  [16.5, 36, -46, "#FFE3B4", 3.1, "#CBDDF0", "#A5937B", 1.4, "#4C8ACB", "#F0E2C8", 0.02, 1.0],
  [18.2, 13, -66, "#FFA25E", 2.6, "#B0A9C4", "#8A6A58", 1.2, "#4B66A6", "#FFB07A", 0.3, 1.03],
  [19.2, 7, -78, "#FF8A66", 0.9, "#7D7FAE", "#4C4048", 1.0, "#263A72", "#D97F7A", 0.78, 1.05],
  [20.3, 26, -60, "#8FA9E0", 0.5, "#50629A", "#2A3148", 0.95, "#0D1734", "#34406B", 1.0, 1.05],
  [24, 46, -40, "#8FA9E0", 0.55, "#4A5C90", "#262E44", 0.95, "#070C1E", "#1B2747", 1.0, 1.05],
];
const c1 = new THREE.Color(),
  c2 = new THREE.Color();
const mixC = (a, b, t, out) => out.copy(c1.set(a)).lerp(c2.set(b), t);
export class DayLight {
  constructor(scene) {
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.4);
    scene.add(this.sun, this.sun.target, this.hemi);
    const s = this.sun.shadow;
    s.mapSize.set(4096, 4096);
    s.bias = -0.00035;
    s.normalBias = 0.05;
    s.camera.near = 10;
    s.camera.far = 260;
    s.radius = 2.2;
    this.scene = scene;
    scene.fog = new THREE.Fog(0xffffff, 120, 420);
    this.sky = this.#sky();
    scene.add(this.sky);
    this.dir = new THREE.Vector3();
    this.exposure = 1;
    this.extent = 0;
  }
  #sky() {
    this.skyU = {
      top: { value: new THREE.Color() },
      hor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunCol: { value: new THREE.Color() },
      night: U.uNight,
      time: U.uTime,
      space: { value: 0 },
    };
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyU,
      vertexShader:
        "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }",
      fragmentShader:
        `varying vec3 vD; uniform vec3 top, hor, sunDir, sunCol; uniform float night, time, space;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0); vec3 c = mix(hor, top, pow(smoothstep(0.0, 0.62, y), 0.72));
        float sd = max(dot(d, sunDir), 0.0); c += sunCol * (pow(sd, 900.0) * 3.0 * (1.0 - night * 0.55) + pow(sd, 24.0) * 0.18 * (1.0 - night * 0.8));
        if (y > 0.02) { vec2 u = d.xz / (y + 0.16) * 1.1 + time * 0.004; float n = vn(u) * 0.55 + vn(u * 2.3) * 0.28 + vn(u * 5.1) * 0.17; float cl = smoothstep(0.52, 0.86, n) * smoothstep(0.02, 0.22, y); c = mix(c, mix(vec3(1.0), hor * 1.15, 0.45) * mix(1.0, 0.16, night), cl * 0.62);
          vec2 gu = d.xz / (y + 0.3) * 90.0; vec2 g = floor(gu); float s = step(0.9965, h21(g)) * smoothstep(0.42, 0.1, length(fract(gu) - 0.5)) * 1.5; c += s * night * (1.0 - cl) * 0.8 * smoothstep(0.05, 0.3, y); }
        if (space > 0.5) { c = vec3(0.004, 0.006, 0.013) + sunCol * pow(sd, 1600.0) * 6.0 + sunCol * pow(sd, 60.0) * 0.06; vec3 q = d * 70.0; vec2 a = abs(d.y) > 0.7 ? q.xz : abs(d.x) > 0.7 ? q.yz + 31.0 : q.xy + 67.0; vec2 g = floor(a); float z = h21(g), f = length(fract(a) - 0.5 - (vec2(h21(g + 3.0), h21(g + 7.0)) - 0.5) * 0.7); c += vec3(0.85, 0.92, 1.0) * step(0.955, z) * smoothstep(0.12, 0.0, f) * (0.5 + 1.6 * fract(z * 91.0)); float mw = smoothstep(0.35, 0.0, abs(dot(d, normalize(vec3(0.3, 0.8, -0.5))))); c += vec3(0.05, 0.055, 0.085) * mw * (0.4 + vn(d.xz * 9.0) * 0.9); }
        gl_FragColor = vec4(c, 1.0); #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`.replace("gl_FragColor = vec4(c, 1.0); #include", "gl_FragColor = vec4(c, 1.0);\n#include"),
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    return mesh; // 最后画天空：被挡住的部分不用算
  }
  update(hour, focus, extent) {
    let i = 0;
    while (i < K.length - 2 && hour >= K[i + 1][0]) i++;
    const a = K[i],
      b = K[i + 1];
    let t = (hour - a[0]) / (b[0] - a[0]);
    t = Math.min(1, Math.max(0, t));
    const L = (k) => a[k] + (b[k] - a[k]) * t; // 太阳与月亮在 4.8–5.8、19.2–20.3 之间换位，强度此时压低
    const swap = (hour > 4.8 && hour < 5.8) || (hour > 19.2 && hour < 20.3);
    const el = (L(1) * Math.PI) / 180,
      az = (L(2) * Math.PI) / 180;
    this.dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    mixC(a[3], b[3], t, this.sun.color);
    this.sun.intensity = 0.8 * L(4) * (swap ? Math.max(0.12, Math.abs(t * 2 - 1)) : 1);
    mixC(a[5], b[5], t, this.hemi.color);
    mixC(a[6], b[6], t, this.hemi.groundColor);
    this.hemi.intensity = 0.42 * L(7);
    this.scene.environmentIntensity = 0.14 + 0.2 * (1 - L(10));
    mixC(a[8], b[8], t, this.skyU.top.value);
    mixC(a[9], b[9], t, this.skyU.hor.value);
    U.uNight.value = L(10);
    this.exposure = L(11) * (this.boost || 1);
    this.scene.fog.color.copy(this.skyU.hor.value);
    this.skyU.sunDir.value.copy(this.dir);
    this.skyU.sunCol.value.copy(this.sun.color);
    U.uSky.value.copy(this.skyU.hor.value).lerp(this.skyU.top.value, 0.35);
    U.uSun.value.copy(this.dir);
    U.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.3);
    U.uAmb.value
      .copy(this.hemi.color)
      .lerp(this.hemi.groundColor, 0.4)
      .multiplyScalar(this.hemi.intensity * 0.36);
    U.uHor.value.copy(this.skyU.hor.value);
    const cam = this.sun.shadow.camera;
    if (extent !== this.extent) {
      cam.left = -extent;
      cam.right = extent;
      cam.top = extent * 0.86;
      cam.bottom = -extent * 0.86;
      cam.updateProjectionMatrix();
      this.extent = extent;
    }
    // 以纹素为单位对齐，避免阴影随镜头闪动
    const px = ((extent * 2) / this.sun.shadow.mapSize.x) * 4;
    const fx = Math.round(focus.x / px) * px,
      fz = Math.round(focus.z / px) * px;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.dir.x * 120, this.dir.y * 120, fz + this.dir.z * 120);
  }
}
