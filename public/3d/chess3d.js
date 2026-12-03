import * as THREE from 'three';
import { createStage, createPicker, createWoodTexture, canvasTexture } from './common.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function sqToWorld(sq) {
  const col = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]);
  const row = 8 - rank;
  return new THREE.Vector3(col - 3.5, 0, row - 3.5);
}

function makeLathe(points, segments = 28) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(vecs, segments);
}

function buildKnightGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0.0);
  shape.lineTo(0.2, 0.0);
  shape.quadraticCurveTo(0.24, 0.18, 0.16, 0.34);
  shape.quadraticCurveTo(0.11, 0.45, 0.24, 0.48);
  shape.lineTo(0.26, 0.56);
  shape.quadraticCurveTo(0.16, 0.68, 0.06, 0.72);
  shape.lineTo(0.03, 0.81);
  shape.lineTo(-0.04, 0.72);
  shape.quadraticCurveTo(-0.22, 0.65, -0.25, 0.42);
  shape.quadraticCurveTo(-0.26, 0.2, -0.18, 0.0);

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  extrude.translate(0, 0.22, -0.08);
  // Rotate so horse snout (+X in shape) faces -Z (towards opponent for White)
  extrude.rotateY(Math.PI / 2);
  return extrude;
}

export function createChessAssetKit() {
  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6dac2,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28,
  });

  const blackMat = new THREE.MeshPhysicalMaterial({
    color: 0x26211e,
    roughness: 0.32,
    metalness: 0.05,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });

  const geos = {
    pawnBody: makeLathe([
      [0.0, 0.0], [0.27, 0.0], [0.27, 0.06], [0.22, 0.1], [0.21, 0.15],
      [0.12, 0.22], [0.09, 0.36], [0.14, 0.4], [0.09, 0.43], [0.0, 0.44],
    ]),
    pawnHead: new THREE.SphereGeometry(0.14, 24, 18),

    rookBody: makeLathe([
      [0.0, 0.0], [0.3, 0.0], [0.3, 0.07], [0.24, 0.12], [0.22, 0.18],
      [0.16, 0.24], [0.15, 0.56], [0.22, 0.62], [0.22, 0.72], [0.0, 0.72],
    ]),
    rookMerlon: new THREE.BoxGeometry(0.09, 0.09, 0.09),

    knightBase: makeLathe([
      [0.0, 0.0], [0.3, 0.0], [0.3, 0.07], [0.24, 0.13], [0.22, 0.19], [0.16, 0.23], [0.0, 0.23],
    ]),
    knightHead: buildKnightGeometry(),

    bishopBody: makeLathe([
      [0.0, 0.0], [0.29, 0.0], [0.29, 0.07], [0.23, 0.12], [0.21, 0.17],
      [0.12, 0.25], [0.09, 0.48], [0.15, 0.53], [0.1, 0.57], [0.14, 0.7],
      [0.09, 0.81], [0.0, 0.84],
    ]),
    bishopFinial: new THREE.SphereGeometry(0.055, 16, 14),

    queenBody: makeLathe([
      [0.0, 0.0], [0.32, 0.0], [0.32, 0.08], [0.26, 0.14], [0.23, 0.19],
      [0.13, 0.28], [0.1, 0.62], [0.17, 0.68], [0.11, 0.72], [0.21, 0.9], [0.0, 0.88],
    ]),
    queenPearl: new THREE.SphereGeometry(0.042, 12, 10),
    queenTop: new THREE.SphereGeometry(0.065, 16, 14),

    kingBody: makeLathe([
      [0.0, 0.0], [0.33, 0.0], [0.33, 0.08], [0.27, 0.14], [0.24, 0.2],
      [0.14, 0.3], [0.11, 0.68], [0.19, 0.74], [0.13, 0.78], [0.21, 0.95], [0.0, 0.96],
    ]),
    kingCrossV: new THREE.BoxGeometry(0.055, 0.2, 0.055),
    kingCrossH: new THREE.BoxGeometry(0.15, 0.055, 0.055),
  };

  return { whiteMat, blackMat, geos };
}

export function buildChessPiece(type, color, kit = null) {
  const assets = kit || createChessAssetKit();
  const mat = color === 'w' ? assets.whiteMat : assets.blackMat;
  const g = assets.geos;
  const group = new THREE.Group();

  const add = (geo, y = 0, x = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  if (type === 'p') {
    add(g.pawnBody);
    add(g.pawnHead, 0.54);
  } else if (type === 'r') {
    add(g.rookBody);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      add(g.rookMerlon, 0.75, Math.cos(a) * 0.15, Math.sin(a) * 0.15);
    }
  } else if (type === 'n') {
    add(g.knightBase);
    add(g.knightHead);
  } else if (type === 'b') {
    add(g.bishopBody);
    add(g.bishopFinial, 0.87);
  } else if (type === 'q') {
    add(g.queenBody);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      add(g.queenPearl, 0.92, Math.cos(a) * 0.17, Math.sin(a) * 0.17);
    }
    add(g.queenTop, 0.95);
  } else if (type === 'k') {
    add(g.kingBody);
    add(g.kingCrossV, 1.05);
    add(g.kingCrossH, 1.08);
  }

  group.rotation.y = color === 'w' ? 0 : Math.PI;
  return group;
}

export class Chess3DBoard {
  constructor(container, { onSquareClick }) {
    this.container = container;
    this.onSquareClick = onSquareClick;
    this.stage = createStage(container);
    this.kit = createChessAssetKit();

    this.boardGroup = new THREE.Group();
    this.pieceGroup = new THREE.Group();
    this.highlightGroup = new THREE.Group();
    this.stage.scene.add(this.boardGroup);
    this.stage.scene.add(this.pieceGroup);
    this.stage.scene.add(this.highlightGroup);

    this.tiles = [];
    this.pieceMap = new Map();
    this.lastMoveKey = null;
    this.skipNextAnim = true;
    this.activeTweens = [];
    this.checkLight = new THREE.PointLight(0xff2a2a, 0, 3.6);
    this.checkLight.position.set(0, 0.8, 0);
    this.stage.scene.add(this.checkLight);
    this.checkRing = null;

    this._buildBoard();
    this._setupHighlights();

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
      () => [...this.tiles, ...this.pieceGroup.children],
      (obj) => {
        if (obj.userData && obj.userData.sq && this.onSquareClick) {
          this.onSquareClick(obj.userData.sq);
        }
      }
    );

    this.orientation = 'w';
    this.stage.setResizeHook(() => {
      this.stage.setDefaultView(this._computeCameraPos(this.orientation), new THREE.Vector3(0, 0, 0));
    });
    this.setOrientation('w');
  }

  _buildBoard() {
    const lightTex = createWoodTexture('#e8cfa8', '#d3b283', 256, 256);
    const darkTex = createWoodTexture('#8a5836', '#693f22', 256, 256);
    const frameTex = createWoodTexture('#3a2518', '#25150c', 512, 512);

    const lightMat = new THREE.MeshStandardMaterial({ map: lightTex, roughness: 0.45, metalness: 0.03 });
    const darkMat = new THREE.MeshStandardMaterial({ map: darkTex, roughness: 0.48, metalness: 0.04 });
    const frameMat = new THREE.MeshStandardMaterial({ map: frameTex, roughness: 0.55, metalness: 0.05 });

    // Base slab
    const base = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.22, 9.1), frameMat);
    base.position.y = -0.15;
    base.receiveShadow = true;
    base.castShadow = true;
    this.boardGroup.add(base);

    // Coordinate border overlay
    const coordTex = canvasTexture(1024, 1024, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cell = (w * 8) / 9.1;
      const pad = (w - cell * 8) / 2;
      ctx.strokeStyle = 'rgba(217, 155, 67, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(pad - 3, pad - 3, cell * 8 + 6, cell * 8 + 6);

      ctx.fillStyle = '#d9b57e';
      ctx.font = 'bold 26px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < 8; i++) {
        const cx = pad + (i + 0.5) * cell;
        ctx.fillText(FILES[i].toUpperCase(), cx, h - pad / 2);
        ctx.fillText(FILES[i].toUpperCase(), cx, pad / 2);

        const cy = pad + (i + 0.5) * cell;
        const rank = String(8 - i);
        ctx.fillText(rank, pad / 2, cy);
        ctx.fillText(rank, w - pad / 2, cy);
      }
    });
    const coordPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(9.1, 9.1),
      new THREE.MeshBasicMaterial({ map: coordTex, transparent: true })
    );
    coordPlane.rotation.x = -Math.PI / 2;
    coordPlane.position.y = -0.034;
    this.boardGroup.add(coordPlane);

    const tileGeo = new THREE.BoxGeometry(1, 0.14, 1);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = `${FILES[col]}${8 - row}`;
        const isLight = (row + col) % 2 === 0;
        const tile = new THREE.Mesh(tileGeo, isLight ? lightMat : darkMat);
        tile.position.set(col - 3.5, -0.07, row - 3.5);
        tile.receiveShadow = true;
        tile.userData.sq = sq;
        this.boardGroup.add(tile);
        this.tiles.push(tile);
      }
    }
  }

  _setupHighlights() {
    this.selectedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.04, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 1.4,
        roughness: 0.3,
      })
    );
    this.selectedRing.rotation.x = Math.PI / 2;
    this.selectedRing.position.y = 0.025;
    this.selectedRing.visible = false;
    this.highlightGroup.add(this.selectedRing);

    this.checkRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.048, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      })
    );
    this.checkRing.rotation.x = Math.PI / 2;
    this.checkRing.position.y = 0.028;
    this.checkRing.visible = false;
    this.highlightGroup.add(this.checkRing);

    this.lastMoveMeshes = [0, 1].map(() => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.96, 0.96),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.34, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.004;
      m.visible = false;
      this.highlightGroup.add(m);
      return m;
    });

    this.targetPool = [];
    this.targetDotGeo = new THREE.CircleGeometry(0.17, 24);
    this.targetDotMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.targetCapGeo = new THREE.TorusGeometry(0.38, 0.042, 12, 28);
    this.targetCapMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.85,
    });
  }

  _computeCameraPos(color) {
    const zSign = color === 'b' ? -1 : 1;
    const aspect = this.stage.camera.aspect || 1;
    const scale = aspect < 1.2 ? Math.min(1.55, 1.2 / Math.max(aspect, 0.65)) : 1;
    return new THREE.Vector3(0, 9.6 * scale, 9.4 * scale * zSign);
  }

  setOrientation(color) {
    this.orientation = color === 'b' ? 'b' : 'w';
    this.stage.setDefaultView(this._computeCameraPos(this.orientation), new THREE.Vector3(0, 0, 0));
    this.stage.resetView();
    this.skipNextAnim = true;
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
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p) {
          const sq = `${FILES[c]}${8 - r}`;
          desired.set(sq, p);
        }
      }
    }

    // Remove pieces no longer present or wrong type/color
    for (const [sq, entry] of Array.from(this.pieceMap.entries())) {
      const want = desired.get(sq);
      if (!want || want.type !== entry.type || want.color !== entry.color) {
        this.pieceGroup.remove(entry.mesh);
        this.pieceMap.delete(sq);
      }
    }

    // Add or position pieces
    for (const [sq, want] of desired.entries()) {
      let entry = this.pieceMap.get(sq);
      if (!entry) {
        const mesh = buildChessPiece(want.type, want.color, this.kit);
        mesh.userData.sq = sq;
        this.pieceGroup.add(mesh);
        entry = { mesh, type: want.type, color: want.color };
        this.pieceMap.set(sq, entry);
      }
      const pos = sqToWorld(sq);
      entry.mesh.position.set(pos.x, sq === selected ? 0.16 : 0, pos.z);
    }
  }

  render({ board, selected = null, targets = [], lastMove = null, checkSquare = null }) {
    // Highlights
    if (selected) {
      const p = sqToWorld(selected);
      this.selectedRing.position.set(p.x, 0.025, p.z);
      this.selectedRing.visible = true;
    } else {
      this.selectedRing.visible = false;
    }

    if (checkSquare) {
      const p = sqToWorld(checkSquare);
      this.checkRing.position.set(p.x, 0.028, p.z);
      this.checkRing.visible = true;
      this.checkLight.position.set(p.x, 0.9, p.z);
    } else {
      this.checkRing.visible = false;
      this.checkLight.intensity = 0;
    }

    if (lastMove && lastMove.from && lastMove.to) {
      const p1 = sqToWorld(lastMove.from);
      const p2 = sqToWorld(lastMove.to);
      this.lastMoveMeshes[0].position.set(p1.x, 0.004, p1.z);
      this.lastMoveMeshes[0].visible = true;
      this.lastMoveMeshes[1].position.set(p2.x, 0.004, p2.z);
      this.lastMoveMeshes[1].visible = true;
    } else {
      this.lastMoveMeshes[0].visible = false;
      this.lastMoveMeshes[1].visible = false;
    }

    this._clearTargets();
    for (const t of targets) {
      const p = sqToWorld(t.sq);
      const mesh = t.capture
        ? new THREE.Mesh(this.targetCapGeo, this.targetCapMat)
        : new THREE.Mesh(this.targetDotGeo, this.targetDotMat);
      mesh.rotation.x = t.capture ? Math.PI / 2 : -Math.PI / 2;
      mesh.position.set(p.x, t.capture ? 0.024 : 0.008, p.z);
      mesh.userData.sq = t.sq;
      this.highlightGroup.add(mesh);
      this.targetPool.push(mesh);
    }

    const moveKey = lastMove ? `${lastMove.from}->${lastMove.to}` : null;
    const shouldAnimate =
      !this.skipNextAnim &&
      moveKey &&
      moveKey !== this.lastMoveKey &&
      this.pieceMap.has(lastMove.from);

    this.lastMoveKey = moveKey;
    this.skipNextAnim = false;

    if (shouldAnimate) {
      this._cancelTweens();
      const movingEntry = this.pieceMap.get(lastMove.from);
      const capturedEntry = this.pieceMap.get(lastMove.to);
      const fromPos = sqToWorld(lastMove.from);
      const toPos = sqToWorld(lastMove.to);

      this.pieceMap.delete(lastMove.from);
      this.pieceMap.set(lastMove.to, movingEntry);
      movingEntry.mesh.userData.sq = lastMove.to;

      if (capturedEntry) {
        const cancelCap = this.stage.tween(
          260,
          (t) => {
            capturedEntry.mesh.position.y = -0.3 * t;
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
          movingEntry.mesh.position.y = Math.sin(rawT * Math.PI) * 0.45;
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
      // Only update selected height if a tween is running
      for (const [sq, entry] of this.pieceMap.entries()) {
        if (sq !== (lastMove && lastMove.to)) {
          entry.mesh.position.y = sq === selected ? 0.16 : 0;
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
