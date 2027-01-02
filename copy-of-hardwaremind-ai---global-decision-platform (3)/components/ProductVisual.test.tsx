import React from 'react';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import { describe, expect, it, afterEach } from 'vitest';
import { productVisualFor } from '../data/productVisual';
import type { RuntimeCard } from '../data/editorialRuntime';
import { ProductFigure } from './ProductVisual';
import { ImageWithFallback } from './ImageWithFallback';

const product: RuntimeCard = {
    id:'test-visual', name:'Test', kind:'product', channel:'intel', category:null, source:null,
    occurredAt:null, price:null, state:null, risk:'', gap:'', market:null, gist:'test',
    image:'/images/illustration.svg', imageStatus:'fallback',
    specs:[{label:'尺寸',value:'60 × 124 × 8.4 mm'}], sourceUrl:'https://spec.example/reader',
};
const visual=(value:string, label='尺寸')=>productVisualFor({...product,specs:[{label,value}]});
afterEach(cleanup);
describe('AIVA 产品参数与图权互相独立',()=>{
    it('仅使用明确的机身三轴规格，统一转换成毫米',()=>{
        expect(visual('60 × 124 × 8.4 mm')?.model?.size).toEqual([60,124,8.4]);
        expect(visual('宽 62 × 深 53.8 × 高 55.2 厘米','外形尺寸')?.model?.size).toEqual([620,552,538]);
        expect(visual('11mm × 8mm × 2mm','表壳尺寸')?.model?.size).toEqual([11,8,2]);
        expect(visual('390 × 45 × 300 毫米，含提手','包体外形')?.model?.scope).toContain('含提手');
    });
    it('缺单位、混合单位、缺轴、区间、两种型号或包装尺寸都不补猜',()=>{
        for(const size of ['12 × 8','12 × 8 mm','12 × 8 × 8','12cm × 8 × 8mm','12 × 8 × 0 mm',
            '12 × 8 × 8/9 mm','12 × 深8 × 9 mm','12 × 8 × 9 mm（包装）','约 12 × 8 × 9 mm',
            '12 x 8 x 9 in','12 × 8 × 9 mm，另有大号']){
            expect(visual(size)?.model,size).toBeUndefined();
        }
        for(const label of ['包装尺寸','像素','屏幕','配件尺寸','长宽高区间']){
            expect(visual('12 × 8 × 9 mm',label)?.model,label).toBeUndefined();
        }
        expect(productVisualFor({...product,specs:[...product.specs!,...product.specs!]})?.model).toBeUndefined();
    });
    it('不把未经核实的链接或非产品记录变成尺寸预览',()=>{
        for(const sourceUrl of ['javascript:alert(1)','http://example.org','https://user@example.org','https://localhost','']){
            expect(productVisualFor({...product,sourceUrl})?.model).toBeUndefined();
        }
        expect(productVisualFor({...product,kind:'classic'})).toBeUndefined();
        expect(productVisualFor({...product,kind:'catalog'})).toBeUndefined();
        expect(visual('待核')).toBeUndefined();
        expect(productVisualFor({...product,imageStatus:'real',specs:[]})).toBeUndefined();
    });
    it('绘制具体外廓时绑定产品版本、规格和来源',()=>{
        const watch={...product,id:'huawei-watch-gt6-46mm-cn',name:'HUAWEI WATCH GT 6（46 mm）',
            sourceUrl:'https://consumer.huawei.com/cn/wearables/watch-gt6/specs/',
            specs:[{label:'表体',value:'46×46×10.95 mm'}]};
        expect(productVisualFor(watch)?.model?.shape).toBe('watch');
        expect(productVisualFor({...watch,model:watch.name})?.model?.shape).toBe('watch');
        expect(productVisualFor({...product,id:'balmuda-the-clock-dsc01-jp',name:'BALMUDA The Clock 氛围声光桌钟',
            model:'The Clock DSC01 系列',sourceUrl:'https://www.balmuda.com/jp/the-clock/spec',
            specs:[{label:'尺寸',value:'75 × 36.5 × 105 mm（含环）'}]})?.model?.shape).toBe('clock');
        for(const change of [{name:'other'},{model:'41 mm'},{sourceUrl:'https://spec.example/incorrect'},
            {specs:[{label:'表体',value:'41×41×10.95 mm'}]}]){
            expect(productVisualFor({...watch,...change})?.model).toBeUndefined();
        }
    });
    it('只有用户打开详情交互后才绘制控制器，授权图和署名可返回',()=>{
        const card={...product,imageStatus:'real' as const,image:'/images/cards/test.webp'};
        const {container}=render(<ProductFigure card={card}><img src={card.image} alt="实物"/><span>原图署名</span></ProductFigure>);
        expect(screen.getByText('原图署名')).toBeTruthy();
        expect(container.querySelector('.av-control')).toBeNull();
        fireEvent.click(screen.getByRole('button',{name:'查看 3D 尺寸示意'}));
        expect(container.querySelector('img')).toBeNull();
        expect(screen.getByRole('link').getAttribute('href')).toBe(product.sourceUrl);
        fireEvent.click(screen.getByRole('button',{name:'视角 A'}));
        expect(screen.getByText('60 mm')).toBeTruthy();
        fireEvent.click(screen.getByRole('button',{name:'视角 B'}));
        expect(screen.getByText('8.4 mm')).toBeTruthy();
        fireEvent.click(screen.getByRole('button',{name:'返回产品图'}));
        expect(screen.getByAltText('实物')).toBeTruthy();
        expect(screen.getByText('原图署名')).toBeTruthy();
    });
    it('卡片保持原始状态，示意画面没有媒体请求，多个实例的渐变互不串色',()=>{
        const props={src:product.image,alt:'产品',imageStatus:product.imageStatus,visual:productVisualFor(product)};
        const {container}=render(<><ImageWithFallback {...props}/><ImageWithFallback {...props}/></>);
        expect(container.querySelectorAll('[data-image-status="fallback"]')).toHaveLength(2);
        expect(container.querySelectorAll('[data-dimension-hint]')).toHaveLength(2);
        expect(container.querySelector('img,canvas,.av-control')).toBeNull();
        const ids=[...container.querySelectorAll('svg defs [id]')].map(el=>el.id);
        expect(ids.length).toBeGreaterThan(0);
        expect(new Set(ids).size).toBe(ids.length);
    });
    it('缺三轴时保留事实卡，无虚构 3D 按钮，也不将其标记为实物图',()=>{
        const card={...product,specs:[{label:'续航',value:'10 小时'}]};
        const {container}=render(<ProductFigure card={card}><img alt="旧占位图"/></ProductFigure>);
        expect(screen.getByText('10 小时')).toBeTruthy();
        expect(container.querySelector('img,.av-switch,.av-drawing')).toBeNull();
    });
});
