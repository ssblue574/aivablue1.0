# data/inbox —— 待审入稿通道

谁往这里放文件：内容生产线（豆包云端定时任务）。
谁从这里取：发布端 / GitHub Actions 合并脚本。

## 硬规则

1. 一个条目一个文件，文件名 `{YYYY-MM-DD}-{id}.json`，不复用 id。
2. 只放通过全部硬门槛的条目，不合格的不要写进来；拿不准就留空槽并在 `daily-gaps.log` 记原因。
3. 图片文件不要放这里。JSON 里写 `imageSourceUrl`（真实图原始地址，官方域名优先）与 `imageKind`（official-product / official-press / official-gallery / fallback）。文章由发布端下载、转 WebP、自托管。产品须先备妥自托管图（见下文），不得用网图替换获批图。
4. 合并成功后由发布端把文件移到 `data/inbox/done/{YYYY-MM}/`，不要删除，留审计。

## 必填字段

### 频道 channel = product

```json
{
  "channel": "product",
  "id": "brand-model-configuration-cn",
  "name": "产品全名（含版本/地区）",
  "gist": "60 字内一句话",
  "category": "品类",
  "market": "中国大陆",
  "state": "在售",
  "price": { "value": 3298, "currency": "CNY", "type": "商城价" },
  "launchDate": "2026-12-02",
  "source": "来源媒体名",
  "sourceUrl": "https://...",
  "verifiedSources": ["https://...", "https://..."],
  "risk": "风险，一句",
  "gap": "待核项，一句；没有写“无”",
  "imageSourceUrl": "https://官方图...",
  "imageKind": "official-product",
  "image": "/images/cards/brand-model-configuration-cn.webp",
  "reviewVersion": "v2",
  "occurredAt": "YYYY-MM-DD"
}
```

产品自检：ID 末段与 market 对应（中国大陆 cn、中国台湾 tw、中国香港 hk、美国 us、英国 uk、日本 jp、澳大利亚 au、加拿大 ca、泰国 th、欧盟 eu、全球 global、未核实 unknown）；价格是 null 或含非空币种、类型的数字价格对象；状态白名单是「在售／已发布／预售／众筹／停产／未核实」；story 固定四章、每章两条 facts；specs 为四到八条；launchDate 可省略，提供时须为有效的 YYYY-MM-DD。预售和众筹在现行运行库归到「可订」；已发布和未核实不伪装为在售，当前不显示购买状态徽标。
产品须在 data/review/approvals.json 有本人批准的 ID、版本、内容哈希对应记录，并引用预先存在的站内 WebP。没有批准的商品或改价等故事补丁不合并。来源 URL 用证据绑定当前 ID（须在 verifiedSources 中，不允许重复绑定另一条，不要求 URL 文本出现内部 ID）；不能替代人工核实链接内容。

### 频道 channel = flash（发布快讯）

使用单条已举行的活动，写实测可打开的主办方或发布方正式原文。必填 `id`、`title`、`lead`、`content`、`insight`、`source`、`sourceUrl`、`verifiedSources`、`occurredAt`（活动日期，不能是未来日期）、`imageSourceUrl` 与已核相符授权的现存站内 `image`。快讯正文 `content` 至少 80 个去空白的实际渲染字符，不把标题简介、与正文分隔开的 Markdown 标记、空白计入；闸门、直接合并和双端页面验收都用同一下限。合并后写为 `channel: intel, kind: flash`，只进「发布快讯」而不串入前沿情报。没有可验证的完整官方回放，保留图文，不增加播放按钮。

### 频道 channel = intel | startup

`intel` 可以用 `kind: headline` 明确标记综合科技事件头条，原图、独立来源和正文门槛不变。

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
- 同一 id 或同一 sourceUrl 不得重复入库。拒收时原文件保留，last-run.json 的 rejectedDetail 记录 file / id / reason，其余合格文件继续合并。

## 入箱与发布分开

合并器的每次实际提交均带 `[skip netlify]`；没有变更就不提交。入库成功不表示已经上线，正式站目前只在批准后通过手动 Netlify Hook 发布，21:00 发布排程未开启。测试样本不得进入真实入箱。
