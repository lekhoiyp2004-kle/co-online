'use strict';

const assert = require('assert');
const { io: ioClient } = require('socket.io-client');
const { XiangqiGame, ROWS, COLS } = require('../shared/xiangqi');
const { start } = require('../server');

function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function testXiangqiInitialMoves() {
  const g = new XiangqiGame();
  const moves = g.legalMoves();
  assert.strictEqual(moves.length, 44, `Expected 44 initial moves for Red, got ${moves.length}`);
}

function testFlyingGeneralRule() {
  const b = emptyBoard();
  b[0][4] = { color: 'b', type: 'k' };
  b[9][4] = { color: 'r', type: 'k' };
  b[5][4] = { color: 'r', type: 'r' };
  const g = XiangqiGame.fromJSON({ board: b, turn: 'r', history: [] });

  // Moving the rook off col 4 exposes the two generals to face each other -> illegal
  const rookMoves = g.legalMoves(5, 4);
  for (const m of rookMoves) {
    assert.strictEqual(m.to[1], 4, 'Rook must stay on file 4 to prevent flying general');
  }
  assert.strictEqual(g.move({ from: [5, 4], to: [5, 3] }), null);
  assert.ok(g.move({ from: [5, 4], to: [4, 4] }));
}

function testCannonScreenRule() {
  const b = emptyBoard();
  b[0][4] = { color: 'b', type: 'k' };
  b[9][3] = { color: 'r', type: 'k' };
  b[7][1] = { color: 'r', type: 'c' };
  b[7][3] = { color: 'b', type: 'p' }; // 0 screens from (7,1)
  b[5][1] = { color: 'r', type: 'p' }; // 1 screen for (2,1)
  b[2][1] = { color: 'b', type: 'h' }; // 1 screen away -> capturable
  b[0][1] = { color: 'b', type: 'r' }; // 2 screens away -> not capturable
  const g = XiangqiGame.fromJSON({ board: b, turn: 'r', history: [] });

  const targets = g.legalMoves(7, 1).map((m) => `${m.to[0]},${m.to[1]}`);
  assert.ok(!targets.includes('7,3'), 'Cannon cannot capture with 0 screens');
  assert.ok(targets.includes('2,1'), 'Cannon can capture with 1 screen');
  assert.ok(!targets.includes('0,1'), 'Cannon cannot capture with 2 screens');
}

function testHorseLegBlock() {
  const b = emptyBoard();
  b[0][4] = { color: 'b', type: 'k' };
  b[9][4] = { color: 'r', type: 'k' };
  b[7][4] = { color: 'r', type: 'h' };
  b[6][4] = { color: 'r', type: 'p' }; // blocks upward leg
  b[7][3] = { color: 'r', type: 'p' }; // blocks leftward leg
  const g = XiangqiGame.fromJSON({ board: b, turn: 'r', history: [] });

  const targets = g.legalMoves(7, 4).map((m) => `${m.to[0]},${m.to[1]}`);
  assert.ok(!targets.includes('5,3') && !targets.includes('5,5'), 'Upward horse leg blocked');
  assert.ok(!targets.includes('6,2') && !targets.includes('8,2'), 'Leftward horse leg blocked');
  assert.ok(targets.includes('6,6') && targets.includes('8,6'), 'Rightward horse moves open');
  assert.ok(targets.includes('9,3') && targets.includes('9,5'), 'Downward horse moves open');
}

function testElephantCannotCrossRiver() {
  const b = emptyBoard();
  b[0][4] = { color: 'b', type: 'k' };
  b[9][3] = { color: 'r', type: 'k' };
  b[5][2] = { color: 'r', type: 'e' };
  const g = XiangqiGame.fromJSON({ board: b, turn: 'r', history: [] });

  const targets = g.legalMoves(5, 2).map((m) => `${m.to[0]},${m.to[1]}`);
  assert.ok(!targets.includes('3,0') && !targets.includes('3,4'), 'Red elephant cannot cross river');
  assert.ok(targets.includes('7,0') && targets.includes('7,4'), 'Red elephant can retreat on own side');
}

function testXiangqiCheckmateSequence() {
  // Double-rook / rook+cannon quick checkmate sequence
  const b = emptyBoard();
  b[0][4] = { color: 'b', type: 'k' };
  b[9][3] = { color: 'r', type: 'k' };
  b[1][0] = { color: 'r', type: 'r' };
  b[2][1] = { color: 'r', type: 'r' };
  b[3][8] = { color: 'b', type: 'p' };
  const g = XiangqiGame.fromJSON({ board: b, turn: 'r', history: [] });

  assert.ok(g.move({ from: [2, 1], to: [1, 1] })); // R to row 1
  assert.ok(g.move({ from: [3, 8], to: [4, 8] })); // Black pawn advances
  assert.ok(g.move({ from: [1, 0], to: [0, 0] })); // Checkmate on row 0 (row 1 guarded by other rook)

  const over = g.isGameOver();
  assert.strictEqual(over.over, true);
  assert.strictEqual(over.winner, 'r');
  assert.strictEqual(over.reason, 'checkmate');
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, resolve);
  });
}

function waitForEvent(socket, event, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 3000);

    function handler(data) {
      if (predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    }
    socket.on(event, handler);
  });
}

async function testServerIntegration() {
  const inst = await start(0);
  const url = `http://127.0.0.1:${inst.port}`;

  const c1 = ioClient(url, { transports: ['websocket'] });
  const c2 = ioClient(url, { transports: ['websocket'] });
  const c3 = ioClient(url, { transports: ['websocket'] });
  const c4 = ioClient(url, { transports: ['websocket'] });

  try {
    await Promise.all([
      waitForEvent(c1, 'connect'),
      waitForEvent(c2, 'connect'),
      waitForEvent(c3, 'connect'),
      waitForEvent(c4, 'connect'),
    ]);

    // 1. Chess room test
    const chessCreated = await emitAck(c1, 'createRoom', { game: 'chess' });
    assert.strictEqual(chessCreated.ok, true);
    assert.strictEqual(chessCreated.color, 'w');

    const chessJoined = await emitAck(c2, 'joinRoom', { code: chessCreated.code });
    assert.strictEqual(chessJoined.ok, true);
    assert.strictEqual(chessJoined.color, 'b');

    const thirdRejected = await emitAck(c3, 'joinRoom', { code: chessCreated.code });
    assert.strictEqual(thirdRejected.ok, false);

    // Wrong turn rejected
    const wrongTurn = await emitAck(c2, 'move', { code: chessCreated.code, from: 'e7', to: 'e5' });
    assert.strictEqual(wrongTurn.ok, false);

    // Illegal move rejected
    const illegalChess = await emitAck(c1, 'move', { code: chessCreated.code, from: 'e2', to: 'e5' });
    assert.strictEqual(illegalChess.ok, false);

    // Legal move broadcasts to both
    const c2StatePromise = waitForEvent(c2, 'state', (s) => s.code === chessCreated.code && s.turn === 'b');
    const legalChess = await emitAck(c1, 'move', { code: chessCreated.code, from: 'e2', to: 'e4' });
    assert.strictEqual(legalChess.ok, true);
    const c2State = await c2StatePromise;
    assert.strictEqual(c2State.lastMove.from, 'e2');
    assert.strictEqual(c2State.lastMove.to, 'e4');

    // 2. Xiangqi room test
    const xqCreated = await emitAck(c1, 'createRoom', { game: 'xiangqi' });
    assert.strictEqual(xqCreated.ok, true);
    assert.strictEqual(xqCreated.color, 'r');

    const xqJoined = await emitAck(c2, 'joinRoom', { code: xqCreated.code });
    assert.strictEqual(xqJoined.ok, true);
    assert.strictEqual(xqJoined.color, 'b');

    // Illegal xiangqi move rejected (cannon without screen capturing)
    const illegalXq = await emitAck(c1, 'move', { code: xqCreated.code, from: [7, 1], to: [2, 1] });
    assert.strictEqual(illegalXq.ok, false);

    // Wrong turn rejected
    const wrongTurnXq = await emitAck(c2, 'move', { code: xqCreated.code, from: [2, 1], to: [2, 4] });
    assert.strictEqual(wrongTurnXq.ok, false);

    // Legal xiangqi move broadcasts to both
    const c2XqStatePromise = waitForEvent(c2, 'state', (s) => s.code === xqCreated.code && s.turn === 'b');
    const legalXq = await emitAck(c1, 'move', { code: xqCreated.code, from: [7, 1], to: [7, 4] });
    assert.strictEqual(legalXq.ok, true);
    const c2XqState = await c2XqStatePromise;
    assert.deepStrictEqual(c2XqState.lastMove, { from: [7, 1], to: [7, 4] });

    // 3. Seat reclaim after disconnect & invalid color fallback
    const leftPromise = waitForEvent(c2, 'opponentLeft', (d) => d.code === chessCreated.code && d.color === 'w');
    c1.disconnect();
    await leftPromise;

    const reclaimed = await emitAck(c4, 'joinRoom', { code: chessCreated.code, color: 'w' });
    assert.strictEqual(reclaimed.ok, true);
    assert.strictEqual(reclaimed.color, 'w');

    // Invalid color falls back to free seat without crashing
    const fallbackRoom = await emitAck(c4, 'createRoom', { game: 'chess' });
    assert.strictEqual(fallbackRoom.ok, true);
    const fallbackJoin = await emitAck(c3, 'joinRoom', { code: fallbackRoom.code, color: 'x' });
    assert.strictEqual(fallbackJoin.ok, true);
    assert.strictEqual(fallbackJoin.color, 'b');
  } finally {
    c1.disconnect();
    c2.disconnect();
    c3.disconnect();
    c4.disconnect();
    await new Promise((resolve) => inst.server.close(resolve));
  }
}

async function run() {
  testXiangqiInitialMoves();
  testFlyingGeneralRule();
  testCannonScreenRule();
  testHorseLegBlock();
  testElephantCannotCrossRiver();
  testXiangqiCheckmateSequence();
  await testServerIntegration();
  console.log('ALL TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
