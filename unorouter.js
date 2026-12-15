//@name unorouter
//@display-name UnoRouter
//@api 3.0
//@version 1.0.0
//@update-url https://raw.githubusercontent.com/unorouter/risu-unorouter-plugin/main/unorouter.js
//@arg api_key string Your UnoRouter API key (starts with sk-)
//@arg models string Models to list. Empty or "free" lists free-auto and every free model, "all" lists every chat model, or a comma separated list of model ids
//@arg disable_streaming int Set to 1 to wait for the full reply instead of streaming
//@link https://unorouter.com UnoRouter
//@link https://unorouter.com/models Model list

const BASE_URL = 'https://api.unorouter.com/v1'

const FALLBACK_MODELS = [
    'free-auto',
    'gemini-3.6-flash:free',
    'gpt-6:free',
    'k2-horizon:free',
    'mercury-3:free',
    'claude-sonnet-5-5',
    'kimi-k3',
]

const LLM_FLAGS = { hasFullSystemPrompt: 6, hasStreaming: 8 }

async function fetchChatModelIds() {
    try {
        const res = await Risuai.nativeFetch(`${BASE_URL}/models`, { method: 'GET' })
        if (!res.ok) return null
        const data = await res.json()
        return data.data
            .filter((m) => {
                const types = m.supported_endpoint_types ?? []
                return types.includes('openai') && !types.includes('embedding') && !types.includes('image-generation')
            })
            .map((m) => m.id)
            .sort()
    } catch {
        return null
    }
}

async function resolveModelIds() {
    const setting = String((await Risuai.getArgument('models')) ?? '').trim()
    const mode = setting.toLowerCase()
    if (mode && mode !== 'free' && mode !== 'all') {
        return setting.split(',').map((s) => s.trim()).filter(Boolean)
    }
    const ids = await fetchChatModelIds()
    if (!ids) return FALLBACK_MODELS
    const picked = mode === 'all' ? ids : ids.filter((id) => id.endsWith(':free'))
    return ['free-auto', ...picked.filter((id) => id !== 'free-auto')]
}

function toMessages(chat) {
    return chat
        .filter((m) => m.content !== '')
        .map((m) => ({
            role: m.role === 'function' ? 'user' : m.role,
            content: m.content,
            ...(m.name ? { name: m.name } : {}),
        }))
}

function errorText(status, body) {
    try {
        const parsed = JSON.parse(body)
        const message = parsed.error?.message ?? parsed.message
        if (message) return `UnoRouter error ${status}: ${message}`
    } catch {}
    return `UnoRouter error ${status}: ${body.slice(0, 500)}`
}

// Reasoning arrives before the answer, Risu folds text inside <Thoughts> into a collapsible block.
function sseToTextStream(body) {
    const reader = body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    let thinking = false
    return new ReadableStream({
        async pull(controller) {
            while (true) {
                const { value, done } = await reader.read()
                if (done) {
                    if (thinking) controller.enqueue('\n</Thoughts>\n')
                    controller.close()
                    return
                }
                buffer += value
                const lines = buffer.split('\n')
                buffer = lines.pop()
                let out = ''
                for (const line of lines) {
                    if (!line.startsWith('data:')) continue
                    const payload = line.slice(5).trim()
                    if (!payload || payload === '[DONE]') continue
                    let chunk
                    try {
                        chunk = JSON.parse(payload)
                    } catch {
                        continue
                    }
                    if (chunk.error) {
                        out += `\nUnoRouter error: ${chunk.error.message ?? JSON.stringify(chunk.error)}`
                        continue
                    }
                    const delta = chunk.choices?.[0]?.delta ?? {}
                    const reasoning = delta.reasoning_content ?? delta.reasoning
                    if (reasoning) {
                        if (!thinking) {
                            out += '<Thoughts>\n'
                            thinking = true
                        }
                        out += reasoning
                    }
                    if (delta.content) {
                        if (thinking) {
                            out += '\n</Thoughts>\n'
                            thinking = false
                        }
                        out += delta.content
                    }
                }
                if (out) {
                    controller.enqueue(out)
                    return
                }
            }
        },
        cancel(reason) {
            return reader.cancel(reason)
        },
    })
}

async function complete(model, args, abortSignal) {
    const apiKey = String((await Risuai.getArgument('api_key')) ?? '').trim()
    if (!apiKey) {
        return { success: false, content: 'UnoRouter: set your API key in the plugin settings (Settings, Plugins, UnoRouter).' }
    }
    const stream = Number(await Risuai.getArgument('disable_streaming')) !== 1

    const body = { model, messages: toMessages(args.prompt_chat), stream }
    for (const key of ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'max_tokens']) {
        if (typeof args[key] === 'number') body[key] = args[key]
    }

    const res = await Risuai.nativeFetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'X-Title': 'RisuAI',
        },
        body: JSON.stringify(body),
        signal: abortSignal,
    })

    if (!res.ok) {
        return { success: false, content: errorText(res.status, await res.text()) }
    }
    if (stream && res.body) {
        return { success: true, content: sseToTextStream(res.body) }
    }

    const data = await res.json()
    const message = data.choices?.[0]?.message
    if (!message) {
        return { success: false, content: `UnoRouter: unexpected response ${JSON.stringify(data).slice(0, 500)}` }
    }
    const reasoning = message.reasoning_content ?? message.reasoning
    const content = message.content ?? ''
    return { success: true, content: reasoning ? `<Thoughts>\n${reasoning}\n</Thoughts>\n${content}` : content }
}

;(async () => {
    try {
        const ids = await resolveModelIds()
        for (const id of ids) {
            await Risuai.addProvider(`UnoRouter ${id}`, (args, abortSignal) => complete(id, args, abortSignal), {
                model: {
                    name: `UnoRouter: ${id}`,
                    shortName: id,
                    fullName: `UnoRouter ${id}`,
                    flags: [LLM_FLAGS.hasFullSystemPrompt, LLM_FLAGS.hasStreaming],
                    parameters: ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty'],
                },
            })
        }
        console.log(`UnoRouter: registered ${ids.length} models`)
    } catch (error) {
        console.log(`UnoRouter: failed to register models, ${error?.message ?? error}`)
    }
})()
