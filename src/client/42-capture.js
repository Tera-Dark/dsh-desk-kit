   // ---------------------------------------------------------------- 一句话
   const CAPTURE_MAX_H = 168   // 约 7 行,再多就自己滚

   // 存完那条提示要让人一眼看清「进了哪个栏位」,而不只是「已保存」。
   const CAPTURE_LABEL = { note: '便签', reminder: '提醒', link: '网页', secret: '保险库', multi: '提醒' }
   const CAPTURE_MODES = [
     ['', '自动'],
     ['note', '便签'],
     ['reminder', '提醒'],
     ['link', '网页'],
     ['secret', '保险库'],
   ]
   // 回执里的「去看看」:存完不再自己跳页(连记三件事就不用跑三次首页),要去再点。
   const CAPTURE_PAGE = { note: 'notes', reminder: 'reminders', link: 'links', secret: 'vault', multi: 'reminders' }

   /** 输入框实时意图预判(轻量镜像后端 capture.js,只用于给用户看「即将归入哪一类」)。 */
   function previewCaptureKind(raw) {
     const text = String(raw || '').trim()
     if (!text) return null
     const hasUrl = /https?:\/\/[^\s"'<>]+/i.test(text)
       || /^(?:收藏|存(?:一下|个|网页)?|书签|网址|链接)[:：\s]+[^\s]+\.[a-z]{2,}/i.test(text)
       || /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i.test(text)
     const hasSecretWord = /(?:密码|口令|密钥|秘钥|api[\s_-]?key|token|验证码|恢复码|备用码|辅助邮箱|2fa|totp|otp|pin码|卡密|\bsk-[a-z0-9]{10,}|\bghp_[a-z0-9]{10,})/i.test(text)
     const hasDelimSecret = text.split(/\r?\n/).some((line) => {
       const l = line.trim()
       if (!l || /以实际|自动发货|格式如下|卡密为准/.test(l)) return false
       const parts = l.split(/\s*(?:----+|---|\||\t)\s*/).filter(Boolean)
       return parts.length >= 2 && (parts.length >= 3 || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(parts[0]))
     })
     const hasCredPair = /(?:账号|账户|用户名|邮箱|login|user(?:name)?|email)\s*[:：=]?\s*\S+/i.test(text)
       && /(?:密码|口令|pass(?:word)?|pwd)\s*[:：=]?\s*\S+/i.test(text)
     if (hasSecretWord || hasDelimSecret || hasCredPair) {
       return { kind: 'secret', hint: hasDelimSecret ? '识别到分栏账号/卡密,自动拆字段加密' : '本地加密存入保险库' }
     }
     if (hasUrl && !/(?:每天|每周|每月|每年|提醒|点|分钟后|小时后|明天|后天|下周)/.test(text.split(/https?:\/\//i)[0])) {
       return { kind: 'link', hint: '自动按用途归类到网页收藏' }
     }
     if (/(?:提醒我|别忘了|记得|每天|每周|每月|每年|周[一二三四五六日天]|星期[一二三四五六日天]|农历|阴历|生日|\d+\s*(?:分钟|小时|天)后|(?:\d{1,2})[:：点](?:\d{1,2}|半)?|(?:明天|后天|大后天|今晚|今早|下周|下个月))/.test(text)) {
       return { kind: 'reminder', hint: '按时间生成定时提醒' }
     }
     return { kind: 'note', hint: '记进随手便签' }
   }

   function captureToast(r) {
     const parsed = (r && r.parsed) || {}
     const kind = parsed.kind || 'note'
     const item = r && r.item
     const label = CAPTURE_LABEL[kind] || '随手台'
     let title = ''
     if (Array.isArray(item)) title = item.length + ' 条提醒'
     else if (item) {
       title = kind === 'note'
         ? String(item.text || '').split('\n')[0].trim().slice(0, 44)
         : String(item.title || '').trim()
     }
     if (!title) title = kind === 'note' ? '图片便签' : label
     let detail = String((r && r.reply) || '已保存')
     // 标题已经在上面大字显示了,详情里别原样再抄一遍
     if (title && detail.includes(title)) {
       detail = detail.replace(title, '').replace(/^[^:：]*[:：]\s*/, '').replace(/^[·,，;；\s]+/, '').trim()
     }
     if (!detail) detail = kind === 'note' ? '已收进便签' : '已保存'
     return {
       label, title, detail,
       tone: kind === 'multi' ? 'reminder' : kind,
       goPage: CAPTURE_PAGE[kind] || '',
     }
   }

   /** 一句话输入:多行自适应 + 实时意图预览 + 一键切换分类 + 直接附图。 */
   function CaptureBar({ run, onDone, onFail, notify, seed, onSeedUsed }) {
     const [text, setText] = useState(seed || '')
     const [busy, setBusy] = useState(false)
     const [busyFile, setBusyFile] = useState(false)
     const [focused, setFocused] = useState(false)
     const [lastText, setLastText] = useState('')
     const [forceKind, setForceKind] = useState('')
     const [draftFiles, setDraftFiles] = useState([])
     const [dropOver, setDropOver] = useState(false)
     const [viewing, setViewing] = useState(null)
     const ref = useRef(null)
     const filePicker = useRef(null)
     // 中文/日文输入法正在选词时按 Enter 只是「确认候选词」,不是「发送」。
     // 不看这两个标记的话,打「明天」会被直接提交成半句话 —— 中文环境下最疼的一个坑。
     const composing = useRef(false)
     const say = (msg) => { if (notify) notify(msg) }

     const preview = text.trim() ? previewCaptureKind(text) : (draftFiles.length ? { kind: 'note', hint: '带附件存入随手便签' } : null)
     const effectiveKind = forceKind || (preview ? preview.kind : '')

     // textarea 不会自己长高,每次内容变化按 scrollHeight 重算
     const resize = useCallback(() => {
       const el = ref.current
       if (!el) return
       el.style.height = 'auto'
       const h2 = Math.min(el.scrollHeight, CAPTURE_MAX_H)
       el.style.height = h2 + 'px'
       el.style.overflowY = el.scrollHeight > CAPTURE_MAX_H ? 'auto' : 'hidden'
     }, [])
     useEffect(() => { resize() }, [text, resize])
     // 撤销「存错类别」时把原话塞回输入框,接着改说法重说一遍
     useEffect(() => {
       if (!seed) return
       setText(seed)
       if (onSeedUsed) onSeedUsed()
       if (ref.current) { try { ref.current.focus() } catch { /* 老浏览器 */ } }
     }, [seed, onSeedUsed])

     const addFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       const asSecret = effectiveKind === 'secret'
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: asSecret })))
         setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       } catch (e) {
         say('附件没传上去:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const addPaste = async (src) => {
       if (!src) return
       if (src.files) return addFiles(src.files)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       const asSecret = effectiveKind === 'secret'
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: asSecret })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: asSecret })
         }
         if (meta) setDraftFiles((cur) => [...cur, meta].slice(0, 12))
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const dropDraftFile = (f) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== f.id))
       if (f && f.id) run('file.delete', { id: f.id })
     }

     const submit = async () => {
       const v = text.trim()
       if ((!v && !draftFiles.length) || busy || busyFile) return
       setBusy(true)
       try {
         const payload = { text: v }
         if (forceKind) payload.forceKind = forceKind
         if (draftFiles.length) payload.files = draftFiles.map((f) => f.id)
         const body = await run('capture', payload)
         if (body && body.result) {
           if (v) setLastText(v)
           setText('')
           setDraftFiles([])
           setForceKind('')
           if (onDone) onDone(body.result)
         } else if (onFail) onFail()
       } finally { setBusy(false); if (ref.current) ref.current.focus() }
     }

     const canSubmit = !busy && !busyFile && (!!text.trim() || draftFiles.length > 0)
     const shownFiles = busyFile
       ? draftFiles.concat([{ id: '__dk_busy_file', name: '上传中…', uploading: true }])
       : draftFiles

     return h('div', {
       className: '__dk_capwrap',
       onPaste: (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src)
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
         addFiles(files)
       },
     }, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('input', {
         key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
         onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
       }),
       (text.trim() || draftFiles.length || forceKind)
         ? h('div', { key: 'tray', className: '__dk_cap_tray' + (effectiveKind === 'secret' ? ' __dk_cap_tray--secret' : '') }, [
           h('span', { key: 'l', className: '__dk_cap_intent' }, [
             effectiveKind === 'secret' ? h(Ico, { key: 'lk', name: 'lock', size: 12 }) : null,
             (forceKind ? '指定存入 · ' : '识别为 · ')
             + (CAPTURE_LABEL[effectiveKind] || '便签')
             + (!forceKind && preview && preview.hint ? ' · ' + preview.hint : ''),
           ]),
           h('div', { key: 'm', className: '__dk_cap_modes' }, CAPTURE_MODES.map(([k, label]) =>
             h('button', {
               key: k || 'auto', type: 'button',
               className: '__dk_cap_mode' + (forceKind === k ? ' on' : ''),
               onMouseDown: (e) => e.preventDefault(),
               onClick: () => setForceKind(k),
             }, label))),
         ])
         : null,
       h('div', { key: 'bar', className: '__dk_capture' + (dropOver ? ' __dk_drop_on' : '') }, [
         h('textarea', {
           key: 'i', ref: ref, rows: 1, className: '__dk_input __dk_grow', autoFocus: true,
           // 一行放得下才读得完:示例保持简洁,快捷键说明在聚焦时浮现
           placeholder: '记件事、设提醒、存网址或账号…',
           title: '说人话就行,比如「明天10点交电费」「每天7:50吃药」「把这段存起来」;Shift+Enter 换行;可直接粘贴截图',
           value: text,
           onFocus: () => setFocused(true),
           onBlur: () => setFocused(false),
           onChange: (e) => setText(e.target.value),
           onCompositionStart: () => { composing.current = true },
           onCompositionEnd: () => { composing.current = false },
           onKeyDown: (e) => {
             if (e.key === 'ArrowUp' && !text && lastText) {
               e.preventDefault()
               setText(lastText)
               return
             }
             if (e.key !== 'Enter') return
             // 输入法选词中:交给输入法,别抢
             if (composing.current || (e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229) return
             // Shift/Ctrl + Enter 换行
             if (e.shiftKey || e.ctrlKey || e.metaKey) return
             e.preventDefault()
             submit()
           },
         }),
         h('button', {
           key: 'af', type: 'button', className: '__dk_cap_attach',
           title: '添加图片或文件(也支持直接粘贴截图 / 拖入)', 'aria-label': '添加附件',
           disabled: busyFile,
           onMouseDown: (e) => e.preventDefault(),
           onClick: () => filePicker.current && filePicker.current.click(),
         }, h(Ico, { name: 'image', size: 15 })),
         h('button', { key: 'b', className: '__dk_send', title: '存 (Enter)', 'aria-label': '发送保存', disabled: !canSubmit, onClick: submit }, h(Ico, { name: 'send', size: 16 })),
       ]),
       shownFiles.length
         ? h('div', { key: 'df', className: '__dk_cap_files' }, [
           h(FileGrid, {
             key: 'g', files: shownFiles,
             onRemove: (f) => { if (!f.uploading) dropDraftFile(f) },
             onOpen: (f) => { if (!f.uploading) setViewing(f) },
           }),
         ])
         : null,
       !(text.trim() || draftFiles.length || forceKind) && focused
         ? h('div', { key: 'hint', className: '__dk_cap_hint' }, 'Enter 存 · Shift+Enter 换行 · Ctrl+V 贴图配文' + (!text && lastText ? ' · ↑ 召回上一条' : ''))
         : null,
     ])
   }

