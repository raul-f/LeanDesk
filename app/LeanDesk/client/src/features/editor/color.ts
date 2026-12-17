// Production CSS can shorten #ffffff to #fff. Monaco expects six or eight digits.
export function editorColor(value: string) {
  const color = value.trim()
  if (/^#(?:[\da-f]{3}|[\da-f]{4})$/i.test(color))
    return '#' + Array.from(color.slice(1), (digit) => digit + digit).join('')
  return color
}
