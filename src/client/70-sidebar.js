   // ---------------------------------------------------------------- 侧边栏页面(dsh-better-sidebar)
   /**
    * 侧栏桥:better-sidebar 服务可能比本插件晚就绪,也可能先就绪后卸载。
    * 每次 apply 建一个实例,由槽位闭包与 effect 持有 —— 不再用模块级可变布尔量。
    */
   function createSidebarBridge() {
     const listeners = new Set()
     let state = { ready: false, open: null }
     return {
       read() { return state },
       write(next) {
         state = next
         for (const fn of [...listeners]) {
           try { fn(state) } catch (error) { /* 一个订阅者渲染出错不能连累其他订阅者 */ }
         }
       },
       subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
     }
   }

   /** 订阅侧栏桥:标签页就绪与否会改变浮标是否兜底,渲染必须跟着走 */
   function useSidebarBridge(bridge) {
     const [snapshot, setSnapshot] = useState(() => (bridge ? bridge.read() : { ready: false, open: null }))
     useEffect(() => {
       if (!bridge) return undefined
       setSnapshot(bridge.read())
       return bridge.subscribe(setSnapshot)
     }, [bridge])
     return snapshot
   }

   /** 浮标开不开放:settings.floatFab 显式 true 才开;没设过时只在没有侧栏服务时兜底开 */
   function floatEnabled(state, sidebarReady) {
     const v = state && state.settings ? state.settings.floatFab : undefined
     if (v === true) return true
     if (v === false) return false
     return !sidebarReady
   }

   function SidebarIcon({ size }) {
     return h(Ico, { name: 'clipboard', size: size || 16 })
   }

   const LS_MODE = 'desk-kit.mode'
   const LS_WORK_TAB = 'desk-kit.workTab'
   const PROMPT_EVENT = 'desk-kit:prompts'
   function readSavedMode() {
     try {
       const v = window.localStorage.getItem(LS_MODE)
       return (v === 'work' || v === 'prompts') ? 'work' : 'daily'
     } catch { return 'daily' }
   }
   function writeSavedMode(mode) {
     try { window.localStorage.setItem(LS_MODE, (mode === 'work' || mode === 'prompts') ? 'work' : 'daily') } catch { /* 隐私模式忽略 */ }
   }
   function readSavedWorkTab() {
     try { return window.localStorage.getItem(LS_WORK_TAB) === 'apikeys' ? 'apikeys' : 'prompts' } catch { return 'prompts' }
   }
   function writeSavedWorkTab(tab) {
     try { window.localStorage.setItem(LS_WORK_TAB, tab === 'apikeys' ? 'apikeys' : 'prompts') } catch { /* 隐私模式忽略 */ }
   }

   function SidebarPage({ visible, bridge, desktopExpanded, onToggleExpand }) {
     // 先用上次的快照画一帧,再在后台对一次;失败也不会退回空白
     const [state, setState] = useState(() => readSnapCache())
     const [err, setErr] = useState('')
     const [mode, setMode] = useState(() => readSavedMode()) // 'daily' | 'work'
     const [workTab, setWorkTab] = useState(() => readSavedWorkTab()) // 'prompts' | 'apikeys'
     const [page, setPage] = useState('home')
     const [seq, setSeq] = useState(0)
     const [focus, setFocus] = useState(null)
     const [reply, setReply] = useState(null)
     // 撤销后回填到输入框的原话
     const [seed, setSeed] = useState('')
     const timer = useRef(null)
     const timerOut = useRef(null)
     const capToken = useRef('')

     const switchMode = useCallback((nextMode, nextFocus, nextWorkTab) => {
       const m = (nextMode === 'work' || nextMode === 'prompts') ? 'work' : 'daily'
       setMode(m)
       writeSavedMode(m)
       if (nextWorkTab === 'apikeys' || nextWorkTab === 'prompts') {
         setWorkTab(nextWorkTab)
         writeSavedWorkTab(nextWorkTab)
       }
       if (nextFocus !== undefined) setFocus(nextFocus)
       setSeq((s) => s + 1)
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.setMode === 'function') {
           window.__DK_DESKTOP__.setMode(m)
         }
       } catch { /* 非桌面壳忽略 */ }
     }, [])

     const switchWorkTab = useCallback((nextTab, nextFocus) => {
       const t = nextTab === 'apikeys' ? 'apikeys' : 'prompts'
       setMode('work')
       writeSavedMode('work')
       setWorkTab(t)
       writeSavedWorkTab(t)
       if (nextFocus !== undefined) setFocus(nextFocus)
       setSeq((s) => s + 1)
     }, [])

     const load = useCallback(async () => {
       try {
         const st = await apiGet()
         if (st) setState(st)     // null = 304:内容没变,保持原样
         setErr('')
       } catch (e) { setErr(String((e && e.message) || e)) }
     }, [])
     useAlertSound(state && state.settings, state && state.alerts)

     // 侧栏标签页没打开时完全不轮询(以前后台也每 20 秒拉一遍全量)
     useEffect(() => {
       if (!visible) return undefined
       load()
       const t = setInterval(load, 20000)
       return () => clearInterval(t)
     }, [visible, load])

     const run = useCallback(async (action, payload) => {
       try {
         const body = await apiPost(action, payload)
         if (body.state) setState(body.state)
         setErr('')
         return body
       } catch (e) { setErr(String((e && e.message) || e)); return null }
     }, [])

     // notify(text) 									只报一句
     // notify(text, {action, payload}) 		顺手给一个「撤销」,6 秒内可点
     const showReply = useCallback((text, undo, move, meta) => {
       if (timer.current) clearTimeout(timer.current)
       if (timerOut.current) clearTimeout(timerOut.current)
       if (!text) { setReply(null); return }
       const life = undo ? 6500 : 4200
       setReply({ text: text, undo: undo || null, move: move || null, ...(meta || {}), leaving: false, life })
       // 先淡出,再从 DOM 拿掉;直接消失会像页面闪了一下
       timer.current = setTimeout(() => {
         setReply((cur) => (cur ? { ...cur, leaving: true } : cur))
         timerOut.current = setTimeout(() => setReply(null), 260)
       }, life)
     }, [])

     const go = useCallback((next, opts) => {
       if (next === 'prompts') {
         switchMode('work', opts || { focusSearch: true, at: Date.now() }, 'prompts')
         return
       }
       if (next === 'apikeys') {
         switchMode('work', opts || { at: Date.now() }, 'apikeys')
         return
       }
       setMode('daily')
       writeSavedMode('daily')
       setPage(next)
       setFocus(opts || null)
       setSeq((s) => s + 1)
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.setMode === 'function') {
           window.__DK_DESKTOP__.setMode('daily')
         }
       } catch { /* 非桌面壳忽略 */ }
     }, [switchMode])

     // 桌面热调出(Ctrl+Alt+P / 悬浮球中键 / 菜单):直接切进工作台并落到指定子栏
     useEffect(() => {
       const onPrompts = (e) => {
         const d = (e && e.detail) || {}
         if (d.mode === 'daily') {
           switchMode('daily', null)
           return
         }
         const targetTab = d.tab === 'apikeys' ? 'apikeys' : (d.tab === 'prompts' ? 'prompts' : (d.mode === 'prompts' ? 'prompts' : undefined))
         switchMode('work', { focusSearch: true, query: d.query || '', promptId: d.promptId || '', providerId: d.providerId || '', at: Date.now() }, targetTab)
       }
       window.addEventListener(PROMPT_EVENT, onPrompts)
       return () => window.removeEventListener(PROMPT_EVENT, onPrompts)
     }, [switchMode])

     const onPromptCopied = useCallback(({ autoHide }) => {
       if (!autoHide) return
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.hidePanel === 'function') {
           setTimeout(() => { try { window.__DK_DESKTOP__.hidePanel() } catch {} }, 220)
         }
       } catch { /* ignore */ }
     }, [])

     // 深链 ?dk=capture:已挂载的侧栏页直接落到首页输入框(浮标那份监听会跳过侧栏)
     useEffect(() => {
       const onCapture = (e) => {
         const d = (e && e.detail) || {}
         if (!d.token || capToken.current === d.token) return
         capToken.current = d.token
         setFocus(null)
         setSeed(String(d.text || '').slice(0, 2000))
         setPage('home')
         setSeq((s) => s + 1)
       }
       window.addEventListener(CAPTURE_EVENT, onCapture)
       return () => window.removeEventListener(CAPTURE_EVENT, onCapture)
     }, [])

     const onCaptureDone = useCallback((r) => {
       if (!r) return
       const c = r.created
       const raw = (r.parsed && (r.parsed.raw || r.parsed.text)) || ''
       let undo = null
       // 去重命中时没有「新建」这回事,别给出会删掉旧便签的撤销
       if (c && c.kind === 'link' && c.id && !c.deduped) undo = { action: 'link.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'note' && c.id && !c.deduped) undo = { action: 'note.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'reminder' && c.id && !c.deduped) undo = { action: 'reminder.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'secret' && c.id) undo = { action: 'secret.delete', payload: { query: c.id }, after: () => setSeed(raw) }
       // 刚建出来的这条可以在回执里直接改分类(去重命中时挪的是旧条目,不给)
       const move = c && c.id && !c.deduped ? { kind: c.kind, id: c.id } : null
       showReply(r.reply || '已保存', undo, move, captureToast(r))
       setFocus(null)
       // 存完留在原地:回执上有「去看看」,不替用户跳页
     }, [showReply])

     const onCaptureFail = useCallback(() => {
       showReply('没存上,请检查连接后再试', null, null, { label: '保存失败', title: '这次没有存进去', tone: 'err' })
     }, [showReply])

     const onLink = useCallback(async (r, rawUrl) => {
       if (rawUrl === undefined || rawUrl === null) return
       const body = await run('reminder.update', { id: r.id, url: String(rawUrl).trim() })
       // 没写进去就别报「已绑定」:回执说假话,人下次还会以为点过了
       if (!writeOk(body)) { showReply('没绑上,再点一次', null, null, { tone: 'err' }); return }
       showReply(String(rawUrl).trim() ? '已绑定打开链接' : '已清除链接')
     }, [run, showReply])

     const intake = useCallback(async (files) => {
       const list = Array.from(files || []).slice(0, 8)
       if (!list.length) return
       try {
         const metas = await Promise.all(list.map((f) => uploadFile(f, pickFileName(f))))
         const r = await run('note.add', { text: '', files: metas.map((m) => m.id) })
         if (r && r.result) showReply('已存下 ' + metas.length + ' 个附件,在便签里', { action: 'note.purge', payload: { id: r.result.id } }, null, { label: '便签', title: metas.length + ' 个附件', goPage: 'notes' })
         else showReply('没存上,再试一次', null, null, { label: '保存失败', tone: 'err' })
       } catch (err) {
         showReply('没存上:' + String((err && err.message) || err), null, null, { label: '保存失败', tone: 'err' })
       }
     }, [run, showReply])

     const intakePaste = useCallback(async (src) => {
       if (!src) return
       if (src.files) return intake(src.files)
       if (src.localPath) { showReply(LOCAL_PASTE_TIP); return }
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         if (meta) {
           const r = await run('note.add', { text: '', files: [meta.id] })
           if (r && r.result) showReply('已存下 1 个附件,在便签里', { action: 'note.purge', payload: { id: r.result.id } }, null, { label: '便签', title: meta.name || '图片附件', goPage: 'notes' })
           else showReply('没存上,再试一次', null, null, { label: '保存失败', tone: 'err' })
         }
       } catch (err) {
         showReply('图片没贴进来:' + String((err && err.message) || err), null, null, { label: '保存失败', tone: 'err' })
       }
     }, [intake, run, showReply])

     return h(SidebarView, {
       state, mode, workTab, onMode: switchMode, onWorkTab: switchWorkTab, page, seq, reply, err, run, bridge, onRetry: load,
       focus, onGo: go, onCaptureDone, onCaptureFail, onLink, onPromptCopied,
       expanded: desktopExpanded, onToggleExpand,
       onIntake: intake, onIntakePaste: intakePaste,
       notify: showReply,
       onClearReply: () => showReply(''),
       seed,
       onSeedUsed: () => setSeed(''),
     })
   }

   /** 侧栏页面的纯展示部分:状态由 SidebarPage 喂进来(这样能脱离浏览器直接测)。 */
   function SidebarView({ state, mode, workTab, onMode, onWorkTab, page, seq, reply, err, run, onGo, onCaptureDone, onCaptureFail, onLink, onPromptCopied, onClearReply, notify, seed, onSeedUsed, bridge, onRetry, focus, onIntake, onIntakePaste, expanded, onToggleExpand }) {
     const sidebar = useSidebarBridge(bridge)
     const goTo = onGo
     const activeMode = (mode === 'work' || mode === 'prompts') ? 'work' : 'daily'
     const activeWorkTab = workTab === 'apikeys' ? 'apikeys' : 'prompts'
     const rootRef = useRef(null)
     const navRef = useRef(null)
     const [tabPill, setTabPill] = useState(null)
     const [wideByWidth, setWideByWidth] = useState(false)
     const isExpanded = expanded === true || (expanded === undefined && wideByWidth)

     useEffect(() => {
       const el = rootRef.current
       if (!el) return undefined
       const check = () => {
         try {
           const w = el.clientWidth || (typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect().width : 0)
           if (w > 0) setWideByWidth(w >= 720)
         } catch {}
       }
       check()
       if (typeof ResizeObserver === 'function') {
         try {
           const ro = new ResizeObserver(check)
           ro.observe(el)
           return () => ro.disconnect()
         } catch {}
       }
       if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
         window.addEventListener('resize', check)
         return () => window.removeEventListener('resize', check)
       }
       return undefined
     }, [!!state])

     useEffect(() => {
       const measure = () => {
         const nav = navRef.current
         if (!nav || typeof nav.querySelector !== 'function') return
         const active = nav.querySelector('.__dk_stab.on')
         if (!active) return
         const x = active.offsetLeft
         const w = active.offsetWidth
         if (w > 0) setTabPill((cur) => (cur && cur.x === x && cur.w === w ? cur : { x, w }))
       }
       measure()
       let rafId = 0
       if (typeof requestAnimationFrame === 'function') {
         rafId = requestAnimationFrame(measure)
       }
       const cleanups = []
       if (rafId && typeof cancelAnimationFrame === 'function') cleanups.push(() => cancelAnimationFrame(rafId))
       if (typeof ResizeObserver === 'function' && navRef.current) {
         try {
           const ro = new ResizeObserver(measure)
           ro.observe(navRef.current)
           cleanups.push(() => ro.disconnect())
         } catch {}
       }
       if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
         window.addEventListener('resize', measure)
         cleanups.push(() => window.removeEventListener('resize', measure))
       }
       return () => { for (const fn of cleanups) fn() }
     }, [page, activeMode, activeWorkTab, isExpanded, !!state])

     if (!state) {
       return h('div', { ref: rootRef, className: '__dk_sp' + (isExpanded ? ' __dk_sp--wide' : '') }, [
         h('div', { key: 'b', className: '__dk_spbody' }, err ? h(ErrorBar, { text: err, onRetry }) : h(LoadingSkeleton)),
       ])
     }

     const due = dueCount(state)
     const promptTotal = (state.prompts || []).length
     const promptCatCount = (state.promptCategories && state.promptCategories.categories ? state.promptCategories.categories.length : 0)
     const apiStats = state.apiKeyStats || { providers: (state.apiProviders || []).length, keys: 0 }
     const alerts = (state.alerts || []).filter(() => !(state.settings && state.settings.muted))
     const body = (() => {
       if (activeMode === 'work') {
         if (activeWorkTab === 'apikeys') return [h(ApiKeysPage, { key: 'ak', state, run, notify, focus, expanded: isExpanded, onToggleExpand })]
         return [h(PromptsPage, { key: 'pr', state, run, notify, focus, onCopied: onPromptCopied })]
       }
       // notify 由 SidebarPage 注入(这里没有自己的 showReply)
       if (page === 'home') return [h(CaptureBar, { key: 'cap', run, onDone: onCaptureDone, onFail: onCaptureFail, notify, seed, onSeedUsed: () => onSeedUsed() }), h(Home, { key: 'home', state, run, onLink, onGo: goTo, notify })]
       if (page === 'reminders') return [h(RemindersPage, { key: 'r', state, run, notify, focus })]
       if (page === 'notes') return [h(NotesPage, { key: 'n', state, run, notify, onGo: goTo, focus })]
       if (page === 'links') return [h(LinksPage, { key: 'w', state, run, notify, focus })]
       if (page === 'vault') return [h(VaultPage, { key: 'v', state, run, notify, focus })]
       return [h(Settings, { key: 's', state, run, sidebarReady: sidebar.ready })]
     })()
     // 顶部横排:日常 6 栏 / 工作 2 栏(跑图 | API 密钥)复用同一套弹性滑动指示器
     const tabs = activeMode === 'work'
       ? [
         h('button', {
           key: 'prompts', type: 'button',
           className: '__dk_stab' + (activeWorkTab === 'prompts' ? ' on' : ''),
           title: '跑图提示词预设工作台',
           onClick: () => (onWorkTab ? onWorkTab('prompts') : onGo && onGo('prompts')),
         }, [h(Ico, { key: 'i', name: 'sparkles', size: 15 }), h('span', { key: 'l' }, '跑图')]),
         h('button', {
           key: 'apikeys', type: 'button',
           className: '__dk_stab' + (activeWorkTab === 'apikeys' ? ' on' : ''),
           title: '多平台 Base URL 与 API Key 统一管理',
           onClick: () => (onWorkTab ? onWorkTab('apikeys') : onGo && onGo('apikeys')),
         }, [h(Ico, { key: 'i', name: 'key', size: 15 }), h('span', { key: 'l' }, 'API 密钥')]),
       ]
       : SIDEBAR_ORDER.map((id) => h('button', {
         key: id,
         className: '__dk_stab' + (page === id ? ' on' : ''),
         title: PANEL_LABELS[id],
         onClick: () => onGo(id),
       }, [h(Ico, { key: 'i', name: PANEL_ICONS[id], size: 16 }), h('span', { key: 'l' }, PANEL_LABELS[id])]))

     const subtitle = activeMode === 'work'
       ? (activeWorkTab === 'apikeys'
         ? (apiStats.providers ? apiStats.providers + ' 个平台 · ' + apiStats.keys + ' 条密钥' + (apiStats.active ? ' · ' + apiStats.active + ' 活跃' : '') : '统一管理大模型与生图 Base URL 及 API Key')
         : (promptTotal ? promptTotal + ' 条跑图预设 · ' + promptCatCount + ' 个分类' : '空白处 Ctrl+V 即可直接粘贴新建'))
       : (fmtDay(state.today) + (due ? ' · ' + due + ' 项待办' : ' · 暂无待办'))

     return h('div', { ref: rootRef, className: '__dk_sp' + (isExpanded ? ' __dk_sp--wide' : '') }, [
       h('div', { key: 'chrome', className: '__dk_spchrome' }, [
         h('div', { key: 'head', className: '__dk_sphead' }, [
           h('div', { key: 'tl', className: '__dk_sphead_l' }, [
             h('div', { key: 't', className: '__dk_sptitle' }, activeMode === 'work' ? '工作台' : '随手台'),
             h('div', { key: 'v', className: '__dk_note', title: activeMode === 'work' ? '桌面热键 Ctrl+Alt+P 直达工作台' : 'Ctrl/Cmd+Shift+K 也能直接跳到这里' }, subtitle),
           ]),
           h('div', { key: 'md', className: '__dk_modebar', 'data-mode': activeMode, role: 'tablist', 'aria-label': '工作模式切换' }, [
             h('span', { key: 'pill', className: '__dk_modepill', 'aria-hidden': 'true' }),
             h('button', {
               key: 'd', type: 'button', role: 'tab', 'aria-selected': activeMode === 'daily',
               className: '__dk_modebtn' + (activeMode === 'daily' ? ' on' : ''),
               onClick: () => (onMode ? onMode('daily', null) : onGo && onGo('home')),
             }, '日常'),
             h('button', {
               key: 'w', type: 'button', role: 'tab', 'aria-selected': activeMode === 'work',
               className: '__dk_modebtn' + (activeMode === 'work' ? ' on' : ''),
               title: '切换到工作台：跑图提示词与 API 密钥管理 (Ctrl+Alt+P)',
               onClick: () => (onMode ? onMode('work', { at: Date.now() }) : onGo && onGo('prompts')),
             }, '工作'),
           ]),
         ]),
         h('div', { key: 'nav', ref: navRef, className: '__dk_spnav', 'data-pill': tabPill ? '1' : '0' }, [
           h('span', {
             key: 'tp',
             className: '__dk_tabpill' + (tabPill ? ' __dk_tabpill--ready' : ''),
             'aria-hidden': 'true',
             style: tabPill ? { width: tabPill.w + 'px', transform: 'translate3d(' + tabPill.x + 'px,0,0)' } : undefined,
           }),
           ...tabs,
         ]),
       ]),
       h('div', {
         key: 'body', className: '__dk_spbody',
         onPaste: onIntakePaste ? (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault()
           onIntakePaste(src)
         } : undefined,
         onDragOver: onIntake ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
         onDrop: onIntake ? (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           if (!files.length) return
           e.preventDefault()
           onIntake(files)
         } : undefined,
       }, [
         // 提醒主视觉在右下角提醒坞;这里只留一条紧凑状态条,不重复堆卡片
         h(AlertInline, { key: 'alerts', alerts, run, notify }),
         h(ReplyBar, { key: 'reply', reply, run, onClear: onClearReply, onSay: notify || null, onGo: goTo }),
         err ? h(ErrorBar, { key: 'err', text: err, onRetry }) : null,
         h('div', { key: 'view-' + activeMode + '-' + (activeMode === 'work' ? activeWorkTab : page), className: '__dk_page' }, h(SafePage, null, body)),
       ]),
     ])
   }

   /**
    * 设置 → 插件 里的入口卡片(plugins.bundle.config / plugins.row.config)。
    * 为什么要有:随手台的主入口是侧栏标签页,不装侧栏插件时是右下角浮标 ——
    * 两种都藏在「界面」里,而人找设置第一反应是「设置 → 插件」。这里放一张真正的
    * 控制面板:版本、当前存量、三个开关、备份,和「打开随手台」。
    */
   /** 左侧栏 / 右侧栏统一使用的极简圆角卡片图标(兼容 { size } 与纯数字参数)。 */
   function DeskKitNavIcon(props) {
     const size = typeof props === 'number' ? props : ((props && props.size) || 18)
     return h('svg', {
       width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
       stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
       'aria-hidden': 'true',
     }, [
       h('rect', { key: 'r', x: 4, y: 4, width: 16, height: 16, rx: 4.5 }),
       h('path', { key: 'l1', d: 'M8.5 9.8h7' }),
       h('path', { key: 'l2', d: 'M8.5 14.2h4.2' }),
       h('circle', { key: 'dot', cx: 15.6, cy: 14.2, r: 0.9, fill: 'currentColor', stroke: 'none' }),
     ])
   }

   function PluginCard({ view, onOpen }) {
     const [state, setState] = useState(null)
     const [err, setErr] = useState('')
     const [busy, setBusy] = useState(false)
     useEffect(() => {
       let alive = true
       apiGet().then((st) => { if (alive && st) setState(st) }).catch((e) => { if (alive) setErr(String((e && e.message) || e)) })
       return () => { alive = false }
     }, [])
     const set = async (patch) => {
       setBusy(true)
       try {
         const body = await apiPost('settings.update', patch)
         if (body && body.state) setState(body.state)
       } catch (e) { setErr(String((e && e.message) || e)) } finally { setBusy(false) }
     }
     const open = () => {
       try {
         if (typeof onOpen === 'function' && onOpen()) return
         requestOpen()
       } catch (e) { setErr('叫不醒面板:' + String((e && e.message) || e)) }
     }
     const backup = async () => {
       try {
         const r = await fetch(API + '/export', { headers: HEAD })
         const data = await r.json()
         const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' })
         const a = document.createElement('a')
         a.href = URL.createObjectURL(blob)
         a.download = 'desk-kit-backup-' + new Date().toISOString().slice(0, 10) + '.json'
         a.click()
         setTimeout(() => URL.revokeObjectURL(a.href), 5000)
       } catch (e) { setErr('导出失败:' + String((e && e.message) || e)) }
     }
     if (view === 'summary') {
       const c = state
       return h('span', { className: '__dk_hint' }, c
         ? [c.reminderCounts.active + ' 条提醒 · ' + c.noteCounts.active + ' 张便签 · ' + c.linkCounts.active + ' 个网页 · ' + (c.secrets || []).length + ' 条凭据'].join('')
         : '提醒 · 便签 · 网页 · 保险库')
     }
     const s2 = state || {}
     const settings = s2.settings || {}
     const counts = [
       ['提醒', (s2.reminderCounts || {}).active || 0],
       ['便签', (s2.noteCounts || {}).active || 0],
       ['网页', (s2.linkCounts || {}).active || 0],
       ['凭据', (s2.secrets || []).length],
     ]
     return h('div', { className: '__dk_card' }, [
       h('div', { key: 'h', className: '__dk_cardtop' }, [
         h('span', { key: 'v', className: '__dk_cardtitle' }, '随手台'),
         h('span', { key: 'ver', className: '__dk_hint' }, 'v' + VERSION),
       ]),
       h('div', { key: 'c', className: '__dk_cardcounts' }, counts.map(([label, n]) =>
         h('span', { key: label, className: '__dk_cardcount' }, [h('b', { key: 'n' }, String(n)), h('span', { key: 'l' }, label)]))),
       h('div', { key: 'sw', className: '__dk_cardrows' }, [
         h('div', { key: 's0', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '桌面独立悬浮球'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.desktopBall !== false ? ' on' : ''), disabled: busy, title: '常驻系统桌面,Alt+K / Alt+P 随时唤起', onClick: () => set({ desktopBall: settings.desktopBall === false }) }),
         ]),
         h('div', { key: 's1', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '到点提示音'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.sound !== false ? ' on' : ''), disabled: busy, title: '到点了响一声', onClick: () => set({ sound: settings.sound === false }) }),
         ]),
         h('div', { key: 's2', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '网页用网站图标'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.linkFavicons ? ' on' : ''), disabled: busy, title: '会联网去 icons.duckduckgo.com 取', onClick: () => set({ linkFavicons: !settings.linkFavicons }) }),
         ]),
       ]),
       h('div', { key: 'a', className: '__dk_frow' }, [
         h('button', { key: 'o', className: '__dk_btn p', onClick: open }, '打开随手台'),
         h('button', { key: 'b', className: '__dk_btn', onClick: backup }, [h(Ico, { key: 'i', name: 'download', size: 14 }), ' 备份']),
       ]),
       h('div', { key: 'k', className: '__dk_hint __dk_cardkbd' }, '入口:左侧栏「随手台」 · 右侧栏标签页 · 会话顶栏图标 · 桌面悬浮球(Ctrl+Alt+K) · Ctrl/Cmd+Shift+K · /desk-kit'),
       err ? h('div', { key: 'e', className: '__dk_err' }, err) : null,
     ])
   }

   const inject = ['slots']

   /**
    * 挂到 dsh-better-sidebar 的「侧边栏标签页」(软依赖):
    *   装了 —— 标签页是主入口,浮标默认让位;
    *   没装 —— sidebarReady=false,浮标自动兜底,不至于没有入口。
    * 服务可能比本插件晚就绪(装插件顺序 / HMR 都不定),所以监听 internal/service 再对一次。
    */
   function mountSidebarTab(ctx, bridge) {
     let current = null
     const release = () => {
       if (current) { try { current.dispose() } catch (error) { /* 已经卸载过 */ } }
       current = null
       bridge.write({ ready: false, open: null })
     }
     const reconcile = () => {
       const service = ctx.get && ctx.get('betterSidebar')
       if (current && current.service === service) return
       release()
       if (!service || typeof service.registerTab !== 'function') return
       let disposeTab = null
       try {
         disposeTab = service.registerTab({
           id: 'desk-kit:main',
           title: () => '随手台',
           description: () => '定时提醒 · 随手便签 · 加密保险库',
           icon: (size) => h(SidebarIcon, { size: size || 16 }),
           order: 40,
           single: true,
           component: (props) => h(SidebarPage, { visible: !!(props && props.visible), bridge }),
         })
       } catch (error) {
         disposeTab = null
       }
       if (typeof disposeTab !== 'function') return
       current = { service, dispose: disposeTab }
       bridge.write({
         ready: true,
         open: () => {
           try {
             // DSH 0.3.0 空白新会话没有右侧栏会话实例,此时交回浮层面板兜底,绝不吞掉点击
             if (typeof service.getSnapshot === 'function') {
               const snap = service.getSnapshot()
               if (snap && !snap.sessionId) return false
             }
             service.openTab({ type: 'desk-kit:main', title: '随手台', reveal: true })
             return true
           } catch (error) { return false }
         },
       })
     }
     reconcile()
     let off = null
     try {
       if (typeof ctx.on === 'function') off = ctx.on('internal/service', (name) => { if (name === 'betterSidebar') reconcile() })
     } catch (error) { /* 老宿主没有服务事件 */ }
     return () => {
       try { if (typeof off === 'function') off() } catch (error) { /* 取消失败不影响卸载 */ }
       release()
     }
   }

   /**
    * 挂到 DSH 0.4.0+ 原生右侧栏(sidebarRightTabs / sidebarRight):
    *   优先以原生扩展标签页形态驻留会话右侧栏,并在右侧栏起始页提供卡片入口;
    *   旧版宿主没有 sidebarRightTabs 服务时静默跳过,自动兼容 betterSidebar 与浮层兜底。
    */
   const NATIVE_RIGHT_TAB_ID = 'dsh-desk-kit-sidebar'
   const NATIVE_RIGHT_TAB_KIND = 'desk-kit'
   const LEFT_PANEL_ID = 'dsh-desk-kit'

   function mountNativeRightSidebar(ctx, bridge) {
     if (!ctx || typeof ctx.inject !== 'function' || !ctx.slots) return () => {}
     let alive = true
     let cleanup = null
     const release = () => {
       if (cleanup) {
         try { cleanup() } catch {}
         cleanup = null
       }
     }
     try {
       ctx.inject(['sidebarRightTabs'], (sctx) => {
         if (!alive) return
         const tabs = (sctx && sctx.sidebarRightTabs) || (typeof sctx.get === 'function' && sctx.get('sidebarRightTabs'))
         if (!tabs || typeof tabs.register !== 'function') return
         const reg = () => {
           const disposeType = tabs.register({
             id: NATIVE_RIGHT_TAB_ID,
             kind: NATIVE_RIGHT_TAB_KIND,
             priority: 'extension',
             title: () => '随手台',
             guide: [{
               id: 'desk-kit',
               commandId: 'desk-kit.sidebar',
               order: 25,
               title: () => '随手台',
               description: () => '定时提醒、随手便签、网页收藏、保险库与跑图工作台',
               icon: DeskKitNavIcon,
             }],
           })
           const disposeBody = ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
             { name: 'sidebar.right.pane.tab', key: NATIVE_RIGHT_TAB_ID },
             () => h(SidebarPage, { visible: true, bridge }),
           ))
           const disposeTitle = ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
             { name: 'sidebar.right.pane.tab.title', key: NATIVE_RIGHT_TAB_ID },
             () => h('span', { className: '__dk_srtabtitle' }, [
               h(DeskKitNavIcon, { key: 'i', size: 14 }),
               h('span', { key: 't' }, '随手台'),
             ]),
           ))
           bridge.write({
             ready: true,
             open: () => {
               try {
                 const right = (typeof sctx.get === 'function' && sctx.get('sidebarRight')) || sctx.sidebarRight
                 if (right && typeof right.openTab === 'function') {
                   const ok = right.openTab(NATIVE_RIGHT_TAB_KIND, { revealIfOpened: true })
                   if (ok !== false) return true
                 }
               } catch {}
               try {
                 const layout = ctx.get && ctx.get('layout')
                 if (layout && typeof layout.selectPanel === 'function') {
                   layout.selectPanel(LEFT_PANEL_ID)
                   return true
                 }
               } catch {}
               return false
             },
           })
           return () => {
             try { if (typeof disposeTitle === 'function') disposeTitle() } catch {}
             try { if (typeof disposeBody === 'function') disposeBody() } catch {}
             try { if (typeof disposeType === 'function') disposeType() } catch {}
           }
         }
         if (typeof sctx.effect === 'function') {
           sctx.effect(() => {
             cleanup = reg()
             return () => release()
           }, 'desk-kit: native right sidebar tab')
         } else {
           cleanup = reg()
         }
       })
     } catch {}
     return () => { alive = false; release() }
   }

   function apply(ctx) {
     // 样式也归插件生命周期所有:dispose 时摘掉,重建时用最新 CSS 重新挂
     if (!ctx) { injectCss(); return }
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => injectCss(), 'desk-kit: styles')
       else injectCss()
     } catch (error) { /* 没有 effect 的老宿主:样式照挂,只是不回收 */ }
     // 每次 apply 一个桥:侧栏服务是否就绪、怎么把它叫到前面,都在这里
     const bridge = createSidebarBridge()
     // 挂旧版 betterSidebar 侧栏标签页(DSH 0.2.x/0.3.x)
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => mountSidebarTab(ctx, bridge))
       else mountSidebarTab(ctx, bridge)
     } catch (error) { /* 侧栏服务异常不能拖垮插件 */ }
     // 挂 DSH 0.4.0+ 原生右侧栏标签页(sidebarRightTabs)
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => mountNativeRightSidebar(ctx, bridge))
       else mountNativeRightSidebar(ctx, bridge)
     } catch (error) { /* 老宿主没有 sidebarRightTabs */ }
     // 侧门统一走这条事件:优先把侧栏标签页叫到前面,成功时标记 defaultPrevented;无右侧栏时由浮层面板兜底。
     // 监听归插件所有 —— dispose 时必须摘掉,否则重建插件会叠出多个监听。
     try {
       const onOpen = (e) => {
         const open = bridge.read().open
         if (typeof open === 'function' && open()) {
           if (e && typeof e.preventDefault === 'function') e.preventDefault()
         }
       }
       if (typeof ctx.effect === 'function') {
         ctx.effect(() => {
           window.addEventListener(OPEN_EVENT, onOpen)
           return () => window.removeEventListener(OPEN_EVENT, onOpen)
         }, 'desk-kit: side-door listener')
       } else {
         window.addEventListener(OPEN_EVENT, onOpen)
       }
     } catch (error) { /* 没有 window(非浏览器环境)就算了 */ }
     if (!ctx.slots) { try { handleDeepLink() } catch (error) { /* 深链失败不能拖垮插件 */ } return }
     // 左侧主导航栏独立入口(DSH 0.3/0.4 通用):与插件/免费搜索/技能中心并排,点开即进入完整随手台工作页
     try {
       ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
         { name: 'sidebar.panellist', id: LEFT_PANEL_ID, order: 35, label: () => '随手台' },
         DeskKitNavIcon,
       ))
     } catch { /* 老宿主没有 sidebar.panellist */ }
     try {
       ctx.slots.inject('main', () => ctx.slots.register(
         { name: 'main', key: LEFT_PANEL_ID },
         () => h('div', { className: '__dk_mainpage' }, h(SidebarPage, { visible: true, bridge })),
       ))
     } catch { /* 老宿主没有 main 槽位 */ }
     ctx.slots.inject('shell.overlay', () => ctx.slots.register(
       { name: 'shell.overlay', id: 'desk-kit-panel', order: 90, registrant: 'dsh-desk-kit' },
       () => h(Root, { bridge }),
     ))
     // 侧门 1:会话顶栏工具区(紧邻底部工作台与刷新按钮,符合 DSH 0.3.0/0.4.0 顶栏工具条布局)。
     // 老宿主没有这个槽时会 throw —— 顶栏图标没了不影响浮标照常用。
     try {
       ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register(
         { name: 'conversation.session.header.utilities', id: 'desk-kit-header', order: 24, label: () => '随手台', registrant: 'dsh-desk-kit' },
         () => h(HeaderButton),
       ))
     } catch { /* 宿主没这个槽位:只保留浮标 */ }
     // 空白新会话页顶栏兜底入口(进入真实会话后自动隐藏,避免与右侧工具栏重复)
     try {
       ctx.slots.inject('conversation.header.leading', () => ctx.slots.register(
         { name: 'conversation.header.leading', id: 'desk-kit-header:blank', order: 24, label: () => '随手台', registrant: 'dsh-desk-kit' },
         BlankHeaderButton,
       ))
     } catch { /* 老宿主没有此槽位:忽略 */ }
     // 侧门 3:设置 → 插件 里的卡片。包页(bundle)和组件行(row)两个座位都占:
     // 宿主版本不同,能渲染出的那个不一样。
     const openFromSettings = () => {
       try {
         const layout = ctx.get && ctx.get('layout')
         if (layout && typeof layout.selectPanel === 'function') {
           layout.selectPanel(LEFT_PANEL_ID)
           return true
         }
       } catch {}
       return false
     }
     for (const [slot, key] of [['plugins.bundle.config', 'dsh-desk-kit'], ['plugins.row.config', 'dsh-desk-kit#dsh-desk-kit']]) {
       try {
         ctx.slots.inject(slot, () => ctx.slots.register(
           { name: slot, key },   // 不声明 locale:卡片里没有需要翻译的文案
           (props) => h(PluginCard, { view: props && props.view, onOpen: openFromSettings }),
         ))
       } catch (error) { /* 宿主没有这个槽位:少一个入口,不影响主流程 */ }
     }
     // 侧门 4:斜杠命令 /desk-kit。手不用离开输入框。
     try {
       const commandUi = ctx.get && ctx.get('commandUi')
       const register = (command, name) => command.register({
         name,
         description: () => '打开随手台 / Open Desk Kit',
         available: () => true,
         ui: { kind: 'action', run: () => { try { requestOpen() } catch (e) { /* 面板不在也就算了 */ } } },
       })
       if (commandUi && typeof commandUi.register === 'function') {
         const off = register(commandUi, 'desk-kit')
         if (typeof ctx.effect === 'function' && typeof off === 'function') ctx.effect(() => off, 'desk-kit: slash command')
         // 中文命令名不是所有宿主都收,单独试,失败不影响上面的
         try {
           const offZh = register(commandUi, '随手台')
           if (typeof ctx.effect === 'function' && typeof offZh === 'function') ctx.effect(() => offZh, 'desk-kit: 中文命令')
         } catch (error) { /* 只认英文命令名 */ }
       }
     } catch (error) { /* 老宿主没有 commandUi */ }
     // 侧门 2:快捷键 Ctrl/Cmd+Shift+K。没有 shortcuts 服务时静默跳过。
     try {
       const shortcuts = ctx.get && ctx.get('shortcuts')
       if (shortcuts && typeof shortcuts.register === 'function') {
         const binding = { code: 'KeyK', modifiers: ['primary', 'shift'] }
         const defaults = Object.fromEntries(['desktop:macos', 'desktop:windows', 'desktop:linux'].map((p) => [p, binding]))
         shortcuts.register({
           id: 'desk-kit.open', label: () => '打开随手台', aliases: [], defaults,
           regions: ['page'], modals: [],
           resolve: () => ({ status: 'handled', run: requestOpen }),
         })
       }
     } catch { /* 键位被占用/不在白名单:不注册 */ }
     // 手机主屏快捷方式:?dk=capture 直接进首页输入框
     try { handleDeepLink() } catch (error) { /* 深链失败不能拖垮插件 */ }
   }

   exports.apply = apply
   exports.inject = inject
   exports.__test = {
     Root, TabBar, Home, RemindersPage, NotesPage, VaultPage, PromptsPage, ApiKeysPage, parseBulkApiInputClient, parseMultiProviderBulkClient, buildConfigSnippetClient, classifyModelKindClient, Settings, ModelPicker, CraftSelect, InlineConfirmBtn, LoadingSkeleton, isImeComposing, SafePage, CaptureBar, captureToast, previewCaptureKind, HeaderButton, BlankHeaderButton,
     extractPromptVarsClient, renderPromptClient, inferPromptTitleClient, PROMPT_EVENT,
     Ico, PATHS, weekText, fmtClock, reminderMeta, CSS, ReplyBar, LEAD_PRESETS, ReminderForm, CYCLE, todayISO, alertHead,
     checkinLinks,
     SidebarPage, SidebarView, SidebarIcon, DeskKitNavIcon, floatEnabled, PANEL_LABELS, PANEL_ICONS, SIDEBAR_ORDER, ORDER,
     LinksPage, LinkTile, linkInitial, linkHue, linkHost, MoveChips, ReplyMove, MOVE_TARGETS, PluginCard,
     FileChip, FileGrid, Lightbox, isImage, fmtSize, extOf, filesFromDataTransfer, shotName, pickFileName,
     clipboardImage, fileFromDataUrl, uploadFromUrl, LOCAL_PASTE_TIP,
     CleanupCard, daysText, ImportRow,
     AlertDock, AlertCard, AlertInline, DOCK_MAX, DOCK_ROTATE_MS, dockSlice, fmtDay, alertMeta,
     clampFab, snapFab, defaultFab, viewport, FAB_SIZE, FAB_PAD, LEVELS, dueCount, requestOpen, OPEN_EVENT,
     layoutPanel, fabRectOf, originOf, toLocal, nudgeIntoView,
     playChime, SOUND, useAlertSound, injectCss, apiGet, apiPost, apiGetOrLast, ErrorBar, writeOk, highlight,
     searchVariants, searchMatch, searchSnapshot, SEARCH_ALIASES, CAPTURE_EVENT, handleDeepLink,
     openInNewTab, openMany,
   }
   return module.exports
 },
})