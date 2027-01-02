// This module reads review results only. It never fetches an asset or approves a submission.
const filled = value => typeof value === 'string' && value.trim().length > 0
const isDay = day => {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day
}
const beijingDay = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date())

function https(value) {
  if (!filled(value)) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.')) return null
    url.hash = ''
    return url.href
  } catch { return null }
}

function licenseGaps(asset, day, isPhoto, productUrl) {
  const gaps = []
  const license = https(isPhoto ? asset.imageLicenseUrl : asset.licenseUrl)
  const key = url => https(url)?.split('?')[0].replace(/\/$/,'')
  if (!license || key(license) === key(productUrl) || (isPhoto && key(license) === key(asset.imageSourceUrl))) gaps.push('缺独立许可凭据')
  if (asset.verified !== true) gaps.push('授权范围未核实')
  if (asset.revoked != null && asset.revoked !== false) gaps.push('授权已撤销或状态不明')
  const perpetual = asset.perpetual === true && asset.validThrough == null
  if (!isDay(asset.validFrom) || (!perpetual && !isDay(asset.validThrough)) ||
      (asset.perpetual === true && !perpetual)) gaps.push('授权期限不明')
  else if (asset.validFrom > day || (!perpetual && asset.validThrough < day)) gaps.push('不在授权期内')
  const grants = Array.isArray(asset.grants) ? asset.grants : []
  const purpose = isPhoto ? 'product-card' : 'product-detail'
  if (!grants.includes(purpose)) gaps.push(isPhoto ? '缺产品卡片用途许可' : '缺产品详情用途许可')
  if (!grants.includes('online-display')) gaps.push('缺网络传播许可')
  if (!isPhoto && !grants.includes('model-distribution')) gaps.push('缺模型分发许可')
  return gaps
}

function geometryVerified(geometry) {
  const mm = geometry?.dimensionsMm
  return geometry?.verified === true && !!https(geometry.sourceUrl) &&
    Array.isArray(mm) && mm.length === 3 && mm.every(n => Number.isFinite(n) && n >= 0.1 && n <= 20000)
}

export function triage(row, day = beijingDay()) {
  if (!filled(row?.id) || row.id !== row.id.trim()) throw Error('每条样本须有无首尾空格的 ID')
  if (!isDay(day)) throw Error('请填写有效的北京日期 YYYY-MM-DD')
  const { id, facts, geometry } = row
  const photo = row.photo ?? {}
  const model = row.model ?? {}
  const factGaps = []
  if (facts?.verified !== true) factGaps.push('产品事实尚未全部核验')
  if (!filled(facts?.reviewRef)) factGaps.push('缺独立事实审核记录')
  if (facts?.gaps !== undefined && (!Array.isArray(facts.gaps) || !facts.gaps.every(filled))) {
    factGaps.push('事实缺项格式不明')
  } else if (facts?.gaps) factGaps.push(...facts.gaps)

  const sourceGaps = []
  if (!https(photo.imageSourceUrl) || photo.assetMatched !== true) sourceGaps.push('缺已核对同款的原图来源')
  if (!filled(photo.imageCredit)) sourceGaps.push('缺图片署名')
  const rightsGaps = licenseGaps(photo, day, true, row.sourceUrl)
  const editGaps = Array.isArray(photo.grants) && photo.grants.includes('edit') ? [] : ['缺抠图及再编辑许可']
  const photoGaps = row.photo == null ? ['未提供原图证据'] : [...sourceGaps, ...rightsGaps, ...editGaps]

  const modelGaps = row.model == null ? ['未提供第三方模型'] : licenseGaps(model, day, false, row.sourceUrl)
  if (row.model != null && (!filled(model.assetRef) || model.assetMatched !== true)) modelGaps.push('缺同款模型标识或匹配记录')
  if (row.model != null && !filled(model.credit)) modelGaps.push('缺模型署名')
  const hasGeometry = geometryVerified(geometry)
  const queue = factGaps.length ? 'facts-gap' : sourceGaps.length ? 'source-gap'
    : rightsGaps.length ? 'rights-gap' : editGaps.length ? 'edit-gap' : 'cutout-review'
  const card = factGaps.length ? 'hold' : !photoGaps.length ? 'cutout'
    : hasGeometry ? 'parameter-diagram' : 'infographic'
  const detail = factGaps.length ? 'hold' : !modelGaps.length ? 'licensed-3d'
    : hasGeometry ? 'parameter-3d' : 'static'
  const next = factGaps.length ? '先补事实并重新核验，暂停制图。' : ({
    cutout: '核对授权原件、署名与抠图边界，仅送编辑复核。',
    'parameter-diagram': '禁用原图，按核实尺寸独立绘制并标明参数示意。',
    infographic: '禁用原图，仅将已核事实排成信息图。'
  })[card] + ({
    'licensed-3d': '独立复核模型分发条款和署名。',
    'parameter-3d': '只建尺寸示意体，不猜测外观。',
    static: '详情保留静态图，待补尺寸或模型凭据。'
  })[detail]
  return { id, queue, card, detail, factGaps, photoGaps, modelGaps, next }
}

export function triageBatch(rows, day = beijingDay()) {
  if (!Array.isArray(rows) || !isDay(day)) throw Error('请输入 JSON 数组和有效的北京日期 YYYY-MM-DD')
  const items = rows.map(row => triage(row, day))
  if (new Set(items.map(item => item.id)).size !== items.length) throw Error('同一批次存在重复 ID')
  const counts = { 'facts-gap': 0, 'source-gap': 0, 'rights-gap': 0, 'edit-gap': 0, 'cutout-review': 0 }
  for (const item of items) counts[item.queue]++
  return { dryRun: true, day, counts, items }
}

// The untrusted, local review file must also be safe to render in the desk.
// Decisions are computed from its evidence, never from stored queue labels.
export function validReviewFields(r) {
  const obj=o=>o && typeof o==='object' && !Array.isArray(o)
  const str=s=>s==null || typeof s==='string'
  const flags=(o,...keys)=>keys.every(k=>o[k]==null || typeof o[k]==='boolean')
  if(!obj(r?.facts) || typeof r.facts.reviewRef!=='string' || typeof r.facts.verified!=='boolean' ||
    !Array.isArray(r.facts.gaps) || !r.facts.gaps.every(filled)) return false
  for(const asset of [r.model,r.photo]){
    if(asset==null)continue
    if(!obj(asset) || !Array.isArray(asset.grants) || !asset.grants.every(filled) ||
      !flags(asset,'verified','assetMatched','revoked','perpetual') ||
      ![asset.imageSourceUrl,asset.imageCredit,asset.imageLicenseUrl,asset.licenseUrl,
        asset.credit,asset.assetRef,asset.validFrom,asset.validThrough].every(str)) return false
  }
  const g=r.geometry
  if(g!=null && (!obj(g)||!str(g.sourceUrl)||!flags(g,'verified')||
    !Array.isArray(g.dimensionsMm)||g.dimensionsMm.length!==3||
    !g.dimensionsMm.every(n=>n===null || Number.isFinite(n)))) return false
  const f=r.metric
  if(f!=null && (!obj(f)||!flags(f,'verified')||![f.label,f.value,f.sourceUrl].every(str))) return false
  return true
}

// Transfer only text and numbers into the original-art canvas. No raw file,
// license form, grant, imported SVG, image URL or third-party mesh enters it.
export function originalDraft(row, day) {
  if (triage(row,day).factGaps.length) return null
  if (geometryVerified(row.geometry)) return {dimensions:[...row.geometry.dimensionsMm]}
  const f=row.metric
  if (f?.verified!==true || !https(f.sourceUrl) || !filled(f.value) || !filled(f.label) ||
    f.label.length>12 || f.value.length>32 || /未核|未知|待核|https?:|未披露|未公开|暂无|[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/i.test(f.label+f.value)) return null
  return {label:f.label,value:f.value}
}
