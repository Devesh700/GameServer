import * as THREE from 'three';

export interface EnvThemePalette {
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  groundColor: string;
}

const THEME_PALETTES: Record<string, EnvThemePalette> = {
  'coastal-highway': {
    skyTop: '#3b6ea5',
    skyHorizon: '#e8c9a8',
    sunColor: '#fff2d6',
    groundColor: '#3a4b52'
  },
  'alpine-pass': {
    skyTop: '#4a7cb0',
    skyHorizon: '#cbd8e6',
    sunColor: '#fff8ea',
    groundColor: '#384637'
  },
  'city-circuit': {
    skyTop: '#2c4870',
    skyHorizon: '#d9b596',
    sunColor: '#ffe4c4',
    groundColor: '#2c2f36'
  }
};

/**
 * Generates a realistic sky + sun + horizon PMREM environment map once at init
 * so metallic bike fairings, chrome forks, visors, and tarmac reflect the world.
 */
export function createEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  mapId = 'coastal-highway'
): THREE.WebGLRenderTarget {
  const palette = THEME_PALETTES[mapId] ?? THEME_PALETTES['coastal-highway'];

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, palette.skyTop);
    grad.addColorStop(0.45, palette.skyHorizon);
    grad.addColorStop(0.52, palette.skyHorizon);
    grad.addColorStop(0.56, palette.groundColor);
    grad.addColorStop(1.0, '#1e2126');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Warm sun disc & atmospheric bloom on horizon
    const sunGrad = ctx.createRadialGradient(340, 102, 4, 340, 102, 58);
    sunGrad.addColorStop(0, palette.sunColor);
    sunGrad.addColorStop(0.25, 'rgba(255, 226, 180, 0.75)');
    sunGrad.addColorStop(1, 'rgba(255, 226, 180, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(270, 32, 140, 140);
  }

  const equirectTex = new THREE.CanvasTexture(canvas);
  equirectTex.mapping = THREE.EquirectangularReflectionMapping;
  equirectTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirectTex);

  equirectTex.dispose();
  pmrem.dispose();

  return envRT;
}
