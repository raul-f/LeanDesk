// Keep unrecognized output intact, including pretty-printed multiline terms.
export function splitGoal(text: string) {
  const match = text.match(/^([\s\S]*?)(?:^|\n)⊢ ([\s\S]*)$/)
  if (!match || match[1].includes('⊢'))
    return { branch: '', ctx: text, target: null }
  const [, local, target] = match
  const label = local.match(/^(case [^\n]+)(?:\n|$)/)
  return {
    branch: label?.[1] ?? '',
    ctx: label ? local.slice(label[0].length) : local,
    target,
  }
}
