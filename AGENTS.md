# Aiva 内容产出与验收口径（本文件优先级最高，开工必读）

这份文件只回答一个问题：一张卡怎么算做成、怎么算没做成。与其它说明冲突时，以本文件为准。

## 1. 每日目标

五条线各 10 张合格卡，共 50 张：科技、海外品牌、国货自有、资讯、精选。

达标数只算「可入库」的卡。按「盘点」「待核」「先看一遍再说」交的东西一律计 0。

## 2. 一张卡合格需同时满足 6 项（缺任一项即不合格，不计入 10 张）

1. 名称 + 一句话卖点（gist）
2. 功能说明 ≥ 3 条
3. 核心参数 specs 4–8 条，每条 label / value 都非空
4. 价格：value + currency，且 priceSourceUrl 是官方渠道可读页
5. 可读来源 ≥ 3 条，其中至少 1 条官方或权威
6. 图片三件套：imageSourceUrl（图片直链）+ imageCredit（作者 / 来源 / 许可）+ imageLicenseUrl（许可页可读）

## 2b. 资讯线口径（2026-12-09 放宽，代码已同步）

- intel：正文 ≥ 500 字，独立链接 ≥ 2 条，其中至少 1 条为官方口径（厂商公告 / 监管文件 / 官方博客）。
- flash：沿用快讯原门槛，不在此列。
- 低于 500 字或独立链接不足 2 条仍会被拒；同一条链接重复贴不算独立来源。

## 3. 图片：本机不下载，交流水线

- 稿子里 `image` 字段留空，只写 `imageSourceUrl`、`imageCredit`、`imageLicenseUrl`。
- 图片二进制由合库流水线在 GitHub Actions runner 上抓取、转 1200px webp、落盘到 `public/images/cards/<id>.webp`。
- 本地只验两件：`imageSourceUrl` HEAD 200 且 content-type 是图片；`imageLicenseUrl` 可读并写明许可与作者。
- 抓图失败属流水线问题，不算卡片不合格。只有「许可页读不到」或「直链不是图片」才算卡失败。

原因：`scripts/merge-inbox.mjs` 第 164 行 `entry.image ?? await localizeImage(entry.imageSourceUrl, id)` 已内置 runner 取图。本机强行下载会造成假失败——2026-12-09 有 27 张就是这样被误判的。

## 4. 稿子要落成文件，不是聊天附件

- 成稿 = `data/inbox/<YYYY-MM-DD>-<id>.json`，一条一个文件。
- 审批记录追加到 `data/review/approvals.json`（当前 18 条）。只能追加，不许整份覆盖，否则会抹掉历史审批。
- 必填字段：`id` / `version` / `candidateSha256` / `approvedAt` / `approvedBy` / `admissionMode` / `channel` / `approvedFile`。产品卡用 `admissionMode: manual-pilot`，`channel: product`。
- `candidateSha256` 必须用文件原始字节算：先把稿推到分支，再 `git show <sha>:<path> > /tmp/x && sha256sum /tmp/x`。不要自己重新序列化再算，差一个换行字节就会被拒（2026-12-09 Atari 卡因此被拒过一次）。

## 5. 提交与发布

- 合库提交信息用 `content: 自动合并 ...`，并带 `[skip netlify]`。
- 北京时间 09:00 和 21:00 各检查一次，只允许在对应小时内由该时段的定时任务发布。每天最多两次，错过窗口顺延。
- 与正式站相比，至少积累 10 个新增或发生实质更新的不同 ID 才能发布。精选双份去重，移除、重排和内部时间戳不计数。
- 唯一自动部署入口为 daily-release 的构建钩子。手动执行只核对。禁止强制发布，禁止用提交标题绕行。
- 每日进度见 `data/inbox/reports/YYYY-MM-DD.json`。每线独立计数，超产不抵其他栏目。候选、稿件、明确评级、入库和线上数据分开核对。
- 完整备稿存放在 `data/queue/reserve/YYYY-MM-DD/<id>.json`。北京日期到达后仅按缺口取稿，仍走正式闸门。原稿保留，退稿不得改 ID 重投。图库或价格证据不全的产品先补证，不用商品页代填授权。

## 6. 禁止项

- 禁止把 md / json 清单当产出交付。
- 禁止用「盘点、待核、换线、下一轮再看」代替交付。
- 禁止改写 `approvals.json` 里的既有记录。
- 禁止本机下载图片，禁止提交 webp 二进制。
- 禁止未经审批记录就入库或上线。
- 禁止自行给任务降标（例如「本轮先盘点」）。

## 7. 回执格式

五条线各 10 行，每行 7 列：

`id | 名称 | 图直链(有/无) | 许可页(有/无) | 参数条数 | 价格 | pass/fail`

末尾附：commit sha、新增 inbox 文件数、主库 cards / articles 数。

## 8. 当日基线（2026-12-09 收工时）

- 线上：210 张卡 / 52 篇文章
- 主库：222 张卡 / 52 篇文章（12 张已入库、待次日槽位一次性上线；另有 5 份卡在图片源 429，仍在 inbox 每 30 分钟自动重试）
- 审批记录：40 条主文件 + 1 条 `data/review/approvals.d` 追加分片
- 当日拒收：佳能 R6 V 套装、富士 instax mini Evo Cinema、尼康 Z5IIC、索尼 α7R VI（可读来源不足 3 条）；大疆 Pocket 4P 补原卡（目标卡占位图 + market 与 id 地区不一致，待单开补原卡放行规则）

## 9. 合并与部署纪律（2026-12-09 事故复盘）

- 任何推到 main 的提交，只要不打算当天上线，标题必须带 `[skip netlify]`；工作流自动提交同样要带。
- 合并 PR 时，merge commit 标题必须带 `[skip netlify]`。2026-12-09 20:56 那次事故就是合并提交没带，Netlify 自动构建把当天第二次部署额度烧掉，构建的还是合并前那版 210 张，12 张入库卡一张没上线。
- 真正上线只走 daily-release 的构建钩子。触发前先把预留记录写入 main，额度按触发预留和实际正式部署取大值。未知结果不重复触发。
- 一轮里要合并的内容，等当轮全部入库完成再合并，别让 PR 合并提交和合库提交前后脚各触发一次。
