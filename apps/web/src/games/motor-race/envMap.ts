import * as THREE from 'three';

/**
 * Generates a moonlit twilight sky + silver cloud horizon PMREM environment map
 * so clearcoat bike fairings, chrome forks, visors, and wet asphalt reflect the night sky.
 */
export function createEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  _mapId = 'coastal-highway'
): THREE.WebGLRenderTarget {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#060b16');
    grad.addColorStop(0.42, '#1a2942');
    grad.addColorStop(0.52, '#243654');
    grad.addColorStop(0.58, '#10151f');
    grad.addColorStop(1.0, '#070a10');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Silver-blue moonlight reflection highlight
    const moonGrad = ctx.createRadialGradient(340, 88, 3, 340, 88, 64);
    moonGrad.addColorStop(0, '#eef4ff');
    moonGrad.addColorStop(0.28, 'rgba(165, 195, 238, 0.72)');
    moonGrad.addColorStop(1, 'rgba(165, 195, 238, 0)');
    ctx.fillStyle = moonGrad;
    ctx.fillRect(265, 16, 150, 150);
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
