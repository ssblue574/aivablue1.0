import React, { useRef, useState } from 'react';
import { Box, Minus, Plus, RotateCcw, Rotate3D, Ruler } from 'lucide-react';
import { productVisualFor, type DimensionModel, type ProductVisual } from '../data/productVisual';
import type { RuntimeCard } from '../data/editorialRuntime';
import { DimensionDrawing, originAngle } from './DimensionDrawing';
import './ProductVisual.css';

// This artwork is computed from the published specification. It is deliberately
// separate from the image URL and cannot make a fallback count as an approved photo.
export function ProductPlate({visual}: {visual: ProductVisual}) {
    const {model, fact}=visual;
    if(model) return <div className="av-plate" data-visual={model.shape} aria-hidden="true">
        <DimensionDrawing model={model}/>
    </div>;
    if(!fact) return null;
    return <div className="av-plate av-fact" data-visual="fact" aria-label={fact.label+' '+fact.value}>
        <div className="av-fact-inner">
            <div className="av-fact-label">{fact.label}</div>
            <div className={'av-fact-value'+(fact.value.length>13?' av-fact-long':'')}>{fact.value}</div>
            <div aria-hidden="true" className="av-ticks" />
        </div>
    </div>;
}

export function ViewHint() {
    return <span data-dimension-hint="" className="av-hint"><Box aria-hidden="true" size={13}/>3D</span>;
}

const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
function InteractiveModel({model,name}:{model:DimensionModel; name:string}) {
    const [view,setView]=useState(originAngle);
    const [mode,setMode]=useState<'free'|'front'|'side'>('free');
    const drag=useRef<{x:number;y:number;id:number}|null>(null);
    const [x,y,z]=model.size;
    function preset(which:typeof mode) {
        setMode(which);
        setView(which==='free'?originAngle:{yaw:which==='side'?90:0,pitch:0,zoom:1});
    }
    function rotate(dx:number,dy:number) {
        setMode('free');
        setView(v=>({...v,yaw:(v.yaw-dx)%360,pitch:clamp(v.pitch+dy,-76,76)}));
    }
    function zoom(delta:number) {
        setView(v=>({...v,zoom:clamp(v.zoom+delta,.72,1.45)}));
    }
    const size=x+' × '+y+' × '+z+' mm';
    const envelope=model.shape==='envelope';
    return <>
        <div className="av-stage" data-active-view={mode}>
            <div className="av-control" tabIndex={0} role="group"
                aria-label={name+' 3D 示意，'+model.scope+'。图中三个方向为 '+size+'。方向键旋转，加减键缩放，数字 0 复位。'}
                onPointerDown={e=>{
                    if(e.button!==0 || drag.current)return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current={x:e.clientX,y:e.clientY,id:e.pointerId};
                }}
                onPointerMove={e=>{
                    const last=drag.current;
                    if(!last || e.pointerId!==last.id)return;
                    rotate((e.clientX-last.x)*.55,(e.clientY-last.y)*.45);
                    drag.current={x:e.clientX,y:e.clientY,id:e.pointerId};
                }}
                onLostPointerCapture={()=>{drag.current=null}}
                onKeyDown={e=>{
                    const move:Record<string,[number,number]>={ArrowLeft:[-15,0],ArrowRight:[15,0],ArrowUp:[0,10],ArrowDown:[0,-10]};
                    if(Object.hasOwn(move,e.key)) rotate(...move[e.key]);
                    else if(e.key==='0')preset('free');
                    else if(['+','=','-'].includes(e.key)&&mode==='free')zoom(e.key==='-'?-.12:.12);
                    else return;
                    e.preventDefault();
                }}>
                <DimensionDrawing model={model} view={view} measure={mode==='free'?undefined:mode}/>
            </div>
            <span className="av-caption">AIVA · {model.shape==='envelope'?'尺寸示意':'结构示意'}</span>
            {mode==='free' && <div className="av-zoom">
                <button type="button" aria-label="放大" disabled={view.zoom>=1.45} onClick={()=>zoom(.12)}><Plus size={16}/></button>
                <button type="button" aria-label="缩小" disabled={view.zoom<=.72} onClick={()=>zoom(-.12)}><Minus size={16}/></button>
                <button type="button" aria-label="复位" onClick={()=>preset('free')}><RotateCcw size={15}/></button>
            </div>}
            {mode==='free' && <div className="av-instruction"><Rotate3D size={14}/>拖动旋转</div>}
        </div>
        <div className="av-actions">
            <button type="button" aria-pressed={mode==='free'} onClick={()=>preset('free')}><Box size={14}/>立体</button>
            <button type="button" aria-pressed={mode==='front'} onClick={()=>preset('front')}><Ruler size={14}/>{envelope?'视角 A':'正视'}</button>
            <button type="button" aria-pressed={mode==='side'} onClick={()=>preset('side')}>{envelope?'视角 B':'侧视'}</button>
        </div>
    </>;
}

// A valid licensed original is always retained. A product can have a scale study
// in addition to the photograph, with independent labels and attribution.
export function ProductFigure({card,children}:{card:RuntimeCard;children:React.ReactNode}){
    const visual=productVisualFor(card);
    const [open,setOpen]=useState(false);
    if(!visual)return <>{children}</>;
    const model=visual.model;
    const diagram=card.imageStatus==='fallback';
    return <div className="av-figure" data-visual-kind={model?.shape||'fact'}>
        <div className="av-frame">
            {open && model ? <InteractiveModel model={model} name={card.name}/> :
                diagram ? <div className="av-stage" role={model?'img':undefined}
                    aria-label={model?card.name+'，'+model.scope+'，尺寸示意':undefined}>
                    <ProductPlate visual={visual}/>
                    <span className="av-caption">AIVA · {model?'示意图':'参数图'}</span>
                </div> : children}
        </div>
        {model && <>
            <button type="button" className="av-switch" onClick={()=>setOpen(value=>!value)} aria-expanded={open}>
                {open?<><RotateCcw size={15}/>返回{diagram?'静态图':'产品图'}</>:<><Box size={16}/>查看 3D 尺寸示意</>}
            </button>
            {(diagram||open) && <div className="av-explain">
                <div>{model.scope} · <a href={model.source} target="_blank" rel="noopener noreferrer">规格出处 ↗</a></div>
                <div>{model.size.join(' × ')} mm（图中横向 × 纵向 × 纵深）</div>
                {model.shape==='envelope'?'仅示意三轴尺寸和比例，不代表产品外观。':'造型与配色为示意，请勿作为安装依据。'}
            </div>}
        </>}
    </div>;
}
