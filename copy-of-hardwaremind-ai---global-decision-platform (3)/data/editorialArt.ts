import grasp from '../assets/editorial/grasp.webp';
import meniscus from '../assets/editorial/meniscus.webp';
import district from '../assets/editorial/district.webp';
import layers from '../assets/editorial/layers.webp';

type Plate = { src: string; alt: string; caption: string };
type ArtDirection = { tone: 'graphite' | 'limestone'; cover: Plate; detail: Plate };

const editions: Record<string, ArtDirection | undefined> = {
    'robots-last-exam-first-release': {
        tone: 'graphite',
        cover: {
            src: grasp,
            alt: '机械夹爪从侧面握住一杯琥珀色的茶。',
            caption: '夹住杯子，只是完成整份订单的第一步。',
        },
        detail: {
            src: meniscus,
            alt: '茶液注入透明杯，液面上方的空间清晰可见。',
            caption: '封口前还要检查液量。上一步留下的误差，会成为下一步的条件。',
        },
    },
    'nayuta-map-launch': {
        tone: 'limestone',
        cover: {
            src: district,
            alt: '斜射光下的街区模型，半透明绿色体块标出候选位置。',
            caption: '从街区看地块。模型中的绿色体块表示一个待核查位置。',
        },
        detail: {
            src: layers,
            alt: '多张描图纸层叠在一起，底图街巷透过淡绿色覆盖层显现。',
            caption: '图层可以对齐，数据尺度仍需分别核实。',
        },
    },
};

export function editorialArtFor(articleId: string) {
    return editions[articleId];
}
