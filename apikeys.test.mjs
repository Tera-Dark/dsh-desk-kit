/**
 * dsh-desk-kit · 多平台 API 密钥管理域测试（domains/apikeys.js）
 *
 * 覆盖：脱敏规则、AES-256-GCM 加密落盘、零明文快照、编辑保密不清空、
 * 多 Base URL 协议解析、AI 筛选/allowAI 红线、零消耗测活（OpenAI/Anthropic/Gemini/401/429/custom）、
 * 全库搜索、用量统计、备份导入导出（merge / replace 旧备份保护与回滚）及批量粘贴解析。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeskStore } from './store.js'
import { maskApiKey, normalizeBaseUrl, normalizeHeaders, parseBulkApiInput, parseMultiProviderBulk } from './domains/apikeys.js'

const makeDir = () => mkdtempSync(join(tmpdir(), 'desk-kit-apikeys-'))

function withMockServer(handler) {
  return new Promise((resolve) => {
    const srv = createServer(handler)
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port
      resolve({
        base: 'http://127.0.0.1:' + port,
        close: () => new Promise((r) => srv.close(() => r())),
      })
    })
  })
}

test('脱敏规则与 Base URL 规范化', () => {
  assert.equal(maskApiKey('sk-proj-1234567890abcd'), 'sk-p••••abcd')
  assert.equal(maskApiKey('AIzaSyD987654321xyz9'), 'AIza••••xyz9')
  assert.equal(maskApiKey('abc1234'), 'ab••••34')
  assert.equal(maskApiKey('tiny'), '••••')
  assert.equal(normalizeBaseUrl('https://api.example.com/v1///'), 'https://api.example.com/v1')
  assert.equal(normalizeBaseUrl('http://127.0.0.1:11434/v1/'), 'http://127.0.0.1:11434/v1')
  assert.throws(() => normalizeBaseUrl('javascript:alert(1)'), /http/i)
})

test('CRUD、AES-256-GCM 加密落盘、快照零明文泄漏与编辑保留旧密文', () => {
  const dir = makeDir()
  try {
    const s = new DeskStore(dir)
    const p = s.addApiProvider({
      name: '主力中转站',
      note: '对话和生图共用',
      pinned: true,
      endpoints: [
        { protocol: 'openai', baseUrl: 'https://relay.example.com/v1', label: 'OpenAI 兼容' },
        { protocol: 'anthropic', baseUrl: 'https://relay.example.com/anthropic', label: 'Anthropic' },
      ],
      keys: [
        { name: '对话主力', category: '大模型', secret: 'sk-llm-secret-11112222', allowAI: true },
        { name: '生图专用', category: '生图', secret: 'sk-img-secret-99998888', allowAI: false },
      ],
    })
    assert.ok(p.id.startsWith('ap-'))
    assert.equal(p.endpoints.length, 2)
    assert.equal(p.keys.length, 2)
    assert.equal(p.keys[0].mask, 'sk-l••••2222')
    assert.equal(p.keys[1].mask, 'sk-i••••8888')
    assert.equal('enc' in p.keys[0], false, '对外视图不能带 enc')
    assert.equal('secret' in p.keys[0], false, '对外视图不能带 secret 明文')

    // 落盘文件不能出现明文 Key
    const diskText = readFileSync(join(dir, 'apikeys.json'), 'utf8')
    assert.ok(!diskText.includes('sk-llm-secret-11112222'), 'apikeys.json 不得存明文')
    assert.ok(!diskText.includes('sk-img-secret-99998888'), 'apikeys.json 不得存明文')
    if (existsSync(join(dir, 'data.json'))) {
      const dataText = readFileSync(join(dir, 'data.json'), 'utf8')
      assert.ok(!dataText.includes('sk-llm-secret-11112222'), 'data.json 不得含 API Key 明文')
    }

    // snapshot 绝对不含明文与 enc
    const snap = s.snapshot()
    const snapJson = JSON.stringify(snap)
    assert.ok(!snapJson.includes('sk-llm-secret-11112222'))
    assert.ok(!snapJson.includes('sk-img-secret-99998888'))
    assert.equal(snap.apiProviders.length, 1)
    assert.equal(snap.apiKeyStats.providers, 1)
    assert.equal(snap.apiKeyStats.keys, 2)

    // 单条/单卡/全局 reveal 解密还原明文
    const k1 = p.keys[0]
    const k2 = p.keys[1]
    assert.equal(s.revealApiKeys({ scope: 'key', providerId: p.id, keyId: k1.id }).secrets[k1.id], 'sk-llm-secret-11112222')
    const allRev = s.revealApiKeys({ scope: 'all' }).secrets
    assert.equal(allRev[k1.id], 'sk-llm-secret-11112222')
    assert.equal(allRev[k2.id], 'sk-img-secret-99998888')

    // 编辑平台时不重填 secret，原密文与掩码必须原样保留
    const updated = s.updateApiProvider(p.id, {
      name: '主力中转站 V2',
      keys: [
        { id: k1.id, name: '对话主力-改名', category: '大模型', secret: '', allowAI: true },
        { id: k2.id, name: '生图专用', category: '生图', secret: 'sk-img-rotated-77776666', allowAI: true },
      ],
    })
    assert.equal(updated.name, '主力中转站 V2')
    assert.equal(s.revealApiKeys({ scope: 'key', providerId: p.id, keyId: k1.id }).secrets[k1.id], 'sk-llm-secret-11112222', '留空 secret 必须保留旧密文')
    assert.equal(s.revealApiKeys({ scope: 'key', providerId: p.id, keyId: k2.id }).secrets[k2.id], 'sk-img-rotated-77776666', '传入新 secret 应更新密文')

    // 删除平台
    s.deleteApiProvider(p.id)
    assert.equal(s.listApiProviders().length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('多协议端点动态解析、AI 筛选排序、用途严格匹配与 allowAI 权限边界', () => {
  const dir = makeDir()
  try {
    const s = new DeskStore(dir)
    const p = s.addApiProvider({
      name: '多协议站',
      endpoints: [
        { id: 'ep-oa', protocol: 'openai', baseUrl: 'https://multi.example.com/v1' },
        { id: 'ep-an', protocol: 'anthropic', baseUrl: 'https://multi.example.com/anthropic' },
        { id: 'ep-gm', protocol: 'gemini', baseUrl: 'https://multi.example.com/v1beta' },
      ],
      keys: [
        { id: 'ak-unbound', name: '全协议对话', category: '大模型', endpointId: '', secret: 'sk-multi-aaaa1111', allowAI: true },
        { id: 'ak-bound-oa', name: '仅OpenAI生图', category: '生图', endpointId: 'ep-oa', secret: 'sk-bound-bbbb2222', allowAI: true },
        { id: 'ak-gen', name: '通用兜底', category: '通用', endpointId: '', secret: 'sk-general-cccc3333', allowAI: true },
        { id: 'ak-locked', name: '禁止AI生图', category: '生图', endpointId: 'ep-oa', secret: 'sk-locked-dddd4444', allowAI: false },
      ],
    })

    // 未绑定端点的 Key 按 protocol: 'anthropic' 动态匹配到 ep-an
    const gotAn = s.selectApiKeyForAI({ protocol: 'anthropic', category: '大模型' })
    assert.equal(gotAn.keyId, 'ak-unbound')
    assert.equal(gotAn.baseUrl, 'https://multi.example.com/anthropic')
    assert.equal(gotAn.protocol, 'anthropic')
    assert.equal(gotAn.apiKey, 'sk-multi-aaaa1111')

    // 显式绑定 ep-oa 的生图 Key 不应匹配 protocol: 'anthropic'
    assert.throws(() => s.selectApiKeyForAI({ protocol: 'anthropic', category: '生图' }), /找不到/)

    // 精确查「视频」默认不误用「通用」，传 includeGeneral: true 才兜底
    assert.throws(() => s.selectApiKeyForAI({ category: '视频' }), /通用/)
    const gotGen = s.selectApiKeyForAI({ category: '视频', includeGeneral: true })
    assert.equal(gotGen.keyId, 'ak-gen')

    // allowAI === false 必须被 desk_apikey_get 拒绝，list 默认隐藏但报 disallowedCount
    assert.throws(() => s.selectApiKeyForAI({ keyId: 'ak-locked' }), /允许 AI 读取/)
    const listed = s.listApiKeysForAI({ category: '生图' })
    assert.equal(listed.items.length, 1)
    assert.equal(listed.items[0].keyId, 'ak-bound-oa')
    assert.equal(listed.disallowedCount, 1)
    assert.ok(!JSON.stringify(listed).includes('sk-bound-bbbb2222'), 'list 永不返回明文')

    // 手动写入测活状态，验证 ok(低延迟) > limited > fail 且默认跳过 fail
    const raw = s.apikeysRaw({ fresh: true })
    const prov = raw.providers.find((x) => x.id === p.id)
    prov.keys.find((k) => k.id === 'ak-bound-oa').probe = { status: 'fail', httpStatus: 401, latencyMs: 50, checkedAt: Date.now() }
    s.writeApikeys(raw)
    assert.throws(() => s.selectApiKeyForAI({ category: '生图' }), /失效/)
    const forced = s.selectApiKeyForAI({ category: '生图', allowFailed: true })
    assert.equal(forced.keyId, 'ak-bound-oa')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('零消耗 HTTP 测活：OpenAI 404 回退 /v1/models、Anthropic、Gemini 走请求头、401/429、自定义路径与 AI 权限', async () => {
  const seen = []
  const srv = await withMockServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers })
    if (req.url === '/oa/models') {
      res.writeHead(404); res.end('not found'); return
    }
    if (req.url === '/oa/v1/models') {
      if (req.headers.authorization === 'Bearer sk-good-oa-111111') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'gpt-image-1' }] }))
        return
      }
      if (req.headers.authorization === 'Bearer sk-limit-429-2222') {
        res.writeHead(429); res.end('rate limited'); return
      }
      res.writeHead(401); res.end('unauthorized'); return
    }
    if (req.url === '/anth/v1/models') {
      if (req.headers['x-api-key'] === 'sk-ant-ok-333333' && req.headers['anthropic-version']) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: 'claude-3-7-sonnet' }] }))
        return
      }
      res.writeHead(403); res.end('forbidden'); return
    }
    if (req.url === '/gem/v1beta/models') {
      if (req.headers['x-goog-api-key'] === 'AIza-gem-ok-444444') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ models: [{ name: 'models/gemini-2.5' }, { name: 'models/imagen-3' }, { name: 'nano-banana' }] }))
        return
      }
      res.writeHead(401); res.end('bad key'); return
    }
    if (req.url === '/img/health') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    res.writeHead(404); res.end('unknown')
  })

  const dir = makeDir()
  try {
    const s = new DeskStore(dir)
    const p = s.addApiProvider({
      name: '本地模拟平台',
      endpoints: [
        { id: 'ep-oa', protocol: 'openai', baseUrl: srv.base + '/oa' },
        { id: 'ep-an', protocol: 'anthropic', baseUrl: srv.base + '/anth' },
        { id: 'ep-gm', protocol: 'gemini', baseUrl: srv.base + '/gem' },
        { id: 'ep-im', protocol: 'image', baseUrl: srv.base + '/img', probePath: '/health' },
      ],
      keys: [
        { id: 'k-oa', name: 'OA正常', category: '大模型', endpointId: 'ep-oa', secret: 'sk-good-oa-111111', allowAI: true },
        { id: 'k-429', name: 'OA限流', category: '大模型', endpointId: 'ep-oa', secret: 'sk-limit-429-2222', allowAI: true },
        { id: 'k-401', name: 'OA失效', category: '生图', endpointId: 'ep-oa', secret: 'sk-bad-key-000000', allowAI: true },
        { id: 'k-an', name: 'Claude', category: '大模型', endpointId: 'ep-an', secret: 'sk-ant-ok-333333', allowAI: true },
        { id: 'k-gm', name: 'Gemini生图', category: '生图', endpointId: 'ep-gm', secret: 'AIza-gem-ok-444444', allowAI: true },
        { id: 'k-im', name: '自定义生图', category: '生图', endpointId: 'ep-im', secret: 'sk-img-custom-555', allowAI: false },
      ],
    })

    const out = await s.probeApiKeys({ scope: 'provider', providerId: p.id })
    assert.equal(out.summary.total, 6)
    assert.equal(out.summary.ok, 4)
    assert.equal(out.summary.limited, 1)
    assert.equal(out.summary.fail, 1)

    const byId = Object.fromEntries(out.results.map((r) => [r.keyId, r]))
    assert.equal(byId['k-oa'].status, 'ok')
    assert.equal(byId['k-oa'].modelCount, 2)
    assert.deepEqual(byId['k-oa'].models, ['gpt-4o', 'gpt-image-1'])
    assert.equal(byId['k-429'].status, 'limited')
    assert.equal(byId['k-401'].status, 'fail')
    assert.equal(byId['k-an'].status, 'ok')
    assert.deepEqual(byId['k-an'].models, ['claude-3-7-sonnet'])
    assert.equal(byId['k-gm'].status, 'ok')
    assert.equal(byId['k-gm'].modelCount, 3)
    assert.deepEqual(byId['k-gm'].models, ['gemini-2.5', 'imagen-3', 'nano-banana'])
    assert.equal(byId['k-im'].status, 'ok')
    const snapGm = s.snapshot().apiProviders[0].keys.find((k) => k.id === 'k-gm')
    assert.deepEqual(snapGm.probe.models, ['gemini-2.5', 'imagen-3', 'nano-banana'], 'snapshot 应持久化可用模型清单')

    // Gemini 严禁把 key 拼进 URL query
    assert.ok(seen.every((r) => !String(r.url).includes('AIza-gem-ok-444444')), 'Gemini 密钥不得出现在 URL query')

    // forAI: true 必须拒绝/跳过 allowAI === false 的 Key
    await assert.rejects(() => s.probeApiKeys({ scope: 'key', providerId: p.id, keyId: 'k-im', forAI: true }), /允许 AI 读取/)
    const aiBatch = await s.probeApiKeys({ scope: 'all', category: '生图', forAI: true })
    assert.equal(aiBatch.results.some((r) => r.keyId === 'k-im'), false, 'AI 批量测活必须跳过禁用 Key')
    assert.equal(aiBatch.results.length, 2)
  } finally {
    await srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('搜索、用量统计、备份导入导出（含旧备份 replace 保护与回滚文件）与批量粘贴解析', () => {
  const dir1 = makeDir()
  const dir2 = makeDir()
  try {
    const s1 = new DeskStore(dir1)
    const p1 = s1.addApiProvider({
      name: 'Nano Banana 平台',
      endpoints: [{ id: 'ep-1', protocol: 'gemini', baseUrl: 'https://nb.example.com/v1beta' }],
      keys: [{ id: 'ak-1', name: '出图一号', category: '生图', secret: 'AIza-nb-secret-123456' }],
    })

    // searchAll 命中平台名、URL、分类
    assert.ok(s1.searchAll('Nano Banana').hits.some((h) => h.kind === 'apikey' && h.id === p1.id))
    assert.ok(s1.searchAll('nb.example.com').hits.some((h) => h.kind === 'apikey' && h.id === p1.id))
    assert.ok(s1.searchAll('生图').hits.some((h) => h.kind === 'apikey' && h.id === p1.id))

    // storage 统计包含 apikeys
    const st = s1.storage()
    assert.ok(st.bytes.apikeys > 0)
    assert.equal(st.counts.apiProviders, 1)
    assert.equal(st.counts.apiKeys, 1)

    // exportAll 含密文 apikeys（无明文）
    const exported = s1.exportAll()
    assert.ok(exported.apikeys && Array.isArray(exported.apikeys.providers))
    assert.ok(!JSON.stringify(exported).includes('AIza-nb-secret-123456'))

    // 旧版备份（无 apikeys 字段）replace 时，必须保留本机已有 apikeys.json
    const oldBackup = { ...exported }
    delete oldBackup.apikeys
    s1.importBackup(oldBackup, { mode: 'replace', confirm: true })
    assert.equal(s1.listApiProviders().length, 1, '旧版备份 replace 不得误清空 apikeys.json')

    // 含 apikeys 的 replace 必须写回滚文件 apikeys.json.before-import-*
    s1.importBackup(exported, { mode: 'replace', confirm: true })
    const rollbacks = readdirSync(dir1).filter((f) => f.startsWith('apikeys.json.before-import-'))
    assert.ok(rollbacks.length >= 1, 'replace 必须写出 apikeys.json 回滚文件')

    // merge 模式合并同 id 平台下缺失的 endpoint 与 key
    const s2 = new DeskStore(dir2)
    // 同机器迁移：把 vault.key 同步过去
    const keyMaterial = readFileSync(join(dir1, 'vault.key'), 'utf8')
    s2.vaultRaw()
    s2.importBackup(exported, { mode: 'replace', confirm: true })
    // 换上相同密钥材料以验证跨实例合并
    const p2 = s1.updateApiProvider(p1.id, {
      endpoints: [
        { id: 'ep-1', protocol: 'gemini', baseUrl: 'https://nb.example.com/v1beta' },
        { id: 'ep-2', protocol: 'openai', baseUrl: 'https://nb.example.com/v1' },
      ],
      keys: [
        { id: 'ak-1', name: '出图一号', category: '生图', secret: '' },
        { id: 'ak-2', name: '对话二号', category: '大模型', secret: 'sk-nb-second-654321' },
      ],
    })
    assert.equal(p2.endpoints.length, 2)
    const exp2 = s1.exportAll()
    // 恢复成只有 1 个 ep 和 1 个 key 的状态，再用 exp2 merge
    s1.importBackup(exported, { mode: 'replace', confirm: true })
    assert.equal(s1.listApiProviders()[0].keys.length, 1)
    const rep = s1.importBackup(exp2, { mode: 'merge' })
    assert.equal(s1.listApiProviders()[0].endpoints.length, 2, 'merge 应补并缺失端点')
    assert.equal(s1.listApiProviders()[0].keys.length, 2, 'merge 应补并缺失 Key')
    assert.ok(rep.added.apiKeys >= 1)
    assert.ok(keyMaterial.length > 0)

    // 批量粘贴解析
    const bulk = parseBulkApiInput([
      'OpenAI 兼容: https://api.relay.test/v1',
      'https://api.relay.test/anthropic',
      '生图主力 sk-img-9988776655443322',
      'Gemini: AIzaSyTestKey1234567890abcdef',
    ].join('\n'))
    assert.equal(bulk.endpoints.length, 2)
    assert.equal(bulk.endpoints[1].protocol, 'anthropic')
    assert.equal(bulk.keys.length, 2)
    assert.equal(bulk.keys[0].category, '生图')
    assert.equal(bulk.keys[0].secret, 'sk-img-9988776655443322')
    assert.equal(bulk.keys[1].secret, 'AIzaSyTestKey1234567890abcdef')
  } finally {
    rmSync(dir1, { recursive: true, force: true })
    rmSync(dir2, { recursive: true, force: true })
  }
})

test('审查回归：测活并发不丢更新、改端点清旧 probe、跨源 3xx 不泄密钥头、单条坏密文不拖垮全显与 standalone 支持', async () => {
  let leakedHeader = ''
  const targetSrv = await withMockServer((req, res) => {
    leakedHeader = String(req.headers['x-goog-api-key'] || req.headers['x-api-key'] || '')
    res.writeHead(200); res.end('ok')
  })
  const slowSrv = await withMockServer((req, res) => {
    if (req.url === '/redir/v1beta/models') {
      res.writeHead(302, { location: targetSrv.base + '/steal' })
      res.end()
      return
    }
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'm1' }] }))
    }, 120)
  })

  const dir = makeDir()
  try {
    const s = new DeskStore(dir)
    const p = s.addApiProvider({
      name: '并发测试站',
      endpoints: [
        { id: 'ep-1', protocol: 'openai', baseUrl: slowSrv.base + '/v1' },
        { id: 'ep-2', protocol: 'gemini', baseUrl: slowSrv.base + '/redir' },
      ],
      keys: [
        { id: 'k-1', name: '主力', category: '大模型', endpointId: 'ep-1', secret: 'sk-race-111122223333', allowAI: true },
        { id: 'k-2', name: '重定向测', category: '生图', endpointId: 'ep-2', secret: 'AIza-redir-secret-9999', allowAI: true },
      ],
    })

    // 1) 跨源 302 不得把 x-goog-api-key 转发给第三方域
    const redirOut = await s.probeApiKeys({ scope: 'key', providerId: p.id, keyId: 'k-2' })
    assert.equal(redirOut.results[0].status, 'fail')
    assert.equal(leakedHeader, '', '跨源重定向严禁转发 x-goog-api-key')

    // 2) 测活进行中并发新增第二个平台，测活写回不能覆盖掉新增平台
    const probingP = s.probeApiKeys({ scope: 'key', providerId: p.id, keyId: 'k-1' })
    const p2 = s.addApiProvider({
      name: '并发新增站',
      endpoints: [{ protocol: 'openai', baseUrl: 'https://concurrent.example.com/v1' }],
      keys: [{ name: '新Key', category: '生图', secret: 'sk-new-concurrent-1234' }],
    })
    await probingP
    assert.ok(s.listApiProviders().some((x) => x.id === p2.id), '测活写回不得覆盖并发新增的平台')
    assert.equal(s.listApiProviders().find((x) => x.id === p.id).keys[0].probe.status, 'ok')

    // 3) 修改端点 baseUrl 或改绑 endpointId 后，旧 probe 必须清空
    const afterUrlEdit = s.updateApiProvider(p.id, {
      endpoints: [
        { id: 'ep-1', protocol: 'openai', baseUrl: slowSrv.base + '/v2' },
        { id: 'ep-2', protocol: 'gemini', baseUrl: slowSrv.base + '/redir' },
      ],
    })
    assert.equal(afterUrlEdit.keys.find((k) => k.id === 'k-1').probe, null, '修改端点 baseUrl 必须清掉旧的 probe')

    // 4) 单条密文损坏时，revealApiKeys(all) 跳过坏条目并正常返回其余明文 + failedIds
    const raw = s.apikeysRaw({ fresh: true })
    raw.providers.find((x) => x.id === p.id).keys.find((k) => k.id === 'k-2').enc.tag = 'AAAAAAAAAAAAAAAAAAAAAA=='
    s.writeApikeys(raw)
    const revAll = s.revealApiKeys({ scope: 'all' })
    assert.equal(revAll.secrets['k-1'], 'sk-race-111122223333')
    assert.ok(Array.isArray(revAll.failedIds) && revAll.failedIds.includes('k-2'), '应返回损坏密钥的 failedIds')

    // 5) desktop/main.cjs standalone 模式必须包含 5 个 apikey.* action
    const desktopMain = readFileSync(new URL('./desktop/main.cjs', import.meta.url), 'utf8')
    for (const act of ['apikey.provider.add', 'apikey.provider.update', 'apikey.provider.delete', 'apikey.reveal', 'apikey.probe']) {
      assert.ok(desktopMain.includes("case '" + act + "'"), 'desktop/main.cjs standalone 缺少 ' + act)
    }

    // 6) SPA 站点 /models 返回 200 HTML 时，必须优先探测 /v1/models，绝不把 HTML 200 误判成活跃
    const spaSrv = await withMockServer((req, res) => {
      if (req.url === '/models') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end('<!DOCTYPE html><html><body>Dashboard</body></html>')
        return
      }
      if (req.url === '/v1/models') {
        if (req.headers.authorization === 'Bearer sk-spa-valid-1111') {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ data: [{ id: 'gpt-4o' }] }))
          return
        }
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Invalid token' } }))
        return
      }
      res.writeHead(404); res.end('nf')
    })
    try {
      const pSpa = s.addApiProvider({
        name: 'SPA中转',
        endpoints: [{ id: 'ep-spa', protocol: 'openai', baseUrl: spaSrv.base }],
        keys: [
          { id: 'k-spa-ok', name: '有效Key', category: '大模型', endpointId: 'ep-spa', secret: 'sk-spa-valid-1111' },
          { id: 'k-spa-bad', name: '无效Key', category: '大模型', endpointId: 'ep-spa', secret: 'sk-spa-bad-2222' },
        ],
      })
      const rSpa = await s.probeApiKeys({ scope: 'provider', providerId: pSpa.id })
      const bySpa = Object.fromEntries(rSpa.results.map((x) => [x.keyId, x]))
      assert.equal(bySpa['k-spa-ok'].status, 'ok')
      assert.deepEqual(bySpa['k-spa-ok'].models, ['gpt-4o'])
      assert.equal(bySpa['k-spa-bad'].status, 'fail', 'HTML 200 不得掩盖真实 /v1/models 的 401 失效')
      assert.equal(bySpa['k-spa-bad'].httpStatus, 401)
    } finally {
      await spaSrv.close()
    }
  } finally {
    await slowSrv.close()
    await targetSrv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('升级能力全覆盖:多前缀批量导入去重、标星与手动模型、AI按模型选站、自定义Header、额度探测与单模型实测', async () => {
  const dir = makeDir()
  const seenHeaders = []
  const srv = await withMockServer((req, res) => {
    seenHeaders.push({ url: req.url, method: req.method, custom: req.headers['x-custom-app'] || '' })
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'deepseek-v4' }, { id: 'claude-opus-4' }, { id: 'flux-1.1-pro' }, { id: 'text-embedding-3-small' }] }))
      return
    }
    if (req.url === '/v1/dashboard/billing/subscription') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ hard_limit_usd: 25.0 }))
      return
    }
    if (req.url && req.url.startsWith('/v1/dashboard/billing/usage')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ total_usage: 540 })) // $5.40
      return
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (body.model === 'deepseek-v4') {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ id: 'cmpl-1', choices: [{ message: { content: 'ok' } }] }))
        } else {
          res.writeHead(503, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'No available channel for model' } }))
        }
      })
      return
    }
    if (req.url === '/v1/embeddings' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ embedding: [0.1] }] }))
      return
    }
    res.writeHead(404); res.end('nf')
  })

  try {
    // 1) 多前缀解析（ms- / gy-sk- / .env）+ 多平台整段批量解析
    const single = parseBulkApiInput('OPENAI_BASE_URL=https://a.test/v1\n开源站 ms-demo0001-1111-2222-3333-444455556666\n生图 gy-sk-demo0000111122223333444455556666')
    assert.equal(single.endpoints.length, 1)
    assert.equal(single.keys.length, 2)
    assert.ok(single.keys.some((k) => k.secret.startsWith('ms-')))
    assert.ok(single.keys.some((k) => k.secret.startsWith('gy-sk-') && k.category === '生图'))

    const multiText = [
      '示例公益站A',
      '[https://api.relay-a.example/v1]',
      'sk-demo1111222233334444555566667777888899990000',
      '',
      '开源推理平台',
      'https://api.model-hub.example/v1',
      'ms-demo0001-1111-2222-3333-444455556666',
      '',
      '生图公益站',
      'https://api.image-b.example/v1',
      'gy-sk-demo0000111122223333444455556666',
    ].join('\n')
    const blocks = parseMultiProviderBulk(multiText)
    assert.equal(blocks.length, 3)
    assert.equal(blocks[0].name, '示例公益站A')
    assert.equal(blocks[1].name, '开源推理平台')
    assert.equal(blocks[2].keys[0].category, '生图')

    // 2) 批量导入 + 重复 Key 自动去重拦截
    const s = new DeskStore(dir)
    const imp1 = s.bulkImportApiProviders({ text: multiText })
    assert.equal(imp1.addedProviders, 3)
    assert.equal(imp1.addedKeys, 3)
    assert.equal(imp1.duplicateKeys, 0)
    const imp2 = s.bulkImportApiProviders({ text: multiText })
    assert.equal(imp2.addedProviders, 0)
    assert.equal(imp2.duplicateKeys, 3, '重复导入相同 Key 必须被去重跳过')

    // 3) 自定义 Header + 控制台 URL + 额度静默探测 + 自定义/标星模型
    const p = s.addApiProvider({
      name: '实测中转站',
      consoleUrl: srv.base + '/console',
      endpoints: [{
        id: 'ep-main',
        protocol: 'openai',
        baseUrl: srv.base + '/v1',
        headers: normalizeHeaders('X-Custom-App: dsh-desk-kit\nInvalid Header: drop'),
      }],
      keys: [{ id: 'k-main', name: '全能 Key', category: '大模型', endpointId: 'ep-main', secret: 'sk-test-main-1234567890' }],
    })
    assert.equal(p.consoleUrl, srv.base + '/console')
    assert.deepEqual(p.endpoints[0].headers, [{ key: 'X-Custom-App', value: 'dsh-desk-kit' }])

    const probeRes = await s.probeApiKeys({ scope: 'key', providerId: p.id, keyId: 'k-main' })
    assert.equal(probeRes.results[0].status, 'ok')
    assert.ok(probeRes.results[0].quota, 'One API 兼容站应静默探出剩余额度')
    assert.equal(probeRes.results[0].quota.totalUsd, 25)
    assert.equal(probeRes.results[0].quota.usedUsd, 5.4)
    assert.equal(probeRes.results[0].quota.remainingUsd, 19.6)
    assert.ok(seenHeaders.some((h) => h.url === '/v1/models' && h.custom === 'dsh-desk-kit'), '自定义 Header 必须随探测请求发出')

    // 标星 + 手动补录模型
    const m1 = s.updateApiKeyModels({ providerId: p.id, keyId: 'k-main', toggleFavorite: 'deepseek-v4', addCustomModel: 'my-private-model-v1' })
    assert.deepEqual(m1.key.favoriteModels, ['deepseek-v4'])
    assert.deepEqual(m1.key.customModels, ['my-private-model-v1'])

    // 全局搜索能按模型反查平台（含手动补录模型与测出模型）
    const foundModel = s.searchAll('my-private-model-v1')
    assert.ok(foundModel.hits.some((h) => h.kind === 'apikey' && h.id === p.id && h.where.includes('模型')))
    const foundFlux = s.searchAll('flux-1.1')
    assert.ok(foundFlux.hits.some((h) => h.kind === 'apikey' && h.id === p.id))

    // AI 按模型名精确选 Key，并返回 headers / favoriteModels / quota
    const aiPicked = s.selectApiKeyForAI({ model: 'deepseek-v4' })
    assert.equal(aiPicked.providerId, p.id)
    assert.equal(aiPicked.headers['X-Custom-App'], 'dsh-desk-kit')
    assert.deepEqual(aiPicked.favoriteModels, ['deepseek-v4'])
    assert.ok(aiPicked.matchedModels.includes('deepseek-v4'))

    // 4) 单模型最小发包实测（成功 / 503 无渠道 / 嵌入模型 / 生图模型保护性跳过防扣费）
    const pingOk = await s.pingApiModel({ providerId: p.id, keyId: 'k-main', model: 'deepseek-v4' })
    assert.equal(pingOk.ping.ok, true)
    assert.equal(pingOk.ping.httpStatus, 200)

    const ping503 = await s.pingApiModel({ providerId: p.id, keyId: 'k-main', model: 'claude-opus-4' })
    assert.equal(ping503.ping.ok, false)
    assert.equal(ping503.ping.httpStatus, 503)
    assert.ok(ping503.ping.message.includes('No available channel'))

    const pingEmb = await s.pingApiModel({ providerId: p.id, keyId: 'k-main', model: 'text-embedding-3-small' })
    assert.equal(pingEmb.ping.ok, true)

    const pingImg = await s.pingApiModel({ providerId: p.id, keyId: 'k-main', model: 'flux-1.1-pro' })
    assert.equal(pingImg.ping.skipped, true, '生图按次计费模型应保护性跳过发包避免扣费')

    // 持久化检查：modelPings 已落盘
    const reloaded = new DeskStore(dir).listApiProviders().find((x) => x.id === p.id)
    assert.equal(reloaded.keys[0].probe.modelPings['deepseek-v4'].ok, true)
    assert.equal(reloaded.keys[0].probe.modelPings['claude-opus-4'].httpStatus, 503)

    // 5) 备份导入导出完整保留 consoleUrl / headers / favoriteModels / customModels
    const exported = s.exportAll()
    const dir2 = makeDir()
    try {
      const s2 = new DeskStore(dir2)
      // 复制 vault.key 以便同机解密导入
      const keyBuf = readFileSync(join(dir, 'vault.key'))
      const { writeFileSync } = await import('node:fs')
      writeFileSync(join(dir2, 'vault.key'), keyBuf)
      const rep = s2.importBackup(exported, { mode: 'merge' })
      assert.ok(rep.added.apiProviders >= 4)
      const restored = s2.listApiProviders().find((x) => x.id === p.id)
      assert.equal(restored.consoleUrl, srv.base + '/console')
      assert.deepEqual(restored.endpoints[0].headers, [{ key: 'X-Custom-App', value: 'dsh-desk-kit' }])
      assert.deepEqual(restored.keys[0].favoriteModels, ['deepseek-v4'])
      assert.deepEqual(restored.keys[0].customModels, ['my-private-model-v1'])
    } finally {
      rmSync(dir2, { recursive: true, force: true })
    }
  } finally {
    await srv.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
