import * as THREE from 'three';
import { createStage, createPicker, createWoodTexture, canvasTexture } from './common.js';

const ROWS = 10;
const COLS = 9;

const PIECE_CHAR = {
  r: { k: '帥', a: '仕', e: '相', h: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', e: '象', h: '馬', r: '車', c: '砲', p: '卒' },
};

function posToWorld(r, c) {
  return new THREE.Vector3(c - 4, 0, r - 4.5);
}

function drawPieceFaceCanvas(ctx, w, h, type, color) {
  const cx = w / 2;
  const cy = h / 2;
  const radius = w * 0.46;

  // Ivory/wood disc top
  const grad = ctx.createRadialGradient(cx - w * 0.1, cy - h * 0.1, w * 0.05, cx, cy, radius);
  grad.addColorStop(0, '#fff7e4');
  grad.addColorStop(0.75, '#ebd3a4');
  grad.addColorStop(1, '#c8a66e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const ink = color === 'r' ? '#b71c1c' : '#1b1917';

  // Outer engraved rings
  ctx.strokeStyle = ink;
  ctx.lineWidth = w * 0.042;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = w * 0.014;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.77, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(w * 0.5)}px "KaiTi", "STKaiti", "PMingLiU", "Noto Serif SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(PIECE_CHAR[color][type], cx, cy + w * 0.02);
}

export function createXiangqiAssetKit() {
  const discGeo = new THREE.CylinderGeometry(0.41, 0.43, 0.19, 36);
  // Align CylinderGeometry top cap UV (+U -> +Z, +V -> +X) so text is upright when rotation.y = 0
  discGeo.rotateY(Math.PI / 2);

  const rimGeo = new THREE.TorusGeometry(0.405, 0.022, 10, 36);
  rimGeo.rotateX(Math.PI / 2);

  const sideTex = createWoodTexture('#b88952', '#8c6030', 256, 256);
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: 0.48,
    metalness: 0.04,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: 0xa07442,
    roughness: 0.55,
  });

  const rimMatRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.4 });
  const rimMatBlack = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.4 });

  const faceTextures = new Map();
  const materialsByKey = new Map();

  for (const color of ['r', 'b']) {
    for (const type of Object.keys(PIECE_CHAR[color])) {
      const key = `${color}_${type}`;
      const tex = canvasTexture(256, 256, (ctx, w, h) => drawPieceFaceCanvas(ctx, w, h, type, color));
      faceTextures.set(key, { tex, type, color });
      const topMat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.34,
        clearcoat: 0.35,
        clearcoatRoughness: 0.3,
      });
      materialsByKey.set(key, [sideMat, topMat, bottomMat]);
    }
  }

  return { discGeo, rimGeo, rimMatRed, rimMatBlack, faceTextures, materialsByKey };
}

export function buildXiangqiPiece(type, color, kit = null) {
  const assets = kit || createXiangqiAssetKit();
  const key = `${color}_${type}`;
  const mats = assets.materialsByKey.get(key);
  const group = new THREE.Group();

  const disc = new THREE.Mesh(assets.discGeo, mats);
  disc.position.y = 0.095;
  disc.castShadow = true;
  disc.receiveShadow = true;
  group.add(disc);

  const rim = new THREE.Mesh(assets.rimGeo, color === 'r' ? assets.rimMatRed : assets.rimMatBlack);
  rim.position.y = 0.186;
  rim.castShadow = true;
  group.add(rim);

  return group;
}

export class Xiangqi3DBoard {
  constructor(container, { onPointClick }) {
    this.container = container;
    this.onPointClick = onPointClick;
    this.stage = createStage(container);
    this.kit = createXiangqiAssetKit();

    this.boardGroup = new THREE.Group();
    this.pieceGroup = new THREE.Group();
    this.highlightGroup = new THREE.Group();
    this.hitGroup = new THREE.Group();
    this.stage.scene.add(this.boardGroup);
    this.stage.scene.add(this.pieceGroup);
    this.stage.scene.add(this.highlightGroup);
    this.stage.scene.add(this.hitGroup);

    this.hitTargets = [];
    this.pieceMap = new Map();
    this.orientation = 'r';
    this.lastMoveKey = null;
    this.skipNextAnim = true;
    this.activeTweens = [];

    this.checkLight = new THREE.PointLight(0xff2a2a, 0, 3.6);
    this.stage.scene.add(this.checkLight);

    this._buildBoard();
    this._setupHighlights();
    this._buildHitGrid();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        for (const { tex, type, color } of this.kit.faceTextures.values()) {
          const ctx = tex.image.getContext('2d');
          drawPieceFaceCanvas(ctx, tex.image.width, tex.image.height, type, color);
          tex.needsUpdate = true;
        }
      });
    }

    this.unhookFrame = this.stage.onFrame((_, now) => {
      if (this.checkRing && this.checkRing.visible) {
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.008);
        this.checkRing.material.emissiveIntensity = 1.2 * pulse;
        this.checkLight.intensity = 2.0 * pulse;
      }
    });

    this.disposePicker = createPicker(
      this.stage.renderer,
      this.stage.camera,
      () => [...this.hitTargets, ...this.pieceGroup.children],
      (obj) => {
        if (obj.userData && Array.isArray(obj.userData.pos) && this.onPointClick) {
          const [r, c] = obj.userData.pos;
          this.onPointClick(r, c);
        }
      }
    );

    this.stage.setResizeHook(() => {
      this.stage.setDefaultView(this._computeCameraPos(this.orientation), new THREE.Vector3(0, 0, 0));
    });
    this.setOrientation('r');
  }

  _buildBoard() {
    const boardW = 9.4;
    const boardD = 10.4;
    const slabH = 0.24;

    const topTex = canvasTexture(2048, 2266, (ctx, w, h) => {
      // Warm wooden board surface
      ctx.fillStyle = '#e0be85';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#c9a164';
      for (let i = 0; i < 120; i++) {
        const y = (i / 120) * h;
        ctx.globalAlpha = 0.1 + (i % 4) * 0.04;
        ctx.lineWidth = 2 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.35, y + 10, w * 0.65, y - 10, w, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const px = (c) => ((c + 0.7) / boardW) * w;
      const py = (r) => ((r + 0.7) / boardD) * h;

      // Outer decorative border
      ctx.strokeStyle = '#4b311b';
      ctx.lineWidth = 8;
      ctx.strokeRect(px(0) - 22, py(0) - 22, px(8) - px(0) + 44, py(9) - py(0) + 44);

      ctx.lineWidth = 4;
      // 10 horizontal lines
      for (let r = 0; r < ROWS; r++) {
        ctx.beginPath();
        ctx.moveTo(px(0), py(r));
        ctx.lineTo(px(8), py(r));
        ctx.stroke();
      }

      // 9 vertical lines (split across river for cols 1..7)
      for (let c = 0; c < COLS; c++) {
        if (c === 0 || c === 8) {
          ctx.beginPath();
          ctx.moveTo(px(c), py(0));
          ctx.lineTo(px(c), py(9));
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(px(c), py(0));
          ctx.lineTo(px(c), py(4));
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px(c), py(5));
          ctx.lineTo(px(c), py(9));
          ctx.stroke();
        }
      }

      // Palace diagonals
      const diags = [
        [3, 0, 5, 2], [5, 0, 3, 2],
        [3, 7, 5, 9], [5, 7, 3, 9],
      ];
      for (const [c1, r1, c2, r2] of diags) {
        ctx.beginPath();
        ctx.moveTo(px(c1), py(r1));
        ctx.lineTo(px(c2), py(r2));
        ctx.stroke();
      }

      // Star-point markers
      const markers = [
        [2, 1], [2, 7], [7, 1], [7, 7],
        [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
        [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
      ];
      ctx.lineWidth = 3.5;
      const d = 18;
      const len = 26;
      for (const [r, c] of markers) {
        const cx = px(c);
        const cy = py(r);
        const sides = [];
        if (c > 0) sides.push([-1, -1], [-1, 1]);
        if (c < 8) sides.push([1, -1], [1, 1]);
        for (const [sx, sy] of sides) {
          const mx = cx + sx * d;
          const my = cy + sy * d;
          ctx.beginPath();
          ctx.moveTo(mx + sx * len, my);
          ctx.lineTo(mx, my);
          ctx.lineTo(mx, my + sy * len);
          ctx.stroke();
        }
      }

      // River labels
      ctx.fillStyle = '#5c3a1e';
      ctx.font = 'bold 74px "KaiTi", "STKaiti", "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const riverY = (py(4) + py(5)) / 2;
      ctx.fillText('Sở Hà', px(2), riverY);
      ctx.fillText('—', px(4), riverY);
      ctx.fillText('Hán Giới', px(6), riverY);
    });

    const sideTex = createWoodTexture('#54351c', '#362010', 256, 256);
    const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.58 });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.45, metalness: 0.02 });

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(boardW, slabH, boardD),
      [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
    );
    slab.position.y = -slabH / 2;
    slab.receiveShadow = true;
    slab.castShadow = true;
    this.boardGroup.add(slab);
  }

  _buildHitGrid() {
    const geo = new THREE.CircleGeometry(0.44, 16);
    const mat = new THREE.MeshBasicMaterial({ visible: false });
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const hit = new THREE.Mesh(geo, mat);
        hit.rotation.x = -Math.PI / 2;
        const p = posToWorld(r, c);
        hit.position.set(p.x, 0.01, p.z);
        hit.userData.pos = [r, c];
        this.hitGroup.add(hit);
        this.hitTargets.push(hit);
      }
    }
  }

  _setupHighlights() {
    this.selectedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.038, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 1.4,
      })
    );
    this.selectedRing.rotation.x = Math.PI / 2;
    this.selectedRing.position.y = 0.022;
    this.selectedRing.visible = false;
    this.highlightGroup.add(this.selectedRing);

    this.checkRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.47, 0.044, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.2,
      })
    );
    this.checkRing.rotation.x = Math.PI / 2;
    this.checkRing.position.y = 0.025;
    this.checkRing.visible = false;
    this.highlightGroup.add(this.checkRing);

    this.lastMoveRings = [0, 1].map(() => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.36, 0.45, 32),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.008;
      m.visible = false;
      this.highlightGroup.add(m);
      return m;
    });

    this.targetPool = [];
    this.dotGeo = new THREE.CircleGeometry(0.16, 24);
    this.dotMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    this.capGeo = new THREE.TorusGeometry(0.46, 0.04, 12, 32);
    this.capMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.9,
    });
  }

  _computeCameraPos(color) {
    const zSign = color === 'b' ? -1 : 1;
    const aspect = this.stage.camera.aspect || 1;
    const scale = aspect < 1.2 ? Math.min(1.55, 1.2 / Math.max(aspect, 0.65)) : 1;
    return new THREE.Vector3(0, 10.6 * scale, 10.4 * scale * zSign);
  }

  setOrientation(color) {
    this.orientation = color === 'b' ? 'b' : 'r';
    this.stage.setDefaultView(this._computeCameraPos(this.orientation), new THREE.Vector3(0, 0, 0));
    this.stage.resetView();
    this.skipNextAnim = true;

    const rotY = this.orientation === 'b' ? Math.PI : 0;
    for (const entry of this.pieceMap.values()) {
      entry.mesh.rotation.y = rotY;
    }
  }

  resize() {
    this.stage.resize();
  }

  _clearTargets() {
    for (const m of this.targetPool) {
      this.highlightGroup.remove(m);
    }
    this.targetPool = [];
  }

  _cancelTweens() {
    for (const fn of this.activeTweens) fn();
    this.activeTweens = [];
  }

  _reconcile(board, selected) {
    const desired = new Map();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r][c];
        if (p) desired.set(`${r},${c}`, p);
      }
    }

    for (const [key, entry] of Array.from(this.pieceMap.entries())) {
      const want = desired.get(key);
      if (!want || want.type !== entry.type || want.color !== entry.color) {
        this.pieceGroup.remove(entry.mesh);
        this.pieceMap.delete(key);
      }
    }

    const rotY = this.orientation === 'b' ? Math.PI : 0;
    const selKey = selected ? `${selected[0]},${selected[1]}` : null;

    for (const [key, want] of desired.entries()) {
      const [r, c] = key.split(',').map(Number);
      let entry = this.pieceMap.get(key);
      if (!entry) {
        const mesh = buildXiangqiPiece(want.type, want.color, this.kit);
        mesh.userData.pos = [r, c];
        mesh.rotation.y = rotY;
        this.pieceGroup.add(mesh);
        entry = { mesh, type: want.type, color: want.color };
        this.pieceMap.set(key, entry);
      }
      const p = posToWorld(r, c);
      entry.mesh.position.set(p.x, key === selKey ? 0.16 : 0, p.z);
      entry.mesh.rotation.y = rotY;
    }
  }

  render({ board, selected = null, targets = [], lastMove = null, checkPos = null }) {
    const selKey = selected ? `${selected[0]},${selected[1]}` : null;
    if (selected) {
      const p = posToWorld(selected[0], selected[1]);
      this.selectedRing.position.set(p.x, 0.022, p.z);
      this.selectedRing.visible = true;
    } else {
      this.selectedRing.visible = false;
    }

    if (checkPos) {
      const p = posToWorld(checkPos[0], checkPos[1]);
      this.checkRing.position.set(p.x, 0.025, p.z);
      this.checkRing.visible = true;
      this.checkLight.position.set(p.x, 0.85, p.z);
    } else {
      this.checkRing.visible = false;
      this.checkLight.intensity = 0;
    }

    if (lastMove && lastMove.from && lastMove.to) {
      const p1 = posToWorld(lastMove.from[0], lastMove.from[1]);
      const p2 = posToWorld(lastMove.to[0], lastMove.to[1]);
      this.lastMoveRings[0].position.set(p1.x, 0.008, p1.z);
      this.lastMoveRings[0].visible = true;
      this.lastMoveRings[1].position.set(p2.x, 0.008, p2.z);
      this.lastMoveRings[1].visible = true;
    } else {
      this.lastMoveRings[0].visible = false;
      this.lastMoveRings[1].visible = false;
    }

    this._clearTargets();
    for (const t of targets) {
      const [tr, tc] = t.to;
      const p = posToWorld(tr, tc);
      const mesh = t.capture
        ? new THREE.Mesh(this.capGeo, this.capMat)
        : new THREE.Mesh(this.dotGeo, this.dotMat);
      mesh.rotation.x = t.capture ? Math.PI / 2 : -Math.PI / 2;
      mesh.position.set(p.x, t.capture ? 0.03 : 0.012, p.z);
      mesh.userData.pos = [tr, tc];
      this.highlightGroup.add(mesh);
      this.targetPool.push(mesh);
    }

    const fromKey = lastMove && lastMove.from ? `${lastMove.from[0]},${lastMove.from[1]}` : null;
    const toKey = lastMove && lastMove.to ? `${lastMove.to[0]},${lastMove.to[1]}` : null;
    const moveKey = fromKey && toKey ? `${fromKey}->${toKey}` : null;

    const shouldAnimate =
      !this.skipNextAnim &&
      moveKey &&
      moveKey !== this.lastMoveKey &&
      this.pieceMap.has(fromKey);

    this.lastMoveKey = moveKey;
    this.skipNextAnim = false;

    if (shouldAnimate) {
      this._cancelTweens();
      const movingEntry = this.pieceMap.get(fromKey);
      const capturedEntry = this.pieceMap.get(toKey);
      const fromPos = posToWorld(lastMove.from[0], lastMove.from[1]);
      const toPos = posToWorld(lastMove.to[0], lastMove.to[1]);

      this.pieceMap.delete(fromKey);
      this.pieceMap.set(toKey, movingEntry);
      movingEntry.mesh.userData.pos = [...lastMove.to];

      if (capturedEntry) {
        const cancelCap = this.stage.tween(
          260,
          (t) => {
            capturedEntry.mesh.position.y = -0.25 * t;
            capturedEntry.mesh.scale.setScalar(Math.max(0.01, 1 - t));
          },
          () => {
            this.pieceGroup.remove(capturedEntry.mesh);
          }
        );
        this.activeTweens.push(cancelCap);
      }

      const cancelMove = this.stage.tween(
        340,
        (eased, rawT) => {
          movingEntry.mesh.position.x = fromPos.x + (toPos.x - fromPos.x) * eased;
          movingEntry.mesh.position.z = fromPos.z + (toPos.z - fromPos.z) * eased;
          movingEntry.mesh.position.y = Math.sin(rawT * Math.PI) * 0.42;
        },
        () => {
          movingEntry.mesh.position.set(toPos.x, 0, toPos.z);
          this._reconcile(board, selected);
        }
      );
      this.activeTweens.push(cancelMove);
    } else if (this.activeTweens.length === 0) {
      this._reconcile(board, selected);
    } else {
      for (const [key, entry] of this.pieceMap.entries()) {
        if (key !== toKey) {
          entry.mesh.position.y = key === selKey ? 0.16 : 0;
        }
      }
    }
  }

  dispose() {
    this._cancelTweens();
    if (this.unhookFrame) this.unhookFrame();
    if (this.disposePicker) this.disposePicker();
    this.stage.dispose();
  }
}
