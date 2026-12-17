// History arrives newest first. Keep every browser draft, one saved copy per
// five minutes of editing, and the oldest retained version as a way back.
export function checkpoints<T extends { time: number; draft?: unknown }>(
  items: T[],
) {
  let last = Infinity
  return items.filter((item, i) => {
    if (item.draft) return true
    if (last - item.time < 300_000 && i !== items.length - 1) return false
    last = item.time
    return true
  })
}
