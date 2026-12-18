import { randomUUID } from 'node:crypto';
import { RAPID_QUESTIONS } from './rapid-questions.js';
import { AVATAR_IDS, AVATAR_ID_SET } from './avatar-ids.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTAL_QUESTIONS = 15;
const ROUND_DURATIONS = [60_000, 45_000, 30_000];
const TRANSITION_DURATION_MS = 3_000;
const WREATHS = new Set(['none', 'holly', 'stars', 'berries']);
const PINS = new Set(['none', 'bell', 'candy', 'gift', 'snowflake']);
const fail = (message) => { throw new Error(message); };
const cleanName = (name) => { const value = String(name ?? '').trim().replace(/\s+/g, ' '); if (!value || value.length > 24) fail('Name must be 1–24 characters.'); return value; };
const avatar = (value) => { const number = Number(value); if (!AVATAR_ID_SET.has(number)) fail('Choose an avatar.'); return number; };
const wreath = (value = 'none') => { if (!WREATHS.has(value)) fail('Choose a valid wreath.'); return value; };
const pin = (value = 'none') => { if (!PINS.has(value)) fail('Choose a valid festive pin.'); return value; };

export class GameService {
  constructor({ random = Math.random, now = Date.now } = {}) { this.rooms = new Map(); this.random = random; this.now = now; }
  createRoom(name, avatarNumber, playerWreath, playerPin) { return this.#create(name, avatarNumber, playerWreath, playerPin); }
  createSolo(name, botCount = 5, avatarNumber = 1, playerWreath, playerPin) {
    const created = this.#create(name, avatarNumber, playerWreath, playerPin, true); const room = this.#room(created.code);
    for (let i = 0; i < Math.min(15, Math.max(1, Number(botCount) || 5)); i += 1) room.players.push({ id: randomUUID(), name: ['Spruce', 'Pepper', 'Tinsel', 'Cocoa', 'Jingles', 'Marsh', 'Snowball', 'Nutmeg'][i] ?? `Elf Bot ${i + 1}`, avatar: AVATAR_IDS[i % AVATAR_IDS.length], wreath: 'holly', pin: ['bell', 'candy', 'gift', 'snowflake'][i % 4], score: 0, bot: true, progress: 0, correctCount: 0 });
    this.startGame(room.code, created.playerId); return { ...created, room: this.getPrivateState(room.code, created.playerId) };
  }
  joinRoom(code, name, avatarNumber, playerWreath, playerPin) { const room = this.#room(code); if (room.phase !== 'lobby') fail('This game has already started.'); if (room.players.length >= 16) fail('This room is full (16 players).'); const player = this.#newPlayer(name, avatarNumber, playerWreath, playerPin); room.players.push(player); return { code: room.code, playerId: player.id, room: this.getPublicRoom(room.code) }; }
  startGame(code, playerId) {
    const room = this.#room(code); this.#host(room, playerId); if (room.phase !== 'lobby') fail('The game cannot start now.');
    this.#beginGame(room); return this.getPublicRoom(room.code);
  }
  replay(code, playerId) {
    const room = this.#room(code); this.#host(room, playerId); if (room.phase !== 'results') fail('The match is not complete.');
    this.#beginGame(room); return this.getPublicRoom(room.code);
  }
  advanceRound(code) { const room = this.#room(code); if (room.phase !== 'transition') return this.getPublicRoom(room.code); if (this.now() < room.deadline) return this.getPublicRoom(room.code); room.round += 1; this.#startRound(room); return this.getPublicRoom(room.code); }
  answer(code, playerId, answer, questionId) {
    const room = this.#room(code); const player = this.#player(room, playerId);
    if (room.phase !== 'question' || this.now() >= room.deadline) { if (room.phase === 'question') this.expireQuestion(code); fail('Time is up.'); }
    if (player.progress >= TOTAL_QUESTIONS) fail('You have already finished.'); const question = room.questions[(room.round - 1) * TOTAL_QUESTIONS + player.progress];
    if (questionId !== question.id) fail('Answer the current question.'); if (!question.options.includes(answer)) fail('Choose one of the answers.');
    if (answer === question.options[question.correctIndex]) { player.correctCount += 1; player.score += 1; } player.progress += 1;
    if (this.#allFinished(room)) this.#finishRound(room); return this.getPublicRoom(room.code);
  }
  expireQuestion(code) { const room = this.#room(code); if (room.phase === 'question') this.#finishRound(room); return this.getPublicRoom(room.code); }
  getRoom(code) { return this.#room(code); }
  getPublicRoom(code) {
    const room = this.#room(code); const state = { code: room.code, phase: room.phase, hostId: room.hostId, round: room.phase === 'lobby' ? 0 : room.round, totalRounds: ROUND_DURATIONS.length, totalQuestions: TOTAL_QUESTIONS, roundDuration: room.phase === 'lobby' ? null : ROUND_DURATIONS[room.round - 1], players: room.players.map(({ id, name, avatar: portrait, wreath: frame, pin: badge, score, bot }) => ({ id, name, avatar: portrait, wreath: frame, pin: badge, score, bot })), deadline: ['question', 'transition'].includes(room.phase) ? room.deadline : null, serverTime: this.now() };
    if (room.phase === 'results') state.results = room.players.map(({ id, correctCount, score }) => ({ playerId: id, correctCount, score })); return state;
  }
  getPrivateState(code, playerId) {
    const room = this.#room(code); const player = this.#player(room, playerId); const state = this.getPublicRoom(code); state.answeredCount = player.progress; state.hasAnswered = player.progress > 0;
    if (room.phase === 'question') { const question = room.questions[(room.round - 1) * TOTAL_QUESTIONS + player.progress]; state.question = question ? { id: question.id, index: player.progress, prompt: question.prompt, options: question.options } : null; } else state.question = null;
    if (room.phase === 'results') state.correctCount = player.correctCount; return state;
  }
  #newPlayer(name, avatarNumber, playerWreath, playerPin) { return { id: randomUUID(), name: cleanName(name), avatar: avatar(avatarNumber), wreath: wreath(playerWreath), pin: pin(playerPin), score: 0, bot: false, progress: 0, correctCount: 0 }; }
  #create(name, avatarNumber, playerWreath, playerPin, solo = false) { const host = this.#newPlayer(name, avatarNumber, playerWreath, playerPin); const room = { code: this.#code(), hostId: host.id, players: [host], phase: 'lobby', deadline: null, questions: [], round: 0, solo }; this.rooms.set(room.code, room); return { code: room.code, playerId: host.id, room: this.getPublicRoom(room.code) }; }
  #beginGame(room) {
    if (RAPID_QUESTIONS.length < TOTAL_QUESTIONS * ROUND_DURATIONS.length) fail('Not enough questions for a full match.');
    room.questions = this.#shuffle([...RAPID_QUESTIONS]).slice(0, TOTAL_QUESTIONS * ROUND_DURATIONS.length); room.round = 1;
    room.players.forEach((player) => { player.progress = 0; player.correctCount = 0; player.score = 0; }); this.#startRound(room);
  }
  #startRound(room) { room.phase = 'question'; room.deadline = this.now() + ROUND_DURATIONS[room.round - 1]; room.players.forEach((player) => { player.progress = 0; }); this.#playBots(room); }
  #playBots(room) { for (const player of room.players.filter((item) => item.bot)) { for (let index = 0; index < TOTAL_QUESTIONS; index += 1) { if (this.random() > 0.35) { player.correctCount += 1; player.score += 1; } } player.progress = TOTAL_QUESTIONS; } }
  #finishRound(room) { if (room.phase !== 'question') return; if (room.round === ROUND_DURATIONS.length) { room.phase = 'results'; room.deadline = null; } else { room.phase = 'transition'; room.deadline = this.now() + TRANSITION_DURATION_MS; } }
  #allFinished(room) { return room.players.every((player) => player.progress >= TOTAL_QUESTIONS); }
  #shuffle(items) { for (let index = items.length - 1; index > 0; index -= 1) { const swap = Math.floor(this.random() * (index + 1)); [items[index], items[swap]] = [items[swap], items[index]]; } return items.map((question, index) => ({ ...question, id: `question-${index}-${randomUUID()}` })); }
  #room(code) { const room = this.rooms.get(String(code).trim().toUpperCase()); if (!room) fail('Room not found.'); return room; }
  #player(room, id) { const player = room.players.find((candidate) => candidate.id === id); if (!player) fail('Player not found.'); return player; }
  #host(room, id) { this.#player(room, id); if (room.hostId !== id) fail('Only the host can do that.'); }
  #code() { let code; do { code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)]).join(''); } while (this.rooms.has(code)); return code; }
}
