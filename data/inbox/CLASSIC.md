# 经典回顾 updates: channel = classic

经典回顾没有独立入口，以前只能手改 JSON。现在有了这个通道：按 id 更新**已存在**的经典条目，合并器会把补丁同时写进 `cards`（kind=classic，沿用历史下划线 id）和顶层 `classics` 两处，少写一处页面就会拿旧数据。

```json
{
  "channel": "classic",
  "id": "milestone_1972_0",
  "name": "HP-35",
  "gist": "60 字内一句话",
  "source": "HP 官方历史资料",
  "sourceUrl": "https://...（可为 null，但写了就要在 verifiedSources 里）",
  "verifiedSources": ["https://...", "https://..."],
  "occurredAt": "1972",
  "image": "/images/card-illustrations/computing.svg",
  "category": "计算器",
  "gap": "待核项，没有就写“无”",
  "reviewVersion": "v1",
  "story": { "brandLine": "...", "opening": "...", "chapters": ["4 章，每章恰好 2 条 facts"] },
  "specs": ["4–8 条"]
}
```

硬规则：

1. `id` 必须是库里已有的经典 id；查不到直接拒收，不会凭空造卡。
2. 必填 `name`、`gist`、`source`、`occurredAt`（年代可写 `1972`，不强制到日）。
3. `image` 只能是该 id 的 `/images/cards/{id}.webp`，或既有的 `/images/card-illustrations/*.svg`；用示意图时 `imageStatus` 回落为 `fallback`，不得标 real。
4. `story` 若给，必须 4 章、每章恰好 2 条 facts；`specs` 若给，必须 4–8 条。
5. 价格留空就留空，不硬填当期价或旧的首销价；核不到就写进 `gap`。
6. 经典回顾与不改变商业字段的旧卡文案有编辑验收即可入库，无需站长逐条批准。仍按 id、版本和原文件 SHA-256 写验收记录（`admissionMode: editorial-qa`、`policy: non-product-editorial-v1`、实际对应频道、事实/图片/手机/桌面四项通过，`approvedBy` 填实际编辑身份），不冒充站长人工批准。新品及商业字段改动保留原审批。配图标识和许可不变，入库不自动上线。
7. 体例不套产品卡模板：用“年代 / 改变了什么 / 今天为何值得看”组织正文，不写购买入口、不写“在售”。

回归用例：`node --test scripts/tests/classic-channel.test.mjs`（仓库根执行，常用零依赖）。
