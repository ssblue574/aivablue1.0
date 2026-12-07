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
  "imageSourceUrl": "https://… 或省略",
  "note": "为什么值得写，一句话"
}
```

一份文件可以是单条，也可以是数组，文件名建议 `2026-12-07-intel-01.json`。
采集线每轮结束写一份，轮次号递增；同一轮里没东西就写空数组并注明扇描入口数。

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
