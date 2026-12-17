// Inspect the source up to (but excluding) a candidate backslash. Unlike
// syntax highlighting, this must handle quotes that have not been closed yet.
// Only called for possible abbreviations. Offsets are Monaco's UTF-16 units.
export function inLiteral(prefix: string) {
  let depth = 0
  const raw = /r(#*)"/y
  const character = /'(?:\\(?:x[\da-fA-F]{2}|u[\da-fA-F]{4}|.)|[^'\\\n])'/uy
  for (let i = 0; i < prefix.length; ) {
    if (prefix.startsWith('/-', i)) {
      depth++
      i += 2
    } else if (depth) {
      if (prefix.startsWith('-/', i)) {
        depth--
        i += 2
      } else i++
    } else if (prefix.startsWith('--', i)) {
      const end = prefix.indexOf('\n', i)
      if (end < 0) return false
      i = end + 1
    } else if (prefix[i] === '«') {
      const end = prefix.indexOf('»', i + 1)
      if (end < 0) return false
      i = end + 1
    } else if (prefix[i] === '"') {
      i++
      while (i < prefix.length && prefix[i] !== '"') {
        i += prefix[i] === '\\' ? 2 : 1
      }
      if (i >= prefix.length) return true
      i++
    } else if (
      prefix[i] === 'r' &&
      !/[\p{L}\p{N}_']/u.test(prefix[i - 1] ?? '')
    ) {
      raw.lastIndex = i
      const opener = raw.exec(prefix)
      if (!opener) {
        i++
        continue
      }
      const close = '"' + opener[1]
      const end = prefix.indexOf(close, raw.lastIndex)
      if (end < 0) return true
      i = end + close.length
    } else if (
      prefix[i] === "'" &&
      !/[\p{L}\p{N}_']/u.test(prefix[i - 1] ?? '')
    ) {
      // A character escape starts immediately after the opening quote.
      // Skip completed literals, including the double quote character.
      if (i + 1 === prefix.length) return true
      character.lastIndex = i
      i = character.test(prefix) ? character.lastIndex : i + 1
    } else i++
  }
  return false
}
