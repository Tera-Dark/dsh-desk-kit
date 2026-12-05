import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCapture, parseClock, parseWhen, cleanTitle, describeCapture, parseLeadMin } from './capture.js'

const now = new Date(2026, 10, 14, 13, 0, 0) // 2026-11-14 周六 13:00

test('时间解析', () => {
  assert.deepEqual(parseClock('10点'), { h: 10, m: 0 })
  assert.deepEqual(parseClock('晚上9点'), { h: 21, m: 0 })
  assert.deepEqual(parseClock('下午3点半'), { h: 15, m: 30 })
  assert.deepEqual(parseClock('8:05'), { h: 8, m: 5 })
  assert.deepEqual(parseClock('中午12点'), { h: 12, m: 0 })
  assert.deepEqual(parseClock('十点'), { h: 10, m: 0 })
  assert.equal(parseClock('随便聊聊'), null)
})

test('日期与重复', () => {
  assert.equal(parseWhen('明天10点', now).date, '2026-11-15')
  assert.equal(parseWhen('后天', now).date, '2026-11-16')
  assert.equal(parseWhen('今天', now).date, '2026-11-14')
  assert.deepEqual(parseWhen('周一到周五', now).weekdays, [1, 2, 3, 4, 5])
  assert.deepEqual(parseWhen('周三', now).weekdays, [3])
  assert.deepEqual(parseWhen('每天', now).weekdays, [])
  assert.equal(parseWhen('每天', now).repeat, true)
})

test('标题清洗', () => {
  assert.equal(cleanTitle('提醒我交电费'), '交电费')
  assert.equal(cleanTitle('记得吃药'), '吃药')
  assert.equal(cleanTitle('帮我记一下 周末去修耳机'), '周末去修耳机')
})

test('分类:提醒', () => {
  const a = parseCapture('明天10点提醒我交电费', now)
  assert.equal(a.kind, 'reminder')
  assert.equal(a.time, '10:00')
  assert.equal(a.date, '2026-11-15')
  assert.equal(a.title, '交电费')
  const b = parseCapture('每天晚上9点提醒我每日打卡', now)
  assert.equal(b.kind, 'reminder')
  assert.equal(b.time, '21:00')
  assert.deepEqual(b.weekdays, [])
  assert.ok(b.title.includes('打卡'))
  const c = parseCapture('周一到周五 8点半 打卡', now)
  assert.equal(c.kind, 'reminder')
  assert.equal(c.time, '08:30')
  assert.deepEqual(c.weekdays, [1, 2, 3, 4, 5])
})

test('「帮我记一下 + 钟点」是提醒,标题只要事项,默认到点', () => {
  const r = parseCapture('帮我记一下，明天下午四点喂猫粮。', now)
  assert.equal(r.kind, 'reminder')
  assert.equal(r.title, '喂猫粮', '标题不能是「提醒」或带口语前缀')
  assert.equal(r.date, '2026-11-15')
  assert.equal(r.time, '16:00')
  assert.equal(r.leadMin, 0, '没说提前就是到点')
  assert.equal(r.note, '', '没有补充信息就不要把标题再抄进备注')
  const early = parseCapture('提前半小时提醒我明天下午四点喂猫粮', now)
  assert.equal(early.title, '喂猫粮')
  assert.equal(early.leadMin, 30, '只有明说「提前半小时」才提前')
  assert.equal(parseLeadMin('提前 1 小时'), 60)
  assert.equal(parseLeadMin('提前十五分钟'), 15)
  assert.equal(parseLeadMin('明天下午四点'), 0)
})

test('分类:便签', () => {
  const a = parseCapture('记一下 周末去修耳机', now)
  assert.equal(a.kind, 'note')
  assert.equal(a.text, '周末去修耳机', '正文去掉「记一下」这类前缀')
  assert.equal(a.raw, '记一下 周末去修耳机', '原话留在 raw 里')
  assert.equal(parseCapture('今天好累', now).kind, 'note')
  assert.equal(parseCapture('提醒我下周弄这个', now).missingTime, true)
})

test('分类:保险库', () => {
  const a = parseCapture('把某示例站点账号 demo_user 密码 abc123 存起来', now)
  assert.equal(a.kind, 'secret')
  assert.equal(a.username, 'demo_user')
  assert.equal(a.password, 'abc123')
  assert.ok(a.title.includes('某示例站点'))
  const b = parseCapture('密码 = p@ss word 记一下', now)
  assert.equal(b.kind, 'secret')
  assert.equal(b.password, 'p@ss')
})

test('回执文案', () => {
  assert.ok(describeCapture(parseCapture('明天10点提醒我交电费', now)).includes('提醒'))
  assert.ok(describeCapture(parseCapture('随便记一句', now)).includes('便签'))
  assert.ok(describeCapture(parseCapture('账号 a 密码 b', now)).includes('保险库'))
})

test('多站点批量打卡:拆成多条提醒而不是塞便签', () => {
  const txt = [
    'https://www.example.com/',
    'https://api.example.org/dashboard',
    'https://checkin.example.net/console',
    'https://up.example.io/',
    'https://new.example.dev/profile',
    '这些站每天都要签到',
  ].join('\n')
  const r = parseCapture(txt)
  assert.equal(r.kind, 'multi', '应识别成多站点')
  assert.equal(r.sites.length, 5, '5 个站点')
  assert.equal(r.sites[0].url, 'https://www.example.com/')
  assert.ok(r.sites[0].title.includes('打卡'), '标题要带打卡')
  // 单个网址 + 签到 不该走 multi(那不是批量)
  const one = parseCapture('每天9点提醒我去 https://a.com/ 签到')
  assert.notEqual(one.kind, 'multi')
  // 多个网址但没提签到 → 仍是便签
  const two = parseCapture('https://a.com https://b.com 这两个先记着')
  assert.equal(two.kind, 'note')
})

test('分类:网页收藏(带网址 + 收藏/网页这类词)', () => {
  const a = parseCapture('收藏这个网页 https://example.com/docs', now)
  assert.equal(a.kind, 'link')
  assert.equal(a.url, 'https://example.com/docs')
  assert.equal(a.title, 'Example', '没起名就用域名')
  const b = parseCapture('把 https://www.figma.com/files 存成网页,分类:设计', now)
  assert.equal(b.kind, 'link')
  assert.equal(b.group, '设计', '分类要认出来')
  assert.equal(b.title, 'Figma', '分类名不能混进标题')
  const c = parseCapture('收藏 https://github.com/trending 叫 今日热榜', now)
  assert.equal(c.title, '今日热榜')
  // 光贴一个网址 / 带密码的句子,都不该进网页
  assert.equal(parseCapture('https://example.com 这个先记着', now).kind, 'note')
  // 「密码是 abc」以前因为「是」没被当成分隔符,凭据会掉成便签 —— 现在要认出来
  const d = parseCapture('记一下 example.com 的登录密码是 abc', now)
  assert.equal(d.kind, 'secret')
  assert.equal(d.password, 'abc')
})

test('分类:说「这站不错,能干什么」是网页,不是保险库', () => {
  const a = parseCapture('https://example.com 这个网站不错，可以用来查资料、看论文', now)
  assert.equal(a.kind, 'link', '带网址的介绍不该进保险库')
  assert.equal(a.url, 'https://example.com')
  assert.equal(a.title, 'Example', '名字用域名,别把整句当标题')
  assert.match(a.note, /查资料/, '用途说明要进备注')

  // 「登录」以前会让整句掉进保险库,哪怕一个凭据都没有
  const b = parseCapture('example.com 登录之后可以看订单', now)
  assert.equal(b.kind, 'link')
  assert.equal(b.url, 'https://example.com', '裸域名要补协议')

  const c = parseCapture('这个站挺好用的 https://tool.example.com 适合做设计', now)
  assert.equal(c.kind, 'link')
  assert.match(c.note, /适合做设计/)
})

test('「每月 15 号」没有钟点也是提醒,不降级成便签', () => {
  const a = parseCapture('每月15号还信用卡', now)
  assert.equal(a.kind, 'reminder', '口头说的「几号」本身就是排期')
  assert.equal(a.monthly, 15)
  assert.equal(a.time, '09:00', '没写几点先按 9 点')
  assert.equal(a.dateGuessed, true, '要如实告诉用户 9 点是替他补的')
  assert.equal(a.title, '还信用卡')
  const b = parseCapture('每月1号交房租', now)
  assert.equal(b.kind, 'reminder')
  assert.equal(b.monthly, 1)
  // 但「上周三看到一只猫」这种过去叙述不能被当成排期
  assert.equal(parseCapture('上周三看到一只猫', now).kind, 'note')
})

test('开头的裸域名也算网页:不用非得写 https://', () => {
  const a = parseCapture('douban.com 豆瓣电影，查影评和放映时间', now)
  assert.equal(a.kind, 'link', '用户写域名就是在说这个站')
  assert.equal(a.url, 'https://douban.com')
  assert.match(a.note, /查影评/, '说明进备注')
  assert.ok(!a.note.includes('douban.com'), '备注里不该再留一遍域名')

  const b = parseCapture('figma.com/files 设计稿都在这', now)
  assert.equal(b.kind, 'link')

  // 文件名不是域名:「IMG_2043.jpg 修图备注」不能变成网页
  const c = parseCapture('IMG_2043.jpg 修图备注', now)
  assert.equal(c.kind, 'note')
  const d = parseCapture('notes.md 记一下 Markdown 语法', now)
  assert.equal(d.kind, 'note')
})

test('保险库:备用码/恢复码单独成字段,不塞进标题', () => {
  const a = parseCapture('GitHub账号 chenmo 密码 Cm@2026 备用码 ABCD-EFGH', now)
  assert.equal(a.kind, 'secret')
  assert.equal(a.username, 'chenmo')
  assert.equal(a.password, 'Cm@2026')
  assert.equal(a.fields['备用码'], 'ABCD-EFGH', '备用码要能单独取出来')
  assert.ok(!a.title.includes('ABCD-EFGH'), '标题里不该出现备用码的值')
  assert.ok(describeCapture(a).includes('备用码已加密'), '回执要说清楚备用码也加密了')

  const b = parseCapture('某站 账号 demo 密码 abc 恢复码 11 22 33', now)
  assert.equal(b.fields['备用码'], '11', '恢复码同样认得')
})

test('保险库:谷歌账号卡密(含中文模板行)能准确拆出邮箱/密码/辅助邮箱/2FA 并归类', () => {
  const raw = '邮箱----，以实际自动发货卡密为准）\nfoo.bar99@gmail.com----StrongPass#123----backup@outlook.com----JBSWY3DPEHPK3PXP'
  const a = parseCapture(raw, now)
  assert.equal(a.kind, 'secret')
  assert.equal(a.username, 'foo.bar99@gmail.com')
  assert.equal(a.password, 'StrongPass#123')
  assert.equal(a.fields['辅助邮箱'], 'backup@outlook.com')
  assert.equal(a.fields['2FA 密钥'], 'JBSWY3DPEHPK3PXP')
  assert.equal(a.collection, '谷歌账号')
  assert.ok(!a.title.includes('以实际自动发货卡密为准'), '模板噪声不进标题')
  assert.ok(!a.title.includes('\n'), '标题保持单行干净')

  // 多行 Key: Value 格式
  const multi = 'Google 主号\n邮箱: alice@gmail.com\n密码: P@ssword99\n辅助邮箱: alice.bak@proton.me\n2FA: ABCD EFGH IJKL MNOP'
  const b = parseCapture(multi, now)
  assert.equal(b.kind, 'secret')
  assert.equal(b.title, 'Google 主号')
  assert.equal(b.username, 'alice@gmail.com')
  assert.equal(b.password, 'P@ssword99')
  assert.equal(b.fields['辅助邮箱'], 'alice.bak@proton.me')
  assert.equal(b.fields['2FA 密钥'], 'ABCD EFGH IJKL MNOP')
  assert.equal(b.collection, '谷歌账号')
})

test('一句话捕获:支持 forceKind 手动覆盖与网页按功能自动分类', () => {
  const forcedNote = parseCapture('https://github.com/stablyai/orca 明天看一下', now, { forceKind: 'note' })
  assert.equal(forcedNote.kind, 'note')

  const gh = parseCapture('https://github.com/stablyai/orca', now)
  assert.equal(gh.kind, 'link')
  assert.equal(gh.title, 'stablyai/orca', 'GitHub 仓库页自动取 owner/repo')
  assert.equal(gh.group, '开发代码')

  const ai = parseCapture('https://ai01.teleapi.top/video AI 视频生成', now)
  assert.equal(ai.kind, 'link')
  assert.equal(ai.group, 'AI 工具')

  const design = parseCapture('https://www.awwwards.com/websites/sites_of_the_month/ 设计灵感', now)
  assert.equal(design.kind, 'link')
  assert.equal(design.group, '设计素材')

  const proxy = parseCapture('https://huarun.win/ 收录翻墙应用', now)
  assert.equal(proxy.kind, 'link')
  assert.equal(proxy.group, '网络工具')
})
