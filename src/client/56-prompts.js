   // ---------------------------------------------------------------- 跑图提示词工作台(工作模式)
   const PROMPT_PRESET_CATEGORIES = ['像素化', '海报设计', '角色立绘', '风格转绘', '修图重绘', '画师与画风', '质感与光影', '通用模板']
   const PROMPT_PRESET_MODELS = ['通用', 'Nano Banana', 'Flux', 'NAI V5', 'Midjourney', 'SDXL', '即梦 / Seedream', 'GPT-Image']
   const PROMPT_VAR_RE = /\{\{\s*([^{}:：\n]{1,32}?)(?:\s*[:：]\s*([^{}\n]{0,120}))?\s*\}\}/g
   const PROMPT_CONCEPTS_CLIENT = [
     [/16-?bit|8-?bit|pixel\s*art|像素画|像素化|像素风|像素/i, '像素化'],
     [/sprite|游戏素材|精灵图/i, '游戏精灵'],
     [/swiss\s*grid|网格排版|版式/i, '网格排版'],
     [/editorial|杂志风|画报/i, '画报风'],
     [/poster|海报/i, '海报设计'],
     [/typography|字体设计|主标题/i, '字体排版'],
     [/character\s*sheet|三视图|设定集/i, '角色三视图'],
     [/portrait|立绘|人像|肖像/i, '角色立绘'],
     [/cyberpunk|赛博朋克|赛博/i, '赛博朋克'],
     [/watercolor|水彩/i, '水彩风'],
     [/oil\s*painting|油画|厚涂/i, '油画厚涂'],
     [/ink\s*wash|国风|水墨|古风/i, '国风水墨'],
     [/anime|二次元|日系插画|动漫/i, '二次元插画'],
     [/film\s*grain|胶片|复古电影|cinematic|电影感/i, '电影质感'],
     [/clay|粘土|盲盒|chibi|q版/i, '3D 粘土风'],
     [/isometric|等距|微缩箱庭|微缩/i, '微缩等距'],
     [/minimalist|极简|留白|negative\s*space/i, '极简留白'],
     [/icon|图标|app\s*icon|logo/i, '图标设计'],
     [/product|产品摄影|静物|商业摄影/i, '产品摄影'],
     [/restoration|upscale|detail\s*enhancement|高清|重绘|修复|放大/i, '高清重绘'],
     [/remove\s*background|抠图|去背景|白底/i, '纯底抠图'],
     [/natural\s*light|window\s*light|自然光|体积光|明暗对照|光影/i, '自然光影'],
     [/artist:|画师串/i, '画师画风串'],
   ]
   const PROMPT_EN_STOP_CLIENT = new Set([
     'the', 'and', 'for', 'with', 'into', 'from', 'that', 'this', 'your', 'our', 'are', 'was', 'were', 'has', 'have',
     'convert', 'create', 'generate', 'make', 'draw', 'render', 'design', 'image', 'photo', 'picture', 'style', 'art',
     'masterpiece', 'best', 'quality', 'highres', 'ultra', 'detailed', 'highly', 'amazing', 'very', 'aesthetic',
     '8k', '4k', 'uhd', 'hdr', 'raw', 'sharp', 'focus', 'clean', 'nice', 'good', 'great', 'beautiful', 'featuring',
     'subject', 'original', 'keeping', 'preserve', 'preserving', 'strictly', 'authentic', 'crisp', 'subtle', 'fine',
   ])
   const PROMPT_ZH_LEAD_CLIENT = /^(?:请|帮我|麻烦|给我|把|将|把这张图|把图片|把画面|将图片|将画面|生成|绘制|画一张|画一个|做一张|做一个|设计一张|设计一个|转换为?|变成|转为)+/

   function inferPromptCategoryClient(prompt) {
     const all = String(prompt || '').toLowerCase()
     if (/像素|pixel\s*art|sprite|16-bit|8-bit|点阵|低分辨率像素/.test(all)) return '像素化'
     if (/海报|poster|排版|typography|字体设计|封面|banner|kv|宣传|平面设计|展板/.test(all)) return '海报设计'
     if (/立绘|角色|人设|character\s*sheet|三视图|portrait|oc|全身像|半身像|人物/.test(all)) return '角色立绘'
     if (/重绘|修图|高清|放大|upscale|inpaint|去水印|去背景|抠图|换装|局部修改|修复/.test(all)) return '修图重绘'
     if (/转绘|风格化|style\s*transfer|赛博|水彩|油画|厚涂|日系|二次元|国风|胶片|粘土|3d\s*盲盒/.test(all)) return '风格转绘'
     if (/画师|artist:|画风串|::|masterpiece|nai/.test(all)) return '画师与画风'
     if (/光影|质感|布光|lighting|cinematic|明暗|体积光|镜头|构图|景深/.test(all)) return '质感与光影'
     return '通用模板'
   }

   function inferPromptTitleClient(prompt, category, summary) {
     const raw = String(prompt || '').trim()
     const sum = String(summary || '').trim()
     if (sum) {
       const cs = sum.replace(PROMPT_ZH_LEAD_CLIENT, '').replace(/[，。；,.;:：!！?？].*$/, '').trim()
       if (cs.length >= 2 && cs.length <= 22) return cs
     }
     if (!raw) return ''
     const cleaned = raw
       .replace(/\{\{[^{}]*\}\}/g, ' ')
       .replace(/\b\d+(?:\.\d+)?::/g, ' ')
       .replace(/::/g, ' ')
       .replace(/https?:\/\/\S+/gi, ' ')
       .replace(/\s+/g, ' ')
       .trim()
     const concepts = []
     for (const [re, label] of PROMPT_CONCEPTS_CLIENT) {
       if (re.test(cleaned) && !concepts.includes(label)) {
         concepts.push(label)
         if (concepts.length >= 2) break
       }
     }
     if (concepts.length >= 2) return concepts.join(' · ')
     const zhChunks = cleaned
       .split(/[\r\n，。；、,.;|]+/)
       .map((s) => s.trim().replace(PROMPT_ZH_LEAD_CLIENT, '').replace(/^(?:的|一种|一个|一张|标准)+/, '').trim())
       .filter((s) => /[\u4e00-\u9fa5]{2,}/.test(s) && !/^(?:高质量|超高清|大师级|杰作|细节丰富|高分辨率)$/.test(s))
     if (zhChunks.length) {
       const lead = zhChunks[0].slice(0, 14).trim()
       if (concepts.length === 1 && !lead.includes(concepts[0])) return (concepts[0] + ' · ' + lead).slice(0, 24)
       return lead
     }
     const enWords = []
     for (const w of cleaned.toLowerCase().replace(/[^a-z0-9\-\s]/g, ' ').split(/\s+/)) {
       if (!w || w.length < 3 || /^\d+$/.test(w) || PROMPT_EN_STOP_CLIENT.has(w)) continue
       if (!enWords.includes(w)) {
         enWords.push(w)
         if (enWords.length >= 3) break
       }
     }
     const enPhrase = enWords.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
     if (concepts.length === 1) return enPhrase ? (concepts[0] + ' · ' + enPhrase).slice(0, 26) : concepts[0]
     if (enPhrase) {
       const cat = category || inferPromptCategoryClient(raw)
       return (cat && cat !== '通用模板' ? cat + ' · ' + enPhrase : enPhrase).slice(0, 26)
     }
     return cleaned.slice(0, 18)
   }

   function extractPromptVarsClient(text) {
     const raw = String(text || '')
     const seen = new Set()
     const out = []
     let m
     PROMPT_VAR_RE.lastIndex = 0
     while ((m = PROMPT_VAR_RE.exec(raw)) !== null) {
       const name = String(m[1] || '').trim()
       if (!name || seen.has(name)) continue
       seen.add(name)
       out.push({ name, defaultValue: String(m[2] || '').trim() })
     }
     return out
   }

   function renderPromptClient(text, values) {
     const raw = String(text || '')
     const map = values && typeof values === 'object' ? values : {}
     return raw.replace(PROMPT_VAR_RE, (full, rawName, rawDef) => {
       const name = String(rawName || '').trim()
       const v = map[name]
       if (v !== undefined && String(v).trim() !== '') return String(v).trim()
       const def = String(rawDef || '').trim()
       if (def) return def
       return full
     })
   }

   async function copyPromptText(text) {
     const val = String(text || '')
     if (!val) return false
     try {
       await navigator.clipboard.writeText(val)
       return true
     } catch { /* 降级到选中复制 */ }
     try {
       const ta = document.createElement('textarea')
       ta.value = val
       ta.setAttribute('readonly', '')
       ta.style.position = 'fixed'
       ta.style.top = '-1000px'
       ta.style.opacity = '0'
       document.body.appendChild(ta)
       ta.select()
       const ok = document.execCommand('copy')
       document.body.removeChild(ta)
       return !!ok
     } catch { return false }
   }

   /** 判断用途摘要是否和正文开头重复(避免卡片上下两块显示同一句话)。 */
   function summaryIsDistinct(summary, prompt) {
     const s = String(summary || '').trim().replace(/…$/, '').replace(/\s+/g, ' ')
     if (!s) return false
     const p = String(prompt || '').trim().replace(/\s+/g, ' ')
     if (!p) return true
     const head = s.slice(0, 14)
     return head.length >= 4 && !p.startsWith(head)
   }

   function PromptsPage({ state, run, notify, focus, onCopied }) {
     const prompts = (state && state.prompts) || []
     const trashed = (state && state.trashedPrompts) || []
     const categories = (state && state.promptCategories && state.promptCategories.categories) || []
     const ungrouped = (state && state.promptCategories && state.promptCategories.ungrouped) || 0
     const allFiles = (state && state.files) || []
     const isDesktop = typeof window !== 'undefined' && !!window.__DK_DESKTOP__
     const autoHide = !(state && state.settings && state.settings.promptAutoHide === false)

     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     const [cat, setCat] = useState('')               // '' = 全部, '__pinned' = 置顶, '\u0000' = 未分类
     const [sortBy, setSortBy] = useState('hot')      // hot | recent
     const [view, setView] = useState('all')          // all | trash
     const [activeIdx, setActiveIdx] = useState(0)
     const [kbdNav, setKbdNav] = useState(false)
     const [expanded, setExpanded] = useState('')
     const [varMap, setVarMap] = useState({})         // { [promptId]: { [varName]: value } }
     const [varOpen, setVarOpen] = useState('')       // 展开变量填空条的 promptId
     const [copiedId, setCopiedId] = useState('')
     const [viewing, setViewing] = useState(null)
     const [form, setForm] = useState(null)           // { id?, title, summary, category, model, prompt, negative, params, tags, pinned, files, removed, added }
     const [moreFields, setMoreFields] = useState(false)
     const [busySave, setBusySave] = useState(false)
     const [busyFile, setBusyFile] = useState(false)
     const [busySeed, setBusySeed] = useState(false)
     const [dropOver, setDropOver] = useState(false)

     const searchRef = useRef(null)
     const filePicker = useRef(null)
     const importPicker = useRef(null)
     const copiedTimer = useRef(null)
     const say = (text, undo) => { if (notify) notify(text, undo) }

     useEffect(() => () => {
       if (copiedTimer.current) clearTimeout(copiedTimer.current)
     }, [])

     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
       if (focus && focus.promptId) {
         setCat('')
         setView('all')
         setExpanded(focus.promptId)
       }
       if (focus && focus.focusSearch && searchRef.current) {
         try { searchRef.current.focus(); searchRef.current.select() } catch { /* ignore */ }
       }
     }, [focus])

     // 在工作台任意空白处直接 Ctrl+V 粘贴一段提示词文本 → 自动弹开新建框并预填(零摩擦录入)
     useEffect(() => {
       if (view !== 'all' || form) return undefined
       const onPasteText = (e) => {
         const t = e.target
         if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
         if (clipboardImage(e.clipboardData)) return
         const txt = String((e.clipboardData && e.clipboardData.getData('text/plain')) || '').trim()
         if (txt.length < 6) return
         e.preventDefault()
         startAdd({ prompt: txt })
         say('已从剪贴板带入正文,可直接点保存或微调标题')
       }
       window.addEventListener('paste', onPasteText)
       return () => window.removeEventListener('paste', onPasteText)
     }, [view, form])

     const filesOf = (p) => {
       const ids = Array.isArray(p && p.files) ? p.files : []
       return ids.map((id) => allFiles.find((f) => f.id === id)).filter(Boolean)
     }

     const ql = q.trim()
     const variants = ql ? searchVariants(ql) : []
     const pinnedCount = prompts.filter((p) => p.pinned).length
     const filtered = prompts.filter((p) => {
       if (cat === '__pinned' && !p.pinned) return false
       if (cat === '\u0000' && p.category) return false
       if (cat && cat !== '__pinned' && cat !== '\u0000' && p.category !== cat) return false
       if (!ql) return true
       return searchMatch(p.title, variants)
         || searchMatch(p.summary, variants)
         || searchMatch(p.category, variants)
         || searchMatch(p.model, variants)
         || searchMatch(p.prompt, variants)
         || searchMatch(p.negative, variants)
         || searchMatch(p.params, variants)
         || (p.tags || []).some((t) => searchMatch(t, variants))
     })
     const shown = sortBy === 'recent'
       ? filtered.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
       : filtered
     const clampedIdx = shown.length ? Math.min(Math.max(0, activeIdx), shown.length - 1) : 0

     const catChoices = Array.from(new Set([...categories.map((c) => c.name), ...PROMPT_PRESET_CATEGORIES])).slice(0, 10)
     const modelChoices = Array.from(new Set([...prompts.map((p) => p.model).filter(Boolean), ...PROMPT_PRESET_MODELS])).slice(0, 8)

     const doCopy = async (p, mode) => {
       const kind = mode || 'pos'
       const vals = varMap[p.id] || {}
       const posText = renderPromptClient(p.prompt, vals)
       let out = posText
       let label = '提示词'
       if (kind === 'neg') { out = String(p.negative || '').trim(); label = '负向提示词' }
       else if (kind === 'both') {
         out = posText + (p.negative ? '\n\nNegative prompt: ' + p.negative : '')
         label = '正+负向提示词'
       } else if (kind === 'params') {
         out = String(p.params || '').trim()
         label = '参数备忘'
       }
       if (!out) { say('这项内容是空的'); return }
       const ok = await copyPromptText(out)
       if (!ok) { say('剪贴板写入被拦了,请展开后手动复制'); return }
       setCopiedId(p.id + ':' + kind)
       if (copiedTimer.current) clearTimeout(copiedTimer.current)
       copiedTimer.current = setTimeout(() => setCopiedId(''), 1400)
       run('prompt.use', { id: p.id })
       say('已复制「' + p.title + '」' + label)
       if (onCopied) onCopied({ autoHide, item: p, kind })
     }

     const startAdd = (preset) => {
       const base = preset || {}
       setMoreFields(!!(base.summary || base.negative || base.params || base.model || (base.tags && base.tags.length)))
       setForm({
         id: '',
         title: base.title || '',
         summary: base.summary || '',
         category: base.category || (cat && cat !== '__pinned' && cat !== '\u0000' ? cat : ''),
         model: base.model || '',
         prompt: base.prompt || '',
         negative: base.negative || '',
         params: base.params || '',
         tags: Array.isArray(base.tags) ? base.tags.join(' ') : String(base.tags || ''),
         pinned: !!base.pinned,
         files: [],
         removed: [],
         added: [],
       })
     }

     const startEdit = (p) => {
       const files = filesOf(p)
       setMoreFields(!!(p.summary || p.negative || p.params || p.model || (p.tags && p.tags.length) || files.length))
       setForm({
         id: p.id,
         title: p.title || '',
         summary: p.summary || '',
         category: p.category || '',
         model: p.model || '',
         prompt: p.prompt || '',
         negative: p.negative || '',
         params: p.params || '',
         tags: (p.tags || []).join(' '),
         pinned: !!p.pinned,
         files,
         removed: [],
         added: [],
       })
     }

     const clonePrompt = (p) => {
       startAdd({
         title: (p.title || '') + ' (变体)',
         summary: p.summary || '',
         category: p.category || '',
         model: p.model || '',
         prompt: p.prompt || '',
         negative: p.negative || '',
         params: p.params || '',
         tags: p.tags || [],
         pinned: false,
       })
     }

     const cancelForm = () => {
       if (form && form.added && form.added.length) {
         for (const id of form.added) run('file.delete', { id })
       }
       setForm(null)
     }

     const addFormFiles = async (list, nameOf) => {
       const picked = Array.from(list || []).slice(0, 6)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, nameOf ? nameOf(f) : pickFileName(f))))
         setForm((cur) => cur ? {
           ...cur,
           files: [...(cur.files || []), ...metas].slice(0, 6),
           added: [...(cur.added || []), ...metas.map((m) => m.id)],
         } : cur)
       } catch (e) {
         say('参考图没传上去:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }

     const addFormPaste = async (src) => {
       if (!src) return
       if (src.files) return addFormFiles(src.files, shotName)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         if (meta) {
           setForm((cur) => cur ? {
             ...cur,
             files: [...(cur.files || []), meta].slice(0, 6),
             added: [...(cur.added || []), meta.id],
           } : cur)
         }
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }

     const dropFormFile = (f) => {
       if (!f || !f.id) return
       setForm((cur) => {
         if (!cur) return cur
         const isNew = (cur.added || []).includes(f.id)
         if (isNew) run('file.delete', { id: f.id })
         return {
           ...cur,
           files: (cur.files || []).filter((x) => x.id !== f.id),
           added: (cur.added || []).filter((id) => id !== f.id),
           removed: isNew ? (cur.removed || []) : [...(cur.removed || []), f.id],
         }
       })
     }

     const saveForm = async () => {
       if (!form || busySave || busyFile) return
       const prompt = String(form.prompt || '').trim()
       if (!prompt) { say('先粘贴或输入提示词内容'); return }
       const title = String(form.title || '').trim()
       const payload = {
         title,
         summary: String(form.summary || '').trim(),
         category: String(form.category || '').trim(),
         model: String(form.model || '').trim(),
         prompt,
         negative: String(form.negative || '').trim(),
         params: String(form.params || '').trim(),
         tags: String(form.tags || '').split(/[\s,，、]+/).filter(Boolean),
         pinned: !!form.pinned,
         files: (form.files || []).map((f) => f.id),
       }
       setBusySave(true)
       let body = null
       try {
         body = form.id
           ? await run('prompt.update', { id: form.id, ...payload, removeFiles: form.removed || [] })
           : await run('prompt.add', payload)
       } finally { setBusySave(false) }
       if (!writeOk(body)) { say('没存上,表单还留着,再点一次保存'); return }
       const savedTitle = body && body.result && body.result.title
       setForm(null)
       say(form.id ? '已更新提示词' : ('已存入:' + (savedTitle || '跑图工作台')))
     }

     const seedStarters = async () => {
       if (busySeed) return
       setBusySeed(true)
       try {
         const body = await run('prompt.seed', {})
         if (!writeOk(body)) { say('示范模板安装失败,再试一次'); return }
         const r = body.result || {}
         say(r.added > 0 ? '已装入 ' + r.added + ' 条常用跑图预设' : '示范预设都已经在库里了')
       } finally { setBusySeed(false) }
     }

     const exportPack = async () => {
       const body = await run('prompt.export', {})
       if (!body || !body.result) { say('导出失败'); return }
       try {
         const blob = new Blob([JSON.stringify(body.result, null, 2)], { type: 'application/json' })
         const a = document.createElement('a')
         a.href = URL.createObjectURL(blob)
         a.download = 'desk-kit-prompts-' + new Date().toISOString().slice(0, 10) + '.json'
         a.click()
         setTimeout(() => URL.revokeObjectURL(a.href), 5000)
         say('已导出 ' + (body.result.prompts || []).length + ' 条提示词')
       } catch (e) { say('导出失败:' + String((e && e.message) || e)) }
     }

     const importPackFile = async (file) => {
       if (!file) return
       try {
         const text = await file.text()
         const pack = JSON.parse(text)
         const body = await run('prompt.import', { pack })
         if (!writeOk(body)) { say('导入失败,请确认是提示词包 JSON'); return }
         const r = body.result || {}
         say('已导入 ' + (r.added || 0) + ' 条提示词' + (r.skipped ? '(跳过重复 ' + r.skipped + ' 条)' : ''))
       } catch (e) {
         say('读文件失败:' + String((e && e.message) || e))
       }
     }

     // ---- 回收站 ----
     if (view === 'trash') {
       return h(React.Fragment, null, [
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => setView('all') }, [h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回工作台']),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的提示词都在这里,可随时恢复'),
         ]),
         trashed.length
           ? trashed.map((p) => h('div', { key: p.id, className: '__dk_item' }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               h('div', { key: 'x', className: '__dk_itext' }, p.title),
               h('div', { key: 'act', className: '__dk_iact' }, [
                 h('button', { key: 'rs', className: '__dk_mini', title: '恢复', onClick: () => run('prompt.restore', { id: p.id }) }, h(Ico, { name: 'undo', size: 15 })),
                 h('button', {
                   key: 'pg', className: '__dk_mini', title: '彻底删除',
                   onClick: () => { if (window.confirm('彻底删除「' + p.title + '」?不可恢复')) run('prompt.purge', { id: p.id }) },
                 }, h(Ico, { name: 'x', size: 15 })),
               ]),
             ]),
             p.summary ? h('div', { key: 's', className: '__dk_note', style: { marginTop: '4px' } }, p.summary) : null,
             h('div', { key: 'm', className: '__dk_imeta' }, [
               p.category ? h('span', { key: 'c' }, p.category) : null,
               h('span', { key: 'd' }, '删除于 ' + fmtWhen(p.deletedAt)),
             ]),
           ]))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '提示词回收站是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的提示词会先留在这儿,随时能找回。'),
           ]),
       ])
     }

     const formVars = form ? extractPromptVarsClient(form.prompt) : []
     const autoCat = form && form.prompt && !String(form.category || '').trim() ? inferPromptCategoryClient(form.prompt) : ''
     const autoTitle = form && form.prompt ? inferPromptTitleClient(form.prompt, form.category || autoCat, form.summary) : ''

     return h(React.Fragment, null, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('input', {
         key: 'imp', ref: importPicker, type: 'file', accept: '.json,application/json', style: { display: 'none' },
         onChange: (e) => { importPackFile(e.target.files && e.target.files[0]); e.target.value = '' },
       }),

       // 顶部极速热搜框:Ctrl+Alt+P 调出直落于此,↑↓选卡,Enter 一键复制
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', ref: searchRef, className: '__dk_input', type: 'search',
           'data-dk-prompt-search': '1',
           placeholder: '搜提示词、分类或风格…',
           title: '支持中英别名(如 pixel / 像素、poster / 海报);↑↓ 选卡,Enter 一键复制',
           value: q,
           onChange: (e) => { setQ(e.target.value); setActiveIdx(0); setKbdNav(!!e.target.value.trim()) },
           onBlur: () => setKbdNav(false),
           onKeyDown: (e) => {
             if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); setActiveIdx(0); setKbdNav(false); return }
             if (e.key === 'ArrowDown' && shown.length) { e.preventDefault(); setKbdNav(true); setActiveIdx((i) => (i + 1) % shown.length); return }
             if (e.key === 'ArrowUp' && shown.length) { e.preventDefault(); setKbdNav(true); setActiveIdx((i) => (i - 1 + shown.length) % shown.length); return }
             if (e.key === 'Enter' && shown.length && !form) {
               e.preventDefault()
               const target = shown[clampedIdx]
               if (!target) return
               const vars = extractPromptVarsClient(target.prompt)
               const vals = varMap[target.id] || {}
               const needsFill = vars.some((v) => !v.defaultValue && !String(vals[v.name] || '').trim())
               if (needsFill && varOpen !== target.id) {
                 setVarOpen(target.id)
                 say('请先填一下变量槽,再按 Enter 复制')
                 return
               }
               doCopy(target, 'pos')
             }
           },
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => { setQ(''); setKbdNav(false) } }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),

       // 工具条:单行紧凑布局(克制蓝色预算,只留「新提示词」为主色)
       h('div', { key: 'bar', className: '__dk_toolbar __dk_ptoolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: () => (form ? cancelForm() : startAdd()) }, [
           h(Ico, { key: 'i', name: 'plus', size: 14 }), form ? ' 收起' : ' 新提示词',
         ]),
         h('button', {
           key: 'st', type: 'button', className: '__dk_pill',
           title: sortBy === 'hot' ? '当前按置顶+常用度排序,点一下切到最新' : '当前按最新修改排序,点一下切回最常用',
           onClick: () => setSortBy((v) => (v === 'hot' ? 'recent' : 'hot')),
         }, sortBy === 'hot' ? '排序:最常用' : '排序:最新'),
         isDesktop
           ? h('button', {
             key: 'ah', type: 'button', className: '__dk_pill' + (autoHide ? ' on' : ''),
             title: '复制提示词后自动收起悬浮框,直接回原窗口 Ctrl+V',
             onClick: () => run('settings.update', { promptAutoHide: !autoHide }),
           }, [h('span', { key: 'd', className: '__dk_pill_dot' }), autoHide ? '复制即收起' : '保持展开'])
           : null,
       ]),

       // 新建 / 编辑 / 克隆表单
       form ? h('div', {
         key: 'form',
         className: '__dk_form' + (dropOver ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelForm() } },
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addFormPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (!dropOver) setDropOver(true)
         },
         onDragLeave: (e) => {
           if (dropOver && !e.currentTarget.contains(e.relatedTarget)) setDropOver(false)
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver(false)
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFormFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [
             h('span', { key: 'a' }, form.id ? '编辑提示词' : '先贴提示词内容'),
             h('span', { key: 'b' }, '标题留空自动提取关键词 · Ctrl+Enter 存'),
           ]),
           h('textarea', {
             key: 'pr', className: '__dk_input __dk_textarea', rows: 5, autoFocus: true,
             placeholder: '直接粘贴你的跑图提示词正文…\n需要替换主体可写 {{主体:默认值}} · 也可以直接 Ctrl+V 贴一张成图当封面',
             value: form.prompt,
             onChange: (e) => setForm((f) => ({ ...f, prompt: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveForm() } },
           }),
           formVars.length
             ? h('div', { key: 'fv', className: '__dk_hint' }, '已识别动态变量:' + formVars.map((v) => v.name + (v.defaultValue ? '(默认:' + v.defaultValue + ')' : '')).join(' · '))
             : null,
           h('div', { key: 'trow', className: '__dk_frow' }, [
             h('input', {
               key: 't', className: '__dk_input',
               placeholder: autoTitle ? '标题(留空自动命名:「' + autoTitle + '」)' : '标题(可选,留空自动从内容提取关键词)',
               value: form.title,
               onChange: (e) => setForm((f) => ({ ...f, title: e.target.value })),
               onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); saveForm() } },
             }),
             !String(form.title || '').trim() && autoTitle
               ? h('button', {
                 key: 'useauto', type: 'button', className: '__dk_btn',
                 title: '把自动提炼的关键词填进标题框以便微调',
                 onClick: () => setForm((f) => ({ ...f, title: autoTitle })),
               }, '用建议名')
               : null,
           ]),
           h('div', { key: 'cp', className: '__dk_collpick' }, [
             h('span', { key: 'l', className: '__dk_collpicklabel' }, autoCat ? '分类(自动:' + autoCat + ')' : '分类'),
             ...catChoices.slice(0, 8).map((name) => h('button', {
               key: 'c-' + name, type: 'button',
               className: '__dk_collbtn' + (String(form.category || '').trim() === name ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, category: String(f.category || '').trim() === name ? '' : name })),
             }, name)),
           ]),
           h('div', { key: 'pin', className: '__dk_frow', style: { marginTop: '2px' } }, [
             h('button', {
               key: 'more', type: 'button', className: '__dk_chip' + (moreFields ? ' on' : ''),
               onClick: () => setMoreFields((v) => !v),
             }, [h(Ico, { key: 'i', name: moreFields ? 'chevronUp' : 'chevronDown', size: 12 }), moreFields ? ' 收起更多' : ' 补充用途 / 负向 / 模型 / 参数']),
             h('button', {
               key: 'p', type: 'button', className: '__dk_chip' + (form.pinned ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, pinned: !f.pinned })),
             }, [h(Ico, { key: 'i', name: 'pin', size: 12 }), form.pinned ? ' 已置顶' : ' 置顶']),
             h('button', {
               key: 'af', type: 'button', className: '__dk_btn', disabled: busyFile,
               title: '上传效果参考图(也可以直接 Ctrl+V 贴图或拖入)',
               onClick: () => filePicker.current && filePicker.current.click(),
             }, [h(Ico, { key: 'i', name: 'image', size: 13 }), busyFile ? ' 上传中…' : ' 参考图']),
           ]),
           moreFields ? h(React.Fragment, { key: 'ext' }, [
             h('input', {
               key: 'sm', className: '__dk_input',
               placeholder: '一句话用途说明(可选,留空自动截取首行摘要)',
               value: form.summary,
               onChange: (e) => setForm((f) => ({ ...f, summary: e.target.value })),
             }),
             h('div', { key: 'cm', className: '__dk_frow' }, [
               h('input', {
                 key: 'c', className: '__dk_input', placeholder: '自定义分类(留空自动归类)',
                 value: form.category,
                 onChange: (e) => setForm((f) => ({ ...f, category: e.target.value })),
               }),
               h('input', {
                 key: 'm', className: '__dk_input', placeholder: '适用模型(如 Flux / NAI V5 / 通用)',
                 value: form.model,
                 onChange: (e) => setForm((f) => ({ ...f, model: e.target.value })),
               }),
             ]),
             h('div', { key: 'mp', className: '__dk_collpick' }, [
               h('span', { key: 'l', className: '__dk_collpicklabel' }, '模型'),
               ...modelChoices.map((name) => h('button', {
                 key: 'm-' + name, type: 'button',
                 className: '__dk_collbtn' + (String(form.model || '').trim() === name ? ' on' : ''),
                 onClick: () => setForm((f) => ({ ...f, model: name })),
               }, name)),
             ]),
             h('textarea', {
               key: 'ng', className: '__dk_input __dk_textarea', rows: 2,
               placeholder: '负向提示词(可选)',
               value: form.negative,
               onChange: (e) => setForm((f) => ({ ...f, negative: e.target.value })),
               onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveForm() } },
             }),
             h('input', {
               key: 'pa', className: '__dk_input',
               placeholder: '常用参数备忘(可选,如 832×1216 · Steps 28 · CFG 5.5)',
               value: form.params,
               onChange: (e) => setForm((f) => ({ ...f, params: e.target.value })),
             }),
             h('input', {
               key: 'tg', className: '__dk_input',
               placeholder: '标签,空格分隔(可选,方便按风格/关键词搜索)',
               value: form.tags,
               onChange: (e) => setForm((f) => ({ ...f, tags: e.target.value })),
             }),
           ]) : null,
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFormFiles(e.target.files); e.target.value = '' },
         }),
         ((form.files && form.files.length) || busyFile)
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? (form.files || []).concat([{ id: '__dk_pbusy', name: '上传中…', uploading: true }]) : (form.files || []),
               onRemove: (f) => { if (!f.uploading) dropFormFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', {
             key: 's', className: '__dk_btn p',
             disabled: busySave || busyFile || !String(form.prompt || '').trim(),
             onClick: saveForm,
           }, busySave ? '保存中…' : '保存提示词'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelForm }, '取消'),
         ]),
       ]) : null,

       // 分类快捷胶囊
       h('div', { key: 'chips', className: '__dk_groupchips' }, [
         h('button', { key: 'all', className: '__dk_chip' + (cat === '' ? ' on' : ''), onClick: () => { setCat(''); setActiveIdx(0) } }, '全部 ' + prompts.length),
         pinnedCount
           ? h('button', { key: 'pin', className: '__dk_chip' + (cat === '__pinned' ? ' on' : ''), onClick: () => { setCat('__pinned'); setActiveIdx(0) } }, [h(Ico, { key: 'i', name: 'pin', size: 11 }), ' 置顶 ' + pinnedCount])
           : null,
         ...categories.map((c) => h('button', {
           key: c.name, className: '__dk_chip' + (cat === c.name ? ' on' : ''),
           onClick: () => { setCat(c.name); setActiveIdx(0) },
         }, c.name + ' ' + c.count)),
         ungrouped
           ? h('button', { key: 'none', className: '__dk_chip' + (cat === '\u0000' ? ' on' : ''), onClick: () => { setCat('\u0000'); setActiveIdx(0) } }, '未分类 ' + ungrouped)
           : null,
       ]),

       // 提示词卡片列表
       shown.length
         ? h('div', { key: 'list', className: '__dk_plist' }, shown.map((p, idx) => {
           const files = filesOf(p)
           const cover = files.find((f) => isImage(f)) || null
           const vars = extractPromptVarsClient(p.prompt)
           const vals = varMap[p.id] || {}
           const resolved = renderPromptClient(p.prompt, vals)
           const isOpen = expanded === p.id
           const showVars = vars.length > 0 && (varOpen === p.id || isOpen)
           const isAct = kbdNav && idx === clampedIdx
           const justCopied = copiedId === p.id + ':pos'
           const distinctSummary = summaryIsDistinct(p.summary, resolved)
           const longPrompt = resolved.length > 78 || resolved.includes('\n')
           return h('div', {
             key: p.id,
             className: '__dk_pcard' + (isAct ? ' __dk_pcard--act' : ''),
             onMouseEnter: () => { setActiveIdx(idx); if (kbdNav) setKbdNav(false) },
             onDoubleClick: (e) => {
               const tag = e.target && e.target.tagName
               if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return
               doCopy(p, 'pos')
             },
           }, [
             h('div', { key: 'head', className: '__dk_phead' }, [
               cover
                 ? h('button', {
                   key: 'cov', type: 'button', className: '__dk_pcover',
                   title: '查看效果参考图', onClick: () => setViewing(cover),
                 }, h('img', { src: fileUrl(cover.id), alt: p.title, loading: 'lazy' }))
                 : null,
               h('div', { key: 'main', className: '__dk_pmain' }, [
                 h('div', { key: 'tr', className: '__dk_ptitlerow' }, [
                   p.pinned ? h('span', { key: 'pi', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 12 })) : null,
                   h('span', { key: 'tt', className: '__dk_ptitle', title: p.title }, ql ? highlight(p.title, ql) : p.title),
                 ]),
                 distinctSummary
                   ? h('div', { key: 'sm', className: '__dk_psummary' }, ql ? highlight(p.summary, ql) : p.summary)
                   : null,
                 h('div', { key: 'mt', className: '__dk_pmeta' }, [
                   p.category ? h('span', { key: 'c', className: '__dk_pcat' }, p.category) : null,
                   p.model ? h('span', { key: 'm', className: '__dk_pmodel' }, p.model) : null,
                   vars.length ? h('span', { key: 'v' }, vars.length + ' 变量') : null,
                   p.uses ? h('span', { key: 'u' }, '用过 ' + p.uses + ' 次') : null,
                 ]),
               ]),
               h('button', {
                 key: 'cp', type: 'button',
                 className: '__dk_pcopy' + (justCopied ? ' on' : ''),
                 title: '一键复制正向提示词(双击卡片也能直接复制)',
                 onClick: () => doCopy(p, 'pos'),
               }, [h(Ico, { key: 'i', name: justCopied ? 'check' : 'copy', size: 13 }), justCopied ? ' 已复制' : ' 复制']),
             ]),

             // 变量快速填空条(不修改原模板,填完直接点复制)
             showVars
               ? h('div', { key: 'vars', className: '__dk_pvars' }, vars.map((v) =>
                 h('label', { key: v.name, className: '__dk_pvar' }, [
                   h('span', { key: 'l', className: '__dk_pvarl' }, v.name),
                   h('input', {
                     key: 'i', className: '__dk_pvari',
                     placeholder: v.defaultValue ? '默认: ' + v.defaultValue : '输入 ' + v.name + '…',
                     value: vals[v.name] || '',
                     onChange: (e) => {
                       const nextVal = e.target.value
                       setVarMap((cur) => ({ ...cur, [p.id]: { ...(cur[p.id] || {}), [v.name]: nextVal } }))
                     },
                     onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); doCopy(p, 'pos') } },
                   }),
                 ])))
               : null,

             // 正向提示词预览(内层限行、外层留白,绝不把底行汉字截成半截)
             h('div', {
               key: 'pv',
               className: '__dk_ppreview' + (isOpen ? ' __dk_ppreview--open' : ''),
               title: isOpen ? '点一下收起' : '点一下展开全文 · 双击直接复制',
               onClick: () => setExpanded(isOpen ? '' : p.id),
             }, h('div', { className: '__dk_ppreview_t' }, ql ? highlight(resolved, ql) : resolved)),

             isOpen && p.negative
               ? h('div', { key: 'neg', className: '__dk_pblock' }, [
                 h('span', { key: 'l', className: '__dk_pblockl' }, '负向'),
                 h('span', { key: 't', className: '__dk_pblockt' }, p.negative),
               ])
               : null,
             isOpen && p.params
               ? h('div', { key: 'par', className: '__dk_pblock' }, [
                 h('span', { key: 'l', className: '__dk_pblockl' }, '参数'),
                 h('span', { key: 't', className: '__dk_pblockt' }, p.params),
               ])
               : null,
             isOpen && files.length > 1
               ? h(FileGrid, { key: 'fg', files, onOpen: (f) => setViewing(f) })
               : null,

             // 底部快捷操作栏
             h('div', { key: 'act', className: '__dk_pact' }, [
               longPrompt
                 ? h('button', {
                   key: 'ex', type: 'button', className: '__dk_pmini',
                   onClick: () => setExpanded(isOpen ? '' : p.id),
                 }, isOpen ? '收起' : '展开全文')
                 : null,
               vars.length
                 ? h('button', {
                   key: 'vb', type: 'button',
                   className: '__dk_pmini' + (showVars ? ' on' : ''),
                   onClick: () => setVarOpen(varOpen === p.id ? '' : p.id),
                 }, showVars ? '收起变量' : '填变量')
                 : null,
               p.negative
                 ? h('button', {
                   key: 'nb', type: 'button', className: '__dk_pmini',
                   title: '复制负向提示词', onClick: () => doCopy(p, 'neg'),
                 }, copiedId === p.id + ':neg' ? '已复制负向' : '负向')
                 : null,
               p.negative
                 ? h('button', {
                   key: 'bb', type: 'button', className: '__dk_pmini',
                   title: '同时复制正+负向提示词', onClick: () => doCopy(p, 'both'),
                 }, copiedId === p.id + ':both' ? '已复制全套' : '正+负')
                 : null,
               p.params
                 ? h('button', {
                   key: 'pb', type: 'button', className: '__dk_pmini',
                   title: '复制参数备忘', onClick: () => doCopy(p, 'params'),
                 }, copiedId === p.id + ':params' ? '已复制参数' : '参数')
                 : null,
               h('span', { key: 'sp', className: '__dk_spacer' }),
               h('button', {
                 key: 'pin', type: 'button', className: '__dk_mini' + (p.pinned ? ' on' : ''),
                 title: p.pinned ? '取消置顶' : '置顶常用', 'aria-label': '置顶',
                 onClick: () => run('prompt.update', { id: p.id, pinned: !p.pinned }),
               }, h(Ico, { name: 'pin', size: 13 })),
               h('button', {
                 key: 'cl', type: 'button', className: '__dk_pmini',
                 title: '基于此条克隆一个新变体',
                 onClick: () => clonePrompt(p),
               }, '变体'),
               h('button', {
                 key: 'ed', type: 'button', className: '__dk_mini',
                 title: '编辑', 'aria-label': '编辑',
                 onClick: () => startEdit(p),
               }, h(Ico, { name: 'edit', size: 13 })),
               h('button', {
                 key: 'dl', type: 'button', className: '__dk_mini __dk_mini--danger',
                 title: '移入回收站', 'aria-label': '移入回收站',
                 onClick: async () => {
                   const body = await run('prompt.delete', { id: p.id })
                   if (!writeOk(body)) { say('没删掉,这条还在'); return }
                   say('已移入回收站', { action: 'prompt.restore', payload: { id: p.id } })
                 },
               }, h(Ico, { name: 'trash', size: 13 })),
             ]),
           ])
         }))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, ql ? '没找到匹配的提示词' : (prompts.length ? '这个分类下还没有提示词' : '跑图提示词工作台还是空的')),
           h('div', { key: 'h', className: '__dk_note' }, ql
             ? '换个关键词试试(支持中英别名,如「像素 / pixel」「海报 / poster」)。'
             : (prompts.length
               ? '点「新提示词」加一条,或者切换上面的分类查看。'
               : '把高频的像素化、海报设计、立绘、重绘提示词存进来;热键 Ctrl+Alt+P 随手调出,Enter 一键复制。')),
           !form ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             ql
               ? h('button', { key: 'rs', className: '__dk_btn', onClick: () => setQ('') }, '清空搜索')
               : h('button', { key: 'nw', className: '__dk_btn p', onClick: () => startAdd() }, '新建提示词'),
             !prompts.length
               ? h('button', { key: 'sd', className: '__dk_btn', disabled: busySeed, onClick: seedStarters }, busySeed ? '装入中…' : '装 4 条示范预设')
               : null,
           ]) : null,
         ]),

       // 页脚:提示词包导出 / 导入 / 回收站
       h('div', { key: 'foot', className: '__dk_foot' }, [
         prompts.length
           ? h('button', { key: 'ex', type: 'button', className: '__dk_chip', onClick: exportPack }, [h(Ico, { key: 'i', name: 'download', size: 12 }), ' 导出词包'])
           : null,
         h('button', { key: 'im', type: 'button', className: '__dk_chip', onClick: () => importPicker.current && importPicker.current.click() }, '导入词包'),
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 'tr', type: 'button', className: '__dk_chip', onClick: () => setView('trash') }, '回收站 (' + (state && state.promptCounts ? state.promptCounts.trash : trashed.length) + ')'),
       ]),
     ])
   }
