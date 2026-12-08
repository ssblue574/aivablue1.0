# 新品官方渲染图（非实拍）

只有发现新品产品稿可以用 `imageStatus: "official-render"`。把厂商新闻稿或官方商城的那一页填入 `sourceUrl`，实际对应的公开图片地址填 `imageSourceUrl`，署名填 `imageCredit`（如 `Apple Newsroom`）。名单按厂商配对页面域名、页面路径及图片域名。首发新闻稿必须能读到，并列出同一张图。仓库闸门保留三独立来源、站内真图片、正文、审批和文件指纹规则。

可在稿件提供 `coverEvidence`（每项包含 `sourceUrl`、`imageSourceUrl`、`imageStatus`、`imageCredit`）指出已核的候选封面。尺寸只验证文件可用，不能区分实拍与渲染；每张的类型须与相应出处对上。脚本会在已核图片中优先实拍，没找到再用同官方原页的渲染图；不根据文件名猜测。预检得到的图仍需核对是否为同一产品、配置、市场及可用范围。
