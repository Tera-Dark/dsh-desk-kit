/**
 * 定位本机 Electron 可执行文件(优先环境变量与 $DSH_HOME/electron)。
 * 与 dsh-pet 同源约定:绝不把项目本身打包成几十 MB Electron 二进制。
 */
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

function isFile(p) {
  try { return !!p && existsSync(p) && statSync(p).isFile() } catch { return false }
}

export function dshHomeDir() {
  const home = process.env.DSH_HOME || join(process.env.USERPROFILE || process.env.HOME || homedir(), '.dsh')
  return home
}

export function defaultElectronExe(dshHome = dshHomeDir(), platform = process.platform) {
  const dir = join(dshHome, 'electron')
  if (platform === 'win32') return join(dir, 'electron.exe')
  if (platform === 'darwin') return join(dir, 'Electron.app', 'Contents', 'MacOS', 'Electron')
  return join(dir, 'electron')
}

export function resolveElectronPath(candidates = []) {
  const list = [
    ...candidates,
    process.env.DSH_DK_ELECTRON_PATH,
    process.env.DSH_PET_ELECTRON_PATH,
    defaultElectronExe(),
  ]
  return list.find(isFile) || ''
}
