// Prints why an iPhone build failed, for a public log: only the lines about errors, without
// addresses, names of the Apple team, signing numbers or keys.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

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

const [log, folder] = process.argv.slice(2)
const matching = (file, words) =>
  readFileSync(file, 'utf8').split('\n').filter((line) => words.test(line)).slice(-60)
const found = matching(log, /error|fail|not |invalid|missing|unable/i)
// Expo names no reason when Xcode stops. Xcode's own log, in the folder of the build, has it.
if (folder && existsSync(folder)) {
  for (const file of readdirSync(folder, { recursive: true }).filter((f) => /^logs\/.*\.log$/.test(f)))
    found.push('Xcode:', ...matching(join(folder, file), /\berror: |FAILED|fatal|no space left|timed out/i))
}
console.log(found.map((line) => clean(line).slice(0, 300)).join('\n') || 'No reason was given.')
