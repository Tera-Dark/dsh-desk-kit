/**
 * dsh-desk-kit · 保险库域
 *
 * 账号/密钥条目:每条独立 AES-256-GCM 密文落 vault.json,主密钥在本机 vault.key。
 * 靠 mixin 挂到 DeskStore.prototype 上,加密原语仍走 this.encryptPayload 等内部方法。
 */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
// DeskStore 只在调用时取静态规则(合集名归一化),那时 store.js 已经装配完毕。
import { DeskStore, readJson, stampOf, uid, writeJson } from '../store.js'
import { parseSecretEntry, inferSecretCollection } from '../capture.js'

/** 把自由文本智能拆成独立可复制字段(卡密/多行 Key:Value);普通自由说明则保留在 fields['内容']。 */
function parseStructuredBody(bodyText) {
  const raw = String(bodyText || '').trim()
  if (!raw) return { fields: {}, note: '' }
  const parsed = parseSecretEntry(raw)
  if (!parsed || !parsed.structured) {
    return { fields: { 内容: raw.slice(0, 8000) }, note: '' }
  }
  const fields = {}
  if (parsed.username) fields['用户名'] = String(parsed.username).slice(0, 8000)
  if (parsed.password) fields['密码'] = String(parsed.password).slice(0, 8000)
  if (parsed.url) fields['网址'] = String(parsed.url).slice(0, 8000)
  for (const [k, v] of Object.entries(parsed.fields || {})) {
    if (v && !fields[k]) fields[k] = String(v).slice(0, 8000)
  }
  if (!Object.keys(fields).length) return { fields: { 内容: raw.slice(0, 8000) }, note: '' }
  return { fields, note: String(parsed.note || '').slice(0, 4000), parsed }
}

const NOISY_TITLE_RE = /\n|以实际.*为准|自动发货|卡密为准|^✅\s*Order\s+[A-Z0-9]+|邮箱----/i

export const vault = {

  vaultRaw(opts) {
    const fresh = !!(opts && opts.fresh)
    const st = stampOf(this.vaultFile)
    if (!fresh && st && this._vaultCache && this._vaultStamp === st) {
      return this._vaultCache
    }
    const v = readJson(this.vaultFile, null)
    if (!v || v.v !== 1) {
      const init = { v: 1, kdf: { alg: 'scrypt', salt: randomBytes(16).toString('base64') }, entries: [] }
      this.writeVault(init)
      return init
    }
    if (!Array.isArray(v.entries)) v.entries = []
    if (!fresh) {
      this._vaultCache = v
      this._vaultStamp = st
    }
    return v
  },

  writeVault(vaultObj) {
    writeJson(this.vaultFile, vaultObj)
    this._vaultCache = vaultObj
    this._vaultStamp = stampOf(this.vaultFile)
  },

  masterKey() {
    let secret = ''
    try {
      secret = readFileSync(this.keyFile, 'utf8').trim()
    } catch {
      secret = ''
    }
    if (!secret) {
      secret = randomBytes(48).toString('hex')
      mkdirSync(this.root, { recursive: true })
      writeFileSync(this.keyFile, secret, { mode: 0o600 })
      try { chmodSync(this.keyFile, 0o600) } catch { }
    }
    const vault = this.vaultRaw()
    const salt = vault.kdf.salt
    // 缓存:scrypt 一次 ~80ms,贴几张图就卡;但密钥材料换了必须重算(换机/被清掉)
    if (this._mk && this._mkSalt === salt && this._mkSecret === secret) return this._mk
    const key = scryptSync(secret, Buffer.from(salt, 'base64'), 32)
    this._mk = key
    this._mkSalt = salt
    this._mkSecret = secret
    return key
  },

  encryptPayload(payload) {
    const key = this.masterKey()
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()])
    return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
  },

  decryptPayload(entry, key) {
    const k = key || this.masterKey()
    const decipher = createDecipheriv('aes-256-gcm', k, Buffer.from(entry.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(entry.tag, 'base64'))
    const out = Buffer.concat([decipher.update(Buffer.from(entry.data, 'base64')), decipher.final()])
    return JSON.parse(out.toString('utf8'))
  },

  /** 同一合集里下一个排序号;老数据没有 order 时从 1 开始。 */
  nextSecretOrder(collection, exceptId = '') {
    const target = DeskStore.normalizeCollection(collection)
    let max = 0
    for (const e of this.vaultRaw().entries) {
      if (exceptId && e.id === exceptId) continue
      if (DeskStore.normalizeCollection(e.collection) !== target) continue
      const n = Number(e.order)
      if (Number.isFinite(n) && n > max) max = n
    }
    return max + 1
  },

  addSecret(input = {}) {
    const title = String(input.title || '').trim()
    if (!title) throw new Error('条目标题不能为空')
    const fields = {}
    if (input.fields && typeof input.fields === 'object') {
      for (const [k, v] of Object.entries(input.fields)) {
        const key = String(k).trim()
        if (!key) continue
        const val = String(v ?? '')
        if (val) fields[key] = val.slice(0, 8000)
      }
    }
    for (const [k, v] of [['用户名', input.username], ['密码', input.password], ['网址', input.url]]) {
      if (v) fields[k] = String(v).slice(0, 8000)
    }
    // 自由正文:若是卡密/多行 Key:Value 自动拆成独立可复制字段;普通备忘整段存进「内容」
    const body = String(input.body || '').trim()
    let bodyNote = ''
    let bodyParsed = null
    if (body && !Object.keys(fields).length) {
      const out = parseStructuredBody(body)
      Object.assign(fields, out.fields)
      bodyNote = out.note || ''
      bodyParsed = out.parsed || null
    }
    const fileIds = this.pickFileIds(input.files)
    const noteText = (String(input.note || '').trim() || bodyNote).slice(0, 4000)
    // 只有附件、或只有一段说明,也算一条(一张截图 + 标题就是很多人的记法);
    // 转存进来的条目往往就是「标题 + 说明」,不能在这里被拦下
    if (!Object.keys(fields).length && !fileIds.length && !noteText.trim()) throw new Error('至少要有一点内容')
    const vault = this.vaultRaw({ fresh: true })
    const now = Date.now()
    const blob = this.encryptPayload({ fields, note: noteText, files: fileIds })
    const rawColl = DeskStore.normalizeCollection(input.collection)
    const collection = rawColl || DeskStore.normalizeCollection(
      inferSecretCollection(
        title,
        fields['网址'] || input.url || '',
        body + ' ' + noteText,
        fields['用户名'] || input.username || (bodyParsed && bodyParsed.username) || '',
      ),
    )
    const entry = {
      id: uid('s-'),
      title: title.slice(0, 120),
      tags: Array.isArray(input.tags) ? input.tags.map(String).filter(Boolean).slice(0, 12) : [],
      collection,
      // 同一合集内按 order 升序;新条目先放末尾,用户可拖动重排
      order: this.nextSecretOrder(collection),
      createdAt: now,
      updatedAt: now,
      ...blob,
    }
    vault.entries.unshift(entry)
    this.writeVault(vault)
    // 附件在写密文成功之后才加密搬迁:先建后改,失败也不丢原件
    for (const id of fileIds) {
      try { this.setFileSecret(id, true); this.attachFiles('secret', entry.id, [id]) } catch { /* 搬不动就留在外面,数据还在 */ }
    }
    return { id: entry.id, title: entry.title, tags: entry.tags, collection: entry.collection, createdAt: now }
  },

  listSecrets() {
    return this.vaultRaw().entries.map((e) => ({
      id: e.id, title: e.title, tags: e.tags || [],
      collection: DeskStore.normalizeCollection(e.collection),
      order: Number.isFinite(Number(e.order)) ? Number(e.order) : 0,
      createdAt: e.createdAt, updatedAt: e.updatedAt,
      fieldCount: 0,
    }))
  },

  findSecret(query) {
    const q = String(query || '').trim().toLowerCase()
    const entries = this.vaultRaw().entries
    if (!q) return null
    return entries.find((e) => e.id === query) || entries.find((e) => e.title.toLowerCase() === q) || entries.find((e) => e.title.toLowerCase().includes(q))
  },

  getSecret(query) {
    const entry = this.findSecret(query)
    if (!entry) return null
    const payload = this.decryptPayload(entry)
    return {
      id: entry.id, title: entry.title, tags: entry.tags || [],
      collection: DeskStore.normalizeCollection(entry.collection),
      order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : 0,
      createdAt: entry.createdAt, updatedAt: entry.updatedAt,
      fields: payload.fields || {}, note: payload.note || '',
      // 只给元信息;原件走 /desk-kit-api/files/<id>(读的时候才解密)
      files: (Array.isArray(payload.files) ? payload.files : [])
        .map((fid) => (this.data.files || []).find((f) => f.id === fid))
        .filter(Boolean)
        .map((f) => ({ ...f })),
    }
  },

  deleteSecret(query) {
    const entry = this.findSecret(query)
    if (!entry) throw new Error('找不到条目 ' + query)
    let fileIds = []
    try { fileIds = this.decryptPayload(entry).files || [] } catch { /* 解不开就按记录里的归属清 */ }
    const vault = this.vaultRaw({ fresh: true })
    vault.entries = vault.entries.filter((e) => e.id !== entry.id)
    this.writeVault(vault)
    // 只删「还挂在这条名下」的附件:转存时已经搬到别处的不算,不能跟着一起清
    const owned = (this.data.files || [])
      .filter((f) => (f.kind === 'secret' && f.ownerId === entry.id) || (!f.kind && fileIds.includes(f.id)))
      .map((f) => f.id)
    this.dropFiles([...new Set(owned)])
    return { deleted: entry.id, title: entry.title }
  },

  updateSecret(query, patch = {}) {
    // 注意:必须在同一个 vault 对象里找条目并就地改 —— findSecret() 会重新读盘,
    // 改到的副本写不回去(踩过一次:更新成功但读回还是旧值)。
    const vault = this.vaultRaw({ fresh: true })
    const q = String(query || '').trim().toLowerCase()
    const entry = vault.entries.find((e) => e.id === query)
      || vault.entries.find((e) => e.title.toLowerCase() === q)
      || vault.entries.find((e) => e.title.toLowerCase().includes(q))
    if (!entry) throw new Error('找不到条目 ' + query)
    const current = this.decryptPayload(entry)
    const fields = { ...(current.fields || {}) }
    if (patch.fields && typeof patch.fields === 'object') {
      for (const [k, v] of Object.entries(patch.fields)) {
        if (v === null || v === '') delete fields[String(k)]
        else fields[String(k)] = String(v).slice(0, 8000)
      }
    }
    // 编辑正文:保留结构化字段(Key: Value / 卡密),不再把用户名密码全部压扁成一条不可单独复制的「内容」
    let parsedBodyNote = null
    if (typeof patch.body === 'string') {
      const body = patch.body.trim()
      const hasFilesAfter = Array.isArray(patch.files) ? patch.files.length > 0 : (Array.isArray(current.files) && current.files.length > 0)
      if (!body && !hasFilesAfter) throw new Error('内容不能为空')
      for (const k of Object.keys(fields)) delete fields[k]
      if (body) {
        const out = parseStructuredBody(body)
        Object.assign(fields, out.fields)
        parsedBodyNote = out.note
      }
    }
    if (patch.title) entry.title = String(patch.title).slice(0, 120)
    if (Array.isArray(patch.tags)) entry.tags = patch.tags.map(String).filter(Boolean).slice(0, 12)
    if (patch.collection !== undefined) {
      const next = DeskStore.normalizeCollection(patch.collection)
      if (next !== DeskStore.normalizeCollection(entry.collection)) {
        entry.collection = next
        entry.order = this.nextSecretOrder(next, entry.id)
      }
    }
    if (patch.order !== undefined && Number.isFinite(Number(patch.order))) entry.order = Number(patch.order)
    const note = typeof patch.note === 'string'
      ? patch.note.slice(0, 4000)
      : (parsedBodyNote !== null ? parsedBodyNote.slice(0, 4000) : current.note || '')
    const removeWanted = new Set(Array.isArray(patch.removeFiles) ? patch.removeFiles.map(String) : [])
    let fileIds = Array.isArray(current.files) ? current.files.slice() : []
    if (patch.files !== undefined) fileIds = this.pickFileIds(patch.files)
    else if (removeWanted.size) fileIds = fileIds.filter((fid) => !removeWanted.has(fid))
    Object.assign(entry, this.encryptPayload({ fields, note, files: fileIds }))
    entry.updatedAt = Date.now()
    this.writeVault(vault)
    // 加进来的加密、明确移掉的删除原件、脱钩未删的还回明文
    const before = new Set(Array.isArray(current.files) ? current.files : [])
    for (const id of fileIds) {
      try { this.setFileSecret(id, true); this.attachFiles('secret', entry.id, [id]) } catch { }
    }
    const dropIds = [...removeWanted].filter((id) => before.has(id) && !fileIds.includes(id))
    if (dropIds.length) this.dropFiles(dropIds)
    for (const id of before) {
      if (!fileIds.includes(id) && !removeWanted.has(id)) { try { this.setFileSecret(id, false) } catch { } }
    }
    return { id: entry.id, title: entry.title }
  },

  /**
   * 合集内拖动排序:只接受当前合集里真实存在的 id,按传入顺序重编号。
   * 不跨合集搬家(搬家请走 updateSecret 的 collection),避免拖一下改错归属。
   */
  reorderSecrets(collection, ids) {
    const target = DeskStore.normalizeCollection(collection)
    const vault = this.vaultRaw({ fresh: true })
    const wanted = Array.isArray(ids) ? ids.map(String) : []
    const seen = new Set()
    for (const id of wanted) {
      if (!id || seen.has(id)) throw new Error('排序列表里有重复或空 id')
      seen.add(id)
    }
    const byId = new Map(vault.entries.map((e) => [e.id, e]))
    for (const id of wanted) {
      const entry = byId.get(id)
      if (!entry) throw new Error('排序列表里有不存在的条目:' + id)
      if (DeskStore.normalizeCollection(entry.collection) !== target) {
        throw new Error('不能把别的合集拖进来排序:' + entry.title)
      }
    }
    // 传入的 id 先按新顺序占 0..n-1;没传到的同合集条目接在后面,
    // 保持原有相对顺序,避免「只排了一部分」时出现重复 order。
    let next = 0
    for (const id of wanted) byId.get(id).order = next++
    const rest = vault.entries
      .filter((e) => DeskStore.normalizeCollection(e.collection) === target && !seen.has(e.id))
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    for (const e of rest) e.order = next++
    this.writeVault(vault)
    return { collection: target, count: wanted.length }
  },

  /**
   * 一键智能整理保险库(全程仅在本地内存加解密,返回统计不含任何明文凭据):
   * 1) 为未分类条目自动归入合适合集(谷歌账号 / 梯子订阅 / AI 与 API / 开发与云 / 网盘与资源 / 邮箱与社交);
   * 2) 清理多行/自动发货模板污染的标题(如「邮箱----，以实际自动发货卡密为准）\n...」);
   * 3) 将单字段「内容」里未拆开的卡密/谷歌账号或识别错位的账号字段整理成清晰独立字段,保留原备忘不丢内容。
   */
  autoOrganizeSecrets() {
    const vault = this.vaultRaw({ fresh: true })
    const key = this.masterKey()
    let changed = 0
    let grouped = 0
    let titled = 0
    let structured = 0
    let mutated = false

    for (const entry of vault.entries) {
      let payload = null
      try { payload = this.decryptPayload(entry, key) } catch { continue }
      const fields = (payload && payload.fields && typeof payload.fields === 'object') ? { ...payload.fields } : {}
      let note = String((payload && payload.note) || '')
      const files = Array.isArray(payload && payload.files) ? payload.files : []
      let payloadChanged = false
      let entryChanged = false

      // 1) 修复字段误识别(例如把「以实际自动发货卡密为准」当用户名,或把卡密整段塞在「内容」里)
      const combinedSource = [
        fields['内容'] || '',
        note || '',
        entry.title || '',
      ].filter(Boolean).join('\n')
      const badUser = fields['用户名'] && /以实际|自动发货|卡密为准|----/.test(String(fields['用户名']))
      const unparsedBlob = (Object.keys(fields).length === 1 && typeof fields['内容'] === 'string') || badUser
      let reparsed = null
      if (unparsedBlob && combinedSource.trim()) {
        reparsed = parseSecretEntry(combinedSource)
        if (reparsed && reparsed.structured) {
          const nextFields = {}
          if (reparsed.username) nextFields['用户名'] = reparsed.username
          if (reparsed.password) nextFields['密码'] = reparsed.password
          if (reparsed.url) nextFields['网址'] = reparsed.url
          for (const [k, v] of Object.entries(reparsed.fields || {})) {
            if (v && !nextFields[k]) nextFields[k] = v
          }
          if (Object.keys(nextFields).length >= 2 || (badUser && Object.keys(nextFields).length >= 1)) {
            for (const k of Object.keys(fields)) delete fields[k]
            Object.assign(fields, nextFields)
            if (reparsed.note && reparsed.note !== note) note = reparsed.note
            payloadChanged = true
            structured++
          }
        }
      }

      // 2) 自动归入合集(仅补充未分类条目,绝不覆盖用户手动分好的合集)
      const curColl = DeskStore.normalizeCollection(entry.collection)
      if (!curColl) {
        const guess = DeskStore.normalizeCollection(
          inferSecretCollection(
            entry.title,
            fields['网址'] || '',
            Object.values(fields).join(' ') + ' ' + note,
            fields['用户名'] || (reparsed && reparsed.username) || '',
          ),
        )
        if (guess) {
          entry.collection = guess
          entry.order = this.nextSecretOrder(guess, entry.id)
          grouped++
          entryChanged = true
        }
      }

      // 3) 清理明显被多行/发货模板污染的标题(保留用户自己起的好标题)
      if (NOISY_TITLE_RE.test(String(entry.title || ''))) {
        const p = reparsed || parseSecretEntry(combinedSource)
        const userEmail = fields['用户名'] || (p && p.username) || ''
        let clean = ''
        if (entry.collection === '谷歌账号' && userEmail) {
          clean = '谷歌账号 · ' + userEmail
        } else if (p && p.title && !NOISY_TITLE_RE.test(p.title) && !/@$/.test(p.title)) {
          clean = p.title
        } else if (userEmail) {
          clean = userEmail
        } else {
          const first = String(entry.title || '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && !/^https?:\/\//i.test(s) && !NOISY_TITLE_RE.test(s))
          if (first) clean = first.slice(0, 60)
        }
        if (clean && clean !== entry.title) {
          entry.title = clean.slice(0, 80)
          titled++
          entryChanged = true
        }
      }

      if (payloadChanged) {
        Object.assign(entry, this.encryptPayload({ fields, note, files }))
        entryChanged = true
      }
      if (entryChanged) {
        entry.updatedAt = Date.now()
        changed++
        mutated = true
      }
    }

    if (mutated) this.writeVault(vault)
    return { changed, updated: changed, grouped, retitled: titled, restructured: structured, titled, structured, total: vault.entries.length }
  },

}
