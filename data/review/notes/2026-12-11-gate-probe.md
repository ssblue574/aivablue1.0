# 闸门探针

这个提交故意**不带** `[skip netlify]`、也**不带** `[publish]`，用来验证 `netlify.toml` 的 `ignore` 是否真的把普通 push 拦在构建之前。

预期：Netlify 侧显示 skipped，站点内容不变（222 卡 / 57 文），额度不消耗。
验证后会在下一次正常提交里删掉这个文件。
