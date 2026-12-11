# 上线额度闸门（2026-12-11）

## 一句话规则

一天最多上线**两次**，而且只有**待上线件数 ≥ 6**（卡片+文章+经典净新增）时才用掉一次；件数不够就攒着，等下一个检查时段重新判断。检查本身不花 Netlify 额度，只有构建花。

## 三种检查时段

北京 11:00 / 21:00 / 次日 03:00（cron `0 3,13,19 * * *`）。三个时段共用同一份当日回执，额度不跨日结转。

## 什么能让 Netlify 真的构建

只有两条：

1. **Build Hook**（`NETLIFY_BUILD_HOOK`）——日批发布唯一正式通道，hook 构建不受 ignore 约束。
2. **提交说明里带 `[publish]`**——兜底。只有 hook 被明确拒绝（HTTP 401/403/404/405/410）时，日批才会推这种提交。

其余一切 push（机器人自动合库、补丁应用、回执、文档、选题队列）都会被 `netlify.toml` 的 `ignore` 跳过，**不消耗额度**。退出码是反的：`exit 0` = 跳过，`exit 1` = 继续构建。

同一份 `netlify.toml` 放在仓库根和站点目录两处，base 设在哪边都能生效。

## 想立刻上线

跑 `daily-release` 工作流，把 `verify_only` 取消、把 `force_publish` 勾上。它跳过件数门槛，但**仍然占当天两次之一**；当天已发满两次就不发了。

## 回执里怎么核对

`data/review/daily/<北京日期>.json`：

- `runs[].stage = fire` + `action ∈ {hook, push-fallback, dispatch-unknown}` 记一次已用
- `runs[].observedProduction`（真实观测到的正式部署）与 fire 次数取**大值**，不重复计
- `runs[].budget = { used, limit, left }`
- `runs[].pending = { cards, articles, classics }`

决策值：`trigger`（发）、`no-change`（线上已一致）、`hold-thin`（件数不够，攒着）、`budget-exhausted`（今天两次用完了）、`hold-unreadable`（线上读不到且今天已发过，不重复发）、`verify-only`（手动只核对）。

## 事故对照

2026-12-09 / 12-10 两次额度被烧，都是**非日批的 push 触发了自动构建**（合并提交没带 `[skip netlify]`、撤图脚本推送漏带标记）。闸门上线后这类 push 一律跳过；`[skip netlify]` 继续作为双保险保留。
