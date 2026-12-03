import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isWebGLAvailable } from './common.js';
import { buildChessPiece, createChessAssetKit } from './chess3d.js';
import { buildXiangqiPiece, createXiangqiAssetKit } from './xiangqi3d.js';

export function initHero3D(container) {
  if (!container || !isWebGLAvailable()) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = 0.45;
  }

  scene.add(new THREE.AmbientLight(0xffe7c8, 0.5));
  const key = new THREE.DirectionalLight(0xfff1d6, 1.6);
  key.position.set(5, 8, 6);
  scene.add(key);

  const rim = new THREE.PointLight(0xd99b43, 1.2, 20);
  rim.position.set(-5, -2, 3);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 50);
  camera.position.set(0, 1.4, 8.5);

  const chessKit = createChessAssetKit();
  const xqKit = createXiangqiAssetKit();

  const items = [];
  const addPiece = (mesh, x, y, z, scale, phase, tiltX = 0.35) => {
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.x = tiltX;
    scene.add(mesh);
    items.push({ mesh, baseY: y, phase, speed: 0.3 + (phase % 3) * 0.12 });
  };

  // Xiangqi floating pieces (left side)
  addPiece(buildXiangqiPiece('k', 'r', xqKit), -3.7, 1.4, -1.2, 1.45, 0.2, 0.85);
  addPiece(buildXiangqiPiece('k', 'b', xqKit), -2.5, -1.6, -2.0, 1.35, 1.7, 0.65);
  addPiece(buildXiangqiPiece('r', 'r', xqKit), -4.3, -0.4, -2.8, 1.15, 2.9, 0.95);

  // Chess floating pieces (right side)
  addPiece(buildChessPiece('k', 'w', chessKit), 3.3, 0.7, -1.0, 1.55, 0.9, 0.25);
  addPiece(buildChessPiece('n', 'b', chessKit), 2.3, -1.7, -1.8, 1.45, 2.1, 0.28);
  addPiece(buildChessPiece('q', 'w', chessKit), 4.2, -1.1, -2.6, 1.2, 3.4, 0.22);

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  let rafId = null;
  function animate(now) {
    rafId = requestAnimationFrame(animate);
    if (document.hidden) return;
    const t = now * 0.001;
    for (const item of items) {
      item.mesh.position.y = item.baseY + Math.sin(t * 0.9 + item.phase) * 0.22;
      item.mesh.rotation.y = t * item.speed + item.phase;
    }
    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    envRT.dispose();
    pmrem.dispose();
    renderer.dispose();
  };
}
