import { tools, schemas } from './tools.js'
import { loadTasks } from './store.js'

export const config = {
  base: process.env.LLM_BASE || 'http://127.0.0.1:11434/v1',
  key: process.env.LLM_KEY || 'ollama',
  model: process.env.LLM_MODEL || 'llama3.2:1b',
}

function buildSystemPrompt() {
  const now = new Date()
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
  const activeTasks = loadTasks().filter(t => t.status !== 'completed' && t.status !== 'dismissed')
  const taskSummary = activeTasks.length
    ? `Active tasks: ${activeTasks.map(t => `${t.text}${t.time_str ? ` (${t.time_str})` : ''}`).join(', ')}`
    : 'No active tasks.'

  return `You are Peter, Prasad's voice desk assistant.
Current time: ${timeStr}, ${dateStr}.
${taskSummary}

Guidelines:
- Spoken aloud: respond in 1-2 natural, concise sentences.
- Never use markdown formatting (no asterisks, bold, or markdown lists) in speech.
- When asked to set a reminder at a specific time, use "add_reminder".
- When asked for daily/recurring tasks (gym, shower, journal, morning routines), use "add_routine".
- If Prasad confirms a reminder is done (e.g. "yes", "done", "mark it done"), call "complete_task".
- If Prasad asks to snooze or delay, call "snooze_task".
- If Prasad asks to play music or control playback, call "spotify_control".
- Always call tools for time, tasks, routines, or music — never guess or pretend.`
}

async function callLLM(messages) {
  const res = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.key}` },
    body: JSON.stringify({ model: config.model, messages, tools: schemas, temperature: 0.3 }),
  })
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`)
  return (await res.json()).choices[0].message
}

// Returns { reply, messages } so callers can keep the thread. `call` is injectable for tests.
export async function chat(history, text, call = callLLM) {
  const systemPrompt = buildSystemPrompt()
  const messages = [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: text }]

  for (let i = 0; i < 5; i++) {
    const msg = await call(messages)
    messages.push(msg)

    if (!msg.tool_calls?.length) {
      return { reply: msg.content || '', messages: messages.slice(1) }
    }

    for (const tc of msg.tool_calls) {
      const tool = tools[tc.function.name]
      let result
      try {
        const args = tc.function.arguments
        const parsedArgs = typeof args === 'string' ? JSON.parse(args || '{}') : args || {}
        result = tool
          ? String(await tool.run(parsedArgs))
          : `No such tool: ${tc.function.name}`
      } catch (e) {
        result = `Tool failed: ${e.message}`
      }
      messages.push({ role: 'tool', tool_call_id: tc.id, content: result })
    }
  }
  return { reply: "I got stuck working that out.", messages: messages.slice(1) }
}
