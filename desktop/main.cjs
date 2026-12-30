'use strict'
/**
 * dsh-desk-kit 桌面随手球主进程(Electron)。
 *
 * 两种运行模式:
 *   1. DSH 宿主拉起(DSH_DK_BRIDGE=1):通过 stdin/stdout JSON-Line 与 index.js 共享同一份 DeskStore 与 AI 分类;
 *   2. 独立模式(npm run desktop / 双击启动):直接在进程内加载 store.js/capture.js 读写 $DSH_HOME/desk-kit/。
 */
let electronApi
try {
  electronApi = require('electron')
} catch (error) {
  process.stderr.write(
    '[desk-kit desktop] 启动失败:请不要设置 ELECTRON_RUN_AS_NODE。原始错误: ' +
      String((error && error.message) || error) + '\n',
  )
  process.exit(3)
}

const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  shell,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  globalShortcut,
} = electronApi
const http = require('node:http')
const crypto = require('node:crypto')
const zlib = require('node:zlib')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { createRequire } = require('node:module')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..')
const BRIDGE_MODE = process.env.DSH_DK_BRIDGE === '1'
const IPC_PREFIX = '__DK_IPC__:'
const BRIDGE_TOKEN = crypto.randomBytes(16).toString('hex')

function dshHomeDir() {
  return process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')
}

function resolveStoreRoot() {
  return process.env.DSH_DK_ROOT || path.join(dshHomeDir(), 'desk-kit')
}

app.setName('dsh-desk-kit-desktop')
if (process.platform === 'win32') {
  app.setAppUserModelId(BRIDGE_MODE ? 'com.dsh.deskkit.helper' : 'com.dsh.deskkit.app')
  // 默认启用 GPU 硬件加速以保证 60/120fps 丝滑翻页与滚动;仅在显式设置 DSH_DK_SOFTWARE_GL=1 时回退软件合成
  if (process.env.DSH_DK_SOFTWARE_GL === '1') {
    app.disableHardwareAcceleration()
  }
  if (process.env.DSH_DK_GPU_SANDBOX !== '1') {
    app.commandLine.appendSwitch('disable-gpu-sandbox')
  }
}
const SMOKE_MODE = process.env.DSH_DK_SMOKE === '1'
try {
  const userDataDir = SMOKE_MODE
    ? path.join(resolveStoreRoot(), 'electron-smoke-data')
    : path.join(app.getPath('appData'), 'dsh-desk-kit-desktop')
  fs.mkdirSync(userDataDir, { recursive: true })
  app.setPath('userData', userDataDir)
} catch {
  const fb = path.join(resolveStoreRoot(), 'electron-data')
  try { fs.mkdirSync(fb, { recursive: true }); app.setPath('userData', fb) } catch {}
}

let hostGone = false
function exitForDeadHost() {
  if (hostGone) return
  hostGone = true
  try { app.exit(0) } catch { process.exit(0) }
}

for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err) => {
    if (err && (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED')) exitForDeadHost()
  })
}

let gotLock = SMOKE_MODE ? true : app.requestSingleInstanceLock()
if (!gotLock && BRIDGE_MODE) {
  // DSH 热重载插件时旧进程可能刚刚在退出,短暂等待后再抢一次单实例锁
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 350) } catch {}
  gotLock = app.requestSingleInstanceLock()
}
if (!gotLock) {
  try { process.stderr.write('[desk-kit desktop] 已有随手球实例正在运行,本实例退出\n') } catch {}
  app.exit(0)
}

// ---------------- 桥接通道 / 独立 Store 适配 ----------------
let bridgeSeq = 0
const pendingBridge = new Map()
let latestState = null
let onStatePush = () => {}
let bridgeCallbackUrl = ''

if (BRIDGE_MODE) {
  // Windows GUI 子系统的 electron.exe 收不到 piped stdin 且会立即触发 end/close,
  // 宿主存活仅靠 stdout/stderr 的 EPIPE 与 HOST_PID 轮询(kill(pid, 0) === ESRCH)。
  const hostPid = Number(process.env.DSH_DK_HOST_PID)
  if (Number.isInteger(hostPid) && hostPid > 0) {
    const t = setInterval(() => {
      try { process.kill(hostPid, 0) } catch (e) { if (e && e.code === 'ESRCH') exitForDeadHost() }
    }, 2000)
    if (t.unref) t.unref()
  }
}

function bridgeCall(method, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = ++bridgeSeq
    const timer = setTimeout(() => {
      if (pendingBridge.has(id)) {
        pendingBridge.delete(id)
        reject(new Error('与宿主通信超时'))
      }
    }, 20000)
    pendingBridge.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v) },
      reject: (e) => { clearTimeout(timer); reject(e) },
    })
    try {
      process.stdout.write(IPC_PREFIX + JSON.stringify({ id, method, cb: bridgeCallbackUrl, ...payload }) + '\n')
    } catch (e) {
      clearTimeout(timer)
      pendingBridge.delete(id)
      reject(e)
    }
  })
}

let standaloneBackend = null
async function getStandaloneBackend() {
  if (standaloneBackend) return standaloneBackend
  const [storeMod, capMod, pasteMod] = await Promise.all([
    import(pathToFileURL(path.join(ROOT, 'store.js')).href),
    import(pathToFileURL(path.join(ROOT, 'capture.js')).href),
    import(pathToFileURL(path.join(ROOT, 'paste.js')).href),
  ])
  const { DeskStore, MAX_FILE_BYTES } = storeMod
  const { parseCapture, describeCapture } = capMod
  const { downloadImage, imageNameFrom } = pasteMod
  const store = new DeskStore(resolveStoreRoot())
  const MAX_BLOB_BYTES = 256 * 1024 * 1024

  const findReminder = (q) => {
    const s = String(q || '').trim()
    return store.data.reminders.find((r) => r.id === s) || store.data.reminders.find((r) => r.title.includes(s))
  }

  const SETTINGS_SPEC = {
    muted: { type: 'boolean' },
    sound: { type: 'boolean' },
    linkFavicons: { type: 'boolean' },
    floatFab: { type: 'boolean' },
    fabAutoHide: { type: 'boolean' },
    desktopBall: { type: 'boolean' },
    promptAutoHide: { type: 'boolean' },
    classifyProvider: { type: 'string', max: 200 },
    classifyModel: { type: 'string', max: 200 },
    trashKeepDays: { type: 'int', min: 0, max: 3650, round: true },
  }

  function applySettings(payload) {
    let changed = false
    for (const [key, spec] of Object.entries(SETTINGS_SPEC)) {
      if (!Object.hasOwn(payload, key)) continue
      const v = payload[key]
      let next
      if (spec.type === 'boolean') { if (typeof v !== 'boolean') continue; next = v }
      else if (spec.type === 'string') { if (typeof v !== 'string') continue; next = v.slice(0, spec.max) }
      else if (spec.type === 'int') { if (!Number.isFinite(v)) continue; next = Math.max(spec.min, Math.min(spec.max, Math.round(v))) }
      else continue
      if (store.data.settings[key] !== next) { store.data.settings[key] = next; changed = true }
    }
    return changed
  }

  function runCapture(text, opts = {}) {
    const forceKind = opts && typeof opts.forceKind === 'string' ? opts.forceKind : ''
    const files = Array.isArray(opts && opts.files) ? opts.files : []
    const raw = String(text || '').trim()
    if (!raw && files.length) {
      if (forceKind === 'secret') {
        const item = store.addSecret({ title: '加密图片附件', files })
        return { parsed: { kind: 'secret', title: item.title, files }, reply: '已加密存进保险库', item, created: { kind: 'secret', id: item.id } }
      }
      const note = store.addNote({ text: '', files })
      return { parsed: { kind: 'note', text: '', files }, reply: '已收进便签(' + files.length + ' 个附件)', item: note, created: { kind: 'note', id: note.id } }
    }
    const parsed = parseCapture(raw, new Date(), { forceKind })
    if (files.length) parsed.files = files
    if (parsed.kind === 'multi') {
      const created = []
      const have = new Set((store.data.reminders || []).map((r) => String(r.url || '').replace(/\/+$/, '')))
      for (const site of parsed.sites) {
        const key = String(site.url).replace(/\/+$/, '')
        if (have.has(key)) continue
        created.push(store.addReminder({ title: site.title, time: '21:00', weekdays: [], leadMin: 0, url: site.url, note: '每天打卡' }))
        have.add(key)
      }
      return { parsed, reply: '已整理成 ' + created.length + ' 条每日打卡提醒', item: created, created: { kind: 'reminder', ids: created.map((x) => x.id) } }
    }
    if (parsed.kind === 'link') {
      const item = store.addLink({ title: parsed.title, url: parsed.url, group: parsed.group, note: parsed.note || '' })
      return { parsed, reply: item.deduped ? '这个网址已经收过了,已顶到前面:' + item.title : describeCapture(parsed), item, created: { kind: 'link', id: item.id, deduped: !!item.deduped } }
    }
    if (parsed.kind === 'secret') {
      const item = store.addSecret({ title: parsed.title, username: parsed.username, password: parsed.password, url: parsed.url, collection: parsed.collection || '', fields: parsed.fields, body: parsed.body, files: parsed.files, note: parsed.note })
      return { parsed, reply: describeCapture(parsed), item, created: { kind: 'secret', id: item.id } }
    }
    if (parsed.kind === 'reminder') {
      const r = store.addReminder({ title: parsed.title, time: parsed.time, weekdays: parsed.weekdays, date: parsed.date, lunar: parsed.lunar, annual: parsed.annual, yearly: parsed.yearly, monthly: parsed.monthly, leadMin: parsed.leadMin, url: parsed.url, note: parsed.note || '' })
      return { parsed, reply: describeCapture(parsed), item: r, created: { kind: 'reminder', id: r.id, deduped: !!r.deduped } }
    }
    const note = store.addNote({ text: parsed.text || raw, files: parsed.files })
    return { parsed, reply: describeCapture(parsed), item: note, created: { kind: 'note', id: note.id, deduped: !!note.deduped } }
  }

  async function act(action, payload = {}) {
    switch (action) {
      case 'capture': return runCapture(payload.text, { forceKind: payload.forceKind, files: payload.files })
      case 'note.add': return store.addNote(payload)
      case 'file.delete': return { deleted: store.dropFiles([String(payload.id || '')]) }
      case 'storage.get': return store.storage()
      case 'import.run': return store.importBackup(payload.backup || payload, { mode: payload.mode, confirm: payload.confirm === true })
      case 'cleanup.run': {
        const done = store.sweepTrash({ keepDays: Number.isFinite(Number(payload.keepDays)) ? Math.round(Number(payload.keepDays)) : undefined })
        return { ...done, human: DeskStore.humanBytes(done.bytes) }
      }
      case 'search.all': return store.searchAll(payload.query, { includeTrash: !!payload.includeTrash, deepVault: !!payload.deepVault })
      case 'file.attach': return store.attachFiles(String(payload.kind || 'note'), String(payload.ownerId || ''), payload.ids || [])
      case 'note.touch': return store.touchNote(String(payload.id || ''))
      case 'note.update': return store.updateNote(payload.id, payload)
      case 'note.delete': return store.deleteNote(payload.id)
      case 'note.restore': return store.restoreNote(payload.id)
      case 'note.purge': return store.purgeNote(payload.id)
      case 'note.complete': return store.completeNote(payload.id, payload.done !== false)
      case 'reminder.add': return store.addReminder(payload)
      case 'reminder.update': return store.updateReminder(payload.id, payload)
      case 'reminder.delete': return store.deleteReminder(payload.id)
      case 'reminder.restore': return store.restoreReminder(payload.id)
      case 'reminder.purge': return store.purgeReminder(payload.id)
      case 'reminder.checkin': { const r = findReminder(payload.id || payload.query); if (!r) throw new Error('找不到提醒'); return store.checkin(r.id, payload.date) }
      case 'reminder.checkinAll': return store.checkinAll(payload)
      case 'reminder.uncheckin': { const r = findReminder(payload.id || payload.query); if (!r) throw new Error('找不到提醒'); return store.uncheckin(r.id, payload.date) }
      case 'reminder.uncheckinAll': return store.uncheckinAll(payload)
      case 'reminder.snooze': { const r = findReminder(payload.id || payload.query); if (!r) throw new Error('找不到提醒'); return store.snooze(r.id, payload.minutes) }
      case 'reminder.snoozeAll': return store.snoozeAll(payload.minutes)
      case 'alert.ack': return store.ackAlert(payload.id)
      case 'alert.ackAll': return store.ackAll()
      case 'alert.unackAll': return store.unackAll()
      case 'link.add': return store.addLink(payload)
      case 'link.update': return store.updateLink(payload.id, payload)
      case 'link.delete': return store.deleteLink(payload.id)
      case 'link.restore': return store.restoreLink(payload.id)
      case 'link.purge': return store.purgeLink(payload.id)
      case 'link.touch': return store.touchLink(payload.id)
      case 'link.autoGroup': return store.autoGroupLinks()
      case 'prompt.add': return store.addPrompt(payload)
      case 'prompt.update': return store.updatePrompt(payload.id, payload)
      case 'prompt.use': return store.usePrompt(payload.id)
      case 'prompt.delete': return store.deletePrompt(payload.id)
      case 'prompt.restore': return store.restorePrompt(payload.id)
      case 'prompt.purge': return store.purgePrompt(payload.id)
      case 'prompt.seed': return store.seedStarterPrompts()
      case 'prompt.export': return store.exportPromptPack()
      case 'prompt.import': return store.importPromptPack(payload.pack || payload)
      case 'apikey.provider.add': return store.addApiProvider(payload)
      case 'apikey.provider.update': return store.updateApiProvider(payload.id, payload)
      case 'apikey.provider.delete': return store.deleteApiProvider(payload.id)
      case 'apikey.bulkImport': return store.bulkImportApiProviders(payload)
      case 'apikey.key.models': return store.updateApiKeyModels(payload)
      case 'apikey.pingModel': return await store.pingApiModel(payload)
      case 'apikey.reveal': return store.revealApiKeys(payload)
      case 'apikey.probe': return await store.probeApiKeys({
        scope: payload.scope,
        providerId: payload.providerId,
        keyId: payload.keyId,
        category: payload.category,
        forAI: false,
      })
      case 'item.convert': {
        const r = store.convertItem(payload.kind, payload.id, payload.to)
        const NAME = { note: '便签', link: '网页', secret: '保险库', reminder: '提醒' }
        const what = r.item.title || String(r.item.text || '').slice(0, 20).trim() || '这条'
        return { ...r, reply: '已转到' + NAME[r.to || payload.to] + ':' + what }
      }
      case 'secret.add': return store.addSecret(payload)
      case 'secret.update': return store.updateSecret(payload.query || payload.id, payload)
      case 'secret.reorder': return store.reorderSecrets(payload.collection || '', payload.ids || [])
      case 'secret.autoOrganize': return store.autoOrganizeSecrets()
      case 'secret.delete': return store.deleteSecret(payload.query || payload.id)
      case 'secret.get': { const f = store.getSecret(payload.query || payload.id); if (!f) throw new Error('找不到条目'); return f }
      case 'settings.update': { if (applySettings(payload)) store.save(); return store.data.settings }
      default: throw new Error('未知 action: ' + action)
    }
  }

  standaloneBackend = {
    getState() {
      store.refresh()
      store.tick()
      return store.snapshot()
    },
    async act(action, payload) {
      store.refresh()
      store.tick()
      const result = await act(action, payload)
      return { result, state: store.snapshot() }
    },
    exportAll() {
      store.refresh()
      return store.exportAll()
    },
    importBackup(backup, opts) {
      store.refresh()
      const report = store.importBackup(backup, opts)
      store.tick()
      return { report, state: store.snapshot() }
    },
    readFile(id) {
      store.refresh()
      return store.readFileBytes(id)
    },
    addFile(buf, name, mime, secret = false) {
      store.refresh()
      const used = store.storage().bytes.blobs
      if (used + buf.length > MAX_BLOB_BYTES) throw new Error('附件总量已到上限')
      if (buf.length > MAX_FILE_BYTES) throw new Error('单个附件超过 24MB 上限')
      const file = store.addFile({ buffer: buf, name, mime, secret: !!secret })
      store.tick()
      return { file, state: store.snapshot() }
    },
    async addFileFromUrl(url, secret = false) {
      store.refresh()
      const got = await downloadImage(url, MAX_FILE_BYTES)
      const used = store.storage().bytes.blobs
      if (used + got.buffer.length > MAX_BLOB_BYTES) throw new Error('附件总量已到上限')
      const file = store.addFile({ buffer: got.buffer, name: imageNameFrom(got.url, got.mime), mime: got.mime, secret: !!secret })
      store.tick()
      return { file, state: store.snapshot() }
    },
  }
  return standaloneBackend
}

async function apiState() {
  const st = BRIDGE_MODE
    ? await bridgeCall('snapshot')
    : (await getStandaloneBackend()).getState()
  // 用当前最新本地 domains/apikeys.js 补齐最新字段（consoleUrl/headers/favoriteModels/customModels/quota/modelPings），
  // 避免宿主旧进程缓存缺少新字段
  if (BRIDGE_MODE && st) {
    try {
      const local = (await getStandaloneBackend()).getState()
      if (local && Array.isArray(local.apiProviders)) {
        st.apiProviders = local.apiProviders
        st.apiKeyStats = local.apiKeyStats
      }
    } catch {}
  }
  latestState = st
  onStatePush(st)
  return st
}

const LOCAL_APIKEY_ACTIONS = new Set([
  'apikey.provider.add',
  'apikey.provider.update',
  'apikey.provider.delete',
  'apikey.bulkImport',
  'apikey.key.models',
  'apikey.pingModel',
  'apikey.probe',
  'apikey.reveal',
])

async function apiAct(action, payload) {
  let res
  if (LOCAL_APIKEY_ACTIONS.has(action)) {
    // 全部 apikey.* 走当前进程最新加载的 domains/apikeys.js 执行落盘，热更新后无需重启 DSH 宿主即可立刻生效
    res = await (await getStandaloneBackend()).act(action, payload)
    if (BRIDGE_MODE) {
      try {
        const fresh = await bridgeCall('snapshot')
        if (fresh) {
          fresh.apiProviders = res.state.apiProviders
          fresh.apiKeyStats = res.state.apiKeyStats
          res = { ...res, state: fresh }
        }
      } catch {}
    }
  } else {
    res = BRIDGE_MODE
      ? await bridgeCall('act', { action, payload })
      : await (await getStandaloneBackend()).act(action, payload)
  }
  if (res && res.state) {
    latestState = res.state
    onStatePush(res.state)
  }
  return res
}

// ---------------- React UMD 解析 + 内部回环服务 ----------------
function resolveUmd(pkgName) {
  const realHomeDsh = path.join(os.homedir(), '.dsh')
  const candidates = [
    path.join(dshHomeDir(), 'profiles', 'desktop', 'package.json'),
    path.join(realHomeDsh, 'profiles', 'desktop', 'package.json'),
    path.join(ROOT, 'package.json'),
  ]
  for (const from of candidates) {
    try {
      const r0 = createRequire(from)
      let rd = r0
      try { rd = createRequire(r0.resolve('react-dom/package.json')) } catch {}
      let main
      try { main = rd.resolve(pkgName) } catch { main = r0.resolve(pkgName) }
      const dir = path.dirname(main)
      for (const file of [pkgName + '.production.min.js', pkgName + '.development.js']) {
        const p = path.join(dir, 'umd', file)
        if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8')
      }
    } catch {}
  }
  throw new Error('找不到 ' + pkgName + ' UMD 构建')
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (c) => {
      total += c.length
      if (total > maxBytes) { reject(new Error('请求体过大')); return }
      chunks.push(c)
    })
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) }
      catch { reject(new Error('非法 JSON')) }
    })
    req.on('error', reject)
  })
}

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (c) => {
      total += c.length
      if (total > maxBytes) { reject(new Error('文件过大')); return }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

let httpServer = null
let serverPort = 0

function startHttpServer() {
  // 静态资源启动时一次性预编码为 Buffer,避免每次响应重复 UTF-8 编码 ~450KB 脚本
  const REACT_JS = Buffer.from(resolveUmd('react'), 'utf8')
  const REACT_DOM_JS = Buffer.from(resolveUmd('react-dom'), 'utf8')
  const CLIENT_JS = fs.readFileSync(path.join(ROOT, 'client.js'))
  const BALL_HTML = fs.readFileSync(path.join(__dirname, 'ball.html'))
  const PANEL_HTML = fs.readFileSync(path.join(__dirname, 'panel.html'))
  const ALERT_HTML = fs.readFileSync(path.join(__dirname, 'alert.html'))

  httpServer = http.createServer(async (req, res) => {
    const remote = String((req.socket && req.socket.remoteAddress) || '')
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) {
      res.writeHead(403); res.end('forbidden'); return
    }
    const url = new URL(String(req.url || '/'), 'http://127.0.0.1')
    const p = url.pathname
    const send = (code, type, body) => {
      const headers = { 'content-type': type, 'cache-control': 'no-store' }
      if (Buffer.isBuffer(body)) headers['content-length'] = String(body.length)
      res.writeHead(code, headers)
      res.end(body)
    }
    if (p === '/ball.html') return send(200, 'text/html; charset=utf-8', BALL_HTML)
    if (p === '/panel.html') return send(200, 'text/html; charset=utf-8', PANEL_HTML)
    if (p === '/alert.html') return send(200, 'text/html; charset=utf-8', ALERT_HTML)
    if (p === '/react.js') return send(200, 'application/javascript; charset=utf-8', REACT_JS)
    if (p === '/react-dom.js') return send(200, 'application/javascript; charset=utf-8', REACT_DOM_JS)
    if (p === '/client.js') return send(200, 'application/javascript; charset=utf-8', CLIENT_JS)

    // 宿主 -> Helper 内部回环投递入口(替代 Windows 上不可用的 piped stdin)
    if (BRIDGE_MODE && p === '/__dk_bridge_cb' && String(req.method || '').toUpperCase() === 'POST') {
      if (req.headers['x-dk-bridge-token'] !== BRIDGE_TOKEN) return send(403, 'text/plain', 'forbidden')
      try {
        const msg = await readJsonBody(req, 32 * 1024 * 1024)
        if (msg && msg.id && pendingBridge.has(msg.id)) {
          const cb = pendingBridge.get(msg.id)
          pendingBridge.delete(msg.id)
          if (msg.ok) cb.resolve(msg.result)
          else cb.reject(new Error(msg.error || 'bridge error'))
        }
        return send(200, 'text/plain', 'ok')
      } catch (e) {
        return send(400, 'text/plain', String((e && e.message) || e))
      }
    }
    if (BRIDGE_MODE && p === '/__dk_bridge_state' && String(req.method || '').toUpperCase() === 'POST') {
      if (req.headers['x-dk-bridge-token'] !== BRIDGE_TOKEN) return send(403, 'text/plain', 'forbidden')
      try {
        const msg = await readJsonBody(req, 8 * 1024 * 1024)
        if (msg && msg.state) {
          latestState = msg.state
          onStatePush(msg.state)
        }
        return send(200, 'text/plain', 'ok')
      } catch (e) {
        return send(400, 'text/plain', String((e && e.message) || e))
      }
    }

    if (!p.startsWith('/desk-kit-api')) return send(404, 'text/plain; charset=utf-8', 'not found')

    const method = String(req.method || 'GET').toUpperCase()
    if (method === 'GET' && p.startsWith('/desk-kit-api/files/')) {
      try {
        const id = decodeURIComponent(p.slice('/desk-kit-api/files/'.length))
        const got = BRIDGE_MODE
          ? await bridgeCall('readFile', { id })
          : await (await getStandaloneBackend()).readFile(id)
        const bytes = Buffer.isBuffer(got.bytes) ? got.bytes : Buffer.from(got.bytesBase64 || '', 'base64')
        res.writeHead(200, {
          'content-type': (got.rec && got.rec.mime) || 'application/octet-stream',
          'content-length': String(bytes.length),
          'cache-control': 'private, max-age=31536000',
        })
        res.end(bytes)
      } catch (e) {
        send(404, 'application/json', JSON.stringify({ ok: false, error: String((e && e.message) || e) }))
      }
      return
    }

    if (req.headers['x-desk-kit'] !== '1') {
      return send(403, 'application/json', JSON.stringify({ ok: false, error: 'missing header' }))
    }

    try {
      if (method === 'GET' && p === '/desk-kit-api/models') {
        const providers = BRIDGE_MODE ? ((await bridgeCall('models')).providers || []) : []
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, providers }))
      }
      if (method === 'GET' && p === '/desk-kit-api/export') {
        const backup = BRIDGE_MODE ? (await bridgeCall('export')).backup : (await getStandaloneBackend()).exportAll()
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, backup }))
      }
      if (method === 'POST' && p === '/desk-kit-api/import') {
        const body = await readJsonBody(req, 32 * 1024 * 1024)
        const res2 = BRIDGE_MODE
          ? await bridgeCall('import', { backup: body.backup || body, mode: body.mode, confirm: body.confirm === true })
          : (await getStandaloneBackend()).importBackup(body.backup || body, { mode: body.mode, confirm: body.confirm === true })
        if (res2.state) { latestState = res2.state; onStatePush(res2.state) }
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, ...res2 }))
      }
      if (method === 'POST' && p === '/desk-kit-api/files/from-url') {
        const body = await readJsonBody(req)
        const res2 = BRIDGE_MODE
          ? await bridgeCall('uploadFromUrl', { url: body.url, secret: body.secret === true })
          : await (await getStandaloneBackend()).addFileFromUrl(body.url, body.secret === true)
        if (res2.state) { latestState = res2.state; onStatePush(res2.state) }
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, ...res2 }))
      }
      if (method === 'POST' && p === '/desk-kit-api/files') {
        const name = (() => { try { return decodeURIComponent(String(req.headers['x-file-name'] || '')) } catch { return '' } })()
        const mime = String(req.headers['content-type'] || '').split(';')[0].trim()
        const secret = String(req.headers['x-file-secret'] || '') === '1'
        const bytes = await readRawBody(req)
        const res2 = BRIDGE_MODE
          ? await bridgeCall('uploadFile', { name, mime, secret, bytesBase64: bytes.toString('base64') })
          : (await getStandaloneBackend()).addFile(bytes, name, mime, secret)
        if (res2.state) { latestState = res2.state; onStatePush(res2.state) }
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, ...res2 }))
      }
      if (method === 'GET') {
        const st = await apiState()
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, state: st }))
      }
      if (method === 'POST') {
        const body = await readJsonBody(req)
        const out = await apiAct(String(body.action || ''), body.payload || {})
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, ...out }))
      }
      send(405, 'application/json', JSON.stringify({ ok: false, error: 'method not allowed' }))
    } catch (err) {
      send(400, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: String((err && err.message) || err) }))
    }
  })

  return new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      serverPort = httpServer.address().port
      bridgeCallbackUrl = 'http://127.0.0.1:' + serverPort + '/__dk_bridge_cb'
      if (BRIDGE_MODE) {
        try {
          process.stdout.write(
            IPC_PREFIX +
              JSON.stringify({
                type: 'bridge-ready',
                callbackUrl: bridgeCallbackUrl,
                stateUrl: 'http://127.0.0.1:' + serverPort + '/__dk_bridge_state',
                token: BRIDGE_TOKEN,
              }) +
              '\n',
          )
        } catch {}
      }
      resolve(serverPort)
    })
  })
}

// ---------------- 托盘图标(程序化绘制 16×16 圆角随手板 PNG) ----------------
function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const crcTable = encodeRgbaPng.crc || (encodeRgbaPng.crc = (() => {
    const t = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
      t[n] = c >>> 0
    }
    return t
  })())
  const crc32 = (b) => {
    let c = 0xffffffff
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0)
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function buildTrayIcon() {
  const size = 16
  const buf = Buffer.alloc(size * size * 4, 0)
  const dark = nativeTheme.shouldUseDarkColors
  const fg = dark ? [245, 245, 247, 255] : [29, 29, 31, 255]
  const bg = dark ? [44, 44, 46, 240] : [255, 255, 255, 245]
  const put = (x, y, c) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return
    const i = (y * size + x) * 4
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = c[3]
  }
  for (let y = 1; y < 15; y++) {
    for (let x = 2; x < 14; x++) {
      if ((x === 2 || x === 13) && (y === 1 || y === 14)) continue
      const border = x === 2 || x === 13 || y === 1 || y === 14
      put(x, y, border ? fg : bg)
    }
  }
  for (let x = 5; x <= 10; x++) put(x, 1, fg)
  for (let x = 5; x <= 10; x++) put(x, 6, fg)
  for (let x = 5; x <= 9; x++) put(x, 9, fg)
  for (let x = 5; x <= 8; x++) put(x, 12, fg)
  return nativeImage.createFromBuffer(encodeRgbaPng(size, size, buf))
}

// ---------------- 窗口与自动贴边隐藏 ----------------
const CONFIG_FILE = () => path.join(resolveStoreRoot(), 'desktop-ball.json')
function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE(), 'utf8'))
    if (raw && typeof raw === 'object') return raw
  } catch {}
  return {}
}
function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true })
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(cfg, null, 2))
  } catch {}
}

app.whenReady().then(async () => {
  const geom = await import(pathToFileURL(path.join(__dirname, 'geometry.js')).href)
  await startHttpServer()

  const primaryArea = () => screen.getPrimaryDisplay().workArea
  let cfg = { autoHide: true, theme: 'system', pinned: false, mode: 'daily', ...loadConfig() }
  if (cfg.mode !== 'work' && cfg.mode !== 'prompts') cfg.mode = 'daily'
  if (!Number.isFinite(cfg.x) || !Number.isFinite(cfg.y)) {
    const d = geom.defaultBallState(primaryArea())
    cfg.edge = d.edge; cfg.x = d.x; cfg.y = d.y
  }
  if (!['left', 'right', 'top', 'bottom', null].includes(cfg.edge)) {
    cfg.edge = 'right'
  }

  let tucked = false
  let dragging = false
  let menuOpen = false
  let fileDialogOpen = false
  let tuckTimer = null
  let wakeTimer = null
  let animTimer = null
  let dragTimer = null
  const initArea = (() => {
    try { return screen.getDisplayNearestPoint({ x: cfg.x + geom.BALL_WIN / 2, y: cfg.y + geom.BALL_WIN / 2 }).workArea }
    catch { return primaryArea() }
  })()
  let ballBounds = geom.ballBoundsForState(cfg, cfg.edge, false, initArea)
  let ballPos = { x: ballBounds.x, y: ballBounds.y }

  const isDark = () => (cfg.theme === 'dark' ? true : cfg.theme === 'light' ? false : nativeTheme.shouldUseDarkColors)
  const dueOf = (st) => {
    if (!st) return 0
    const muted = !!(st.settings && st.settings.muted)
    const alerts = muted ? [] : (st.alerts || [])
    const pend = (st.reminders || []).filter((r) => r.status === 'pending' && !r.done)
    const pendIds = new Set(pend.map((r) => r.id).filter(Boolean))
    const extraAlerts = alerts.filter((a) => !a.refId || !pendIds.has(a.refId))
    return pend.length + extraAlerts.length
  }

  const ballWin = new BrowserWindow({
    width: geom.BALL_WIN,
    height: geom.BALL_WIN,
    minWidth: geom.BALL_WIN,
    maxWidth: geom.BALL_WIN,
    minHeight: geom.BALL_WIN,
    maxHeight: geom.BALL_WIN,
    x: ballPos.x,
    y: ballPos.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const panelBgColor = () => (isDark() ? '#141416' : '#F5F5F7')

  const panelWin = new BrowserWindow({
    width: geom.PANEL_W,
    height: geom.PANEL_H,
    transparent: false,
    backgroundColor: panelBgColor(),
    frame: false,
    roundedCorners: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    resizable: false,
    hasShadow: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const alertWin = new BrowserWindow({
    width: geom.ALERT_W,
    height: 180,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  let dockAt = 0
  let hovering = false
  let magnetEdge = null
  let ignoreMouse = false

  const setBallIgnore = (ignore) => {
    if (ignore === ignoreMouse || ballWin.isDestroyed()) return
    ignoreMouse = ignore
    try { ballWin.setIgnoreMouseEvents(ignore, { forward: true }) } catch {}
  }

  // 固定宽高写入,绝不拿 getBounds() 回喂 setBounds(),根治 Windows 150% DPI 下 Electron #27651 窗口膨胀
  const placeBall = (x, y) => {
    const nx = Math.round(x)
    const ny = Math.round(y)
    ballPos = { x: nx, y: ny }
    ballBounds = { x: nx, y: ny, width: geom.BALL_WIN, height: geom.BALL_WIN }
    if (!ballWin.isDestroyed()) {
      ballWin.setBounds({ x: nx, y: ny, width: geom.BALL_WIN, height: geom.BALL_WIN })
    }
  }

  const pushBallUi = () => {
    if (!ballWin.isDestroyed()) {
      ballWin.webContents.send('dk:ball-state', {
        tucked,
        edge: cfg.edge || null,
        due: dueOf(latestState),
        dark: isDark(),
        panelOpen: !panelWin.isDestroyed() && panelWin.isVisible(),
        hovering,
        magnetEdge,
        dockAt,
        mode: (cfg.mode === 'work' || cfg.mode === 'prompts') ? 'work' : 'daily',
      })
    }
  }
  const pushTheme = () => {
    const payload = { dark: isDark(), pinned: !!cfg.pinned, expanded: !!panelExpanded }
    if (!panelWin.isDestroyed()) {
      try { panelWin.setBackgroundColor(panelBgColor()) } catch {}
      panelWin.webContents.send('dk:theme', payload)
    }
    pushBallUi()
    syncAlertsUi()
  }

  const syncAlertsUi = () => {
    if (alertWin.isDestroyed()) return
    const st = latestState
    const muted = !!(st && st.settings && st.settings.muted)
    const alerts = (!st || muted) ? [] : (st.alerts || [])
    if (!alerts.length) {
      if (alertWin.isVisible()) alertWin.hide()
      return
    }
    const b = geom.alertBoundsForArea(primaryArea(), alerts.length)
    alertWin.setBounds(b)
    alertWin.webContents.send('dk:alerts', { alerts, dark: isDark() })
    if (!alertWin.isVisible()) alertWin.showInactive()
    try { alertWin.setAlwaysOnTop(true, 'screen-saver'); alertWin.setSkipTaskbar(true) } catch {}
  }

  onStatePush = () => {
    pushBallUi()
    syncAlertsUi()
  }

  const currentArea = () => {
    try {
      return screen.getDisplayNearestPoint({ x: ballPos.x + geom.BALL_WIN / 2, y: ballPos.y + geom.BALL_WIN / 2 }).workArea
    } catch { return primaryArea() }
  }

  // 顺滑临界阻尼缓动(距离自适应时长 + 83Hz 四次方缓出,短距利落、长距顺滑、零过冲回弹)
  const animateBallTo = (target, durationMs) => {
    if (animTimer) { clearInterval(animTimer); animTimer = null }
    if (ballWin.isDestroyed()) return
    const sx = ballPos.x
    const sy = ballPos.y
    const dx = Math.round(target.x) - sx
    const dy = Math.round(target.y) - sy
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) {
      placeBall(target.x, target.y)
      return
    }
    const dur = Number.isFinite(durationMs) ? durationMs : geom.ballGlideDuration({ x: sx, y: sy }, target)
    const startAt = Date.now()
    animTimer = setInterval(() => {
      if (ballWin.isDestroyed() || dragging) { clearInterval(animTimer); animTimer = null; return }
      const p = Math.min(1, (Date.now() - startAt) / dur)
      const ease = 1 - Math.pow(1 - p, 4)
      placeBall(sx + dx * ease, sy + dy * ease)
      if (p >= 1) {
        clearInterval(animTimer)
        animTimer = null
      }
    }, 12)
  }

  const clearTuckTimer = () => {
    if (tuckTimer) { clearTimeout(tuckTimer); tuckTimer = null }
  }
  const clearWakeTimer = () => {
    if (wakeTimer) { clearTimeout(wakeTimer); wakeTimer = null }
  }

  const setTucked = (next) => {
    const canTuck = !!(next && cfg.edge)
    if (canTuck === tucked) return
    tucked = canTuck
    pushBallUi()
  }

  const scheduleTuck = (delayMs = 2000) => {
    clearTuckTimer()
    if (!cfg.autoHide || !cfg.edge || dragging || menuOpen || panelWin.isVisible()) return
    tuckTimer = setTimeout(() => {
      tuckTimer = null
      if (!cfg.autoHide || !cfg.edge || dragging || menuOpen || panelWin.isVisible()) return
      setTucked(true)
    }, delayMs)
  }

  let panelReady = Promise.resolve()
  let panelExpanded = false

  const applyPanelBounds = () => {
    if (panelWin.isDestroyed()) return
    const pb = panelExpanded
      ? geom.panelExpandedBoundsForArea(currentArea())
      : geom.panelBoundsForBall(ballBounds, cfg.edge, currentArea())
    panelWin.setBounds(pb)
  }

  const pushThemeWithPanel = () => {
    pushTheme()
    if (!panelWin.isDestroyed()) {
      panelWin.webContents.send('dk:theme', { dark: isDark(), pinned: !!cfg.pinned, expanded: !!panelExpanded })
    }
  }

  const openPanel = async (opts = {}) => {
    clearTuckTimer()
    clearWakeTimer()
    setTucked(false)
    if (opts && typeof opts.expanded === 'boolean') panelExpanded = opts.expanded
    if (opts && (opts.mode === 'work' || opts.mode === 'prompts' || opts.mode === 'daily')) {
      const normMode = (opts.mode === 'work' || opts.mode === 'prompts') ? 'work' : 'daily'
      if (cfg.mode !== normMode) {
        cfg.mode = normMode
        saveConfig(cfg)
      }
    }
    const targetMode = (opts && opts.mode) || cfg.mode || 'daily'
    try { await panelReady } catch {}
    if (panelWin.isDestroyed()) return
    applyPanelBounds()
    panelWin.webContents.send('dk:theme', { dark: isDark(), pinned: !!cfg.pinned, expanded: !!panelExpanded })
    panelWin.webContents.send('dk:panel-focus', { at: Date.now(), mode: targetMode, tab: (opts && opts.tab) || '', expanded: !!panelExpanded })
    panelWin.show()
    panelWin.focus()
    try { panelWin.setAlwaysOnTop(true, 'screen-saver'); panelWin.setSkipTaskbar(true) } catch {}
    pushBallUi()
  }

  const hidePanel = () => {
    if (panelWin.isVisible()) panelWin.hide()
    pushBallUi()
    scheduleTuck()
  }

  const togglePanel = () => {
    if (panelWin.isVisible()) hidePanel()
    else openPanel()
  }

  const togglePromptPanel = () => {
    if (panelWin.isVisible() && (cfg.mode === 'work' || cfg.mode === 'prompts')) hidePanel()
    else openPanel({ mode: 'work', tab: 'prompts' })
  }

  // 光标精准探测泵(双层滞回 + 邻近预加速 + 低功耗自适应节频):
  // 1) 透明余量区域点击穿透(不挡滚动条/窗口关闭键);
  // 2) 使用 hitZoneForBall 双层滞回包络:贴边态沿边 ±6px 易抓,展开态悬停防抖不闪退;
  // 3) 光标距球 <=140px 自动提速至 28ms 预热,贴边仅 55ms 极速唤醒;远离且静止时降频至 80ms 省电。
  let lastCursorX = -99999
  let lastCursorY = -99999
  let lastCursorMoveAt = Date.now()
  const pollCursor = () => {
    if (ballWin.isDestroyed()) return
    let nextMs = 45
    if (dragging || menuOpen) {
      setBallIgnore(false)
      nextMs = 24
    } else if (!panelWin.isDestroyed() && panelWin.isVisible()) {
      // 面板已展开时把悬浮球光标轮询降频,避免主线程与面板滚动争抢时间片
      setBallIgnore(false)
      nextMs = panelExpanded ? 200 : 140
    } else {
      let pt
      try { pt = screen.getCursorScreenPoint() } catch { pt = null }
      if (pt) {
        const nowMs = Date.now()
        if (pt.x !== lastCursorX || pt.y !== lastCursorY) {
          lastCursorX = pt.x; lastCursorY = pt.y; lastCursorMoveAt = nowMs
        }
        const hr = geom.hitZoneForBall(ballPos, cfg.edge, tucked, hovering)
        const inside = pt.x >= hr.x && pt.x <= hr.x + hr.width && pt.y >= hr.y && pt.y <= hr.y + hr.height
        setBallIgnore(!inside)

        if (inside !== hovering) {
          hovering = inside
          pushBallUi()
        }
        if (inside) {
          nextMs = 24
          clearTuckTimer()
          if (tucked && !wakeTimer) {
            wakeTimer = setTimeout(() => {
              wakeTimer = null
              if (hovering && tucked && !dragging) setTucked(false)
            }, 55)
          }
        } else {
          clearWakeTimer()
          if (!tucked && cfg.edge && cfg.autoHide && !panelWin.isVisible() && !tuckTimer) {
            scheduleTuck(2000)
          }
          const nearDist = Math.hypot(pt.x - (ballPos.x + geom.BALL_WIN / 2), pt.y - (ballPos.y + geom.BALL_WIN / 2))
          if (nearDist <= 140) nextMs = 28
          else if (nowMs - lastCursorMoveAt > 1200) nextMs = 80
        }
      }
    }
    const timer = setTimeout(pollCursor, nextMs)
    if (timer.unref) timer.unref()
  }
  pollCursor()

  // 显示器插拔/DPI 变更时自动夹回有效工作区
  const reClampToDisplay = () => {
    if (ballWin.isDestroyed() || dragging) return
    const aligned = geom.alignToEdge(ballPos.x, ballPos.y, cfg.edge || null, currentArea())
    cfg.x = aligned.x; cfg.y = aligned.y; cfg.edge = aligned.edge
    placeBall(aligned.x, aligned.y)
    pushBallUi()
  }
  screen.on('display-metrics-changed', reClampToDisplay)
  screen.on('display-removed', reClampToDisplay)

  // Windows 置顶 & 隐藏任务栏看门狗
  setInterval(() => {
    for (const w of [ballWin, panelWin, alertWin]) {
      if (!w.isDestroyed() && w.isVisible()) {
        try { w.setAlwaysOnTop(true, 'screen-saver'); w.setSkipTaskbar(true) } catch {}
      }
    }
  }, 5000)

  // IPC:球拖动 / 点击 / 右键菜单
  let dragStartCursor = null
  let dragStartPos = null
  let dragLastCursor = null
  let dragLastMoveAt = 0
  let dragSampleVx = 0
  let dragSampleVy = 0
  let dragMoved = false

  ipcMain.on('dk:ball-drag-start', () => {
    if (ballWin.isDestroyed()) return
    clearTuckTimer()
    clearWakeTimer()
    if (animTimer) { clearInterval(animTimer); animTimer = null }
    setBallIgnore(false)
    if (tucked) {
      tucked = false
      pushBallUi()
    }
    dragging = true
    dragMoved = false
    dragStartCursor = screen.getCursorScreenPoint()
    dragLastCursor = dragStartCursor
    dragLastMoveAt = Date.now()
    dragSampleVx = 0; dragSampleVy = 0
    dragStartPos = { x: ballPos.x, y: ballPos.y }
    if (dragTimer) clearInterval(dragTimer)
    dragTimer = setInterval(() => {
      if (!dragging || ballWin.isDestroyed()) return
      const cur = screen.getCursorScreenPoint()
      const dx = cur.x - dragStartCursor.x
      const dy = cur.y - dragStartCursor.y
      const stepX = cur.x - dragLastCursor.x
      const stepY = cur.y - dragLastCursor.y
      if (stepX !== 0 || stepY !== 0) {
        dragLastMoveAt = Date.now()
        dragSampleVx = dragSampleVx * 0.35 + stepX * 0.65
        dragSampleVy = dragSampleVy * 0.35 + stepY * 0.65
        dragLastCursor = cur
      } else if (Date.now() - dragLastMoveAt > 80) {
        dragSampleVx = 0; dragSampleVy = 0
      }
      if (Math.hypot(dx, dy) > 5) dragMoved = true
      if (dragMoved) {
        const nx = Math.round(dragStartPos.x + dx)
        const ny = Math.round(dragStartPos.y + dy)
        placeBall(nx, ny)
        const area = screen.getDisplayNearestPoint(cur).workArea
        const nextMag = geom.detectMagneticEdge(nx, ny, area)
        if (nextMag !== magnetEdge) {
          magnetEdge = nextMag
          pushBallUi()
        }
      }
    }, 16)
  })

  ipcMain.on('dk:ball-drag-end', () => {
    if (!dragging) return
    dragging = false
    if (dragTimer) { clearInterval(dragTimer); dragTimer = null }
    magnetEdge = null
    if (!dragMoved) {
      pushBallUi()
      togglePanel()
      return
    }
    const stale = Date.now() - dragLastMoveAt > 90
    const rvx = stale ? 0 : dragSampleVx
    const rvy = stale ? 0 : dragSampleVy
    const cx = ballPos.x + geom.BALL_WIN / 2
    const cy = ballPos.y + geom.BALL_WIN / 2
    const area = screen.getDisplayNearestPoint({ x: cx, y: cy }).workArea
    const dropped = geom.resolveDropTarget(ballPos.x, ballPos.y, rvx, rvy, area)
    cfg.edge = dropped.edge; cfg.x = dropped.x; cfg.y = dropped.y
    saveConfig(cfg)
    if (dropped.edge) dockAt = Date.now()
    animateBallTo({ x: dropped.x, y: dropped.y })
    pushBallUi()
    if (panelWin.isVisible()) {
      panelWin.setBounds(geom.panelBoundsForBall({ x: dropped.x, y: dropped.y, width: geom.BALL_WIN, height: geom.BALL_WIN }, cfg.edge, area))
    }
    if (cfg.edge) scheduleTuck(2000)
  })

  const dockTo = (edge) => {
    const area = currentArea()
    const next = geom.alignToEdge(ballPos.x, ballPos.y, edge, area)
    cfg.edge = next.edge; cfg.x = next.x; cfg.y = next.y
    saveConfig(cfg)
    setTucked(false)
    if (edge) dockAt = Date.now()
    animateBallTo(next, 200)
    pushBallUi()
    if (edge) scheduleTuck(2000)
  }

  const buildMenu = () => Menu.buildFromTemplate([
    { label: '工作台 · 跑图提示词 (Ctrl+Alt+P)', click: () => openPanel({ mode: 'work', tab: 'prompts' }) },
    { label: '工作台 · API 密钥管理（全屏查看）', click: () => openPanel({ mode: 'work', tab: 'apikeys', expanded: true }) },
    { label: '日常随手台 / 速记 (Ctrl+Alt+K)', click: () => openPanel({ mode: 'daily' }) },
    { type: 'separator' },
    {
      label: '靠边自动贴合隐藏',
      type: 'checkbox',
      checked: !!cfg.autoHide,
      click: (item) => {
        cfg.autoHide = !!item.checked
        saveConfig(cfg)
        if (!cfg.autoHide) setTucked(false)
        else if (cfg.edge) scheduleTuck(1500)
      },
    },
    {
      label: '快速停靠',
      submenu: [
        { label: '贴靠右侧', type: 'radio', checked: cfg.edge === 'right', click: () => dockTo('right') },
        { label: '贴靠左侧', type: 'radio', checked: cfg.edge === 'left', click: () => dockTo('left') },
        { label: '贴靠顶部', type: 'radio', checked: cfg.edge === 'top', click: () => dockTo('top') },
        { label: '自由悬浮（不自动收纳）', type: 'radio', checked: !cfg.edge, click: () => dockTo(null) },
      ],
    },
    {
      label: '外观',
      submenu: [
        { label: '跟随系统', type: 'radio', checked: cfg.theme === 'system', click: () => { cfg.theme = 'system'; saveConfig(cfg); pushTheme() } },
        { label: '浅色玻璃', type: 'radio', checked: cfg.theme === 'light', click: () => { cfg.theme = 'light'; saveConfig(cfg); pushTheme() } },
        { label: '深色玻璃', type: 'radio', checked: cfg.theme === 'dark', click: () => { cfg.theme = 'dark'; saveConfig(cfg); pushTheme() } },
      ],
    },
    {
      label: '回到右下角默认位置',
      click: () => {
        const d = geom.defaultBallState(primaryArea())
        cfg.edge = d.edge; cfg.x = d.x; cfg.y = d.y
        saveConfig(cfg)
        setTucked(false)
        dockAt = Date.now()
        animateBallTo(d, 200)
        pushBallUi()
      },
    },
    { type: 'separator' },
    { label: '打开数据目录', click: () => { try { shell.openPath(resolveStoreRoot()) } catch {} } },
    { label: '退出桌面随手球', click: () => app.exit(0) },
  ])

  ipcMain.on('dk:ball-menu', () => {
    if (ballWin.isDestroyed()) return
    clearTuckTimer()
    clearWakeTimer()
    menuOpen = true
    setBallIgnore(false)
    buildMenu().popup({
      window: ballWin,
      callback: () => {
        menuOpen = false
        scheduleTuck(1800)
      },
    })
  })
  ipcMain.on('dk:ball-prompts', () => togglePromptPanel())
  ipcMain.on('dk:mode-set', (_e, m) => {
    const next = (m === 'work' || m === 'prompts') ? 'work' : 'daily'
    if (cfg.mode !== next) {
      cfg.mode = next
      saveConfig(cfg)
      pushBallUi()
    }
  })
  ipcMain.on('dk:panel-toggle', () => togglePanel())
  ipcMain.on('dk:panel-hide', () => hidePanel())
  ipcMain.handle('dk:panel-pin-toggle', () => {
    cfg.pinned = !cfg.pinned
    saveConfig(cfg)
    pushThemeWithPanel()
    return { pinned: cfg.pinned }
  })
  ipcMain.handle('dk:panel-expand-toggle', (_e, force) => {
    panelExpanded = typeof force === 'boolean' ? force : !panelExpanded
    applyPanelBounds()
    pushThemeWithPanel()
    return { expanded: panelExpanded }
  })
  ipcMain.on('dk:open-external', (_e, url) => {
    if (/^https?:\/\//i.test(String(url || ''))) shell.openExternal(String(url))
  })
  ipcMain.on('dk:file-dialog', (_e, busy) => { fileDialogOpen = !!busy })

  panelWin.on('blur', () => {
    if (!cfg.pinned && !panelExpanded && !fileDialogOpen) {
      setTimeout(() => {
        if (!panelWin.isDestroyed() && !panelWin.isFocused() && !cfg.pinned && !panelExpanded && !fileDialogOpen) {
          hidePanel()
        }
      }, 120)
    }
  })

  nativeTheme.on('updated', () => {
    pushTheme()
    try { tray.setImage(buildTrayIcon()) } catch {}
  })

  const tray = new Tray(buildTrayIcon())
  tray.setToolTip('随手台 · 桌面速记与提醒')
  tray.on('click', () => togglePanel())
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()))

  app.on('second-instance', () => openPanel())

  try {
    globalShortcut.register('CommandOrControl+Alt+K', () => togglePanel())
  } catch {}
  try {
    globalShortcut.register('CommandOrControl+Alt+P', () => togglePromptPanel())
  } catch {}

  const base = 'http://127.0.0.1:' + serverPort
  // 两阶段渐进启动:先加载 10KB 轻量的悬浮球并立刻上屏(<80ms),后台并发预热 React 面板与告警窗,
  // 彻底消除「等 React 编完才看见悬浮球」的启动卡顿。
  await ballWin.loadURL(base + '/ball.html')
  ballWin.showInactive()
  placeBall(ballPos.x, ballPos.y)
  try { ballWin.setAlwaysOnTop(true, 'screen-saver'); ballWin.setSkipTaskbar(true) } catch {}
  pushBallUi()

  panelReady = panelWin.loadURL(base + '/panel.html').catch(() => {})
  const alertReady = alertWin.loadURL(base + '/alert.html').catch(() => {})

  // 后台并发预热面板、告警窗与首帧数据
  await Promise.all([panelReady, alertReady, apiState().catch(() => {})])
  pushTheme()
  scheduleTuck(2400)

  if (process.env.DSH_DK_SMOKE === '1') {
    const outDir = process.env.DSH_DK_SMOKE_DIR || ''
    const errors = []
    for (const [tag, w] of [['ball', ballWin], ['panel', panelWin], ['alert', alertWin]]) {
      w.webContents.on('console-message', (ev) => {
        if (ev.level >= 2) errors.push(`${tag}: ${ev.message}`)
      })
    }
    setTimeout(async () => {
      try {
        const bPopped = ballWin.getBounds()
        if (outDir) {
          fs.mkdirSync(outDir, { recursive: true })
          try {
            const img = await ballWin.webContents.capturePage()
            fs.writeFileSync(path.join(outDir, 'ball-popped.png'), img.toPNG())
          } catch {}
          if (alertWin.isVisible()) {
            try {
              const aImg = await alertWin.webContents.capturePage()
              fs.writeFileSync(path.join(outDir, 'alert-digest.png'), aImg.toPNG())
            } catch {}
          }
        }
        openPanel(process.env.DSH_DK_SMOKE_MODE || process.env.DSH_DK_SMOKE_EXPANDED
          ? { mode: process.env.DSH_DK_SMOKE_MODE || undefined, tab: process.env.DSH_DK_SMOKE_TAB || '', expanded: process.env.DSH_DK_SMOKE_EXPANDED === '1' }
          : undefined)
        await new Promise((r) => setTimeout(r, 450))
        const panelDom = await panelWin.webContents.executeJavaScript(`({
          hasSp: !!document.querySelector('.__dk_sp'),
          hasTextarea: !!document.querySelector('.__dk_capture textarea'),
          bodyTextLen: (document.body.innerText || '').trim().length,
        })`)
        if (outDir) {
          const pImg = await panelWin.webContents.capturePage()
          fs.writeFileSync(path.join(outDir, 'panel-open.png'), pImg.toPNG())
        }
        hidePanel()
        // 连续移动 20 次模拟真实拖拽,验证 Windows 高 DPI 下窗口尺寸不膨胀(#27651)
        const origX = ballPos.x
        const origY = ballPos.y
        for (let i = 1; i <= 20; i++) {
          placeBall(origX - i * 4, origY - i * 2)
          await new Promise((r) => setTimeout(r, 12))
        }
        placeBall(origX, origY)
        await new Promise((r) => setTimeout(r, 120))
        const bAfterMoves = ballWin.getBounds()

        setTucked(true)
        await new Promise((r) => setTimeout(r, 450))
        const tuckedOrbRect = await ballWin.webContents.executeJavaScript(`(() => {
          const r = document.getElementById('orb').getBoundingClientRect()
          return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }
        })()`)
        if (outDir) {
          try {
            const tImg = await ballWin.webContents.capturePage()
            fs.writeFileSync(path.join(outDir, 'ball-tucked.png'), tImg.toPNG())
          } catch {}
        }
        const bTucked = ballWin.getBounds()
        process.stdout.write(
          '__DK_SMOKE_RESULT__:' +
            JSON.stringify({
              ok: errors.length === 0 && ballWin.isVisible() && panelDom.hasSp && panelDom.hasTextarea && tuckedOrbRect.right === geom.BALL_WIN && tuckedOrbRect.width === geom.TUCK_PEEK,
              ballVisible: ballWin.isVisible(),
              alwaysOnTop: ballWin.isAlwaysOnTop(),
              poppedBounds: bPopped,
              afterMovesBounds: bAfterMoves,
              tuckedBounds: bTucked,
              tuckedOrbRect,
              tucked: true,
              panelDom,
              errors,
            }) +
            '\n',
        )
        app.exit(errors.length === 0 ? 0 : 1)
      } catch (e) {
        process.stderr.write('[smoke error] ' + String((e && e.stack) || e) + '\n')
        app.exit(1)
      }
    }, 900)
  }

  if (!BRIDGE_MODE) {
    const t = setInterval(() => { apiState().catch(() => {}) }, 15000)
    if (t.unref) t.unref()
  }
})

app.on('will-quit', () => {
  try { globalShortcut.unregisterAll() } catch {}
  try { if (httpServer) httpServer.close() } catch {}
})
