import { Chess } from '/vendor/chess/chess.js';

const PIECE_UNICODE = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const socket = io();
const lobbyPanel = document.getElementById('lobby-panel');
const gamePanel = document.getElementById('game-panel');
const lobbyError = document.getElementById('lobby-error');
const btnCreate = document.getElementById('btn-create');
const joinForm = document.getElementById('join-form');
const roomInput = document.getElementById('room-input');
const boardEl = document.getElementById('chess-board');
const displayCode = document.getElementById('display-code');
const btnCopyLink = document.getElementById('btn-copy-link');
const copyFeedback = document.getElementById('copy-feedback');
const myColorLabel = document.getElementById('my-color-label');
const turnPill = document.getElementById('turn-pill');
const opponentPill = document.getElementById('opponent-pill');
const gameAlert = document.getElementById('game-alert');
const btnRematch = document.getElementById('btn-rematch');
const btnResign = document.getElementById('btn-resign');
const promoModal = document.getElementById('promo-modal');
const promoChoices = document.getElementById('promo-choices');

let roomCode = null;
let myColor = null;
let currentState = null;
let chess = new Chess();
let selectedSquare = null;
let legalTargets = new Map();
let pendingPromotion = null;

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

  applyState(data.state);
}

function formatGameOver(over) {
  if (!over || !over.over) return '';
  const winnerText = over.winner
    ? over.winner === myColor
      ? 'Bạn thắng!'
      : 'Bạn thua!'
    : 'Hòa cờ!';
  const reasonMap = {
    checkmate: 'Chiếu hết',
    stalemate: 'Hòa pat (hết nước đi)',
    repetition: 'Lặp lại nước đi 3 lần',
    insufficient: 'Không đủ quân chiếu hết',
    draw: 'Hòa theo luật 50 nước',
    resign: over.winner === myColor ? 'Đối thủ đã đầu hàng' : 'Bạn đã đầu hàng',
  };
  const reason = reasonMap[over.reason] || '';
  return reason ? `${winnerText} (${reason})` : winnerText;
}

function findCheckedKingSquare() {
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (piece && piece.type === 'k' && piece.color === turn) {
        return `${FILES[c]}${8 - r}`;
      }
    }
  }
  return null;
}

function renderStatus() {
  if (!currentState) return;
  myColorLabel.textContent = myColor === 'w' ? 'Quân Trắng (đi trước)' : 'Quân Đen';

  const oppColor = myColor === 'w' ? 'b' : 'w';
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
      gameAlert.textContent = isMyTurn ? 'Vua của bạn đang bị chiếu!' : 'Bạn đang chiếu Vua đối thủ!';
      gameAlert.className = 'alert alert-error';
    } else {
      gameAlert.classList.add('hidden');
    }
  }
}

function renderBoard() {
  boardEl.innerHTML = '';
  const flipped = myColor === 'b';
  const board = chess.board();
  const checkedSq = findCheckedKingSquare();
  const last = currentState ? currentState.lastMove : null;

  for (let dr = 0; dr < 8; dr++) {
    for (let dc = 0; dc < 8; dc++) {
      const r = flipped ? 7 - dr : dr;
      const c = flipped ? 7 - dc : dc;
      const sq = `${FILES[c]}${8 - r}`;
      const piece = board[r][c];
      const isLight = (r + c) % 2 === 0;

      const cell = document.createElement('div');
      cell.className = `chess-sq ${isLight ? 'light' : 'dark'}`;
      cell.dataset.sq = sq;

      if (last && (last.from === sq || last.to === sq)) {
        cell.classList.add('last-move');
      }
      if (selectedSquare === sq) {
        cell.classList.add('selected');
      }
      if (checkedSq === sq) {
        cell.classList.add('in-check');
      }
      if (legalTargets.has(sq)) {
        cell.classList.add(piece ? 'legal-capture' : 'legal-empty');
      }

      if (dc === 0) {
        const rankLabel = document.createElement('span');
        rankLabel.className = 'sq-coord rank';
        rankLabel.textContent = String(8 - r);
        cell.appendChild(rankLabel);
      }
      if (dr === 7) {
        const fileLabel = document.createElement('span');
        fileLabel.className = 'sq-coord file';
        fileLabel.textContent = FILES[c];
        cell.appendChild(fileLabel);
      }

      if (piece) {
        const span = document.createElement('span');
        span.className = `chess-piece ${piece.color}`;
        span.textContent = PIECE_UNICODE[piece.color][piece.type];
        cell.appendChild(span);
      }

      cell.addEventListener('click', () => handleSquareClick(sq));
      boardEl.appendChild(cell);
    }
  }
}

function applyState(state) {
  currentState = state;
  chess = new Chess(state.fen);
  selectedSquare = null;
  legalTargets.clear();
  renderStatus();
  renderBoard();
}

function canInteract() {
  if (!currentState || !myColor) return false;
  if (currentState.gameOver && currentState.gameOver.over) return false;
  const oppColor = myColor === 'w' ? 'b' : 'w';
  if (!currentState.connected || !currentState.connected[oppColor]) return false;
  return currentState.turn === myColor;
}

function handleSquareClick(sq) {
  if (!canInteract()) return;

  if (selectedSquare && legalTargets.has(sq)) {
    const moves = legalTargets.get(sq);
    const hasPromotion = moves.some((m) => Boolean(m.promotion));
    if (hasPromotion) {
      openPromotionModal(selectedSquare, sq);
    } else {
      sendMove(selectedSquare, sq, null);
    }
    return;
  }

  const piece = chess.get(sq);
  if (piece && piece.color === myColor) {
    if (selectedSquare === sq) {
      selectedSquare = null;
      legalTargets.clear();
    } else {
      selectedSquare = sq;
      legalTargets.clear();
      const verboseMoves = chess.moves({ square: sq, verbose: true });
      for (const m of verboseMoves) {
        if (!legalTargets.has(m.to)) legalTargets.set(m.to, []);
        legalTargets.get(m.to).push(m);
      }
    }
    renderBoard();
  } else if (selectedSquare) {
    selectedSquare = null;
    legalTargets.clear();
    renderBoard();
  }
}

function openPromotionModal(from, to) {
  pendingPromotion = { from, to };
  promoChoices.innerHTML = '';
  const options = ['q', 'r', 'b', 'n'];
  for (const type of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'promo-btn';
    btn.textContent = PIECE_UNICODE[myColor][type];
    btn.addEventListener('click', () => {
      promoModal.classList.add('hidden');
      const req = pendingPromotion;
      pendingPromotion = null;
      if (req) sendMove(req.from, req.to, type);
    });
    promoChoices.appendChild(btn);
  }
  promoModal.classList.remove('hidden');
}

function sendMove(from, to, promotion) {
  socket.emit('move', { code: roomCode, from, to, promotion }, (res) => {
    if (!res || !res.ok) {
      gameAlert.textContent = (res && res.error) || 'Nước đi bị từ chối';
      gameAlert.className = 'alert alert-error';
    }
  });
}

btnCreate.addEventListener('click', () => {
  clearLobbyError();
  socket.emit('createRoom', { game: 'chess' }, (res) => {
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
  socket.emit('joinRoom', { code, game: 'chess' }, (res) => {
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

socket.on('state', (state) => {
  if (!roomCode || state.code !== roomCode) return;
  applyState(state);
});

socket.on('colorAssigned', ({ code, color }) => {
  if (code === roomCode) {
    myColor = color;
  }
});

socket.on('opponentLeft', () => {
  if (!currentState) return;
  gameAlert.textContent = 'Đối thủ đã rời phòng.';
  gameAlert.className = 'alert alert-error';
});

socket.on('connect', () => {
  if (roomCode) {
    socket.emit('joinRoom', { code: roomCode, game: 'chess', color: myColor }, (res) => {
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

const initialRoom = new URLSearchParams(window.location.search).get('room');
if (initialRoom) {
  const clean = initialRoom.trim().toUpperCase();
  roomInput.value = clean;
  joinRoomByCode(clean);
}
