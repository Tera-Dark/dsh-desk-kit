/**
 * 农历换算(1900–2100)。
 * 表为公版 lunarInfo(每年一个 20 位掩码:低 4 位=闰月月号,0x10000 位=闰月大小,
 * 高 12 位=各月大小)。只做两件事:公历→农历、农历→公历。
 */

const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b5a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
]

const DAY = 86400000
const BASE = Date.UTC(1900, 0, 31) // 1900-01-31 = 农历 1900 年正月初一

const info = (y) => LUNAR_INFO[y - 1900]
export const leapMonth = (y) => info(y) & 0xf
export function leapDays(y) {
  if (!leapMonth(y)) return 0
  return info(y) & 0x10000 ? 30 : 29
}
export function monthDays(y, m) {
  return info(y) & (0x10000 >> m) ? 30 : 29
}
export function lunarYearDays(y) {
  const idx = y - 1900
  if (idx >= 0 && idx < YEAR_DAYS.length) return YEAR_DAYS[idx]
  let sum = 348
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += info(y) & i ? 1 : 0
  return sum + leapDays(y)
}

// 预计算 1900–2100 每年天数与前缀和:solar2lunar / lunar2solar 从 O(year-1900) 降为 O(log 201) / O(1)
const YEAR_DAYS = new Int16Array(LUNAR_INFO.length)
const YEAR_PREFIX = new Int32Array(LUNAR_INFO.length + 1)
for (let idx = 0; idx < LUNAR_INFO.length; idx++) {
  const mask = LUNAR_INFO[idx]
  let sum = 348
  for (let bit = 0x8000; bit > 0x8; bit >>= 1) if (mask & bit) sum++
  const lm = mask & 0xf
  if (lm) sum += (mask & 0x10000) ? 30 : 29
  YEAR_DAYS[idx] = sum
  YEAR_PREFIX[idx + 1] = YEAR_PREFIX[idx] + sum
}

/** 公历 → 农历。@returns {{year,month,day,isLeap}} */
export function solar2lunar(y, m, d) {
  let offset = Math.round((Date.UTC(y, m - 1, d) - BASE) / DAY)
  let year
  if (offset <= 0) {
    year = 1900
  } else if (offset >= YEAR_PREFIX[LUNAR_INFO.length]) {
    offset -= YEAR_PREFIX[LUNAR_INFO.length]
    year = 1900 + LUNAR_INFO.length
  } else {
    // 二分查找最大 idx 使 YEAR_PREFIX[idx] <= offset
    let lo = 0
    let hi = LUNAR_INFO.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (YEAR_PREFIX[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    offset -= YEAR_PREFIX[lo]
    year = 1900 + lo
  }
  const leap = leapMonth(year)
  let isLeap = false
  let temp = 0
  let m2
  for (m2 = 1; m2 < 13 && offset > 0; m2++) {
    if (leap > 0 && m2 === leap + 1 && !isLeap) {
      --m2
      isLeap = true
      temp = leapDays(year)
    } else {
      temp = monthDays(year, m2)
    }
    if (isLeap && m2 === leap + 1) isLeap = false
    offset -= temp
  }
  if (offset === 0 && leap > 0 && m2 === leap + 1) {
    if (isLeap) isLeap = false
    else {
      isLeap = true
      --m2
    }
  }
  if (offset < 0) {
    offset += temp
    --m2
  }
  return { year, month: m2, day: offset + 1, isLeap }
}

/** 农历 → 公历。isLeap 只在闰月有效。@returns {{y,m,d}} */
export function lunar2solar(y, m, d, isLeap = false) {
  const idx = y - 1900
  let offset = idx >= 0 && idx < YEAR_PREFIX.length ? YEAR_PREFIX[idx] : 0
  if (idx < 0 || idx >= YEAR_PREFIX.length) {
    for (let i = 1900; i < y; i++) offset += lunarYearDays(i)
  }
  const leap = leapMonth(y)
  for (let i = 1; i < m; i++) {
    offset += monthDays(y, i)
    if (leap > 0 && i === leap) offset += leapDays(y)
  }
  if (isLeap && leap === m) offset += monthDays(y, m)
  offset += d - 1
  const t = new Date(BASE + offset * DAY)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}

/** 农历月份中文名。 */
export const LUNAR_MONTH = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊']
export function lunarDayName(d) {
  const num = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
  if (d <= 10) return '初' + num[d]
  if (d < 20) return '十' + num[d - 10]
  if (d === 20) return '二十'
  if (d < 30) return '廿' + num[d - 20]
  return '三十'
}
