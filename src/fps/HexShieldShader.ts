import { AdditiveBlending, Color, DoubleSide, ShaderMaterial, Vector3 } from 'three';

/**
 * Custom GLSL Hexagonal Honeycomb Energy Shield Shader for the APEX SENTINEL Boss.
 * Renders crisp analytical hex-grid cells, Fresnel edge falloff, vertical energy scanlines,
 * and a bright localized radial impact flare + shockwave ring at the exact 3D bullet hit point!
 */
export function createHexShieldMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new Color(0xf59e0b) }, // Molten amber hex shield
      uEdgeColor: { value: new Color(0x38d6ff) }, // Cloud9 cyan rim accent
      uHitPos: { value: new Vector3(0, 0, 999) },
      uHitStrength: { value: 0 },
      uIntegrity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uEdgeColor;
      uniform vec3 uHitPos;
      uniform float uHitStrength;
      uniform float uIntegrity;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      // Analytical hexagonal grid distance (0 at cell edge, 0.5 at cell center)
      float hexEdgeDist(vec2 p) {
        p = abs(p);
        float c = dot(p, normalize(vec2(1.0, 1.7320508)));
        return max(c, p.x);
      }

      float hexGrid(vec2 uv, float scale) {
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 p = uv * scale;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = length(a) < length(b) ? a : b;
        float d = 0.5 - hexEdgeDist(gv);
        return smoothstep(0.06, 0.015, d);
      }

      void main() {
        // Aspect-corrected cylindrical UV for crisp regular hexagons
        vec2 hexUv = vec2(vUv.x * 2.6, vUv.y * 1.15);
        float hexLine = hexGrid(hexUv, 14.0);

        // Fresnel edge boost
        float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.1);

        // Moving vertical scan wave
        float scan = smoothstep(0.08, 0.0, abs(fract(vUv.y - uTime * 0.35) - 0.5));

        // Localized 3D impact flare + expanding shockwave ring
        float hitDist = distance(vWorldPos, uHitPos);
        float impactCore = exp(-hitDist * 1.45) * uHitStrength;
        float ringRadius = (1.0 - uHitStrength) * 3.8;
        float impactRing = smoothstep(0.45, 0.0, abs(hitDist - ringRadius)) * uHitStrength;

        // Low-integrity flicker tint toward crimson
        vec3 baseCol = mix(vec3(1.0, 0.22, 0.18), uBaseColor, clamp(uIntegrity, 0.0, 1.0));
        vec3 col = mix(baseCol, uEdgeColor, fresnel * 0.45);
        col += vec3(1.0, 0.92, 0.65) * (impactCore * 2.4 + impactRing * 1.4);

        float baseFill = 0.07 + fresnel * 0.34;
        float gridVis = hexLine * (0.55 + fresnel * 0.65 + scan * 0.45 + impactCore * 1.8 + impactRing * 1.2);
        float alpha = clamp(baseFill + gridVis + impactCore * 0.85, 0.0, 0.96);

        // Soft fade at very top and bottom rim of cylinder
        float capFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        gl_FragColor = vec4(col, alpha * capFade);
      }
    `,
  });
}
