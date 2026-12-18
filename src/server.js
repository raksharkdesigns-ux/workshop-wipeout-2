import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { GameService } from './game-service.js';

const app = express(); const server = http.createServer(app); const io = new Server(server); const games = new GameService(); const timers = new Map();
app.use(express.static(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))); app.get('/health', (_req, res) => res.json({ ok: true }));
function emitRoom(code) { const room = games.getRoom(code); io.to(code).emit('room:update', games.getPublicRoom(code)); room.players.forEach((player) => { if (!player.bot) io.to(player.id).emit('game:private', games.getPrivateState(code, player.id)); }); }
function schedule(code) {
  clearTimeout(timers.get(code)); const room = games.getRoom(code); if (!['question', 'transition'].includes(room.phase)) return;
  timers.set(code, setTimeout(() => {
    if (games.getRoom(code).phase === 'question') games.expireQuestion(code); else games.advanceRound(code);
    emitRoom(code); schedule(code);
  }, Math.max(0, room.deadline - Date.now()) + 30));
}
function action(socket, event, handler) { socket.on(event, (payload = {}, callback = () => {}) => { try { callback({ ok: true, ...handler(payload) }); } catch (error) { callback({ ok: false, error: error.message }); } }); }
io.on('connection', (socket) => { action(socket, 'room:create', ({ name, avatar, wreath, pin }) => { const joined = games.createRoom(name, avatar, wreath, pin); socket.data = joined; socket.join(joined.code); socket.join(joined.playerId); emitRoom(joined.code); return { ...joined, room: games.getPrivateState(joined.code, joined.playerId) }; }); action(socket, 'room:solo', ({ name, avatar, bots, wreath, pin }) => { const joined = games.createSolo(name, bots, avatar, wreath, pin); socket.data = joined; socket.join(joined.code); socket.join(joined.playerId); schedule(joined.code); emitRoom(joined.code); return { ...joined, room: games.getPrivateState(joined.code, joined.playerId) }; }); action(socket, 'room:join', ({ code, name, avatar, wreath, pin }) => { const joined = games.joinRoom(code, name, avatar, wreath, pin); socket.data = joined; socket.join(joined.code); socket.join(joined.playerId); emitRoom(joined.code); return { ...joined, room: games.getPrivateState(joined.code, joined.playerId) }; }); const identity = ({ code }) => { if (!socket.data.playerId || socket.data.code !== String(code).trim().toUpperCase()) throw new Error('Join this room first.'); return socket.data.playerId; }; action(socket, 'game:start', (p) => { games.startGame(p.code, identity(p)); schedule(p.code); emitRoom(p.code); return {}; }); action(socket, 'game:replay', (p) => { games.replay(p.code, identity(p)); schedule(p.code); emitRoom(p.code); return {}; }); action(socket, 'answer:submit', (p) => { games.answer(p.code, identity(p), p.answer, p.questionId); schedule(p.code); emitRoom(p.code); return {}; }); action(socket, 'game:state', (p) => ({ room: games.getPrivateState(p.code, identity(p)) })); });
const port = Number(process.env.PORT || 3000); server.listen(port, '0.0.0.0', () => console.log(`Workshop Wipeout listening on ${port}`)); export { app, games, server };
