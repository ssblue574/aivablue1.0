import React from 'react';
import type { ProductTypeId } from '../data/productTypes';
import './IndustryCover.css';

// Fixed gallery art direction: these are existing, self-hosted product photos.
// Do not substitute automatic keyword-based matches or photos from another tile.
const curatedPhotos: Partial<Record<ProductTypeId, string>> = {
    digital: 'd55419007cfa2f4e',
    robotics: '675562778f44066c',
    home: '11dc32edc5d56fd4',
    wearable: '0dfc005651b4390c',
    mobility: '00f5c0ec66efb037',
    industrial: '6a6b59deed1384e5',
    food: 'b4ce3560dfeca080',
    audio: 'ikea-kulturell-bluetooth-speaker-se',
    security: 'xiaomi-smart-door-lock-5-single-cam-cn',
    sports: '4ab12214c343f197',
    camera: 'fujifilm-instax-mini-evo2-cn',
    office: 'lenovo-thinksmart-panel-pro-qcs5430',
};

const cameraArt = 'M18 37h20l8-12h28l7 12h20q7 0 7 7v29q0 8-8 8H21q-8 0-8-8V44q0-7 5-7z M81 59a21 21 0 1 1-42 0 21 21 0 0 1 42 0z M72 59a12 12 0 1 1-24 0 12 12 0 0 1 24 0z M90 45h9';
const drawings: Record<ProductTypeId, string> = {
    all: 'M16 17h38v28H16z M64 17h38v28H64z M16 55h38v27H16z M64 55h38v27H64z M22 28h26 M70 28h26 M22 65h26 M70 65h26',
    digital: 'M42 10h37q8 0 8 8v59q0 8-8 8H42q-8 0-8-8V18q0-8 8-8z M53 16h14 M50 78h22 M42 25h37v44H42z',
    robotics: 'M22 82h78 M28 81V70h24v11 M42 69l20-31 19 12-12 20 M64 38l21-19 13 9 M85 19l-5-6 M101 22l6 11-12 7 M53 59l-9-6 M21 85h82',
    home: 'M21 41L60 13l39 28 M29 36v45h62V36 M51 80V60h17v20 M46 47c8-8 20-8 28 0 M51 52c5-4 13-4 18 0 M59 57h2',
    agriculture: 'M16 78c23-22 55-33 89-31 M34 83c17-16 42-22 71-23 M62 83c14-9 28-11 43-12 M56 53V37 M55 42c-15-1-22-10-23-17 16-2 22 4 23 17z M58 38c5-12 11-15 23-13-2 9-10 14-23 13z M14 42l14-12',
    beauty: 'M57 19v13 M46 24l-5-8 M68 24l5-8 M44 39l-11-2 M71 38l11-3 M57 33a15 15 0 1 1 0 30 15 15 0 0 1 0-30z M51 63v19h12V63 M51 72h12 M89 46v22 M78 57h22',
    health: 'M14 34q0-5 7-5h78q7 0 7 5v43q0 6-7 6H21q-7 0-7-6z M20 57h18l9-15 10 28 10-22 7 9h26 M55 18h11 M60 12v12',
    wearable: 'M49 29l4-16h15l4 16 M49 67l4 16h15l4-16 M44 29h33q6 0 6 6v26q0 6-6 6H44q-6 0-6-6V35q0-6 6-6z M59 35v13l-8 5 M83 43h5 M48 12h25',
    mobility: 'M19 65H12V50l14-6 14-17h36l18 17 13 5v16H94 M34 65h39 M27 44h66 M60 28v15 M18 65a9 9 0 1 0 18 0 9 9 0 1 0-18 0z M74 65a9 9 0 1 0 18 0 9 9 0 1 0-18 0z',
    industrial: 'M21 23h77v55H21z M28 30h63v39H28z M17 78h85v6H17z M38 38h43 M60 38v12l-5 3 M53 57l7 5 7-5-7-4z M38 34v8 M81 34v8',
    energy: 'M22 36h31v33H22z M58 36h33v33H58z M27 28h21 M65 28h19 M94 45h7v15h-7 M13 77h94 M41 43l-9 11h9l-6 9 M67 52h15',
    education: 'M18 29q19-7 40 8v46q-20-13-40-8z M59 37q19-15 42-8v46q-20-5-42 8z M27 42q13-1 23 5 M27 53q13-1 23 5 M70 47q11-6 22-5 M70 58q11-6 22-5',
    retail: 'M22 23h76l9 16H13z M21 39v43h78V39 M12 39q1 13 14 13 9 0 13-10 4 10 12 10 8 0 13-10 5 10 13 10 9 0 13-10 3 10 8 10 8 0 9-13 M33 61h23v14H33z M69 82V61h18v21',
    security: 'M40 42V29a20 20 0 0 1 40 0v13 M47 42V29a13 13 0 0 1 26 0v13 M31 42h58v39H31z M55 58a5 5 0 1 1 10 0q0 3-3 4v7h-4v-7q-3-1-3-4z',
    sports: 'M15 76l27-40 13 17 20-33 32 56H15z M27 76l15-21 11 10 12-16 10-15 17 32 M61 42l9 5 9-6 M82 22h19 M91 13v19',
    food: 'M21 48h78v7q0 24-24 26H45q-24-2-24-26z M17 44h86v4H17z M13 57H6 M107 57h7 M46 35c-7-7 6-10 0-17 M60 35c-7-7 6-10 0-17 M74 35c-7-7 6-10 0-17 M41 85h38',
    audio: 'M15 55a31 31 0 0 1 62 0 M19 56h16v23H19z M57 56h16v23H57z M89 38v36 M97 29v53 M105 42v28',
    camera: cameraArt,
    play: 'M40 34h40q19 0 23 21l6 15q5 14-7 16-7 1-16-11L78 67H42L34 75q-9 12-16 11-12-2-7-16l6-15q4-21 23-21z M29 50h18 M38 41v18 M77 48h2 M87 55h2 M40 34l8-10h24l8 10',
    office: 'M17 23h85v42H17z M13 69h94l7 11H6z M51 64h18 M60 65v5 M27 34h64 M27 42h41 M27 50h23 M38 75h43',
    environment: 'M57 73C34 68 37 46 61 39q16-5 24-15c5 26-2 46-28 49z M44 83q10-17 28-31 M20 67c-8-10 5-22 12-33 7 11 20 23 12 33 M92 68h12 M97 60h12 M85 76h15',
    pets: 'M22 66h78l-8 18H30z M33 61h56 M54 47q5-12 11-12 6 0 11 12 3 11-9 11h-5q-10 0-8-11z M45 39a5 6 0 1 0 0-12 5 6 0 0 0 0 12z M58 28a5 6 0 1 0 0-12 5 6 0 0 0 0 12z M72 28a5 6 0 1 0 0-12 5 6 0 0 0 0 12z M85 39a5 6 0 1 0 0-12 5 6 0 0 0 0 12z',
};

export function IndustryCover({ id, accent, isZh }: { id: ProductTypeId; accent: string; isZh: boolean }) {
    const [imageFailed, setImageFailed] = React.useState(false);
    const photo = curatedPhotos[id];
    const illustrated = !photo || imageFailed;
    return (
        <span className="industry-cover" aria-hidden="true" data-industry-cover={id}
            data-cover-kind={illustrated ? 'illustration' : 'photo'}
            style={{ '--industry-accent': accent } as React.CSSProperties}>
            {!illustrated ? (
                <img className="industry-cover__photo" src={`/images/cards/${photo}.webp`} alt=""
                    loading="lazy" decoding="async" onError={() => setImageFailed(true)} />
            ) : (
                <svg className="industry-cover__drawing" viewBox="0 0 120 96" fill="none">
                    <path className="industry-cover__guide" d="M10 15h100M10 80h100M25 9v78M95 9v78" strokeWidth=".6" />
                    <path className="industry-cover__object" d={drawings[id]} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            )}
            <span className="industry-cover__shade" />
            {illustrated && <span className="industry-cover__label">{isZh ? '场景示意' : 'Illustration'}</span>}
        </span>
    );
}
