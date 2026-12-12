// The shipped lib/client.js on the real slot renderer in jsdom.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { act, cordis, dom, loaded, loadBrowserModule, React, renderer } from './harness.mjs'

const h = React.createElement
const w = dom.window
const tick = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
const click = node => act(async () => { node.dispatchEvent(new w.MouseEvent('click', { bubbles: true })) })
const setValue = async (node, value) => {
  const proto = node.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : node.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, value)
  await act(async () => { node.dispatchEvent(new w.Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
}

function observable(initial) {
  let value = initial
  const listeners = new Set()
  return { getSnapshot: () => value, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) }, set: next => { value = next; for (const l of [...listeners]) l() } }
}

const ctx = new cordis.Context()
await ctx.plugin(renderer)
const localeRevision = observable({ revision: 0 })
const dictionaries = {}
const bind = ns => key => dictionaries[ns]?.[key] ?? `${ns}:${key}`
ctx.provide('locale'); ctx.set('locale', { register: (ns, lang, dict) => { if (lang === 'zh') dictionaries[ns] = dict; return () => {} }, bind })
ctx.slots.installLocale({ ...localeRevision, bind })
const currentBinding = observable({ key: 's1', ctx, hooks: {}, keyedHooks: {}, props: { sessionId: 's1' } })
ctx.slots.installScope('session', { current: currentBinding, bindingSource: () => currentBinding,
  renderArea: (value, { empty, children }) => value.key === undefined ? (empty?.() ?? null) : h(React.Fragment, null, children) })
ctx.slots.provideRoot({ hooks: {} })

const value = { profile: 'balanced', tools: { search: true, fetch: true, searchName: 'search', fetchName: 'fetch', guidance: true }, overrides: {}, limits: { maxQueries: 6 },
  routing: { autoRoute: true, defaultSources: ['exa', 'keenable'], rules: [], overlapPenalty: 25, officialDomains: [] }, fetching: { order: ['keenable', 'jina'], allowPrivateNetwork: false, minContentChars: 200, preferRender: [] },
  rerank: { mode: 'rules', provider: 'jina', url: '', apiKey: '', model: '' }, decision: { enabled: false, backend: 'dsh', protocol: 'openai', baseURL: '', provider: '', model: '', reasoning: '', stages: ['rerank'], timeoutMs: 15000, keepThreshold: 0.35, maxCandidates: 30 },
  research: { maxSubagents: 3, maxRounds: 4, maxPages: 30, timeMinutes: 30, maxCalls: 60, modelInvocable: true },
  sources: { exa: { enabled: false, apiKey: 'EXA_API_KEY', priority: 70, baseURL: '', types: [], options: {} }, openai: { apiKey: 'CUSTOM_OPENAI_KEY' } } }
const form = observable({ status: 'ready', value, base: {}, user: {}, revision: 7, writable: true })
const writes = []
form.mutate = async (ops, revision) => { writes.push({ ops, revision }); return true }
ctx.provide('configForms'); ctx.set('configForms', {
  get: entry => { assert.equal(entry, 'multisearch'); return form },
  whileServed: (namespaces, register) => { assert.deepEqual(namespaces, ['multisearch']); return register(new Set(namespaces)) },
})
ctx.provide('remote'); ctx.set('remote', { $mount: async info => { assert.ok(info.methods['multisearch/status']); return () => {} } })

ctx.slots.register({ name: 'root', children: { 'settings.section': { kind: 'list', scope: 'root' }, 'plugins.bundle.config': { kind: 'keyed', scope: 'root' } } },
  ({ renderSlot }) => h('div', null, h('div', { id: 'settings' }, renderSlot('settings.section', { close() {} }))))

loadBrowserModule(fileURLToPath(new URL('../lib/client.js', import.meta.url)))
const client = loaded['@forever-lwy/dsh-multisearch']
assert.deepEqual(client.inject, ['slots', 'locale', 'configForms', 'remote'])
await ctx.plugin(client)
const container = document.getElementById('app')
await act(async () => { ctx.uiRenderer.mount(container) })
await tick()

test('Settings gains a 多源搜索 section rendered by the real renderer', () => {
  assert.equal(dictionaries.dshMultisearch.nav, '多源搜索')
  const page = document.querySelector('#settings .dms-settings')
  assert.ok(page, document.body.innerHTML.slice(0, 400))
  assert.match(page.textContent, /概览/)
  assert.match(page.textContent, /插件服务未连接/, 'without the Host remote the page says so instead of failing')
})

test('the page edits sources, saves leaf writes at the read revision, and stores keys through the remote', async () => {
  const status = {
    sources: [{ id: 'exa', label: 'Exa', blurb: 'semantic', search: true, fetch: true, map: false, defaultTypes: ['web'], defaultPriority: 70, defaultOptions: {}, defaultEnabled: false,
      defaultCredential: 'EXA_API_KEY', credential: { ref: 'EXA_API_KEY', optional: false, configured: false, writable: true }, searchReady: { ok: false, reason: '缺少凭据' }, fetchReady: { ok: false, reason: '缺少凭据' } }],
    extraCredentials: ['JINA_API_KEY', 'SILICONFLOW_API_KEY', 'COHERE_API_KEY', 'DECISION_API_KEY'].map(ref => ({ ref, configured: ref === 'JINA_API_KEY', writable: true })), resourceTypes: ['web', 'academic'], presets: { balanced: { returnResults: 8, rerank: true } }, defaultFetchOrder: ['keenable'],
  }
  status.sources.push({ ...status.sources[0], id: 'openai', label: 'OpenAI', defaultCredential: 'OPENAI_API_KEY',
    credential: { ...status.sources[0].credential, ref: 'CUSTOM_OPENAI_KEY' } })
  const keyWrites = []
  const skillSaves = []
  let skillState = { mode: 'file', path: '/home/node/.dsh/skills/deep-research/SKILL.md', state: 'synced', content: '---\nname: deep-research\ndescription: x\n---\n\n# Deep research\n', generated: '---\nname: deep-research\ndescription: x\n---\n\n# Deep research\n' }
  const remote = {
    status: async () => status, models: async () => ({ providers: [] }),
    setCredential: async (ref, value) => { keyWrites.push([ref, value]); return { configured: true } },
    clearCredential: async () => ({ configured: false }),
    skillStatus: async () => skillState,
    saveSkill: async content => { skillSaves.push(content); skillState = { ...skillState, content, state: 'modified' }; return skillState },
    restoreSkill: async () => skillState,
  }
  const host = document.createElement('div'); document.body.appendChild(host)
  const local = (await import('react-dom/client')).createRoot(host)
  await act(async () => local.render(h(client.MultisearchSettings, { form, remote: () => remote })))
  await tick()
  assert.match(host.textContent, /Exa/)
  const tab = [...host.querySelectorAll('[role=tab]')].find(b => b.textContent === '搜索源与密钥')
  await click(tab)
  const card = host.querySelector('.dms-card')
  assert.match(card.textContent, /搜索：缺少凭据/)
  await click(card.querySelector('.dms-card-head input[type=checkbox]'))
  const save = host.querySelector('[data-action=save]')
  assert.equal(save.disabled, false)
  await click(save)
  assert.deepEqual(writes.at(-1), { ops: [{ op: 'set', path: ['sources', 'exa', 'enabled'], value: true }], revision: 7 })
  // Each capability has its own switch.
  const fetchSwitch = card.querySelector('input[data-cap=fetch]')
  assert.ok(card.querySelector('input[data-cap=search]').checked)
  await click(fetchSwitch)
  await click(host.querySelector('[data-action=save]'))
  assert.deepEqual(writes.at(-1).ops, [{ op: 'set', path: ['sources', 'exa', 'fetch'], value: false }])
  const key = card.querySelector('input[type=password]')
  const sourceRef = card.querySelector('input[placeholder="EXA_API_KEY"]')
  for (const ref of ['', '   ', ' EXA_API_KEY ']) {
    await setValue(sourceRef, ref)
    assert.equal(key.disabled, false)
  }
  await setValue(sourceRef, 'CUSTOM_EXA_KEY')
  assert.equal(key.disabled, true)
  await setValue(sourceRef, 'EXA_API_KEY')
  const custom = host.querySelectorAll('.dms-card')[1]
  const customRef = custom.querySelector('input[placeholder="OPENAI_API_KEY"]')
  const customKey = custom.querySelector('input[type=password]')
  assert.equal(customKey.disabled, false)
  await setValue(customRef, '')
  assert.equal(customKey.disabled, true, 'clearing a saved custom name must not write to the old credential')
  await setValue(customRef, 'CUSTOM_OPENAI_KEY')
  await setValue(key, 'exa-secret')
  await click([...card.querySelectorAll('button')].find(b => b.textContent === '保存密钥'))
  assert.deepEqual(keyWrites, [['EXA_API_KEY', 'exa-secret']])
  assert.match(card.textContent, /已保存/)
  // Overrides: a blank field unsets, a value sets.
  await click([...host.querySelectorAll('[role=tab]')].find(b => b.textContent === '常规与档位'))
  const returnResults = [...host.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('返回条数')).querySelector('input')
  assert.equal(returnResults.placeholder, '8')
  await setValue(returnResults, '12')
  await click(host.querySelector('[data-action=save]'))
  assert.deepEqual(writes.at(-1).ops, [{ op: 'set', path: ['overrides', 'returnResults'], value: 12 }])
  // Invalid JSON blocks saving.
  await click([...host.querySelectorAll('[role=tab]')].find(b => b.textContent === '路由与抓取'))
  const rules = [...host.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('自定义匹配规则')).querySelector('textarea')
  const before = writes.length
  await setValue(rules, '[{oops')
  await click(host.querySelector('[data-action=save]'))
  assert.equal(writes.length, before)
  assert.match(host.textContent, /JSON 无效/)
  // Rerank providers: switching to SiliconFlow fills the preset as placeholders and saves only the provider.
  await click([...host.querySelectorAll('.dms-actions button')].find(b => b.textContent === '放弃修改'))
  await click([...host.querySelectorAll('[role=tab]')].find(b => b.textContent === '重排与决策模型'))
  const providerSelect = [...host.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('重排服务供应商')).querySelector('select')
  await setValue(providerSelect, 'siliconflow')
  const modelInput = [...host.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('重排模型')).querySelector('input')
  assert.equal(modelInput.placeholder, 'BAAI/bge-reranker-v2-m3')
  // Before saving, the key box already targets SiliconFlow and takes input.
  const rerankBox = [...host.querySelectorAll('fieldset')].find(f => f.querySelector('legend')?.textContent === '结果重排')
  const rerankKeyInput = rerankBox.querySelector('input[type=password]')
  assert.equal(rerankKeyInput.placeholder, '输入 SILICONFLOW_API_KEY 的值')
  assert.equal(rerankKeyInput.disabled, false)
  assert.match(rerankBox.textContent, /还没保存/)
  await setValue(rerankKeyInput, 'sk-sf')
  await click([...rerankBox.querySelectorAll('button')].find(b => b.textContent === '保存密钥'))
  assert.deepEqual(keyWrites.at(-1), ['SILICONFLOW_API_KEY', 'sk-sf'])
  await click(host.querySelector('[data-action=save]'))
  assert.deepEqual(writes.at(-1).ops, [{ op: 'set', path: ['rerank', 'provider'], value: 'siliconflow' }])
  // Own OpenAI-compatible endpoint for the decision model.
  const decisionBox = [...host.querySelectorAll('fieldset')].find(f => f.querySelector('legend')?.textContent.startsWith('决策模型'))
  // Every backend names the request it sends; the chat backends say they prompt for JSON.
  assert.match(decisionBox.querySelector('[data-decision-wire=dsh]').textContent, /本质是让通用大模型按提示输出 JSON/)
  const backendSelect = [...host.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('后端')).querySelector('select')
  await setValue(backendSelect, 'openai')
  assert.ok([...host.querySelectorAll('.dms-field')].some(f => f.textContent.startsWith('接口地址')))
  assert.match(decisionBox.querySelector('[data-decision-wire=openai]').textContent, /POST \{接口地址\}\/chat\/completions[\s\S]*本质是让通用大模型按提示输出 JSON/)
  assert.equal(decisionBox.querySelector('input[type=password]').placeholder, '输入 DECISION_API_KEY 的值')
  await setValue(decisionBox.querySelector('input[placeholder="DECISION_API_KEY"]'), '   ')
  assert.equal(decisionBox.querySelector('input[type=password]').disabled, false)
  // Decision API: presets fill format, address and model; the shown endpoint follows the format.
  await setValue(backendSelect, 'decisions')
  await setValue(decisionBox.querySelector('[data-decision-preset]'), 'openrouter')
  assert.match(decisionBox.querySelector('[data-decision-wire=decisions]').textContent, /POST https:\/\/openrouter\.ai\/api\/v1\/systemone[\s\S]*不生成文字/)
  const formatSelect = [...decisionBox.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('接口格式')).querySelector('select')
  assert.equal(formatSelect.value, 'systemone')
  const address = [...decisionBox.querySelectorAll('.dms-field')].find(f => f.textContent.startsWith('接口地址')).querySelector('input')
  await setValue(address, 'https://api-run.yuziyou.cn/v1')
  await setValue(formatSelect, 'openai')
  assert.match(decisionBox.querySelector('[data-decision-wire]').textContent, /POST https:\/\/api-run\.yuziyou\.cn\/v1\/decisions/)
  assert.equal(decisionBox.querySelector('input[type=password]').disabled, false)
  await click(host.querySelector('[data-action=save]'))
  const saved = Object.fromEntries(writes.at(-1).ops.map(op => [op.path.join('.'), op.value]))
  assert.equal(saved['decision.backend'], 'decisions')
  assert.ok(!('decision.protocol' in saved)) // back to the saved format: nothing to write
  assert.equal(saved['decision.baseURL'], 'https://api-run.yuziyou.cn/v1')
  assert.equal(saved['decision.model'], 'typesafe/jev-1.14')
  await click([...host.querySelectorAll('.dms-actions button')].find(b => b.textContent === '放弃修改'))
  // The skill file is edited in place through the remote, outside the settings draft.
  await click([...host.querySelectorAll('[role=tab]')].find(b => b.textContent === '深度研究'))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  assert.match(host.textContent, /与设置同步/)
  assert.match(host.textContent, /skills\/deep-research\/SKILL\.md/)
  const editor = host.querySelector('textarea[data-skill-editor]')
  assert.match(editor.value, /# Deep research/)
  const saveSkill = host.querySelector('[data-skill-action=save]')
  assert.equal(saveSkill.disabled, true)
  await setValue(editor, editor.value.replace('# Deep research', '# My research'))
  await click(saveSkill)
  assert.match(skillSaves.at(-1), /# My research/)
  assert.match(host.textContent, /已手动修改/)
  await act(async () => local.unmount())
})
