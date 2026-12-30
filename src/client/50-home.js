   // ---------------------------------------------------------------- 快搜
   /**
    * 首页的一句话查找入口。
    *
    * 真实场景:只记得「脸书」,忘了账号存在保险库还是便签。
    * 这里一次搜五类(便签正文/提醒/网页/附件名/保险库标题),
    * 中英别名互通;点结果直接跳到对应页面,保险库那条会自动展开。
    */
   function QuickFind({ state, run, onGo }) {
     const [q, setQ] = useState('')
     const [deep, setDeep] = useState({ q: '', hits: [], done: false })
     const [busy, setBusy] = useState(false)
     // 「显示全部 N 条」:搜索结果默认只给 5 条,以前只剩一句「再输入一个字缩小范围」
     const [allFor, setAllFor] = useState('')
     const [activeIdx, setActiveIdx] = useState(0)
     const found = q.trim() ? searchSnapshot(state, q) : null
     const showAll = !!q.trim() && allFor === q.trim()
     const hits = found ? found.hits.slice(0, showAll ? 100 : 5) : []
     const deepHits = found && deep.q === q.trim() ? deep.hits : []
     const deepDone = found && deep.q === q.trim() && deep.done
     const known = new Set((found ? found.hits : []).map((h) => h.kind + ':' + h.id))
     const extra = deepHits.filter((h) => !known.has(h.kind + ':' + h.id)).slice(0, showAll ? 100 : 3)
     const rows = hits.concat(extra)
     const clampedIdx = rows.length ? Math.min(Math.max(0, activeIdx), rows.length - 1) : 0
     const hasSecretHit = found ? found.hits.some((h) => h.kind === 'secret') : false
     const KIND = { apikey: 'API 密钥', prompt: '跑图', note: '便签', secret: '保险库', reminder: '提醒', link: '网页', file: '附件' }
     const deepFind = async () => {
       const query = q.trim()
       if (!query || busy) return
       setBusy(true)
       try {
         const body = await run('search.all', { query, deepVault: true })
         if (!body) return
         const list = body && body.result && Array.isArray(body.result.hits) ? body.result.hits : []
         setDeep({ q: query, hits: list.filter((h) => h.kind === 'secret'), done: true })
       } finally { setBusy(false) }
     }
     const openHit = (hit) => {
       if (!onGo) return
       if (hit.kind === 'apikey') onGo('apikeys', { providerId: hit.id, query: q.trim() })
       else if (hit.kind === 'prompt') onGo('prompts', { promptId: hit.id, query: q.trim() })
       else if (hit.kind === 'secret') onGo('vault', { secretId: hit.id })
       else if (hit.kind === 'note' || hit.kind === 'file') onGo('notes', { query: q.trim() })
       else if (hit.kind === 'reminder') onGo('reminders', { query: q.trim() })
       else onGo('links', { query: q.trim() })
     }
     return h('div', { className: '__dk_qf' }, [
       h('div', { key: 'bar', className: '__dk_qfbar' }, [
         h(Ico, { key: 'i', name: 'search', size: 15, className: '__dk_qfico' }),
         h('input', {
           key: 'q', className: '__dk_qfinput', type: 'search', value: q,
           placeholder: '找账号、便签、网页…',
           'aria-label': '全库快速查找',
           onChange: (e) => { setQ(e.target.value); setAllFor(''); setActiveIdx(0) },
           onKeyDown: (e) => {
             if (e.key === 'Escape') { e.stopPropagation(); setQ(''); setActiveIdx(0); return }
             if (isImeComposing(e)) return
             if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setActiveIdx((i) => (i + 1) % rows.length); return }
             if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setActiveIdx((i) => (i - 1 + rows.length) % rows.length); return }
             if (e.key === 'Enter' && rows.length) { e.preventDefault(); openHit(rows[clampedIdx]) }
           },
         }),
         q ? h('button', { key: 'x', type: 'button', className: '__dk_qfclear', title: '清空', 'aria-label': '清空查找', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 13 })) : null,
       ]),
       found ? h('div', { key: 'res', className: '__dk_qfres' }, [
         rows.length ? rows.map((hit, idx) => h('button', {
           key: hit.kind + ':' + hit.id, type: 'button',
           className: '__dk_qfrow' + (idx === clampedIdx ? ' __dk_qfrow--act' : ''),
           title: hit.title, onMouseEnter: () => setActiveIdx(idx), onClick: () => openHit(hit),
         }, [
           h('span', { key: 'k', className: '__dk_qfkind' }, KIND[hit.kind] || hit.kind),
           h('span', { key: 'm', className: '__dk_qfmain' }, [
             h('span', { key: 't', className: '__dk_qft' }, highlight(hit.kind === 'note' && hit.snippet ? hit.snippet : hit.title, q)),
             h('span', { key: 'w', className: '__dk_qfm' }, KIND[hit.kind] + ' · ' + hit.where),
           ]),
           h('span', { key: 'go', className: '__dk_qfgo' }, hit.kind === 'secret' ? '确认' : '打开'),
         ])) : h('div', { key: 'e', className: '__dk_qfempty' }, '没找到「' + q.trim() + '」。换个叫法试试,比如「脸书 / Facebook」。'),
         !hasSecretHit && !deepHits.length && !deepDone
           ? h('button', { key: 'deep', type: 'button', className: '__dk_qfdeep', disabled: busy, onClick: deepFind },
             busy ? '正在解密比对…' : '保险库标题没命中?在内容里再找一次')
           : null,
         deepDone && !extra.length
           ? h('div', { key: 'dh', className: '__dk_qfempty' }, '保险库内容里也没有匹配的条目')
           : null,
         found.total > rows.length
           ? h('button', {
             key: 'more', type: 'button', className: '__dk_qfdeep',
             onClick: () => setAllFor(q.trim()),
           }, '显示全部 ' + found.total + ' 条')
           : null,
       ]) : null,
     ])
   }

   // ---------------------------------------------------------------- 首页
   function Home({ state, run, onLink, onGo, notify }) {
     const [linkEdit, setLinkEdit] = useState(null)       // { id, url } 非阻塞内联网址绑定
     const [linkBusy, setLinkBusy] = useState(false)
     const list = (state.reminders || []).filter((r) => r.active !== false && r.status !== 'paused')
     const rank = (r) => (r.done ? 3 : r.status === 'pending' ? 0 : r.status === 'upcoming' ? 1 : 2)
     const sorted = list.slice().sort((a, b) => rank(a) - rank(b) || (a.occurrenceAt || 0) - (b.occurrenceAt || 0))
     // 「今天」只放真的落在今天/已过点的;以后的事进「接下来」—— 标题得跟内容对得上。
     // 刚登记时今天这个点已经过去的重复提醒(startTomorrow)放「接下来」,别在「今天」里占一行。
     const todays = sorted.filter((r) => r.status === 'pending' || r.status === 'done'
       || (r.status === 'silenced' && !r.startTomorrow))
     const expired = sorted.filter((r) => r.status === 'expired')
     const upcoming = sorted.filter((r) => r.status === 'upcoming' || r.status === 'not-today'
       || (r.status === 'silenced' && !!r.startTomorrow))
     const doneCount = todays.filter((r) => r.done).length
     const undoneTodays = todays.filter((r) => !r.done)
     const completeTodayAll = async () => {
       if (!undoneTodays.length) return
       const items = undoneTodays.map((r) => ({ id: r.id, date: r.dueDate }))
       const res = await completeAllReminders(run, items, true)
       if (!res.ok) { if (notify) notify('没能全部标为完成,请再点一次'); return }
       if (notify) {
         notify(
           '已全部标记完成（' + res.completed.length + ' 项）',
           { action: 'reminder.uncheckinAll', payload: { items: res.completed.map((c) => ({ id: c.id, date: c.date })) } },
         )
       }
     }
     const activeNotes = (state.notes || []).filter((n) => !n.archived
       && !((n.deletedAt || 0) > 0) && !((n.completedAt || 0) > 0) && n.shelf !== 'long')
     // 「最近记的」就是最近记的:服务端按常用度排过序,这里按新建时间重新取前三条,
     // 不然标签说「最近」、列表却是「最常用」。
     const latest = activeNotes.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 3)
     // 常去:置顶优先,其余按「用过几次 × 多久没碰」—— 首页直接点,不用先进「网页」页
     const quick = (state.links || []).slice(0, 8)

     const saveLinkEdit = async (id, rawUrl) => {
       if (linkBusy) return
       const clean = String(rawUrl || '').trim()
       setLinkBusy(true)
       try {
         const body = await run('reminder.update', { id, url: clean })
         if (!writeOk(body)) { if (notify) notify('没绑上,再点一次', null, null, { tone: 'err' }); return }
         setLinkEdit(null)
         if (notify) notify(clean ? '已绑定打开链接' : '已清除链接')
       } finally { setLinkBusy(false) }
     }

     const row = (r, withCheck) => h(React.Fragment, { key: r.id }, [
       h('div', { key: 'r', className: '__dk_row' + (r.done ? ' __dk_done' : '') + (r.status === 'pending' && !r.done ? ' __dk_row--act' : '') }, [
         withCheck
           ? h('button', {
             key: 'c', className: '__dk_check' + (r.done ? ' on' : ''),
             onClick: () => run(r.done ? 'reminder.uncheckin' : 'reminder.checkin', { id: r.id }),
             title: r.done ? '取消完成' : '标记完成',
           }, r.done ? h(Ico, { name: 'check', size: 12 }) : null)
           : h('span', { key: 'c', className: '__dk_dotsep' }),
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, r.title),
           h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
         ]),
         r.url ? h('a', { key: 'go', className: '__dk_go', href: r.url, target: '_blank', rel: 'noreferrer' }, '打开') : null,
         withCheck
           ? h('div', { key: 'act', className: '__dk_iact' }, [
             h('button', {
               key: 'k', type: 'button', className: '__dk_mini' + (linkEdit && linkEdit.id === r.id ? ' on' : ''),
               title: '设置网址', 'aria-label': '设置打开网址',
               onClick: () => setLinkEdit((cur) => (cur && cur.id === r.id ? null : { id: r.id, url: r.url || '' })),
             }, h(Ico, { name: 'link', size: 15 })),
           ])
           : null,
       ]),
       withCheck && linkEdit && linkEdit.id === r.id
         ? h('div', {
           key: 'le', className: '__dk_urledit',
           onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setLinkEdit(null) } },
         }, [
           h('input', {
             key: 'in', className: '__dk_input', type: 'url', autoFocus: true,
             placeholder: '粘贴要打开的网址（留空保存即清除）',
             value: linkEdit.url,
             onChange: (e) => setLinkEdit({ id: r.id, url: e.target.value }),
             onKeyDown: (e) => {
               if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveLinkEdit(r.id, linkEdit.url) }
             },
           }),
           h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: linkBusy, onClick: () => saveLinkEdit(r.id, linkEdit.url) }, linkBusy ? '保存中…' : '保存'),
           r.url ? h('button', { key: 'cl', type: 'button', className: '__dk_btn', disabled: linkBusy, onClick: () => saveLinkEdit(r.id, '') }, '清除') : null,
           h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setLinkEdit(null) }, '取消'),
         ])
         : null,
     ])

     return h(React.Fragment, null, [
       h(QuickFind, { key: 'qf', state, run, onGo }),
       // L1:今天要动手的。标题后面直接给完成度与一键全部完成
       h('div', { key: 's1', className: '__dk_sec __dk_sec--act' }, [
         h('span', { key: 'a' }, '今天'),
         h('span', { key: 'b', className: '__dk_sec_r' }, [
           todays.length ? h('span', { key: 'cnt' }, doneCount + '/' + todays.length + ' 已完成') : null,
           undoneTodays.length >= 2
             ? h('button', { key: 'all', type: 'button', className: '__dk_linkbtn', title: '一键将今天未完成事项全部标为已完成', onClick: completeTodayAll }, '全部完成')
             : null,
         ]),
       ]),
       todays.length
         ? todays.slice(0, 6).map((r) => row(r, true))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, '今天没有要处理的'),
           h('div', { key: 'h', className: '__dk_note' }, '在上面的输入框说一句「10分钟后提醒我关火」，或手动加一条。'),
           onGo ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'b', className: '__dk_btn', onClick: () => onGo('reminders') }, '新建提醒'),
           ]) : null,
         ]),

       quick.length
         ? h('div', { key: 's5', className: '__dk_sec' }, [
           h('span', { key: 'a' }, '常去'),
           onGo ? h('button', { key: 'b', className: '__dk_linkbtn', onClick: () => onGo('links') }, '全部 ' + (state.links || []).length + ' 个') : null,
         ])
         : null,
       quick.length
         ? h('div', { key: 'qg', className: '__dk_grid __dk_grid--home' }, quick.map((l) => h(LinkTile, {
           key: l.id, l, run, notify, favicons: !!(state.settings && state.settings.linkFavicons),
           onEdit: () => onGo && onGo('links'),
         })))
         : null,

       upcoming.length
         ? h('div', { key: 's2', className: '__dk_sec' }, [h('span', { key: 'a' }, '接下来'), h('span', { key: 'b' }, String(upcoming.length))])
         : null,
       upcoming.length ? upcoming.slice(0, 3).map((r) => row(r, false)) : null,

       expired.length
         ? h('div', { key: 's4', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '已过期'), h('span', { key: 'b' }, String(expired.length))])
         : null,
       expired.slice(0, 2).map((r) => h('div', { key: r.id, className: '__dk_row __dk_row--dim' }, [
         h('span', { key: 'c', className: '__dk_dotsep' }),
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, r.title),
           h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
         ]),
       ])),
       expired.length
         ? h('div', { key: 'exp', className: '__dk_hint', style: { padding: '2px 4px 0' } },
           '一次性提醒过了那天就不再响;要清理点「查看全部」进列表删。')
         : null,

       // 超过一屏就别把首页撑长,给个明确出口
       list.length > Math.min(todays.length, 6) && onGo
         ? h('div', { key: 'more', className: '__dk_more' }, [
           h('button', { key: 'b', className: '__dk_morebtn', onClick: () => onGo('reminders') }, '查看全部 ' + list.length + ' 项'),
         ])
         : null,

       latest.length ? h('div', { key: 's3', className: '__dk_sec' }, [h('span', { key: 'a' }, '最近记的'), h('span', { key: 'b' }, String(activeNotes.length))]) : null,
       latest.map((n) => h('div', { key: n.id, className: '__dk_row' }, [
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, n.text.replace(/\s+/g, ' ').slice(0, 60)),
           h('div', { key: 's', className: '__dk_rm' }, fmtWhen(n.updatedAt) + (n.tags && n.tags.length ? ' · ' + n.tags.join(' ') : '')),
         ]),
         h('div', { key: 'act', className: '__dk_iact' }, [
           h('button', {
             key: 'c', className: '__dk_mini', title: '复制', 'aria-label': '复制这条',
             onClick: () => { if (copy(n.text) && notify) notify('已复制到剪贴板') },
           }, h(Ico, { name: 'copy', size: 15 })),
         ]),
       ])),
     ])
   }

