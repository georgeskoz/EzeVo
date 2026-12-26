// Prints why an iPhone build failed, for a public log: only the lines about errors, without
// addresses, names of the Apple team, signing numbers or keys.
import { readFileSync } from 'node:fs'

const SECRET = [
  /[^\s"'<>]+@[^\s"'<>]+\.\w+/g, // emails
  /https?:\/\/\S+/g,
  /"[^"]*(?:Apple Distribution|iPhone Distribution)[^"]*"/g,
  /(?:Apple|iPhone) (?:Distribution|Development):.*/g,
  /\b(?=[A-Z0-9]*\d)[A-Z0-9]{10}\b/g, // Apple's team and key numbers
  /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi,
  /\b[\w+/=-]{32,}\b/g,
  /\b(?:[A-Z][\w.&-]* )+Inc\.?/g,
]
const clean = (line) => SECRET.reduce((text, secret) => text.replace(secret, '(hidden)'), line)

const lines = readFileSync(process.argv[2], 'utf8').split('\n')
const found = lines.filter((line) => /error|fail|not |invalid|missing|unable/i.test(line)).slice(-60)
console.log(found.map((line) => clean(line).slice(0, 300)).join('\n') || 'No reason was given.')
