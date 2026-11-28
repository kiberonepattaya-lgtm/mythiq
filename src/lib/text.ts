export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|a|an|of|to)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function distance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = tmp
    }
  }
  return dp[n]
}

/** Accepts exact matches plus small typos for longer answers. */
export function matchesAnswer(guess: string, answers: string[]): boolean {
  const g = normalize(guess)
  if (g.length < 2) return false
  return answers.some((a) => {
    const n = normalize(a)
    if (!n) return false
    if (g === n) return true
    const tolerance = n.length >= 9 ? 2 : n.length >= 5 ? 1 : 0
    return tolerance > 0 && distance(g, n) <= tolerance
  })
}
