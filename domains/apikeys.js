/**
 * dsh-desk-kit · 多平台 API 密钥管理域（工作模式）
 *
 * 独立落盘到 $DSH_HOME/desk-kit/apikeys.json：
 *   - 平台名、备注、多条 Base URL（含协议规范与可选测活路径）、每条 Key 的名称/用途分类/
 *     绑定端点/allowAI 开关/脱敏尾号/最近测活结果存元信息，列表秒开且支持搜索；
 *   - 真实 API Key 明文复用 vault.key（AES-256-GCM）逐条加密存于 enc:{iv,tag,data}，
 *     绝不进入 data.json、snapshot() 或 localStorage；
 *   - 一键测活走 Node 后端零消耗 GET 只读探测（OpenAI / Anthropic / Gemini / 自定义路径）。
 */
import { readJson, stampOf, uid, writeJson } from '../store.js'

export const MAX_API_PROVIDERS = 500
export const MAX_ENDPOINTS_PER_PROVIDER = 20
export const MAX_KEYS_PER_PROVIDER = 50
export const MAX_HEADERS_PER_ENDPOINT = 10
export const MAX_FAVORITE_MODELS = 50
export const MAX_CUSTOM_MODELS = 100
const MAX_MODEL_PINGS = 40
const PROBE_TIMEOUT_MS = 10000
const QUOTA_TIMEOUT_MS = 4500
const PING_TIMEOUT_MS = 15000
const PROBE_CONCURRENCY = 4

export const API_PROTOCOLS = [
  { value: 'openai', label: 'OpenAI 兼容', hint: 'GET /models · Bearer' },
  { value: 'anthropic', label: 'Anthropic', hint: 'GET /v1/models · x-api-key' },
  { value: 'gemini', label: 'Gemini', hint: 'GET /v1beta/models · x-goog-api-key' },
  { value: 'image', label: '生图专用', hint: 'Bearer · 支持自定义探测路径' },
  { value: 'custom', label: '自定义', hint: 'Bearer · 可填自定义探测路径' },
]

export const API_CATEGORIES = ['大模型', '生图', '通用', '视频', '语音']

const PROTOCOL_LABELS = Object.fromEntries(API_PROTOCOLS.map((p) => [p.value, p.label]))
const VALID_PROTOCOLS = new Set(API_PROTOCOLS.map((p) => p.value))

export function maskApiKey(secret) {
  const s = String(secret || '').trim()
  if (s.length <= 4) return '••••'
  if (s.length < 10) return s.slice(0, 2) + '••••' + s.slice(-2)
  return s.slice(0, 4) + '••••' + s.slice(-4)
}

export function normalizeBaseUrl(raw) {
  let s = String(raw || '').trim()
  if (!s) throw new Error('Base URL 不能为空')
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s
  let u
  try { u = new URL(s) } catch { throw new Error('Base URL 格式不合法: ' + raw) }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Base URL 仅支持 http:// 或 https:// 协议')
  }
  return u.toString().replace(/\/+$/, '').slice(0, 600)
}

function normalizeProtocol(raw) {
  const v = String(raw || '').trim().toLowerCase()
  return VALID_PROTOCOLS.has(v) ? v : 'openai'
}

function normalizeCategory(raw) {
  const s = String(raw || '').trim().slice(0, 24)
  return s || '大模型'
}

function normalizeProbePath(raw) {
  const s = String(raw || '').trim().slice(0, 200)
  if (!s) return ''
  return s.startsWith('/') ? s : '/' + s
}

export function normalizeOptionalUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  return normalizeBaseUrl(s)
}

export function normalizeHeaders(raw) {
  const list = []
  const seen = new Set()
  const pushPair = (k, v) => {
    const key = String(k || '').trim().slice(0, 80)
    const val = String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400)
    if (!key || !val) return
    if (!/^[A-Za-z0-9-]+$/.test(key)) return
    const low = key.toLowerCase()
    if (seen.has(low)) return
    seen.add(low)
    list.push({ key, value: val })
  }
  if (typeof raw === 'string') {
    for (const line of raw.split(/\r?\n/)) {
      const idx = line.indexOf(':')
      if (idx <= 0) continue
      pushPair(line.slice(0, idx), line.slice(idx + 1))
      if (list.length >= MAX_HEADERS_PER_ENDPOINT) break
    }
    return list
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      pushPair(item.key || item.name, item.value)
      if (list.length >= MAX_HEADERS_PER_ENDPOINT) break
    }
    return list
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      pushPair(k, v)
      if (list.length >= MAX_HEADERS_PER_ENDPOINT) break
    }
  }
  return list
}

function headersToObject(headers) {
  const out = {}
  for (const h of normalizeHeaders(headers)) out[h.key] = h.value
  return out
}

function normalizeModelList(raw, max = 100) {
  const out = []
  const seen = new Set()
  for (const item of Array.isArray(raw) ? raw : []) {
    const clean = String(item || '').trim().slice(0, 140)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= max) break
  }
  return out
}

export function allModelsOfKey(k) {
  if (!k || typeof k !== 'object') return []
  const out = []
  const seen = new Set()
  const add = (arr) => {
    for (const m of Array.isArray(arr) ? arr : []) {
      const s = String(m || '').trim()
      if (!s || seen.has(s)) continue
      seen.add(s)
      out.push(s)
    }
  }
  add(k.favoriteModels)
  add(k.customModels)
  add(k.probe && k.probe.models)
  return out
}

function classifyModelKindServer(id) {
  const s = String(id || '').toLowerCase()
  if (/(image|imagen|flux|midjourney|mj-|dall-?e|sdxl|sd3|stable-diffusion|seedream|jimeng|ideogram|recraft|banana|kolors|cogview|wanx|qwen-image|hidream|kandinsky|playground)/.test(s)) return '生图'
  if (/(sora|veo|kling|runway|luma|pika|minimax-video|wan-?2|cogvideo|hailuo|video)/.test(s)) return '视频'
  if (/(whisper|tts|audio|speech|realtime|voice|transcribe|cosyvoice|sensevoice)/.test(s)) return '语音'
  if (/(embed|embedding|rerank|bge-|gte-|m3e|jina-embed)/.test(s)) return '嵌入'
  if (/(^o[134](?:-|$)|\/o[134](?:-|$)|reasoner|thinking|-r1(?:-|$)|qwq|deepseek-r)/.test(s)) return '推理'
  return '对话'
}

function inferProtocolFromUrl(url, line = '') {
  const hay = (String(url) + ' ' + String(line)).toLowerCase()
  if (/anthropic|claude/.test(hay)) return 'anthropic'
  if (/gemini|generativelanguage|v1beta|google/.test(hay)) return 'gemini'
  if (/imagen|midjourney|flux|seedream|jimeng|stability|ideogram|bfl|生图|画图/.test(hay)) return 'image'
  return 'openai'
}

function inferCategoryFromLine(line = '', secret = '') {
  const hay = String(line || '').toLowerCase()
  if (/生图|出图|画图|跑图|image|flux|mj|midjourney|banana|seedream|dalle|imagen|sdxl/.test(hay)) return '生图'
  if (/视频|video|sora|kling|veo|runway/.test(hay)) return '视频'
  if (/语音|音频|audio|tts|whisper|asr/.test(hay)) return '语音'
  if (/通用|all|general|全能/.test(hay)) return '通用'
  if (/^aiza/i.test(String(secret || '')) && /图|banana|imagen/.test(hay)) return '生图'
  return '大模型'
}

const BULK_KEY_RE = /(?:^|[\s:=："'`（(【\[,，;；|])((?:[a-z]{1,8}-)?sk-[A-Za-z0-9._-]{10,}|ms-[A-Za-z0-9._-]{12,}|AIza[0-9A-Za-z_-]{12,}|rk-[A-Za-z0-9._-]{10,}|gsk_[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9_-]{12,}|csk-[A-Za-z0-9_-]{12,}|nvapi-[A-Za-z0-9_-]{12,})(?=$|[\s"'`）)】\],，;；|])/gi

/** 从杂乱粘贴文本里批量提取 Base URL 与 API Key（支持 sk-/ms-/gy-sk-/AIza/.env 等格式）。 */
export function parseBulkApiInput(text) {
  const lines = String(text || '').split(/\r?\n/)
  const endpoints = []
  const keys = []
  const seenUrls = new Set()
  const seenSecrets = new Set()

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const urlMatches = line.match(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi) || []
    for (const rawUrl of urlMatches) {
      try {
        const baseUrl = normalizeBaseUrl(rawUrl)
        if (seenUrls.has(baseUrl)) continue
        seenUrls.add(baseUrl)
        const protocol = inferProtocolFromUrl(baseUrl, line)
        endpoints.push({ protocol, label: PROTOCOL_LABELS[protocol] || 'OpenAI 兼容', baseUrl, probePath: '', headers: [] })
      } catch { /* 跳过无效网址 */ }
    }

    const lineWithoutUrls = line.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, ' ')
    BULK_KEY_RE.lastIndex = 0
    let m
    let matchedKey = false
    while ((m = BULK_KEY_RE.exec(lineWithoutUrls)) !== null) {
      const secret = m[1].trim()
      if (!secret || seenSecrets.has(secret)) continue
      seenSecrets.add(secret)
      matchedKey = true
      const labelPart = lineWithoutUrls
        .replace(secret, '')
        .replace(/^(?:export\s+)?(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥|bearer)\s*[:：=]?\s*/i, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/[:：=\-—|]+$/, '')
        .trim()
      const category = inferCategoryFromLine(line, secret)
      keys.push({
        name: labelPart.slice(0, 40) || (category + ' Key ' + (keys.length + 1)),
        category,
        secret,
        allowAI: true,
      })
    }
    if (!matchedKey && !urlMatches.length) {
      const kv = /^(?:export\s+)?(?:([^:=：]{1,36})[:=：]\s*)?["'`]?([A-Za-z0-9._-]{20,})["'`]?$/.exec(lineWithoutUrls.trim())
      if (kv && !seenSecrets.has(kv[2])) {
        seenSecrets.add(kv[2])
        const category = inferCategoryFromLine(line, kv[2])
        const rawLabel = (kv[1] || '').replace(/^(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥)$/i, '').trim()
        keys.push({
          name: rawLabel.slice(0, 40) || (category + ' Key ' + (keys.length + 1)),
          category,
          secret: kv[2],
          allowAI: true,
        })
      }
    }
  }
  return { endpoints, keys }
}

/**
 * 一次粘贴解析多个平台块（支持空行分段、站名+URL+Key 连续块、JSON 数组）。
 * 典型示例：
 *   示例公益站
 *   [https://api.example.com/v1]
 *   sk-xxxx...
 */
export function parseMultiProviderBulk(text, defaultCategory = '') {
  const src = String(text || '').trim()
  if (!src) return []
  const fallbackCat = defaultCategory ? normalizeCategory(defaultCategory) : ''

  // 1) JSON 数组快速识别
  if (src.startsWith('[') && src.endsWith(']')) {
    try {
      const arr = JSON.parse(src)
      if (Array.isArray(arr)) {
        const out = []
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue
          const eps = Array.isArray(item.endpoints)
            ? item.endpoints
            : (item.baseUrl || item.url ? [{ protocol: item.protocol || inferProtocolFromUrl(item.baseUrl || item.url, item.name), baseUrl: item.baseUrl || item.url }] : [])
          const ks = Array.isArray(item.keys)
            ? item.keys
            : (item.apiKey || item.key || item.secret ? [{ name: item.keyName || '', category: item.category || fallbackCat || '大模型', secret: item.apiKey || item.key || item.secret }] : [])
          if (!eps.length) continue
          let name = String(item.name || '').trim()
          if (!name) { try { name = new URL(normalizeBaseUrl(eps[0].baseUrl)).hostname } catch { name = '未命名平台' } }
          out.push({
            name: name.slice(0, 80),
            note: String(item.note || '').trim().slice(0, 500),
            consoleUrl: item.consoleUrl ? normalizeOptionalUrl(item.consoleUrl) : '',
            endpoints: eps.map((e, i) => sanitizeEndpoint(e, i)),
            keys: ks.filter((k) => k && String(k.secret || '').trim()).map((k, idx) => ({
              name: String(k.name || '').trim().slice(0, 60) || ((k.category || fallbackCat || '大模型') + ' Key ' + (idx + 1)),
              category: normalizeCategory(k.category || fallbackCat || '大模型'),
              secret: String(k.secret).trim(),
              allowAI: k.allowAI !== false,
              note: String(k.note || '').trim().slice(0, 300),
            })),
          })
        }
        if (out.length) return out
      }
    } catch { /* 回退文本解析 */ }
  }

  // 2) 按行分块：遇到空行分块，或在已有 URL+Key 后再次出现纯名称/新 URL 时自动切新平台
  const lines = src.split(/\r?\n/)
  const blocks = []
  let cur = []
  const flush = () => {
    if (cur.length) { blocks.push(cur); cur = [] }
  }
  const hasUrl = (ln) => /https?:\/\//i.test(ln)
  const hasKey = (ln) => {
    BULK_KEY_RE.lastIndex = 0
    if (BULK_KEY_RE.test(ln)) return true
    const clean = ln.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, '').trim()
    return /^(?:export\s+)?(?:[^:=：]{1,36}[:=：]\s*)?["'`]?[A-Za-z0-9._-]{24,}["'`]?$/.test(clean)
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || /^[-=—_]{3,}$/.test(line)) { flush(); continue }
    const curHasUrl = cur.some(hasUrl)
    const curHasKey = cur.some(hasKey)
    if (curHasUrl && curHasKey && !hasKey(line)) {
      flush()
    }
    cur.push(line)
  }
  flush()

  const providers = []
  for (const blk of blocks) {
    const parsed = parseBulkApiInput(blk.join('\n'))
    if (!parsed.endpoints.length) continue
    let title = ''
    let catHint = ''
    for (const ln of blk) {
      if (hasUrl(ln) || hasKey(ln)) continue
      const clean = ln.replace(/^[#*\-\d.\s、：:]+/, '').trim()
      if (!clean) continue
      if (!title && clean.length <= 48) title = clean
      if (!catHint) {
        const inferred = inferCategoryFromLine(clean, '')
        if (inferred !== '大模型' || /大模型|对话|代码|llm|chat/i.test(clean)) catHint = inferred
      }
    }
    if (!title) {
      try { title = new URL(parsed.endpoints[0].baseUrl).hostname } catch { title = '平台 ' + (providers.length + 1) }
    }
    const finalKeys = parsed.keys.map((k, idx) => {
      const cat = fallbackCat || (k.category !== '大模型' ? k.category : (catHint || '大模型'))
      return {
        ...k,
        category: cat,
        name: k.name && !/^大模型 Key \d+$/.test(k.name) ? k.name : (cat + ' Key ' + (idx + 1)),
      }
    })
    providers.push({
      name: title.slice(0, 80),
      note: '',
      consoleUrl: '',
      endpoints: parsed.endpoints,
      keys: finalKeys,
    })
  }
  return providers
}

function sanitizeEndpoint(raw, fallbackIdx = 0) {
  const protocol = normalizeProtocol(raw && raw.protocol)
  const baseUrl = normalizeBaseUrl(raw && raw.baseUrl)
  const label = String((raw && raw.label) || '').trim().slice(0, 40) || PROTOCOL_LABELS[protocol] || ('接口 ' + (fallbackIdx + 1))
  const id = String((raw && raw.id) || '').trim().slice(0, 120) || uid('ep-')
  return {
    id,
    label,
    protocol,
    baseUrl,
    probePath: normalizeProbePath(raw && raw.probePath),
    headers: normalizeHeaders(raw && raw.headers),
  }
}

function publicKeyView(k) {
  return {
    id: k.id,
    name: k.name || '未命名 Key',
    category: k.category || '大模型',
    endpointId: k.endpointId || '',
    note: k.note || '',
    allowAI: k.allowAI !== false,
    mask: k.mask || '••••',
    favoriteModels: normalizeModelList(k.favoriteModels, MAX_FAVORITE_MODELS),
    customModels: normalizeModelList(k.customModels, MAX_CUSTOM_MODELS),
    probe: k.probe || null,
    createdAt: k.createdAt || 0,
    updatedAt: k.updatedAt || 0,
  }
}

function publicProviderView(p) {
  return {
    id: p.id,
    name: p.name || '未命名平台',
    note: p.note || '',
    consoleUrl: p.consoleUrl || '',
    pinned: !!p.pinned,
    endpoints: (p.endpoints || []).map((ep) => ({
      id: ep.id,
      label: ep.label || PROTOCOL_LABELS[ep.protocol] || 'OpenAI 兼容',
      protocol: normalizeProtocol(ep.protocol),
      baseUrl: ep.baseUrl,
      probePath: ep.probePath || '',
      headers: normalizeHeaders(ep.headers),
    })),
    keys: (p.keys || []).map(publicKeyView),
    createdAt: p.createdAt || 0,
    updatedAt: p.updatedAt || 0,
  }
}

/** 解析某条 Key 在指定协议下对应的端点：未绑定端点视为平台内跨协议通用，已绑定则严格锁定。 */
function resolveEndpointForKey(provider, key, wantProtocol = '') {
  const eps = Array.isArray(provider.endpoints) ? provider.endpoints : []
  if (!eps.length) return null
  const want = String(wantProtocol || '').trim().toLowerCase()
  if (key.endpointId) {
    const bound = eps.find((e) => e.id === key.endpointId) || null
    if (!bound) return null
    if (want && normalizeProtocol(bound.protocol) !== want) return null
    return bound
  }
  if (want) {
    return eps.find((e) => normalizeProtocol(e.protocol) === want) || null
  }
  return eps[0]
}

function buildProbeRequests(endpoint, secret) {
  const base = String(endpoint.baseUrl || '').replace(/\/+$/, '')
  const protocol = normalizeProtocol(endpoint.protocol)
  const customPath = normalizeProbePath(endpoint.probePath)
  const extraHeaders = headersToObject(endpoint.headers)

  if (protocol === 'anthropic') {
    const path = customPath || (/\/v\d+(?:alpha|beta)?$/i.test(base) ? '/models' : '/v1/models')
    return [{
      url: base + path,
      headers: { ...extraHeaders, 'x-api-key': secret, 'anthropic-version': '2023-06-01', accept: 'application/json' },
    }]
  }

  if (protocol === 'gemini') {
    const path = customPath || (/\/v\d+(?:alpha|beta)?$/i.test(base) ? '/models' : '/v1beta/models')
    return [{
      url: base + path,
      headers: { ...extraHeaders, 'x-goog-api-key': secret, accept: 'application/json' },
    }]
  }

  if (customPath) {
    return [{
      url: base + customPath,
      headers: { ...extraHeaders, authorization: 'Bearer ' + secret, accept: 'application/json' },
    }]
  }

  const directModels = {
    url: base + '/models',
    headers: { ...extraHeaders, authorization: 'Bearer ' + secret, accept: 'application/json' },
  }
  if (!/\/v\d+(?:alpha|beta)?$/i.test(base)) {
    return [
      { url: base + '/v1/models', headers: { ...extraHeaders, authorization: 'Bearer ' + secret, accept: 'application/json' } },
      directModels,
    ]
  }
  return [directModels]
}

async function fetchSameOriginRedirect(url, headers, opts = {}) {
  const maxHops = Number.isInteger(opts.maxHops) ? opts.maxHops : 3
  const method = opts.method || 'GET'
  const body = opts.body
  const timeoutMs = Number(opts.timeoutMs) || PROBE_TIMEOUT_MS
  let curUrl = url
  const startOrigin = new URL(url).origin
  for (let hop = 0; hop <= maxHops; hop++) {
    const res = await fetch(curUrl, {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel() } catch {}
      if (!loc) return res
      const nextUrl = new URL(loc, curUrl)
      if (nextUrl.origin !== startOrigin) {
        const err = new Error('拒绝跨源重定向（防止泄露密钥头）')
        err.code = 'E_CROSS_ORIGIN_REDIRECT'
        throw err
      }
      curUrl = nextUrl.toString()
      continue
    }
    return res
  }
  throw new Error('重定向次数过多')
}

function fmtUsd(n) {
  if (!Number.isFinite(n)) return ''
  if (Math.abs(n) >= 100) return '$' + n.toFixed(0)
  if (Math.abs(n) >= 10) return '$' + n.toFixed(1)
  return '$' + n.toFixed(2)
}

/**
 * 静默只读额度探测（兼容 One API / New API / OpenRouter）。
 * 任何不支持、超时或返回非预期结构时静默返回 null，绝不影响主测活结果。
 */
async function probeQuotaQuietly(endpoint, secret) {
  if (!endpoint || !endpoint.baseUrl) return null
  const protocol = normalizeProtocol(endpoint.protocol)
  if (protocol === 'anthropic' || protocol === 'gemini') return null
  const extraHeaders = headersToObject(endpoint.headers)
  const headers = { ...extraHeaders, authorization: 'Bearer ' + secret, accept: 'application/json' }
  const checkedAt = Date.now()
  let u
  try { u = new URL(endpoint.baseUrl) } catch { return null }

  // 1) OpenRouter 专属 /auth/key
  if (/openrouter\.ai$/i.test(u.hostname)) {
    try {
      const base = endpoint.baseUrl.replace(/\/+$/, '')
      const url = /\/v\d+$/i.test(base) ? (base + '/auth/key') : (u.origin + '/api/v1/auth/key')
      const res = await fetchSameOriginRedirect(url, headers, { timeoutMs: QUOTA_TIMEOUT_MS })
      if (!res.ok) return null
      const body = await res.json()
      const d = body && body.data
      if (!d || typeof d !== 'object') return null
      const limit = typeof d.limit === 'number' ? d.limit : null
      const usage = typeof d.usage === 'number' ? d.usage : null
      const rem = typeof d.limit_remaining === 'number' ? d.limit_remaining : (limit !== null && usage !== null ? Math.max(0, limit - usage) : null)
      const unlimited = limit === null && rem === null
      const label = unlimited
        ? (usage !== null ? ('已用 ' + fmtUsd(usage)) : '不限额')
        : ('余 ' + fmtUsd(rem) + (limit !== null ? ' / ' + fmtUsd(limit) : ''))
      return { totalUsd: limit, usedUsd: usage, remainingUsd: rem, unlimited, label, checkedAt }
    } catch { return null }
  }

  // 2) One API / New API / OpenAI 标准只读 billing 接口
  try {
    const base = endpoint.baseUrl.replace(/\/+$/, '')
    const subUrl = /\/v\d+$/i.test(base)
      ? (base + '/dashboard/billing/subscription')
      : (u.origin + '/v1/dashboard/billing/subscription')
    const subRes = await fetchSameOriginRedirect(subUrl, headers, { timeoutMs: QUOTA_TIMEOUT_MS })
    const ct = String(subRes.headers.get('content-type') || '').toLowerCase()
    if (!subRes.ok || ct.includes('text/html')) {
      try { if (subRes.body && typeof subRes.body.cancel === 'function') await subRes.body.cancel() } catch {}
      return null
    }
    const sub = await subRes.json()
    const total = Number(sub && (sub.hard_limit_usd ?? sub.system_hard_limit_usd))
    if (!Number.isFinite(total) || total < 0) return null
    if (total >= 1e8) {
      return { totalUsd: null, usedUsd: null, remainingUsd: null, unlimited: true, label: '无限额度', checkedAt }
    }

    let usedUsd = null
    try {
      const nowD = new Date()
      const end = nowD.toISOString().slice(0, 10)
      const startD = new Date(nowD.getTime() - 99 * 86400 * 1000)
      const start = startD.toISOString().slice(0, 10)
      const useUrl = (/\/v\d+$/i.test(base) ? (base + '/dashboard/billing/usage') : (u.origin + '/v1/dashboard/billing/usage'))
        + '?start_date=' + start + '&end_date=' + end
      const useRes = await fetchSameOriginRedirect(useUrl, headers, { timeoutMs: QUOTA_TIMEOUT_MS })
      const uct = String(useRes.headers.get('content-type') || '').toLowerCase()
      if (useRes.ok && !uct.includes('text/html')) {
        const useBody = await useRes.json()
        const cents = Number(useBody && useBody.total_usage)
        if (Number.isFinite(cents) && cents >= 0) usedUsd = cents / 100
      } else {
        try { if (useRes.body && typeof useRes.body.cancel === 'function') await useRes.body.cancel() } catch {}
      }
    } catch { /* 用量接口失败时仍保留总额度 */ }

    const remainingUsd = usedUsd !== null ? Math.max(0, total - usedUsd) : null
    const label = remainingUsd !== null
      ? ('余 ' + fmtUsd(remainingUsd) + ' / ' + fmtUsd(total))
      : ('总额 ' + fmtUsd(total))
    return { totalUsd: total, usedUsd, remainingUsd, unlimited: false, label, checkedAt }
  } catch { return null }
}

/**
 * 单个模型真发包实测（仅用户手动点击触发，绝不自动执行）。
 * 文本/对话/推理模型发送 max_tokens=1 极简请求；嵌入模型发 1 字节文本；
 * 生图/视频按次计费模型直接保护性跳过，避免产生意外费用。
 */
async function runSingleModelPing(endpoint, secret, modelId) {
  const model = String(modelId || '').trim()
  if (!model) throw new Error('请指定要实测的模型 ID')
  if (!endpoint || !endpoint.baseUrl) throw new Error('平台未配置 Base URL')
  const kind = classifyModelKindServer(model)
  if (kind === '生图' || kind === '视频') {
    return {
      ok: false,
      skipped: true,
      httpStatus: 0,
      latencyMs: 0,
      message: kind + '模型按次计费，已跳过发包避免扣费',
      checkedAt: Date.now(),
    }
  }

  const base = String(endpoint.baseUrl || '').replace(/\/+$/, '')
  const protocol = normalizeProtocol(endpoint.protocol)
  const extraHeaders = headersToObject(endpoint.headers)
  let url = ''
  let headers = {}
  let payload = null

  if (kind === '嵌入' && protocol !== 'anthropic' && protocol !== 'gemini') {
    url = /\/v\d+(?:alpha|beta)?$/i.test(base) ? (base + '/embeddings') : (base + '/v1/embeddings')
    headers = { ...extraHeaders, authorization: 'Bearer ' + secret, 'content-type': 'application/json', accept: 'application/json' }
    payload = { model, input: 'a' }
  } else if (protocol === 'anthropic') {
    url = /\/v\d+(?:alpha|beta)?$/i.test(base) ? (base + '/messages') : (base + '/v1/messages')
    headers = { ...extraHeaders, 'x-api-key': secret, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', accept: 'application/json' }
    payload = { model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }
  } else if (protocol === 'gemini') {
    const prefix = /\/v\d+(?:alpha|beta)?$/i.test(base) ? base : (base + '/v1beta')
    url = prefix + '/models/' + encodeURIComponent(model) + ':generateContent'
    headers = { ...extraHeaders, 'x-goog-api-key': secret, 'content-type': 'application/json', accept: 'application/json' }
    payload = { contents: [{ parts: [{ text: 'hi' }] }], generationConfig: { maxOutputTokens: 1 } }
  } else {
    url = /\/v\d+(?:alpha|beta)?$/i.test(base) ? (base + '/chat/completions') : (base + '/v1/chat/completions')
    headers = { ...extraHeaders, authorization: 'Bearer ' + secret, 'content-type': 'application/json', accept: 'application/json' }
    payload = { model, max_tokens: 1, stream: false, messages: [{ role: 'user', content: 'hi' }] }
  }

  const started = Date.now()
  let res
  try {
    res = await fetchSameOriginRedirect(url, headers, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: PING_TIMEOUT_MS,
    })
  } catch (e) {
    const latencyMs = Math.max(1, Date.now() - started)
    const msg = e && e.code === 'E_CROSS_ORIGIN_REDIRECT'
      ? e.message
      : (e && (e.name === 'TimeoutError' || /timeout|abort/i.test(String(e.message))) ? '请求超时' : ('网络错误: ' + String((e && e.message) || e).slice(0, 60)))
    return { ok: false, skipped: false, httpStatus: 0, latencyMs, message: msg, checkedAt: Date.now() }
  }

  const latencyMs = Math.max(1, Date.now() - started)
  const checkedAt = Date.now()
  const code = res.status
  const ct = String(res.headers.get('content-type') || '').toLowerCase()
  let detail = ''
  try {
    if (!ct.includes('text/html')) {
      const body = await res.json()
      const errMsg = body && body.error ? (typeof body.error === 'string' ? body.error : (body.error.message || body.error.type || '')) : (body && body.message ? body.message : '')
      if (errMsg) detail = String(errMsg).slice(0, 120)
    } else if (res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel()
    }
  } catch { /* ignore body parse error */ }

  if (code >= 200 && code < 300 && !ct.includes('text/html')) {
    return { ok: true, skipped: false, httpStatus: code, latencyMs, message: '实测可用 · ' + latencyMs + 'ms', checkedAt }
  }
  const msg = ct.includes('text/html')
    ? '返回了 HTML 页面（请检查 Base URL）'
    : ('不可用 (' + code + ')' + (detail ? '：' + detail : ''))
  return { ok: false, skipped: false, httpStatus: code, latencyMs, message: msg, checkedAt }
}

async function runSingleProbe(endpoint, secret) {
  if (!endpoint || !endpoint.baseUrl) {
    return { status: 'fail', httpStatus: 0, latencyMs: 0, modelCount: null, message: '平台未配置 Base URL', endpointId: '', checkedAt: Date.now() }
  }
  const candidates = buildProbeRequests(endpoint, secret)
  const started = Date.now()
  let lastRes = null
  let lastErr = null

  for (let i = 0; i < candidates.length; i++) {
    const req = candidates[i]
    try {
      const res = await fetchSameOriginRedirect(req.url, req.headers)
      const ct = String(res.headers.get('content-type') || '').toLowerCase()
      const isHtml = ct.includes('text/html')
      // 404 或返回 SPA HTML 网页时，若有备选路径则继续试下一条
      if ((res.status === 404 || isHtml) && i < candidates.length - 1) {
        try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel() } catch {}
        continue
      }
      lastRes = res
      break
    } catch (e) {
      lastErr = e
      break
    }
  }

  const latencyMs = Math.max(1, Date.now() - started)
  const checkedAt = Date.now()
  if (!lastRes) {
    const msg = lastErr && lastErr.code === 'E_CROSS_ORIGIN_REDIRECT'
      ? lastErr.message
      : (lastErr && (lastErr.name === 'TimeoutError' || /timeout|abort/i.test(String(lastErr.message)))
        ? '连接超时'
        : ('网络不可达' + (lastErr && lastErr.message ? ': ' + String(lastErr.message).slice(0, 60) : '')))
    return { status: 'fail', httpStatus: 0, latencyMs, modelCount: null, message: msg, endpointId: endpoint.id, checkedAt }
  }

  const code = lastRes.status
  const respCt = String(lastRes.headers.get('content-type') || '').toLowerCase()
  if (code >= 200 && code < 300) {
    if (respCt.includes('text/html')) {
      try { if (lastRes.body && typeof lastRes.body.cancel === 'function') await lastRes.body.cancel() } catch {}
      return {
        status: 'fail',
        httpStatus: code,
        latencyMs,
        modelCount: null,
        models: [],
        message: '返回了 HTML 网页而非 API 接口（请检查 Base URL）',
        endpointId: endpoint.id,
        checkedAt,
      }
    }
    let modelCount = null
    let models = []
    try {
      const body = await lastRes.json()
      const rawList = body && Array.isArray(body.data) ? body.data : (body && Array.isArray(body.models) ? body.models : null)
      if (rawList) {
        modelCount = rawList.length
        const seen = new Set()
        for (const item of rawList) {
          const rawId = typeof item === 'string'
            ? item
            : (item && typeof item === 'object' ? (item.id || item.name || item.model || '') : '')
          const clean = String(rawId || '').trim().replace(/^models\//i, '').slice(0, 120)
          if (!clean || seen.has(clean)) continue
          seen.add(clean)
          models.push(clean)
        }
        models.sort((a, b) => a.localeCompare(b))
        if (models.length > 500) models = models.slice(0, 500)
      }
    } catch { /* 非 JSON 响应仍视为 2xx 活跃 */ }
    const quota = await probeQuotaQuietly(endpoint, secret)
    return {
      status: 'ok',
      httpStatus: code,
      latencyMs,
      modelCount,
      models,
      quota,
      message: modelCount !== null ? ('活跃 · ' + modelCount + ' 个模型') : '活跃',
      endpointId: endpoint.id,
      checkedAt,
    }
  }
  try { if (lastRes.body && typeof lastRes.body.cancel === 'function') await lastRes.body.cancel() } catch {}
  if (code === 429) {
    return { status: 'limited', httpStatus: 429, latencyMs, modelCount: null, message: '有效但触发限流 (429)', endpointId: endpoint.id, checkedAt }
  }
  if (code === 401 || code === 403) {
    return { status: 'fail', httpStatus: code, latencyMs, modelCount: null, message: '密钥无效或无权限 (' + code + ')', endpointId: endpoint.id, checkedAt }
  }
  if (code === 404) {
    return { status: 'fail', httpStatus: 404, latencyMs, modelCount: null, message: '无 /models 端点（可填自定义探测路径）', endpointId: endpoint.id, checkedAt }
  }
  return { status: 'fail', httpStatus: code, latencyMs, modelCount: null, message: '服务异常 (HTTP ' + code + ')', endpointId: endpoint.id, checkedAt }
}

async function runPool(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++
      results[idx] = await worker(items[idx], idx)
    }
  })
  await Promise.all(runners)
  return results
}

export const apikeys = {
  apikeysRaw(opts) {
    const fresh = !!(opts && opts.fresh)
    const st = stampOf(this.apikeysFile)
    if (!fresh && st && this._apikeysCache && this._apikeysStamp === st) {
      return this._apikeysCache
    }
    const raw = readJson(this.apikeysFile, null)
    if (!raw || raw.v !== 1 || !Array.isArray(raw.providers)) {
      const init = { v: 1, providers: [] }
      if (!fresh && !st) {
        this._apikeysCache = init
        this._apikeysStamp = ''
      }
      return init
    }
    if (!fresh) {
      this._apikeysCache = raw
      this._apikeysStamp = st
    }
    return raw
  },

  writeApikeys(obj) {
    writeJson(this.apikeysFile, obj)
    this._apikeysCache = obj
    this._apikeysStamp = stampOf(this.apikeysFile)
  },

  listApiProviders() {
    const raw = this.apikeysRaw()
    return raw.providers
      .map(publicProviderView)
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0))
  },

  apiKeyStats() {
    const list = this.listApiProviders()
    let keys = 0
    let active = 0
    let limited = 0
    let fail = 0
    const catMap = new Map()
    for (const p of list) {
      for (const k of p.keys) {
        keys++
        if (k.probe && k.probe.status === 'ok') active++
        else if (k.probe && k.probe.status === 'limited') limited++
        else if (k.probe && k.probe.status === 'fail') fail++
        const cat = k.category || '大模型'
        catMap.set(cat, (catMap.get(cat) || 0) + 1)
      }
    }
    const presetOrder = new Map(API_CATEGORIES.map((c, i) => [c, i]))
    const categories = [...catMap.entries()]
      .sort((a, b) => {
        const ia = presetOrder.has(a[0]) ? presetOrder.get(a[0]) : 99
        const ib = presetOrder.has(b[0]) ? presetOrder.get(b[0]) : 99
        return ia - ib || b[1] - a[1]
      })
      .map(([name, count]) => ({ name, count }))
    return { providers: list.length, keys, active, limited, fail, categories }
  },

  addApiProvider(input = {}) {
    const name = String(input.name || '').trim().slice(0, 80)
    if (!name) throw new Error('平台名称不能为空')
    const raw = this.apikeysRaw({ fresh: true })
    if (raw.providers.length >= MAX_API_PROVIDERS) {
      throw new Error('平台数量已达上限 (' + MAX_API_PROVIDERS + ')')
    }
    const rawEps = Array.isArray(input.endpoints) ? input.endpoints : []
    if (!rawEps.length) throw new Error('至少需要配置一条 Base URL')
    const endpoints = rawEps.slice(0, MAX_ENDPOINTS_PER_PROVIDER).map((e, i) => sanitizeEndpoint(e, i))
    const epIds = new Set(endpoints.map((e) => e.id))
    const now = Date.now()
    const rawKeys = Array.isArray(input.keys) ? input.keys : []
    const keys = []
    for (let i = 0; i < Math.min(rawKeys.length, MAX_KEYS_PER_PROVIDER); i++) {
      const k = rawKeys[i]
      if (!k || typeof k !== 'object') continue
      const secret = String(k.secret || '').trim()
      if (!secret) throw new Error('新增的 API Key 不能为空')
      const category = normalizeCategory(k.category)
      const epId = String(k.endpointId || '').trim()
      keys.push({
        id: String(k.id || '').trim().slice(0, 120) || uid('ak-'),
        name: String(k.name || '').trim().slice(0, 60) || (category + ' Key ' + (keys.length + 1)),
        category,
        endpointId: epId && epIds.has(epId) ? epId : '',
        note: String(k.note || '').trim().slice(0, 300),
        allowAI: k.allowAI !== false,
        mask: maskApiKey(secret),
        favoriteModels: normalizeModelList(k.favoriteModels, MAX_FAVORITE_MODELS),
        customModels: normalizeModelList(k.customModels, MAX_CUSTOM_MODELS),
        enc: this.encryptPayload({ secret }),
        probe: null,
        createdAt: now,
        updatedAt: now,
      })
    }
    const provider = {
      id: String(input.id || '').trim().slice(0, 120) || uid('ap-'),
      name,
      note: String(input.note || '').trim().slice(0, 500),
      consoleUrl: normalizeOptionalUrl(input.consoleUrl),
      pinned: !!input.pinned,
      endpoints,
      keys,
      createdAt: now,
      updatedAt: now,
    }
    raw.providers.push(provider)
    this.writeApikeys(raw)
    return publicProviderView(provider)
  },

  /** 批量导入多个平台（支持文本自动拆解或结构化数组），自动检测并跳过已存在的重复 API Key。 */
  bulkImportApiProviders(input = {}) {
    const defaultCategory = String(input.defaultCategory || '').trim()
    const items = Array.isArray(input.providers)
      ? input.providers
      : parseMultiProviderBulk(String(input.text || ''), defaultCategory)
    if (!items.length) throw new Error('未识别到可导入的平台（至少需要一条 http(s):// Base URL）')

    const raw = this.apikeysRaw({ fresh: true })
    const mk = this.masterKey()
    const existingSecrets = new Set()
    for (const p of raw.providers) {
      for (const k of p.keys || []) {
        try {
          const dec = this.decryptPayload(k.enc, mk)
          if (dec && typeof dec.secret === 'string' && dec.secret) existingSecrets.add(dec.secret)
        } catch { /* 跳过无法解密的历史条目 */ }
      }
    }

    const now = Date.now()
    let addedProviders = 0
    let addedKeys = 0
    let duplicateKeys = 0
    let skipped = 0
    const created = []

    for (const item of items) {
      if (raw.providers.length >= MAX_API_PROVIDERS) { skipped++; continue }
      const rawEps = Array.isArray(item.endpoints) ? item.endpoints : []
      if (!rawEps.length) { skipped++; continue }
      let endpoints
      try {
        endpoints = rawEps.slice(0, MAX_ENDPOINTS_PER_PROVIDER).map((e, i) => sanitizeEndpoint(e, i))
      } catch { skipped++; continue }
      const epIds = new Set(endpoints.map((e) => e.id))
      const keys = []
      for (const k of Array.isArray(item.keys) ? item.keys.slice(0, MAX_KEYS_PER_PROVIDER) : []) {
        const secret = String((k && k.secret) || '').trim()
        if (!secret) continue
        if (existingSecrets.has(secret)) { duplicateKeys++; continue }
        existingSecrets.add(secret)
        const category = normalizeCategory(k.category || defaultCategory || '大模型')
        const epId = String(k.endpointId || '').trim()
        keys.push({
          id: uid('ak-'),
          name: String(k.name || '').trim().slice(0, 60) || (category + ' Key ' + (keys.length + 1)),
          category,
          endpointId: epId && epIds.has(epId) ? epId : '',
          note: String(k.note || '').trim().slice(0, 300),
          allowAI: k.allowAI !== false,
          mask: maskApiKey(secret),
          favoriteModels: [],
          customModels: [],
          enc: this.encryptPayload({ secret }),
          probe: null,
          createdAt: now,
          updatedAt: now,
        })
      }
      // 如果该块原本带 Key 但全部命中重复，则不建空壳平台
      if (Array.isArray(item.keys) && item.keys.length > 0 && !keys.length) {
        skipped++
        continue
      }
      const name = String(item.name || '').trim().slice(0, 80) || ('平台 ' + (raw.providers.length + 1))
      const provider = {
        id: uid('ap-'),
        name,
        note: String(item.note || '').trim().slice(0, 500),
        consoleUrl: item.consoleUrl ? normalizeOptionalUrl(item.consoleUrl) : '',
        pinned: !!item.pinned,
        endpoints,
        keys,
        createdAt: now,
        updatedAt: now,
      }
      raw.providers.push(provider)
      created.push(publicProviderView(provider))
      addedProviders++
      addedKeys += keys.length
    }

    if (addedProviders > 0) this.writeApikeys(raw)
    return { addedProviders, addedKeys, duplicateKeys, skipped, providers: created }
  },

  updateApiProvider(id, patch = {}) {
    const raw = this.apikeysRaw({ fresh: true })
    const provider = raw.providers.find((p) => p.id === id)
    if (!provider) throw new Error('找不到平台: ' + id)
    const now = Date.now()

    if (Object.hasOwn(patch, 'name')) {
      const name = String(patch.name || '').trim().slice(0, 80)
      if (!name) throw new Error('平台名称不能为空')
      provider.name = name
    }
    if (Object.hasOwn(patch, 'note')) provider.note = String(patch.note || '').trim().slice(0, 500)
    if (Object.hasOwn(patch, 'consoleUrl')) provider.consoleUrl = normalizeOptionalUrl(patch.consoleUrl)
    if (Object.hasOwn(patch, 'pinned')) provider.pinned = !!patch.pinned

    const epSig = (ep) => (ep ? [ep.id, ep.protocol, ep.baseUrl, ep.probePath || '', JSON.stringify(ep.headers || [])].join('|') : '')
    const prevEpById = new Map((provider.endpoints || []).map((e) => [e.id, e]))
    const prevFirstEpSig = epSig((provider.endpoints || [])[0])

    if (Array.isArray(patch.endpoints)) {
      if (!patch.endpoints.length) throw new Error('至少需要保留一条 Base URL')
      provider.endpoints = patch.endpoints.slice(0, MAX_ENDPOINTS_PER_PROVIDER).map((e, i) => sanitizeEndpoint(e, i))
    }
    const nextEpById = new Map((provider.endpoints || []).map((e) => [e.id, e]))
    const nextFirstEpSig = epSig((provider.endpoints || [])[0])
    const epIds = new Set(nextEpById.keys())
    const endpointChangedFor = (prevEpId, nextEpId) => {
      if (prevEpId !== nextEpId) return true
      if (nextEpId) return epSig(prevEpById.get(prevEpId)) !== epSig(nextEpById.get(nextEpId))
      return prevFirstEpSig !== nextFirstEpSig
    }

    if (Array.isArray(patch.keys)) {
      const prevById = new Map((provider.keys || []).map((k) => [k.id, k]))
      const nextKeys = []
      for (let i = 0; i < Math.min(patch.keys.length, MAX_KEYS_PER_PROVIDER); i++) {
        const k = patch.keys[i]
        if (!k || typeof k !== 'object') continue
        const prev = k.id ? prevById.get(k.id) : null
        const newSecret = String(k.secret || '').trim()
        if (!prev && !newSecret) throw new Error('新增的 API Key 不能为空')
        const category = normalizeCategory(k.category !== undefined ? k.category : (prev && prev.category))
        const rawEpId = String(k.endpointId !== undefined ? k.endpointId : (prev ? prev.endpointId : '')).trim()
        const nextEpId = rawEpId && epIds.has(rawEpId) ? rawEpId : ''
        const staleProbe = !!(newSecret || (prev && endpointChangedFor(prev.endpointId || '', nextEpId)))
        nextKeys.push({
          id: prev ? prev.id : (String(k.id || '').trim().slice(0, 120) || uid('ak-')),
          name: String(k.name !== undefined ? k.name : (prev ? prev.name : '')).trim().slice(0, 60) || (category + ' Key ' + (nextKeys.length + 1)),
          category,
          endpointId: nextEpId,
          note: String(k.note !== undefined ? k.note : (prev ? prev.note : '')).trim().slice(0, 300),
          allowAI: k.allowAI !== undefined ? !!k.allowAI : (prev ? prev.allowAI !== false : true),
          mask: newSecret ? maskApiKey(newSecret) : prev.mask,
          favoriteModels: k.favoriteModels !== undefined
            ? normalizeModelList(k.favoriteModels, MAX_FAVORITE_MODELS)
            : normalizeModelList(prev && prev.favoriteModels, MAX_FAVORITE_MODELS),
          customModels: k.customModels !== undefined
            ? normalizeModelList(k.customModels, MAX_CUSTOM_MODELS)
            : normalizeModelList(prev && prev.customModels, MAX_CUSTOM_MODELS),
          enc: newSecret ? this.encryptPayload({ secret: newSecret }) : prev.enc,
          probe: staleProbe ? null : (prev ? prev.probe : null),
          createdAt: prev ? (prev.createdAt || now) : now,
          updatedAt: now,
        })
      }
      provider.keys = nextKeys
    } else {
      // 端点改动或删掉时，清理悬空引用并失效旧的测活结果
      for (const k of provider.keys || []) {
        const prevEpId = k.endpointId || ''
        const nextEpId = prevEpId && epIds.has(prevEpId) ? prevEpId : ''
        if (endpointChangedFor(prevEpId, nextEpId)) k.probe = null
        k.endpointId = nextEpId
      }
    }

    provider.updatedAt = now
    this.writeApikeys(raw)
    return publicProviderView(provider)
  },

  /** 标星常用模型 / 手动增删自定义模型（不触碰密钥密文，也不失效测活态）。 */
  updateApiKeyModels({ providerId = '', keyId = '', toggleFavorite = '', addCustomModel = '', removeCustomModel = '' } = {}) {
    const raw = this.apikeysRaw({ fresh: true })
    const provider = raw.providers.find((p) => p.id === providerId)
    if (!provider) throw new Error('找不到平台: ' + providerId)
    const key = (provider.keys || []).find((k) => k.id === keyId)
    if (!key) throw new Error('找不到 API Key: ' + keyId)

    let favs = normalizeModelList(key.favoriteModels, MAX_FAVORITE_MODELS)
    let customs = normalizeModelList(key.customModels, MAX_CUSTOM_MODELS)

    const favId = String(toggleFavorite || '').trim().slice(0, 140)
    if (favId) {
      if (favs.includes(favId)) favs = favs.filter((x) => x !== favId)
      else favs = [favId, ...favs].slice(0, MAX_FAVORITE_MODELS)
    }

    const addId = String(addCustomModel || '').trim().slice(0, 140)
    if (addId) {
      if (!customs.includes(addId)) customs = [addId, ...customs].slice(0, MAX_CUSTOM_MODELS)
    }

    const rmId = String(removeCustomModel || '').trim().slice(0, 140)
    if (rmId) {
      customs = customs.filter((x) => x !== rmId)
      favs = favs.filter((x) => x !== rmId)
    }

    key.favoriteModels = favs
    key.customModels = customs
    key.updatedAt = Date.now()
    provider.updatedAt = key.updatedAt
    this.writeApikeys(raw)
    return { provider: publicProviderView(provider), key: publicKeyView(key) }
  },

  /** 手动触发单个模型的最小发包实测，并将结果写入 probe.modelPings[model]。 */
  async pingApiModel({ providerId = '', keyId = '', model = '' } = {}) {
    const modelId = String(model || '').trim().slice(0, 140)
    if (!modelId) throw new Error('请指定模型 ID')
    const raw = this.apikeysRaw({ fresh: true })
    const p = raw.providers.find((x) => x.id === providerId)
    if (!p) throw new Error('找不到平台: ' + providerId)
    const k = (p.keys || []).find((x) => x.id === keyId)
    if (!k) throw new Error('找不到 API Key: ' + keyId)
    const ep = resolveEndpointForKey(p, k, '')
    if (!ep) throw new Error('平台未配置 Base URL')
    const mk = this.masterKey()
    const secret = this.decryptPayload(k.enc, mk).secret
    const snapUpdated = k.updatedAt || 0
    const ping = await runSingleModelPing(ep, secret, modelId)

    // 原地写回 probe.modelPings（避免覆盖并发编辑）
    if (!ping.skipped) {
      const latest = this.apikeysRaw({ fresh: true })
      const pL = latest.providers.find((x) => x.id === providerId)
      const kL = pL && (pL.keys || []).find((x) => x.id === keyId)
      if (kL && (kL.updatedAt || 0) === snapUpdated) {
        if (!kL.probe || typeof kL.probe !== 'object') {
          kL.probe = { status: ping.ok ? 'ok' : 'fail', httpStatus: ping.httpStatus, latencyMs: ping.latencyMs, modelCount: null, models: [], message: ping.message, endpointId: ep.id, checkedAt: ping.checkedAt }
        }
        const prevPings = (kL.probe.modelPings && typeof kL.probe.modelPings === 'object') ? { ...kL.probe.modelPings } : {}
        prevPings[modelId] = ping
        const pingKeys = Object.keys(prevPings)
        if (pingKeys.length > MAX_MODEL_PINGS) {
          pingKeys.sort((a, b) => ((prevPings[a] && prevPings[a].checkedAt) || 0) - ((prevPings[b] && prevPings[b].checkedAt) || 0))
          for (const drop of pingKeys.slice(0, pingKeys.length - MAX_MODEL_PINGS)) delete prevPings[drop]
        }
        kL.probe.modelPings = prevPings
        this.writeApikeys(latest)
      }
    }
    return { providerId, keyId, model: modelId, ping }
  },

  deleteApiProvider(id) {
    const raw = this.apikeysRaw({ fresh: true })
    const idx = raw.providers.findIndex((p) => p.id === id)
    if (idx < 0) throw new Error('找不到平台: ' + id)
    const [removed] = raw.providers.splice(idx, 1)
    this.writeApikeys(raw)
    return { id: removed.id, name: removed.name }
  },

  revealApiKeys({ scope = 'key', providerId = '', keyId = '' } = {}) {
    const raw = this.apikeysRaw({ fresh: true })
    const mk = this.masterKey()
    const secrets = {}
    const failedIds = []
    const decryptOne = (k, throwOnFail = false) => {
      if (!k || !k.enc) return
      try {
        const payload = this.decryptPayload(k.enc, mk)
        if (payload && typeof payload.secret === 'string') secrets[k.id] = payload.secret
      } catch (e) {
        if (throwOnFail) throw e
        failedIds.push(k.id)
      }
    }
    if (scope === 'all') {
      for (const p of raw.providers) for (const k of p.keys || []) decryptOne(k, false)
      return { secrets, failedIds }
    }
    if (scope === 'provider') {
      const p = raw.providers.find((x) => x.id === providerId)
      if (!p) throw new Error('找不到平台: ' + providerId)
      for (const k of p.keys || []) decryptOne(k, false)
      return { secrets, failedIds }
    }
    for (const p of raw.providers) {
      if (providerId && p.id !== providerId) continue
      const k = (p.keys || []).find((x) => x.id === keyId)
      if (k) {
        decryptOne(k, true)
        return { secrets, failedIds }
      }
    }
    throw new Error('找不到 API Key: ' + keyId)
  },

  listApiKeysForAI(opts = {}) {
    const wantCat = String(opts.category || '').trim()
    const wantProto = String(opts.protocol || '').trim().toLowerCase()
    const wantQuery = String(opts.query || '').trim().toLowerCase()
    const wantModel = String(opts.model || '').trim().toLowerCase()
    const onlyActive = !!opts.onlyActive
    const includeDisallowed = !!opts.includeDisallowed

    const providers = this.listApiProviders()
    const items = []
    let disallowedCount = 0

    for (const p of providers) {
      for (const k of p.keys) {
        if (wantCat && k.category !== wantCat) continue
        const ep = resolveEndpointForKey(p, k, wantProto)
        if (wantProto && !ep) continue
        const models = allModelsOfKey(k)
        const matchedModels = wantModel ? models.filter((m) => m.toLowerCase().includes(wantModel)) : []
        if (wantModel && !matchedModels.length) continue
        if (wantQuery) {
          const hay = [p.name, p.note, k.name, k.category, k.note, ...(p.endpoints || []).map((e) => e.baseUrl + ' ' + e.label), ...models].join(' ').toLowerCase()
          if (!hay.includes(wantQuery)) continue
        }
        if (onlyActive && !(k.probe && k.probe.status === 'ok')) continue
        if (k.allowAI === false) {
          disallowedCount++
          if (!includeDisallowed) continue
        }
        items.push({
          providerId: p.id,
          providerName: p.name,
          consoleUrl: p.consoleUrl || '',
          pinned: p.pinned,
          keyId: k.id,
          keyName: k.name,
          category: k.category,
          mask: k.mask,
          allowAI: k.allowAI,
          baseUrl: ep ? ep.baseUrl : '',
          protocol: ep ? ep.protocol : '',
          endpointLabel: ep ? ep.label : '',
          headers: ep ? normalizeHeaders(ep.headers) : [],
          endpoints: p.endpoints,
          favoriteModels: k.favoriteModels || [],
          customModels: k.customModels || [],
          matchedModels: matchedModels.slice(0, 20),
          quota: (k.probe && k.probe.quota) || null,
          probe: k.probe,
          note: k.note,
        })
      }
    }
    return { items, disallowedCount }
  },

  selectApiKeyForAI(opts = {}) {
    const keyId = String(opts.keyId || '').trim()
    const providerQuery = String(opts.provider || '').trim().toLowerCase()
    const wantCat = String(opts.category || '').trim()
    const wantProto = String(opts.protocol || '').trim().toLowerCase()
    const wantModel = String(opts.model || '').trim().toLowerCase()
    const preferActive = opts.preferActive !== false
    const includeGeneral = !!opts.includeGeneral
    const allowFailed = !!opts.allowFailed

    const raw = this.apikeysRaw({ fresh: true })
    const mk = this.masterKey()

    const pack = (p, k, ep, matchedModels = []) => {
      if (k.allowAI === false) {
        throw new Error('该密钥「' + k.name + '」已关闭「允许 AI 读取」，请在随手台工作页手动开启')
      }
      const payload = this.decryptPayload(k.enc, mk)
      const favs = normalizeModelList(k.favoriteModels, MAX_FAVORITE_MODELS)
      const customs = normalizeModelList(k.customModels, MAX_CUSTOM_MODELS)
      return {
        providerId: p.id,
        providerName: p.name,
        consoleUrl: p.consoleUrl || '',
        keyId: k.id,
        keyName: k.name,
        category: k.category,
        matchedCategory: k.category,
        baseUrl: ep ? ep.baseUrl : '',
        protocol: ep ? ep.protocol : '',
        endpointLabel: ep ? ep.label : '',
        headers: ep ? headersToObject(ep.headers) : {},
        endpoints: publicProviderView(p).endpoints,
        apiKey: payload.secret,
        favoriteModels: favs,
        customModels: customs,
        matchedModels: matchedModels.slice(0, 20),
        quota: (k.probe && k.probe.quota) || null,
        probe: k.probe || null,
        note: k.note || '',
      }
    }

    if (keyId) {
      for (const p of raw.providers) {
        const k = (p.keys || []).find((x) => x.id === keyId)
        if (!k) continue
        const ep = resolveEndpointForKey(p, k, wantProto)
        if (wantProto && !ep) throw new Error('该密钥未配置或未绑定 ' + wantProto + ' 协议的 Base URL')
        const matched = wantModel ? allModelsOfKey(k).filter((m) => m.toLowerCase().includes(wantModel)) : []
        return pack(p, k, ep, matched)
      }
      throw new Error('找不到 API Key: ' + keyId)
    }

    const collect = (catFilter) => {
      const list = []
      let disallowed = 0
      for (const p of raw.providers) {
        if (providerQuery && p.id.toLowerCase() !== providerQuery && !String(p.name || '').toLowerCase().includes(providerQuery)) continue
        for (const k of p.keys || []) {
          if (catFilter && k.category !== catFilter) continue
          const ep = resolveEndpointForKey(p, k, wantProto)
          if (wantProto && !ep) continue
          const models = allModelsOfKey(k)
          const matchedModels = wantModel ? models.filter((m) => m.toLowerCase().includes(wantModel)) : []
          if (wantModel && !matchedModels.length) continue
          if (k.allowAI === false) { disallowed++; continue }
          const exactMatch = wantModel ? matchedModels.some((m) => m.toLowerCase() === wantModel) : false
          const favMatch = wantModel
            ? (k.favoriteModels || []).some((m) => String(m).toLowerCase().includes(wantModel))
            : ((k.favoriteModels || []).length > 0)
          list.push({ p, k, ep, matchedModels, exactMatch, favMatch })
        }
      }
      return { list, disallowed }
    }

    let { list, disallowed } = collect(wantCat)
    if (!list.length && wantCat && wantCat !== '通用') {
      const gen = collect('通用')
      if (includeGeneral && gen.list.length) {
        list = gen.list
      } else if (gen.list.length) {
        throw new Error('找不到用途为「' + wantCat + '」的可用密钥（库内有 ' + gen.list.length + ' 条「通用」密钥，如需兜底请传 includeGeneral: true）')
      }
    }
    if (!list.length) {
      if (disallowed > 0) {
        throw new Error('找到 ' + disallowed + ' 条匹配密钥，但均已关闭「允许 AI 读取」，请在随手台工作页手动开启')
      }
      throw new Error('找不到匹配的可用 API Key' + (wantCat ? '（用途: ' + wantCat + '）' : '') + (wantProto ? '（协议: ' + wantProto + '）' : '') + (wantModel ? '（模型: ' + wantModel + '）' : ''))
    }

    let usable = allowFailed ? list : list.filter(({ k }) => !(k.probe && k.probe.status === 'fail'))
    if (!usable.length) {
      throw new Error('匹配到的 ' + list.length + ' 条密钥最近测活均为失效，请先调用 desk_apikey_test 重测或更换密钥')
    }

    const rankOf = (k) => {
      if (!preferActive) return 0
      if (k.probe && k.probe.status === 'ok') return 0
      if (k.probe && k.probe.status === 'limited') return 1
      if (!k.probe) return 2
      return 3
    }
    usable.sort((a, b) => {
      if (wantModel && a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1
      if (wantModel && a.favMatch !== b.favMatch) return a.favMatch ? -1 : 1
      const ra = rankOf(a.k)
      const rb = rankOf(b.k)
      if (ra !== rb) return ra - rb
      if (ra === 0) {
        const la = Number(a.k.probe && a.k.probe.latencyMs) || 99999
        const lb = Number(b.k.probe && b.k.probe.latencyMs) || 99999
        if (la !== lb) return la - lb
      }
      return (b.p.pinned ? 1 : 0) - (a.p.pinned ? 1 : 0) || (b.k.updatedAt || 0) - (a.k.updatedAt || 0)
    })

    const top = usable[0]
    return pack(top.p, top.k, top.ep, top.matchedModels)
  },

  async probeApiKeys({ scope = 'key', providerId = '', keyId = '', category = '', forAI = false } = {}) {
    const raw = this.apikeysRaw({ fresh: true })
    const mk = this.masterKey()
    const wantCat = String(category || '').trim()
    const tasks = []

    if (scope === 'key') {
      let found = null
      for (const p of raw.providers) {
        if (providerId && p.id !== providerId) continue
        const k = (p.keys || []).find((x) => x.id === keyId)
        if (k) { found = { p, k }; break }
      }
      if (!found) throw new Error('找不到 API Key: ' + keyId)
      if (forAI && found.k.allowAI === false) {
        throw new Error('该密钥「' + found.k.name + '」已关闭「允许 AI 读取」，AI 不可对其发起测活')
      }
      tasks.push(found)
    } else if (scope === 'provider') {
      const p = raw.providers.find((x) => x.id === providerId)
      if (!p) throw new Error('找不到平台: ' + providerId)
      for (const k of p.keys || []) {
        if (wantCat && k.category !== wantCat) continue
        if (forAI && k.allowAI === false) continue
        tasks.push({ p, k })
      }
    } else {
      for (const p of raw.providers) {
        for (const k of p.keys || []) {
          if (wantCat && k.category !== wantCat) continue
          if (forAI && k.allowAI === false) continue
          tasks.push({ p, k })
        }
      }
    }

    const probeSnapshots = tasks.map(({ p, k }) => ({
      providerId: p.id,
      providerName: p.name,
      keyId: k.id,
      keyName: k.name,
      category: k.category,
      updatedAt: k.updatedAt || 0,
      enc: k.enc,
      endpoint: resolveEndpointForKey(p, k, ''),
    }))

    const probedList = await runPool(probeSnapshots, PROBE_CONCURRENCY, async (item) => {
      let secret = ''
      try {
        secret = this.decryptPayload(item.enc, mk).secret
      } catch {
        const failProbe = { status: 'fail', httpStatus: 0, latencyMs: 0, modelCount: null, message: '本地解密失败（请核对 vault.key）', endpointId: item.endpoint ? item.endpoint.id : '', checkedAt: Date.now() }
        return { item, probe: failProbe, result: { providerId: item.providerId, providerName: item.providerName, keyId: item.keyId, keyName: item.keyName, category: item.category, ...failProbe } }
      }
      const probe = await runSingleProbe(item.endpoint, secret)
      return {
        item,
        probe,
        result: {
          providerId: item.providerId,
          providerName: item.providerName,
          keyId: item.keyId,
          keyName: item.keyName,
          category: item.category,
          baseUrl: item.endpoint ? item.endpoint.baseUrl : '',
          protocol: item.endpoint ? item.endpoint.protocol : '',
          ...probe,
        },
      }
    })

    // 探测完重新读盘，只按 providerId + keyId 原地回填 probe，绝不覆盖并发新增/编辑/删除
    if (probedList.length) {
      const latest = this.apikeysRaw({ fresh: true })
      let touched = false
      for (const { item, probe } of probedList) {
        const pLatest = latest.providers.find((x) => x.id === item.providerId)
        if (!pLatest) continue
        const kLatest = (pLatest.keys || []).find((x) => x.id === item.keyId)
        if (!kLatest || (kLatest.updatedAt || 0) !== item.updatedAt) continue
        if (kLatest.probe && kLatest.probe.modelPings && !probe.modelPings) {
          probe.modelPings = kLatest.probe.modelPings
        }
        kLatest.probe = probe
        touched = true
      }
      if (touched) this.writeApikeys(latest)
    }

    const results = probedList.map((x) => x.result)
    const summary = {
      total: results.length,
      ok: results.filter((r) => r.status === 'ok').length,
      limited: results.filter((r) => r.status === 'limited').length,
      fail: results.filter((r) => r.status === 'fail').length,
    }
    return { results, summary }
  },
}
