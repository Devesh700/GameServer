import * as THREE from 'three';

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  update: (timeSec: number, centerPos: THREE.Vector3) => void;
  dispose: () => void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMoonDir;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      val += amp * noise(p);
      p = p * 2.04 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Moonlit twilight gradient
    vec3 col = mix(uSkyHorizon, uSkyTop, pow(h, 0.62));

    // Subtle horizon silver-blue glow
    float horizonGlow = exp(-abs(dir.y) * 9.0);
    col += vec3(0.10, 0.16, 0.28) * horizonGlow;

    // Moon disc & halo
    vec3 moonDir = normalize(uMoonDir);
    float moonDot = max(dot(dir, moonDir), 0.0);
    float moonDisc = smoothstep(0.9985, 0.9993, moonDot);
    float moonHalo = pow(moonDot, 18.0) * 0.45 + pow(moonDot, 180.0) * 0.65;
    col += vec3(0.75, 0.85, 1.0) * moonHalo;
    col = mix(col, vec3(0.95, 0.97, 1.0), moonDisc);

    // Raymarched planar FBM cloud layer above horizon
    if (dir.y > 0.03) {
      vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.45;
      cloudUv += vec2(uTime * 0.012, uTime * 0.006);

      float density = fbm(cloudUv);
      float detail = fbm(cloudUv * 2.4 - vec2(uTime * 0.01, 0.0));
      float cloud = smoothstep(0.46, 0.78, density * 0.75 + detail * 0.25);

      // Silver-blue moonlight scattering on cloud edges
      float edgeLight = smoothstep(0.42, 0.62, density) * (0.4 + 0.6 * pow(moonDot, 3.0));
      vec3 cloudDark = vec3(0.08, 0.12, 0.20);
      vec3 cloudLit = vec3(0.56, 0.68, 0.86);
      vec3 cloudCol = mix(cloudDark, cloudLit, clamp(edgeLight, 0.0, 1.0));

      float fade = smoothstep(0.03, 0.22, dir.y);
      col = mix(col, cloudCol, cloud * 0.68 * fade);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createSkyDome(): SkyDomeHandle {
  const geo = new THREE.SphereGeometry(2800, 32, 20);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(0.45, 0.34, -0.82).normalize() },
      uSkyTop: { value: new THREE.Color(0x060b16) },
      uSkyHorizon: { value: new THREE.Color(0x1a2942) }
    },
    side: THREE.BackSide,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    update(timeSec: number, centerPos: THREE.Vector3) {
      mat.uniforms.uTime.value = timeSec;
      mesh.position.copy(centerPos);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    }
  };
}
