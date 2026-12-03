# Aiva 新增产品审批边界

只适用于待发行产品。原有产品正文、规格、渠道的同 ID 补充仍归 story；该路径不得创建卡。情报、初创和写入探针流程不变。此分支没有真实候选、登记、批准记录或正式库变化。

1. 草稿应为 `data/candidates/*.json` 中的 `channel: product`，稳定 slug `id` 和明确的 `reviewVersion: v1`。收集方需保存正式上市或官方计划日期、同市场可验证报价/渠道/交付、同型号真实需求、质量风险与核验日期。证据格式见 `product-approval.test.mjs`；测试事实不是线上证据。当前先按现行正式首送审三自然月处理，3–6 个月规则冲突时保留在待补证，不迁移或重写现有六个月展示规则。URL/字段核验不是访问商家、购买或核验第三方事实的替代。
2. 确有证据且通过人工预审后，在受控审核提交中新增 `data/review-versions/<id>/<vN>.json`：`{id,reviewVersion,candidateSha256}`。用 `candidateDigest` 计算整个候选的规范 SHA-256：对象键排序，保留数组顺序。登记提交需要保留下来且不得重写；同版本任何字段改变须进下一版本，不重新盖掉原 hash。
3. 可用 `node scripts/list-candidates.mjs --json` 获取只读数据，或 `--stdout` 生成只读 Markdown；默认只写 `data/review/YYYY-MM-DD.md`。无证据、无版本锁、重复或已发布不可主动请求批准。已确认批准但未执行归 approved，不重复询问；异常或已撤回回执归 blocked。发报告时固定准确的候选/登记仓库提交与 digest，展示 `编号/vN`，不根据位置或模糊回复做判断。
4. 只有看到了用户在可信聊天中的精确批准回复，审核操作者才能记录 `data/approvals/<id>/<vN>.json`，字段为 `id,reviewVersion,candidateSha256,decision:"approve",sourceMessageId,approvedAt`。引用真实相应 ChatGPT 消息 ID，不存正文或个人资料。优先按用户最新明确纠正修订尚未发行的决定；可将尚未发行的现行记录标为 `decision:"withdraw"`，保留 Git 审计历史。没有匹配的回复、否定、提问、含混或版本更换均不得批准。审批者和采集者的信任边界是这里的两个专用目录：发布组织应限制权限并人工审阅这些路径，不授予采集者写权或直推主分支。脚本不能独立验证一个引用确由账号所有者发送；必须先在聊天验证发送者、确切内容和报告中绑定的候选版本。
5. `node scripts/promote-approved-product.mjs <id> <vN>` 只拷贝已获批准且还与当前候选/锁一致的版本，保留候选源；不执行发布。审批、复核和入队可以一起提交至经审查的专用分支，不把此工具直接拿去推 main。入库时合并器在下载图片或写正式库前再核对，并继续去重。去重按 ID 和精确来源。有冲突、缺记录、影响已批准内容、版本过窗、执行未上线均如实记录；进入队列不等于发布。

测试：`node --test scripts/product-approval.test.mjs`。测试完全在临时目录，假图片下载和转换，未访问产品库。
