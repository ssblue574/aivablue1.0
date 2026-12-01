# data/inbox —— 待审入稿通道

谁往这里放文件：内容生产线（豆包云端定时任务）。
谁从这里取：发布端 / GitHub Actions 合并脚本。

## 硬规则

1. 一个条目一个文件，文件名 `{YYYY-MM-DD}-{id}.json`，不复用 id。
2. 只放通过全部硬门槛的条目，不合格的不要写进来；拿不准就留空槽并在 `daily-gaps.log` 记原因。
3. 图片不要放这里。JSON 里写 `imageSourceUrl`（真实图原始地址，官方域名优先）与 `imageKind`（official-product / official-press / official-gallery / fallback）。由发布端下载、转 webp、落 `public/images/cards/{id}.webp`。
4. 合并成功后由发布端把文件移到 `data/inbox/done/{YYYY-MM}/`，不要删除，留审计。

## 必填字段

### 频道 channel = product

```json
{
  "channel": "product",
  "id": "kebab-case-id",
  "name": "产品全名（含版本/地区）",
  "gist": "60 字内一句话",
  "category": "品类",
  "market": "销售地区",
  "state": "在售|可订|概念",
  "price": { "value": 3298, "currency": "CNY", "type": "商城价" },
  "launchDate": "YYYY-MM-DD",
  "source": "来源媒体名",
  "sourceUrl": "https://...",
  "verifiedSources": ["https://...", "https://..."],
  "risk": "风险，一句",
  "gap": "待核项，一句；没有写“无”",
  "imageSourceUrl": "https://官方图...",
  "imageKind": "official-product",
  "occurredAt": "YYYY-MM-DD"
}
```

### 频道 channel = intel | startup

```json
{
  "channel": "intel",
  "id": "kebab-case-id",
  "title": "标题",
  "lead": "一句话结论",
  "content": "Markdown 正文，700-1200 字，至少 3 个 01｜小节",
  "insight": "判断与依据",
  "verifiedSources": ["https://...", "https://...", "https://..."],
  "source": "来源媒体名",
  "sourceUrl": "https://...",
  "imageSourceUrl": "https://...",
  "imageKind": "official-product",
  "occurredAt": "YYYY-MM-DD"
}
```

startup 额外必填：`founded`、`location`、`customerType`、`stage`；核不实的字段写进 `gap` 并标注待核。startup 不写价格、不写购买入口。

## 质量门槛

- `sourceUrl` 必须实际可访问且有正文，聚合站、转载站不算。
- 所有数字必须来自来源原文，禁止估算、禁止写“约”。
- intel 至少 3 个可打开独立来源、700-1200 字、3 个以上小节。
- startup 四格事实任一核不实即为待核，不得编造融资额与客户名。
- 同一 id 或同一 sourceUrl 不得重复入库。
