import type { DiffLine } from './types.js';

/**
 * Computes a clean line-by-line LCS diff between two multi-line strings.
 */
export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = (beforeText || '').split('\n');
  const b = (afterText || '').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard against extreme pathological line counts by falling back to chunk diff
  if (m * n > 200_000) {
    return [
      ...a.map((text): DiffLine => ({ type: 'removed', text })),
      ...b.map((text): DiffLine => ({ type: 'added', text })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'removed', text: a[i] });
      i += 1;
    } else {
      lines.push({ type: 'added', text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    lines.push({ type: 'removed', text: a[i] });
    i += 1;
  }
  while (j < n) {
    lines.push({ type: 'added', text: b[j] });
    j += 1;
  }

  return lines;
}
