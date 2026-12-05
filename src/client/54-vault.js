   // ---------------------------------------------------------------- 保险库页
   /** 明文在屏幕上停留多久自动收起。人看一眼就够,不该一直亮着。 */
   const VAULT_HIDE_MS = 30000
   const VAULT_PRESET_COLLECTIONS = ['谷歌账号', '梯子订阅', 'AI 与 API', '开发与云', '网盘与资源', '邮箱与社交']

   /** 把解密后的条目摊平成一整段文本,给编辑用。 */
   function secretText(entry) {
     const fields = (entry && entry.fields) || {}
     if (fields['内容'] && Object.keys(fields).length === 1) return fields['内容']
     const lines = Object.entries(fields).map(([k, v]) => k + ': ' + v)
     if (entry && entry.note) lines.push(entry.note)
     return lines.join('\n')
   }

   /** 保险库里有哪些合集、各多少条;空合集不单独留记录。 */
   function secretCollections(secrets) {
     const counts = new Map()
     let ungrouped = 0
     for (const s of secrets || []) {
       const name = String(s.collection || '').trim()
       if (!name) { ungrouped++; continue }
       counts.set(name, (counts.get(name) || 0) + 1)
     }
     return {
       list: [...counts.entries()]
         .map(([name, count]) => ({ name, count }))
         .sort((a, b) => a.name.localeCompare(b.name, 'zh')),
       ungrouped,
     }
   }

   function VaultPage({ state, run, notify, focus }) {
     const [moving, setMoving] = useState('')
     const [openAdd, setOpenAdd] = useState(false)
     const [busySave, setBusySave] = useState(false)   // 加密写盘也是异步的:给个「保存中…」,别连点两次
     const [busyFile, setBusyFile] = useState(false)
     const [busyOrg, setBusyOrg] = useState(false)
     const [dropOver, setDropOver] = useState('')      // '' | 'add' | 'edit'
     const [title, setTitle] = useState('')
     const [body, setBody] = useState('')
     const [addCollection, setAddCollection] = useState('')
     const [q, setQ] = useState('')
     const [collection, setCollection] = useState('')   // '' = 全部, '\u0000' = 未分类
     const [chipsOpen, setChipsOpen] = useState(false)
     const [limit, setLimit] = useState(30)
     const [dragging, setDragging] = useState('')
     const [dragOver, setDragOver] = useState('')
     const [revealed, setRevealed] = useState({})
     const [editing, setEditing] = useState(null)   // { id, title, body, collection, files, removed, added }
     const [draftFiles, setDraftFiles] = useState([])
     const [viewing, setViewing] = useState(null)
     const filePicker = useRef(null)
     const editPicker = useRef(null)
     const timers = useRef({})
     const secrets = state.secrets || []
     const say = (text, undo) => { if (notify) notify(text, undo) }
     const groups = secretCollections(secrets)
     const collChoices = Array.from(new Set([...groups.list.map((g) => g.name), ...VAULT_PRESET_COLLECTIONS])).slice(0, 8)
     const collParam = collection === '\u0000' ? '' : collection
     const dragEnabled = !q.trim() && collection !== ''
     // 合集少时全铺开;多了先收一部分,把「全部/未分类」和常用入口留在第一屏。
     const CHIP_LIMIT = 3
     const selectedGroup = collection && collection !== '\u0000' ? collection : ''
     const baseGroups = chipsOpen ? groups.list : groups.list.slice(0, CHIP_LIMIT)
     const hiddenSelected = selectedGroup && !baseGroups.some((g) => g.name === selectedGroup)
       ? groups.list.find((g) => g.name === selectedGroup)
       : null
     const visibleGroups = hiddenSelected ? [...baseGroups, hiddenSelected] : baseGroups
     const canCollapse = groups.list.length > CHIP_LIMIT

     // 页面关掉/切走时把计时器全清掉,别在卸载之后还去 setState
     useEffect(() => () => {
       for (const t of Object.values(timers.current)) clearTimeout(t)
       timers.current = {}
     }, [])

     // 切换合集/搜索时回到第一页,别让人看见「显示更多」后面接着旧列表
     useEffect(() => { setLimit(30) }, [collection, q])

     // 不逼用户拆字段:支持直接贴分栏卡密 / 键值行 / 自由文本,后台自动结构化并整段加密
     const add = async () => {
       if ((!title.trim() && !draftFiles.length) || busySave || busyFile) return
       setBusySave(true)
       try {
         const res = await run('secret.add', {
           title: title.trim() || '未命名条目', body,
           collection: addCollection.trim(),
           files: draftFiles.map((f) => f.id),
         })
         // 加密写盘失败时别清空表单:内容只在输入框里,清掉就找不回来了
         if (!writeOk(res)) { say('没存上,内容还在这里,再点一次加密保存'); return }
         setTitle(''); setBody(''); setAddCollection(''); setDraftFiles([]); setOpenAdd(false)
         say('已加密保存')
       } finally { setBusySave(false) }
     }
     const attachMetas = (metas) => {
       if (!metas || !metas.length) return
       setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       setOpenAdd(true)
       setAddCollection((cur) => cur || (collection && collection !== '\u0000' ? collection : ''))
     }
     /** 保险库的附件:落盘前直接走 AES-256-GCM 加密,不留明文临时文件。 */
     const addFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: true })))
         attachMetas(metas)
       } catch (e) { say('没存上:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     /** 和便签一样:文件优先,其次 data URL / 网页图片;本地路径只提示,不粘文字。 */
     const addPaste = async (src) => {
       if (!src) return
       if (src.files) return addFiles(src.files)
       if (src.localPath) { setOpenAdd(true); say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: true })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: true })
         }
         attachMetas(meta ? [meta] : [])
       } catch (e) { say('图片没贴进来:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const dropDraftFile = (f) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== f.id))
       if (f && f.id) run('file.delete', { id: f.id })
     }
     const cancelAdd = () => {
       for (const f of draftFiles) { if (f && f.id) run('file.delete', { id: f.id }) }
       setDraftFiles([])
       setOpenAdd(false)
     }
     const addEditFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: true })))
         setEditing((cur) => cur ? {
           ...cur,
           files: [...(cur.files || []), ...metas].slice(0, 12),
           added: [...(cur.added || []), ...metas.map((m) => m.id)],
         } : cur)
       } catch (e) { say('没存上:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const addEditPaste = async (src) => {
       if (!src) return
       if (src.files) return addEditFiles(src.files)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: true })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: true })
         }
         if (meta) {
           setEditing((cur) => cur ? {
             ...cur,
             files: [...(cur.files || []), meta].slice(0, 12),
             added: [...(cur.added || []), meta.id],
           } : cur)
         }
       } catch (e) { say('图片没贴进来:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const dropEditFile = (f) => {
       if (!f || !f.id) return
       setEditing((cur) => {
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
     const cancelEdit = () => {
       if (editing && editing.added) {
         for (const id of editing.added) run('file.delete', { id })
       }
       setEditing(null)
     }
     const autoOrganize = async () => {
       if (busyOrg) return
       setBusyOrg(true)
       try {
         const res = await run('secret.autoOrganize', {})
         if (!writeOk(res)) { say('整理失败,请再试一次'); return }
         const r = res.result || {}
         if (r.changed > 0) {
           const parts = []
           if (r.grouped) parts.push('归类 ' + r.grouped + ' 条')
           if (r.retitled) parts.push('修正标题 ' + r.retitled + ' 条')
           if (r.restructured) parts.push('拆分字段 ' + r.restructured + ' 条')
           say('已智能整理:' + (parts.join(' · ') || ('整理 ' + r.changed + ' 条')))
         } else {
           say('保险库条目都已经整理得很整齐了')
         }
       } finally { setBusyOrg(false) }
     }
     const startAdd = () => {
       if (openAdd) { cancelAdd(); return }
       setOpenAdd(true)
       setAddCollection(collection && collection !== '\u0000' ? collection : '')
     }
     const hide = (id) => {
       if (timers.current[id]) { clearTimeout(timers.current[id]); delete timers.current[id] }
       setRevealed((cur) => ({ ...cur, [id]: null }))
     }
     const reveal = async (id) => {
       if (revealed[id]) { hide(id); return }
       const body = await run('secret.get', { query: id })
       if (!body || !body.result) return
       setRevealed((cur) => ({ ...cur, [id]: body.result }))
       // 30 秒没用就自动收起来(再点一下「显示」可以继续看)
       if (timers.current[id]) clearTimeout(timers.current[id])
       timers.current[id] = setTimeout(() => { delete timers.current[id]; setRevealed((cur) => ({ ...cur, [id]: null })) }, VAULT_HIDE_MS)
     }

     const ql = q.trim()
     const variants = ql ? searchVariants(ql) : []
     const filtered = secrets.filter((s) => !collection || (collection === '\u0000' ? !s.collection : s.collection === collection))
     const ordered = filtered.slice().sort((a, b) =>
       (Number(a.order) || 0) - (Number(b.order) || 0)
       || (b.updatedAt || 0) - (a.updatedAt || 0))
     const matched = ql
       ? ordered.filter((s) => searchMatch(s.title, variants) || searchMatch(s.collection, variants))
       : ordered
     const shown = matched.slice(0, limit)
     const indexOf = new Map(ordered.map((s, i) => [s.id, i]))

     const reorder = async (ids) => {
       if (!ids || ids.length < 2) return
       const r = await run('secret.reorder', { collection: collParam, ids })
       if (r) say('顺序已保存')
     }
     const moveOne = (id, dir) => {
       if (!dragEnabled) return
       const ids = ordered.map((s) => s.id)
       const i = ids.indexOf(id)
       const j = i + dir
       if (i < 0 || j < 0 || j >= ids.length) return
       const [x] = ids.splice(i, 1)
       ids.splice(j, 0, x)
       reorder(ids)
     }
     const dropOn = (targetId, fromId) => {
       const source = fromId || dragging
       if (!dragEnabled || !source || source === targetId) return
       const ids = ordered.map((s) => s.id)
       const from = ids.indexOf(source)
       const to = ids.indexOf(targetId)
       if (from < 0 || to < 0) return
       const [x] = ids.splice(from, 1)
       ids.splice(to, 0, x)
       setDragging(''); setDragOver('')
       reorder(ids)
     }

     // 从快搜点「确认」进来:滚到那条并展开,看完 30 秒自动收起。
     useEffect(() => {
       const id = focus && focus.secretId
       if (!id) return undefined
       const t = setTimeout(() => {
         const el = Array.from(document.querySelectorAll('[data-dk-secret]')).find((x) => x.getAttribute('data-dk-secret') === id)
         if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
         reveal(id)
       }, 80)
       return () => clearTimeout(t)
     }, [focus && focus.secretId])

     /** 合集输入框下面的快捷入口:合并已有合集与常用预设,点一下直接选。 */
     const collectionSuggest = (value, onChange) => h('div', { className: '__dk_collpick' }, [
       h('span', { key: 'l', className: '__dk_collpicklabel' }, '快速选'),
       ...collChoices.map((name) => h('button', {
         key: 'g-' + name, type: 'button',
         className: '__dk_collbtn' + (String(value || '').trim() === name ? ' on' : ''),
         onClick: () => onChange(name),
       }, name)),
       String(value || '').trim()
         ? h('button', { key: 'clear', type: 'button', className: '__dk_collclear', onClick: () => onChange('') }, '清空')
         : null,
     ])

     const saveEdit = async () => {
       if (!editing || busySave || busyFile || !editing.title.trim()) return
       if (!String(editing.body || '').trim() && !(editing.files && editing.files.length)) return
       setBusySave(true)
       try {
         const res = await run('secret.update', {
           query: editing.id,
           title: editing.title.trim(),
           body: editing.body,
           collection: String(editing.collection || '').trim(),
           files: (editing.files || []).map((f) => f.id),
           removeFiles: editing.removed || [],
         })
         if (!writeOk(res)) { say('没存上,内容还在编辑框里,再点一次保存'); return }
         setEditing(null)
         say('已更新并重新加密')
       } finally { setBusySave(false) }
     }

     return h(React.Fragment, null, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', placeholder: '搜保险库标题或合集…', value: q,
           onChange: (e) => setQ(e.target.value),
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),
       h('div', { key: 'vhead', className: '__dk_vaulthead' }, [
         h('div', { key: 's', className: '__dk_vaultstats' }, [
           h('strong', { key: 'n' }, secrets.length + ' 条'),
           h('span', { key: 'd1', className: '__dk_statdot' }, '·'),
           h('span', { key: 'c' }, groups.list.length + ' 个合集'),
           h('span', { key: 'lk', className: '__dk_vaultlock' }, [h(Ico, { key: 'i', name: 'lock', size: 11 }), 'AES-256-GCM']),
         ]),
         h('div', { key: 'a', className: '__dk_vaultacts' }, [
           h('button', { key: 'a', className: '__dk_btn p', onClick: startAdd }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), openAdd ? ' 收起' : ' 新条目']),
           h('button', {
             key: 'af', className: '__dk_btn', title: '给新条目加附件(截图/文件,落盘即加密)',
             onClick: () => {
               setOpenAdd(true)
               setAddCollection((cur) => cur || (collection && collection !== '\u0000' ? collection : ''))
               setTimeout(() => filePicker.current && filePicker.current.click(), 30)
             },
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
           secrets.length
             ? h('button', {
               key: 'org', className: '__dk_btn', disabled: busyOrg,
               title: '自动归类未分类条目、修正卡密模板脏标题并拆分可复制字段',
               onClick: autoOrganize,
             }, [h(Ico, { key: 'i', name: 'grid', size: 13 }), busyOrg ? ' 整理中…' : ' 智能整理'])
             : null,
         ]),
       ]),
       h('div', { key: 'chips', className: '__dk_groupchips' }, [
         h('button', { key: 'all', className: '__dk_chip' + (collection === '' ? ' on' : ''), onClick: () => setCollection('') }, '全部 ' + secrets.length),
         ...visibleGroups.map((g) => h('button', {
           key: g.name, className: '__dk_chip' + (collection === g.name ? ' on' : ''), onClick: () => setCollection(g.name),
         }, g.name + ' ' + g.count)),
         groups.ungrouped ? h('button', { key: 'none', className: '__dk_chip' + (collection === '\u0000' ? ' on' : ''), onClick: () => setCollection('\u0000') }, '未分类 ' + groups.ungrouped) : null,
         canCollapse ? h('button', {
           key: 'morechips', className: '__dk_chip __dk_chipmore',
           onClick: () => setChipsOpen((v) => !v),
           title: chipsOpen ? '收起合集' : '展开全部合集',
         }, [h(Ico, { key: 'i', name: chipsOpen ? 'chevronUp' : 'chevronDown', size: 12 }), chipsOpen ? ' 收起' : ' 更多 ' + (groups.list.length - CHIP_LIMIT)]) : null,
       ]),
       h('div', { key: 'hint', className: '__dk_hint __dk_vaultsort' }, dragEnabled
         ? '拖动手柄上下排序;手机上可用 ↑↓ 按钮'
         : collection ? '清空搜索后可拖拽排序' : '选一个合集后可拖拽排序'),
       editing ? h('div', {
         key: 'edit', className: '__dk_form' + (dropOver === 'edit' ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelEdit() } },
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addEditPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (dropOver !== 'edit') setDropOver('edit')
         },
         onDragLeave: (e) => {
           if (dropOver === 'edit' && !e.currentTarget.contains(e.relatedTarget)) setDropOver('')
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver('')
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addEditFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '编辑条目'), h('span', { key: 'b' }, '保留字段结构 · 保存后重新加密')]),
           h('input', {
             key: 't', className: '__dk_input', autoFocus: true,
             value: editing.title,
             onChange: (e) => setEditing((cur) => ({ ...cur, title: e.target.value })),
           }),
           h('input', {
             key: 'c', className: '__dk_input', placeholder: '合集(可选,如「谷歌账号」「梯子订阅」)',
             value: editing.collection || '',
             onChange: (e) => setEditing((cur) => ({ ...cur, collection: e.target.value })),
           }),
           collectionSuggest(editing.collection, (v) => setEditing((cur) => ({ ...cur, collection: v }))),
           h('textarea', {
             key: 'b', className: '__dk_input', rows: 7,
             style: { resize: 'vertical', fontFamily: 'inherit' },
             value: editing.body,
             onChange: (e) => setEditing((cur) => ({ ...cur, body: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit() } },
           }),
           h('div', { key: 'tip', className: '__dk_gtip' }, '支持「字段: 值」或「邮箱----密码----辅助邮箱----2FA」格式,保存后自动拆分可一键复制;可直接贴图加附件,Ctrl/Cmd+Enter 保存。'),
         ]),
         h('input', {
           key: 'efi', ref: editPicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addEditFiles(e.target.files); e.target.value = '' },
         }),
         ((editing.files && editing.files.length) || busyFile)
           ? h('div', { key: 'edf', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? (editing.files || []).concat([{ id: '__dk_ebusy', name: '加密上传中…', uploading: true }]) : (editing.files || []),
               onRemove: (f) => { if (!f.uploading) dropEditFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
             h('div', { key: 'h', className: '__dk_hint' }, (editing.files || []).length + ' 个加密附件'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', {
             key: 's', className: '__dk_btn p',
             disabled: busySave || busyFile || !editing.title.trim() || (!String(editing.body || '').trim() && !(editing.files && editing.files.length)),
             onClick: saveEdit,
           }, busySave ? '保存中…' : '保存'),
           h('button', {
             key: 'af', type: 'button', className: '__dk_btn', disabled: busyFile,
             onClick: () => editPicker.current && editPicker.current.click(),
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelEdit }, '取消'),
         ]),
       ]) : null,
       openAdd ? h('div', {
         key: 'form', className: '__dk_form' + (dropOver === 'add' ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelAdd() } },
         // 保险库里也能直接粘贴截图:截完图 Ctrl+V 就挂在新条目上
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (dropOver !== 'add') setDropOver('add')
         },
         onDragLeave: (e) => {
           if (dropOver === 'add' && !e.currentTarget.contains(e.relatedTarget)) setDropOver('')
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver('')
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '新条目'), h('span', { key: 'b' }, '自动拆字段 · 整段加密')]),
           h('input', {
             key: 't', className: '__dk_input', autoFocus: true,
             placeholder: '叫什么(如「Google 主号」「家里 WiFi」「备用码」)',
             value: title, onChange: (e) => setTitle(e.target.value),
           }),
           h('input', {
             key: 'c', className: '__dk_input', placeholder: '合集(留空可自动识别,如「谷歌账号」「梯子订阅」)',
             value: addCollection,
             onChange: (e) => setAddCollection(e.target.value),
           }),
           collectionSuggest(addCollection, setAddCollection),
           h('textarea', {
             key: 'b', className: '__dk_input', rows: 6,
             style: { resize: 'vertical', fontFamily: 'inherit' },
             placeholder: '想记什么就写什么:\n账号 demo@gmail.com 密码 abc123\n或直接贴卡密: 邮箱----密码----辅助邮箱----2FA密钥\n保存时自动拆分字段并本地加密 (Ctrl/Cmd+Enter 保存)',
             value: body, onChange: (e) => setBody(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add() } },
           }),
           h('div', { key: 'tip', className: '__dk_gtip' }, '提交后本地加密落盘,列表里只看到标题;要看内容点「显示」。支持粘贴截图或拖入文件作为加密附件。'),
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
         }),
         (draftFiles.length || busyFile)
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? draftFiles.concat([{ id: '__dk_abusy', name: '加密上传中…', uploading: true }]) : draftFiles,
               onRemove: (f) => { if (!f.uploading) dropDraftFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
             h('div', { key: 'h', className: '__dk_hint' }, draftFiles.length + ' 个附件,落盘前已加密'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', { key: 's', className: '__dk_btn p', disabled: busySave || busyFile || (!title.trim() && !draftFiles.length), onClick: add }, busySave ? '加密中…' : '加密保存'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelAdd }, '取消'),
         ]),
       ]) : null,
       shown.length
         ? shown.map((s) => {
           const at = indexOf.get(s.id)
           const last = ordered.length - 1
           return h('div', {
             key: s.id,
             className: '__dk_item'
               + (dragging === s.id ? ' __dk_item--drag' : '')
               + (dragOver === s.id ? ' __dk_item--over' : ''),
             'data-dk-secret': s.id,
             draggable: dragEnabled,
             onDragStart: dragEnabled ? (e) => {
               setDragging(s.id)
               try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) } catch { /* 老浏览器 */ }
             } : undefined,
             onDragOver: dragEnabled ? (e) => {
               e.preventDefault()
               if (dragOver !== s.id) setDragOver(s.id)
             } : undefined,
             onDragLeave: dragEnabled ? () => { if (dragOver === s.id) setDragOver('') } : undefined,
             onDrop: dragEnabled ? (e) => {
               e.preventDefault()
               dropOn(s.id, (() => { try { return e.dataTransfer.getData('text/plain') } catch { return '' } })())
             } : undefined,
             onDragEnd: dragEnabled ? () => { setDragging(''); setDragOver('') } : undefined,
           }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               dragEnabled ? h('span', { key: 'g', className: '__dk_drag', title: '拖动排序', 'aria-hidden': 'true' }, h(Ico, { name: 'menu', size: 13 })) : null,
               h('div', { key: 'x', className: '__dk_itext __dk_lockrow' }, [
                 h(Ico, { key: 'i', name: 'lock', size: 13 }),
                 h('span', { key: 'tt', className: '__dk_ititle', title: s.title }, s.title),
               ]),
               h('button', {
                 key: 'v', className: '__dk_showbtn', title: revealed[s.id] ? '收起内容' : '显示内容',
                 onClick: () => reveal(s.id),
               }, revealed[s.id] ? '收起' : '显示'),
             ]),
             h('div', { key: 'm', className: '__dk_imeta' }, [
               h('span', { key: 'd' }, fmtWhen(s.updatedAt || s.createdAt)),
               s.collection && collection !== s.collection ? h('span', { key: 'c', className: '__dk_tag' }, '· ' + s.collection) : null,
               revealed[s.id] ? h('span', { key: 't' }, '· 30 秒后自动收起') : null,
               revealed[s.id] && Object.keys(revealed[s.id].fields || {}).length > 1
                 ? h('button', {
                   key: 'ca', type: 'button', className: '__dk_linkbtn',
                   onClick: () => { if (copySecret(secretText(revealed[s.id]))) say('已复制全部内容,30 秒后自动清空剪贴板') },
                 }, '· 复制全部')
                 : null,
             ]),
             h('div', { key: 'act', className: '__dk_iact __dk_iact--bar' }, [
               dragEnabled ? h('button', {
                 key: 'up', className: '__dk_mini __dk_move', title: '上移', 'aria-label': '上移',
                 disabled: at <= 0, onClick: () => moveOne(s.id, -1),
               }, h(Ico, { name: 'chevronUp', size: 13 })) : null,
               dragEnabled ? h('button', {
                 key: 'dn', className: '__dk_mini __dk_move', title: '下移', 'aria-label': '下移',
                 disabled: at >= last, onClick: () => moveOne(s.id, 1),
               }, h(Ico, { name: 'chevronDown', size: 13 })) : null,
               h('button', { key: 'mv', className: '__dk_mini', title: '转存到别的分类', 'aria-label': '转存到别的分类', onClick: () => setMoving(moving === s.id ? '' : s.id) }, h(Ico, { name: 'swap', size: 14 })),
               h('button', {
                 key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑',
                 onClick: async () => {
                   const full = await run('secret.get', { query: s.id })
                   if (!full || !full.result) return
                   hide(s.id)
                   setEditing({
                     id: s.id,
                     title: s.title,
                     body: secretText(full.result),
                     collection: s.collection || '',
                     files: full.result.files || [],
                     removed: [],
                     added: [],
                   })
                 },
               }, h(Ico, { name: 'edit', size: 14 })),
               h('button', {
                 key: 'd', className: '__dk_mini', title: '删除', 'aria-label': '删除',
                 onClick: async () => {
                   // 保险库不进垃圾箱,所以这里必须确认
                   if (!window.confirm('删除「' + s.title + '」?加密内容一起删,不可恢复')) return
                   const body = await run('secret.delete', { query: s.id })
                   // 这条不进垃圾箱,删没删必须给个准话
                   if (!writeOk(body)) { say('没删掉,条目还在,再试一次'); return }
                   say('已删除')
                 },
               }, h(Ico, { name: 'x', size: 14 })),
             ]),
             revealed[s.id] ? h('div', { key: 'f', className: '__dk_fields' }, Object.entries(revealed[s.id].fields || {}).map(([k, v]) =>
               h('div', { key: k, className: '__dk_field' }, [
                 h('span', { key: 'k', className: 'k' }, k),
                 h('span', { key: 'v', className: 'v' }, String(v)),
                 h('button', { key: 'c', className: '__dk_mini', title: '复制(30 秒后自动清空剪贴板)', onClick: () => { if (copySecret(v)) say('已复制,30 秒后自动清空剪贴板') } }, h(Ico, { name: 'copy', size: 13 })),
               ]))) : null,
             revealed[s.id] && revealed[s.id].note
               ? h('div', { key: 'n', className: '__dk_note', style: { whiteSpace: 'pre-wrap', padding: '2px 4px 0' } }, revealed[s.id].note)
               : null,
             revealed[s.id] && (revealed[s.id].files || []).length
               ? h(FileGrid, { key: 'fg', files: revealed[s.id].files, onOpen: (f) => setViewing(f) })
               : null,
             moving === s.id ? h(MoveChips, { key: 'mv', kind: 'secret', id: s.id, run, notify: (t) => { setMoving(''); say(t) } }) : null,
           ])
         })
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, secrets.length ? '这个合集还是空的' : '保险库是空的'),
           h('div', { key: 'h', className: '__dk_note' }, secrets.length
             ? '点「新条目」加一个,或者在上面切回全部。'
             : '点「新条目」把账号密码、备用码整段贴进去,本地加密,不联网。'),
           !openAdd ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'nw', className: '__dk_btn', onClick: startAdd }, '新增条目'),
           ]) : null,
         ]),
       shown.length < matched.length
         ? h('div', { key: 'more', className: '__dk_more' }, h('button', {
           className: '__dk_morebtn', onClick: () => setLimit((v) => v + 30),
         }, '显示更多(还有 ' + (matched.length - shown.length) + ' 条)'))
         : null,
     ])
   }

