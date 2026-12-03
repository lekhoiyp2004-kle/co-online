import { isWebGLAvailable } from '/3d/common.js';

(function () {
  'use strict';

  const { XiangqiGame, ROWS, COLS } = window.Xiangqi;

  const PIECE_CHAR = {
    r: { k: '帥', a: '仕', e: '相', h: '傌', r: '俥', c: '炮', p: '兵' },
    b: { k: '將', a: '士', e: '象', h: '馬', r: '車', c: '砲', p: '卒' },
  };

  const socket = io();
  const lobbyPanel = document.getElementById('lobby-panel');
  const gamePanel = document.getElementById('game-panel');
  const lobbyError = document.getElementById('lobby-error');
  const btnCreate = document.getElementById('btn-create');
  const joinForm = document.getElementById('join-form');
  const roomInput = document.getElementById('room-input');
  const svgEl = document.getElementById('xiangqi-svg');
  const layerEl = document.getElementById('xiangqi-layer');
  const wrapEl = document.getElementById('xiangqi-wrap');
  const board3dEl = document.getElementById('board3d');
  const btnViewToggle = document.getElementById('btn-view-toggle');
  const btnResetView = document.getElementById('btn-reset-view');
  const displayCode = document.getElementById('display-code');
  const btnCopyLink = document.getElementById('btn-copy-link');
  const copyFeedback = document.getElementById('copy-feedback');
  const myColorLabel = document.getElementById('my-color-label');
  const turnPill = document.getElementById('turn-pill');
  const opponentPill = document.getElementById('opponent-pill');
  const gameAlert = document.getElementById('game-alert');
  const btnRematch = document.getElementById('btn-rematch');
  const btnResign = document.getElementById('btn-resign');

  let roomCode = null;
  let myColor = null;
  let currentState = null;
  let game = new XiangqiGame();
  let selected = null;
  let legalTargets = [];
  const webglSupported = isWebGLAvailable();
  let viewMode = webglSupported ? (localStorage.getItem('viewMode') || '3d') : '2d';
  if (viewMode !== '2d' && viewMode !== '3d') viewMode = webglSupported ? '3d' : '2d';
  let board3d = null;
  let board3dLoading = null;

  if (!webglSupported && btnViewToggle) {
    btnViewToggle.classList.add('hidden');
  }

  function syncViewContainers() {
    const is3d = viewMode === '3d' && webglSupported;
    wrapEl.classList.toggle('hidden', is3d);
    board3dEl.classList.toggle('hidden', !is3d);
    if (btnResetView) btnResetView.classList.toggle('hidden', !is3d);
    if (btnViewToggle) btnViewToggle.textContent = is3d ? 'Chế độ 2D' : 'Chế độ 3D';
  }
  syncViewContainers();

  function drawBoardSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    svgEl.innerHTML = '';

    const addEl = (tag, attrs, text) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      if (text !== undefined) el.textContent = text;
      svgEl.appendChild(el);
      return el;
    };

    // Outer double border
    addEl('rect', {
      x: 42,
      y: 42,
      width: 816,
      height: 916,
      fill: 'none',
      stroke: '#4b311b',
      'stroke-width': 4,
    });

    // Horizontal lines
    for (let r = 0; r < ROWS; r++) {
      const y = r * 100 + 50;
      addEl('line', { x1: 50, y1: y, x2: 850, y2: y, stroke: '#4b311b', 'stroke-width': 2.2 });
    }

    // Vertical lines
    for (let c = 0; c < COLS; c++) {
      const x = c * 100 + 50;
      if (c === 0 || c === 8) {
        addEl('line', { x1: x, y1: 50, x2: x, y2: 950, stroke: '#4b311b', 'stroke-width': 2.2 });
      } else {
        addEl('line', { x1: x, y1: 50, x2: x, y2: 450, stroke: '#4b311b', 'stroke-width': 2.2 });
        addEl('line', { x1: x, y1: 550, x2: x, y2: 950, stroke: '#4b311b', 'stroke-width': 2.2 });
      }
    }

    // Palace diagonals
    const diagonals = [
      [350, 50, 550, 250],
      [550, 50, 350, 250],
      [350, 750, 550, 950],
      [550, 750, 350, 950],
    ];
    for (const [x1, y1, x2, y2] of diagonals) {
      addEl('line', { x1, y1, x2, y2, stroke: '#4b311b', 'stroke-width': 2.2 });
    }

    // Star point markers
    const markers = [
      [2, 1], [2, 7], [7, 1], [7, 7],
      [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
      [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
    ];
    for (const [r, c] of markers) {
      const cx = c * 100 + 50;
      const cy = r * 100 + 50;
      const d = 10;
      const len = 14;
      const sides = [];
      if (c > 0) sides.push([-1, -1], [-1, 1]);
      if (c < 8) sides.push([1, -1], [1, 1]);
      for (const [sx, sy] of sides) {
        const px = cx + sx * d;
        const py = cy + sy * d;
        addEl('polyline', {
          points: `${px + sx * len},${py} ${px},${py} ${px},${py + sy * len}`,
          fill: 'none',
          stroke: '#4b311b',
          'stroke-width': 2,
        });
      }
    }

    // River text
    addEl('text', {
      x: 250,
      y: 512,
      'text-anchor': 'middle',
      fill: '#5c3a1e',
      'font-size': 34,
      'font-weight': 700,
      'font-family': 'KaiTi, STKaiti, serif',
    }, 'Sở Hà');

    addEl('text', {
      x: 450,
      y: 510,
      'text-anchor': 'middle',
      fill: '#5c3a1e',
      'font-size': 28,
      'font-weight': 600,
    }, '—');

    addEl('text', {
      x: 650,
      y: 512,
      'text-anchor': 'middle',
      fill: '#5c3a1e',
      'font-size': 34,
      'font-weight': 700,
      'font-family': 'KaiTi, STKaiti, serif',
    }, 'Hán Giới');
  }

  function toDisplayCoords(r, c) {
    const flipped = myColor === 'b';
    const dr = flipped ? ROWS - 1 - r : r;
    const dc = flipped ? COLS - 1 - c : c;
    return {
      left: `${((dc + 0.5) / COLS) * 100}%`,
      top: `${((dr + 0.5) / ROWS) * 100}%`,
    };
  }

  function showLobbyError(msg) {
    lobbyError.textContent = msg;
    lobbyError.classList.remove('hidden');
  }

  function clearLobbyError() {
    lobbyError.classList.add('hidden');
  }

  function enterRoom(data) {
    roomCode = data.code;
    myColor = data.color;
    lobbyPanel.classList.add('hidden');
    gamePanel.classList.remove('hidden');
    displayCode.textContent = roomCode;

    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url.toString());

    if (board3d) {
      board3d.setOrientation(myColor);
    }
    applyState(data.state);
  }

  function formatGameOver(over) {
    if (!over || !over.over) return '';
    const winnerText = over.winner === myColor ? 'Bạn thắng!' : 'Bạn thua!';
    const reasonMap = {
      checkmate: 'Chiếu bí',
      stalemate: 'Hết nước đi (tuyệt sát)',
      resign: over.winner === myColor ? 'Đối thủ đã đầu hàng' : 'Bạn đã đầu hàng',
    };
    const reason = reasonMap[over.reason] || '';
    return reason ? `${winnerText} (${reason})` : winnerText;
  }

  function renderStatus() {
    if (!currentState) return;
    myColorLabel.textContent = myColor === 'r' ? 'Quân Đỏ (đi trước)' : 'Quân Đen';

    const oppColor = myColor === 'r' ? 'b' : 'r';
    const oppOnline = currentState.connected && currentState.connected[oppColor];
    if (oppOnline) {
      opponentPill.textContent = 'Đã kết nối';
      opponentPill.className = 'pill pill-online';
    } else {
      opponentPill.textContent = 'Đang chờ...';
      opponentPill.className = 'pill pill-offline';
    }

    const over = currentState.gameOver;
    if (over && over.over) {
      turnPill.textContent = 'Đã kết thúc';
      turnPill.className = 'pill pill-wait';
      gameAlert.textContent = formatGameOver(over);
      gameAlert.className = 'alert alert-info';
      btnResign.disabled = true;
      btnRematch.classList.remove('hidden');
      const votes = currentState.rematchVotes ? currentState.rematchVotes.length : 0;
      const voted = currentState.rematchVotes && currentState.rematchVotes.includes(myColor);
      btnRematch.textContent = voted ? `Đang chờ đối thủ (${votes}/2)` : votes > 0 ? `Chấp nhận ván mới (${votes}/2)` : 'Ván mới';
      btnRematch.disabled = Boolean(voted) || !oppOnline;
    } else {
      const isMyTurn = currentState.turn === myColor;
      turnPill.textContent = isMyTurn ? 'Lượt của bạn' : 'Lượt đối thủ';
      turnPill.className = isMyTurn ? 'pill pill-turn' : 'pill pill-wait';
      btnResign.disabled = !oppOnline;
      btnRematch.classList.add('hidden');

      if (!oppOnline) {
        gameAlert.textContent = 'Chia sẻ mã phòng hoặc link mời cho bạn chơi ở máy khác.';
        gameAlert.className = 'alert alert-info';
      } else if (currentState.inCheck) {
        gameAlert.textContent = isMyTurn ? 'Tướng của bạn đang bị chiếu!' : 'Chiếu tướng!';
        gameAlert.className = 'alert alert-error';
      } else {
        gameAlert.classList.add('hidden');
      }
    }
  }

  function canInteract() {
    if (!currentState || !myColor) return false;
    if (currentState.gameOver && currentState.gameOver.over) return false;
    const oppColor = myColor === 'r' ? 'b' : 'r';
    if (!currentState.connected || !currentState.connected[oppColor]) return false;
    return currentState.turn === myColor;
  }

  function renderPiecesAndTargets() {
    layerEl.innerHTML = '';

    // Last move highlights
    if (currentState && currentState.lastMove) {
      for (const pt of [currentState.lastMove.from, currentState.lastMove.to]) {
        const mark = document.createElement('div');
        mark.className = 'xq-last-mark';
        const pos = toDisplayCoords(pt[0], pt[1]);
        mark.style.left = pos.left;
        mark.style.top = pos.top;
        layerEl.appendChild(mark);
      }
    }

    // Legal targets indicators
    for (const m of legalTargets) {
      const [tr, tc] = m.to;
      const pos = toDisplayCoords(tr, tc);
      const targetPiece = game.get(tr, tc);
      const indicator = document.createElement('div');
      indicator.className = targetPiece ? 'xq-capture-ring' : 'xq-dot';
      indicator.style.left = pos.left;
      indicator.style.top = pos.top;
      layerEl.appendChild(indicator);
    }

    // Pieces and hit targets
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const pos = toDisplayCoords(r, c);
        const piece = game.get(r, c);

        const hit = document.createElement('div');
        hit.className = 'xq-hit';
        hit.style.left = pos.left;
        hit.style.top = pos.top;
        hit.dataset.row = String(r);
        hit.dataset.col = String(c);
        hit.addEventListener('click', () => handleCellClick(r, c));
        layerEl.appendChild(hit);

        if (piece) {
          const pEl = document.createElement('div');
          pEl.className = `xq-piece ${piece.color}`;
          pEl.style.left = pos.left;
          pEl.style.top = pos.top;
          pEl.textContent = PIECE_CHAR[piece.color][piece.type];

          if (selected && selected[0] === r && selected[1] === c) {
            pEl.classList.add('selected');
          }
          if (
            currentState &&
            currentState.inCheck &&
            piece.type === 'k' &&
            piece.color === currentState.turn
          ) {
            pEl.classList.add('in-check');
          }

          pEl.addEventListener('click', () => handleCellClick(r, c));
          layerEl.appendChild(pEl);
        }
      }
    }
  }

  function handleCellClick(r, c) {
    if (!canInteract()) return;

    if (selected) {
      const targetMatch = legalTargets.find((m) => m.to[0] === r && m.to[1] === c);
      if (targetMatch) {
        sendMove(selected, [r, c]);
        return;
      }
    }

    const piece = game.get(r, c);
    if (piece && piece.color === myColor) {
      if (selected && selected[0] === r && selected[1] === c) {
        selected = null;
        legalTargets = [];
      } else {
        selected = [r, c];
        legalTargets = game.legalMoves(r, c);
      }
      renderView();
    } else if (selected) {
      selected = null;
      legalTargets = [];
      renderView();
    }
  }

  function findCheckedGeneralPos() {
    if (!currentState || !currentState.inCheck) return null;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 3; c <= 5; c++) {
        const p = game.get(r, c);
        if (p && p.type === 'k' && p.color === currentState.turn) {
          return [r, c];
        }
      }
    }
    return null;
  }

  async function ensureBoard3D() {
    if (board3d) return board3d;
    if (board3dLoading) return board3dLoading;
    board3dLoading = import('/3d/xiangqi3d.js')
      .then(({ Xiangqi3DBoard }) => {
        board3d = new Xiangqi3DBoard(board3dEl, {
          onPointClick: (r, c) => handleCellClick(r, c),
        });
        if (myColor) board3d.setOrientation(myColor);
        board3d.resize();
        return board3d;
      })
      .catch(() => {
        viewMode = '2d';
        localStorage.setItem('viewMode', '2d');
        syncViewContainers();
        renderPiecesAndTargets();
        if (gameAlert) {
          gameAlert.textContent = 'Không khởi tạo được chế độ 3D, đã chuyển về 2D.';
          gameAlert.className = 'alert alert-info';
        }
        return null;
      })
      .finally(() => {
        board3dLoading = null;
      });
    return board3dLoading;
  }

  function build3DPayload() {
    return {
      board: game.toJSON().board,
      selected,
      targets: legalTargets.map((m) => ({
        to: m.to,
        capture: Boolean(game.get(m.to[0], m.to[1])),
      })),
      lastMove: currentState ? currentState.lastMove : null,
      checkPos: findCheckedGeneralPos(),
    };
  }

  function renderView() {
    syncViewContainers();
    if (viewMode === '3d' && webglSupported) {
      if (board3d) {
        board3d.resize();
        board3d.render(build3DPayload());
      } else {
        ensureBoard3D().then((b) => {
          if (b && viewMode === '3d') {
            b.render(build3DPayload());
          }
        });
      }
      return;
    }
    renderPiecesAndTargets();
  }

  function sendMove(from, to) {
    socket.emit('move', { code: roomCode, from, to }, (res) => {
      if (!res || !res.ok) {
        gameAlert.textContent = (res && res.error) || 'Nước đi bị từ chối';
        gameAlert.className = 'alert alert-error';
      }
    });
  }

  function applyState(state) {
    currentState = state;
    game = XiangqiGame.fromJSON({ board: state.board, turn: state.turn, history: [] });
    selected = null;
    legalTargets = [];
    renderStatus();
    renderView();
  }

  btnCreate.addEventListener('click', () => {
    clearLobbyError();
    socket.emit('createRoom', { game: 'xiangqi' }, (res) => {
      if (res && res.ok) {
        enterRoom(res);
      } else {
        showLobbyError((res && res.error) || 'Không thể tạo phòng');
      }
    });
  });

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearLobbyError();
    const code = roomInput.value.trim().toUpperCase();
    if (!code) {
      showLobbyError('Vui lòng nhập mã phòng');
      return;
    }
    joinRoomByCode(code);
  });

  function joinRoomByCode(code) {
    socket.emit('joinRoom', { code, game: 'xiangqi' }, (res) => {
      if (res && res.ok) {
        enterRoom(res);
      } else {
        showLobbyError((res && res.error) || 'Không thể vào phòng');
      }
    });
  }

  btnCopyLink.addEventListener('click', async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    try {
      await navigator.clipboard.writeText(link);
      copyFeedback.classList.remove('hidden');
      setTimeout(() => copyFeedback.classList.add('hidden'), 2000);
    } catch {
      window.prompt('Sao chép link mời:', link);
    }
  });

  btnResign.addEventListener('click', () => {
    if (!roomCode) return;
    socket.emit('resign', { code: roomCode });
  });

  btnRematch.addEventListener('click', () => {
    if (!roomCode) return;
    socket.emit('rematch', { code: roomCode });
  });

  if (btnViewToggle) {
    btnViewToggle.addEventListener('click', () => {
      if (!webglSupported) return;
      viewMode = viewMode === '3d' ? '2d' : '3d';
      localStorage.setItem('viewMode', viewMode);
      renderView();
    });
  }

  if (btnResetView) {
    btnResetView.addEventListener('click', () => {
      if (board3d) board3d.setOrientation(myColor || 'r');
    });
  }

  socket.on('state', (state) => {
    if (!roomCode || state.code !== roomCode) return;
    applyState(state);
  });

  socket.on('colorAssigned', ({ code, color }) => {
    if (code === roomCode) {
      myColor = color;
      if (board3d) board3d.setOrientation(myColor);
    }
  });

  socket.on('opponentLeft', () => {
    if (!currentState) return;
    gameAlert.textContent = 'Đối thủ đã rời phòng.';
    gameAlert.className = 'alert alert-error';
  });

  socket.on('connect', () => {
    if (roomCode) {
      socket.emit('joinRoom', { code: roomCode, game: 'xiangqi', color: myColor }, (res) => {
        if (res && res.ok) {
          myColor = res.color;
          applyState(res.state);
        } else {
          gameAlert.textContent = (res && res.error) || 'Không thể kết nối lại vào phòng.';
          gameAlert.className = 'alert alert-error';
        }
      });
    }
  });

  socket.on('disconnect', () => {
    if (roomCode) {
      gameAlert.textContent = 'Mất kết nối, đang kết nối lại...';
      gameAlert.className = 'alert alert-error';
    }
  });

  drawBoardSvg();

  const initialRoom = new URLSearchParams(window.location.search).get('room');
  if (initialRoom) {
    const clean = initialRoom.trim().toUpperCase();
    roomInput.value = clean;
    joinRoomByCode(clean);
  }
})();
