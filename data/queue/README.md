# 队列三层

采集不再直接写长稿，而是把「看到的东西」交给队列，写作从队列领活，验收决定能不能进库。
任何一条稿子在哪个工位、卡多久，看文件就知道。

```
data/queue/
  candidates/   采集产出：只记事实与来源，不写稿
  plan/         选题产出：今天写哪几条、其余为什么拒（scripts/plan-queue.mjs 生成）
  drafts/       写作出稿：待过闸的结构化稿，通过后被移进 data/inbox/
```

## candidates/ 一条的格式

```json
{
  "id": "厂商-型号-地区",
  "channel": "intel | flash | classic | startup | product",
  "title": "一句话讲清发生了什么",
  "occurredAt": "2026-12-07",
  "market": "中国大陆 | 美国 | 全球 …",
  "sources": ["https://…", "https://…", "https://…"],
  "imageSourceUrl": "https://… 或省略"
}
```

一份文件可以是单条，也可以是数组，文件名建议 `2026-12-07-intel-01.json`。
采集线每轮结束写一份，轮次号递增；同一轮里没东西就写空数组并注明扫描入口数。

### 每日官方来源任务
- `queue-tick.yml` 保留北京时间 06:00，并以 06:37 再查当天是否已有候选和计划。已齐全就不重写；缺任一文件才恢复采集和计划，已存在的候选快照不替换。GitHub Actions 可能延迟或未产生运行记录，须按实际 run ID 和产物验收。
- 手动运行默认只提供 artifact；只有对默认分支显式勾选 `persist_today` 时才补写缺失产物。写入仅涉及当天两个队列文件，并带 `[skip netlify]`，不会部署。
- `data/config/queue-sources.json` 维护允许的官方 newsroom RSS/Atom 地址。采集只读标题、原文 HTTPS 链接、发布日和来源标识；不抓导语、正文、评论，不采明显预测、问题式标题或评述。采集项的 `eventType=official-publication` 表示“官方发布这则公告”，`occurredAt` 是这项公布行为的日期，不能当作商品实际发货、活动举行或签约日期。标题需在写作前用原文核实。
- 采集每篇只记真实原文一次，单源不会被写成多源。默认订阅目前只写情报／产品候选，不自动判为已举行的快讯、初创或经典；可与其他采集线的事实型候选由规划器一起处理。原有多源、配额不改，因缺独立资料而计划为空是可见的拒绝结果，不凑选题。
- 部分订阅失败时记日志；全部失败则不写空候选、不重算 plan。手动试跑仅生成 Actions 的下载产物；只有默认分支的定时运行记录两份队列 JSON，提交带 `[skip netlify]`，不触发入箱、上线或其他业务修改。

## plan/ 一份的样子

由 `node scripts/plan-queue.mjs` 生成，`2026-12-07-plan.json`：

```json
{
  "date": "2026-12-07",
  "quota": { "intel": 2, "flash": 2, "classic": 3 },
  "selected": [{ "id": "…", "channel": "intel", "score": 7, "why": "3 源可读、有官方图、当天事件" }],
  "rejected": [{ "id": "…", "reason": "来源仅 1 条（需 3）" }]
}
```

写作线只认 `selected`，不再自己选题；`rejected` 里的原因抄进当天回执。

## drafts/ 一份的样子

与 `data/inbox/` 的候选稿格式一致（见 `data/inbox/README.md` 与 `CLASSIC.md`）。
出稿后放这里，闸门通过再移进 `data/inbox/`，避免半成品直接触发合并。

## 规矩

- 队列文件只增不改：同一 id 有更新就写新文件，批次号加一
- 任何一层都不写 `editorial-runtime.json`
- 每个文件都必须带 `occurredAt`；没有日期的候选不进 plan

### 封面预检
- 对单份草稿运行 `node scripts/fetch-cover.mjs data/queue/drafts/稿件.json --dry-run` 可看结果而不改文件；确认后去掉 `--dry-run`，写回 `imageSourceUrl`。
- 找不到合格图时，脚本将 `imageSourceUrl` 置空并标 `imageStatus: "needs-image"`，退出码为 2；不要把这份稿件移入正式 inbox。脚本不会生成图、使用占位图或部署。
- 通过预检不等于获准使用。编辑须核对配图确实对应稿件及复用许可，并按入库规则准备站内 WebP 后才可验收快讯。
