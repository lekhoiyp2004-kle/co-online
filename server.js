'use strict';

const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { Chess } = require('chess.js');
const { XiangqiGame } = require('./shared/xiangqi');

const CODE_REGEX = /^[A-Z0-9]{6}$/;
const CHESS_SQ_REGEX = /^[a-h][1-8]$/;
const PROMOTIONS = new Set(['q', 'r', 'b', 'n']);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(rooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw new Error('Could not generate unique room code');
}

function getColorsForGame(game) {
  return game === 'chess' ? ['w', 'b'] : ['r', 'b'];
}

function isValidXiangqiCoord(coord) {
  return (
    Array.isArray(coord) &&
    coord.length === 2 &&
    Number.isInteger(coord[0]) &&
    Number.isInteger(coord[1]) &&
    coord[0] >= 0 &&
    coord[0] < 10 &&
    coord[1] >= 0 &&
    coord[1] < 9
  );
}

function createEngine(game) {
  return game === 'chess' ? new Chess() : new XiangqiGame();
}

function getChessGameOver(chess) {
  if (chess.isCheckmate()) {
    return {
      over: true,
      winner: chess.turn() === 'w' ? 'b' : 'w',
      reason: 'checkmate',
    };
  }
  if (chess.isStalemate()) {
    return { over: true, winner: null, reason: 'stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { over: true, winner: null, reason: 'repetition' };
  }
  if (chess.isInsufficientMaterial()) {
    return { over: true, winner: null, reason: 'insufficient' };
  }
  if (chess.isDraw()) {
    return { over: true, winner: null, reason: 'draw' };
  }
  return { over: false, winner: null, reason: null };
}

function buildStatePayload(code, room) {
  const colors = getColorsForGame(room.game);
  const connected = {};
  for (const c of colors) {
    connected[c] = Boolean(room.players[c]);
  }

  if (room.game === 'chess') {
    const chess = room.engine;
    const gameOver = room.gameOver || getChessGameOver(chess);
    return {
      code,
      game: 'chess',
      fen: chess.fen(),
      turn: chess.turn(),
      inCheck: chess.inCheck(),
      lastMove: room.lastMove,
      gameOver,
      connected,
      rematchVotes: Array.from(room.rematchVotes),
    };
  }

  const xiangqi = room.engine;
  const gameOver = room.gameOver || xiangqi.isGameOver();
  return {
    code,
    game: 'xiangqi',
    board: xiangqi.toJSON().board,
    turn: xiangqi.turn,
    inCheck: xiangqi.inCheck(xiangqi.turn),
    lastMove: room.lastMove,
    gameOver,
    connected,
    rematchVotes: Array.from(room.rematchVotes),
  };
}

function getPlayerColor(room, socketId) {
  for (const [color, sid] of Object.entries(room.players)) {
    if (sid === socketId) return color;
  }
  return null;
}

function createServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  const rooms = new Map();

  app.get('/healthz', (req, res) => {
    res.send('ok');
  });

  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/shared', express.static(path.join(__dirname, 'shared')));
  app.use('/vendor/chess', express.static(path.join(__dirname, 'node_modules', 'chess.js', 'dist', 'esm')));
  app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));

  function emitAssignedColors(code, room) {
    for (const [color, sid] of Object.entries(room.players)) {
      if (sid) {
        io.to(sid).emit('colorAssigned', { code, color });
      }
    }
  }

  io.on('connection', (socket) => {
    socket.on('createRoom', (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        if (!payload || typeof payload !== 'object') {
          return reply({ ok: false, error: 'Dữ liệu không hợp lệ' });
        }
        const { game } = payload;
        if (game !== 'chess' && game !== 'xiangqi') {
          return reply({ ok: false, error: 'Loại cờ không hợp lệ' });
        }

        const code = generateRoomCode(rooms);
        const firstColor = getColorsForGame(game)[0];
        const room = {
          game,
          players: { [firstColor]: socket.id },
          engine: createEngine(game),
          lastMove: null,
          gameOver: null,
          rematchVotes: new Set(),
        };
        rooms.set(code, room);
        socket.join(code);

        const state = buildStatePayload(code, room);
        reply({ ok: true, code, color: firstColor, state });
        io.to(code).emit('state', state);
      } catch (err) {
        reply({ ok: false, error: 'Không thể tạo phòng' });
      }
    });

    socket.on('joinRoom', (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        if (!payload || typeof payload !== 'object') {
          return reply({ ok: false, error: 'Dữ liệu không hợp lệ' });
        }
        const rawCode = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!CODE_REGEX.test(rawCode)) {
          return reply({ ok: false, error: 'Mã phòng phải gồm 6 ký tự chữ/số' });
        }

        const room = rooms.get(rawCode);
        if (!room) {
          return reply({ ok: false, error: 'Không tìm thấy phòng' });
        }

        if (payload.game && payload.game !== room.game) {
          const gameLabel = room.game === 'chess' ? 'Cờ vua' : 'Cờ tướng';
          return reply({ ok: false, error: `Mã phòng này thuộc về ${gameLabel}` });
        }

        const existingColor = getPlayerColor(room, socket.id);
        if (existingColor) {
          const state = buildStatePayload(rawCode, room);
          return reply({ ok: true, code: rawCode, color: existingColor, state });
        }

        const colors = getColorsForGame(room.game);
        const preferredColor =
          typeof payload.color === 'string' && colors.includes(payload.color) ? payload.color : null;
        const freeColor =
          preferredColor && !room.players[preferredColor]
            ? preferredColor
            : colors.find((c) => !room.players[c]);
        if (!freeColor) {
          return reply({ ok: false, error: 'Phòng đã đủ người' });
        }

        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer);
          room.cleanupTimer = null;
        }

        room.players[freeColor] = socket.id;
        socket.join(rawCode);

        const state = buildStatePayload(rawCode, room);
        reply({ ok: true, code: rawCode, color: freeColor, state });
        io.to(rawCode).emit('state', state);
      } catch (err) {
        reply({ ok: false, error: 'Không thể vào phòng' });
      }
    });

    socket.on('move', (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        if (!payload || typeof payload !== 'object') {
          return reply({ ok: false, error: 'Dữ liệu nước đi không hợp lệ' });
        }
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!CODE_REGEX.test(code)) {
          return reply({ ok: false, error: 'Mã phòng không hợp lệ' });
        }
        const room = rooms.get(code);
        if (!room) {
          return reply({ ok: false, error: 'Phòng không tồn tại' });
        }

        const playerColor = getPlayerColor(room, socket.id);
        if (!playerColor) {
          return reply({ ok: false, error: 'Bạn không phải người chơi trong phòng này' });
        }

        const colors = getColorsForGame(room.game);
        if (!colors.every((c) => Boolean(room.players[c]))) {
          return reply({ ok: false, error: 'Đang chờ đối thủ vào phòng' });
        }

        const currentState = buildStatePayload(code, room);
        if (currentState.gameOver.over) {
          return reply({ ok: false, error: 'Ván đấu đã kết thúc' });
        }

        if (currentState.turn !== playerColor) {
          return reply({ ok: false, error: 'Chưa đến lượt của bạn' });
        }

        if (room.game === 'chess') {
          const { from, to, promotion } = payload;
          if (typeof from !== 'string' || typeof to !== 'string') {
            return reply({ ok: false, error: 'Tọa độ ô cờ không hợp lệ' });
          }
          if (!CHESS_SQ_REGEX.test(from) || !CHESS_SQ_REGEX.test(to)) {
            return reply({ ok: false, error: 'Ô cờ phải từ a1 đến h8' });
          }
          if (promotion !== undefined && promotion !== null && !PROMOTIONS.has(promotion)) {
            return reply({ ok: false, error: 'Quân phong cấp không hợp lệ' });
          }

          let moveResult;
          try {
            moveResult = room.engine.move({
              from,
              to,
              promotion: promotion || 'q',
            });
          } catch (e) {
            return reply({ ok: false, error: 'Nước đi không hợp lệ' });
          }
          if (!moveResult) {
            return reply({ ok: false, error: 'Nước đi không hợp lệ' });
          }
          room.lastMove = { from: moveResult.from, to: moveResult.to };
          const over = getChessGameOver(room.engine);
          if (over.over) room.gameOver = over;
        } else {
          const { from, to } = payload;
          if (!isValidXiangqiCoord(from) || !isValidXiangqiCoord(to)) {
            return reply({ ok: false, error: 'Tọa độ bàn cờ tướng không hợp lệ' });
          }
          const moveResult = room.engine.move({ from, to });
          if (!moveResult) {
            return reply({ ok: false, error: 'Nước đi không hợp lệ' });
          }
          room.lastMove = { from: moveResult.from, to: moveResult.to };
          const over = room.engine.isGameOver();
          if (over.over) room.gameOver = over;
        }

        const nextState = buildStatePayload(code, room);
        reply({ ok: true, state: nextState });
        io.to(code).emit('state', nextState);
      } catch (err) {
        reply({ ok: false, error: 'Lỗi xử lý nước đi' });
      }
    });

    socket.on('resign', (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        const code = payload && typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!CODE_REGEX.test(code)) {
          return reply({ ok: false, error: 'Mã phòng không hợp lệ' });
        }
        const room = rooms.get(code);
        if (!room) return reply({ ok: false, error: 'Phòng không tồn tại' });

        const playerColor = getPlayerColor(room, socket.id);
        if (!playerColor) return reply({ ok: false, error: 'Không có quyền' });

        const current = buildStatePayload(code, room);
        if (current.gameOver.over) {
          return reply({ ok: false, error: 'Ván đấu đã kết thúc' });
        }

        const colors = getColorsForGame(room.game);
        const winner = colors.find((c) => c !== playerColor);
        room.gameOver = { over: true, winner, reason: 'resign' };

        const nextState = buildStatePayload(code, room);
        reply({ ok: true, state: nextState });
        io.to(code).emit('state', nextState);
      } catch (err) {
        reply({ ok: false, error: 'Không thể đầu hàng' });
      }
    });

    socket.on('rematch', (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        const code = payload && typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!CODE_REGEX.test(code)) {
          return reply({ ok: false, error: 'Mã phòng không hợp lệ' });
        }
        const room = rooms.get(code);
        if (!room) return reply({ ok: false, error: 'Phòng không tồn tại' });

        const playerColor = getPlayerColor(room, socket.id);
        if (!playerColor) return reply({ ok: false, error: 'Không có quyền' });

        const colors = getColorsForGame(room.game);
        if (!colors.every((c) => Boolean(room.players[c]))) {
          return reply({ ok: false, error: 'Cần đủ 2 người chơi để đấu lại' });
        }

        room.rematchVotes.add(playerColor);

        if (room.rematchVotes.size === 2) {
          const [c1, c2] = colors;
          const prev1 = room.players[c1];
          const prev2 = room.players[c2];
          room.players[c1] = prev2;
          room.players[c2] = prev1;
          room.engine = createEngine(room.game);
          room.lastMove = null;
          room.gameOver = null;
          room.rematchVotes.clear();
          emitAssignedColors(code, room);
        }

        const nextState = buildStatePayload(code, room);
        reply({ ok: true, state: nextState });
        io.to(code).emit('state', nextState);
      } catch (err) {
        reply({ ok: false, error: 'Không thể yêu cầu ván mới' });
      }
    });

    socket.on('disconnect', () => {
      try {
        for (const [code, room] of rooms.entries()) {
          const color = getPlayerColor(room, socket.id);
          if (!color) continue;

          delete room.players[color];
          room.rematchVotes.delete(color);

          const remaining = Object.values(room.players).filter(Boolean);
          if (remaining.length === 0) {
            if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
            room.cleanupTimer = setTimeout(() => {
              rooms.delete(code);
            }, 5 * 60 * 1000);
            if (typeof room.cleanupTimer.unref === 'function') {
              room.cleanupTimer.unref();
            }
          } else {
            io.to(code).emit('opponentLeft', { code, color });
            io.to(code).emit('state', buildStatePayload(code, room));
          }
        }
      } catch (err) {
        // Ignore cleanup error
      }
    });
  });

  return { app, server, io, rooms };
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function start(port = Number(process.env.PORT) || 3000) {
  const instance = createServer();
  return new Promise((resolve) => {
    instance.server.listen(port, '0.0.0.0', () => {
      const addr = instance.server.address();
      resolve({ ...instance, port: addr.port });
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  start(port).then((inst) => {
    console.log(`Server dang chay tai:`);
    console.log(`  - May nay:  http://localhost:${inst.port}`);
    const ips = getLanAddresses();
    for (const ip of ips) {
      console.log(`  - Mang LAN: http://${ip}:${inst.port}`);
    }
  });
}

module.exports = { createServer, start };
