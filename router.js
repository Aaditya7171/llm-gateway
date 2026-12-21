const capableThreshold = 3
const debugging = /\b(debug|debugging|troubleshoot|troubleshooting|optimi[sz](e|ing|ation)|fix (this |the )?(bug|error))\b/i
const reasoning = /\b(architecture|architectural|system design|trade[- ]?offs?|step[- ]by[- ]step|complex reasoning)\b/i
const taskVerbs = new Set([
  'analyse', 'analyze', 'compare', 'debug', 'design', 'explain', 'fix', 'implement',
  'optimise', 'optimize', 'rewrite', 'summarise', 'summarize', 'test', 'translate', 'write'
])

function hasMultipleTasks(instructions) {
  const listItems = instructions.match(/^[ \t]*(?:\d+[.)]|[-*])[ \t]+\S/gm)
  if (listItems?.length >= 2) return true
  for (const match of instructions.toLowerCase().matchAll(/\b(?:then|and|also)\s+([a-z]+)\b/g)) {
    if (taskVerbs.has(match[1])) return true
  }
  return false
}

export function routeMessage(message) {
  const reasons = []
  let score = 0
  const instructions = message.replace(/(```|~~~)([\s\S]*?)\1/g, (block, fence, code) => {
    return code.trim() ? ' ' : block
  })

  if (message.length > 1000) {
    score += 1
    reasons.push('Long message')
  }
  if (instructions !== message) {
    score += 2
    reasons.push('Fenced code')
  }
  if (debugging.test(instructions)) {
    score += 2
    reasons.push('Debugging or optimization')
  }
  if (reasoning.test(instructions)) {
    score += 2
    reasons.push('Architecture or reasoning')
  }
  if (hasMultipleTasks(instructions)) {
    score += 1
    reasons.push('Multiple tasks')
  }

  return {
    tier: score >= capableThreshold ? 'capable' : 'economy',
    score,
    reason: reasons.join(', ') || 'No complexity signals'
  }
}
