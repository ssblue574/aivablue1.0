# Aiva 内容交付、审核与发布手册

仅在实际内容交付、入库/审批或发布核对时读取相关章节。不得用本文件放宽根目录规则。

## 当日计划与实际入库

旧稿不重算入库。查 data/review/card-gaps.json，按 scripts/repair-cards.md 向 codex/aiva-drafts 分支的 repairs 目录单项补证，禁止绕开暂缓、审批或正式发布窗口。

## 1. 每日采编

预检回执标为 blocked 时不得改 ID 另投。原件被旧版快讯标题识别错误拦下时，收稿程序在时效内按原始 blob 完整复查一次，保留原回执，并在同日 receipts 目录的 rechecks/<id>.json 记录复查结果。正式退件、暂缓、已入库及改动后的同名投稿不适用。仍以日报实际入库为准。


北京时间每天的产品（科技、海外品牌、国货自有合计）、前沿资讯、初创雷达、发布快讯各争取 10 条以上，上不封顶。精选另按每天 10 条参考。三条产品线分别跟踪，但不各自硬凑 10 条。初创按天，快讯无硬上限。数据以 data/config/capacity.json 的 daily 为准。selection 只管优先研究的选题量。

每班开工先查 data/inbox/reports/YYYY-MM-DD.json 的 channels。gap 按实际入库计算，writeNow 扣除仍在待审的稿件，只用于安排写作。核对最新主库、退稿、暂缓、送审原稿和当日及次日库存。到达目标后继续处理有独立价值的好题。没有足够证据就保留缺口，不允许用其他栏目抵数、拆分同一事件、篡改日期或跳过图片授权。提交遇阻应保存原文和错误提示，不得绕开授权。

按北京日期和唯一 ID 统计实际入库与实际可见数。计划中的 selected 和 alternates 均是选题。不得拆分同一事件、重复同款或降低证据要求凑数。数量不限制时，审核要求仍逐件适用。

## 图片：本机不下载，交流水线

- 稿子里 `image` 字段留空，只写 `imageSourceUrl`、`imageCredit`、`imageLicenseUrl`。
- 图片二进制由合库流水线在 GitHub Actions runner 上抓取、转 1200px webp、落盘到 `public/images/cards/<id>.webp`。
- 本地只验两件：`imageSourceUrl` HEAD 200 且 content-type 是图片；`imageLicenseUrl` 可读并写明许可与作者。
- 抓图失败属流水线问题，不算卡片不合格。只有「许可页读不到」或「直链不是图片」才算卡失败。

## 投稿与审核

- 定时采编只在本仓 codex/aiva-drafts 分支新增 submissions/YYYY-MM-DD/<id>.json，目录为北京投递日（今天或明天），一条完整原稿一个文件。最多五份一批，原稿不附评级、审批或豁免。不得从投稿分支合并代码或直接更新 main。
- 先核对 main 和投稿分支的既有记录。收稿由 main 上的 merge-inbox 执行。只读回执 data/queue/receipts/YYYY-MM-DD/<id>.json 的 queued 表示预检过关，blocked 表示未收。预检后原件进入 data/queue/reserve，日期到达后转 data/inbox 逐项审核，只有真实入库才算产出。自动审批拒绝的文件不得换通道重投。
- 按 channels.<频道>.writeNow 优先补当天缺口。滞留、退件和缺图均不得抵数。当天达标后继续做有价值的新稿，并按 reserveGap 补次日仍在有效期内的备稿，及时事件不压稿，避免集中堆在一家厂商或一种用途。次日每栏按一天用量准备，合格稿不封顶。库存以次日只读预检为准，入库仍须通过来源与实图复核。
- 新产品走逐稿自动审核。入库后 data/review/product-gates/<id>.json 保存原稿、卡片、图片指纹和运行编号。历史追溯采用当次合并提交作为依据。自动回执不代表人工签字或 A 级评级。
- 人工审批记录只追加到 data/review/approvals.json 或 approvals.d，不改原记录。story 补丁仍须按审批规则验收。人工记录包含 id、version、candidateSha256、approvedAt、approvedBy、admissionMode、channel、approvedFile。
- `candidateSha256` 必须用文件原始字节算：先把稿推到分支，再 `git show <sha>:<path> > /tmp/x && sha256sum /tmp/x`。不要自己重新序列化再算，差一个换行字节就会被拒。

## 发布及回执

- 合库提交信息用 `content: 自动合并 ...`，并带 `[skip netlify]`。
- 北京时间 09:00 和 21:00 各检查一次，只允许在对应小时内由该时段的定时任务发布。每天最多两次，错过窗口顺延。
- 与正式站相比，至少积累 10 个新增或发生实质更新的不同 ID 才能发布。精选双份去重，移除、重排和内部时间戳不计数。
- 唯一自动部署入口为 daily-release 的构建钩子。手动执行只核对。禁止强制发布，禁止用提交标题绕行。
- 每日进度见 `data/inbox/reports/YYYY-MM-DD.json`。各栏目独立计数，超产不抵其他栏目。候选、稿件、明确评级、入库和线上数据分开核对。
- 完整备稿存放在 `data/queue/reserve/YYYY-MM-DD/<id>.json`。北京日期到达后优先补更新少的栏目，超出参考数仍可取稿。每轮最多 5 条，分批复审。原稿保留，退稿不得改 ID 重投。图权或价格证据不全的产品先补证，不用商品页代填授权。

## 6. 禁止项

- 禁止把 md / json 清单当产出交付。
- 禁止用「盘点、待核、换线、下一轮再看」代替交付。
- 禁止改写 `approvals.json` 里的既有记录。
- 禁止本机下载图片，禁止提交 webp 二进制。
- 禁止绕过对应的审核。发布前按正式站对比新增和变更产品。暂缓记录、逐件凭据、原稿、价格和图权等有异常就暂停本批。补证后需重新核验，不能把补证当作自动解除暂缓。
- 禁止自行给任务降标（例如「本轮先盘点」）。

## 7. 回执格式

逐栏按实际件数列出。产品每行 7 列。

`id | 名称 | 图直链(有/无) | 许可页(有/无) | 参数条数 | 价格 | pass/fail`

末尾附：commit sha、新增 inbox 文件数、主库 cards / articles 数。

## 部署去重

- 任何推到 main 的提交，只要不打算当天上线，标题必须带 `[skip netlify]`；工作流自动提交同样要带。
- 合并 PR 时，merge commit 标题必须带 `[skip netlify]`。
- 真正上线只走 daily-release 的构建钩子。触发前先把预留记录写入 main，额度按触发预留和实际正式部署取大值。未知结果不重复触发。
- 一轮里要合并的内容，等当轮全部入库完成再合并，别让 PR 合并提交和合库提交前后脚各触发一次。

禁止使用 `[skip ci]` 跳过 GitHub Actions。技术闸门通过不代表用户已审批。仅按真实授权追加记录，未授权不得代签或发布。
