/**
 * dsh-desk-kit · 跑图提示词工作台域（工作模式）
 *
 * 专为高频 AI 生图/改图工作流设计：
 *   - 标题 + 一句话用途摘要（一眼看清这条提示词是干嘛的）
 *   - 正向提示词（支持 {{变量}} / {{变量:默认值}} 动态槽位）、负向提示词、常用参数备忘
 *   - 分类、适用模型/平台标签、效果参考图缩略图（复用 blobs/ 附件体系）
 *   - 置顶 + 常用度自动浮起（每次一键复制记 uses / lastUsedAt）
 *   - 软删进垃圾箱 / 恢复 / 彻底删除 / 提示词包导出导入
 */
import { uid } from '../store.js'
import { sortByAttention } from '../rank.js'
import { normalizeGroup } from './links.js'

export const MAX_PROMPTS = 2000

export const PROMPT_PRESET_CATEGORIES = [
  '像素化', '海报设计', '角色立绘', '风格转绘', '修图重绘', '画师与画风', '质感与光影', '通用模板',
]

export const PROMPT_PRESET_MODELS = [
  '通用', 'Nano Banana', 'Flux', 'NAI V5', 'Midjourney', 'SDXL', '即梦 / Seedream', 'GPT-Image',
]

const VAR_RE = /\{\{\s*([^{}:：\n]{1,32}?)(?:\s*[:：]\s*([^{}\n]{0,120}))?\s*\}\}/g

/** 从模板里提取动态变量槽位：{{主体}} 或 {{主体:一只橘猫}}（去重保序）。 */
export function extractPromptVars(text) {
  const raw = String(text || '')
  const seen = new Set()
  const out = []
  let m
  VAR_RE.lastIndex = 0
  while ((m = VAR_RE.exec(raw)) !== null) {
    const name = String(m[1] || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push({ name, defaultValue: String(m[2] || '').trim() })
  }
  return out
}

/** 按用户临时填入的变量值拼装最终可复制提示词（不改动原模板）。 */
export function renderPromptTemplate(text, values = {}) {
  const raw = String(text || '')
  const map = values && typeof values === 'object' ? values : {}
  return raw.replace(VAR_RE, (full, rawName, rawDef) => {
    const name = String(rawName || '').trim()
    const v = map[name]
    if (v !== undefined && String(v).trim() !== '') return String(v).trim()
    const def = String(rawDef || '').trim()
    if (def) return def
    return full
  })
}

/** 未手填分类时，按标题/摘要/正文/标签自动推断跑图分类。 */
export function inferPromptCategory(title = '', summary = '', prompt = '', tags = []) {
  const all = [title, summary, prompt, ...(Array.isArray(tags) ? tags : [])].join(' ').toLowerCase()
  if (/像素|pixel\s*art|sprite|16-bit|8-bit|点阵|低分辨率像素/.test(all)) return '像素化'
  if (/海报|poster|排版|typography|字体设计|封面|banner|kv|宣传|平面设计|展板/.test(all)) return '海报设计'
  if (/立绘|角色|人设|character\s*sheet|三视图|portrait|oc|全身像|半身像|人物/.test(all)) return '角色立绘'
  if (/重绘|修图|高清|放大|upscale|inpaint|去水印|去背景|抠图|换装|局部修改|修复/.test(all)) return '修图重绘'
  if (/转绘|风格化|style\s*transfer|赛博|水彩|油画|厚涂|日系|二次元|国风|胶片|粘土|3d\s*盲盒/.test(all)) return '风格转绘'
  if (/画师|artist:|画风串|::|masterpiece|nai/.test(all)) return '画师与画风'
  if (/光影|质感|布光|lighting|cinematic|明暗|体积光|镜头|构图|景深/.test(all)) return '质感与光影'
  return '通用模板'
}

const PROMPT_CONCEPTS = [
  [/16-?bit|8-?bit|pixel\s*art|像素画|像素化|像素风|像素/, '像素化'],
  [/sprite|游戏素材|精灵图/, '游戏精灵'],
  [/swiss\s*grid|网格排版|版式/, '网格排版'],
  [/editorial|杂志风|画报/, '画报风'],
  [/poster|海报/, '海报设计'],
  [/typography|字体设计|主标题/, '字体排版'],
  [/character\s*sheet|三视图|设定集/, '角色三视图'],
  [/portrait|立绘|人像|肖像/, '角色立绘'],
  [/cyberpunk|赛博朋克|赛博/, '赛博朋克'],
  [/watercolor|水彩/, '水彩风'],
  [/oil\s*painting|油画|厚涂/, '油画厚涂'],
  [/ink\s*wash|国风|水墨|古风/, '国风水墨'],
  [/anime|二次元|日系插画|动漫/, '二次元插画'],
  [/film\s*grain|胶片|复古电影|cinematic|电影感/, '电影质感'],
  [/clay|粘土|盲盒|chibi|q版/, '3D 粘土风'],
  [/isometric|等距|微缩箱庭|微缩/, '微缩等距'],
  [/minimalist|极简|留白|negative\s*space/, '极简留白'],
  [/icon|图标|app\s*icon|logo/, '图标设计'],
  [/product|产品摄影|静物|商业摄影/, '产品摄影'],
  [/restoration|upscale|detail\s*enhancement|高清|重绘|修复|放大/, '高清重绘'],
  [/remove\s*background|抠图|去背景|白底/, '纯底抠图'],
  [/natural\s*light|window\s*light|自然光|体积光|明暗对照|光影/, '自然光影'],
  [/artist:|画师串/, '画师画风串'],
]

const PROMPT_EN_STOP = new Set([
  'the', 'and', 'for', 'with', 'into', 'from', 'that', 'this', 'your', 'our', 'are', 'was', 'were', 'has', 'have',
  'convert', 'create', 'generate', 'make', 'draw', 'render', 'design', 'image', 'photo', 'picture', 'style', 'art',
  'masterpiece', 'best', 'quality', 'highres', 'ultra', 'detailed', 'highly', 'amazing', 'very', 'aesthetic',
  '8k', '4k', 'uhd', 'hdr', 'raw', 'sharp', 'focus', 'clean', 'nice', 'good', 'great', 'beautiful', 'featuring',
  'subject', 'original', 'keeping', 'preserve', 'preserving', 'strictly', 'authentic', 'crisp', 'subtle', 'fine',
])

const PROMPT_ZH_LEAD_RE = /^(?:请|帮我|麻烦|给我|把|将|把这张图|把图片|把画面|将图片|将画面|生成|绘制|画一张|画一个|做一张|做一个|设计一张|设计一个|转换为?|变成|转为)+/

/** 从用户粘贴的提示词正文里智能提取关键词，生成简洁直观的默认标题（留空标题时自动启用）。 */
export function inferPromptTitle(prompt = '', category = '', summary = '') {
  const raw = String(prompt || '').trim()
  const sum = String(summary || '').trim()
  if (sum) {
    const cleanSum = sum.replace(PROMPT_ZH_LEAD_RE, '').replace(/[，。；,.;:：!！?？].*$/, '').trim()
    if (cleanSum.length >= 2 && cleanSum.length <= 22) return cleanSum
  }
  if (!raw) return category || '未命名提示词'

  const cleaned = raw
    .replace(/\{\{[^{}]*\}\}/g, ' ')
    .replace(/\b\d+(?:\.\d+)?::/g, ' ')
    .replace(/::/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const concepts = []
  for (const [re, label] of PROMPT_CONCEPTS) {
    if (re.test(cleaned) && !concepts.includes(label)) {
      concepts.push(label)
      if (concepts.length >= 2) break
    }
  }
  if (concepts.length >= 2) return concepts.join(' · ')

  const zhChunks = cleaned
    .split(/[\r\n，。；、,.;|]+/)
    .map((s) => s.trim().replace(PROMPT_ZH_LEAD_RE, '').replace(/^(?:的|一种|一个|一张|标准)+/, '').trim())
    .filter((s) => /[\u4e00-\u9fa5]{2,}/.test(s) && !/^(?:高质量|超高清|大师级|杰作|细节丰富|高分辨率)$/.test(s))
  if (zhChunks.length) {
    const lead = zhChunks[0].slice(0, 14).trim()
    if (concepts.length === 1 && !lead.includes(concepts[0])) {
      return (concepts[0] + ' · ' + lead).slice(0, 24)
    }
    return lead
  }

  const enWords = []
  for (const w of cleaned.toLowerCase().replace(/[^a-z0-9\-\s]/g, ' ').split(/\s+/)) {
    if (!w || w.length < 3 || /^\d+$/.test(w) || PROMPT_EN_STOP.has(w)) continue
    if (!enWords.includes(w)) {
      enWords.push(w)
      if (enWords.length >= 3) break
    }
  }
  const enPhrase = enWords.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  if (concepts.length === 1) {
    return enPhrase ? (concepts[0] + ' · ' + enPhrase).slice(0, 26) : concepts[0]
  }
  if (enPhrase) {
    const cat = category || inferPromptCategory('', '', raw, [])
    return (cat && cat !== '通用模板' ? cat + ' · ' + enPhrase : enPhrase).slice(0, 26)
  }
  return cleaned.slice(0, 18) || category || '未命名提示词'
}

/** 留空用途摘要时，从正文里提取一句一眼能看懂的短摘要。 */
export function inferPromptSummary(prompt = '', category = '') {
  const raw = String(prompt || '').trim()
  if (!raw) return ''
  const vars = extractPromptVars(raw)
  const firstLine = raw.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || raw
  const compact = firstLine.replace(/\s+/g, ' ').slice(0, 68)
  const varHint = vars.length ? '含变量 ' + vars.map((v) => v.name).join('/') + ' · ' : ''
  return (varHint + compact + (firstLine.length > 68 ? '…' : '')).slice(0, 110)
}

/** 新用户空白工作台可选安装的高质量示范预设（不会自动写入，必须手动点击安装）。 */
export const STARTER_PROMPTS = [
  {
    title: '标准像素化转换',
    summary: '将任意主体转为干净精准的 16-bit 标准像素风，无糊边抗锯齿',
    category: '像素化',
    model: '通用',
    prompt: 'Convert {{主体:the subject}} into authentic crisp 16-bit pixel art, strict uniform pixel grid, clean hard edges with zero anti-aliasing or blur, limited cohesive retro color palette (16-24 colors), readable silhouette, clear pixel clusters, game-ready sprite aesthetic, centered composition on clean solid background.',
    negative: 'blurry, soft gradients, anti-aliasing, mixels, inconsistent pixel size, photorealistic noise, muddy colors, text, watermark',
    params: '1:1 · 无模糊硬像素网格 · 适合图标/游戏素材/头像',
    tags: ['像素', 'pixel', '16bit', '转绘'],
  },
  {
    title: '商业级标准海报设计',
    summary: '瑞士网格排版 + 强视觉主体 + 留白呼吸感，适合活动/产品主视觉',
    category: '海报设计',
    model: '通用',
    prompt: 'Editorial graphic design poster for {{主题:modern design exhibition}}, featuring {{视觉主体:minimalist geometric sculpture}} as the bold focal point, disciplined Swiss grid layout with generous negative space, crisp typographic hierarchy with clean headline "{{主标题:FORM & LIGHT}}" and subtle subtitle, restrained two-tone color palette with one sharp accent color, subtle archival paper grain, museum-grade print finish.',
    negative: 'cluttered layout, cheap clipart, distorted text, garbled letters, neon rainbow gradients, low contrast, amateur template look',
    params: '2:3 或 3:4 竖版 · 留白优先 · 主标题建议简短英文或少量汉字',
    tags: ['海报', 'poster', '排版', '平面'],
  },
  {
    title: '电影感角色立绘',
    summary: '去塑料感的自然布光与材质细节，突出人物情绪与镜头叙事',
    category: '角色立绘',
    model: 'Flux',
    prompt: 'Cinematic medium portrait of {{角色描述:a young woman in a tailored dark wool coat standing near a rain-streaked window}}, natural directional window light with gentle shadow falloff, subtle skin texture and stray hair strands, tactile fabric weave, muted desaturated environment with one warm color accent, 50mm lens shallow depth of field, candid unposed gaze, understated film grain.',
    negative: 'plastic skin, overly airbrushed, HDR glow, stiff studio smile, symmetrical AI face, oversaturated neon, extra fingers, bad anatomy',
    params: '3:4 竖版 · 50mm 镜头感 · 低饱和克制配色',
    tags: ['立绘', '电影感', '人像', '质感'],
  },
  {
    title: '画面高清细节重绘',
    summary: '保留原构图与主体一致性，重构纹理锐度、材质与自然光影层次',
    category: '修图重绘',
    model: '通用',
    prompt: 'High-fidelity restoration and detail enhancement of {{画面主体:the original image}}, strictly preserving original composition, pose, colors and identity while refining fine micro-textures, crisp edges, realistic material sheen, balanced natural lighting and clean tonal separation, no artificial over-sharpening halos.',
    negative: 'altered face, changed composition, over-sharpened halos, plastic smoothing, jpeg artifacts, color shift, added objects',
    params: '图生图 Denoise 0.25~0.40 · 保构图提质感',
    tags: ['修图', '重绘', '高清', 'upscale'],
  },
]

function normTags(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t || '').trim().slice(0, 24)).filter(Boolean))].slice(0, 12)
  }
  return [...new Set(String(raw || '').split(/[\s,，、]+/).map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 12)
}

export const prompts = {
  /** 新建一条跑图提示词预设（只需粘贴正文即可，标题/摘要/分类均可留空自动智能提炼）。 */
  addPrompt(input = {}) {
    const prompt = String(input.prompt || '').trim().slice(0, 12000)
    if (!prompt) throw new Error('先粘贴或输入提示词内容')
    if (!Array.isArray(this.data.prompts)) this.data.prompts = []
    const active = this.data.prompts.filter((p) => !((p.deletedAt || 0) > 0)).length
    if (active >= MAX_PROMPTS) throw new Error('提示词已到上限 ' + MAX_PROMPTS + ' 条,先清理一些再加')

    const negative = String(input.negative || '').trim().slice(0, 6000)
    const params = String(input.params || '').trim().slice(0, 400)
    const model = String(input.model || '').trim().slice(0, 40)
    const tags = normTags(input.tags)
    const rawTitle = String(input.title || '').trim().slice(0, 80)
    const rawSummary = String(input.summary || '').trim().slice(0, 200)
    const rawCat = normalizeGroup(input.category)
    const category = rawCat || normalizeGroup(inferPromptCategory(rawTitle, rawSummary, prompt, tags))
    const title = rawTitle || inferPromptTitle(prompt, category, rawSummary).slice(0, 80)
    const summary = rawSummary || inferPromptSummary(prompt, category).slice(0, 200)
    const fileIds = this.pickFileIds(input.files)
    const now = Date.now()
    const item = {
      id: uid('p-'),
      title,
      summary,
      category,
      model,
      prompt,
      negative,
      params,
      tags,
      files: fileIds,
      pinned: !!input.pinned,
      uses: Math.max(0, Number(input.uses) || 0),
      lastUsedAt: Number(input.lastUsedAt) || 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: 0,
    }
    this.data.prompts.unshift(item)
    if (fileIds.length) this.attachFiles('prompt', item.id, fileIds)
    else this.save()
    return item
  },

  /** 编辑提示词预设（含效果参考图的增删与孤儿清理；清空标题时自动重新提炼关键词）。 */
  updatePrompt(id, patch = {}) {
    if (!Array.isArray(this.data.prompts)) this.data.prompts = []
    const x = this.data.prompts.find((p) => p.id === id)
    if (!x) throw new Error('找不到提示词 ' + id)
    if (typeof patch.prompt === 'string') {
      const next = patch.prompt.trim().slice(0, 12000)
      if (!next) throw new Error('正向提示词不能为空')
      x.prompt = next
    }
    if (typeof patch.summary === 'string') x.summary = patch.summary.trim().slice(0, 200)
    if (typeof patch.negative === 'string') x.negative = patch.negative.trim().slice(0, 6000)
    if (typeof patch.params === 'string') x.params = patch.params.trim().slice(0, 400)
    if (typeof patch.model === 'string') x.model = patch.model.trim().slice(0, 40)
    if (patch.category !== undefined) x.category = normalizeGroup(patch.category)
    if (patch.tags !== undefined) x.tags = normTags(patch.tags)
    if (typeof patch.pinned === 'boolean') x.pinned = patch.pinned
    if (typeof patch.title === 'string') {
      const next = patch.title.trim().slice(0, 80)
      x.title = next || inferPromptTitle(x.prompt, x.category, x.summary).slice(0, 80)
    }

    const removed = Array.isArray(patch.removeFiles) ? patch.removeFiles.map(String).filter(Boolean) : []
    if (Array.isArray(patch.files)) {
      const nextFiles = this.pickFileIds(patch.files).filter((fid) => !removed.includes(fid))
      x.files = nextFiles
      if (nextFiles.length) this.attachFiles('prompt', x.id, nextFiles)
    } else if (removed.length) {
      x.files = (x.files || []).filter((fid) => !removed.includes(fid))
    }
    if (removed.length) this.dropFiles(removed)

    x.updatedAt = Date.now()
    this.save()
    return x
  },

  /** 记录一次使用（一键复制时调用）：推高常用度排序。 */
  usePrompt(id) {
    if (!Array.isArray(this.data.prompts)) return null
    const x = this.data.prompts.find((p) => p.id === id)
    if (!x) return null
    const now = Date.now()
    x.uses = (Number(x.uses) || 0) + 1
    x.lastUsedAt = now
    this.save()
    return x
  },

  deletePrompt(id) {
    if (!Array.isArray(this.data.prompts)) throw new Error('找不到提示词 ' + id)
    const x = this.data.prompts.find((p) => p.id === id)
    if (!x) throw new Error('找不到提示词 ' + id)
    x.deletedAt = Date.now()
    x.updatedAt = Date.now()
    this.save()
    return { deleted: id, trashed: true }
  },

  restorePrompt(id) {
    if (!Array.isArray(this.data.prompts)) throw new Error('找不到提示词 ' + id)
    const x = this.data.prompts.find((p) => p.id === id)
    if (!x) throw new Error('找不到提示词 ' + id)
    x.deletedAt = 0
    x.updatedAt = Date.now()
    this.save()
    return x
  },

  purgePrompt(id) {
    if (!Array.isArray(this.data.prompts)) throw new Error('找不到提示词 ' + id)
    const x = this.data.prompts.find((p) => p.id === id)
    if (!x) throw new Error('找不到提示词 ' + id)
    this.data.prompts = this.data.prompts.filter((p) => p.id !== id)
    if (x.files && x.files.length) this.dropFiles(x.files)
    this.save()
    return { purged: id }
  },

  /** 活跃提示词：置顶优先 -> 常用度（复制次数 + 最近使用）-> 新建优先。 */
  listPrompts(view = 'all') {
    const list = Array.isArray(this.data.prompts) ? this.data.prompts : []
    if (view === 'trash') {
      return list.filter((p) => (p.deletedAt || 0) > 0).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
    }
    const active = list.filter((p) => !((p.deletedAt || 0) > 0))
    return sortByAttention(
      active.map((p) => ({
        ...p,
        hits: Number(p.uses) || 0,
        lastOpenedAt: Number(p.lastUsedAt) || 0,
      })),
      Date.now(),
    ).map(({ hits: _h, lastOpenedAt: _l, ...rest }) => rest)
  },

  promptCategories() {
    const list = Array.isArray(this.data.prompts) ? this.data.prompts : []
    const counts = new Map()
    let ungrouped = 0
    for (const p of list) {
      if ((p.deletedAt || 0) > 0) continue
      const c = String(p.category || '').trim()
      if (!c) { ungrouped++; continue }
      counts.set(c, (counts.get(c) || 0) + 1)
    }
    const categories = [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
    return { categories, ungrouped }
  },

  promptCounts() {
    const list = Array.isArray(this.data.prompts) ? this.data.prompts : []
    const trash = list.filter((p) => (p.deletedAt || 0) > 0).length
    return { active: list.length - trash, trash }
  },

  /** 一键安装 4 条精选跑图示范模板（按标题幂等去重）。 */
  seedStarterPrompts() {
    if (!Array.isArray(this.data.prompts)) this.data.prompts = []
    const existing = new Set(
      this.data.prompts.filter((p) => !((p.deletedAt || 0) > 0)).map((p) => String(p.title || '').trim()),
    )
    let added = 0
    for (const tpl of STARTER_PROMPTS) {
      if (existing.has(tpl.title)) continue
      this.addPrompt(tpl)
      existing.add(tpl.title)
      added++
    }
    return { added, total: this.promptCounts().active }
  },

  /** 导出纯提示词包（方便分享或备份整套跑图预设）。 */
  exportPromptPack() {
    const items = this.listPrompts('all').map((p) => ({
      title: p.title,
      summary: p.summary,
      category: p.category,
      model: p.model,
      prompt: p.prompt,
      negative: p.negative,
      params: p.params,
      tags: p.tags || [],
      pinned: !!p.pinned,
    }))
    return {
      kind: 'dsh-desk-kit-prompts',
      version: 1,
      exportedAt: Date.now(),
      prompts: items,
    }
  },

  /** 导入提示词包（按「标题 + 正向词」去重，不覆盖已有自定义项）。 */
  importPromptPack(pack) {
    const rawList = Array.isArray(pack)
      ? pack
      : (pack && Array.isArray(pack.prompts) ? pack.prompts : null)
    if (!rawList) throw new Error('不是有效的提示词包 JSON(缺少 prompts 数组)')
    if (!Array.isArray(this.data.prompts)) this.data.prompts = []
    const sig = new Set(
      this.data.prompts
        .filter((p) => !((p.deletedAt || 0) > 0))
        .map((p) => String(p.title || '').trim() + '\u0000' + String(p.prompt || '').trim()),
    )
    let added = 0
    let skipped = 0
    for (const raw of rawList) {
      if (!raw || typeof raw !== 'object') { skipped++; continue }
      const title = String(raw.title || '').trim()
      const prompt = String(raw.prompt || '').trim()
      if (!title || !prompt) { skipped++; continue }
      const key = title + '\u0000' + prompt
      if (sig.has(key)) { skipped++; continue }
      this.addPrompt({
        title,
        summary: raw.summary,
        category: raw.category,
        model: raw.model,
        prompt,
        negative: raw.negative,
        params: raw.params,
        tags: raw.tags,
        pinned: !!raw.pinned,
      })
      sig.add(key)
      added++
    }
    return { added, skipped, total: this.promptCounts().active }
  },
}
