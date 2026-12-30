   // ---------------------------------------------------------------- 工作模式:多平台 API 密钥管理
   const AK_PROTOCOLS = [
     { value: 'openai', label: 'OpenAI 兼容', sub: 'GET /models · Bearer' },
     { value: 'anthropic', label: 'Anthropic', sub: 'GET /v1/models · x-api-key' },
     { value: 'gemini', label: 'Gemini', sub: 'GET /v1beta/models · x-goog-api-key' },
     { value: 'image', label: '生图专用', sub: 'Bearer · 支持自定义探测路径' },
     { value: 'custom', label: '自定义', sub: 'Bearer · 可填自定义探测路径' },
   ]
   const AK_PROTO_LABELS = Object.fromEntries(AK_PROTOCOLS.map((p) => [p.value, p.label]))
   const AK_CATEGORIES = ['大模型', '生图', '通用', '视频', '语音']

   /** 根据模型 ID 启发式归类（供全屏模型浏览器按生图/对话/推理/嵌入/视频/语音快筛）。 */
   function classifyModelKindClient(id) {
     const s = String(id || '').toLowerCase()
     if (/(image|imagen|flux|midjourney|mj-|dall-?e|sdxl|sd3|stable-diffusion|seedream|jimeng|ideogram|recraft|banana|kolors|cogview|wanx|qwen-image|hidream|kandinsky|playground)/.test(s)) return '生图'
     if (/(sora|veo|kling|runway|luma|pika|minimax-video|wan-?2|cogvideo|hailuo|video)/.test(s)) return '视频'
     if (/(whisper|tts|audio|speech|realtime|voice|transcribe|cosyvoice|sensevoice)/.test(s)) return '语音'
     if (/(embed|embedding|rerank|bge-|gte-|m3e|jina-embed)/.test(s)) return '嵌入'
     if (/(^o[134](?:-|$)|\/o[134](?:-|$)|reasoner|thinking|-r1(?:-|$)|qwq|deepseek-r)/.test(s)) return '推理'
     return '对话'
   }

   function inferProtocolClient(url, line) {
     const hay = (String(url || '') + ' ' + String(line || '')).toLowerCase()
     if (/anthropic|claude/.test(hay)) return 'anthropic'
     if (/gemini|generativelanguage|v1beta|google/.test(hay)) return 'gemini'
     if (/imagen|midjourney|flux|seedream|jimeng|stability|ideogram|bfl|生图|画图/.test(hay)) return 'image'
     return 'openai'
   }

   function inferCategoryClient(line, secret) {
     const hay = String(line || '').toLowerCase()
     if (/生图|出图|画图|跑图|image|flux|mj|midjourney|banana|seedream|dalle|imagen|sdxl/.test(hay)) return '生图'
     if (/视频|video|sora|kling|veo|runway/.test(hay)) return '视频'
     if (/语音|音频|audio|tts|whisper|asr/.test(hay)) return '语音'
     if (/通用|all|general|全能/.test(hay)) return '通用'
     if (/^aiza/i.test(String(secret || '')) && /图|banana|imagen/.test(hay)) return '生图'
     return '大模型'
   }

   const AK_BULK_KEY_RE = /(?:^|[\s:=："'`（(【\[,，;；|])((?:[a-z]{1,8}-)?sk-[A-Za-z0-9._-]{10,}|ms-[A-Za-z0-9._-]{12,}|AIza[0-9A-Za-z_-]{12,}|rk-[A-Za-z0-9._-]{10,}|gsk_[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9_-]{12,}|csk-[A-Za-z0-9_-]{12,}|nvapi-[A-Za-z0-9_-]{12,})(?=$|[\s"'`）)】\],，;；|])/gi

   function parseHeadersTextClient(text) {
     const out = []
     const seen = new Set()
     for (const line of String(text || '').split(/\r?\n/)) {
       const idx = line.indexOf(':')
       if (idx <= 0) continue
       const key = line.slice(0, idx).trim().slice(0, 80)
       const value = line.slice(idx + 1).replace(/[\r\n]+/g, ' ').trim().slice(0, 400)
       if (!key || !value || !/^[A-Za-z0-9-]+$/.test(key)) continue
       const low = key.toLowerCase()
       if (seen.has(low)) continue
       seen.add(low)
       out.push({ key, value })
       if (out.length >= 10) break
     }
     return out
   }

   function formatHeadersTextClient(headers) {
     if (!Array.isArray(headers) || !headers.length) return ''
     return headers.filter((x) => x && x.key && x.value).map((x) => x.key + ': ' + x.value).join('\n')
   }

   function allModelsOfKeyClient(k) {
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

   function consoleUrlOf(p) {
     if (p && p.consoleUrl) return p.consoleUrl
     const first = p && p.endpoints && p.endpoints[0] && p.endpoints[0].baseUrl
     if (!first) return ''
     try { return new URL(first).origin } catch { return '' }
   }

   /** 生成可直接粘贴进终端 / 脚本 / 客户端的 .env、curl 或 Python 配置片段。 */
   function buildConfigSnippetClient(format, { endpoint, apiKey, model } = {}) {
     const ep = endpoint || {}
     const proto = String(ep.protocol || 'openai').toLowerCase()
     const baseUrl = String(ep.baseUrl || '').replace(/\/+$/, '')
     const key = String(apiKey || 'YOUR_API_KEY')
     const mdl = String(model || (proto === 'anthropic' ? 'claude-sonnet-4-20250514' : proto === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o'))
     const hdrs = Array.isArray(ep.headers) ? ep.headers.filter((x) => x && x.key && x.value) : []

     if (format === 'env') {
       if (proto === 'anthropic') {
         return ['ANTHROPIC_BASE_URL=' + baseUrl, 'ANTHROPIC_API_KEY=' + key, 'ANTHROPIC_MODEL=' + mdl].join('\n')
       }
       if (proto === 'gemini') {
         return ['GEMINI_BASE_URL=' + baseUrl, 'GEMINI_API_KEY=' + key, 'GEMINI_MODEL=' + mdl].join('\n')
       }
       return ['OPENAI_BASE_URL=' + baseUrl, 'OPENAI_API_KEY=' + key, 'OPENAI_MODEL=' + mdl].join('\n')
     }

     if (format === 'curl') {
       const extra = hdrs.map((x) => '  -H "' + x.key + ': ' + x.value.replace(/"/g, '\\"') + '" \\').join('\n')
       if (proto === 'anthropic') {
         const url = /\/v\d+$/i.test(baseUrl) ? (baseUrl + '/messages') : (baseUrl + '/v1/messages')
         return [
           'curl -X POST "' + url + '" \\',
           '  -H "x-api-key: ' + key + '" \\',
           '  -H "anthropic-version: 2023-06-01" \\',
           extra,
           '  -H "Content-Type: application/json" \\',
           '  -d \'{"model":"' + mdl + '","max_tokens":256,"messages":[{"role":"user","content":"Hello"}]}\'',
         ].filter(Boolean).join('\n')
       }
       if (proto === 'gemini') {
         const prefix = /\/v\d+(?:alpha|beta)?$/i.test(baseUrl) ? baseUrl : (baseUrl + '/v1beta')
         return [
           'curl -X POST "' + prefix + '/models/' + mdl + ':generateContent" \\',
           '  -H "x-goog-api-key: ' + key + '" \\',
           extra,
           '  -H "Content-Type: application/json" \\',
           '  -d \'{"contents":[{"parts":[{"text":"Hello"}]}]}\'',
         ].filter(Boolean).join('\n')
       }
       const url = /\/v\d+(?:alpha|beta)?$/i.test(baseUrl) ? (baseUrl + '/chat/completions') : (baseUrl + '/v1/chat/completions')
       return [
         'curl -X POST "' + url + '" \\',
         '  -H "Authorization: Bearer ' + key + '" \\',
         extra,
         '  -H "Content-Type: application/json" \\',
         '  -d \'{"model":"' + mdl + '","messages":[{"role":"user","content":"Hello"}]}\'',
       ].filter(Boolean).join('\n')
     }

     // python
     const hdrDict = hdrs.length
       ? ', default_headers={' + hdrs.map((x) => JSON.stringify(x.key) + ': ' + JSON.stringify(x.value)).join(', ') + '}'
       : ''
     if (proto === 'anthropic') {
       return [
         'from anthropic import Anthropic',
         'client = Anthropic(base_url=' + JSON.stringify(baseUrl) + ', api_key=' + JSON.stringify(key) + hdrDict + ')',
         'resp = client.messages.create(model=' + JSON.stringify(mdl) + ', max_tokens=256, messages=[{"role": "user", "content": "Hello"}])',
         'print(resp.content[0].text)',
       ].join('\n')
     }
     if (proto === 'gemini') {
       return [
         'from google import genai',
         'client = genai.Client(api_key=' + JSON.stringify(key) + ', http_options={"base_url": ' + JSON.stringify(baseUrl) + '})',
         'resp = client.models.generate_content(model=' + JSON.stringify(mdl) + ', contents="Hello")',
         'print(resp.text)',
       ].join('\n')
     }
     return [
       'from openai import OpenAI',
       'client = OpenAI(base_url=' + JSON.stringify(baseUrl) + ', api_key=' + JSON.stringify(key) + hdrDict + ')',
       'resp = client.chat.completions.create(model=' + JSON.stringify(mdl) + ', messages=[{"role": "user", "content": "Hello"}])',
       'print(resp.choices[0].message.content)',
     ].join('\n')
   }

   /** 前端纯函数：从杂乱粘贴文本里自动拆解 Base URL 与 API Key 行（支持 sk-/ms-/gy-sk-/AIza/.env）。 */
   function parseBulkApiInputClient(text) {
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
         const clean = rawUrl.replace(/\/+$/, '')
         if (!clean || seenUrls.has(clean)) continue
         seenUrls.add(clean)
         const protocol = inferProtocolClient(clean, line)
         endpoints.push({ protocol, label: AK_PROTO_LABELS[protocol] || 'OpenAI 兼容', baseUrl: clean, probePath: '', headers: [] })
       }
       const rest = line.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, ' ')
       AK_BULK_KEY_RE.lastIndex = 0
       let m
       let hit = false
       while ((m = AK_BULK_KEY_RE.exec(rest)) !== null) {
         const secret = m[1].trim()
         if (!secret || seenSecrets.has(secret)) continue
         seenSecrets.add(secret)
         hit = true
         const labelPart = rest.replace(secret, '')
           .replace(/^(?:export\s+)?(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥|bearer)\s*[:：=]?\s*/i, '')
           .replace(/^["'`]+|["'`]+$/g, '')
           .replace(/[:：=\-—|]+$/, '')
           .trim()
         const category = inferCategoryClient(line, secret)
         keys.push({ name: labelPart.slice(0, 40) || (category + ' Key ' + (keys.length + 1)), category, secret, endpointId: '', allowAI: true, note: '' })
       }
       if (!hit && !urlMatches.length) {
         const kv = /^(?:export\s+)?(?:([^:=：]{1,36})[:=：]\s*)?["'`]?([A-Za-z0-9._-]{20,})["'`]?$/.exec(rest.trim())
         if (kv && !seenSecrets.has(kv[2])) {
           seenSecrets.add(kv[2])
           const category = inferCategoryClient(line, kv[2])
           const rawLabel = (kv[1] || '').replace(/^(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥)$/i, '').trim()
           keys.push({ name: rawLabel.slice(0, 40) || (category + ' Key ' + (keys.length + 1)), category, secret: kv[2], endpointId: '', allowAI: true, note: '' })
         }
       }
     }
     return { endpoints, keys }
   }

   /** 前端纯函数：把一整段多平台粘贴（如站名+URL+Key 连续多组）预览拆解成多个平台对象。 */
   function parseMultiProviderBulkClient(text, defaultCategory) {
     const src = String(text || '').trim()
     if (!src) return []
     const fallbackCat = String(defaultCategory || '').trim()
     const lines = src.split(/\r?\n/)
     const blocks = []
     let cur = []
     const flush = () => { if (cur.length) { blocks.push(cur); cur = [] } }
     const hasUrl = (ln) => /https?:\/\//i.test(ln)
     const hasKey = (ln) => {
       AK_BULK_KEY_RE.lastIndex = 0
       if (AK_BULK_KEY_RE.test(ln)) return true
       const clean = ln.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, '').trim()
       return /^(?:export\s+)?(?:[^:=：]{1,36}[:=：]\s*)?["'`]?[A-Za-z0-9._-]{24,}["'`]?$/.test(clean)
     }
     for (const rawLine of lines) {
       const line = rawLine.trim()
       if (!line || /^[-=—_]{3,}$/.test(line)) { flush(); continue }
       if (cur.some(hasUrl) && cur.some(hasKey) && !hasKey(line)) flush()
       cur.push(line)
     }
     flush()
     const out = []
     for (const blk of blocks) {
       const parsed = parseBulkApiInputClient(blk.join('\n'))
       if (!parsed.endpoints.length) continue
       let title = ''
       let catHint = ''
       for (const ln of blk) {
         if (hasUrl(ln) || hasKey(ln)) continue
         const clean = ln.replace(/^[#*\-\d.\s、：:]+/, '').trim()
         if (!clean) continue
         if (!title && clean.length <= 48) title = clean
         if (!catHint) {
           const inf = inferCategoryClient(clean, '')
           if (inf !== '大模型' || /大模型|对话|代码|llm|chat/i.test(clean)) catHint = inf
         }
       }
       if (!title) {
         try { title = new URL(parsed.endpoints[0].baseUrl).hostname } catch { title = '平台 ' + (out.length + 1) }
       }
       out.push({
         name: title.slice(0, 80),
         endpoints: parsed.endpoints,
         keys: parsed.keys.map((k, i) => {
           const c = fallbackCat || (k.category !== '大模型' ? k.category : (catHint || '大模型'))
           return { ...k, category: c, name: k.name && !/^大模型 Key \d+$/.test(k.name) ? k.name : (c + ' Key ' + (i + 1)) }
         }),
       })
     }
     return out
   }

   function emptyEndpointRow() {
     const id = 'ep-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
     return { _k: id, id, protocol: 'openai', label: '', baseUrl: '', probePath: '', headersText: '', showHeaders: false }
   }

   function emptyKeyRow() {
     return { _k: 'ak-' + Math.random().toString(36).slice(2, 8), id: '', name: '', category: '大模型', customCat: '', endpointId: '', secret: '', mask: '', allowAI: true, note: '', showSecret: false }
   }

   function ApiKeysPage({ state, run, notify, focus, expanded, onToggleExpand }) {
     const isExpanded = !!expanded
     const providers = Array.isArray(state && state.apiProviders) ? state.apiProviders : []
     const stats = (state && state.apiKeyStats) || { providers: providers.length, keys: 0, categories: [] }
     const [q, setQ] = useState('')
     const [cat, setCat] = useState('')
     const [revealed, setRevealed] = useState({})
     const [probing, setProbing] = useState({})
     const [busyAllProbe, setBusyAllProbe] = useState(false)
     const [copiedId, setCopiedId] = useState('')
     const [form, setForm] = useState(null)
     const [saving, setSaving] = useState(false)
     const [bulkOpen, setBulkOpen] = useState(false)
     const [bulkText, setBulkText] = useState('')
     const [focusId, setFocusId] = useState('')
     const [modelViewer, setModelViewer] = useState(null) // { providerId, keyId } 仅全屏态可用
     const [modelQ, setModelQ] = useState('')
     const [modelKind, setModelKind] = useState('')
     const [multiOpen, setMultiOpen] = useState(false)
     const [multiText, setMultiText] = useState('')
     const [multiCat, setMultiCat] = useState('')
     const [multiBusy, setMultiBusy] = useState(false)
     const [snipTarget, setSnipTarget] = useState('') // keyId 或 'm:' + modelId
     const [addModelOpen, setAddModelOpen] = useState(false)
     const [addModelVal, setAddModelVal] = useState('')
     const [pingingModel, setPingingModel] = useState({})
     const hideTimer = useRef(null)

     // 退出全屏时自动关闭模型浏览器（确保仅在全屏模式下展示）
     useEffect(() => {
       if (!isExpanded && modelViewer) setModelViewer(null)
     }, [isExpanded, modelViewer])

     // 模型查看器打开时优先拦截 Esc（先清搜索词，再关弹窗），避免误还原全屏窗口
     useEffect(() => {
       if (!isExpanded || !modelViewer || typeof window === 'undefined') return
       const onKey = (e) => {
         if (e.key !== 'Escape') return
         e.preventDefault()
         e.stopPropagation()
         if (modelQ) { setModelQ(''); return }
         setModelViewer(null)
       }
       window.addEventListener('keydown', onKey, true)
       return () => window.removeEventListener('keydown', onKey, true)
     }, [isExpanded, modelViewer, modelQ])

     const say = useCallback((t, meta) => { if (notify) notify(t, null, null, meta) }, [notify])

     // 展开明文 60 秒后自动重新掩码，避免忘关泄密
     const bumpAutoHide = useCallback((hasAny) => {
       if (hideTimer.current) { clearTimeout(hideTimer.current); hideTimer.current = null }
       if (!hasAny) return
       hideTimer.current = setTimeout(() => setRevealed({}), 60000)
     }, [])

     useEffect(() => () => {
       if (hideTimer.current) clearTimeout(hideTimer.current)
     }, [])

     useEffect(() => {
       if (!focus) return
       if (focus.query) setQ(String(focus.query))
       if (focus.providerId) setFocusId(String(focus.providerId))
     }, [focus])

     const allKeyIds = []
     for (const p of providers) for (const k of p.keys || []) allKeyIds.push(k.id)
     const allRevealed = allKeyIds.length > 0 && allKeyIds.every((id) => typeof revealed[id] === 'string')

     const toggleRevealAll = async () => {
       if (allRevealed) {
         setRevealed({})
         bumpAutoHide(false)
         return
       }
       const body = await run('apikey.reveal', { scope: 'all' })
       if (!writeOk(body)) { say('解密读取失败，请核对本机密钥', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed(map)
       bumpAutoHide(Object.keys(map).length > 0)
       say('已显示全部明文（60 秒后自动重新隐藏）')
     }

     const toggleRevealProvider = async (p) => {
       const ids = (p.keys || []).map((k) => k.id)
       if (!ids.length) return
       const open = ids.every((id) => typeof revealed[id] === 'string')
       if (open) {
         setRevealed((cur) => {
           const next = { ...cur }
           for (const id of ids) delete next[id]
           bumpAutoHide(Object.keys(next).length > 0)
           return next
         })
         return
       }
       const body = await run('apikey.reveal', { scope: 'provider', providerId: p.id })
       if (!writeOk(body)) { say('解密读取失败', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed((cur) => {
         const next = { ...cur, ...map }
         bumpAutoHide(Object.keys(next).length > 0)
         return next
       })
     }

     const toggleRevealKey = async (p, k) => {
       if (typeof revealed[k.id] === 'string') {
         setRevealed((cur) => {
           const next = { ...cur }
           delete next[k.id]
           bumpAutoHide(Object.keys(next).length > 0)
           return next
         })
         return
       }
       const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
       if (!writeOk(body)) { say('解密读取失败', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed((cur) => {
         const next = { ...cur, ...map }
         bumpAutoHide(Object.keys(next).length > 0)
         return next
       })
     }

     const doCopyKey = async (p, k) => {
       let text = revealed[k.id]
       if (!text) {
         const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('没拿到密钥，请重试', { tone: 'err' }); return }
         text = body.result && body.result.secrets && body.result.secrets[k.id]
       }
       if (!text) { say('密钥为空', { tone: 'err' }); return }
       if (!copySecret(text)) { say('剪贴板写入被拒绝，请点小眼睛手动复制', { tone: 'err' }); return }
       setCopiedId(k.id)
       setTimeout(() => setCopiedId((cur) => (cur === k.id ? '' : cur)), 1400)
       say('已复制「' + k.name + '」（30 秒后自动清空剪贴板）')
     }

     const copyUrl = (ep) => {
       copy(ep.baseUrl)
       setCopiedId(ep.id)
       setTimeout(() => setCopiedId((cur) => (cur === ep.id ? '' : cur)), 1400)
       say('已复制 Base URL')
     }

     const copyConfigSnippet = async (p, k, format, explicitModel) => {
       let secret = revealed[k.id]
       if (!secret) {
         const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('解密读取密钥失败，请重试', { tone: 'err' }); return }
         secret = body.result && body.result.secrets && body.result.secrets[k.id]
       }
       if (!secret) { say('密钥为空', { tone: 'err' }); return }
       const ep = (k.endpointId && (p.endpoints || []).find((e) => e.id === k.endpointId)) || (p.endpoints && p.endpoints[0]) || {}
       const pickedModel = explicitModel || (k.favoriteModels && k.favoriteModels[0]) || (k.customModels && k.customModels[0]) || (k.probe && k.probe.models && k.probe.models[0]) || ''
       const snippet = buildConfigSnippetClient(format, { endpoint: ep, apiKey: secret, model: pickedModel })
       if (!copySecret(snippet)) { say('剪贴板写入被拒绝', { tone: 'err' }); return }
       const tag = (format === 'env' ? '.env' : format === 'curl' ? 'curl' : 'Python')
       setSnipTarget('')
       say('已复制 ' + tag + ' 配置片段（含密钥，30 秒后自动清空剪贴板）')
     }

     const doMultiImport = async () => {
       if (multiBusy) return
       const txt = multiText.trim()
       if (!txt) { say('请先粘贴包含网址和 API Key 的文本', { tone: 'err' }); return }
       setMultiBusy(true)
       try {
         const body = await run('apikey.bulkImport', { text: txt, defaultCategory: multiCat })
         if (!writeOk(body)) { say((body && body.error) || '批量导入失败', { tone: 'err' }); return }
         const r = body.result || {}
         setMultiText('')
         setMultiOpen(false)
         const dupMsg = r.duplicateKeys ? ('，跳过重复 Key ' + r.duplicateKeys + ' 条') : ''
         say('已导入 ' + (r.addedProviders || 0) + ' 个平台、' + (r.addedKeys || 0) + ' 条密钥' + dupMsg)
       } finally {
         setMultiBusy(false)
       }
     }

     const toggleFavModel = async (p, k, modelId) => {
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, toggleFavorite: modelId })
       if (!writeOk(body)) { say('更新常用模型失败', { tone: 'err' }); return }
       const isNowFav = body.result && body.result.key && (body.result.key.favoriteModels || []).includes(modelId)
       say(isNowFav ? ('已标星常用：' + modelId) : ('已取消标星：' + modelId))
     }

     const submitCustomModel = async (p, k) => {
       const m = addModelVal.trim()
       if (!m) return
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, addCustomModel: m })
       if (!writeOk(body)) { say('添加模型失败', { tone: 'err' }); return }
       setAddModelVal('')
       setAddModelOpen(false)
       say('已补录模型：' + m)
     }

     const removeCustomModel = async (p, k, modelId) => {
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, removeCustomModel: modelId })
       if (!writeOk(body)) { say('移除自定义模型失败', { tone: 'err' }); return }
       say('已移除自定义模型：' + modelId)
     }

     const doPingModel = async (p, k, modelId) => {
       const pk = k.id + ':' + modelId
       if (pingingModel[pk]) return
       setPingingModel((cur) => ({ ...cur, [pk]: true }))
       try {
         const body = await run('apikey.pingModel', { providerId: p.id, keyId: k.id, model: modelId })
         if (!writeOk(body)) { say((body && body.error) || '模型实测失败', { tone: 'err' }); return }
         const pg = body.result && body.result.ping
         if (pg) {
           say(modelId + '：' + pg.message, pg.ok ? undefined : { tone: 'err' })
         }
       } finally {
         setPingingModel((cur) => { const n = { ...cur }; delete n[pk]; return n })
       }
     }

     const probeOne = async (p, k) => {
       if (probing[k.id]) return
       setProbing((cur) => ({ ...cur, [k.id]: true }))
       try {
         const body = await run('apikey.probe', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('测活请求失败', { tone: 'err' }); return }
         const r = body.result && body.result.results && body.result.results[0]
         if (r) say(k.name + '：' + r.message + (r.latencyMs ? ' (' + r.latencyMs + 'ms)' : ''), r.status === 'fail' ? { tone: 'err' } : undefined)
       } finally {
         setProbing((cur) => { const n = { ...cur }; delete n[k.id]; return n })
       }
     }

     const probeProvider = async (p) => {
       if (probing[p.id]) return
       setProbing((cur) => ({ ...cur, [p.id]: true }))
       try {
         const body = await run('apikey.probe', { scope: 'provider', providerId: p.id, category: cat || '' })
         if (!writeOk(body)) { say('测活失败', { tone: 'err' }); return }
         const sm = (body.result && body.result.summary) || { total: 0, ok: 0, limited: 0, fail: 0 }
         say(p.name + ' 测活完成：活跃 ' + sm.ok + (sm.limited ? ' · 限流 ' + sm.limited : '') + (sm.fail ? ' · 失效 ' + sm.fail : ''))
       } finally {
         setProbing((cur) => { const n = { ...cur }; delete n[p.id]; return n })
       }
     }

     const probeAll = async () => {
       if (busyAllProbe) return
       setBusyAllProbe(true)
       try {
         const body = await run('apikey.probe', { scope: 'all', category: cat || '' })
         if (!writeOk(body)) { say('批量测活失败', { tone: 'err' }); return }
         const sm = (body.result && body.result.summary) || { total: 0, ok: 0, limited: 0, fail: 0 }
         say('全部测活完成（' + sm.total + ' 条）：活跃 ' + sm.ok + (sm.limited ? ' · 限流 ' + sm.limited : '') + (sm.fail ? ' · 失效 ' + sm.fail : ''))
       } finally {
         setBusyAllProbe(false)
       }
     }

     const openCreate = () => {
       setBulkOpen(false)
       setBulkText('')
       setMultiOpen(false)
       setForm({
         id: '',
         name: '',
         note: '',
         consoleUrl: '',
         pinned: false,
         endpoints: [emptyEndpointRow()],
         keys: [emptyKeyRow()],
       })
     }

     const openEdit = (p) => {
       setBulkOpen(false)
       setBulkText('')
       setMultiOpen(false)
       setForm({
         id: p.id,
         name: p.name || '',
         note: p.note || '',
         consoleUrl: p.consoleUrl || '',
         pinned: !!p.pinned,
         endpoints: (p.endpoints && p.endpoints.length ? p.endpoints : [emptyEndpointRow()]).map((e) => {
           const hTxt = formatHeadersTextClient(e.headers)
           return {
             _k: e.id || ('ep-' + Math.random().toString(36).slice(2, 8)),
             id: e.id || '',
             protocol: e.protocol || 'openai',
             label: e.label || '',
             baseUrl: e.baseUrl || '',
             probePath: e.probePath || '',
             headersText: hTxt,
             showHeaders: !!hTxt,
           }
         }),
         keys: (p.keys || []).map((k) => {
           const isPreset = AK_CATEGORIES.includes(k.category)
           return {
             _k: k.id || ('ak-' + Math.random().toString(36).slice(2, 8)),
             id: k.id || '',
             name: k.name || '',
             category: isPreset ? k.category : '__custom__',
             customCat: isPreset ? '' : (k.category || ''),
             endpointId: k.endpointId || '',
             secret: '',
             mask: k.mask || '',
             allowAI: k.allowAI !== false,
             note: k.note || '',
             showSecret: false,
           }
         }),
       })
     }

     const applyBulkParse = () => {
       const parsed = parseBulkApiInputClient(bulkText)
       if (!parsed.endpoints.length && !parsed.keys.length) {
         say('没识别到网址或 API Key，请检查粘贴内容', { tone: 'err' })
         return
       }
       setForm((cur) => {
         if (!cur) return cur
         const keepEps = cur.endpoints.filter((e) => String(e.baseUrl || '').trim())
         const nextEps = keepEps.concat(parsed.endpoints.map((e) => {
           const epId = 'ep-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
           return {
             _k: epId,
             id: epId,
             protocol: e.protocol,
             label: e.label,
             baseUrl: e.baseUrl,
             probePath: '',
             headersText: '',
             showHeaders: false,
           }
         }))
         const keepKeys = cur.keys.filter((k) => k.id || String(k.secret || '').trim() || String(k.name || '').trim())
         const nextKeys = keepKeys.concat(parsed.keys.map((k) => {
           const isPreset = AK_CATEGORIES.includes(k.category)
           return {
             _k: 'ak-' + Math.random().toString(36).slice(2, 8),
             id: '',
             name: k.name,
             category: isPreset ? k.category : '__custom__',
             customCat: isPreset ? '' : k.category,
             endpointId: '',
             secret: k.secret,
             mask: '',
             allowAI: true,
             note: '',
             showSecret: false,
           }
         }))
         return {
           ...cur,
           endpoints: nextEps.length ? nextEps : [emptyEndpointRow()],
           keys: nextKeys.length ? nextKeys : [emptyKeyRow()],
         }
       })
       setBulkText('')
       setBulkOpen(false)
       say('已识别 ' + parsed.endpoints.length + ' 条 Base URL、' + parsed.keys.length + ' 条 API Key')
     }

     const saveForm = async () => {
       if (!form || saving) return
       const name = String(form.name || '').trim()
       if (!name) { say('请填写平台名称', { tone: 'err' }); return }
       const endpoints = (form.endpoints || [])
         .filter((e) => String(e.baseUrl || '').trim())
         .map((e) => ({
           id: e.id || undefined,
           protocol: e.protocol || 'openai',
           label: String(e.label || '').trim(),
           baseUrl: String(e.baseUrl || '').trim(),
           probePath: String(e.probePath || '').trim(),
           headers: parseHeadersTextClient(e.headersText),
         }))
       if (!endpoints.length) { say('至少需要填写一条 Base URL', { tone: 'err' }); return }

       const keys = []
       for (const k of form.keys || []) {
         const hasVal = !!(k.id || String(k.secret || '').trim() || String(k.name || '').trim())
         if (!hasVal) continue
         if (!k.id && !String(k.secret || '').trim()) {
           say('新增的 API Key 请填入密钥值', { tone: 'err' })
           return
         }
         const catVal = k.category === '__custom__' ? (String(k.customCat || '').trim() || '通用') : (k.category || '大模型')
         keys.push({
           id: k.id || undefined,
           name: String(k.name || '').trim(),
           category: catVal,
           endpointId: k.endpointId || '',
           secret: String(k.secret || '').trim(),
           allowAI: k.allowAI !== false,
           note: String(k.note || '').trim(),
         })
       }

       setSaving(true)
       try {
         const action = form.id ? 'apikey.provider.update' : 'apikey.provider.add'
         const payload = form.id
           ? { id: form.id, name, note: form.note, consoleUrl: String(form.consoleUrl || '').trim(), pinned: !!form.pinned, endpoints, keys }
           : { name, note: form.note, consoleUrl: String(form.consoleUrl || '').trim(), pinned: !!form.pinned, endpoints, keys }
         const body = await run(action, payload)
         if (!writeOk(body)) { say((body && body.error) || '保存失败，请检查输入', { tone: 'err' }); return }
         setForm(null)
         setRevealed({})
         say(form.id ? '已更新平台「' + name + '」' : '已添加平台「' + name + '」')
       } finally {
         setSaving(false)
       }
     }

     const ql = q.trim().toLowerCase()
     const shownWithHits = []
     for (const p of providers) {
       if (cat) {
         const hasCat = (p.keys || []).some((k) => k.category === cat)
         if (!hasCat) continue
       }
       const matchedModels = []
       if (ql) {
         for (const k of p.keys || []) {
           if (cat && k.category !== cat) continue
           for (const m of allModelsOfKeyClient(k)) {
             if (m.toLowerCase().includes(ql) && !matchedModels.includes(m)) matchedModels.push(m)
           }
         }
         const hay = [
           p.name, p.note, p.consoleUrl,
           ...(p.endpoints || []).map((e) => e.baseUrl + ' ' + e.label + ' ' + e.protocol),
           ...(p.keys || []).map((k) => k.name + ' ' + k.category + ' ' + k.note),
         ].join(' ').toLowerCase()
         if (!hay.includes(ql) && !matchedModels.length) continue
       }
       shownWithHits.push({ provider: p, matchedModels })
     }
     const multiPreview = multiOpen && multiText.trim() ? parseMultiProviderBulkClient(multiText, multiCat) : []

     const catOptions = [
       ...AK_CATEGORIES.map((c) => ({ value: c, label: c })),
       { value: '__custom__', label: '自定义标签…' },
     ]

     const statusView = (k) => {
       if (probing[k.id]) return { cls: '__dk_akstat', text: '测活中…', title: '正在请求探测接口' }
       if (!k.probe) return { cls: '__dk_akstat', text: '未测', title: '点击右侧闪电按钮测试是否活跃' }
       const st = k.probe.status
       if (st === 'ok') {
         const t = '活跃 ' + (k.probe.latencyMs || 0) + 'ms' + (k.probe.modelCount ? ' · ' + k.probe.modelCount + '模型' : '')
         return { cls: '__dk_akstat __dk_akstat--ok', text: t, title: k.probe.message || '活跃' }
       }
       if (st === 'limited') {
         return { cls: '__dk_akstat __dk_akstat--limited', text: '限流 429', title: k.probe.message || '触发限流' }
       }
       return {
         cls: '__dk_akstat __dk_akstat--fail',
         text: '失效' + (k.probe.httpStatus ? ' ' + k.probe.httpStatus : ''),
         title: k.probe.message || '不可用',
       }
     }

     return h(React.Fragment, null, [
       // 顶部搜索框
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', type: 'search',
           placeholder: '搜平台名、模型名（如 claude、flux、deepseek）、Base URL 或用途…',
           value: q,
           onChange: (e) => { setQ(e.target.value); setFocusId('') },
           onKeyDown: (e) => {
             if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') }
           },
         }),
         q ? h('button', { key: 'x', type: 'button', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),

       // 工具条:新建平台 + 批量导入多平台 + 全局小眼睛 + 一键全部测活
       h('div', { key: 'tb', className: '__dk_toolbar' }, [
         h('button', {
           key: 'add', type: 'button', className: '__dk_btn p',
           onClick: () => (form ? setForm(null) : openCreate()),
         }, form ? '收起表单' : [h(Ico, { key: 'i', name: 'plus', size: 14 }), ' 新平台']),
         h('button', {
           key: 'multi', type: 'button', className: '__dk_btn',
           title: '一次粘贴多个中转站 / 公益站（站名 + URL + Key），自动拆解并跳过重复 Key',
           onClick: () => { setForm(null); setMultiOpen((v) => !v) },
         }, [h(Ico, { key: 'i', name: 'upload', size: 14 }), multiOpen ? ' 收起导入' : ' 批量导入']),
         allKeyIds.length
           ? h('button', {
             key: 'eye', type: 'button', className: '__dk_btn',
             title: allRevealed ? '重新隐藏全部 API Key' : '解密并显示全部 API Key（60 秒自动隐藏）',
             onClick: toggleRevealAll,
           }, [h(Ico, { key: 'i', name: allRevealed ? 'eyeOff' : 'eye', size: 14 }), allRevealed ? ' 隐藏全部' : ' 全部显示'])
           : null,
         allKeyIds.length
           ? h('button', {
             key: 'probe', type: 'button', className: '__dk_btn', disabled: busyAllProbe,
             title: cat ? '测试当前「' + cat + '」分类下全部 Key 的活跃状态' : '一键零消耗测试全部 API Key 的活跃状态',
             onClick: probeAll,
           }, [h(Ico, { key: 'i', name: 'zap', size: 14 }), busyAllProbe ? ' 测活中…' : (cat ? ' 测活「' + cat + '」' : ' 全部测活')])
           : null,
       ]),

       // 批量导入多平台折叠卡片（支持 sk-/ms-/gy-sk-/AIza/.env 与多站空行分段，自动去重）
       multiOpen ? h('div', {
         key: 'multiForm', className: '__dk_form',
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMultiOpen(false) } },
       }, h('div', { className: '__dk_group' }, [
         h('div', { key: 'h', className: '__dk_grouph' }, [
           h('span', { key: 'a' }, '批量导入多个平台（自动识别站名、URL 与多前缀 Key，重复 Key 自动跳过）'),
           h('button', { key: 'x', type: 'button', className: '__dk_linkbtn', onClick: () => setMultiOpen(false) }, '收起'),
         ]),
         h('textarea', {
           key: 't', className: '__dk_input __dk_textarea', rows: 6, autoFocus: true,
           placeholder: '可直接整段粘贴多个平台（空行分段，支持 sk-/ms-/gy-sk-/AIza/.env），例如：\n示例公益站\nhttps://api.example.com/v1\nsk-xxxx...\n\n开源推理平台\nhttps://api.example.org/v1\nms-xxxx...',
           value: multiText,
           onChange: (e) => setMultiText(e.target.value),
         }),
         h('div', { key: 'catrow', className: '__dk_akrowh' }, [
           h('span', { key: 'l' }, '统一默认用途分类'),
           h('div', { key: 'cs', className: '__dk_groupchips', style: { padding: 0 } }, [
             h('button', { key: 'auto', type: 'button', className: '__dk_chip' + (!multiCat ? ' on' : ''), onClick: () => setMultiCat('') }, '自动识别'),
             ...AK_CATEGORIES.map((c) => h('button', {
               key: c, type: 'button', className: '__dk_chip' + (multiCat === c ? ' on' : ''),
               onClick: () => setMultiCat(multiCat === c ? '' : c),
             }, c)),
           ]),
         ]),
         multiPreview.length
           ? h('div', { key: 'pv', className: '__dk_akprev' }, [
             h('div', { key: 's' }, '预解析结果：识别到 ' + multiPreview.length + ' 个平台 · ' + multiPreview.reduce((n, x) => n + x.keys.length, 0) + ' 条密钥'),
             ...multiPreview.slice(0, 6).map((mp, idx) => h('div', { key: idx, className: '__dk_akprev_row' }, [
               h('span', { key: 'n', className: '__dk_akprev_n' }, mp.name + '（' + mp.keys.length + ' 条 Key）'),
               h('span', { key: 'u', className: '__dk_akprev_u' }, mp.endpoints[0] ? mp.endpoints[0].baseUrl : ''),
             ])),
             multiPreview.length > 6 ? h('div', { key: 'm' }, '… 另有 ' + (multiPreview.length - 6) + ' 个平台') : null,
           ])
           : null,
         h('div', { key: 'acts', className: '__dk_frow __dk_editacts' }, [
           h('span', { key: 'sp', className: '__dk_spacer' }),
           h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setMultiOpen(false) }, '取消'),
           h('button', {
             key: 'ok', type: 'button', className: '__dk_btn p', disabled: multiBusy || !multiText.trim(),
             onClick: doMultiImport,
           }, multiBusy ? '导入中…' : ('确认导入' + (multiPreview.length ? ' (' + multiPreview.length + ' 站)' : ''))),
         ]),
       ])) : null,

       // 用途分类筛选胶囊
       (stats.categories && stats.categories.length)
         ? h('div', { key: 'cats', className: '__dk_groupchips' }, [
           h('button', {
             key: 'all', type: 'button', className: '__dk_chip' + (!cat ? ' on' : ''),
             onClick: () => setCat(''),
           }, '全部 ' + stats.keys),
           ...stats.categories.map((c) => h('button', {
             key: c.name, type: 'button', className: '__dk_chip' + (cat === c.name ? ' on' : ''),
             onClick: () => setCat(cat === c.name ? '' : c.name),
           }, c.name + ' ' + c.count)),
         ])
         : null,

       // 新建 / 编辑平台表单
       form ? h('div', {
         key: 'form', className: '__dk_form',
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setForm(null) } },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [
             h('span', { key: 'a' }, form.id ? '编辑平台与密钥' : '新建 AI 平台'),
             h('button', {
               key: 'bk', type: 'button', className: '__dk_linkbtn',
               onClick: () => setBulkOpen((v) => !v),
             }, bulkOpen ? '收起批量识别' : '粘贴快速识别'),
           ]),
           bulkOpen ? h('div', { key: 'bulk', className: '__dk_akbulk' }, [
             h('textarea', {
               key: 't', className: '__dk_input __dk_textarea', rows: 4,
               placeholder: '把杂乱的 Base URL 和多条 API Key（支持 sk-/ms-/gy-sk-/AIza/.env）直接贴在这里，点识别自动拆入下方…',
               value: bulkText,
               onChange: (e) => setBulkText(e.target.value),
             }),
             h('div', { key: 'a', className: '__dk_frow', style: { marginTop: 0 } }, [
               h('button', { key: 'ok', type: 'button', className: '__dk_btn p', onClick: applyBulkParse }, '识别填入'),
               h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setBulkOpen(false) }, '取消'),
             ]),
           ]) : null,
           h('input', {
             key: 'name', className: '__dk_input', autoFocus: true,
             placeholder: '平台名称（如 OpenAI、DeepSeek、主力中转站、Nano Banana）',
             value: form.name,
             onChange: (e) => setForm((f) => ({ ...f, name: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
           }),
           h('input', {
             key: 'note', className: '__dk_input',
             placeholder: '备注（可选：适用模型说明、账单周期等）',
             value: form.note,
             onChange: (e) => setForm((f) => ({ ...f, note: e.target.value })),
           }),
           h('input', {
             key: 'console', className: '__dk_input', type: 'url',
             placeholder: '控制台 / 充值 / 签到网址（可选，留空自动使用 Base URL 根域名）',
             value: form.consoleUrl || '',
             onChange: (e) => setForm((f) => ({ ...f, consoleUrl: e.target.value })),
           }),

           // 多条 Base URL 编辑区
           h('div', { key: 'eph', className: '__dk_grouph', style: { marginTop: '4px' } }, [
             h('span', { key: 'a' }, 'Base URLs（支持多协议规范与自定义请求头）'),
             h('button', {
               key: 'add', type: 'button', className: '__dk_linkbtn',
               onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.concat([emptyEndpointRow()]) })),
             }, '+ 添加 Base URL'),
           ]),
           ...(form.endpoints || []).map((ep, idx) => h('div', { key: ep._k, className: '__dk_akrowbox' }, [
             h('div', { key: 'h', className: '__dk_akrowh' }, [
               h('span', { key: 'l' }, '接口 ' + (idx + 1)),
               h('div', { key: 'r', style: { display: 'flex', gap: '10px', alignItems: 'center' } }, [
                 h('button', {
                   key: 'hd', type: 'button', className: '__dk_linkbtn',
                   onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, showHeaders: !x.showHeaders } : x)) })),
                 }, ep.showHeaders ? '收起请求头' : '+ 自定义请求头'),
                 (form.endpoints || []).length > 1
                   ? h('button', {
                     key: 'rm', type: 'button', className: '__dk_linkbtn',
                     onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.filter((_, i) => i !== idx) })),
                   }, '移除')
                   : null,
               ]),
             ]),
             h('div', { key: 'g2', className: '__dk_akgrid2' }, [
               h(CraftSelect, {
                 key: 'proto',
                 value: ep.protocol,
                 options: AK_PROTOCOLS,
                 ariaLabel: '接口协议规范',
                 onChange: (val) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, protocol: val } : x)) })),
               }),
               h('input', {
                 key: 'lbl', className: '__dk_input',
                 placeholder: '规范别名（可选，默认用协议名）',
                 value: ep.label,
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })),
               }),
             ]),
             h('input', {
               key: 'url', className: '__dk_input', type: 'url',
               placeholder: 'Base URL（如 https://api.example.com/v1）',
               value: ep.baseUrl,
               onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, baseUrl: e.target.value } : x)) })),
               onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
             }),
             (ep.protocol === 'image' || ep.protocol === 'custom' || ep.probePath)
               ? h('input', {
                 key: 'pp', className: '__dk_input',
                 placeholder: '自定义测活路径（可选，如 /v1/models 或 /health）',
                 value: ep.probePath,
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, probePath: e.target.value } : x)) })),
               })
               : null,
             ep.showHeaders
               ? h('textarea', {
                 key: 'hdrs', className: '__dk_input __dk_textarea', rows: 2,
                 placeholder: '自定义请求头（每行一条 Key: Value，如 HTTP-Referer: https://myapp.com）',
                 value: ep.headersText || '',
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, headersText: e.target.value } : x)) })),
               })
               : null,
           ])),

           // 多条 API Key 编辑区
           h('div', { key: 'kh', className: '__dk_grouph', style: { marginTop: '4px' } }, [
             h('span', { key: 'a' }, 'API Keys（支持多条与用途分类）'),
             h('button', {
               key: 'add', type: 'button', className: '__dk_linkbtn',
               onClick: () => setForm((f) => ({ ...f, keys: f.keys.concat([emptyKeyRow()]) })),
             }, '+ 添加 API Key'),
           ]),
           ...(form.keys || []).map((k, idx) => {
             const epOptions = [{ value: '', label: '平台内全协议通用（默认）', sub: '按请求协议自动匹配 Base URL' }].concat(
               (form.endpoints || []).filter((e) => e.id).map((e, ei) => ({
                 value: e.id,
                 label: (e.label || AK_PROTO_LABELS[e.protocol] || ('接口 ' + (ei + 1))),
                 sub: e.baseUrl,
               }))
             )
             return h('div', { key: k._k, className: '__dk_akrowbox' }, [
               h('div', { key: 'h', className: '__dk_akrowh' }, [
                 h('span', { key: 'l' }, '密钥 ' + (idx + 1) + (k.mask ? ' · ' + k.mask : '')),
                 h('button', {
                   key: 'rm', type: 'button', className: '__dk_linkbtn',
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.filter((_, i) => i !== idx) })),
                 }, '移除'),
               ]),
               h('div', { key: 'g2', className: '__dk_akgrid2' }, [
                 h('input', {
                   key: 'nm', className: '__dk_input',
                   placeholder: '名称（如 Nano Banana 生图 / 主力对话）',
                   value: k.name,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) })),
                 }),
                 h(CraftSelect, {
                   key: 'cat',
                   value: k.category,
                   options: catOptions,
                   ariaLabel: '密钥用途分类',
                   onChange: (val) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, category: val } : x)) })),
                 }),
               ]),
               k.category === '__custom__'
                 ? h('input', {
                   key: 'cc', className: '__dk_input',
                   placeholder: '输入自定义用途分类（如 向量化 / 翻译）',
                   value: k.customCat,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, customCat: e.target.value } : x)) })),
                 })
                 : null,
               h('div', { key: 'ps', className: '__dk_akpass' }, [
                 h('input', {
                   key: 'sec', className: '__dk_input',
                   type: k.showSecret ? 'text' : 'password',
                   autoComplete: 'off',
                   placeholder: k.id ? ('留空保持原密钥不变（' + (k.mask || '已加密') + '）') : '粘贴 API Key（本机 AES-256 加密保存）',
                   value: k.secret,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, secret: e.target.value } : x)) })),
                   onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
                 }),
                 h('button', {
                   key: 'eye', type: 'button', className: '__dk_mini',
                   title: k.showSecret ? '隐藏输入' : '查看输入',
                   'aria-label': k.showSecret ? '隐藏输入' : '查看输入',
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, showSecret: !x.showSecret } : x)) })),
                 }, h(Ico, { name: k.showSecret ? 'eyeOff' : 'eye', size: 15 })),
               ]),
               epOptions.length > 1
                 ? h(CraftSelect, {
                   key: 'ep',
                   value: k.endpointId,
                   options: epOptions,
                   ariaLabel: '绑定 Base URL',
                   onChange: (val) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, endpointId: val } : x)) })),
                 })
                 : null,
               h('div', { key: 'ai', className: '__dk_akrowh' }, [
                 h('span', { key: 'l' }, '允许 AI 工具按需读取（用于调用生图/模型）'),
                 h('button', {
                   key: 'sw', type: 'button', role: 'switch', 'aria-checked': k.allowAI !== false,
                   className: '__dk_switch' + (k.allowAI !== false ? ' on' : ''),
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, allowAI: x.allowAI === false } : x)) })),
                 }),
               ]),
             ])
           }),

           h('div', { key: 'acts', className: '__dk_frow __dk_editacts' }, [
             h('button', {
               key: 'pin', type: 'button', className: '__dk_chip' + (form.pinned ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, pinned: !f.pinned })),
             }, [h(Ico, { key: 'i', name: 'pin', size: 12 }), form.pinned ? ' 已置顶' : ' 置顶']),
             h('span', { key: 'sp', className: '__dk_spacer' }),
             h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setForm(null) }, '取消'),
             h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: saving, onClick: saveForm }, saving ? '保存中…' : '保存平台'),
           ]),
         ]),
       ]) : null,

       // 平台卡片列表
       shownWithHits.length
         ? h('div', { key: 'list', className: '__dk_aklist' }, shownWithHits.map(({ provider: p, matchedModels }) => {
           const pKeys = (p.keys || []).filter((k) => !cat || k.category === cat)
           const allEps = p.endpoints || []
           const shownEps = isExpanded ? allEps : allEps.slice(0, 1)
           const hiddenEpCount = Math.max(0, allEps.length - shownEps.length)
           const epById = Object.fromEntries(allEps.map((e) => [e.id, e]))
           const cardRevealed = (p.keys || []).length > 0 && (p.keys || []).every((k) => typeof revealed[k.id] === 'string')
           const cUrl = consoleUrlOf(p)
           return h('div', {
             key: p.id,
             className: '__dk_akcard' + (focusId === p.id ? ' __dk_akcard--focus' : ''),
           }, [
             h('div', { key: 'hd', className: '__dk_akhead' }, [
               h('div', { key: 'l', className: '__dk_akhead_l' }, [
                 h('div', { key: 'n', className: '__dk_akname' }, [
                   p.pinned ? h('span', { key: 'p', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 13 })) : null,
                   h('span', { key: 't', className: '__dk_akname_t' }, ql ? highlight(p.name, ql) : p.name),
                 ]),
                 isExpanded && p.note ? h('div', { key: 'nt', className: '__dk_aknote' }, ql ? highlight(p.note, ql) : p.note) : null,
               ]),
               h('div', { key: 'r', className: '__dk_akhead_r' }, [
                 cUrl
                   ? h('a', {
                     key: 'con', className: '__dk_mini', href: cUrl, target: '_blank', rel: 'noopener noreferrer',
                     title: '打开平台控制台 / 充值签到（' + cUrl + '）', 'aria-label': '打开平台控制台',
                   }, h(Ico, { name: 'externalLink', size: 14 }))
                   : null,
                 (p.keys || []).length
                   ? h('button', {
                     key: 'eye', type: 'button', className: '__dk_mini' + (cardRevealed ? ' on' : ''),
                     title: cardRevealed ? '隐藏本平台全部密钥' : '查看本平台全部密钥',
                     'aria-label': cardRevealed ? '隐藏本平台全部密钥' : '查看本平台全部密钥',
                     onClick: () => toggleRevealProvider(p),
                   }, h(Ico, { name: cardRevealed ? 'eyeOff' : 'eye', size: 15 }))
                   : null,
                 (p.keys || []).length
                   ? h('button', {
                     key: 'pr', type: 'button', className: '__dk_mini', disabled: !!probing[p.id],
                     title: '一键测试本平台密钥活跃度', 'aria-label': '测试本平台密钥',
                     onClick: () => probeProvider(p),
                   }, h(Ico, { name: 'zap', size: 15 }))
                   : null,
                 h('button', {
                   key: 'ed', type: 'button', className: '__dk_mini', title: '编辑平台', 'aria-label': '编辑平台',
                   onClick: () => openEdit(p),
                 }, h(Ico, { name: 'edit', size: 14 })),
                 h(InlineConfirmBtn, {
                   key: 'del', icon: 'trash', size: 14, title: '删除平台', confirmText: '确认删除',
                   onConfirm: async () => {
                     const body = await run('apikey.provider.delete', { id: p.id })
                     if (!writeOk(body)) { say('没删掉，再试一次', { tone: 'err' }); return }
                     say('已删除平台「' + p.name + '」')
                   },
                 }),
               ]),
             ]),

             // 全局搜模型反查命中条（在顶部搜模型名时直接透出该站命中的模型胶囊，点一下直接复制 ID）
             matchedModels.length
               ? h('div', { key: 'mhit', className: '__dk_akchips' }, [
                 ...matchedModels.slice(0, isExpanded ? 6 : 3).map((mid) => h('button', {
                   key: mid, type: 'button', className: '__dk_akmchip __dk_akmchip--hit',
                   title: '点击复制模型 ID：' + mid,
                   onClick: () => { copy(mid); say('已复制模型 ID：' + mid) },
                 }, highlight(mid, ql))),
                 matchedModels.length > (isExpanded ? 6 : 3) && isExpanded && pKeys[0]
                   ? h('button', {
                     key: 'more', type: 'button', className: '__dk_akmchip',
                     onClick: () => { setModelQ(q.trim()); setModelKind(''); setAddModelOpen(false); setModelViewer({ providerId: p.id, keyId: pKeys[0].id }) },
                   }, '+' + (matchedModels.length - 6) + ' 查看全部')
                   : null,
               ])
               : null,

             // Base URLs 区域（缩略小窗只露首条 + 「+N 条规范」；全屏展示全部完整地址、探测路径与自定义请求头）
             h('div', { key: 'eps', className: '__dk_aksec' }, [
               h('div', { key: 'h', className: '__dk_aksech' }, [
                 h('span', { key: 'a' }, 'Base URLs'),
                 hiddenEpCount > 0
                   ? h('button', {
                     key: 'b', type: 'button', className: '__dk_akmore',
                     title: '放大到全屏查看全部 Base URL 与可选模型',
                     onClick: () => { if (onToggleExpand) onToggleExpand() },
                   }, '+' + hiddenEpCount + ' 条规范 · 全屏查看')
                   : h('span', { key: 'b' }, allEps.length + ' 条规范'),
               ]),
               h('div', { key: 'ls', className: '__dk_akinset' }, shownEps.map((ep) => h('div', { key: ep.id, className: '__dk_akep' }, [
                 h('span', { key: 'pr', className: '__dk_akproto' }, ep.label || AK_PROTO_LABELS[ep.protocol] || ep.protocol),
                 h('span', { key: 'u', className: '__dk_akurl', title: ep.baseUrl + (ep.probePath ? ' (探测: ' + ep.probePath + ')' : '') },
                   [ql ? highlight(ep.baseUrl, ql) : ep.baseUrl, isExpanded && ep.probePath ? ('  · 探测 ' + ep.probePath) : null]),
                 isExpanded && ep.headers && ep.headers.length
                   ? h('span', {
                     key: 'hd', className: '__dk_akhdrbadge',
                     title: ep.headers.map((x) => x.key + ': ' + x.value).join('\n'),
                   }, '+' + ep.headers.length + ' Header')
                   : null,
                 h('button', {
                   key: 'cp', type: 'button', className: '__dk_mini' + (copiedId === ep.id ? ' on' : ''),
                   title: '复制 Base URL', 'aria-label': '复制 Base URL',
                   onClick: () => copyUrl(ep),
                 }, h(Ico, { name: copiedId === ep.id ? 'check' : 'copy', size: 14 })),
               ]))),
             ]),

             // API Keys 区域
             h('div', { key: 'ks', className: '__dk_aksec' }, [
               h('div', { key: 'h', className: '__dk_aksech' }, [
                 h('span', { key: 'a' }, 'API Keys'),
                 h('span', { key: 'b' }, pKeys.length + ' 条' + (cat ? ' · ' + cat : '')),
               ]),
               pKeys.length
                 ? h('div', { key: 'ls', className: '__dk_akinset' }, pKeys.map((k) => {
                   const isOpen = typeof revealed[k.id] === 'string'
                   const st = statusView(k)
                   const boundEp = k.endpointId ? epById[k.endpointId] : null
                   const allM = allModelsOfKeyClient(k)
                   const modelNum = allM.length || (k.probe && Number(k.probe.modelCount)) || 0
                   const favs = Array.isArray(k.favoriteModels) ? k.favoriteModels : []
                   const quotaLabel = k.probe && k.probe.quota && k.probe.quota.label
                   const snipOpen = snipTarget === k.id
                   return h('div', { key: k.id, className: '__dk_akkey' }, [
                     h('div', { key: 'top', className: '__dk_akkey_top' }, [
                       h('div', { key: 'm', className: '__dk_akkey_meta' }, [
                         h('span', { key: 'nm', className: '__dk_akkey_name' }, ql ? highlight(k.name, ql) : k.name),
                         h('span', { key: 'ct', className: '__dk_akcat' + (k.category === '生图' ? ' __dk_akcat--img' : '') }, k.category),
                         isExpanded && boundEp ? h('span', { key: 'ep', className: '__dk_akai' }, boundEp.label) : null,
                         isExpanded
                           ? h('span', {
                             key: 'ai',
                             className: '__dk_akai' + (k.allowAI === false ? ' __dk_akai--off' : ''),
                             title: k.allowAI === false ? '已禁止 AI 工具读取或测活' : '允许 AI 工具按需读取',
                           }, k.allowAI === false ? '仅手动' : 'AI 可读')
                           : null,
                       ]),
                       h('div', { key: 'stw', className: '__dk_akstatwrap' }, [
                         quotaLabel
                           ? h('span', { key: 'q', className: '__dk_akquota', title: '测活时探测到的剩余额度' }, quotaLabel)
                           : null,
                         h('span', { key: 'st', className: st.cls, title: st.title }, [
                           h('i', { key: 'd', className: '__dk_akdot' }),
                           st.text,
                         ]),
                       ]),
                     ]),
                     isExpanded && k.note ? h('div', { key: 'kn', className: '__dk_aksub' }, k.note) : null,
                     isExpanded && favs.length
                       ? h('div', { key: 'favs', className: '__dk_akchips' }, favs.slice(0, 4).map((fm) => h('button', {
                         key: fm, type: 'button', className: '__dk_akmchip __dk_akmchip--star',
                         title: '常用标星模型（点击复制 ID）：' + fm,
                         onClick: () => { copy(fm); say('已复制常用模型：' + fm) },
                       }, [h(Ico, { key: 'i', name: 'star', size: 11 }), fm])))
                       : null,
                     h('div', { key: 'bot', className: '__dk_akkey_bot' }, [
                       h('span', {
                         key: 'v',
                         className: '__dk_akval' + (isOpen ? ' __dk_akval--open' : ''),
                         title: isOpen ? '已显示明文（点击右侧眼睛可隐藏）' : '默认脱敏显示，点击小眼睛查看明文',
                       }, isOpen ? revealed[k.id] : (k.mask || '••••')),
                       h('div', { key: 'acts', className: '__dk_akacts' }, [
                         isExpanded
                           ? h('button', {
                             key: 'mdls', type: 'button', className: '__dk_akmbtn',
                             title: modelNum > 0 ? '全屏查看可选模型、标星常用、单模型实测或复制配置' : '全屏管理或手动补录该站模型',
                             onClick: () => { setModelQ(''); setModelKind(''); setAddModelOpen(false); setSnipTarget(''); setModelViewer({ providerId: p.id, keyId: k.id }) },
                           }, [h(Ico, { key: 'i', name: 'list', size: 12 }), modelNum > 0 ? ('查看模型 (' + modelNum + ')') : '模型管理'])
                           : null,
                         h('button', {
                           key: 'sn', type: 'button', className: '__dk_mini' + (snipOpen ? ' on' : ''),
                           title: '一键复制开箱即用配置（.env / curl / Python）', 'aria-label': '复制配置片段',
                           onClick: () => setSnipTarget(snipOpen ? '' : k.id),
                         }, h(Ico, { name: 'terminal', size: 14 })),
                         h('button', {
                           key: 'eye', type: 'button', className: '__dk_mini' + (isOpen ? ' on' : ''),
                           title: isOpen ? '隐藏明文' : '查看明文', 'aria-label': isOpen ? '隐藏明文' : '查看明文',
                           onClick: () => toggleRevealKey(p, k),
                         }, h(Ico, { name: isOpen ? 'eyeOff' : 'eye', size: 15 })),
                         h('button', {
                           key: 'cp', type: 'button', className: '__dk_mini' + (copiedId === k.id ? ' on' : ''),
                           title: '复制密钥明文', 'aria-label': '复制密钥明文',
                           onClick: () => doCopyKey(p, k),
                         }, h(Ico, { name: copiedId === k.id ? 'check' : 'copy', size: 14 })),
                         h('button', {
                           key: 'zb', type: 'button', className: '__dk_mini', disabled: !!probing[k.id],
                           title: '测试该密钥是否活跃（零消耗）', 'aria-label': '测试活跃',
                           onClick: () => probeOne(p, k),
                         }, h(Ico, { name: 'zap', size: 14 })),
                       ]),
                     ]),
                     snipOpen
                       ? h('div', { key: 'snbar', className: '__dk_aksnipbar' }, [
                         h('span', { key: 'l', className: '__dk_aksnip_l' }, '一键复制配置：'),
                         h('button', { key: 'env', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'env') }, '.env'),
                         h('button', { key: 'curl', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'curl') }, 'curl'),
                         h('button', { key: 'py', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'python') }, 'Python'),
                       ])
                       : null,
                   ])
                 }))
                 : h('div', { key: 'ek', className: '__dk_hint', style: { padding: '4px 2px' } }, '该平台暂无 API Key，点右上角编辑添加。'),
             ]),
           ])
         }))
         : h('div', { key: 'empty', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, q || cat ? '没有匹配的 API 平台' : '还没有添加 API 平台'),
           h('div', { key: 'h', className: '__dk_note' },
             q || cat
               ? '换个关键词或点「全部」查看所有平台。'
               : '把大模型和生图平台的 Base URL、多条 API Key 统一收在这里，AES-256 加密存放，一键测活，还能授权 AI 直接调用。'),
           !q && !cat
             ? h('div', { key: 'a', className: '__dk_emptyact' }, [
               h('button', { key: 'b', type: 'button', className: '__dk_btn p', onClick: openCreate }, '+ 新建第一个平台'),
             ])
             : null,
         ]),

       // 全屏专属「查看可选模型」浮层面板（Portal 到 document.body，支持标星置顶、手动补录、单模型实测与配置复制）
       isExpanded && modelViewer ? (() => {
         const vp = providers.find((x) => x.id === modelViewer.providerId)
         const vk = vp && (vp.keys || []).find((x) => x.id === modelViewer.keyId)
         if (!vp || !vk) return null
         const favSet = new Set(Array.isArray(vk.favoriteModels) ? vk.favoriteModels : [])
         const customSet = new Set(Array.isArray(vk.customModels) ? vk.customModels : [])
         const pingMap = (vk.probe && vk.probe.modelPings && typeof vk.probe.modelPings === 'object') ? vk.probe.modelPings : {}
         const models = allModelsOfKeyClient(vk)
         const kindCounts = new Map()
         const enriched = models.map((id) => {
           const kind = classifyModelKindClient(id)
           kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1)
           return { id, kind, fav: favSet.has(id), custom: customSet.has(id), ping: pingMap[id] || null }
         })
         const favCount = enriched.filter((m) => m.fav).length
         const kindOrder = ['对话', '生图', '推理', '嵌入', '视频', '语音'].filter((k2) => kindCounts.has(k2))
         const mq = modelQ.trim().toLowerCase()
         const visibleModels = enriched.filter((m) => {
           if (modelKind === '__fav__' && !m.fav) return false
           if (modelKind && modelKind !== '__fav__' && m.kind !== modelKind) return false
           if (mq && !m.id.toLowerCase().includes(mq)) return false
           return true
         })
         const copyModelId = (id) => {
           copy(id)
           setCopiedId('m:' + id)
           setTimeout(() => setCopiedId((cur) => (cur === ('m:' + id) ? '' : cur)), 1400)
           say('已复制模型 ID：' + id)
         }
         const dialog = h('div', {
           key: 'mviewer', className: '__dk_akm_mask',
           role: 'dialog', 'aria-modal': 'true', 'aria-label': vp.name + ' 可选模型列表',
           onClick: (e) => { if (e.target === e.currentTarget) setModelViewer(null) },
         }, h('div', { className: '__dk_akm_sheet' }, [
           h('div', { key: 'h', className: '__dk_akm_head' }, [
             h('div', { key: 'l', className: '__dk_akm_head_l' }, [
               h('div', { key: 't', className: '__dk_akm_title' }, vp.name + ' · 可选模型'),
               h('div', { key: 's', className: '__dk_akm_sub' },
                 vk.name + ' · 共 ' + (models.length || (vk.probe && vk.probe.modelCount) || 0) + ' 个模型'
                 + (favCount ? ' · ' + favCount + ' 个常用' : '')
                 + (vk.probe && vk.probe.quota && vk.probe.quota.label ? ' · ' + vk.probe.quota.label : '')
                 + (vk.probe && vk.probe.checkedAt ? ' · 测活于 ' + fmtWhen(vk.probe.checkedAt) : '')),
             ]),
             h('div', { key: 'r', className: '__dk_akm_head_r' }, [
               h('button', {
                 key: 'addm', type: 'button', className: '__dk_btn',
                 title: '手动补录接口未返回或自定义别名模型',
                 onClick: () => setAddModelOpen((v) => !v),
               }, [h(Ico, { key: 'i', name: 'plus', size: 13 }), ' 补录模型']),
               h('button', {
                 key: 'rf', type: 'button', className: '__dk_btn', disabled: !!probing[vk.id],
                 title: '重新拉取该接口的最新模型列表与额度',
                 onClick: () => probeOne(vp, vk),
               }, [h(Ico, { key: 'i', name: 'zap', size: 13 }), probing[vk.id] ? ' 刷新中…' : ' 刷新列表']),
               h('button', {
                 key: 'x', type: 'button', className: '__dk_icobtn', title: '关闭 (Esc)', 'aria-label': '关闭模型列表',
                 onClick: () => setModelViewer(null),
               }, h(Ico, { name: 'x', size: 17 })),
             ]),
           ]),
           h('div', { key: 't', className: '__dk_akm_tools' }, [
             h('div', { key: 'sq', className: '__dk_qwrap' }, [
               h('input', {
                 key: 'i', className: '__dk_input', type: 'search', autoFocus: !addModelOpen,
                 placeholder: '搜索模型名（如 deepseek、claude、gemini、qwen、flux、image）…',
                 value: modelQ,
                 onChange: (e) => setModelQ(e.target.value),
               }),
               modelQ ? h('button', { key: 'c', type: 'button', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setModelQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
             ]),
             addModelOpen
               ? h('div', { key: 'addb', className: '__dk_akm_addbar' }, [
                 h('input', {
                   key: 'ai', className: '__dk_input', autoFocus: true,
                   placeholder: '输入模型 ID（如 gemini-2.5-flash-image 或自定义模型别名）后回车…',
                   value: addModelVal,
                   onChange: (e) => setAddModelVal(e.target.value),
                   onKeyDown: (e) => {
                     if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); submitCustomModel(vp, vk) }
                   },
                 }),
                 h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: !addModelVal.trim(), onClick: () => submitCustomModel(vp, vk) }, '添加'),
                 h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => { setAddModelOpen(false); setAddModelVal('') } }, '取消'),
               ])
               : null,
             h('div', { key: 'bar', className: '__dk_akm_bar' }, [
               (kindOrder.length > 1 || favCount > 0)
                 ? h('div', { key: 'ks', className: '__dk_groupchips' }, [
                   h('button', {
                     key: 'all', type: 'button', className: '__dk_chip' + (!modelKind ? ' on' : ''),
                     onClick: () => setModelKind(''),
                   }, '全部 ' + models.length),
                   favCount > 0
                     ? h('button', {
                       key: 'fav', type: 'button', className: '__dk_chip' + (modelKind === '__fav__' ? ' on' : ''),
                       onClick: () => setModelKind(modelKind === '__fav__' ? '' : '__fav__'),
                     }, [h(Ico, { key: 'i', name: 'star', size: 11 }), ' 常用 ' + favCount])
                     : null,
                   ...kindOrder.map((kd) => h('button', {
                     key: kd, type: 'button', className: '__dk_chip' + (modelKind === kd ? ' on' : ''),
                     onClick: () => setModelKind(modelKind === kd ? '' : kd),
                   }, kd + ' ' + kindCounts.get(kd))),
                 ])
                 : h('span', { key: 'ks' }),
               models.length
                 ? h('span', { key: 'st', className: '__dk_akm_stat' },
                   (visibleModels.length === models.length ? ('共 ' + models.length + ' 个') : ('命中 ' + visibleModels.length + ' / ' + models.length + ' 个'))
                   + ' · 点模型名复制 ID · 实测发 1 token 验渠')
                 : null,
             ]),
           ]),
           h('div', { key: 'b', className: '__dk_akm_body' }, models.length
             ? (visibleModels.length
               ? h('div', { className: '__dk_akm_grid' }, visibleModels.map((m) => {
                 const isCopied = copiedId === ('m:' + m.id)
                 const pingKey = vk.id + ':' + m.id
                 const isPinging = !!pingingModel[pingKey]
                 const canPing = m.kind !== '生图' && m.kind !== '视频'
                 const mSnipOpen = snipTarget === ('m:' + m.id)
                 return h('div', {
                   key: m.id,
                   className: '__dk_akm_row' + (m.fav ? ' __dk_akm_row--star' : '') + (isCopied ? ' __dk_akm_row--copied' : ''),
                 }, [
                   h('div', { key: 'tp', className: '__dk_akm_top' }, [
                     h('button', {
                       key: 'main', type: 'button', className: '__dk_akm_main',
                       title: '点击复制模型 ID：' + m.id,
                       onClick: () => copyModelId(m.id),
                     }, [
                       h('span', { key: 'k', className: '__dk_akm_kind' + (m.kind === '生图' ? ' __dk_akm_kind--img' : '') }, m.kind),
                       m.custom ? h('span', { key: 'cu', className: '__dk_akm_kind __dk_akm_kind--custom' }, '补录') : null,
                       h('span', { key: 'id', className: '__dk_akm_id' }, mq ? highlight(m.id, mq) : m.id),
                     ]),
                     h('div', { key: 'acts', className: '__dk_akm_acts' }, [
                       h('button', {
                         key: 'st', type: 'button',
                         className: '__dk_akm_ico' + (m.fav ? ' __dk_akm_ico--star' : ''),
                         title: m.fav ? '取消常用标星' : '标星为常用模型（置顶并优先推荐给 AI）',
                         'aria-label': m.fav ? '取消标星' : '标星常用模型',
                         onClick: () => toggleFavModel(vp, vk, m.id),
                       }, h(Ico, { name: 'star', size: 14 })),
                       canPing
                         ? h('button', {
                           key: 'pg', type: 'button', className: '__dk_akm_pingbtn', disabled: isPinging,
                           title: '手动发送 1 token 最小请求验证该模型渠道是否真正可用',
                           onClick: () => doPingModel(vp, vk, m.id),
                         }, isPinging ? '测中…' : '实测')
                         : null,
                       h('button', {
                         key: 'sn', type: 'button', className: '__dk_akm_ico' + (mSnipOpen ? ' __dk_akm_ico--ok' : ''),
                         title: '复制带此模型的配置片段（.env / curl / Python）', 'aria-label': '复制此模型配置',
                         onClick: () => setSnipTarget(mSnipOpen ? '' : ('m:' + m.id)),
                       }, h(Ico, { name: 'terminal', size: 13 })),
                       h('button', {
                         key: 'cp', type: 'button', className: '__dk_akm_ico' + (isCopied ? ' __dk_akm_ico--ok' : ''),
                         title: '复制模型 ID', 'aria-label': '复制模型 ID',
                         onClick: () => copyModelId(m.id),
                       }, h(Ico, { name: isCopied ? 'check' : 'copy', size: 13 })),
                       m.custom
                         ? h('button', {
                           key: 'rm', type: 'button', className: '__dk_akm_ico',
                           title: '移除手动补录的模型', 'aria-label': '移除自定义模型',
                           onClick: () => removeCustomModel(vp, vk, m.id),
                         }, h(Ico, { name: 'x', size: 13 }))
                         : null,
                     ]),
                   ]),
                   m.ping
                     ? h('div', { key: 'pm', className: '__dk_akm_meta' }, [
                       h('span', { key: 's', className: m.ping.ok ? '__dk_akm_ping--ok' : '__dk_akm_ping--fail' }, m.ping.message),
                       m.ping.checkedAt ? h('span', { key: 't' }, fmtWhen(m.ping.checkedAt)) : null,
                     ])
                     : null,
                   mSnipOpen
                     ? h('div', { key: 'msb', className: '__dk_aksnipbar' }, [
                       h('span', { key: 'l', className: '__dk_aksnip_l' }, '复制配置：'),
                       h('button', { key: 'env', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'env', m.id) }, '.env'),
                       h('button', { key: 'curl', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'curl', m.id) }, 'curl'),
                       h('button', { key: 'py', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'python', m.id) }, 'Python'),
                     ])
                     : null,
                 ])
               }))
               : h('div', { className: '__dk_empty' }, '没有匹配「' + modelQ.trim() + '」的模型。'))
             : h('div', { className: '__dk_empty' }, [
               h('div', { key: 't', className: '__dk_emptytitle' }, '暂未缓存模型名称列表'),
               h('div', { key: 'h', className: '__dk_note' }, '点一下重新测活拉取接口模型，或点右上角「补录模型」手动添加。'),
               h('div', { key: 'a', className: '__dk_emptyact' }, [
                 h('button', {
                   key: 'r', type: 'button', className: '__dk_btn p', disabled: !!probing[vk.id],
                   onClick: () => probeOne(vp, vk),
                 }, probing[vk.id] ? '正在测活拉取…' : '立即测活拉取模型'),
               ]),
             ])),
         ]))
         if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) {
           return ReactDOM.createPortal(dialog, document.body)
         }
         return dialog
       })() : null,
     ])
   }
