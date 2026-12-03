import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export function canvasTexture(w, h, drawFn, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.repeatX || opts.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeatX || 1, opts.repeatY || 1);
  }
  return tex;
}

export function createWoodTexture(baseHex, grainHex, w = 512, h = 512, opts = {}) {
  return canvasTexture(
    w,
    h,
    (ctx, cw, ch) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = grainHex;
      for (let i = 0; i < 95; i++) {
        const y = (i / 95) * ch + (Math.sin(i * 1.7) * ch) / 140;
        ctx.globalAlpha = 0.08 + (i % 5) * 0.03;
        ctx.lineWidth = 1 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(0, y);
        const amp = 4 + (i % 4) * 2.5;
        ctx.bezierCurveTo(cw * 0.33, y + amp, cw * 0.66, y - amp, cw, y + (i % 2 ? 2 : -2));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
    opts
  );
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function createStage(container, options = {}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16110d);
  scene.fog = new THREE.Fog(0x16110d, 18, 42);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = 0.45;
  }

  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a2a1e, 0.55);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(0xffe6cc, 0.25);
  scene.add(ambient);

  const dirLight = new THREE.DirectionalLight(0xfff5e4, 1.55);
  dirLight.position.set(6, 12.5, 7);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 32;
  dirLight.shadow.camera.left = -8.5;
  dirLight.shadow.camera.right = 8.5;
  dirLight.shadow.camera.top = 8.5;
  dirLight.shadow.camera.bottom = -8.5;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  const rimLight = new THREE.PointLight(0xffb86c, 0.45, 24);
  rimLight.position.set(-6.5, 5.5, -5.5);
  scene.add(rimLight);

  const tableTex = createWoodTexture('#241811', '#140c07', 512, 512, { repeatX: 6, repeatY: 6 });
  const tableMat = new THREE.MeshStandardMaterial({
    map: tableTex,
    roughness: 0.8,
    metalness: 0.05,
  });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), tableMat);
  table.rotation.x = -Math.PI / 2;
  table.position.y = options.tableY ?? -0.26;
  table.receiveShadow = true;
  scene.add(table);

  const initW = Math.max(container.clientWidth || 640, 1);
  const initH = Math.max(container.clientHeight || 480, 1);
  const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 100);
  const defaultPos = new THREE.Vector3(0, 9.2, 8.8);
  const defaultTarget = new THREE.Vector3(0, 0, 0);
  camera.position.copy(defaultPos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.24;
  controls.minDistance = 6.5;
  controls.maxDistance = 24;
  controls.target.copy(defaultTarget);
  controls.update();

  let onResizeHook = null;

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (onResizeHook) onResizeHook(camera.aspect);
  }
  resize();

  const ro = new ResizeObserver(() => resize());
  ro.observe(container);

  const frameCallbacks = new Set();
  const tweens = new Set();
  let rafId = null;
  let lastTime = performance.now();
  let disposed = false;

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) {
      lastTime = now;
      return;
    }

    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    for (const tw of Array.from(tweens)) {
      const elapsed = now - tw.start;
      const rawT = Math.min(elapsed / tw.duration, 1);
      const eased = easeInOutCubic(rawT);
      tw.onUpdate(eased, rawT);
      if (rawT >= 1) {
        tweens.delete(tw);
        if (tw.onComplete) tw.onComplete();
      }
    }

    for (const cb of frameCallbacks) {
      cb(dt, now);
    }

    controls.update();
    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(tick);

  function tween(durationMs, onUpdate, onComplete) {
    const entry = {
      start: performance.now(),
      duration: Math.max(durationMs, 1),
      onUpdate,
      onComplete,
    };
    tweens.add(entry);
    return () => tweens.delete(entry);
  }

  function onFrame(cb) {
    frameCallbacks.add(cb);
    return () => frameCallbacks.delete(cb);
  }

  function setDefaultView(pos, target = defaultTarget) {
    defaultPos.copy(pos);
    defaultTarget.copy(target);
  }

  function setResizeHook(fn) {
    onResizeHook = fn;
  }

  function resetView() {
    camera.position.copy(defaultPos);
    controls.target.copy(defaultTarget);
    controls.update();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    ro.disconnect();
    controls.dispose();
    tweens.clear();
    frameCallbacks.clear();

    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          for (const val of Object.values(m)) {
            if (val && val.isTexture) val.dispose();
          }
          m.dispose();
        }
      }
    });

    envRT.dispose();
    pmrem.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  return {
    scene,
    camera,
    renderer,
    controls,
    resize,
    tween,
    onFrame,
    setDefaultView,
    setResizeHook,
    resetView,
    dispose,
  };
}

export function createPicker(renderer, camera, getTargets, onPick) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dom = renderer.domElement;
  let downX = 0;
  let downY = 0;

  function onPointerDown(e) {
    if (e.button !== 0) return;
    downX = e.clientX;
    downY = e.clientY;
  }

  function onPointerUp(e) {
    if (e.button !== 0) return;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (dx * dx + dy * dy >= 36) return;

    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getTargets(), true);
    if (!hits.length) return;

    let obj = hits[0].object;
    while (obj) {
      if (obj.userData && (obj.userData.sq !== undefined || obj.userData.pos !== undefined)) {
        onPick(obj);
        return;
      }
      obj = obj.parent;
    }
  }

  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('pointerup', onPointerUp);

  return () => {
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('pointerup', onPointerUp);
  };
}
