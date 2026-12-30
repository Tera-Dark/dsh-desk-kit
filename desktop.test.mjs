import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  BALL_WIN,
  BALL_SIZE,
  TUCK_PEEK,
  TUCK_LEN,
  SNAP_THRESHOLD,
  PANEL_W,
  PANEL_H,
  ALERT_W,
  defaultBallState,
  detectMagneticEdge,
  alignToEdge,
  resolveDropTarget,
  snapBall,
  ballBoundsForState,
  hitRectForBall,
  hitZoneForBall,
  ballGlideDuration,
  panelBoundsForBall,
  panelExpandedBoundsForArea,
  alertBoundsForArea,
} from './desktop/geometry.js'
import { defaultElectronExe, resolveElectronPath } from './desktop/electron-path.js'
import { IPC_PREFIX, helperSpawnEnv, createDesktopBridge } from './desktop/bridge-host.js'

function test(name, fn) {
  try {
    fn()
    console.log('✓', name)
  } catch (err) {
    console.error('✗', name)
    throw err
  }
}

const AREA = { x: 0, y: 0, width: 1440, height: 900 }
const SECOND_MONITOR = { x: 1920, y: 40, width: 1280, height: 760 }

test('defaultBallState 默认零缝隙停靠右侧工作区', () => {
  const s = defaultBallState(AREA)
  assert.equal(s.edge, 'right')
  assert.equal(s.x, AREA.width - BALL_WIN)
  assert.ok(s.y >= 40 && s.y < AREA.height - BALL_WIN)
})

test('detectMagneticEdge 仅在靠边磁吸阈值内触发,屏幕中间返回 null', () => {
  assert.equal(detectMagneticEdge(600, 400, AREA), null)
  assert.equal(detectMagneticEdge(AREA.width - BALL_WIN - 10, 400, AREA), 'right')
  assert.equal(detectMagneticEdge(12, 400, AREA), 'left')
  assert.equal(detectMagneticEdge(500, 8, AREA), 'top')
  assert.equal(detectMagneticEdge(500, AREA.height - BALL_WIN - 8, AREA), 'bottom')
  assert.equal(detectMagneticEdge(SECOND_MONITOR.x + 6, 300, SECOND_MONITOR), 'left')
})

test('resolveDropTarget 拖到屏幕中间轻放稳停原地(自由悬浮),绝不突然回返', () => {
  const mid = resolveDropTarget(820, 420, 0, 0, AREA)
  assert.equal(mid.edge, null)
  assert.equal(mid.x, 820)
  assert.equal(mid.y, 420)

  // 从右边往里拉出(即使还在磁吸区边缘附近),反向拖离不许把它吸回右边
  const pullAway = resolveDropTarget(AREA.width - BALL_WIN - 20, 400, -8, 0, AREA)
  assert.equal(pullAway.edge, null)
  assert.equal(pullAway.x, AREA.width - BALL_WIN - 20)
})

test('resolveDropTarget 靠边松手精准贴合,快甩沿出手方向滑行绝不逆向回弹', () => {
  // 靠近左边轻放 → 0px 贴合左边缘
  const nearLeft = resolveDropTarget(10, 320, 0, 0, AREA)
  assert.equal(nearLeft.edge, 'left')
  assert.equal(nearLeft.x, 0)

  // 从右边向左侧猛甩(vx=-28),虽然松手时在右半屏(x=900),也必须继续向左滑行而非弹回右边
  const flickLeft = resolveDropTarget(900, 400, -28, 0, AREA)
  assert.ok(flickLeft.x < 900)
  assert.notEqual(flickLeft.edge, 'right')

  // 从靠近左边猛甩向左 → 顺势贴靠左边
  const flickToLeft = resolveDropTarget(180, 400, -26, 0, AREA)
  assert.equal(flickToLeft.edge, 'left')
  assert.equal(flickToLeft.x, 0)

  // 向右猛甩触及右边 → 贴靠右边
  const flickToRight = resolveDropTarget(1240, 400, 26, 0, AREA)
  assert.equal(flickToRight.edge, 'right')
  assert.equal(flickToRight.x, AREA.width - BALL_WIN)
})

test('ballBoundsForState 窗口始终完整留在工作区内(0屏外偏移,避免跨屏泄漏与DPI漂移)', () => {
  for (const edge of ['right', 'left', 'top', 'bottom', null]) {
    const bPop = ballBoundsForState({ x: 500, y: 400 }, edge, false, AREA)
    const bTuck = ballBoundsForState({ x: 500, y: 400 }, edge, true, AREA)
    assert.deepEqual(bTuck, bPop)
    assert.equal(bTuck.width, BALL_WIN)
    assert.equal(bTuck.height, BALL_WIN)
    assert.ok(bTuck.x >= AREA.x && bTuck.x + bTuck.width <= AREA.x + AREA.width)
    assert.ok(bTuck.y >= AREA.y && bTuck.y + bTuck.height <= AREA.y + AREA.height)
  }
})

test('hitRectForBall 贴边收纳后交互区精确紧贴屏边(20×52),透明余量不挡点击', () => {
  const rightWin = alignToEdge(0, 400, 'right', AREA)
  const rightHit = hitRectForBall(rightWin, 'right', true)
  assert.equal(rightHit.width, TUCK_PEEK)
  assert.equal(rightHit.height, TUCK_LEN)
  assert.equal(rightHit.x + rightHit.width, AREA.x + AREA.width)

  const leftWin = alignToEdge(0, 400, 'left', AREA)
  const leftHit = hitRectForBall(leftWin, 'left', true)
  assert.equal(leftHit.x, AREA.x)
  assert.equal(leftHit.width, TUCK_PEEK)

  const poppedHit = hitRectForBall(rightWin, 'right', false)
  assert.ok(poppedHit.width >= BALL_SIZE && poppedHit.width < BALL_WIN)
})

test('hitZoneForBall 贴边容错紧贴屏边(22×64),悬停态扩大留驻滞回区防误退', () => {
  const rightWin = alignToEdge(0, 400, 'right', AREA)
  const rightTuck = hitZoneForBall(rightWin, 'right', true, false)
  assert.equal(rightTuck.width, TUCK_PEEK + 2)
  assert.equal(rightTuck.height, TUCK_LEN + 12)
  assert.equal(rightTuck.x + rightTuck.width, AREA.x + AREA.width, '右侧贴边容错仍零缝紧贴屏边')

  const leftWin = alignToEdge(0, 400, 'left', AREA)
  const leftTuck = hitZoneForBall(leftWin, 'left', true, false)
  assert.equal(leftTuck.x, AREA.x, '左侧贴边容错紧贴左屏边')
  assert.equal(leftTuck.height, TUCK_LEN + 12)

  const topWin = alignToEdge(500, 0, 'top', AREA)
  const topTuck = hitZoneForBall(topWin, 'top', true, false)
  assert.equal(topTuck.y, AREA.y)
  assert.equal(topTuck.width, TUCK_LEN + 12)

  const bottomWin = alignToEdge(500, 900, 'bottom', AREA)
  const bottomTuck = hitZoneForBall(bottomWin, 'bottom', true, false)
  assert.equal(bottomTuck.y + bottomTuck.height, AREA.y + AREA.height)
  assert.equal(bottomTuck.width, TUCK_LEN + 12)

  const rest = hitZoneForBall(rightWin, 'right', false, false)
  const hover = hitZoneForBall(rightWin, 'right', false, true)
  assert.ok(hover.width > rest.width && hover.width <= BALL_WIN, '悬停滞回包络更大且不超过窗口尺寸')
  assert.ok(hover.height > rest.height && hover.height <= BALL_WIN)
})

test('ballGlideDuration 按滑动距离自适应(130ms~280ms)', () => {
  const tiny = ballGlideDuration({ x: 100, y: 100 }, { x: 108, y: 100 })
  const mid = ballGlideDuration({ x: 100, y: 100 }, { x: 340, y: 180 })
  const far = ballGlideDuration({ x: 0, y: 0 }, { x: 1400, y: 600 })
  assert.equal(tiny, 130)
  assert.ok(mid > tiny && mid < far)
  assert.equal(far, 280)
})

test('snapBall 与 panelBoundsForBall 兼容停靠态、自由悬浮态与副屏', () => {
  const sec = snapBall(1930, 300, SECOND_MONITOR)
  assert.equal(sec.edge, 'left')
  assert.equal(sec.x, SECOND_MONITOR.x)

  // 自由悬浮在屏幕左半区 → 面板智能在右侧展开
  const freeLeft = { x: 260, y: 300, width: BALL_WIN, height: BALL_WIN }
  const pRight = panelBoundsForBall(freeLeft, null, AREA)
  assert.equal(pRight.width, PANEL_W)
  assert.equal(pRight.height, PANEL_H)
  assert.ok(pRight.x > freeLeft.x + freeLeft.width)

  // 自由悬浮在屏幕右半区 → 面板智能在左侧展开
  const freeRight = { x: 1100, y: 300, width: BALL_WIN, height: BALL_WIN }
  const pLeft = panelBoundsForBall(freeRight, null, AREA)
  assert.ok(pLeft.x + pLeft.width < freeRight.x)
})

test('panelExpandedBoundsForArea 全屏放大始终留在当前工作区内并留轻奢边距', () => {
  const big = panelExpandedBoundsForArea(AREA)
  assert.ok(big.width >= 1000 && big.width < AREA.width, '大屏应铺展且保留四周呼吸边距')
  assert.ok(big.height >= 700 && big.height < AREA.height)
  assert.ok(big.x >= AREA.x && big.x + big.width <= AREA.x + AREA.width)
  assert.ok(big.y >= AREA.y && big.y + big.height <= AREA.y + AREA.height)

  const secBig = panelExpandedBoundsForArea(SECOND_MONITOR)
  assert.ok(secBig.x >= SECOND_MONITOR.x && secBig.x + secBig.width <= SECOND_MONITOR.x + SECOND_MONITOR.width)
  assert.ok(secBig.y >= SECOND_MONITOR.y && secBig.y + secBig.height <= SECOND_MONITOR.y + SECOND_MONITOR.height)
})

test('alertBoundsForArea 贴右下角工作区并随汇总条数限制高度', () => {
  const a1 = alertBoundsForArea(AREA, 1)
  const a3 = alertBoundsForArea(AREA, 3)
  const a6 = alertBoundsForArea(AREA, 6)
  const a9 = alertBoundsForArea(AREA, 9)
  assert.equal(a1.width, ALERT_W)
  assert.ok(a3.height > a1.height)
  assert.ok(a6.height > a3.height)
  assert.equal(a9.height, a6.height, '超过 6 条由内部列表滚动,窗口高度封顶')
  assert.ok(a6.x + a6.width < AREA.width)
  assert.ok(a6.y + a6.height < AREA.height)
})

test('electron-path 定位各平台默认路径与覆盖优先级', () => {
  assert.ok(defaultElectronExe('/tmp/dsh', 'win32').endsWith('electron.exe'))
  assert.ok(defaultElectronExe('/tmp/dsh', 'darwin').endsWith('Electron'))
  assert.ok(defaultElectronExe('/tmp/dsh', 'linux').endsWith('electron'))

  const dir = mkdtempSync(join(tmpdir(), 'dk-elec-'))
  try {
    const fakeExe = join(dir, 'custom-electron.exe')
    writeFileSync(fakeExe, 'stub')
    assert.equal(resolveElectronPath([join(dir, 'missing'), fakeExe]), fakeExe)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('bridge-host 清洗 ELECTRON_RUN_AS_NODE 并在 DSH_DK_NO_DESKTOP=1 下禁止拉起进程', () => {
  assert.equal(IPC_PREFIX, '__DK_IPC__:')
  const prevRunAsNode = process.env.ELECTRON_RUN_AS_NODE
  const prevNoDesktop = process.env.DSH_DK_NO_DESKTOP
  process.env.ELECTRON_RUN_AS_NODE = '1'
  try {
    const env = helperSpawnEnv(12345, { DSH_DK_ROOT: 'X:/tmp' })
    assert.equal('ELECTRON_RUN_AS_NODE' in env, false)
    assert.equal(env.DSH_DK_BRIDGE, '1')
    assert.equal(env.DSH_DK_HOST_PID, '12345')
    assert.equal(env.DSH_DK_ROOT, 'X:/tmp')

    process.env.DSH_DK_NO_DESKTOP = '1'
    const bridge = createDesktopBridge({ storeRoot: 'X:/tmp', onRequest: async () => ({}) })
    assert.equal(bridge.start(), false)
    assert.equal(bridge.isRunning(), false)
    bridge.stop()
  } finally {
    if (prevRunAsNode === undefined) delete process.env.ELECTRON_RUN_AS_NODE
    else process.env.ELECTRON_RUN_AS_NODE = prevRunAsNode
    if (prevNoDesktop === undefined) delete process.env.DSH_DK_NO_DESKTOP
    else process.env.DSH_DK_NO_DESKTOP = prevNoDesktop
  }
})

console.log('ALL DESKTOP UNIT TESTS PASSED · SNAP_THRESHOLD=' + SNAP_THRESHOLD)
