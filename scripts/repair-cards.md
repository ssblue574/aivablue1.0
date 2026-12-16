# 存量卡片补录

在合库完成后运行 `node scripts/repair-cards.mjs --write`。命令从受信任的主分支执行，只读取本地引用 `refs/remotes/origin/codex/aiva-drafts` 的 Git 对象。工作流要先取到该引用。没有投稿引用时只盘点库存。去掉 `--write` 可预览，不改文件。测试命令为 `node --test scripts/tests/repair-cards.test.mjs`，只用临时 Git 仓库和模拟网页。

写入后由既有工作流收集以下路径。脚本不会推送或部署。

- 应用目录的 `public/editorial-supplements.json` 保存已确认的补充字段。保留顶层 `standaloneVideos`，投稿不能添加或改写它。
- `data/review/card-gaps.json` 保存北京日期、`summary`、`byChannel`、仍有缺项的 `items` 及投稿核验结果 `repairs`。
- `data/review/card-repairs/<id>/<slug>.json` 是不可覆盖的单件回执，记录原分支提交、文件路径、Git blob、状态及依据。第一次有投稿才创建这个目录。

## 阅读缺项

按栏目与 ID 统计。经典稿在 cards 和 classics 同时出现时计一次。目录卡与文章可能共用一个 ID，两处分别按各自结构检查，独立条数看 `summary.uniqueIds`。总量见 `summary.total`，各字段计数见 `summary.missing`。同一条可缺多个字段。

`withCoreGaps` 不含仅缺视频、大陆价格或购买链接的条目。缺素材表示需要核实，不能据此认定产品已在中国大陆上市、原作者已授权或活动确有视频。只有实际举办的发布会才适合标记 launch，未标记不算缺陷。图源、署名、授权页和站内图片分别盘点。来源字段检查的是安全链接形式，脚本只对本轮投稿联网，不会每轮重抓整个库。库存盘点不替代内容评审、图片审核或既有产品准入凭据。

## 提交一项可查证的补充

在 `codex/aiva-drafts` 新增 `repairs/<id>/<slug>.json`。ID 应与已入库条目完全一致，slug 用小写字母和数字，以单连字符分隔，例如 `20261213-price-01`。普通 UTF-8 JSON 文件最大 12 KiB，一份一个字段。证据原文应是官网正文中可直接查见的连续短句，6 至 450 个字符，页面多余空白按一个空格计。不要提交跟踪参数、隐私信息、审核标记或账号凭据。

下例只展示结构，示例域名不可提交。

```json
{
  "version": 1,
  "id": "sample-01",
  "field": "chinaPrice",
  "value": {
    "value": 1999,
    "currency": "CNY",
    "sourceUrl": "https://brand.example/cn/products/sample-01",
    "checkedOn": "2026-12-13"
  },
  "evidence": {
    "url": "https://brand.example/cn/products/sample-01",
    "quote": "Sample 01 人民币 1,999 元"
  }
}
```

| field | value | 自动补录依据 |
| --- | --- | --- |
| chinaPrice | 如上例 | 厂商中国大陆商店在售页，引用中有唯一且一致的人民币标价。checkedOn 为北京时间今天或前两天。海外折算价、套装近似价均不采用。 |
| purchaseLinks | `[{"name":"官方商店","url":"https://brand.example/cn/products/sample-01","market":"中国大陆"}]` | 一次一个厂商自营商品页，与 evidence.url 完全一致。地区限已核原销售市场或可核实的中国大陆。 |
| video | `{"url":"https://www.youtube.com/watch?v=abcdefghijk","title":"视频准确标题","source":"原卡的来源署名","occurredAt":"2026-12-13"}` | evidence.url 必须是原卡的受信官方原文。视频来自该页播放器、该页明确链接的同主机或受支持平台。已入库的技术演示也允许已核实的发布主体与官网域名组合，须同日的署名新闻稿、相同活动证据、已核来源清单及原文直链。目标页必须可访问，标题和视频元数据相符，日期与原卡一致。 |
| launch | `true` | 官方原文明确表述当天已举行发布会，含 ISO 日期或对应 Event 结构化数据。仅发布产品、预告活动或开始预订不足以标记。 |
| request | `{"field":"image","note":"已找到原图作者与新闻许可页，需核实对应型号。"}` | 只给缺项建待审记录。evidence.url 与 quote 保存补证线索，不会自动修改原图、正文、来源、价格凭据或审批。 |

购买和价格核验要求现有品牌与预先核定的精确域名匹配。通用核验需要同型号的 Product 结构化数据、唯一的 Offer、市场币种及 InStock 证据。仅补大陆价时，Apple 单一配件另可用原卡官方美版货号与大陆同款地区后缀交叉核对。必须有大陆个人商店的单品结构化全价、同名同货号静态页面、24 小时内供货与可用购买按钮。引文须在页面上连续出现，含品名、RMB 全价和按钮文字。多规格、预售、缺货、仅有埋点数字、只有按钮都不接收。只读取网页，绝不执行脚本或提交订单。多规格报价、无法核对的型号、仅由脚本动态加载的内容或未经核准的商店交人工核验。视频平台支持 YouTube 与哔哩哔哩标准观看链接。链接仅接受 HTTPS，拒绝任意跳转、凭证、短链和非公开地址。审核时还需核对第三方平台的实际账号及播放权。

## 处理回执

每轮最多处理 8 份新申请。已有有效字段和暂缓条目不可覆盖。成功补项记作 `applied`，只写入补充文件。证据待核、网络失败和人工补证记作 `review`。路径、结构不符或字段冲突记作 `blocked`。剩余新件记作 `deferred`，留给下一轮。

已登记原件不能原地改动。重复读取相同文件沿用原回执，不重复联网或改写。确需修订时先核对原回执原因，准备新的证据和新的 slug。未解决的原文、授权和图片缺口继续留在报告中，由原审核流程处理。

对网页弹窗式演示，填可打开的具体演示页及原始页面标题，保留原卡署名。当前支持 Jinbay 在 PR TIMES 的已登记主体指向 jinbay.co.jp 具体用例页。还须精确匹配本页播放按钮、对话框、同站公开播放器声明和视频资源的响应头。只做静态解析，不执行外部代码。预告、跳转、演示列表和其它同站视频均不得代替。
