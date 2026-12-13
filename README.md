# dsh-multisearch

多源搜索与网页抓取插件提供 `search`、`fetch` 两个工具和 `deep-research`（深度研究）技能，可替代内置的 `web_search` 与 `web_fetch`。开发依赖锁定 DSH `0.2.2-rc.5`。在 `0.3.0-rc.1` 上，原生和 PTC 模式都按当前会话可用的工具显示搜索、抓取提示。

- **search**：按调用模型给出的结构化需求（资料类型、官方偏好、站点、时间、版本……）选出互补来源并行检索，统一字段、归一化 URL、合并重复页面与转载，RRF 融合排名后按约束重排，再按输出预算精简。每条结果有任务内稳定的引用 ID（S1、S2……）。
- **fetch**：按 URL 或引用 ID 读取正文，多个 URL 并行；同一 URL 按顺序回退抓取服务，识别登录墙、空内容、截断；支持关键词定位（保留标题、条件句、表头和代码前提）、按偏移继续读取、站内发现与小范围爬取。
- **deep-research 技能**：用户明确要求深度研究时加载，指导模型规划方向、按插件设置的上限分派子智能体、检索核实、检查缺口并汇总。默认写成本地技能文件，可由技能管理插件管理，也可在设置页直接编辑。

## 安装

在 dsh 的“插件 → 添加插件”输入：

```text
github:forever-lwy/dsh-multisearch
```

安装后打开 **设置 → 多源搜索**（插件页里本插件的详情页显示同一页面）：

- **概览**：每个来源当前能否搜索、能否抓取，不能用时写明原因（缺密钥、缺 zone、自建服务没有搜索等）。
- **搜索源与密钥**：启用来源，并用“使用搜索”“使用抓取”两个开关分别关闭某个来源的搜索或抓取（对应 `sources.<id>.search` / `sources.<id>.fetch`，默认都开）；填写密钥（点“保存密钥”立即写入 DSH 凭据存储，不进设置文件）；高级设置里可改凭据引用名、优先级、接口地址、能力标签和来源专属参数。
- **常规与档位**：默认档位、工具名、逐项覆盖档位值（留空跟随档位）、硬性上限。
- **路由与抓取**、**重排与决策模型**、**深度研究**：对应下文各节。

页面其余改动点“保存”后立即生效，不需要重启（所有设置都是热更新字段，工具名、工具说明和深度研究技能会随之重建）。

工具说明不再列出启用的来源和读取服务（0.1.10 起 search 约 2.5KB、fetch 约 1.9KB，原为 3.8KB / 2.8KB）。模型很少需要强制指定来源；在 `sources` 或 `services` 里填了未知或未启用的 id 时，工具会报错并列出当前可用的 id。默认只启用无需 Key 的来源（Keenable 公开端点、Jina Reader、Hacker News、Hugging Face、Context7、Arctic Shift、DSH 内置网页服务、直接请求）。

要让模型只用本插件，请在 Agent 预设中停用内置 `@deepseek-ai/dsh-tool-web`（两者工具名不同，可以并存）。

## 凭据

每个来源的 “API Key 凭据引用” 是凭据名（如 `EXA_API_KEY`），密钥存放在 DSH 凭据存储或进程环境变量里，不写进设置文件。

搜索源和决策模型会忽略凭据名两端的空白。留空时，搜索源使用各自的默认凭据名，`openai` 和 `decisions` 决策后端使用 `DECISION_API_KEY`。要更换自定义凭据名，请先保存设置，再填写对应的密钥。

特殊格式：

| 来源 | 说明 |
| --- | --- |
| 元宝搜索 | 凭据值可以是服务 API KEY（走 `api.wsa.cloud.tencent.com`，Bearer），也可以是 `SecretId:SecretKey`（走 `wsa.tencentcloudapi.com`，TC3 签名）；`options.edition` 为 `lite` 时不发送 Mode/Cnt/Industry |
| Crawl4AI | 默认 `options.mode: cloud`，使用官方云 `api.crawl4ai.com` 和 `CRAWL4AI_API_KEY`（`sk_live_…`）；改为 `self-hosted` 并填写 `baseURL` 即使用自建服务（自建版没有搜索） |
| SciVerse | `SCIVERSE_API_TOKEN`（`sv-…`） |
| Bright Data | 搜索需要 `options.serpZone`，抓取需要 `options.unlockerZone`（Web Unlocker 需付费）；不用抓取时关掉“使用抓取”即可 |
| Parallel | 经免费的 Search MCP（`https://mcp.parallel.ai/mcp`，`web_search` / `web_fetch`）调用，不需要 Key；`options.sendKey` 设为 `true` 才会把 `PARALLEL_API_KEY` 作为 Bearer 发送（换取更高限额，但账户没有余额时会返回 402） |
| TinyFish | `TINYFISH_API_KEY`，以 `X-API-Key` 发送；搜索和抓取在每日免费额度内不计费 |
| Consensus | `options` 可开 `fullTextChunks`（付费计划返回全文相关段落）、`excludePreprints`、`medicalMode`、`domain`（学科代码） |
| Linkup | `options.renderJs`（默认开）、`fetchMode`（`standard` / `pro`） |
| Gemini / OpenAI | `options.model` 指定模型；Gemini 默认沿用 `GOOGLE_API_KEY`；只提供搜索（生成带引用的答案），不用于抓取网页 |

## 来源与能力

每个来源的搜索和抓取能力独立判断是否可用，也可在设置里分别关闭：缺少凭据、必需设置或已关闭时，结果的“执行情况”里会写明原因。

| ID | 服务 | 搜索 | 抓取 | 主要类型 | 接入状态 |
| --- | --- | --- | --- | --- | --- |
| keenable | Keenable | ✓ | ✓ | web, news, documentation | 在线实测（无 Key 公开端点） |
| anysearch | AnySearch | ✓ | ✓ | 通用、学术、财经、代码、社媒、中文 | Key 实测（2026-11-08） |
| exa | Exa | ✓ | ✓（/contents） | 文档、代码、论文、企业 | Key 实测（2026-11-08） |
| tavily | Tavily | ✓ | ✓（/extract，另有站点发现） | web, news, finance | Key 实测（2026-11-08） |
| parallel | Parallel | ✓（Search MCP `web_search`） | ✓（Search MCP `web_fetch`，全文） | 复杂比较、背景调查 | 免费 MCP 在线实测（2026-11-08） |
| nimble | Nimble | ✓ | ✓（/v2/extract；`options.render` 开启浏览器渲染，默认关闭，实测开启要两分钟以上） | web, news, company | Key 实测（2026-11-08） |
| brave | Brave Search API | ✓ | — 官方无按 URL 读取接口 | web, news | 按官方文档 |
| you | You.com | ✓ | ✓（Contents API） | web, news | Key 实测（2026-11-08） |
| linkup | Linkup | ✓ | ✓（/v1/fetch，可渲染 JS） | 事实核查、企业 | Key 实测（2026-11-08） |
| yuanbao | 元宝搜索 | ✓ | — 官方只有 SearchPro 搜索接口 | 中文、新闻、政府、学术、财经 | Key 实测（2026-11-08）（服务 API KEY） |
| gemini | Gemini + Google Search | ✓（生成） | — 不提供（模型转述不适合作为原文） | answer | Key 实测（2026-11-08） |
| openai | OpenAI + Web Search | ✓（生成） | — 不提供（模型转述不适合作为原文） | answer | Key 实测（2026-11-08） |
| brightdata | Bright Data | ✓（Google SERP，`data_format: parsed_light`；实测 10–70 秒） | ✓（Web Unlocker） | 受限站点 | 搜索Key 实测（2026-11-08）；抓取未实测 |
| tinyfish | TinyFish | ✓（web / news / research_paper，论文带作者、期刊、引用数） | ✓（Fetch API，markdown，含动态页面与 PDF） | web, news, academic | 按官方文档（未用 Key 实测） |
| firecrawl | Firecrawl | ✓ | ✓（另有站点发现） | 文档站、PDF | Key 实测（2026-11-08）（v2） |
| contextdev | Context.dev | ✓ | ✓ | 企业、品牌、新闻 | Key 实测（2026-11-08） |
| jina | Jina | ✓（需 Key） | ✓（Reader，无 Key 可用） | 正文读取、PDF | 读取在线实测 |
| scrapingant | ScrapingAnt | ✓（经代理抓取 DuckDuckGo 结果页） | ✓（/v2/markdown） | 动态网页 | Key 实测（2026-11-08） |
| crawl4ai | Crawl4AI 官方云 / 自建 | ✓（仅官方云） | ✓ | 浏览器抓取 | 官方云Key 实测（2026-11-08） |
| weir | Weir | ✓ | ✓（X/Reddit 帖子与评论） | X、Reddit | Key 实测（2026-11-08） |
| arcticshift | Arctic Shift | ✓（须在 sites 指定 `reddit.com/r/<社区>`；全文检索 422 超时时改按标题检索） | ✓（Reddit 帖子与评论树） | Reddit 归档 | 在线实测；公共服务负载高时会返回 422 |
| hackernews | Hacker News (Algolia) | ✓ | ✓（HN 帖子与评论） | 技术社区 | 在线实测 |
| consensus | Consensus | ✓ | — 官方无读取接口（付费计划可在搜索中附全文段落） | 学术证据 | Key 实测（2026-11-08） |
| sciverse | SciVerse | ✓（agentic-search） | ✓（按 doc_id 或 DOI 读全文） | 学术文献 | Key 实测（2026-11-08） |
| huggingface | Hugging Face | ✓ | ✓（模型/数据集卡片、论文摘要） | 模型、数据集、论文 | 在线实测 |
| context7 | Context7 | ✓ | ✓（按库读取文档） | 编程库文档 | 在线实测 |
| builtin | DSH 内置网页服务 | ✓ | ✓ | web | rc.5 按当前会话的模型提供方选择搜索后端，显式配置的 `searchProvider` 优先 |
| http | 直接请求 | — | ✓ | web | 在线实测；默认拒绝本机与内网地址 |

“按官方文档/OpenAPI”表示请求和解析按服务文档实现并有模拟测试，但没有用真实 Key 调用过；首次使用请留意结果中的“执行情况”。Gemini 搜索和 Bright Data 响应较慢，单请求超时（`requestTimeoutMs`，deep 档 20 秒）内可能来不及返回。

只认识特定站点的读取器（Weir、Arctic Shift、Hacker News、Hugging Face、Context7、SciVerse）只用于对应站点的链接，并排在回退顺序最前。抓取只使用返回网页原文的服务，不使用模型转述。

## 工具参数

### search

| 参数 | 说明 |
| --- | --- |
| `queries` | 1 至上限条查询 |
| `goal` | 原始目标，用于选源和相关性判断 |
| `source_types` | `web` `news` `documentation` `code` `academic` `social` `community` `finance` `government` `ai-models` `company` `chinese` `answer` |
| `prefer_official` | 偏好官方、一手资料 |
| `sources` | 直接指定来源（只搜这些） |
| `sites` / `exclude_sites` | 限定或排除域名（可带路径前缀） |
| `time_range` / `after` / `before` | 时间约束 |
| `language` / `region` / `version` | 语言、地区、版本 |
| `alt_queries` | 自动补搜可用的备选查询 |
| `profile` | `fast` / `balanced` / `deep` |
| `max_results` / `auto_follow_up` / `options` | 单次覆盖，受硬性上限约束 |
| `more` | 查看某次搜索（如 `Q2`）剩余候选，不重新检索 |

返回：引用 ID、标题、URL、片段、命中渠道、日期/版本、内容类别（片段/已读正文）与读取状态、标记（官方、非指定站点、超出时间范围、版本不符……）；服务生成的概述单独标注为“非原文证据”；各来源的失败、超时原因；停止原因（正常完成、部分完成、超时）；补搜建议或已执行的补搜。

### fetch

| 参数 | 说明 |
| --- | --- |
| `urls` | URL 或引用 ID |
| `keywords` / `context_chars` | 只返回命中段落及其上下文 |
| `offset` / `max_chars` | 分段读取 |
| `live` | 跳过缓存 |
| `services` | 指定抓取服务顺序 |
| `focus` | 传给支持定向提取的服务 |
| `crawl` | `{mode: "map" | "crawl", max_pages, max_depth, include_paths, exclude_paths, same_domain}` |

**一次抓取的总预算**（`fetchTotalTokens`，按 token 估算：中文约 1 字 1 token，其他约 4 字符 1 token）：同一次调用里的所有页面共用这份预算，默认 fast 6,000、balanced 8,000、deep 10,000，低于 DSH 工具结果的内联上限（`dsh-spill-policy` 的 `maxInlineTokens`，默认 12,500）。超出时 DSH 会只保留开头和结尾、把中间转存成文件，模型要再用 `read` 读回来。分配方式：
- 从短到长依次分配。能装进“剩余预算 ÷ 剩余页数”的页面完整返回，放不下的页面平分剩下的预算，在段落边界截断，每页至少 1,200 字。
- 被截短的页面带 `offset` 续读提示。全文在本任务缓存里，续读不重新请求网络。
- 输出开头列出哪些页面被截短。
- 单页仍受 `fetchMaxChars` 约束；`max_chars` 只改单页上限，总预算照样生效。设为 0 不限制。调高 DSH 的 `maxInlineTokens` 后，可以同步调高这里。

## 选源与补搜

1. 指定 `sources` 时只用这些来源，补搜也不越界。
2. 否则按能力标签打分：请求类型、站点/措辞推断的线索、官方偏好、过滤能力、自定义规则和优先级；贪心选择互补组合，共用底层引擎（如 Bright Data 与 Gemini 都走 Google）的来源会扣分。
3. 启用决策模型并选择 `route` 环节时，加入模型给出的语义适配分。
4. 需求不明确时用 `routing.defaultSources`，不足时只用通用网页来源补齐；中文查询优先加入中文来源。

自动选源用几个来源，按以下顺序决定，结果总是限制在 `routing.minSources`–`routing.maxSources`（默认 1–6，另受硬性上限 `maxParallelSources` 约束）之内：
- 调用时传了 `options.parallel_sources`：按它。
- 否则，启用了决策模型选源（`route` 环节）并且拿到了评分：适配分 ≥ `routing.fitThreshold`（默认 0.6）的来源有几个就用几个。
- 否则按档位的并行来源数：fast 1、balanced 2、deep 4。

搜索结果第一行会写明数量由谁决定，例如“来源 exa, tavily（决策模型定 2 个，范围 1–6）”。显式指定 `sources` 时不受这个范围限制。

补搜触发条件：去重后结果不足、多个来源高度重复、缺少要求的资料类型、所有来源失败。默认只把建议（可尝试的来源和备选查询）返回给模型；`auto_follow_up` 或 deep 档位会在本次调用的来源范围、约束和时间预算内自动补搜：先复用本任务已有候选，再在未尝试的来源上用当前查询，最后才用调用方给的 `alt_queries`。

## 结果重排

`rerank.mode` 为 `service` 时使用专用重排服务。`rerank.provider` 选择预设，`url`、`model`、`apiKey` 留空即用预设值：

| 供应商 | 地址 | 默认模型 | 默认凭据 |
| --- | --- | --- | --- |
| `jina` | `https://api.jina.ai/v1/rerank` | `jina-reranker-v2-base-multilingual` | `JINA_API_KEY` |
| `siliconflow`（硅基流动） | `https://api.siliconflow.cn/v1/rerank` | `BAAI/bge-reranker-v2-m3` | `SILICONFLOW_API_KEY` |
| `cohere` | `https://api.cohere.com/v2/rerank` | `rerank-v3.5` | `COHERE_API_KEY` |
| `custom` | 自行填写（Jina/Cohere 兼容接口） | 自行填写 | 自行填写 |

设置页的“测试重排服务”会用两段文本实际调用一次，检查排序是否正确。

## 决策模型（如 Jev、gpt-6-luna）

选择使用环节（`route` 选源、`rerank` 相关性、`followup` 是否继续）。判断批量进行；关闭、超时或输出无效时回退到规则，模型未判断的项保持未知。后端有三种（`decision.backend`），走的接口不同：

| 后端 | 实际请求 | 原理 |
|---|---|---|
| `dsh`（默认） | DSH `llm.stream` → 该供应商在 DSH 中路由的聊天协议，例如 `openai` 路由为 `POST /v1/responses`，Google 为 `generateContent` | **让通用大模型按提示输出 JSON**，插件解析 |
| `openai` | `POST {baseURL}/chat/completions`（非流式，temperature 0） | **让通用大模型按提示输出 JSON**，插件解析 |
| `decisions` | OpenAI 格式：`POST {baseURL}/decisions`；System One 格式：`POST {baseURL}/systemone` | 决策接口直接返回概率与分数，不生成文字 |

- `dsh`：使用 DSH 已配置的供应商（设置页列出 DSH 模型服务里已注册的供应商和模型）。DSH 0.2.2 只提供聊天接口、没有决策（classifier）接口，所以在这里选 gpt-6-luna 也会被当成聊天模型，走 `/v1/responses`。
- `openai`：单独配置一个 OpenAI 兼容接口。填写 `baseURL`（到 `/v1` 即可，也可填完整的 `/chat/completions`）、`model` 和凭据引用 `apiKey`（默认 `DECISION_API_KEY`）；`reasoning` 非空时作为 `reasoning_effort` 发送。
- `decisions`：决策接口。`protocol` 选格式：
  - `openai`（OpenAI Decisions）：`{ model, input, questions: [{ type: predicate|score|choice, name, instructions, levels|choices }] }`，答案为数组。OpenAI 官方（`https://api.openai.com/v1`，模型 `gpt-6-luna`）以及兼容它的中转。
  - `systemone`（System One）：`{ model, state, questions: { id: { type: noul|score|choice, instructions, criteria } } }`，答案为按 id 的对象。Jev/TypeSafe 官方（`https://api.typesafe.ai/v1`）、OpenRouter（`https://openrouter.ai/api/v1`，如 `typesafe/jev-1.14`、`openai/gpt-6-luna-decisions`）、Vercel AI Gateway（`https://ai-gateway.vercel.sh/typesafe/v1`）。
  - `baseURL` 填到 `/v1` 时按格式补 `/decisions` 或 `/systemone`；已经以这两者结尾的完整地址原样使用（有的服务在 `…/decisions` 上提供 System One 格式，选 `systemone` 并填完整地址即可）。凭据以 `Authorization: Bearer` 发送。回复两种布局都能解析。
  - 三个环节的问法：选源和相关性各是一道 5 级 `score` 题，分数归一到 0–1；补搜是一道“是否继续”的判断题，外加每个未试来源一道判断题，概率 ≥ 0.5 的来源按概率排序后建议尝试。决策接口不生成文字，所以**补搜不会提出新的搜索词**，沿用规则给出的备选查询。每次请求最多 100 道题，超出时分批。设置页有 OpenAI 官方、TypeSafe、OpenRouter、Vercel 四个“快速填入”预设。

设置页的“后端”下方显示当前实际请求的地址；“测试决策模型”会实际调用一次并显示失败原因（如鉴权失败、超时、模型没有返回 JSON、决策接口没有回答）。

## 配置优先级

单次调用参数 ＞ 设置中的逐项覆盖 ＞ 档位默认值，最后受“硬性上限”约束。

| 档位 | 并行来源 | 每源候选 | 返回条数 | 输出预算 | 每页字符 / 一次抓取总预算 | 单次时限 | 自动补搜 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fast | 1 | 6 | 6 | ~2,000 tokens | 8,000 / ~6,000 tokens | 15 s | 否 |
| balanced | 2 | 8 | 8 | ~4,000 tokens | 15,000 / ~8,000 tokens | 30 s | 否（返回建议） |
| deep | 4 | 10 | 12 | ~8,000 tokens | 30,000 / ~10,000 tokens | 60 s | 是，最多 2 轮 |

## deep-research 技能文件

默认（`research.skillMode: file`）技能写成 `$DSH_HOME/skills/deep-research/SKILL.md`（容器里是 `/home/node/.dsh/skills/deep-research/SKILL.md`）。这是一个普通的本地技能：DSH 自带的技能加载器监听该目录并加载它，技能管理插件（如 dsh-skills-manager）可以把它列在 DSH 来源下，对它启用、停用或移入回收站。

- 文件内容与插件上次写入的一致时，插件会跟随“深度研究”里的预算设置更新它。
- 文件被修改后（在设置页编辑器、技能管理插件或任何编辑器里改），插件不再覆盖它。
- 文件被删除（例如移入回收站）后，插件不会自动重建；在设置页点“恢复默认内容”可以重新生成。
- 该位置已有本插件没写过的同名技能时，插件不会覆盖它。

设置页“深度研究”页可以直接编辑整个 SKILL.md（含 frontmatter），保存时会检查 `name`、`description` 等字段。改为 `builtin` 后技能由插件在内存中注册（技能管理插件看不到）；切换时，未经修改的技能文件会被收回。技能文件写不进去时，插件自动改为在内存中注册，并记录一条警告日志。

## 任务内记忆

引用 ID、每次搜索的完整候选和已抓取正文按会话保存（子智能体与父会话共用），已抓取正文另有跨会话缓存（时效见 `cacheTtlMinutes`）。插件重载或 dsh 重启后清空。

## 开发

```sh
npm install
npm run build
npm run check
npm test
```

发版流程见部署仓库 README 的“自定义插件开发流程”：递增版本、提交，推 `v<版本>` 标签由 GitHub Actions 发布到 `release` 分支。
