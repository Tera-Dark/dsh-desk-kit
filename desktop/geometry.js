/**
 * 桌面随手球几何与智能状态纯函数(可独立单测,不依赖 Electron 运行时)。
 *
 * 核心设计(规避 Windows 150% DPI Electron #27651 窗口膨胀与跨屏泄漏):
 * - 透明窗口固定 76×76,始终 100% 落在当前显示器 workArea 内,绝不把 OS 窗口推到屏外。
 * - 球体 48×48 居中(四周 14px 阴影余量);贴边收纳时由 CSS 在窗口内平滑变形为紧贴屏边的
 *   D 形黑白把手(20×52,0px 缝隙),其余透明区域自动开启点击穿透(setIgnoreMouseEvents)。
 * - 拖拽松手采用「自由悬停 + 磁吸阈值 + 速度方向投影」:
 *   靠近边缘(<= 44px)或主动甩向边缘才贴边吸附;拖到屏幕中间轻放则稳稳留在原地,绝不乱弹回。
 */
export const BALL_WIN = 76
export const BALL_SIZE = 48
export const BALL_INSET = (BALL_WIN - BALL_SIZE) / 2 // 14px
export const TUCK_PEEK = 20
export const TUCK_LEN = 52
export const PEEK_VISIBLE = TUCK_PEEK
export const SNAP_THRESHOLD = 44
export const FLICK_SPEED = 18
export const EDGE_MARGIN = 0
export const PANEL_W = 368
export const PANEL_H = 590
export const PANEL_GAP = 10
export const ALERT_W = 348

const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)))

export function defaultBallState(area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  return {
    edge: 'right',
    x: Math.round(a.x + a.width - BALL_WIN),
    y: Math.round(a.y + Math.max(40, Math.min(a.height - BALL_WIN - 80, a.height * 0.62))),
  }
}

/**
 * 检测当前窗口坐标是否进入四边磁吸区(用于拖拽实时磁吸提示与松手吸附判定)。
 * @returns {'left'|'right'|'top'|'bottom'|null}
 */
export function detectMagneticEdge(x, y, area, threshold = SNAP_THRESHOLD) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  // 按球体视觉边缘算距屏边距离(扣除 14px 透明余量)
  const dLeft = (x + BALL_INSET) - a.x
  const dRight = (a.x + a.width) - (x + BALL_WIN - BALL_INSET)
  const dTop = (y + BALL_INSET) - a.y
  const dBottom = (a.y + a.height) - (y + BALL_WIN - BALL_INSET)

  const candidates = [
    { edge: 'left', dist: dLeft },
    { edge: 'right', dist: dRight },
    { edge: 'top', dist: dTop },
    { edge: 'bottom', dist: dBottom },
  ].filter((c) => c.dist <= threshold)

  if (!candidates.length) return null
  candidates.sort((u, v) => u.dist - v.dist)
  return candidates[0].edge
}

function isMovingAwayFromEdge(edge, vx, vy) {
  if (edge === 'left') return vx > 4
  if (edge === 'right') return vx < -4
  if (edge === 'top') return vy > 4
  if (edge === 'bottom') return vy < -4
  return false
}

/** 把位置对齐到指定边缘(0px 紧贴 workArea)或自由夹取在工作区内。 */
export function alignToEdge(x, y, edge, area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const xClamped = clamp(x, a.x, a.x + a.width - BALL_WIN)
  const yClamped = clamp(y, a.y, a.y + a.height - BALL_WIN)
  if (edge === 'right') return { edge: 'right', x: Math.round(a.x + a.width - BALL_WIN), y: yClamped }
  if (edge === 'left') return { edge: 'left', x: Math.round(a.x), y: yClamped }
  if (edge === 'top') return { edge: 'top', x: xClamped, y: Math.round(a.y) }
  if (edge === 'bottom') return { edge: 'bottom', x: xClamped, y: Math.round(a.y + a.height - BALL_WIN) }
  return { edge: null, x: xClamped, y: yClamped }
}

/**
 * 智能拖拽松手落点决策:
 * 1. 拖在某条边磁吸区(<=44px)且未反向拖离 → 顺滑贴紧该边(dock);
 * 2. 快速甩动(>=18px/帧) → 沿出手方向惯性滑行,滑到边缘则顺势贴边,绝不逆向弹回;
 * 3. 屏幕中间轻放 → 自由停在松手位置(edge: null),不强行拉走。
 */
export function resolveDropTarget(x, y, vx = 0, vy = 0, area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const speed = Math.hypot(vx || 0, vy || 0)

  // 1) 轻放/慢移时直接看当前是否贴近某条边
  if (speed < FLICK_SPEED) {
    const near = detectMagneticEdge(x, y, a, SNAP_THRESHOLD)
    if (near && !isMovingAwayFromEdge(near, vx || 0, vy || 0)) {
      return alignToEdge(x, y, near, a)
    }
    return alignToEdge(x, y, null, a)
  }

  // 2) 快速甩动:沿出手速度投影,只在投影方向触边时贴边
  const projX = x + (vx || 0) * 8
  const projY = y + (vy || 0) * 8
  const nearProj = detectMagneticEdge(projX, projY, a, SNAP_THRESHOLD + 12)
  if (nearProj && !isMovingAwayFromEdge(nearProj, vx || 0, vy || 0)) {
    return alignToEdge(projX, projY, nearProj, a)
  }
  return alignToEdge(projX, projY, null, a)
}

/** 兼容入口:按球心直接吸附到最近边缘(供右键菜单/外部调用)。 */
export function snapBall(cx, cy, area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const dLeft = Math.abs(cx - a.x)
  const dRight = Math.abs(a.x + a.width - cx)
  const dTop = Math.abs(cy - a.y)
  const dBottom = Math.abs(a.y + a.height - cy)
  const min = Math.min(dLeft, dRight, dTop, dBottom)
  const rawX = cx - BALL_WIN / 2
  const rawY = cy - BALL_WIN / 2
  if (min === dRight) return alignToEdge(rawX, rawY, 'right', a)
  if (min === dLeft) return alignToEdge(rawX, rawY, 'left', a)
  if (min === dTop) return alignToEdge(rawX, rawY, 'top', a)
  return alignToEdge(rawX, rawY, 'bottom', a)
}

/**
 * 计算悬浮球窗口矩形:
 * 窗口始终完整留在当前工作区内(tucked 变形由 CSS 在窗口内完成,0 屏外偏移/0 DPI 漂移)。
 */
export function ballBoundsForState(pos, edge, _tucked, area) {
  const aligned = alignToEdge(pos ? pos.x : 0, pos ? pos.y : 0, edge || null, area)
  return { x: aligned.x, y: aligned.y, width: BALL_WIN, height: BALL_WIN }
}

/**
 * 计算当前屏幕坐标下「真实可见交互区」(用于精准点击穿透与悬停判定):
 * 透明余量区域不挡点击,不会遮住浏览器滚动条或窗口关闭键。
 */
export function hitRectForBall(winPos, edge, tucked) {
  const x = Math.round(winPos.x)
  const y = Math.round(winPos.y)
  if (tucked && edge === 'right') {
    return { x: x + BALL_WIN - TUCK_PEEK, y: y + Math.round((BALL_WIN - TUCK_LEN) / 2), width: TUCK_PEEK, height: TUCK_LEN }
  }
  if (tucked && edge === 'left') {
    return { x, y: y + Math.round((BALL_WIN - TUCK_LEN) / 2), width: TUCK_PEEK, height: TUCK_LEN }
  }
  if (tucked && edge === 'top') {
    return { x: x + Math.round((BALL_WIN - TUCK_LEN) / 2), y, width: TUCK_LEN, height: TUCK_PEEK }
  }
  if (tucked && edge === 'bottom') {
    return { x: x + Math.round((BALL_WIN - TUCK_LEN) / 2), y: y + BALL_WIN - TUCK_PEEK, width: TUCK_LEN, height: TUCK_PEEK }
  }
  return {
    x: x + BALL_INSET - 3,
    y: y + BALL_INSET - 3,
    width: BALL_SIZE + 6,
    height: BALL_SIZE + 6,
  }
}

/**
 * 双层滞回判定区(用于真实鼠标悬停唤醒与防抖离开):
 * - 贴边收纳态:沿屏幕边缘方向扩展 ±6px 容错(22×64),甩鼠碰边极易唤醒且仍紧贴屏边不挡滚动条;
 * - 展开且已悬停:扩大留驻包络(+6px → 66×66),瞄准点击或起手拖拽绝不闪退穿透。
 */
export function hitZoneForBall(winPos, edge, tucked, hovering = false) {
  const x = Math.round(winPos.x)
  const y = Math.round(winPos.y)
  if (tucked && edge === 'right') {
    const pad = 6
    const peek = TUCK_PEEK + 2
    const len = Math.min(BALL_WIN, TUCK_LEN + pad * 2)
    return { x: x + BALL_WIN - peek, y: y + Math.round((BALL_WIN - len) / 2), width: peek, height: len }
  }
  if (tucked && edge === 'left') {
    const pad = 6
    const peek = TUCK_PEEK + 2
    const len = Math.min(BALL_WIN, TUCK_LEN + pad * 2)
    return { x, y: y + Math.round((BALL_WIN - len) / 2), width: peek, height: len }
  }
  if (tucked && edge === 'top') {
    const pad = 6
    const peek = TUCK_PEEK + 2
    const len = Math.min(BALL_WIN, TUCK_LEN + pad * 2)
    return { x: x + Math.round((BALL_WIN - len) / 2), y, width: len, height: peek }
  }
  if (tucked && edge === 'bottom') {
    const pad = 6
    const peek = TUCK_PEEK + 2
    const len = Math.min(BALL_WIN, TUCK_LEN + pad * 2)
    return { x: x + Math.round((BALL_WIN - len) / 2), y: y + BALL_WIN - peek, width: len, height: peek }
  }
  const extra = hovering ? 9 : 3
  const size = Math.min(BALL_WIN, BALL_SIZE + extra * 2)
  const inset = Math.round((BALL_WIN - size) / 2)
  return { x: x + inset, y: y + inset, width: size, height: size }
}

/** 距离自适应滑行时长(ms):短距轻吸利落(130ms),跨屏甩动顺滑(最高 280ms)。 */
export function ballGlideDuration(fromPos, toPos) {
  const dx = Math.round((toPos && toPos.x) || 0) - Math.round((fromPos && fromPos.x) || 0)
  const dy = Math.round((toPos && toPos.y) || 0) - Math.round((fromPos && fromPos.y) || 0)
  const dist = Math.hypot(dx, dy)
  return Math.max(130, Math.min(280, Math.round(125 + dist * 0.34)))
}

/** 计算展开面板窗口矩形:贴着悬浮球展开(兼容自由悬浮与四边停靠),永远夹在工作区内。 */
export function panelBoundsForBall(ballRect, edge, area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const w = Math.min(PANEL_W, Math.max(280, a.width - 20))
  const h = Math.min(PANEL_H, Math.max(320, a.height - 24))
  const cx = ballRect.x + ballRect.width / 2
  const side = edge || (cx < a.x + a.width / 2 ? 'left' : 'right')

  let x
  let y
  if (side === 'left') {
    x = ballRect.x + ballRect.width + PANEL_GAP
    y = ballRect.y + ballRect.height / 2 - h / 2
  } else if (side === 'top') {
    x = ballRect.x + ballRect.width / 2 - w / 2
    y = ballRect.y + ballRect.height + PANEL_GAP
  } else if (side === 'bottom') {
    x = ballRect.x + ballRect.width / 2 - w / 2
    y = ballRect.y - h - PANEL_GAP
  } else {
    x = ballRect.x - w - PANEL_GAP
    y = ballRect.y + ballRect.height / 2 - h / 2
  }

  x = clamp(x, a.x + 10, a.x + a.width - w - 10)
  y = clamp(y, a.y + 10, a.y + a.height - h - 10)
  return { x, y, width: Math.round(w), height: Math.round(h) }
}

/** 计算全屏放大态面板矩形:占满当前显示器工作区(保留四周 18px 呼吸边距,不盖任务栏,超宽屏限宽 1440px)。 */
export function panelExpandedBoundsForArea(area) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const insetX = Math.min(20, Math.max(10, Math.round(a.width * 0.014)))
  const insetY = Math.min(20, Math.max(10, Math.round(a.height * 0.018)))
  const maxW = Math.max(320, a.width - insetX * 2)
  const w = Math.min(1440, maxW)
  const h = Math.max(420, a.height - insetY * 2)
  const x = Math.round(a.x + (a.width - w) / 2)
  const y = Math.round(a.y + (a.height - h) / 2)
  return { x, y, width: Math.round(w), height: Math.round(h) }
}

/** 计算桌面到期提醒浮窗位置:单张汇总磨砂卡,固定贴右下工作区,不盖任务栏。 */
export function alertBoundsForArea(area, count = 1) {
  const a = area || { x: 0, y: 0, width: 1280, height: 800 }
  const n = Math.max(1, Number(count) || 1)
  const w = Math.min(ALERT_W, a.width - 24)
  const rawH = n === 1 ? 184 : (Math.min(n, 6) * 38 + 206)
  const h = Math.min(a.height - 40, rawH)
  return {
    x: Math.round(a.x + a.width - w - 18),
    y: Math.round(a.y + a.height - h - 18),
    width: Math.round(w),
    height: Math.round(h),
  }
}
