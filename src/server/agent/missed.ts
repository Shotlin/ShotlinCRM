type Call = { direction: string; answeredAt: Date | null };

// Unanswered rings from us since the last connected call, newest first. Meta removes calling
// permission after four in a row, so the system stops itself at three.
export const MISSED_LIMIT = 3;
export function missedStreak(newestFirst: Call[]) {
  let missed = 0;
  for (const call of newestFirst) {
    if (call.answeredAt) break;
    if (call.direction === 'outbound') missed += 1;
  }
  return missed;
}
