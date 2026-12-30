// The database is in Sydney, so every question costs a trip there and back. Pages send the questions that do not need
// each other's answers together, and wait only where one answer decides the next question.

/** Sends a question now (a Supabase query is only sent when it is waited for) and gives its answer when asked. */
export function ask<T>(question: PromiseLike<T>): Promise<T> {
  const answer = Promise.resolve(question);
  // a page can leave early (not found, not allowed) without waiting for this one; whoever does wait still gets the error
  answer.catch(() => undefined);
  return answer;
}
