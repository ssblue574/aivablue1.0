import type { RuntimeCard } from './editorialRuntime';

export type DimensionModel = {
    shape: 'clock' | 'watch' | 'handheld' | 'envelope';
    size: [number, number, number]; // horizontal, vertical, depth in the illustrated view, in mm
    scope: string;
    source: string;
};
export type ProductVisual = {
    model?: DimensionModel;
    fact?: {label: string; value: string};
};
type Input = Pick<RuntimeCard, 'id' | 'kind' | 'specs' | 'sourceUrl' | 'imageStatus' | 'name' | 'model'>;

// The three editorial drawings have checked variants and axis order. If the
// specification or the source changes, fall back to text until re-reviewed.
const drawings = {
    'balmuda-the-clock-dsc01-jp': {
        name:'BALMUDA The Clock 氛围声光桌钟', label:'尺寸', archiveModel:'The Clock DSC01 系列',
        shape:'clock', url:'https://www.balmuda.com/jp/the-clock/spec',
        spec:'75 × 36.5 × 105 mm（含环）', size:[75,105,36.5], scope:'桌钟外廓，含顶环',
    },
    'huawei-watch-gt6-46mm-cn': {
        name:'HUAWEI WATCH GT 6（46 mm）', label:'表体', archiveModel:'HUAWEI WATCH GT 6（46 mm）',
        shape:'watch', url:'https://consumer.huawei.com/cn/wearables/watch-gt6/specs/',
        spec:'46×46×10.95 mm', size:[46,46,10.95], scope:'46 mm 版表体，不含表带',
    },
    'panic-playdate-us': {
        name:'Panic Playdate 手摇掌机', label:'尺寸', archiveModel:null,
        shape:'handheld', url:'https://help.play.date/hardware/the-specs/',
        spec:'76×74×9 mm', size:[76,74,9], scope:'掌机外廓，按标称尺寸绘制',
    },
} satisfies Record<string, {name:string; label:string; archiveModel:string|null; shape: DimensionModel['shape']; url:string; spec:string;
    size:DimensionModel['size']; scope:string}>;

const envelopeLabels = /^(?:尺寸|表体|表壳尺寸|机身尺寸|整机尺寸|外形尺寸|外廓尺寸|收起尺寸|包体外形)$/;
function modelFor(card:Input): DimensionModel | undefined {
    const source=card.sourceUrl;
    if (!source || !/^https:\/\//i.test(source)) return;
    try {
        const u=new URL(source);
        if (u.username || u.password || !u.hostname.includes('.') || u.port) return;
    } catch { return; }
    const candidates=card.specs?.filter(s=>envelopeLabels.test(s.label)) ?? [];
    if(candidates.length!==1) return;
    const {label,value}=candidates[0];
    if(Object.hasOwn(drawings,card.id)){
        const spec=drawings[card.id as keyof typeof drawings];
        // The validated editorial archive can add the exact model to older cards.
        const matched = !card.model || card.model===spec.archiveModel;
        if(source===spec.url && matched && card.name===spec.name && label===spec.label && value===spec.spec) {
            return {size:spec.size,shape:spec.shape,scope:spec.scope,source};
        }
        return;
    }
    // Require one complete dimension row. Do not combine values from different
    // variants, infer thickness from the display, or treat a package as the device.
    if(typeof value!=='string'||value.length>96) return;
    const match=value.trim().match(/^(宽)?\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?\s*[×xX*]\s*(深)?\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?\s*[×xX*]\s*(高)?\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)(，含提手)?$/i);
    if(!match || Boolean(match[1])!==Boolean(match[4]) || Boolean(match[4])!==Boolean(match[7]))return;
    const unit=(u:string)=>/^(?:cm|厘米)$/i.test(u)?10:1;
    const factor=unit(match[9]);
    if([match[3],match[6]].some(u=>u && unit(u)!==factor))return;
    const [a,b,c]=[match[2],match[5],match[8]].map(n=>Math.round(Number(n)*factor*1000)/1000);
    if([a,b,c].some(n=>!Number.isFinite(n)||n<0.1||n>20000))return;
    return {shape:'envelope',size:match[1]?[a,c,b]:[a,b,c],source,scope:label+(match[10]||'')};
}

// This is a display enhancement for existing cards, never a source, a change
// to imageStatus, a ranking bonus or a publication/rights decision.
export function productVisualFor(card?:Input): ProductVisual | undefined {
    if(!card || card.kind!=='product') return;
    const model=modelFor(card);
    if(model)return {model};
    if(card.imageStatus!=='fallback')return;
    const facts=(card.specs??[]).filter(s=>s.label?.trim() && s.value?.trim()
        && s.label.length<=12 && s.value.length<=32 && !/未核|未知|待核|https?:|未公开|未披露|暂无|^[-—]$/.test(s.value));
    const fact=facts.find(x=>/\d/.test(x.value) && x.value.length<=17) || facts[0];
    return fact ? {fact} : undefined;
}
