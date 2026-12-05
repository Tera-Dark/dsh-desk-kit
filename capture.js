/**
 * dsh-desk-kit · 一句话解析器
 * 把用户随口一句中文判成 提醒 / 便签 / 保险库,并抽出时间、标题、账号密码。
 * 纯函数,不依赖 DSH。
 */

const CN_NUM = { 零: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
const WEEK_CHARS = '日一二三四五六'
const WEEK_CLASS = '[日一二三四五六天]'

function cnToNum(text) {
  if (/^\d+$/.test(text)) return Number(text)
  if (text === '十') return 10
  if (text.length === 2 && text[0] === '十') return 10 + (CN_NUM[text[1]] ?? 0)
  if (text.length === 2 && text[1] === '十') return (CN_NUM[text[0]] ?? 0) * 10
  if (text.length === 3 && text[1] === '十') return (CN_NUM[text[0]] ?? 0) * 10 + (CN_NUM[text[2]] ?? 0)
  return CN_NUM[text] ?? null
}

export function localYmd(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function weekdayIndex(ch) {
  if (ch === '日' || ch === '天') return 0
  const i = WEEK_CHARS.indexOf(ch)
  return i < 0 ? null : i
}

/** 抽时间:10点 / 10:30 / 晚上9点 / 8点半 / 下午3点一刻 → {h,m} 或 null。 */
export function parseClock(text) {
  const m = /(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*[:：点时]\s*(半|一刻|三刻|\d{1,2})?/.exec(text)
  if (!m) return null
  let h = cnToNum(m[2])
  if (h === null || h > 24) return null
  let mi = 0
  const tail = m[3]
  if (tail === '半') mi = 30
  else if (tail === '一刻') mi = 15
  else if (tail === '三刻') mi = 45
  else if (tail) mi = Number(tail)
  if (!Number.isFinite(mi) || mi > 59) mi = 0
  const period = m[1] || ''
  if ((period === '下午' || period === '傍晚' || period === '晚上') && h < 12) h += 12
  if (period === '中午' && h < 12) h = 12
  if (period === '凌晨' && h === 12) h = 0
  if (h >= 24) h = h % 24
  return { h, m: mi }
}

/** 中文数字/「半」→ 数字;认不出返回 null。 */
function numOrHalf(text) {
  if (text === '半') return 0.5
  const n = cnToNum(text)
  return n === null ? null : n
}

/**
 * 相对时间:「10 分钟后」「半小时后」「一个半小时后」「2 小时后」「90 分钟内」。
 * 这是口语里最常见的说法,以前一律落成便签。
 * @returns {{date:string,time:string,at:number}|null}
 */
export function parseRelative(text, now = new Date()) {
  const t = String(text || '')
  const m = /(\d{1,3}|半|[一两二三四五六七八九十]{1,3})\s*个?\s*(?:半\s*)?(分钟|分|小时|钟头)\s*(?:之?后|以后|之内|以内)/.exec(t)
  if (!m) return null
  let n = numOrHalf(m[1])
  if (n === null) return null
  // 「一个半小时」= 1.5 小时
  const halfAfter = /个?\s*半\s*(?:分钟|分|小时|钟头)/.test(m[0])
  const unit = m[2] === '分钟' || m[2] === '分' ? 60000 : 3600000
  if (halfAfter) n = Math.floor(n) + 0.5
  const at = new Date(now.getTime() + Math.round(n * unit))
  return {
    date: localYmd(at),
    time: String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0'),
    at: at.getTime(),
  }
}

/**
 * 用户明确说了「提前 X 分钟/小时」才提前;没说就 0(到点提醒)。
 * 以前的默认 30 分钟是替用户做决定,生日/签到都被提前,和记录习惯冲突。
 */
export function parseLeadMin(text) {
  const m = /提前\s*(\d{1,4}|半|[一两二三四五六七八九十]{1,3})\s*个?\s*(分钟|分|小时|钟头)/.exec(String(text || ''))
  if (!m) return 0
  const n = numOrHalf(m[1])
  if (n === null) return 0
  const unit = m[2] === '分钟' || m[2] === '分' ? 1 : 60
  return Math.max(0, Math.min(10080, Math.round(n * unit)))
}

/** 抽日期/重复:{date?, weekdays, repeat, monthly?}。 */
export function parseWhen(text, now = new Date()) {
  // 「下周三」按「下一个自然周的周三」算(周一为一周之始),不是「最近的周三」
  const nextWeek = /下(?:个)?(?:周|星期)([日一二三四五六天])/.exec(text)
  if (nextWeek) {
    const idx = weekdayIndex(nextWeek[1])
    if (idx !== null) {
      const mondayDelta = ((8 - now.getDay()) % 7) || 7
      const offsetInWeek = idx === 0 ? 6 : idx - 1
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayDelta + offsetInWeek)
      return { date: localYmd(d), weekdays: [], repeat: false, monthly: null }
    }
  }

  // 「每月 1 号」「每个月 15 日」
  const monthlyAt = /每(?:个)?月\s*(\d{1,2})\s*[号日]/.exec(text)
  if (monthlyAt) {
    const day = Number(monthlyAt[1])
    if (day >= 1 && day <= 31) return { date: null, weekdays: [], repeat: true, monthly: day }
  }

  const weekdays = []
  let repeat = /每[天日晚]|每日|天天/.test(text)
  if (/工作日/.test(text)) weekdays.push(1, 2, 3, 4, 5)

  const range = /周([日一二三四五六天])\s*(?:到|至|-|~)\s*周?([日一二三四五六天])/.exec(text)
  if (range) {
    const a = weekdayIndex(range[1])
    const b = weekdayIndex(range[2])
    if (a !== null && b !== null) {
      if (a <= b) for (let i = a; i <= b; i++) weekdays.push(i)
      else { for (let i = a; i <= 6; i++) weekdays.push(i); for (let i = 0; i <= b; i++) weekdays.push(i) }
    }
  } else {
    const single = /(?:周|星期)([日一二三四五六天])/.exec(text)
    if (single) {
      const idx = weekdayIndex(single[1])
      if (idx !== null) weekdays.push(idx)
      repeat = true
    }
  }

  let date = null
  if (!repeat && !weekdays.length) {
    let offset = null
    if (/大后天/.test(text)) offset = 3
    else if (/后天/.test(text)) offset = 2
    else if (/明天|明日/.test(text)) offset = 1
    else if (/今天|今日/.test(text)) offset = 0
    if (offset !== null) {
      date = localYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    }
  }
  const uniq = [...new Set(weekdays)].sort((a, b) => a - b)
  return { date, weekdays: uniq, repeat, monthly: null }
}

/** 去掉口语祈使词,留事项本体。 */
export function cleanTitle(text) {
  return String(text)
    .replace(/^\s*(?:请|帮我|麻烦你?|你)?\s*(?:提醒我|提醒一下|提醒|记得|别忘记|别忘了|叫我|记一下|记下|帮我记一下|帮我记|记|存一下|存起来|保存一下)\s*[:：,，]?\s*/g, '')
    .replace(/^\s*(?:请|帮我)\s*/g, '')
    .replace(/\s*(?:的时候|时)?\s*(?:提醒我|提醒一下|提醒|叫我|别忘了|记得)\s*我?\s*$/g, '')
    .replace(/^[\s,，。；:：、\-—]+/g, '')
    .replace(/[。!！~～\s]+$/g, '')
    .trim()
}

/** 「账号 demo_user」「密码:abc」这种取值;用 indexOf 避免动态正则转义。 */
/** 抽生日:支持「5月3日」「五月三号」「农历八月十五」。 */
export function parseBirthday(text, now = new Date()) {
  if (!/生日|诞辰|满月酒|周岁/.test(text)) return null
  const lunar = /农历|阴历|旧历/.test(text)
  let m = /(\d{1,2})\s*[月\-\/]\s*(\d{1,2})\s*[日号]?/.exec(text)
  if (m) {
    const mo = Number(m[1])
    const da = Number(m[2])
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return { lunar, month: mo, day: da, name: birthdayName(text) }
    }
  }
  const cn = /([一二三四五六七八九十]{1,3})\s*月\s*([一二三四五六七八九十]{1,3})\s*[日号]?/.exec(text)
  if (cn) {
    const mo = cnToNum(cn[1])
    const da = cnToNum(cn[2])
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 30) {
      return { lunar: true, month: mo, day: da, name: birthdayName(text) }
    }
  }
  return null
}

/** 从「X 的生日」里抠出人名。 */
function birthdayName(text) {
  const m = /(?:是|给)?\s*([^,，。\s]{1,12}?)\s*(?:的)?\s*(?:生日|诞辰)/.exec(text)
  if (m && m[1] && !/^\d+$/.test(m[1])) return m[1]
  return ''
}

function pickValue(text, names) {
  const lower = text.toLowerCase()
  for (const name of names) {
    const idx = lower.indexOf(name.toLowerCase())
    if (idx < 0) continue
    const rest = text.slice(idx + name.length).replace(/^[\s:：=是为]+/, '')
    const value = rest.split(/[\s,，;；、|]/)[0]
    // 「账号还没注册」「密码忘了」不是凭据值:以前会把「还没注册」当成用户名存进保险库
    const notValue = /^(是|为|的|没|未|无|不|还|暂|待|空|等|忘|待定|不知道|----)/
    if (value && !notValue.test(value) && value.length <= 128) return value.replace(/[。!！~～]+$/, '')
  }
  return ''
}

const SECRET_WORDS = [
  '密码', '密钥', '口令', 'token', 'api key', 'apikey', '卡号', '身份证',
  '账号', '帐号', '账户', '用户名', 'username', 'password', 'pwd', '登录',
  '辅助邮箱', '恢复邮箱', '密保邮箱', '备用码', '恢复码', '2fa', 'totp', '卡密', '提取码',
]

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const EMAIL_EXACT_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/
const TEMPLATE_LINE_RE = /以实际.*为准|自动发货|卡密格式|发货格式|格式[:：\s]|注意[:：\s]|说明[:：\s]|下单|售后|质保|order\s+[A-Z0-9]+\s+delivered|^(?:邮箱|账号|帐号|用户名)\s*(?:----|\|)\s*(?:密码|口令)/i
const BASE32_SECRET_RE = /^(?:[A-Z2-7]{4}[\s-]?){4,16}$/

/** 判断一行是否为「邮箱----密码----辅助邮箱----2FA」这类卡密/账号发货分隔行。 */
function parseDelimitedLine(line) {
  const trimmed = String(line || '').trim()
  if (!trimmed || TEMPLATE_LINE_RE.test(trimmed)) return null
  let parts = null
  if (/----+|---+/.test(trimmed)) parts = trimmed.split(/\s*---+\s*/)
  else if (trimmed.includes('\t')) parts = trimmed.split(/\t+/)
  else if (trimmed.includes('|')) parts = trimmed.split(/\s*\|\s*/)
  if (!parts) return null
  parts = parts.map((p) => p.trim()).filter(Boolean)
  if (parts.length < 2) return null
  // 全是中文说明词(例如 邮箱----密码----辅助邮箱)就不是真实数据行
  if (/^(?:邮箱|账号|帐号|用户名|email|user)$/i.test(parts[0]) && /^(?:密码|口令|password|pass)$/i.test(parts[1])) {
    return null
  }
  const hasEmail = parts.some((p) => EMAIL_EXACT_RE.test(p))
  // 只有至少含邮箱,或使用 ---- 分隔且列值像凭据(不含中文句子)才按卡密行拆
  if (!hasEmail && !/---+/.test(trimmed)) return null
  if (!hasEmail && /[\u4e00-\u9fa5]{4,}/.test(parts[0])) return null

  let username = ''
  let password = ''
  let url = ''
  const fields = {}
  const rest = []
  for (const col of parts) {
    if (!url && /^https?:\/\//i.test(col)) { url = col; continue }
    if (EMAIL_EXACT_RE.test(col)) {
      if (!username) username = col
      else if (!fields['辅助邮箱']) fields['辅助邮箱'] = col
      else rest.push(col)
      continue
    }
    const compact = col.replace(/[\s-]+/g, '')
    if (!fields['2FA 密钥'] && compact.length >= 16 && /^[A-Z2-7]{16,64}$/.test(compact) && (username || password)) {
      fields['2FA 密钥'] = col
      continue
    }
    if (!username && parts.indexOf(col) === 0 && !/[\u4e00-\u9fa5\s]/.test(col) && col.length <= 64) {
      username = col
      continue
    }
    if (!password) {
      password = col
      continue
    }
    rest.push(col)
  }
  if (!username && !password) return null
  if (rest.length) {
    const joined = rest.join(' · ')
    if (!fields['2FA 密钥'] && BASE32_SECRET_RE.test(rest[0].toUpperCase())) fields['2FA 密钥'] = rest.shift()
    if (rest.length) fields['备用码'] = rest.join(' · ')
    else if (!fields['2FA 密钥']) fields['附加信息'] = joined
  }
  return { username, password, url, fields }
}

/** 识别多行「键: 值」结构化凭据(支持中英文 Google/GitHub/API/网盘常见字段)。 */
const LABELED_FIELD_RULES = [
  { key: '__username', labels: ['登录邮箱', '谷歌邮箱', 'google账号', '谷歌账号', '账号', '帐号', '账户', '用户名', '邮箱', 'email', 'gmail', 'mail', 'username', 'account', 'user', 'login', '手机号'] },
  { key: '__password', labels: ['登录密码', '密码', '口令', 'password', 'passwd', 'pass', 'pwd'] },
  { key: '辅助邮箱', labels: ['辅助邮箱', '恢复邮箱', '密保邮箱', '备用邮箱', '安全邮箱', 'recovery email', 'recovery mail', 'recovery', 'backup email'] },
  { key: '2FA 密钥', labels: ['2fa密钥(totp)', '2fa 密钥(totp)', '2fa 密钥', '2fa密钥', '2fa秘钥', '2fa', 'totp', '二次验证密钥', '两步验证密钥', '双重验证', '验证密钥', '动态密钥', 'authenticator', 'secret key'] },
  { key: '备用码', labels: ['备用码', '备份码', '恢复码', '救援码', '二次验证码', '两步验证码', '动态验证码', 'backup code', 'recovery code'] },
  { key: 'API 密钥', labels: ['api key', 'apikey', 'api_key', 'api密钥', '密钥', '秘钥', 'token', 'access token', 'secret'] },
  { key: '提取码', labels: ['提取码', '访问码', '解压密码'] },
  { key: '订阅链接', labels: ['订阅链接', '订阅地址', '订阅', 'sub url', 'subscription'] },
  { key: '__url', labels: ['网址', '链接', '地址', '登录地址', '官网', 'url', 'website', 'host'] },
]

function matchLabeledLine(line) {
  const m = /^\s*([^:：=\n]{1,22}?)\s*[:：=]\s*(.+?)\s*$/.exec(line)
  if (!m) return null
  const rawKey = m[1].replace(/^[\-*•·\s]+/, '').trim()
  const rawVal = m[2].trim()
  if (!rawKey || !rawVal || TEMPLATE_LINE_RE.test(line)) return null
  // 排除 URL 里的 http:// 被冒号误拆
  if (/^https?$/i.test(rawKey) && rawVal.startsWith('//')) return null
  const lk = rawKey.toLowerCase().replace(/\s+/g, ' ')
  for (const rule of LABELED_FIELD_RULES) {
    if (rule.labels.some((l) => lk === l || (l.length >= 2 && lk.endsWith(l)))) {
      return { key: rule.key, label: rawKey, value: rawVal }
    }
  }
  return { key: rawKey, label: rawKey, value: rawVal, custom: true }
}

/** 根据标题/网址/正文/邮箱自动推断保险库合集。 */
export function inferSecretCollection(title = '', url = '', text = '', username = '') {
  const all = [title, url, text, username].filter(Boolean).join(' ').toLowerCase()
  if (/@gmail\.com|google|谷歌|gemini|youtube/.test(all)) return '谷歌账号'
  if (/梯子|订阅|\.yaml\b|clash|v2ray|vmess|vless|trojan|节点|机场|proxy|vpn|crosswall|魔戒|流量站|公益节点/.test(all)) return '梯子订阅'
  if (/api\s*key|apikey|\bsk-[a-z0-9]{8,}|openai|claude|anthropic|deepseek|openlux|teleapi|llm|模型接口|api\.|\bai\b/.test(all)) return 'AI 与 API'
  if (/github|gitlab|cloudflare|vercel|netlify|aws|aliyun|阿里云|腾讯云|服务器|\bssh\b|docker|数据库|redis|postgres|mysql|项目|管理后台|测试环境/.test(all)) return '开发与云'
  if (/pan\.baidu\.com|quark\.cn|aliyundrive|115\.com|提取码|网盘|百度云|steam|epic|破解|游戏/.test(all)) return '网盘与资源'
  if (/@outlook\.|@hotmail\.|@icloud\.|@qq\.com|@163\.com|apple\s*id|苹果账号|telegram|twitter|facebook|discord|instagram|微信|微博/.test(all)) return '邮箱与社交'
  return ''
}

/**
 * 统一凭据解析器(首页速记 + 保险库手动录入/编辑共用):
 * 同时兼容卡密分隔行(---- / | / Tab)、多行 Key:Value、单行口语(账号 x 密码 y 备用码 z)
 * 以及 Google 账号自动发货文案(自动过滤「以实际自动发货卡密为准」等说明头)。
 */
export function parseSecretEntry(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return null
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  let username = ''
  let password = ''
  let url = ''
  const fields = {}
  const noteLines = []
  let matchedDelimited = false
  let labeledCount = 0

  // 1) 逐行识别卡密分隔行与 Key: Value 行
  for (const line of lines) {
    if (TEMPLATE_LINE_RE.test(line)) continue
    const delim = parseDelimitedLine(line)
    if (delim) {
      matchedDelimited = true
      if (!username && delim.username) username = delim.username
      if (!password && delim.password) password = delim.password
      if (!url && delim.url) url = delim.url
      for (const [k, v] of Object.entries(delim.fields || {})) {
        if (v && !fields[k]) fields[k] = v
      }
      continue
    }
    const kv = matchLabeledLine(line)
    // 单行口语(如「密码 = p@ss word 记一下」)里值后面常跟着中文备注,交给下面的 pickValue 取紧邻 token
    const isColloquialSingle = lines.length === 1 && kv && /\s/.test(kv.value) && !/^[A-Z2-7\s-]{16,}$/.test(kv.value)
    if (kv && !isColloquialSingle) {
      if (kv.key === '__username') { if (!username) username = kv.value; else if (!fields['辅助邮箱'] && EMAIL_EXACT_RE.test(kv.value)) fields['辅助邮箱'] = kv.value; labeledCount++ }
      else if (kv.key === '__password') { if (!password) password = kv.value; labeledCount++ }
      else if (kv.key === '__url') { if (!url && /^https?:\/\//i.test(kv.value)) url = kv.value; else if (!fields['网址']) fields['网址'] = kv.value; labeledCount++ }
      else if (!kv.custom) { if (!fields[kv.key]) fields[kv.key] = kv.value; labeledCount++ }
      else if (lines.length >= 2 && kv.label.length <= 16) { fields[kv.label] = kv.value; labeledCount++ }
      else noteLines.push(line)
      continue
    }
    noteLines.push(line)
  }

  // 2) 单行口语兜底(保留原「某站点账号 demo_user 密码 abc123 备用码 Z」体验)
  const cleanBody = lines.filter((l) => !TEMPLATE_LINE_RE.test(l)).join('\n') || text
  if (!password) password = pickValue(cleanBody, ['登录密码', '密码', '口令', 'password', 'pwd', '密钥', 'token', 'api key', 'apikey'])
  if (!username) username = pickValue(cleanBody, ['登录邮箱', '谷歌邮箱', '账号', '帐号', '账户', '用户名', '邮箱', 'email', 'username', 'user', '手机号'])
  if (!fields['辅助邮箱']) {
    const rec = pickValue(cleanBody, ['辅助邮箱', '恢复邮箱', '密保邮箱', '备用邮箱', 'recovery'])
    if (rec && rec !== username) fields['辅助邮箱'] = rec
  }
  if (!fields['2FA 密钥']) {
    const totp = pickValue(cleanBody, ['2fa密钥', '2fa', 'totp', '动态密钥', '验证密钥'])
    if (totp && totp !== password) fields['2FA 密钥'] = totp
  }
  if (!fields['备用码']) {
    const bk = pickValue(cleanBody, ['备用码', '备份码', '恢复码', '救援码', '二次验证码', '两步验证码', '动态验证码'])
    if (bk) fields['备用码'] = bk
  }
  if (!fields['提取码']) {
    const code = pickValue(cleanBody, ['提取码', '访问码', '解压密码'])
    if (code) fields['提取码'] = code
  }

  // 3) 邮箱正则兜底:如果正文中明确有密码或凭据词,但未抽到账号,优先抓第一个邮箱当账号、第二个当辅助邮箱
  const emails = [...new Set(cleanBody.match(EMAIL_RE) || [])]
  if (emails.length && (password || matchedDelimited || SECRET_WORDS.some((w) => cleanBody.toLowerCase().includes(w)))) {
    if (!username) username = emails[0]
    for (const em of emails) {
      if (em !== username && !fields['辅助邮箱']) { fields['辅助邮箱'] = em; break }
    }
  }

  if (!url) {
    url = (/(https?:\/\/[^\s,，]+)/.exec(cleanBody) || [])[1] || ''
    if (!url) {
      const bare = /(?:^|[\s「(（])((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[\s/」)）]|$)/i.exec(cleanBody)
      if (bare && !bare[1].includes('@') && /密钥|token|api|apikey|后台|站点|网站/i.test(cleanBody)) url = 'https://' + bare[1]
    }
  }

  const hasCredential = !!(password || username || Object.keys(fields).length)
  if (!hasCredential) return null

  const structured = matchedDelimited || labeledCount >= 2 || (!!username && !!password) || Object.keys(fields).length > 0
  const host = url ? String(url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] : ''

  // 生成干净的单行标题(过滤发货模板/订单 emoji/凭据明文)
  let cleaned = cleanBody
    .replace(/(?:登录邮箱|谷歌邮箱|辅助邮箱|恢复邮箱|密保邮箱|备用邮箱|登录密码|账号|帐号|账户|用户名|邮箱|email|gmail|username|user|密码|口令|password|pwd|密钥|api\s*key|apikey|token|卡号|身份证|登陆|登录|备用码|备份码|恢复码|救援码|二次验证码|两步验证码|动态验证码|totp|2fa|提取码)(\s*[:：=]?\s*[^\s,，;；、|]+)?/gi, ' ')
    .replace(/(网址|链接|地址)\s*[:：]?\s*\S*/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/✅|📦|🔥|👉|👇/g, ' ')
    .replace(/^\s*Order\s+[A-Z0-9]+\s+delivered\b/gim, ' ')
    .replace(/(请|帮我|麻烦|把|存一下|存起来|保存|记一下|记下|记)/g, ' ')
  for (const v of [password, username, ...Object.values(fields)]) {
    if (v && v.length >= 2) cleaned = cleaned.split(v).join(' ')
  }
  cleaned = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s的是为和了给把,，。；:：\-—|]+|[\s,，。；!！~～\-—|]+$/g, '').trim())
    .find((l) => l.length >= 2 && !TEMPLATE_LINE_RE.test(l) && !/^[A-Z0-9_-]{12,}$/.test(l)) || ''
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim()

  const collection = inferSecretCollection(cleaned, url, cleanBody, username)
  let title = cleaned
  if (!title || title.length < 2) {
    if (collection === '谷歌账号' && username) title = '谷歌账号 · ' + username
    else if (host) title = host
    else if (username) title = username + ' 的账号'
    else title = '一组凭据'
  } else if (collection === '谷歌账号' && username && /^谷歌|google$/i.test(title)) {
    title = '谷歌账号 · ' + username
  }

  return {
    title: title.slice(0, 60),
    username,
    password,
    url,
    fields,
    extra: fields['备用码'] ? { name: '备用码', value: fields['备用码'] } : (fields['2FA 密钥'] ? { name: '2FA 密钥', value: fields['2FA 密钥'] } : null),
    collection,
    structured,
    note: noteLines.join('\n').trim(),
  }
}

/**
 * 一句话里能认出来的「额外凭据字段」(保留导出兼容)。
 */
const EXTRA_SECRET_NAMES = ['备用码', '备份码', '恢复码', '救援码', '二次验证码', '两步验证码', '动态验证码', 'totp', '2fa']

export function pickExtraSecrets(text) {
  for (const name of EXTRA_SECRET_NAMES) {
    const value = pickValue(text, [name])
    if (value) return { name: '备用码', value }
  }
  return null
}

/** 按功能维度为网页自动归类(开发代码 / AI 工具 / 设计素材 / 网络工具 / 效率工具 / 影音娱乐 / 学习资讯)。 */
export function inferLinkGroup(url = '', title = '', note = '') {
  const host = (() => {
    try { return new URL(String(url || '')).hostname.toLowerCase().replace(/^www\./, '') }
    catch { return String(url || '').toLowerCase() }
  })()
  const pathStr = (() => {
    try { return new URL(String(url || '')).pathname.toLowerCase() }
    catch { return '' }
  })()
  const all = [host, pathStr, title, note].filter(Boolean).join(' ').toLowerCase()

  // 1) 已知域名优先判定(避免备注里出现「前端设计参考」把 awwwards.com 误归到开发代码)
  if (/(?:^|\.)(?:awwwards|dribbble|behance|figma|mobbin|unsplash|pexels|iconify|lucide|coolors|pinterest|huaban|zcool|pixel-refiner)\b/.test(host)) {
    return '设计素材'
  }
  if (/(?:^|\.)(?:openai|chatgpt|claude|anthropic|deepseek|huggingface|replicate|midjourney|civitai|perplexity|poe|aistudio|teleapi|openrouter|groq|together|atmeta)\b|^ai\d*\./.test(host)) {
    return 'AI 工具'
  }
  if (/(?:^|\.)(?:github|gitlab|gitee|npmjs|pypi|crates|vercel|netlify|cloudflare|stackoverflow|developer\.mozilla|codepen|codesandbox|leetcode|docker)\b/.test(host)) {
    return '开发代码'
  }
  if (/(?:^|\.)(?:huarun\.win)\b/.test(host)) return '网络工具'
  if (/(?:^|\.)(?:bilibili|youtube|netflix|douban|bangumi|steam|spotify|music\.163|twitch|iqiyi|youku)\b/.test(host)) {
    return '影音娱乐'
  }
  if (/(?:^|\.)(?:zhihu|juejin|linux\.do|v2ex|medium|substack|wikipedia|arxiv|news\.ycombinator|sspai|ruanyifeng)\b/.test(host)) {
    return '学习资讯'
  }
  if (/(?:^|\.)(?:notion|linear|excalidraw|tinypng|squoosh)\b/.test(host)) {
    return '效率工具'
  }

  // 2) 再按路径 / 标题 / 简介语义归类
  if (/\/ai\b|大模型|生图|提示词|prompt|comfyui|ai\s*工具|人工智能|视频生成/.test(all)) {
    return 'AI 工具'
  }
  if (/翻墙|梯子|代理|clash|v2ray|vpn|机场|节点|测速|订阅转换|科学上网|proxy/.test(all)) {
    return '网络工具'
  }
  if (/像素画|像素|设计|灵感|配色|图标|字体|排版|素材|\bui\b|\bux\b/.test(all)) {
    return '设计素材'
  }
  if (/开源|仓库|代码|框架|文档站|api\s*文档|前端|后端/.test(all)) {
    return '开发代码'
  }
  if (/影视|电影|动漫|番剧|游戏|音乐|播客/.test(all)) {
    return '影音娱乐'
  }
  if (/博客|教程|论文|论坛|社区|资讯|手册|wiki/.test(all)) {
    return '学习资讯'
  }
  if (/工具|转换|压缩|pdf|格式|在线|编辑器|计算器/.test(all)) {
    return '效率工具'
  }
  return ''
}

const GITHUB_RESERVED = new Set(['trending', 'explore', 'marketplace', 'topics', 'collections', 'events', 'sponsors', 'login', 'signup', 'settings', 'notifications', 'issues', 'pulls', 'search', 'features', 'pricing', 'about', 'new'])

/**
 * 从一串网址里认出站点名(用于提醒标题 / 网页默认名)。
 * github.com/owner/repo → owner/repo ; api.example.org → Example
 */
export function siteTitle(url) {
  let parsed = null
  try { parsed = new URL(url) } catch { parsed = null }
  let host = parsed ? parsed.hostname : String(url).replace(/^https?:\/\//, '').split('/')[0]
  host = host.toLowerCase().replace(/^www\./, '')
  if (parsed && (host === 'github.com' || host === 'gitlab.com')) {
    const segs = parsed.pathname.split('/').filter(Boolean)
    if (segs.length >= 2 && !GITHUB_RESERVED.has(segs[0].toLowerCase())) {
      return (segs[0] + '/' + segs[1]).slice(0, 60)
    }
  }
  const parts = host.split('.')
  // 常见子域前缀不值得当名字
  const junk = new Set(['api', 'up', 'new', 'console', 'dashboard', 'app', 'panel', 'www', 'm', 'profile'])
  let name = parts[0]
  if (junk.has(name) && parts.length > 2) name = parts[1]
  if (!name) name = host
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/**
 * 多站点批量签到:一句话里出现 ≥2 个网址 + 「签到/打卡/每天」时,
 * 拆成多条每日提醒,而不是原封不动存成一条便签。
 * @returns {{kind:'multi',sites:{url,title}[]}|null}
 */
export function parseMultiSite(text) {
  const raw = String(text || '')
  const urls = []
  const re = /https?:\/\/[^\s,，、;；"'<>)\]]+/gi
  let m
  while ((m = re.exec(raw)) !== null) {
    const u = m[0].replace(/[)。，,；;]+$/, '')
    if (!urls.includes(u)) urls.push(u)
  }
  if (urls.length < 2) return null
  if (!/签到|打卡|每日|每天|天天|daily/i.test(raw)) return null
  return { kind: 'multi', sites: urls.map((url) => ({ url, title: siteTitle(url) + ' 打卡' })) }
}

// 「收藏/书签」是明确指令;「网站不错/可以用来/推荐」是在介绍一个站,也算网页
const LINK_WORDS = /网页|书签|收藏|网址|入口|常用站|收藏夹|网站|站点|平台|工具站|资源站|推荐|不错|好用|挺好|适合|可以用来|能用来|可以|能做|可以做|加进|放进/i

/**
 * 文件名后缀不算域名。
 * 「IMG_2043.jpg 修图备注」这类句子里的 jpg 长得像顶级域,认成网页就把便签弄丢了。
 */
const FILE_TLD = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'heic', 'tif', 'tiff', 'raw',
  'mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v',
  'mp3', 'wav', 'flac', 'm4a', 'aac',
  'pdf', 'txt', 'md', 'csv', 'json', 'yaml', 'yml', 'xml', 'html', 'htm',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pages', 'numbers',
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2',
  'exe', 'msi', 'dmg', 'apk', 'iso',
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'sh', 'bat', 'ps1',
  'log', 'bak', 'tmp', 'db', 'sqlite', 'ipynb',
])

/** 句子开头就是一个裸域名(没写 http://)—— 这通常就是「我要存这个站」的意思。 */
function bareDomainLead(raw) {
  const m = /^\s*((?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,})(?=\s|$|[,，。；;：:、)）\/])/i.exec(raw)
  if (!m) return ''
  const tld = m[1].split('.').pop().toLowerCase()
  return FILE_TLD.has(tld) ? '' : m[1]
}

/**
 * 「收藏这个网页」这类说法 → 网页收藏(手机桌面那种格子)。
 * 只认带网址的句子:没网址的话仍交给便签,别把「收藏这句话」当网页。
 * @returns {{kind:'link',title:string,url:string,group:string,raw:string}|null}
 */
export function parseLink(text, now = new Date()) {
  const raw = String(text || '')
  const urlIn = /(https?:\/\/[^\s,，、;；"'<>)\]]+)/i.exec(raw) || /(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s,，、;；]*)?)/i.exec(raw)
  if (!urlIn) return null
  let url = urlIn[1].replace(/[)。，,；;]+$/, '')
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  // 说了「收藏/网页/书签/入口」算网页;只贴单个纯网址,或开头写裸域名/单个网址配短用途(非「先记着」类备忘)也算网页。
  const urlsAll = raw.match(/https?:\/\/[^\s,，、;；"'<>)\]]+/gi) || []
  const pureSingleUrl = urlsAll.length === 1 && /^\s*https?:\/\/[^\s,，、;；"'<>)\]]+\s*$/i.test(raw)
  const leadSingleUrl = urlsAll.length === 1 && /^\s*https?:\/\/[^\s,，、;；"'<>)\]]+\s+\S+/i.test(raw)
    && !/(?:先记着|记着|记一下|记下|留着|先留着|待会|回头看|备忘|备注)/.test(raw)
  if (!LINK_WORDS.test(raw) && !bareDomainLead(raw) && !pureSingleUrl && !leadSingleUrl) return null
  // 取分类:分类:xxx / 放到「xxx」/ 放进 xxx 分组
  let group = ''
  const gm = /(?:分类|分组|组)[:：\s]*[「"']?([^」"'\s,，。；]{1,24})/.exec(raw)
    || /(?:放到|放进|加到|存放在)[「"']([^」"']{1,24})[」"']/.exec(raw)
  if (gm) group = gm[1]
  const LINK_FILLER = /(?:收藏|书签|网页|网址|网站|存成|存一下|存起来|保存|记一下|记下|添加到|加到|放进|放到|放入|加入|这个|那个|一下|给我|帮我|麻烦|请|吧|呢|里|中|的|把|到|了|叫|叫做|名叫|命名)/g
  const title = raw
    // 一句里贴了两个网址时,只收第一个;剩下的网址不能留在标题里
    .replace(/https?:\/\/[^\s,，、;；"'<>)\]]+/gi, ' ')
    .replace(urlIn[0], ' ')
    // 分类说明整段拿掉(「分类:设计」「放进「工具」」),别混进名字
    .replace(/(?:分类|分组|组)(?:\s*[:：]?\s*[「"']?[^」"'\s,，。；]{1,24}[」"']?)?/g, ' ')
    .replace(/[「"'][^」"']{1,24}[」"']/g, ' ')
    .replace(LINK_FILLER, ' ')
    .replace(/缺少|^[,，。；:：\-—]+|[,，。；:：\-—]+$/g, ' ')
    .replace(/[()（）\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // 只剩一两个字(「当」「看」)说明用户没起名,用域名更清楚
  let nice = title.length >= 2 ? title : siteTitle(url)
  // 「这站不错,可以用来查资料」不是名字,是说明:名字用域名,说明进备注
  const looksDesc = /[，。、；:：]/.test(nice) || /不错|好用|挺好|合适|适合|可以用|可以用来|能用来|可以做|推荐|值得|登录|注册/.test(nice) || nice.length > 14
  const desc = raw
    .replace(/https?:\/\/[^\s,，、;；"'<>)\]]+/gi, ' ')
    .replace(/(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi, ' ')
    .replace(/(?:分类|分组|组)\s*[:：]?\s*[「"']?[^」"'\s,，。；]{1,24}[」"']?/g, ' ')
    .replace(/[「"'][^」"']{1,24}[」"']/g, ' ')
    .replace(/^(?:请|帮我|麻烦|把|给我)\s*/, '')
    .replace(/^[,，。；:：\-—\s]+|[,，。；:：\-—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (looksDesc) nice = siteTitle(url)
  // 多贴的网址不静默吞掉,回执里要说一声
  const urls = raw.match(/https?:\/\/[^\s,，、;；"'<>)\]]+/gi) || []
  const extra = Math.max(0, urls.filter((u, i) => urls.indexOf(u) === i).length - 1)
  // 用途说明留进备注:「这站不错,可以用来查资料」→ note=查资料
  const note = raw
    .replace(/https?:\/\/[^\s,，、;；"'<>)\]]+/gi, ' ')
    .replace(/(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi, ' ')
    .replace(/(?:分类|分组|组)(?:\s*[:：]?\s*[「"']?[^」"'\s,，。；]{1,24}[」"']?)?/g, ' ')
    .replace(/[「"'][^」"']{1,24}[」"']/g, ' ')
    .replace(LINK_FILLER, ' ')
    .replace(/^(?:这|那)(?:个|家)?(?:网站|站点|平台)?/g, ' ')
    .replace(/^[,，。；:：\-—\s]+|[,，。；:：\-—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!group) group = inferLinkGroup(url, nice, looksDesc ? desc : note)
  return { kind: 'link', title: nice.slice(0, 40), note: looksDesc ? desc.slice(0, 300) : '', url, group, raw, extra }
}

/**
 * 便签正文:去掉口语前缀,但整句都是前缀时原样保留。
 * 以前「记一下:周末去修耳机」会把「记一下:」一起存进去,几百条之后搜什么都命中。
 */
export function stripNotePrefix(text) {
  const raw = String(text || '')
  const out = raw
    .replace(/^\s*(?:请|帮我|麻烦你?|你)?\s*(?:记一下|记下|记录一下|记录|存一下|存起来|保存一下|保存|存档|备忘(?:一下)?|备注一下)\s*[:：,，]?\s*/, '')
    .replace(/^\s*(?:请|帮我|麻烦你?)\s*/, '')
    .trim()
  return out || raw.trim()
}

/** 一句话 → 分类 + 字段。支持 opts.forceKind 手动锁定分类(note/reminder/link/secret)。 */
export function parseCapture(raw, now = new Date(), opts = {}) {
  const text = String(raw || '').trim()
  if (!text) throw new Error('说点什么再提交吧')
  const forceKind = opts && ['note', 'reminder', 'link', 'secret'].includes(opts.forceKind) ? opts.forceKind : ''

  if (forceKind === 'note') return { kind: 'note', text: stripNotePrefix(text), raw: text }
  if (forceKind === 'secret') {
    const sec = parseSecretEntry(text)
    if (sec) {
      return {
        kind: 'secret',
        title: sec.title,
        username: sec.username,
        password: sec.password,
        url: sec.url,
        collection: sec.collection,
        fields: Object.keys(sec.fields || {}).length ? sec.fields : undefined,
        extra: sec.extra,
        note: sec.note || text,
        raw: text,
      }
    }
    const firstLine = text.split(/\r?\n/)[0].trim().slice(0, 40) || '一组凭据'
    return { kind: 'secret', title: firstLine, body: text, collection: inferSecretCollection(firstLine, '', text, ''), note: '', raw: text }
  }
  if (forceKind === 'link') {
    const forced = parseLink(text.includes('收藏') ? text : '收藏 ' + text, now)
    if (forced) return forced
    return { kind: 'note', text: stripNotePrefix(text), raw: text }
  }

  // 0) 多站点批量签到:优先于一切(「这些站每天签到」这类)
  if (!forceKind) {
    const multi = parseMultiSite(text)
    if (multi) return multi
  }

  const clock = parseClock(text)
  const rel = parseRelative(text, now)
  const when = parseWhen(text, now)
  const link = (/(https?:\/\/[^\s,，]+)/i.exec(text) || [])[1] || ''
  const birthday = parseBirthday(text, now)
  const wantsReminder = /提醒|叫我|记得|别忘|签到|打卡|上课|开会|交(费|表|作业)|截止|deadline|要交|吃药|复习/.test(text)
  const hasDelimitedSecret = text.split(/\r?\n/).some((l) => !!parseDelimitedLine(l))
  const wantsSecret = hasDelimitedSecret || SECRET_WORDS.some((w) => text.toLowerCase().includes(w))

  // 0) 生日:每年重复,公历或农历
  if (birthday) {
    const who = birthday.name || cleanTitle(text) || '生日'
    return {
      kind: 'reminder',
      title: who.includes('生日') ? who : who + ' 的生日',
      time: clock ? String(clock.h).padStart(2, '0') + ':' + String(clock.m).padStart(2, '0') : '09:00',
      lunar: birthday.lunar ? { month: birthday.month, day: birthday.day, isLeap: false } : undefined,
      annual: birthday.lunar ? undefined : String(birthday.month).padStart(2, '0') + '-' + String(birthday.day).padStart(2, '0'),
      weekdays: [],
      leadMin: parseLeadMin(text) || 4320,
      yearly: true,
      calendar: birthday.lunar ? 'lunar' : 'solar',
      note: birthday.lunar ? '农历' + birthday.month + '月' + birthday.day + '日' : birthday.month + '月' + birthday.day + '日',
      raw: text,
    }
  }

  // 1) 保险库(支持谷歌账号/卡密分隔行/多行 Key:Value/口语凭据,自动归类合集)
  if (!forceKind && wantsSecret) {
    const sec = parseSecretEntry(text)
    // 「这网站登录之后能干嘛」也会命中「登录」,但凭据得真有账号、密码或卡密/备用码。
    // 只有网址没有凭据 = 在说一个网站,交给下面的网页分支。
    if (sec && (sec.password || sec.username || Object.keys(sec.fields || {}).length)) {
      return {
        kind: 'secret',
        title: sec.title,
        username: sec.username,
        password: sec.password,
        url: sec.url,
        collection: sec.collection,
        fields: Object.keys(sec.fields || {}).length ? sec.fields : undefined,
        extra: sec.extra,
        note: sec.structured ? sec.note : text,
        raw: text,
      }
    }
  }

  // 1.5) 网页收藏:带网址 + 「收藏/网页/书签」这类词
  if (!forceKind) {
    const asLink = parseLink(text, now)
    if (asLink) return asLink
  }

  // 2) 提醒:有明确时间点、相对时间、或「明天/周三/每月几号」这类有日期的说法
  const hasClock = !!clock
  const hasDate = !!rel || !!when.date || !!when.monthly || when.weekdays.length > 0
  const scheduled = hasClock || hasDate
  if (forceKind === 'reminder' || (scheduled && (wantsReminder || hasClock || rel || when.monthly))) {
    const stripped = text
      .replace(/(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*[:：点时]\s*(半|一刻|三刻|\d{1,2})?/g, '')
      .replace(/提前\s*(\d{1,4}|半|[一两二三四五六七八九十]{1,3})\s*个?\s*(分钟|分|小时|钟头)/g, '')
      .replace(/(每天|每日|天天|工作日|大后天|后天|明天|明日|今天|今日)/g, '')
      .replace(/下(?:个)?(?:周|星期)[日一二三四五六天]/g, '')
      .replace(/周[日一二三四五六天](?:\s*(?:到|至|-|~)\s*周?[日一二三四五六天])?/g, '')
      .replace(/https?:\/\/[^\s,，]+/gi, '')
      .replace(/星期[日一二三四五六天]/g, '')
      .replace(/(\d{1,3}|半|[一两二三四五六七八九十]{1,3})\s*个?\s*(?:半\s*)?(?:分钟|分|小时|钟头)\s*(?:之?后|以后|之内|以内)/g, '')
      .replace(/下(?:个)?(?:周|星期)[日一二三四五六天]/g, '')
      .replace(/每(?:个)?月\s*\d{1,2}\s*[号日]/g, '')
    // 没给钟点(「明天提醒我打电话」「周三复盘」)默认上午 9 点,总比掉进便签强
    const time = clock
      ? String(clock.h).padStart(2, '0') + ':' + String(clock.m).padStart(2, '0')
      : (rel ? rel.time : '09:00')
    return {
      kind: 'reminder',
      // 「23:59 提醒我」这种没别的信息:叫「提醒」等于没名字,给个诚实的占位
      title: cleanTitle(stripped) || '未命名提醒',
      time,
      date: rel ? rel.date : when.date,
      weekdays: when.weekdays,
      monthly: when.monthly || undefined,
      leadMin: rel ? 0 : parseLeadMin(text),
      url: link,
      note: '',
      raw: text,
      dateGuessed: !clock && !rel,
    }
  }

  if (wantsReminder && !scheduled) return { kind: 'note', text: stripNotePrefix(text), raw: text, missingTime: true }

  // 3) 便签:去掉「记一下 / 存档」这类前缀,但保留原话
  return { kind: 'note', text: stripNotePrefix(text), raw: text }
}

/** 给用户看的一句回执。 */
export function describeCapture(parsed) {
  if (parsed.kind === 'multi') {
    return '已整理成 ' + parsed.sites.length + ' 条每日打卡提醒:' + parsed.sites.map((s) => s.title.replace(' 打卡', '')).join('、')
  }
  if (parsed.kind === 'secret') {
    const bits = [
      parsed.collection && '合集 ' + parsed.collection,
      parsed.username && '账号 ' + parsed.username,
      parsed.password && '密码已加密',
      parsed.fields && parsed.fields['辅助邮箱'] && '辅助邮箱已存',
      parsed.fields && parsed.fields['2FA 密钥'] && '2FA 已加密',
      parsed.fields && parsed.fields['备用码'] && '备用码已加密',
      parsed.url && '网址已存',
    ].filter(Boolean)
    return '已进保险库:' + parsed.title + (bits.length ? '(' + bits.join(' · ') + ')' : '')
  }
  if (parsed.kind === 'link') {
    return '已收进网页:' + parsed.title + ' · ' + parsed.url + (parsed.group ? '(分类:' + parsed.group + ')' : '')
      + (parsed.note ? ' · 备注:' + String(parsed.note).slice(0, 24) : '')
      + (parsed.extra ? ';另外 ' + parsed.extra + ' 个网址没存,要的话单独再说一次' : '')
  }
  if (parsed.kind === 'reminder' && parsed.yearly) {
    const when = parsed.lunar
      ? '农历' + parsed.lunar.month + '月' + parsed.lunar.day + '日'
      : (parsed.annual || '')
    return '已排成每年提醒:' + parsed.title + ' · ' + when
  }
  if (parsed.kind === 'reminder' && parsed.monthly) {
    return '已排成每月提醒:' + parsed.title + ' · 每月 ' + parsed.monthly + ' 号 ' + parsed.time
      + (parsed.dateGuessed ? '(没说几点,先按 ' + parsed.time + ')' : '')
  }
  if (parsed.kind === 'reminder') {
    const when = parsed.date
      ? parsed.date
      : parsed.weekdays.length
        ? '周' + parsed.weekdays.map((d) => WEEK_CHARS[d]).join('、周')
        : '每天'
    // 只说了哪天、没说几点:得让人知道 9 点是我替你补的,不然到点没反应会以为没存上
    const tail = parsed.dateGuessed ? ' · 没说几点,先按 ' + parsed.time : ' ' + parsed.time
    return '已排成提醒:' + parsed.title + ' · ' + when + tail
  }
  return '已记成便签'
}
