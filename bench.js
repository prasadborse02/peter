// Run this ON THE PHONE before building anything else on top:  node bench.js
// Tells you whether a local LLM on an A30 is a voice assistant or a slideshow.
import { chat, config } from './server/brain.js'

const PROMPTS = [
  'Say hello in one short sentence.',
  'What time is it?',
  'Remind me to water the plants tonight.',
]

console.log(`endpoint ${config.base}  model ${config.model}\n`)

for (const p of PROMPTS) {
  const t = Date.now()
  try {
    const { reply } = await chat([], p)
    const secs = (Date.now() - t) / 1000
    const words = reply.trim().split(/\s+/).length
    console.log(`${secs.toFixed(1)}s  ~${(words / secs).toFixed(1)} w/s  "${p}"\n   → ${reply}\n`)
  } catch (e) {
    console.log(`FAILED  "${p}"\n   → ${e.message}\n`)
  }
}

console.log(`Rule of thumb: over ~3s to first word and voice stops feeling like a conversation.`)
