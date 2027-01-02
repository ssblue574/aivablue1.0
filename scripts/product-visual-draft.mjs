// An original, upload-free 4:3 proof. Uses no external fonts, images or models.
export function drawAivaDraft(ctx, data, degrees=30) {
  const w=1200,h=900;
  const text=(v,x,y,size,weight,color,align='left',max=1000)=>{
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px system-ui,"Microsoft YaHei",sans-serif';
    ctx.textAlign=align;
    ctx.fillText(v,x,y,max);
  };
  const bg=ctx.createRadialGradient(485,245,12,520,315,870);
  bg.addColorStop(0,'#fcfdfe');bg.addColorStop(1,'#e8ebef');
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  text('A I V A',62,79,32,650,'#2f333a');
  text(data.dimensions?'尺寸示意 · 待复核':'参数图 · 待复核',1138,76,25,500,'#525c68','right');
  if(data.dimensions){
    const [a,b,c]=data.dimensions;
    const yaw=degrees*Math.PI/180,pitch=19*Math.PI/180;
    const co=Math.cos(yaw),si=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    // Physical axes are supplied explicitly. Fit in the frame at all angles.
    const points=Array.from({length:8},(_,i)=>{
      const x=(i&1 ? .5 : -.5)*a,y=(i&2 ? .5 : -.5)*b,z=(i&4 ? .5 : -.5)*c;
      return [x*co+z*si,(-x*si+z*co)*sp+y*cp,(-x*si+z*co)*cp-y*sp];
    });
    const max=(j)=>Math.max(...points.map(v=>Math.abs(v[j])));
    const scale=Math.min(408/max(0),274/max(1));
    const screen=points.map(([x,y])=>[600+x*scale,420+y*scale]);
    const radius=Math.max(35,max(0)*scale*1.14);
    ctx.save();ctx.translate(600,426+max(1)*scale);ctx.scale(1,42/radius);
    const shadow=ctx.createRadialGradient(0,0,0,0,0,radius);
    shadow.addColorStop(0,'#25324845');shadow.addColorStop(1,'#25324800');
    ctx.fillStyle=shadow;ctx.beginPath();ctx.arc(0,0,radius,0,2*Math.PI);ctx.fill();ctx.restore();
    const faces=[[0,1,3,2],[4,5,7,6],[0,2,6,4],[1,3,7,5],[0,1,5,4],[2,3,7,6]];
    const colors=[['#edf0f4','#c8d0da'],['#f0f3f7','#c5ced9'],['#c2cbd6','#828e9f'],
      ['#c2cbd6','#828e9f'],['#ffffff','#e1e6ed'],['#bfc6cf','#919ba7']];
    const depth=face=>face.reduce((d,i)=>d+points[i][2],0);
    for(const [index,face] of [...faces.entries()].sort((a,b)=>depth(a[1])-depth(b[1]))){
      const g=ctx.createLinearGradient(310,128,860,704);
      g.addColorStop(0,colors[index][0]);g.addColorStop(1,colors[index][1]);
      ctx.fillStyle=g;ctx.lineWidth=1.6;ctx.strokeStyle='#858f9d';ctx.lineJoin='round';
      ctx.beginPath();face.forEach((i,j)=>j===0?ctx.moveTo(...screen[i]):ctx.lineTo(...screen[i]));
      ctx.closePath();ctx.fill();ctx.stroke();
      if(index===1||index===0){
        ctx.save();ctx.strokeStyle='#87919e';ctx.setLineDash([9,12]);ctx.beginPath();
        ctx.moveTo(...screen[face[0]]);ctx.lineTo(...screen[face[2]]);
        ctx.moveTo(...screen[face[1]]);ctx.lineTo(...screen[face[3]]);
        ctx.stroke();ctx.restore();
      }
    }
    ctx.fillStyle='#fa581b';ctx.fillRect(570,744,60,6);
    text(data.dimensions.join(' × ')+' mm',600,807,42,640,'#222935','center',1070);
    text('横向 × 纵向 × 纵深  ·  仅表示尺寸比例',600,853,23,450,'#515965','center');
  }else{
    ctx.fillStyle='#ff5817';ctx.fillRect(123,262,9,358);
    text(data.label,185,331,42,500,'#525e6b', 'left',870);
    const fontSize=data.value.length>13?64:90;
    ctx.font='650 '+fontSize+'px system-ui,"Microsoft YaHei",sans-serif';
    const lines=[''];
    for(const char of data.value){
      if(ctx.measureText(lines.at(-1)+char).width>930)lines.push('');
      lines[lines.length-1]+=char;
    }
    lines.forEach((line,i)=>text(line,185,458+(i-(lines.length-1)/2)*(fontSize+6),fontSize,650,'#212730','left',920));
    ctx.fillStyle='#9eaab7';for(let i=0;i<16;i++)ctx.fillRect(185+i*32,588,2,22);
  }
}
