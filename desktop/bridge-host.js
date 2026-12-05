/**
 * 宿主侧桌面悬浮球桥接控制器。
 *
 * 由 index.js 在 settings.desktopBall === true 时拉起 Electron Helper:
 * - Helper -> Host 走 stdout JSON-Line 协议 (`__DK_IPC__:...`),自带回调地址 cb;
 * - Host -> Helper 走本机 127.0.0.1 回环 HTTP POST(带本次进程的随机 token);
 *   之所以不用 piped stdin,是因为 Windows 下 GUI 子系统的 electron.exe 无法接收宿主 stdin
 *   且 fd 0 会立即触发 end/close(与 dsh-pet 同源经验)。
 * - 同时写一份精简日志到 $DSH_HOME/desk-kit/desktop-ball.log,桌面模式无控制台也能查障。
 */
import { spawn } from 'node:child_process'
import http from 'node:http'
import { appendFileSync, mkdirSync, statSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveElectronPath, dshHomeDir } from './electron-path.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const MAIN_CJS = join(HERE, 'main.cjs')
export const IPC_PREFIX = '__DK_IPC__:'

export function helperSpawnEnv(hostPid, extra = {}) {
  const env = {
    ...process.env,
    DSH_DK_BRIDGE: '1',
    DSH_DK_HOST_PID: String(hostPid),
    DSH_HOME: dshHomeDir(),
    ...extra,
  }
  // 宿主自己若是 Electron(DSH Desktop),必须去掉 ELECTRON_RUN_AS_NODE,否则子进程进纯 Node 模式
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

function appendDiagLog(file, line) {
  try {
    mkdirSync(dirname(file), { recursive: true })
    try {
      const st = statSync(file)
      if (st.size > 256 * 1024) {
        const tail = readFileSync(file).subarray(-64 * 1024)
        writeFileSync(file, tail)
      }
    } catch { }
    appendFileSync(file, new Date().toISOString() + ' ' + line + '\n', 'utf8')
  } catch { }
}

function postJson(rawUrl, token, bodyObj) {
  return new Promise((resolve) => {
    let u
    try { u = new URL(rawUrl) } catch { resolve(false); return }
    const data = Buffer.from(JSON.stringify(bodyObj), 'utf8')
    const req = http.request({
      hostname: u.hostname,
      port: Number(u.port),
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(data.length),
        'x-dk-bridge-token': String(token || ''),
      },
      timeout: 5000,
    }, (res) => {
      res.resume()
      resolve(res.statusCode >= 200 && res.statusCode < 300)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => { try { req.destroy() } catch { } resolve(false) })
    req.end(data)
  })
}

export function createDesktopBridge({ storeRoot, onRequest, logger }) {
  let child = null
  let stopping = false
  let buf = ''
  let crashCount = 0
  let startedAt = 0
  let restartTimer = null
  let callbackUrl = ''
  let stateUrl = ''
  let bridgeToken = ''
  const logFile = storeRoot ? join(storeRoot, 'desktop-ball.log') : ''

  const log = (level, msg) => {
    if (logFile) appendDiagLog(logFile, `[${level}] ${msg}`)
    try { if (logger && typeof logger[level] === 'function') logger[level]('[desk-kit desktop] ' + msg) } catch { }
  }

  const handleLine = async (line) => {
    if (!line.startsWith(IPC_PREFIX)) return
    let msg
    try { msg = JSON.parse(line.slice(IPC_PREFIX.length)) } catch { return }
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'bridge-ready') {
      callbackUrl = String(msg.callbackUrl || '')
      stateUrl = String(msg.stateUrl || '')
      bridgeToken = String(msg.token || '')
      log('info', '桌面悬浮球 HTTP 回传通道已就绪: ' + stateUrl)
      return
    }

    if (!msg.id) return
    const targetUrl = String(msg.cb || callbackUrl || '')
    try {
      const result = await onRequest(msg)
      if (targetUrl) await postJson(targetUrl, bridgeToken, { id: msg.id, ok: true, result })
    } catch (err) {
      const error = String((err && err.message) || err)
      log('warn', `bridge 请求失败(${msg.method}): ${error}`)
      if (targetUrl) await postJson(targetUrl, bridgeToken, { id: msg.id, ok: false, error })
    }
  }

  const start = () => {
    if (child || stopping) return true
    if (process.env.DSH_DK_NO_DESKTOP === '1') return false
    const exe = resolveElectronPath()
    if (!exe) {
      log('warn', '未找到 Electron 可执行文件($DSH_HOME/electron/electron.exe),无法启动桌面悬浮球')
      return false
    }
    const env = helperSpawnEnv(process.pid, { DSH_DK_ROOT: storeRoot })
    const args = process.platform === 'linux' && !process.env.DISPLAY ? [] : [MAIN_CJS]
    if (!args.length) return false
    startedAt = Date.now()
    callbackUrl = ''
    stateUrl = ''
    bridgeToken = ''
    // 注意 stdin 必须设为 'ignore' —— Windows 上 Electron 收不到 piped stdin 且会直接断开
    child = spawn(exe, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
      windowsHide: true,
    })
    buf = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buf += chunk
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (line) handleLine(line)
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      const t = String(chunk || '').trim()
      if (t) log('warn', t.slice(0, 500))
    })
    child.on('exit', (code, signal) => {
      child = null
      callbackUrl = ''
      stateUrl = ''
      bridgeToken = ''
      log('info', `桌面悬浮球进程退出 code=${code} signal=${signal || 'none'} stopping=${stopping}`)
      if (stopping) return
      // 用户从托盘手动退出或重复实例让位(code 0)时不自动拉起;异常崩溃才做退避重启
      if (code === 0) return
      if (Date.now() - startedAt > 60000) crashCount = 0
      crashCount += 1
      if (crashCount > 3) {
        log('error', '桌面悬浮球连续异常退出,已熔断暂停拉起')
        return
      }
      restartTimer = setTimeout(() => { restartTimer = null; if (!stopping) start() }, 2000 * crashCount)
      if (restartTimer.unref) restartTimer.unref()
    })
    log('info', `桌面悬浮球已拉起 pid=${child.pid} exe=${exe}`)
    return true
  }

  const stop = () => {
    stopping = true
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null }
    callbackUrl = ''
    stateUrl = ''
    bridgeToken = ''
    if (child) {
      const c = child
      child = null
      try { c.kill() } catch { }
    }
  }

  const sync = (enabled) => {
    if (enabled) {
      stopping = false
      return start()
    }
    stop()
    return false
  }

  const pushState = (state) => {
    if (child && stateUrl && bridgeToken) {
      postJson(stateUrl, bridgeToken, { type: 'state', state }).catch(() => {})
    }
  }

  return { start, stop, sync, pushState, isRunning: () => !!child }
}
