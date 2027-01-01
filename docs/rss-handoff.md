# RSS 与现有采编的事实交接（v1）

这是原 plan-daily 的数据入口，只供选题和查证。正式内容仍走投稿与审核流程。

## 产品无图查证

产品 RSS 可明确使用 `status: "visual-research"`。仅限 `candidate.channel: "product"`。沿用下方 v1 包中的所有事实、同款、时效、价格、智能功能、大陆可购和来源证据。完整去掉 `candidate.imageSourceUrl`、`candidate.imageCredit`、`candidate.imageLicenseUrl` 和整个 `evidence.image`，也不要附其他图片、封面或模型字段。不得用空字符串占位。

导入只标 `visualResearch: true` 并参加原有排期，不写入库记录。缺图的 `ready` 或带部分图证的查证包会被阻止，不自动切换路径。其他频道继续使用 `ready`。同一事件补证沿用原 ID，在[独立复核工作台](product-visuals.md)核实，不能另造事件重复导入。完成的正式稿仍需通过现有图权和内容审核。

## 权责与文件

- Dot 公开订阅监测、GUID/规范化 URL/公司-型号-事件-日期去重、检查实际发生时间、独立原文与精确图权。只有证据齐全的记录才标 ready。满足上方无图查证条件的产品可进入研究队列，其余留在 RSS 工作台中。
- 用户审阅并合并本 PR 之前，不启用生产接口。合并后，使用既有数据邮箱分支 `codex/aiva-drafts`，仅追加 `rss-handoff/YYYY-MM-DD/<eventKey>.json`。日期为北京时间交接日，每事件一个文件，文件名必须与 eventKey 一致；同一事件的补证保留同一个 eventKey，不覆盖别人或原候选。提交末尾 `[skip netlify]`，禁止 `[skip ci]`。邮箱内任何代码均不执行。
- 原 plan-daily 的三个既有时段从主干代码读取刚刚 checkout 时固定的邮箱 commit，只读当日及前两日的普通 JSON 文件。验证成功仅追加到独立文件 `data/queue/candidates/YYYY-MM-DD-rss-handoff.json`，不改现有采集器生成的原候选文件。原 plan-queue.mjs 按既有规则选题，保留当前分频道、配比、配额等。输出 `data/queue/rss-receipts/YYYY-MM-DD.json`，记录原件 SHA-256、邮箱 commit、实际候选 ID、拒绝原因及计划 selected / alternate / not-selected / not-in-plan。候选不等于计划选中、稿件、入库或上线。
- 不改 `queue-sources.json`、`fetch-candidates.mjs`、`plan-queue.mjs`；不改产品审批、合库、Netlify、发布窗口。已有计划未选中不绕行投稿。
- 邮箱不可读、导入失败保留原 plan-daily；不将失败算作 RSS 产出。人工修复应基于回执和同一事件原件。原流程继续，避免反复重复抓取。

## 交接 JSON 格式

下方域名、文字、日期均为**虚构测试值**，不能提交生产邮箱。实际事件需真实原文、证据及独立可读来源；独立性不能以不同域名冒充独立采编。图片 HEAD 可访问只是技术性证据，必须单独核实适用转载许可及作者署名。导入只读声明和证据记录，原合库闸门必须重新核实；不自动给出审批或豁免。

```json
{
  "schemaVersion": 1,
  "status": "ready",
  "eventKey": "fixture-vendor-event-20261224",
  "candidate": {
    "id": "intel-fixture-vendor-event-20261224",
    "channel": "intel",
    "line": "资讯",
    "title": "Synthetic fixture technology announcement",
    "occurredAt": "2026-12-24",
    "occurredAtBasis": "官方原文记载的实际公告日期",
    "sourceUrl": "https://vendor.example.com/story",
    "sources": [
      "https://vendor.example.com/story",
      "https://report.example.org/story",
      "https://journal.example.net/story"
    ],
    "imageSourceUrl": "https://vendor.example.com/story.jpg",
    "imageLicenseUrl": "https://vendor.example.com/media-license",
    "imageCredit": "Fixture author"
  },
  "evidence": {
    "sources": [
      {"url":"https://vendor.example.com/story","role":"official","httpStatus":200,"readable":true,"checkedAt":"2026-12-24T10:00:00Z"},
      {"url":"https://report.example.org/story","role":"independent","httpStatus":200,"readable":true,"checkedAt":"2026-12-24T10:00:00Z"},
      {"url":"https://journal.example.net/story","role":"independent","httpStatus":200,"readable":true,"checkedAt":"2026-12-24T10:00:00Z"}
    ],
    "image": {
      "url": "https://vendor.example.com/story.jpg",
      "licenseUrl": "https://vendor.example.com/media-license",
      "httpStatus": 200,
      "contentType": "image/jpeg",
      "checkedAt": "2026-12-24T10:00:00Z",
      "licenseReviewed": true,
      "licenseHttpStatus": 200,
      "licenseCheckedAt": "2026-12-24T10:00:00Z",
      "permissionSummary": "虚构示例，实际需要准确说明明确允许编辑用途的条款",
      "exactMatch": true,
      "rightsScope": "editorial"
    }
  }
}
```

- 产品 candidate 增加 brand/brandCountry/brandOriginUrl、model/category/market、smartFeature/smartSourceUrl、price:{value,currency}/priceSourceUrl、chinaPrice:{value,currency:"CNY",sourceUrl,checkedOn}、purchaseLinks [{name,url,market}]（至少一条中国大陆同款实价可购）；所有价格、智能依据、品牌和购买链接均在 evidence.sources 中有可读证明（非独立的角色为 supporting，不作为独立证据）；evidence.product.sameModel/available 为 true，image.officialImage 为 true、rightsScope 为 product-card。
- 初创 candidate 增加 vendor/founded/location/customerType/stage，实际事件日期和独立来源。快讯增加 eventOccurred:true、eventName、eventSourceUrl 必须是主官方原文，PR TIMES 还应核真实首发日期。精选使用 eventType:archival-reference、历史事实年月日与当日周年一致，主来源角色 official 或 archive。
- 不允许 loose flags（official/singleSourceOk/sourceMaxAgeDays）绕过现有候选闸门，导入只写白名单字段。证据采集日期需在近两日内，发生日遵守 capacity 时间窗口。只允许 HTTPS 公网形态的地址，图权、内容真实性仍在正式审核复核。
- 现有候选和运行库发生冲突不覆盖。相同事件 key、相同主链接加日期/市场（或相同标题）、相同标题加日期/市场用于排重，共享二手参考链接不代表同事件。跨源不同标题的同一事件仍须在 Dot 证据筛选中归一。每轮最多300条普通JSON、每条128KiB；超额留待下次，回执 deferred 明示。未上传的基线/不合格记录不算提交。

## 测试（无联网、没有生产内容）

`node --test scripts/tests/rss-handoff.test.mjs`

真实的主干 plan-queue.mjs 和 product-discovery.mjs 在临时 fixture checkout 内运行。覆盖 ready → 独立候选 → 原计划 selected → 回执，以及重复、时间窗、来源域名、图片许可、非法 URL、非法 JSON、产品证据缺失、邮箱 ref/文件名、五频道样本与保护原候选/运行库。测试样本不进生产。真实闭环另需一条证据完整的 RSS 线索，被原流程选中后有稿件、回执、用户新品批准、正式入库和生产站可见证据；本 PR 本身不证明生产闭环。
