export function serverTimeOffset(state, receivedAt = Date.now()) {
  return Number.isFinite(state?.serverTime) ? state.serverTime - receivedAt : null;
}

export function secondsRemaining(deadline, offset = 0, now = Date.now()) {
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - (now + offset)) / 1000));
}

export function answerIsSubmitting(submittedQuestionId, question) {
  if (!question) return false;
  const questionId = question.id ?? question.index;
  return submittedQuestionId === questionId;
}
