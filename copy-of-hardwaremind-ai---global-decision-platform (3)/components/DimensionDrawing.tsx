import React, { memo, useId } from 'react';
import type { DimensionModel } from '../data/productVisual';

type Point = [number, number];
type Vec = [number, number, number];
export type ViewAngle = { yaw: number; pitch: number; zoom: number };
export const originAngle: ViewAngle = {yaw: -30, pitch: 19, zoom:1};
const radians = Math.PI / 180;
const angle = (degrees:number) => degrees * radians;

// Sample the milled outline once in the XY plane. Extrusion creates the two
// end caps and the side faces. SVG paths keep static and interactive views
// identical without downloading a mesh or starting WebGL in a card grid.
function outline(width:number, height:number, radius:number): Point[] {
    const r=Math.min(radius,width/2,height/2), count=r===0?1:12;
    const points: Point[]=[];
    for(let i=0;i<4;i++){
        const x=(i===0||i===3?1:-1)*(width/2-r), y=(i<2?1:-1)*(height/2-r);
        for(let j=0;j<=count;j++){
            const a=angle(90*(i+j/count));
            points.push([x+r*Math.cos(a),y+r*Math.sin(a)]);
        }
    }
    return points;
}
const fmt=(n:number)=>Number(n.toFixed(3));
const marks=Array.from({length:60},(_,i)=>i);

function Dial({clock,uid}:{clock:boolean;uid:string}) {
    return <>
        <circle r="50" fill={`url(#${uid}rim)`}/>
        <circle r="46.6" stroke="#f5f5f6" strokeWidth=".35" fill="#292f35"/>
        <circle r="44.2" fill={`url(#${uid}face)`}/>
        {marks.map(i=><path key={i} transform={`rotate(${i*6})`} d={i%5?'M0 -41v1.4':'M0 -41v4.2'}
            stroke={i===0?'#ff611d':i%5?'#92a2ae':'#f8f6ee'} strokeWidth={i%5?.45:1.7} />)}
        {!clock && <>
            {[0,1,2].map(i=><circle key={i} cy={14} r={9-2.7*i} fill="none" stroke={['#ff642b','#f2bc46','#4cc6ac'][i]}
                strokeWidth="1.7" strokeDasharray={`${(9-2.7*i)*(4.9-i*.8)} 100`} transform="rotate(-90 0 14)" />)}
        </>}
        <path d="M-17 -11 L0 0 L26 -17" stroke="#f7f6f2" strokeWidth="3.4" strokeLinecap="round" fill="none" />
        <path d="M-6 -8 L22 29" stroke="#ff642b" strokeWidth="1.15"/>
        <circle r="2.3" fill="#ff642b" /><circle r=".9" fill="#ffe7cf"/>
    </>;
}
function Controls() {
    return <>
        <rect x="-49.5" y="-49.5" width="99" height="99" rx="6" fill="#efba55" stroke="#ffe09a" strokeWidth=".8"/>
        <rect x="-39" y="-40" width="78" height="48" rx="3.5" fill="#292f32"/>
        <rect x="-36.5" y="-37.5" width="73" height="43" rx="1.8" fill="#e7e8d9"/>
        <path d="M-27 -16h8v-7h8v14h8v-21h8v14h8v-7h8v7h7" fill="none" stroke="#313b3a" strokeWidth="3"/>
        <path d="M-32 19h10v8h8v10h-8v8h-10v-8h-8V27h8Z" transform="translate(1 -5)" fill="#33393c" stroke="#1e2328" strokeWidth="1.2"/>
        <circle cx="16" cy="31" r="7.3" fill="#313638"/><circle cx="33" cy="24" r="7.3" fill="#313638"/>
    </>;
}

type DrawingProps = {model:DimensionModel; view?:ViewAngle; measure?:'front'|'side'};
export const DimensionDrawing=memo(function DimensionDrawing({model,view=originAngle,measure}:DrawingProps){
    const uid='av'+useId().replace(/[^a-z0-9_-]/gi,'');
    const [w,h,d]=model.size;
    const cy=Math.cos(angle(view.yaw)),sy=Math.sin(angle(view.yaw));
    const cp=Math.cos(angle(view.pitch)),sp=Math.sin(angle(view.pitch));
    const clock=model.shape==='clock', watch=model.shape==='watch', panel=model.shape==='handheld';
    const radius=model.shape==='envelope' ? 0 : panel ? .062*w : w/2;
    const bodyHeight=clock?w:h;
    const yOffset=(h-bodyHeight)/2;
    const fit=measure ? 184/Math.max(h,(measure==='side'?d:w)*.76)
        : 201/Math.max(h, Math.hypot(w,d)*.76, (h*.94+Math.hypot(w,d)*.33)*.83);
    const scale=fit*view.zoom;
    const project=([x,y,z]:Vec):Point=>[fmt((x*cy-z*sy)*scale),fmt((x*sy*sp+y*cp+z*cy*sp)*scale)];
    const transform=(z:number)=>{
        const [x,y]=project([0,yOffset,z]);
        return 'matrix('+[scale*cy,scale*sy*sp,0,scale*cp,x,y].map(fmt).join(' ')+')';
    };
    const profile=outline(w,bodyHeight,radius);
    const near=cy*cp>=0?d/2:-d/2;
    const skin=profile.map(([x,y],i)=>{
        const [u,v]=profile[(i+1)%profile.length],dx=u-x,dy=v-y, len=Math.hypot(dx,dy);
        if(len<1e-6 || dy*sy*cp+dx*sp<0) return null;
        const p=(X:number,Y:number,Z:number)=>project([X,Y+yOffset,Z]).join(',');
        const shade=(dy*(-.53)-dx*(-.84))/len;
        const value=Math.round(137+70*shade);
        const color=panel?`rgb(${value+44},${value+5},${value*.55})`:
            watch?`rgb(${value*.49},${value*.53},${value*.57})`:
            `rgb(${value},${value+6},${value+12})`;
        return <path key={i} d={`M${p(x,y,-near)}L${p(u,v,-near)} ${p(u,v,near)} ${p(x,y,near)}Z`}
            fill={color} stroke={color} strokeWidth=".72" strokeLinejoin="round"/>;
    });
    const baseY=measure?142:148;
    const unit=(n:number)=>fmt(n)+' mm';
    const side=measure==='side',halfWidth=(side?d:w)*scale/2,halfHeight=h*scale/2;
    const marksX=fmt(Math.min(172,halfWidth+28)), marksY=fmt(halfHeight+21);
    return <svg className="av-drawing" viewBox="0 0 400 300" aria-hidden="true" focusable="false">
        <defs>
            <linearGradient id={uid+'rim'} x1="0" y1="0" x2=".94" y2=".75">
                <stop stopColor="#868f98"/><stop offset=".23" stopColor="#f8f9f9"/><stop offset=".45" stopColor="#c4cace"/>
                <stop offset=".57" stopColor="#868e96"/><stop offset=".86" stopColor="#eff1f2"/><stop offset="1" stopColor="#999fa4"/>
            </linearGradient>
            <linearGradient id={uid+'face'} x1="0" y1="0" x2=".7" y2="1">
                <stop stopColor="#4b5661"/><stop offset=".56" stopColor="#21272f"/><stop offset="1" stopColor="#101419"/>
            </linearGradient>
            <linearGradient id={uid+'plate'} x2=".5" y2="1">
                <stop stopColor="#f1f5f8"/><stop offset="1" stopColor="#cdd4d9"/>
            </linearGradient>
            <radialGradient id={uid+'shade'}>
                <stop stopColor="#203840" stopOpacity=".3"/><stop offset="1" stopColor="#203840" stopOpacity="0"/>
            </radialGradient>
        </defs>
        <g transform={`translate(200 ${baseY})`}>
            {!measure && view.pitch>=0 && <ellipse cy={Math.min(132,scale*(h*cp+d*Math.abs(cy)*sp+w*Math.abs(sy)*sp)*.5)}
                rx={Math.min(163,scale*Math.hypot(w,d)*.63)} ry={15} fill={`url(#${uid}shade)`}/>}
            {clock && Math.abs(cy)<.12 && <path d={`M${project([0,-h/2+2,0]).join(',')}L${project([0,-h/2+34,0]).join(',')}`}
                stroke="#a2abb1" strokeWidth={scale*4} strokeLinecap="round"/>}
            {clock && <g transform={transform(0)}>
                <circle cy={-h/2-yOffset+16.3} r="14.3" stroke="#858d93" strokeWidth="4" fill="none"/>
                <circle cy={-h/2-yOffset+16.3} r="14.3" stroke={`url(#${uid}rim)`} strokeWidth="3.4" fill="none"/>
            </g>}
            {skin}
            <g transform={transform(near)}>
                <rect x={-w/2} y={-bodyHeight/2} width={w} height={bodyHeight} rx={radius}
                    fill={`url(#${uid}plate)`} stroke="#818e99" strokeWidth={Math.min(w,bodyHeight)*.004}/>
                {near>0 && (watch||clock) && <g transform={`scale(${w/100})`}><Dial clock={clock} uid={uid}/></g>}
                {near>0 && panel && <g transform={`scale(${w/100} ${h/100})`}><Controls/></g>}
                {model.shape==='envelope' && <path d={`M${-w/2} ${-h/2}l${w} ${h}M${w/2} ${-h/2}l${-w} ${h}`}
                    fill="none" stroke="#929ea9" strokeWidth={Math.min(w,h)*.004} strokeDasharray={w*.03}/>}
            </g>
            {measure && <g className="av-dimensions">
                <path d={`M${-halfWidth} ${halfHeight+5}V${marksY+4}M${halfWidth} ${halfHeight+5}V${marksY+4}M${-halfWidth} ${marksY}H${halfWidth}
                    M${halfWidth+5} ${-halfHeight}H${marksX+4}M${halfWidth+5} ${halfHeight}H${marksX+4}M${marksX} ${-halfHeight}V${halfHeight}`}
                    fill="none" stroke="#ec541c" strokeWidth="1.5"/>
                <g transform={`translate(0 ${marksY})`}><rect x="-49" y="-13" width="98" height="26" rx="6"/><text y="5">{unit(side?d:w)}</text></g>
                <g transform={`translate(${marksX} 0) rotate(-90)`}><rect x="-49" y="-13" width="98" height="26" rx="6"/><text y="5">{unit(h)}</text></g>
            </g>}
        </g>
    </svg>;
});
