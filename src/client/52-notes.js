   // ---------------------------------------------------------------- 便签页
   function NotesPage({ state, run, notify, onGo, focus }) {
     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
     }, [focus && focus.query])
     const [kw, setKw] = useState('')                 // 防抖后的关键词(真正用来过滤的)
     const [draft, setDraft] = useState('')
     const [tags, setTags] = useState('')
     const [openAdd, setOpenAdd] = useState(false)
     const [editing, setEditing] = useState('')
     const [editText, setEditText] = useState('')
     const [editFiles, setEditFiles] = useState([])
     const [editRemoved, setEditRemoved] = useState([])
     const [editNew, setEditNew] = useState([])
     const [expanded, setExpanded] = useState('')
     const [showDone, setShowDone] = useState(false)
     const [showArchived, setShowArchived] = useState(false)
     const [limit, setLimit] = useState(8)
     const [view, setView] = useState('main')      // main | trash
     const [moveId, setMoveId] = useState('')      // 哪一条正在挑分类
     const [draftFiles, setDraftFiles] = useState([])   // 还没保存的附件(已上传,拿到 id)
     const [busyFile, setBusyFile] = useState(false)
     const [busySave, setBusySave] = useState(false)   // 保存中:按钮换成「保存中…」,顺带挡住连点
     const [viewing, setViewing] = useState(null)  // 正在看的大图
     const [deep, setDeep] = useState({ kw: '', hits: [], done: false })
     const [deepBusy, setDeepBusy] = useState(false)
     const filePicker = useRef(null)
     const editPicker = useRef(null)
     const PAGE = 8
     const say = (text, undo) => { if (notify) notify(text, undo) }

     // 打字时每敲一下就重算整个列表没必要;停手 150ms 再过滤,输入才不卡。
     useEffect(() => {
       const t = setTimeout(() => setKw(q.trim().toLowerCase()), 150)
       return () => clearTimeout(t)
     }, [q])

     const counts = state.noteCounts || { active: 0, long: 0, done: 0, trash: 0, archived: 0 }
     const buckets = { active: [], long: [], done: [], trash: [], archived: [] }
     for (const n of (state.notes || [])) {
       const b = (n.deletedAt || 0) > 0 ? 'trash'
         : (n.completedAt || 0) > 0 ? 'done'
           : n.archived ? 'archived'
             : n.shelf === 'long' ? 'long'
               : 'active'
       buckets[b].push(n)
     }
     const fileMap = new Map((state.files || []).map((f) => [f.id, f]))
     const filesOf = (n) => (n.files || []).map((id) => fileMap.get(id)).filter(Boolean)
     const variants = kw ? searchVariants(kw) : []
     const hit = (n) => !kw || searchMatch(n.text, variants) || (n.tags || []).some((t) => searchMatch(t, variants))
     // 一次搜五类:便签、提醒、网页、附件名、保险库标题。
     // 「脸书 / Facebook」这种中英别名由 searchVariants 统一处理。
     const found = kw ? searchSnapshot(state, kw) : null
     const idsOf = (kind) => new Set((found ? found.hits : []).filter((h) => h.kind === kind).map((h) => h.id))
     const noteIds = idsOf('note')
     const remIds = idsOf('reminder')
     const secIds = idsOf('secret')
     const linkIds = idsOf('link')
     const fileIds = idsOf('file')
     // 搜索时跨「进行中 + 长期」一起搜,平铺显示;不搜索时分成两段
     const searched = kw ? buckets.active.concat(buckets.long, buckets.archived).filter((n) => noteIds.has(n.id)) : []
     const remHits = kw ? (state.reminders || []).filter((r) => remIds.has(r.id)) : []
     const secHits = kw ? (state.secrets || []).filter((x) => secIds.has(x.id)) : []
     const linkHits = kw ? (state.links || []).filter((l) => linkIds.has(l.id)) : []
     // 附件也能按文件名搜到(「那张截图叫什么来着」)
     const fileHits = kw ? (state.files || []).filter((f) => fileIds.has(f.id)) : []
     const deepHits = kw && deep.kw === kw ? deep.hits : []
     const deepDone = kw && deep.kw === kw && deep.done
     const deepFind = async () => {
       if (!kw || deepBusy) return
       setDeepBusy(true)
       try {
         const body = await run('search.all', { query: kw, deepVault: true })
         if (!body) return
         const list = body && body.result && Array.isArray(body.result.hits) ? body.result.hits : []
         setDeep({ kw, hits: list.filter((h) => h.kind === 'secret'), done: true })
       } finally { setDeepBusy(false) }
     }

     /** 收文件:上传后先挂在草稿上,保存时随便签一起落库。 */
     const attachMetas = (metas, target = 'draft') => {
       if (!metas || !metas.length) return
       if (target === 'edit') {
         setEditFiles((cur) => [...cur, ...metas].slice(0, 12))
         setEditNew((cur) => [...cur, ...metas.map((m) => m.id)])
         return
       }
       setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       setOpenAdd(true)
       say('附件已就位,写点什么一起存')
     }
     const addFiles = async (list, nameOf, target = 'draft') => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, nameOf ? nameOf(f) : pickFileName(f))))
         attachMetas(metas, target)
       } catch (e) {
         say('没存上:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     /** 粘贴进来的可能是文件、data URL、网页图片地址,也可能只有一个本地路径。 */
     const addPaste = async (src, target = 'draft') => {
       if (!src) return
       if (src.files) return addFiles(src.files, shotName, target)
       if (src.localPath) { if (target === 'draft') setOpenAdd(true); say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         attachMetas(meta ? [meta] : [], target)
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const startEdit = (n) => {
       setEditing(n.id)
       setEditText(n.text || '')
       setEditFiles(filesOf(n))
       setEditRemoved([])
       setEditNew([])
     }
     const removeEditFile = async (n, file) => {
       setEditFiles((cur) => cur.filter((x) => x.id !== file.id))
       if ((n.files || []).includes(file.id)) {
         setEditRemoved((cur) => [...new Set([...cur, file.id])])
         return
       }
       // 编辑时刚上传、还没保存的附件:取消即删,别在库里留孤儿
       setEditNew((cur) => cur.filter((id) => id !== file.id))
       try { await run('file.delete', { id: file.id }) } catch { /* 清不掉也不影响保存 */ }
     }
     const cancelEdit = async () => {
       const loose = editNew.slice()
       const seenId = editing
       setEditing(''); setEditText(''); setEditFiles([]); setEditRemoved([]); setEditNew([])
       for (const id of loose) { try { await run('file.delete', { id }) } catch { /* 同上 */ } }
       // 打开看过就算「用过一次」,下次它排前面。保存走 update(本身有 updatedAt),
       // 取消才需要单独记一笔。
       if (seenId) { try { await run('note.touch', { id: seenId }) } catch { /* 记不上不影响 */ } }
     }
     const saveEdit = async (n) => {
       const ids = editFiles.map((f) => f.id)
       if (!editText.trim() && !ids.length) { say('便签不能为空:写一句,或至少留一张图'); return }
       setBusySave(true)
       try {
         const body = await run('note.update', { id: n.id, text: editText, files: ids, removeFiles: editRemoved })
         // 没存上就留在编辑器里:关掉编辑器等于把人写的东西弄丢了
         if (!writeOk(body)) { say('没存上,内容还在,再点一次保存'); return }
         setEditing(''); setEditText(''); setEditFiles([]); setEditRemoved([]); setEditNew([])
         say(editRemoved.length ? '已保存,删掉的图片也清掉了' : '已保存')
       } finally { setBusySave(false) }
     }
     /** 只留图片的文件草稿:保存时如果被删掉,顺手把原件也从库里清掉。 */
     const dropDraftFile = async (file) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== file.id))
       try { await run('file.delete', { id: file.id }) } catch { /* 清不掉也不影响 */ }
     }

     const cancelAdd = () => { setOpenAdd(false); for (const f of draftFiles) dropDraftFile(f) }
     const add = async () => {
       const text = draft.trim()
       if (!text && !draftFiles.length) return
       const count = draftFiles.length
       setBusySave(true)
       try {
         const body = await run('note.add', { text, tags: tags.split(/[\s,，]+/).filter(Boolean), files: draftFiles.map((f) => f.id) })
         // 存失败时草稿一个字都不能清:清掉等于把人写的东西弄丢了
         if (!writeOk(body)) { say('没存上,草稿还留着,再点一次保存'); return }
         setDraft(''); setTags(''); setDraftFiles([]); setOpenAdd(false)
         say(count ? '已存进便签(带 ' + count + ' 个附件)' : '已存进便签')
       } finally { setBusySave(false) }
     }

     /** 读系统剪贴板:有图就贴成附件,只有文字就填进草稿。 */
     const readClipboard = async (target = 'draft') => {
       try {
         if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('这个环境读不了剪贴板')
         const items = await navigator.clipboard.read()
         const imgs = []
         let text = ''
         for (const it of items) {
           const imgType = (it.types || []).find((t) => String(t).startsWith('image/'))
           if (imgType) {
             const blob = await it.getType(imgType)
             imgs.push(new File([blob], shotName({ type: imgType }), { type: imgType }))
             continue
           }
           if ((it.types || []).includes('text/plain')) {
             const t = await (await it.getType('text/plain')).text()
             if (t.trim()) text = t
           }
         }
         if (imgs.length) await addFiles(imgs)
         else if (text) { setDraft((cur) => (cur ? cur + '\n' + text : text)); setOpenAdd(true); say('已从剪贴板取到文字') } else say('剪贴板里没有图片或文字')
       } catch (e) {
         say('读不到剪贴板:' + String((e && e.message) || e) + '(也可以直接 Ctrl+V)')
       }
     }

     /** 一条便签。mode: daily | long | done | trash */
     const row = (n, mode, mark) => {
       const isLong = mode === 'long'
       const open = expanded === n.id
       const firstLine = String(n.text || '').split('\n')[0]
       // 纯图片便签不再用「（图片）」占位:缩略图本身就是内容,别再多一行假正文
       const previewText = isLong && !open
         ? firstLine.trim()
         : (n.text || (filesOf(n).length ? '' : '（空）'))
       const actions = []
       if (mode === 'trash') {
         actions.push(h('button', { key: 'rs', className: '__dk_mini', title: '恢复', 'aria-label': '恢复', onClick: () => run('note.restore', { id: n.id }) }, h(Ico, { name: 'undo', size: 14 })))
         actions.push(h('button', { key: 'pg', className: '__dk_mini', title: '彻底删除', 'aria-label': '彻底删除', onClick: () => { if (window.confirm('彻底删除?不可恢复')) run('note.purge', { id: n.id }) } }, h(Ico, { name: 'x', size: 14 })))
       } else {
         actions.push(h('button', { key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑', onClick: () => startEdit(n) }, h(Ico, { name: 'edit', size: 14 })))
         actions.push(h('button', {
           key: 'ck', className: '__dk_mini', title: n.completedAt ? '取消完成' : '标记完成', 'aria-label': n.completedAt ? '取消完成' : '标记完成',
           onClick: async () => {
             const body = await run('note.complete', { id: n.id, done: !n.completedAt })
             if (!writeOk(body)) { say('没成功,再点一次'); return }
             // 手滑点错也要能一键回去
             if (!n.completedAt) say('已标记完成', { action: 'note.complete', payload: { id: n.id, done: false } })
           },
         }, h(Ico, { name: 'check', size: 14 })))
         actions.push(h('button', { key: 'mv', className: '__dk_mini', title: '转存到别的分类', 'aria-label': '转存到别的分类', onClick: () => setMoveId(moveId === n.id ? '' : n.id) }, h(Ico, { name: 'swap', size: 14 })))
         if (isLong) actions.push(h('button', { key: 'sh', className: '__dk_mini', title: '移回进行中', 'aria-label': '移回进行中', onClick: () => run('note.update', { id: n.id, shelf: 'daily' }) }, h(Ico, { name: 'undo', size: 14 })))
         actions.push(h('button', { key: 'p', className: '__dk_mini', title: n.pinned ? '取消置顶' : '置顶', 'aria-label': n.pinned ? '取消置顶' : '置顶', onClick: () => run('note.update', { id: n.id, pinned: !n.pinned }) }, h(Ico, { name: 'pin', size: 14 })))
         actions.push(h('button', {
           key: 'x', className: '__dk_mini', title: '移入垃圾箱', 'aria-label': '移入垃圾箱',
           onClick: async () => {
             const body = await run('note.delete', { id: n.id })
             if (!writeOk(body)) { say('没删掉,这条还在,再试一次'); return }
             say('已移入垃圾箱', { action: 'note.restore', payload: { id: n.id } })
           },
         }, h(Ico, { name: 'trash', size: 14 })))
       }
       return h('div', { key: n.id, className: '__dk_item' + (isLong ? ' __dk_item--ref' : '') }, [
         editing === n.id
           ? h('div', {
             key: 'edit', className: '__dk_form __dk_editform', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelEdit() } }, 
             onPaste: (e) => {
               const src = clipboardImage(e.clipboardData)
               if (!src) return
               e.preventDefault(); e.stopPropagation()
               addPaste(src, 'edit')
             },
             onDragOver: (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() },
             onDrop: (e) => {
               const files = filesFromDataTransfer(e.dataTransfer)
               if (!files.length) return
               e.preventDefault(); e.stopPropagation()
               addFiles(files, null, 'edit')
             },
           }, [
             h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '编辑便签'), h('span', { key: 'b' }, '图片和文字一起改')]),
             h('textarea', {
               key: 't', className: '__dk_input __dk_area', rows: 5, value: editText,
               placeholder: '写点什么…(Ctrl/Cmd+Enter 保存)',
               onChange: (e) => setEditText(e.target.value),
               onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(n) } },
             }),
             editFiles.length ? h('div', { key: 'f', className: '__dk_editsection' }, [
               h('div', { key: 'h', className: '__dk_editsectionh' }, [
                 h('span', { key: 'a' }, '图片/附件'), h('span', { key: 'b' }, editFiles.length + ' 个'),
               ]),
               h(FileGrid, {
                 key: 'g', files: editFiles,
                 onOpen: (f) => setViewing(f),
                 onRemove: (f) => removeEditFile(n, f),
               }),
             ]) : null,
             h('div', { key: 'tools', className: '__dk_frow __dk_edittools' }, [
               h('button', {
                 key: 'add', className: '__dk_btn', type: 'button', disabled: busyFile,
                 onClick: () => editPicker.current && editPicker.current.click(),
               }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 添加图片']),
               h('button', {
                 key: 'clip', className: '__dk_btn', type: 'button', disabled: busyFile,
                 onClick: () => readClipboard('edit'),
               }, [h(Ico, { key: 'i', name: 'clipboard', size: 13 }), ' 读剪贴板']),
               h('span', { key: 'tip', className: '__dk_hint' }, '删图后保存才会真清掉'),
             ]),
             h('input', {
               key: 'fi', ref: editPicker, type: 'file', multiple: true, style: { display: 'none' },
               onChange: (e) => { addFiles(e.target.files, null, 'edit'); e.target.value = '' },
             }),
             h('div', { key: 'r', className: '__dk_frow __dk_editacts' }, [
               h('button', {
                 key: 's', className: '__dk_btn p',
                 disabled: busySave || (!editText.trim() && !editFiles.length),
                 onClick: () => saveEdit(n),
               }, busySave ? '保存中…' : '保存修改'),
               h('button', { key: 'c', className: '__dk_btn', onClick: cancelEdit }, '取消'),
             ]),
           ])
           : h(React.Fragment, { key: 'v' }, [
             previewText ? h('div', {
               key: 't',
               className: '__dk_itext' + (isLong && !open ? ' __dk_clamp2' : ''),
               onClick: isLong ? () => setExpanded(open ? '' : n.id) : null,
               style: isLong ? { cursor: 'pointer' } : null,
               title: isLong && !open ? '点一下展开全文' : null,
             }, [
               n.pinned ? h('span', { key: 'pin', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 12 })) : null,
               mark ? highlight(previewText, mark) : previewText,
             ]) : null,
             filesOf(n).length
               ? h(FileGrid, { key: 'fg', files: filesOf(n), onOpen: (f) => setViewing(f) })
               : null,
             h('div', { key: 'm', className: '__dk_imeta' }, [
               h('span', { key: 'd' }, fmtWhen(n.updatedAt)),
               filesOf(n).length ? h('span', { key: 'fc' }, '· ' + filesOf(n).length + ' 个附件') : null,
               // 在垃圾箱里:说清楚什么时候会被自动清掉
               (state.trash || []).find((t) => t.kind === 'note' && t.id === n.id)
                 ? h('span', { key: 'tl', className: '__dk_expire' }, '· ' + daysText((state.trash || []).find((t) => t.kind === 'note' && t.id === n.id).daysLeft))
                 : null,
               isLong && !open ? h('span', { key: 'sz' }, '· ' + n.text.length + ' 字') : null,
               (n.tags && n.tags.length) ? h('span', { key: 'tags', className: '__dk_tag' }, '· ' + n.tags.join(' · ')) : null,
             ]),
             h('div', { key: 'act', className: '__dk_iact __dk_iact--bar' }, [
               h('button', {
                 key: 'cp', className: '__dk_mini', title: '复制', 'aria-label': '复制',
                 onClick: () => { if (copy(n.text)) { say('已复制到剪贴板'); run('note.touch', { id: n.id }) } },
               }, h(Ico, { name: 'copy', size: 14 })),
               ...actions,
             ]),
             moveId === n.id ? h(MoveChips, { key: 'mv', kind: 'note', id: n.id, run, notify: (t) => { setMoveId(''); say(t) } }) : null,
           ]),
       ])
     }

     // 分段即等级:L2 进行中(常规) / L3 长期资料(灰、可折叠) / 已完成(折叠不占位)
     const seg = (key, title, list) => {
       if (!list.length) return null
       const shown = list.slice(0, limit)
       const rest = list.length - shown.length
       return h('div', { key }, [
         h('div', { key: 'h', className: '__dk_sec' + (key === 'long' ? ' __dk_sec--ref' : '') }, [
           h('span', { key: 'a' }, title), h('span', { key: 'b' }, String(list.length)),
         ]),
         ...shown.map((n) => row(n, key)),
         // 超出就先给一截,点一下接着放 —— 比「自己去搜」符合直觉
         rest > 0
           ? h('div', { key: 'more', className: '__dk_more' }, [
             h('button', { key: 'b', className: '__dk_morebtn', onClick: () => setLimit((v) => v + PAGE) },
               '显示更多(还有 ' + rest + ' 条)'),
           ])
           : null,
       ])
     }

     // ---- 垃圾箱视图 ----
     if (view === 'trash') {
       const list = buckets.trash.filter(hit)
       return h('div', {
       onPaste: !openAdd && !editing ? (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src, 'draft')
       } : undefined,
       onDragOver: !openAdd && !editing ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
       onDrop: !openAdd && !editing ? (e) => {
         const files = filesFromDataTransfer(e.dataTransfer)
         if (!files.length) return
         e.preventDefault(); e.stopPropagation()
         addFiles(files, null, 'draft')
       } : undefined,
     }, [
         h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
           h('input', { key: 'i', className: '__dk_input', placeholder: '搜索垃圾箱…', value: q, onChange: (e) => setQ(e.target.value) }),
           q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
         ])),
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => { setView('main'); setQ('') } }, [h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回']),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的都在这里,可恢复'),
         ]),
         list.length
           ? list.map((n) => row(n, 'trash'))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '垃圾箱是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的便签会先放这儿,想找回随时来。'),
           ]),
       ])
     }

     return h('div', {
       onPaste: !openAdd && !editing ? (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src, 'draft')
       } : undefined,
       onDragOver: !openAdd && !editing ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
       onDrop: !openAdd && !editing ? (e) => {
         const files = filesFromDataTransfer(e.dataTransfer)
         if (!files.length) return
         e.preventDefault(); e.stopPropagation()
         addFiles(files, null, 'draft')
       } : undefined,
     }, [
       // 搜索在最上面:人找东西第一反应是搜
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', type: 'search',
           placeholder: '搜便签、提醒、网页、保险库…', value: q,
           onChange: (e) => setQ(e.target.value),
           onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setQ('') } },
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空搜索', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),
       kw ? h('div', { key: 'qh', className: '__dk_qhint' }, '「' + q.trim() + '」· 命中 ' + (found ? found.total : 0) + ' 条') : null,
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('div', { key: 'bar', className: '__dk_toolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: () => setOpenAdd((v) => !v) }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), openAdd ? ' 收起' : ' 新便签']),
         h('button', {
           key: 'af', className: '__dk_btn', disabled: busyFile, title: '选图片或任意文件(也可以直接把文件拖到面板里)',
           onClick: () => { setOpenAdd(true); setTimeout(() => filePicker.current && filePicker.current.click(), 30) },
         }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
         h('button', {
           key: 'ca', className: '__dk_btn', title: '复制当前列表',
           onClick: () => {
             const allText = (kw ? searched : buckets.active.concat(buckets.long)).map((n) => (n.tags && n.tags.length ? '[' + n.tags.join(' ') + '] ' : '') + n.text).join('\n\n')
             if (copy(allText)) say('已复制 ' + (kw ? searched.length : buckets.active.length + buckets.long.length) + ' 条')
           },
         }, [h(Ico, { key: 'i', name: 'copy', size: 13 }), ' 复制']),
       ]),
       openAdd ? h('div', {
         key: 'form', className: '__dk_form', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelAdd() } }, 
         // 表单里粘贴/拖文件:先挂在草稿上(你还想写两句),保存时一起落库
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addPaste(src)
         },
         onDragOver: (e) => { e.preventDefault() },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '新便签'), h('span', { key: 'b' }, '长文自动进「长期资料」')]),
           h('textarea', {
             key: 't', className: '__dk_input __dk_area', rows: 4, autoFocus: true,
             placeholder: '写点什么…(Ctrl/Cmd+Enter 保存)', value: draft,
             onChange: (e) => setDraft(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add() } },
           }),
           h('input', { key: 'g2', className: '__dk_input', placeholder: '标签,空格分隔(可选)', value: tags, onChange: (e) => setTags(e.target.value) }),
         ]),
         h('div', { key: 'ft', className: '__dk_frow' }, [
           h('button', {
             key: 'p', className: '__dk_btn', disabled: busyFile,
             title: '选图片或任意文件', onClick: () => filePicker.current && filePicker.current.click(),
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), busyFile ? ' 传…' : ' 图片/文件']),
           h('button', { key: 'c2', className: '__dk_btn', disabled: busyFile, title: '读系统剪贴板(截图后不用切窗口)', onClick: readClipboard }, [h(Ico, { key: 'i', name: 'clipboard', size: 13 }), ' 读剪贴板']),
           h('span', { key: 'h', className: '__dk_hint' }, '也可以直接 Ctrl+V 或把文件拖进来'),
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
         }),
         draftFiles.length
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, { key: 'g', files: draftFiles, onRemove: dropDraftFile, onOpen: (f) => setViewing(f) }),
             h('div', { key: 'h', className: '__dk_hint' }, draftFiles.length + ' 个附件,和便签一起保存'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', { key: 's', className: '__dk_btn p', disabled: busySave || (!draft.trim() && !draftFiles.length), onClick: add }, busySave ? '保存中…' : '保存'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelAdd }, '取消'),
         ]),
       ]) : null,

       // 搜索:平铺结果(便签 + 提醒标题 + 保险库标题)
       kw
         ? (searched.length
           ? searched.map((n) => row(n, n.shelf === 'long' && !n.archived ? 'long' : 'daily', kw))
           : (found && found.total
             ? null
             : h('div', { key: 'e', className: '__dk_empty' }, [
               h('div', { key: 't', className: '__dk_emptytitle' }, '没搜到「' + q.trim() + '」'),
               h('div', { key: 'h', className: '__dk_note' }, '换个词试试,或者把搜索清空看全部。'),
             ])))
         : null,
       kw && remHits.length
         ? h('div', { key: 'sr' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '提醒里命中'), h('span', { key: 'b' }, String(remHits.length))]),
           ...remHits.slice(0, 5).map((r) => h('div', { key: r.id, className: '__dk_row' }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, r.title),
               h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
             ]),
           ])),
         ])
         : null,
       kw && linkHits.length
         ? h('div', { key: 'sl' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '网页里命中'), h('span', { key: 'b' }, String(linkHits.length))]),
           ...linkHits.slice(0, 5).map((l) => h('div', { key: l.id, className: '__dk_row' }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, l.title),
               h('div', { key: 's', className: '__dk_rm' }, linkHost(l.url) + (l.group ? ' · ' + l.group : '')),
             ]),
           ])),
         ])
         : null,
       kw && fileHits.length
         ? h('div', { key: 'sf' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '附件里命中'), h('span', { key: 'b' }, String(fileHits.length))]),
           h(FileGrid, { key: 'g', files: fileHits.slice(0, 12), onOpen: (f) => setViewing(f) }),
         ])
         : null,
       kw && secHits.length
         ? h('div', { key: 'ss' }, [
           h('div', { key: 'h', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '保险库里命中'), h('span', { key: 'b' }, String(secHits.length))]),
           ...secHits.slice(0, 5).map((x) => h('button', {
             key: x.id, type: 'button', className: '__dk_row __dk_rowbtn',
             title: '去保险库确认这条(会自动展开,30 秒后收起)',
             onClick: () => onGo && onGo('vault', { secretId: x.id }),
           }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, x.title),
               h('div', { key: 's', className: '__dk_rm' }, '保险库 · 点一下查看明文'),
             ]),
             h('span', { key: 'go', className: '__dk_qfgo' }, '确认'),
           ])),
         ])
         : null,
       kw && !secHits.length && !deepHits.length && !deepDone
         ? h('button', { key: 'deep', type: 'button', className: '__dk_qfdeep', disabled: deepBusy, onClick: deepFind },
           deepBusy ? '正在解密比对…' : '保险库标题没命中?在内容里再找一次')
         : null,
       kw && deepHits.length
         ? h('div', { key: 'sd' }, [
           h('div', { key: 'h', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '保险库内容里命中'), h('span', { key: 'b' }, String(deepHits.length))]),
           ...deepHits.slice(0, 5).map((x) => h('button', {
             key: x.id, type: 'button', className: '__dk_row __dk_rowbtn',
             title: '去保险库确认这条(会自动展开,30 秒后收起)',
             onClick: () => onGo && onGo('vault', { secretId: x.id }),
           }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, x.title),
               h('div', { key: 's', className: '__dk_rm' }, '保险库 · 内容命中'),
             ]),
             h('span', { key: 'go', className: '__dk_qfgo' }, '确认'),
           ])),
         ])
         : null,
       kw && deepDone && !deepHits.length
         ? h('div', { key: 'de', className: '__dk_qfempty' }, '保险库内容里也没有匹配的条目')
         : null,
       // 不搜索:两段
       kw ? null : seg('active', '进行中', buckets.active),
       kw ? null : seg('long', '长期资料', buckets.long),
       kw ? null : (buckets.active.length === 0 && buckets.long.length === 0
         ? h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, '还没有便签'),
           h('div', { key: 'h', className: '__dk_note' }, '点「新便签」写一条,或直接在页面上 Ctrl+V 贴一张截图。'),
           !openAdd ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'nw', className: '__dk_btn', onClick: () => setOpenAdd(true) }, '写一条便签'),
           ]) : null,
         ])
         : null),

       // 已完成折叠 + 垃圾箱入口
       h('div', { key: 'foot', className: '__dk_foot' }, [
         buckets.done.length
           ? h('button', { key: 'd', className: '__dk_chip', onClick: () => setShowDone((v) => !v) },
             (showDone ? '收起已完成' : '显示已完成') + ' (' + (counts.done || 0) + ')')
           : null,
         buckets.archived.length
           ? h('button', { key: 'ar', className: '__dk_chip', onClick: () => setShowArchived((v) => !v) },
             (showArchived ? '收起归档' : '已归档') + ' (' + buckets.archived.length + ')')
           : null,
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 't', className: '__dk_chip', onClick: () => { setView('trash'); setQ('') } },
           '垃圾箱 (' + (counts.trash || 0) + ')'),
       ]),
       showDone && !kw ? buckets.done.map((n) => row(n, 'done')) : null,
       showArchived && !kw ? buckets.archived.map((n) => row(n, 'daily')) : null,
     ])
   }

