import { describe, expect, it } from 'vitest';
import { GameService } from '../src/game-service.js';
import { RAPID_QUESTIONS } from '../src/rapid-questions.js';

describe('GameService rapid sprint', () => {
  it('persists validated wreath and festive pin choices in public player state', () => {
    const game = new GameService({ random: () => 0 });
    const host = game.createRoom('Host', 1, 'stars', 'bell');
    const guest = game.joinRoom(host.code, 'Guest', 2, 'berries', 'gift');
    const players = game.getPublicRoom(host.code).players;
    expect(players.find((player) => player.id === host.playerId).wreath).toBe('stars');
    expect(players.find((player) => player.id === guest.playerId).wreath).toBe('berries');
    expect(players.find((player) => player.id === host.playerId).pin).toBe('bell');
    expect(players.find((player) => player.id === guest.playerId).pin).toBe('gift');
    expect(() => game.joinRoom(host.code, 'Nope', 3, 'tinsel')).toThrow(/wreath/i);
    expect(() => game.joinRoom(host.code, 'Nope', 3, 'none', 'tinsel')).toThrow(/festive pin/i);
  });

  it('accepts the contiguous sixteen-avatar lineup and assigns bots within it', () => {
    const game = new GameService({ random: () => 0 });
    const host = game.createRoom('Host', 16);
    expect(game.getPublicRoom(host.code).players[0].avatar).toBe(16);
    expect(game.joinRoom(host.code, 'Eleven', 11).room.players.at(-1).avatar).toBe(11);
    expect(() => game.joinRoom(host.code, 'Nope', 17)).toThrow(/avatar/i);

    const solo = new GameService({ random: () => 0 }).createSolo('Solo', 15, 16);
    const bots = solo.room.players.filter((player) => player.bot);
    expect(bots).toHaveLength(15);
    expect(new Set(bots.map((player) => player.avatar))).toEqual(new Set(Array.from({ length: 15 }, (_, index) => index + 1)));
  });

  it('gives each player the same hidden shuffled set and advances them independently', () => {
    let time = 1000;
    const game = new GameService({ now: () => time, random: () => 0 });
    const host = game.createRoom('Host', 1);
    const guest = game.joinRoom(host.code, 'Guest', 2);
    game.startGame(host.code, host.playerId);

    const hostQuestion = game.getPrivateState(host.code, host.playerId).question;
    const guestQuestion = game.getPrivateState(host.code, guest.playerId).question;
    expect(hostQuestion).toMatchObject({ id: expect.any(String), index: 0 });
    expect(hostQuestion.id).toBe(guestQuestion.id);
    expect(hostQuestion).not.toHaveProperty('correctIndex');
    expect(game.getPublicRoom(host.code)).toMatchObject({ totalQuestions: 15, serverTime: time });
    expect(game.getPublicRoom(host.code)).not.toHaveProperty('answered');

    game.answer(host.code, host.playerId, hostQuestion.options[0], hostQuestion.id);
    const afterHostAnswer = game.getPrivateState(host.code, host.playerId);
    expect(afterHostAnswer.answeredCount).toBe(1);
    expect(afterHostAnswer.question.index).toBe(1);
    expect(game.getPrivateState(host.code, guest.playerId).question.index).toBe(0);
    expect(() => game.answer(host.code, host.playerId, hostQuestion.options[0], hostQuestion.id)).toThrow(/current question/i);
  });

  it('advances bots through the shared sprint without exposing their future questions', () => {
    const game = new GameService({ random: () => 0 });
    const solo = game.createSolo('Solo', 2, 1);
    const state = game.getPrivateState(solo.code, solo.playerId);
    expect(state.phase).toBe('question');
    expect(state.question).toMatchObject({ index: 0 });
    expect(state.players.filter((player) => player.bot)).toHaveLength(2);
    expect(state.players.filter((player) => player.bot).every((player) => player.score >= 0 && player.score <= 15)).toBe(true);
  });

  it('runs three fresh server-timed rounds at 60, 45, and 30 seconds before final combined results', () => {
    let time = 1000;
    const game = new GameService({ now: () => time, random: () => 0 });
    const host = game.createRoom('Host', 1);
    game.startGame(host.code, host.playerId);
    const seenPrompts = new Set();

    for (const duration of [60_000, 45_000, 30_000]) {
      const initial = game.getPublicRoom(host.code);
      expect(initial).toMatchObject({ phase: 'question', round: seenPrompts.size / 15 + 1, roundDuration: duration });
      expect(initial.deadline - time).toBe(duration);
      for (let index = 0; index < 15; index += 1) {
        const state = game.getPrivateState(host.code, host.playerId);
        expect(seenPrompts.has(state.question.prompt)).toBe(false);
        seenPrompts.add(state.question.prompt);
        const source = RAPID_QUESTIONS.find((item) => item.prompt === state.question.prompt);
        game.answer(host.code, host.playerId, state.question.options[source.correctIndex], state.question.id);
      }
      if (duration !== 30_000) {
        expect(game.getPublicRoom(host.code).phase).toBe('transition');
        time += 3_000;
        game.advanceRound(host.code);
      }
    }
    const result = game.getPrivateState(host.code, host.playerId);
    expect(result.phase).toBe('results');
    expect(result.correctCount).toBe(45);
    expect(result.players.find((player) => player.id === host.playerId).score).toBe(45);
    expect(seenPrompts).toHaveLength(45);
  });

  it('restarts a completed match with zeroed cumulative scores and a fresh first round', () => {
    let time = 1000;
    const game = new GameService({ now: () => time, random: () => 0 });
    const host = game.createRoom('Host', 1);
    game.startGame(host.code, host.playerId);

    for (const duration of [60_000, 45_000, 30_000]) {
      for (let index = 0; index < 15; index += 1) {
        const state = game.getPrivateState(host.code, host.playerId);
        const source = RAPID_QUESTIONS.find((item) => item.prompt === state.question.prompt);
        game.answer(host.code, host.playerId, state.question.options[source.correctIndex], state.question.id);
      }
      if (duration !== 30_000) { time += 3_000; game.advanceRound(host.code); }
    }
    expect(game.getPublicRoom(host.code).phase).toBe('results');
    expect(game.getPublicRoom(host.code).players[0].score).toBe(45);

    game.replay(host.code, host.playerId);
    const replay = game.getPrivateState(host.code, host.playerId);
    expect(replay).toMatchObject({ phase: 'question', round: 1, answeredCount: 0 });
    expect(replay.players[0].score).toBe(0);
    expect(replay.question).toMatchObject({ index: 0 });
  });

  it('uses a strict 60-second first-round deadline and scores one point per correct answer', () => {
    let time = 1000;
    const game = new GameService({ now: () => time, random: () => 0 });
    const host = game.createRoom('Host', 1);
    game.startGame(host.code, host.playerId);
    const deadline = game.getPublicRoom(host.code).deadline;
    expect(deadline - time).toBe(60000);

    for (let index = 0; index < 15; index += 1) {
      const state = game.getPrivateState(host.code, host.playerId);
      const source = RAPID_QUESTIONS.find((item) => item.prompt === state.question.prompt);
      game.answer(host.code, host.playerId, state.question.options[source.correctIndex], state.question.id);
    }
    const result = game.getPrivateState(host.code, host.playerId);
    expect(result.phase).toBe('transition');
    expect(result.question).toBeNull();
    expect(result.players.find((player) => player.id === host.playerId).score).toBe(15);

    const timed = new GameService({ now: () => time, random: () => 0 });
    const player = timed.createRoom('Timed', 1);
    timed.startGame(player.code, player.playerId);
    time += 60000;
    expect(() => timed.answer(player.code, player.playerId, 'anything', 'question-0')).toThrow(/time is up/i);
    expect(timed.getPublicRoom(player.code).phase).toBe('transition');
  });
});
