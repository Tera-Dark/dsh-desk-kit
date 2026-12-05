#!/usr/bin/env node
/**
 * 独立启动「桌面随手球」(无需打开 DSH 主窗口,直接读写 $DSH_HOME/desk-kit/)。
 * 用法: npm run desktop
 */
import { spawn } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveElectronPath, dshHomeDir } from './electron-path.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const exe = resolveElectronPath()
if (!exe) {
  console.error('找不到 Electron 可执行文件($DSH_HOME/electron/electron.exe)。请先安装 DSH Desktop 或设置 DSH_DK_ELECTRON_PATH。')
  process.exit(1)
}

const env = { ...process.env, DSH_HOME: dshHomeDir() }
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(exe, [join(HERE, 'main.cjs')], {
  detached: true,
  stdio: 'ignore',
  env,
  windowsHide: false,
})
child.unref()
console.log('✓ 桌面随手球已启动 (' + exe + ')')
