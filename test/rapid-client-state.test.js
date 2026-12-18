import { describe, expect, it } from 'vitest';
import { answerIsSubmitting, secondsRemaining, serverTimeOffset } from '../src/rapid-client-state.js';

describe('rapid client state', () => {
  it('locks only the question whose answer request is in flight', () => {
    expect(answerIsSubmitting('question-0', { id: 'question-0' })).toBe(true);
    expect(answerIsSubmitting('question-0', { id: 'question-1' })).toBe(false);
    expect(answerIsSubmitting('question-0', null)).toBe(false);
  });

  it('uses the received server clock to calculate remaining sprint time', () => {
    const offset = serverTimeOffset({ serverTime: 50_000 }, 49_700);
    expect(offset).toBe(300);
    expect(secondsRemaining(80_000, offset, 49_700)).toBe(30);
    expect(secondsRemaining(50_000, offset, 49_700)).toBe(0);
    expect(secondsRemaining(undefined, offset, 49_700)).toBe(0);
  });
});
