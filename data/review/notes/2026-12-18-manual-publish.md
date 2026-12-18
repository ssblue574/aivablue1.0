# 2026-12-18 手动发布记录

- 触发：北京时间 09:56（GitHub commit c1f3c67 推送即触发一次性 workflow），09:57 线上生效。
- 原因：今日 09:00–09:59 窗口没有任务到达；`scripts/daily-release.mjs` 的 `inWindow` 要求排班名小时等于北京实际小时，10 点之后才到的 09:00 任务必然 hold-window，无自动路径可发。站长明确要求「帮我上线」。
- 方式：`.github/workflows/_oneshot-publish.yml`（一次性）直接 POST `NETLIFY_BUILD_HOOK`，确认线上变化后删除该文件（commit d5f4021）；未改动 `netlify.toml`、未改动发布门禁、未改 `editorial-runtime.json`。
- 线上 counts：340 / 268 / 153 → 347 / 286 / 160（+7 卡 / +18 文 / +7 经典 = 32 条）。
- 发布内容：产品卡 0；经典镜像卡 7；前沿资讯 11 + 初创雷达 7；精选 7。产品复核无阻断（`products.blocked` 为空，且待发队列中无产品卡）。
- 影响：本次未写入 `data/review/daily/2026-12-18.json`，该回执的 `lastRelease` 仍为空、当日发布预算仍记 0 / 2。今晚 21:00 的日批会读到「线上与主库一致」而判 `no-change`，不会重复发；当日之后新入库的稿若不足 10 条则 `hold-thin`。
- 待处理：产品线今日仍为 0 张；`国货自有` 线仍为 0；发布快讯连续三日全为软件 / AI 演示。
