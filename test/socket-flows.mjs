import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';

const port = Number(process.env.TEST_PORT || 61003);
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['src/server.js'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const clients = [];

function call(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(4000).emit(event, payload, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
}

async function connect() {
  const socket = io(baseUrl, { transports: ['websocket'], forceNew: true });
  clients.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function waitForServer() {
  let lastError;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch (error) { lastError = error; }
    await delay(100);
  }
  throw lastError ?? new Error('Server did not become healthy');
}

try {
  await waitForServer();

  const host = await connect();
  const created = await call(host, 'room:create', { name: 'Host', avatar: 1 });
  assert.equal(created.ok, true);
  const roomCode = created.code;
  const players = [created];

  const avatarIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16];
  for (let player = 2; player <= 16; player += 1) {
    const guest = await connect();
    const avatar = avatarIds[(player - 1) % avatarIds.length];
    const joined = await call(guest, 'room:join', { code: roomCode, name: `Elf ${player}`, avatar });
    assert.equal(joined.ok, true);
    players.push(joined);
  }
  assert.equal(players.length, 16, 'all 16 human clients join the same room');

  const overflow = await connect();
  const rejected = await call(overflow, 'room:join', { code: roomCode, name: 'Overflow', avatar: 1 });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error, /full/i);

  const started = await call(host, 'game:start', { code: roomCode });
  assert.equal(started.ok, true);
  const state = await call(host, 'game:state', { code: roomCode });
  assert.equal(state.room.phase, 'question');
  assert.equal(state.room.question.options.length, 4);
  assert.ok(state.room.deadline - Date.now() > 55000, `live questions have a 60-second sprint timer (remaining: ${state.room.deadline - Date.now()}ms)`);
  assert.equal('correctIndex' in state.room.question, false, 'answer key remains private');
  assert.equal('questions' in state.room, false, 'future questions remain private');

  // Players advance independently, and stale answers cannot be replayed.
  const hostFirst = state.room.question;
  const guestFirst = await call(clients[1], 'game:state', { code: roomCode });
  assert.equal(guestFirst.room.question.id, hostFirst.id, 'players start on the same shuffled question');
  const hostAnswer = await call(host, 'answer:submit', { code: roomCode, answer: hostFirst.options[0], questionId: hostFirst.id });
  assert.equal(hostAnswer.ok, true);
  const hostAdvanced = await call(host, 'game:state', { code: roomCode });
  const guestUnchanged = await call(clients[1], 'game:state', { code: roomCode });
  assert.equal(hostAdvanced.room.answeredCount, 1);
  assert.equal(hostAdvanced.room.question.index, 1);
  assert.equal(guestUnchanged.room.answeredCount, 0);
  const stale = await call(host, 'answer:submit', { code: roomCode, answer: hostFirst.options[0], questionId: hostFirst.id });
  assert.equal(stale.ok, false);
  assert.match(stale.error, /current question/i);

  // Complete all three rounds without waiting for their deadlines.
  for (let round = 1; round <= 3; round += 1) {
    for (const client of clients.slice(0, 16)) {
      for (;;) {
        const privateState = await call(client, 'game:state', { code: roomCode });
        if (!privateState.room.question) break;
        const answer = await call(client, 'answer:submit', {
          code: roomCode,
          answer: privateState.room.question.options[0],
          questionId: privateState.room.question.id,
        });
        if (!answer.ok && /already finished/i.test(answer.error)) break;
        assert.equal(answer.ok, true, answer.error);
      }
    }
    const roundEnd = await call(host, 'game:state', { code: roomCode });
    if (round < 3) { assert.equal(roundEnd.room.phase, 'transition'); await delay(3100); }
  }
  const resolved = await call(host, 'game:state', { code: roomCode });
  assert.equal(resolved.room.phase, 'results');
  assert.equal(resolved.room.results.length, 16, 'all players receive final combined results');
  assert.deepEqual(resolved.room.results.map((player) => player.score), [...resolved.room.results].map((player) => player.score).sort((a, b) => b - a), 'final standings rank combined scores');
  const replayed = await call(host, 'game:replay', { code: roomCode });
  assert.equal(replayed.ok, true);
  const replayState = await call(host, 'game:state', { code: roomCode });
  assert.equal(replayState.room.phase, 'question');
  assert.equal(replayState.room.round, 1);
  assert.equal(replayState.room.answeredCount, 0);
  assert.ok(replayState.room.players.every((player) => player.score === 0), 'replay clears every cumulative score');

  const solo = await connect();
  const soloCreated = await call(solo, 'room:solo', {
    name: 'Solo Elf', avatar: 1, bots: 15, wreath: 'stars', pin: 'snowflake',
  });
  assert.equal(soloCreated.ok, true);
  assert.equal(soloCreated.room.phase, 'question');
  assert.equal(soloCreated.room.players.length, 16, 'solo game supports fifteen bots');
  assert.deepEqual(soloCreated.room.players.find((player) => !player.bot).wreath, 'stars');
  assert.deepEqual(soloCreated.room.players.find((player) => !player.bot).pin, 'snowflake');
  for (let round = 1; round <= 3; round += 1) {
    for (;;) {
      const privateState = await call(solo, 'game:state', { code: soloCreated.code });
      if (!privateState.room.question) break;
      const soloAnswer = await call(solo, 'answer:submit', {
        code: soloCreated.code,
        answer: privateState.room.question.options[0],
        questionId: privateState.room.question.id,
      });
      if (!soloAnswer.ok && /already finished/i.test(soloAnswer.error)) break;
      assert.equal(soloAnswer.ok, true, soloAnswer.error);
    }
    if (round < 3) await delay(3100);
  }
  const soloResult = await call(solo, 'game:state', { code: soloCreated.code });
  assert.equal(soloResult.room.phase, 'results');
  assert.equal(soloResult.room.players.filter((player) => player.bot).length, 15);

  // A separate live sprint proves the server timer, not the client, ends play at 60 seconds.
  const timed = await connect();
  const timedCreated = await call(timed, 'room:create', { name: 'Timed Elf', avatar: 3 });
  await call(timed, 'game:start', { code: timedCreated.code });
  await delay(60500);
  const expired = await call(timed, 'game:state', { code: timedCreated.code });
  assert.equal(expired.room.phase, 'transition', 'deadline resolves the first live round server-side');
  const afterDeadline = await call(timed, 'answer:submit', { code: timedCreated.code, answer: 'anything', questionId: 'stale' });
  assert.equal(afterDeadline.ok, false);
  assert.match(afterDeadline.error, /time is up/i);

  console.log('PASS socket flows: capacity, privacy, three independent rounds, bots, wreaths, festive pins, and deadline');
} finally {
  clients.forEach((client) => client.disconnect());
  server.kill('SIGTERM');
  await new Promise((resolve) => server.once('exit', resolve));
}
