import { AVATAR_IDS } from './avatar-ids.js';
import { answerIsSubmitting, secondsRemaining, serverTimeOffset } from './rapid-client-state.js';

const socket = io();
const app = document.querySelector('#app');
let me = null;
let room = null;
let timer;
let serverOffset = 0;
let lastRemaining = null;
let submittedQuestionId = null;
const setup = { name: '', code: '', avatar: 1, wreath: 'none', pin: 'none' };

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
const avatarPath = (number) => `/public/avatars/${String(number).padStart(2, '0')}.png`;
const wreath = (player) => player.wreath ?? 'none';
const pin = (player) => player.pin ?? 'none';
const portrait = (player, className = 'portrait') => {
  const frame = wreath(player); const badge = pin(player);
  return `<span class="${className} wreath wreath-${frame} pin-${badge}" aria-hidden="true"><img src="${avatarPath(player.avatar)}" alt=""><i class="wreath-decoration"></i><b class="festive-pin"></b></span>`;
};
const emit = (event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));
const formError = (message) => { const node = document.querySelector('.error'); if (node) node.textContent = message; };
const option = (kind, value, label) => `<button type="button" class="dress-option ${setup[kind] === value ? 'selected' : ''}" data-${kind}="${value}" aria-pressed="${setup[kind] === value}">${label}</button>`;

function landing() {
  clearInterval(timer); timer = null; lastRemaining = null; room = null; me = null; submittedQuestionId = null;
  const preview = { avatar: setup.avatar, wreath: setup.wreath, pin: setup.pin };
  app.innerHTML = `<section class="hero"><p class="eyebrow">LIVE HOLIDAY TRIVIA</p><h1>WORKSHOP<br><em>WIPEOUT</em></h1><p class="lead">Three shared trivia sprints: 60, 45, then 30 seconds. Answer 15 fresh workshop questions each round. Dress sharp. Move faster.</p><div class="panel setup"><div class="dress-preview">${portrait(preview, 'portrait preview-portrait')}<div><strong>Pick yourself from the lineup below.</strong><span>Your wreath and festive pin travel with you to every board.</span></div></div><label>Your elf name <input id="name" maxlength="24" value="${esc(setup.name)}" placeholder="e.g. Holly Jolly" autocomplete="nickname"></label><p class="label">Choose your portrait</p><div class="avatars">${AVATAR_IDS.map((avatar) => `<button class="avatar ${setup.avatar === avatar ? 'selected' : ''}" data-avatar="${avatar}" aria-label="Choose avatar ${avatar}">${portrait({ avatar, wreath: 'none' })}</button>`).join('')}</div><div class="wreath-picker"><p class="label">Choose a portrait wreath</p><div class="dress-options">${option('wreath', 'none', 'None')}${option('wreath', 'holly', 'Green leaves')}${option('wreath', 'stars', 'Gold stars')}${option('wreath', 'berries', 'Red berries')}</div></div><div class="pin-picker"><p class="label">Choose a festive pin</p><div class="dress-options">${option('pin', 'none', 'None')}${option('pin', 'bell', 'Jingle bell')}${option('pin', 'candy', 'Candy cane')}${option('pin', 'gift', 'Gift bow')}${option('pin', 'snowflake', 'Snowflake')}</div></div><p class="error" role="alert"></p><div class="actions"><button class="primary" data-action="solo">Play solo <small>vs bots</small></button><button class="secondary" data-action="host">Host a room</button></div><div class="join"><input id="code" maxlength="4" value="${esc(setup.code)}" placeholder="ROOM CODE" aria-label="Room code"><button data-action="join">Join room</button></div></div><p class="footnote">Up to 16 players · 3 rounds · 45 fresh questions · 60 / 45 / 30 seconds</p></section>`;
}

function leaderboard(final = false) {
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  const highScore = sorted[0]?.score;
  const winnerCount = sorted.filter((player) => player.score === highScore).length;
  return `<aside class="leaderboard ${final ? 'final-leaderboard' : ''}"><div class="board-title"><span>${final ? (winnerCount > 1 ? 'CO-WINNERS • FINAL BOARD' : 'FINAL WORKSHOP BOARD') : 'WORKSHOP BOARD'}</span><b>${final ? '❄' : (room.totalQuestions ? `${room.answeredCount ?? 0}/${room.totalQuestions}` : `Q${room.round || 1}`)}</b></div>${sorted.map((player, index) => `<div class="player ${player.id === me.playerId ? 'me' : ''} ${final && player.score === highScore ? 'winner' : ''}"><span class="rank">${final && player.score === highScore ? '❄' : index + 1}</span>${portrait(player)}<span class="player-name">${esc(player.name)}${player.bot ? ' <i>BOT</i>' : ''}</span><strong>${Number(player.score || 0).toLocaleString()}</strong></div>`).join('')}</aside>`;
}

function sprintMeter() {
  const total = room.totalQuestions ?? 15;
  const answered = room.answeredCount ?? Math.max(0, (room.question?.index ?? room.round ?? 1) - 1);
  return `<div class="sprint-meter"><div><span>SPRINT PROGRESS</span><b>${Math.min(answered, total)} / ${total}</b></div><i><em style="width:${Math.min(100, (answered / total) * 100)}%"></em></i></div>`;
}

function game() {
  const isHost = room.hostId === me.playerId;
  const secs = secondsRemaining(room.deadline, serverOffset);
  const question = room.question;
  let content = '';
  if (room.phase === 'lobby') content = `<div class="waiting"><p class="eyebrow">ROOM ${esc(room.code)}</p><h2>Gather the elves.</h2><p>Share this code. When the host starts, everyone gets three fast rounds: 60, 45, then 30 seconds.</p><div class="room-code">${esc(room.code)}</div>${isHost ? '<button class="primary" data-action="start">Start the sprint</button>' : '<p class="pulse">Waiting for the host…</p>'}</div>`;
  if (room.phase === 'transition') content = `<div class="waiting"><p class="eyebrow">ROUND ${room.round} COMPLETE</p><h2>Fresh questions incoming.</h2><p>Round ${room.round + 1} of ${room.totalRounds} starts in ${secs} seconds. Scores carry forward to the final board.</p><div class="timer"><span>${secs}</span><small>SECONDS TO NEXT ROUND</small></div></div>`;
  if (room.phase === 'question') {
    if (!question) content = `<div class="waiting"><p class="eyebrow">SPRINT IN PROGRESS</p><h2>You’re all caught up.</h2><p>Answers are being counted. The next question will appear here as soon as it’s ready.</p><div class="waiting-dots"><i></i><i></i><i></i></div>${sprintMeter()}</div>`;
    else {
      const questionId = question.id ?? question.index ?? room.round;
      const locked = answerIsSubmitting(submittedQuestionId, question);
      const index = Number.isInteger(question.index) ? question.index + 1 : room.round;
      content = `<div class="question"><div class="sprint-top"><div class="timer ${secs <= 5 ? 'urgent' : ''}"><span>${secs}</span><small>SECONDS LEFT</small></div>${sprintMeter()}</div><p class="eyebrow">ROUND ${room.round} OF ${room.totalRounds} · QUESTION ${index} · GO, GO, GO</p><h2>${esc(question.prompt)}</h2><div class="answers">${question.options.map((answer, answerIndex) => `<button data-answer="${esc(answer)}" data-question-id="${esc(questionId)}" ${locked ? 'disabled' : ''}><b>${'ABCD'[answerIndex]}</b><span>${esc(answer)}</span></button>`).join('')}</div>${locked ? '<p class="submitted">Answer locked in. Keep your eyes on the workshop board!</p>' : ''}</div>`;
    }
  }
  if (room.phase === 'results') {
    const totalScore = room.players.find((player) => player.id === me.playerId)?.score ?? 0;
    const winners = room.players.filter((player) => player.score === Math.max(...room.players.map((player) => player.score)));
    const winnerMessage = winners.length > 1 ? `${winners.length} co-winners share the snowflake crown.` : `${esc(winners[0]?.name)} takes the snowflake crown.`;
    content = `<div class="results"><div class="snowfall" aria-hidden="true"><i>❄</i><i>✦</i><i>❄</i><i>✦</i><i>❄</i><i>✦</i></div><p class="eyebrow">ALL 3 ROUNDS COMPLETE</p><h2>Snow much fun!</h2><div class="correct">❄ ${esc(winnerMessage)}</div><p>You finished with <strong>${Number(totalScore).toLocaleString()} total points</strong> across all three rounds.</p>${leaderboard(true)}${isHost ? '<button class="primary replay" data-action="replay">Play all 3 rounds again</button>' : '<p class="pulse">Waiting for the host to start another sprint…</p>'}</div>`;
  }
  const complete = room.phase === 'results';
  app.innerHTML = `<header><a class="brand" href="/">WORKSHOP <em>WIPEOUT</em></a><span class="room">ROOM <b>${esc(room.code)}</b></span></header><section class="game-shell ${complete ? 'final-shell' : ''}"><div class="stage">${content}</div>${complete ? '' : leaderboard()}</section>`;
  if (['question', 'transition'].includes(room.phase) && room.deadline && !timer) {
    timer = window.setInterval(refreshCountdown, 250);
  } else if (!['question', 'transition'].includes(room.phase) && timer) {
    clearInterval(timer); timer = null; lastRemaining = null;
  }
}
function refreshCountdown() {
  if (!room?.deadline || !['question', 'transition'].includes(room.phase)) return;
  const remaining = secondsRemaining(room.deadline, serverOffset);
  const reachedZero = lastRemaining !== 0 && remaining === 0;
  lastRemaining = remaining;
  const timerNode = document.querySelector('.timer');
  if (timerNode) {
    timerNode.classList.toggle('urgent', remaining <= 5);
    timerNode.querySelector('span').textContent = remaining;
  }
  if (reachedZero) {
    emit('game:state', { code: room.code }).then((response) => {
      if (response.ok) { room = response.room; updateServerOffset(room); render(); }
    });
  }
}

function updateServerOffset(nextRoom) {
  const offset = serverTimeOffset(nextRoom);
  if (offset !== null) serverOffset = offset;
}

function render() { room ? game() : landing(); }
function saveSetup() { setup.name = document.querySelector('#name')?.value ?? setup.name; setup.code = document.querySelector('#code')?.value ?? setup.code; }

app.addEventListener('input', (event) => { if (event.target.id === 'name') setup.name = event.target.value; if (event.target.id === 'code') setup.code = event.target.value; });
app.addEventListener('click', async (event) => {
  const button = event.target.closest('button'); if (!button) return;
  saveSetup();
  if (button.dataset.avatar) { setup.avatar = Number(button.dataset.avatar); landing(); return; }
  if (button.dataset.wreath) { setup.wreath = button.dataset.wreath; landing(); return; }
  if (button.dataset.pin) { setup.pin = button.dataset.pin; landing(); return; }
  const action = button.dataset.action;
  if (action) {
    const payload = { name: setup.name, avatar: setup.avatar, wreath: setup.wreath, pin: setup.pin, bots: 6 };
    const eventName = action === 'solo' ? 'room:solo' : action === 'host' ? 'room:create' : action === 'join' ? 'room:join' : action === 'replay' ? 'game:replay' : 'game:start';
    if (action === 'join') payload.code = setup.code;
    const response = await emit(eventName, ['start', 'replay'].includes(action) ? { code: room.code } : payload);
    if (!response.ok) { formError(response.error); return; }
    if (response.playerId) { me = response; room = response.room; updateServerOffset(room); lastRemaining = null; }
    render(); return;
  }
  if (button.dataset.answer && room?.question) {
    const questionId = room.question.id ?? room.question.index ?? room.round;
    if (submittedQuestionId === questionId) return;
    submittedQuestionId = questionId;
    render();
    const response = await emit('answer:submit', { code: room.code, answer: button.dataset.answer, questionId });
    if (!response.ok) { submittedQuestionId = null; alert(response.error); render(); }
  }
});
socket.on('room:update', (state) => { if (room && state.code === room.code) { room = { ...room, ...state }; updateServerOffset(room); render(); } });
socket.on('game:private', (state) => { if (room?.question?.id !== state.question?.id) submittedQuestionId = null; room = state; updateServerOffset(room); lastRemaining = null; render(); });
landing();
