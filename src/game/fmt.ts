/** m:ss.s */
export function fmtTime(sec: number): string {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`
}

/** m:ss.mmm for lap times */
export function fmtLap(sec: number): string {
  if (!(sec > 0)) return '-:--.---'
  const m = Math.floor(sec / 60)
  const r = sec - m * 60
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(3)}`
}
