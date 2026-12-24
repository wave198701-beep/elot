// 人物材质：标准光照 + 皮肤透红、布料绒边、头发丝缕。
import * as THREE from "three";
import { inject } from "./env.js";
export function toonMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0 });
  inject(m, { gain: 1.0, person: true });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    base(s);
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 aMat; attribute vec3 aRest; varying vec2 vMat; varying vec3 vRest;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMat = aMat; vRest = aRest;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vMat; varying vec3 vRest;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
#define IS(k) (abs(vMat.y - k) < 0.25)`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{ float fd_ = 1.0 - smoothstep(2.2, 6.5, length(vViewPosition)); vec3 q_ = vRest; float a_ = atan(q_.x, q_.z);
 if (fd_ <= 0.0 && !IS(6.0)) { } else if (IS(3.0)) { float s_ = n3(vec3(a_ * 26.0, q_.y * 7.0, q_.z * 9.0)) * 0.6 + n3(vec3(q_.x * 150.0, q_.y * 16.0, q_.z * 150.0)) * 0.4; diffuseColor.rgb *= 1.0 + (s_ - 0.5) * 0.42 * fd_; }
 else if (IS(2.0)) { diffuseColor.rgb *= 1.0 + (n3(q_ * 420.0) - 0.5) * 0.13 * fd_; }
 else if (IS(4.0)) { diffuseColor.rgb *= 1.0 + (n3(vec3(q_.x + q_.y, q_.y - q_.x, q_.z) * vec3(520.0, 130.0, 420.0)) - 0.5) * 0.34 * fd_; }
 else if (IS(5.0)) { float k_ = sin(q_.y * 620.0) * 0.5 + 0.5; float l_ = sin(a_ * 74.0 + step(0.5, fract(q_.y * 98.7)) * 3.14) * 0.5 + 0.5; diffuseColor.rgb *= 1.0 + (k_ * l_ - 0.28) * 0.24 * fd_; }
 else if (IS(6.0)) { float x_ = abs(fract(q_.x * 15.0 + q_.z * 4.0) - 0.5), y_ = abs(fract(q_.y * 15.0) - 0.5); float d_ = smoothstep(0.19, 0.16, x_) * 0.5 + smoothstep(0.19, 0.16, y_) * 0.5; diffuseColor.rgb *= 1.0 - 0.52 * d_; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.85, 0.7), 0.5 * max(smoothstep(0.025, 0.012, abs(x_ - 0.34)), smoothstep(0.025, 0.012, abs(y_ - 0.34)))); }
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vMat.x;")
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
{ float nv_ = saturate(dot(normal, normalize(vViewPosition))); float rim_ = pow(1.0 - nv_, 3.0); vec3 amb_ = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse * 0.35;
 if (IS(1.0)) { float lum_ = dot(reflectedLight.directDiffuse, vec3(0.33)); reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.30, 0.085, 0.045) * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.5, lum_))) * dot(amb_ + 0.05, vec3(0.6)); reflectedLight.indirectDiffuse += amb_ * rim_ * vec3(0.34, 0.19, 0.15); }
 else if (IS(2.0) || IS(4.0) || IS(5.0) || IS(6.0)) reflectedLight.indirectDiffuse += amb_ * rim_ * 0.4;
 else if (IS(3.0)) reflectedLight.indirectDiffuse += amb_ * rim_ * 0.16; }`,
      )
      .replace(
        "#include <opaque_fragment>",
        "if (IS(8.0)) outgoingLight = vec3(1.6) * (0.35 + 0.65 * clamp(dot(ambientLightColor, vec3(0.5)) + 0.35, 0.0, 1.0));\n#include <opaque_fragment>",
      );
  };
  m.customProgramCacheKey = () => "toon3";
  return m;
}
