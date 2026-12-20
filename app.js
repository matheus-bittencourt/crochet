'use strict';
const $=id=>document.getElementById(id);
let src=null,G=null,crop=null,cur=null,pendingEdits=null; // cur = projeto aberto {id,name,blob,row}
const MAXSIDE=1600;

/* ---------- algoritmo (igual ao da versão web) ---------- */
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const fullRect=()=>({x:0,y:0,w:src.width,h:src.height});
function downscale(s,cr,w,h){
  const c0=document.createElement('canvas');c0.width=cr.w;c0.height=cr.h;
  const x0=c0.getContext('2d');x0.fillStyle='#fff';x0.fillRect(0,0,cr.w,cr.h);
  x0.drawImage(s,cr.x,cr.y,cr.w,cr.h,0,0,cr.w,cr.h);
  let cur=c0,cw=c0.width,ch=c0.height;
  while(cw/2>w&&ch/2>h){
    const nw=Math.ceil(cw/2),nh=Math.ceil(ch/2),c=document.createElement('canvas');
    c.width=nw;c.height=nh;const x=c.getContext('2d');
    x.imageSmoothingQuality='high';x.drawImage(cur,0,0,nw,nh);cur=c;cw=nw;ch=nh;
  }
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d',{willReadFrequently:true});
  x.fillStyle='#fff';x.fillRect(0,0,w,h);
  x.imageSmoothingQuality='high';x.drawImage(cur,0,0,w,h);
  return x.getImageData(0,0,w,h).data;
}
const LIN=new Float32Array(256).map((_,i)=>{const c=i/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
function toLab(px,n){
  const L=new Float32Array(n*3),f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;
  for(let i=0;i<n;i++){
    const r=LIN[px[i*4]|0],g=LIN[px[i*4+1]|0],b=LIN[px[i*4+2]|0];
    const fx=f((.4124*r+.3576*g+.1805*b)/.95047),fy=f(.2126*r+.7152*g+.0722*b),fz=f((.0193*r+.1192*g+.9505*b)/1.08883);
    L[i*3]=116*fy-16;L[i*3+1]=500*(fx-fy);L[i*3+2]=200*(fy-fz);
  }
  return L;
}
function sharpen(px,w,h,amt){
  const o=new Uint8ClampedArray(px);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)for(let c=0;c<3;c++){
    const i=(y*w+x)*4+c;
    const bl=(px[i-4]+px[i+4]+px[i-w*4]+px[i+w*4]+px[i-4-w*4]+px[i+4-w*4]+px[i-4+w*4]+px[i+4+w*4]+px[i]*4)/12;
    o[i]=px[i]+amt*(px[i]-bl);
  }
  return o;
}
function kmeans(lab,px,n,k){
  const rand=mulberry(7),cs=[],d=new Float64Array(n).fill(Infinity);
  const at=i=>[lab[i*3],lab[i*3+1],lab[i*3+2]];
  cs.push(at(Math.floor(rand()*n)));
  while(cs.length<k){
    const c=cs[cs.length-1];let sum=0;
    for(let i=0;i<n;i++){
      const a=lab[i*3]-c[0],b=lab[i*3+1]-c[1],e=lab[i*3+2]-c[2],dd=a*a+b*b+e*e;
      if(dd<d[i])d[i]=dd;sum+=d[i];
    }
    if(sum<1)break;
    let r=rand()*sum,i=0;for(;i<n-1;i++){r-=d[i];if(r<=0)break}
    cs.push(at(i));
  }
  const asg=new Uint8Array(n);
  const assign=()=>{
    let moved=0;
    for(let i=0;i<n;i++){
      let b=0,bd=Infinity;
      const l=lab[i*3],A=lab[i*3+1],B=lab[i*3+2];
      for(let j=0;j<cs.length;j++){
        const a=l-cs[j][0],e=A-cs[j][1],f=B-cs[j][2],dd=a*a+e*e+f*f;
        if(dd<bd){bd=dd;b=j}
      }
      if(asg[i]!==b){asg[i]=b;moved++}
    }
    return moved;
  };
  for(let it=0;it<25;it++){
    const moved=assign(),S=cs.map(()=>[0,0,0,0]);
    for(let i=0;i<n;i++){const s=S[asg[i]];s[0]+=lab[i*3];s[1]+=lab[i*3+1];s[2]+=lab[i*3+2];s[3]++}
    S.forEach((s,j)=>{if(s[3])cs[j]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]]});
    if(!moved&&it>0)break;
  }
  assign();
  const P=cs.map(()=>[0,0,0,0]);
  for(let i=0;i<n;i++){const s=P[asg[i]];s[0]+=px[i*4];s[1]+=px[i*4+1];s[2]+=px[i*4+2];s[3]++}
  return compact(asg,P.map(s=>s[3]?[s[0]/s[3],s[1]/s[3],s[2]/s[3]].map(Math.round):[0,0,0]),cs.length);
}
function compact(idx,pal,m){
  const cnt=new Array(m).fill(0);
  for(let i=0;i<idx.length;i++)cnt[idx[i]]++;
  const order=pal.map((_,j)=>j).filter(j=>cnt[j]>0).sort((a,b)=>cnt[b]-cnt[a]);
  const map=new Map(order.map((j,ni)=>[j,ni])),out=new Uint8Array(idx.length);
  for(let i=0;i<idx.length;i++)out[i]=map.get(idx[i]);
  return{idx:out,pal:order.map(j=>pal[j]),counts:order.map(j=>cnt[j])};
}
function cleanup(idx,w,h,m,passes){
  for(let p=0;p<passes;p++){
    const o=idx.slice();
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const own=idx[y*w+x],cn=new Uint8Array(m);let tot=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;const X=x+dx,Y=y+dy;
        if(X<0||Y<0||X>=w||Y>=h)continue;cn[idx[Y*w+X]]++;tot++;
      }
      if(cn[own]>1)continue;
      let b=own,bc=0;for(let j=0;j<m;j++)if(cn[j]>bc){bc=cn[j];b=j}
      if(bc>=Math.min(3,tot-1))o[y*w+x]=b;
    }
    idx=o;
  }
  return idx;
}
function lineMode(px,w,h,S,thr){
  const idx=new Uint8Array(w*h),need=Math.max(1,Math.round(thr/100*S*S)),W=w*S;
  let ds=[0,0,0,0],ls=[0,0,0,0];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let dark=0;
    for(let j=0;j<S;j++)for(let i=0;i<S;i++){
      const o=((y*S+j)*W+x*S+i)*4,l=.299*px[o]+.587*px[o+1]+.114*px[o+2];
      const t=l<150?ds:ls;t[0]+=px[o];t[1]+=px[o+1];t[2]+=px[o+2];t[3]++;
      if(l<150)dark++;
    }
    idx[y*w+x]=dark>=need?1:0;
  }
  const av=t=>t[3]?[t[0]/t[3],t[1]/t[3],t[2]/t[3]].map(Math.round):null;
  const light=av(ls)||[255,255,255],darkc=av(ds)||[30,30,30];
  const d2=darkc.map(v=>Math.round(v*.6));
  return compact(idx,[light,d2],2);
}
function looksLikeLineArt(){
  const cr=fullRect(),w=100,h=Math.max(1,Math.round(w*cr.h/cr.w)),px=downscale(src,cr,w,h);
  let dk=0,sat=0;const n=w*h;
  for(let i=0;i<n;i++){
    const r=px[i*4],g=px[i*4+1],b=px[i*4+2];
    if(.299*r+.587*g+.114*b<150)dk++;sat+=Math.max(r,g,b)-Math.min(r,g,b);
  }
  return dk/n<.12&&sat/n<25;
}
const hex=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
const lum=c=>.299*c[0]+.587*c[1]+.114*c[2];
const letter=i=>String.fromCharCode(65+i);

/* ---------- conversão e desenho ---------- */
const LABELS={w:'wv',k:'kv',c:'cv',lt:'ltv',sharp:'sharpv',clean:'cleanv',zoom:'zv'};
const syncLabels=()=>{for(const [i,l] of Object.entries(LABELS))$(l).textContent=$(i).value};

/* paleta genérica de cores comuns de fio (aproximada, não é de uma marca) */
const YARN=[['Branco',255,255,255],['Cru',240,232,214],['Creme',245,230,190],['Bege',214,190,150],['Areia',194,164,120],['Marrom claro',160,110,70],['Marrom',110,70,45],['Marrom escuro',65,42,30],
['Preto',20,20,20],['Cinza escuro',80,80,85],['Cinza',140,140,145],['Cinza claro',200,200,205],
['Vermelho',200,30,40],['Vinho',120,20,40],['Bordô',90,15,35],['Terracota',180,85,60],['Coral',240,100,80],['Salmão',245,140,120],
['Rosa choque',225,50,130],['Rosa',240,130,170],['Rosa claro',248,200,215],['Magenta',140,40,110],
['Laranja',235,110,30],['Pêssego',250,190,140],['Amarelo',245,205,40],['Amarelo claro',250,235,150],['Mostarda',205,160,40],
['Verde limão',170,205,60],['Verde claro',160,215,140],['Verde',60,150,70],['Verde musgo',110,120,50],['Verde oliva',150,160,100],['Verde escuro',25,85,50],
['Turquesa',40,175,175],['Petróleo',25,90,110],['Azul bebê',190,220,240],['Azul claro',150,200,235],['Azul',50,100,200],['Azul royal',30,60,160],['Azul marinho',25,40,90],
['Lavanda',215,200,235],['Lilás',180,150,210],['Roxo',110,50,150]];
const YLAB=YARN.map(y=>toLab([y[1],y[2],y[3],255],1));
const yarnName=c=>{const y=YARN.find(y=>y[1]===c[0]&&y[2]===c[1]&&y[3]===c[2]);return y?y[0]:''};
function snapToYarn(r,w,h){
  const map=r.pal.map(c=>{
    const l=toLab([c[0],c[1],c[2],255],1);let b=0,bd=Infinity;
    for(let j=0;j<YLAB.length;j++){const a=l[0]-YLAB[j][0],e=l[1]-YLAB[j][1],f=l[2]-YLAB[j][2],d=a*a+e*e+f*f;if(d<bd){bd=d;b=j}}
    return b});
  const idx=new Uint8Array(r.idx.length);
  for(let i=0;i<idx.length;i++)idx[i]=map[r.idx[i]];
  return compact(idx,YARN.map(y=>[y[1],y[2],y[3]]),YARN.length);
}
function convert(){
  if(!src)return;
  const keep=pendingEdits;pendingEdits=null;
  const cr=crop||fullRect(),w=+$('w').value,h=Math.max(1,Math.round(w*cr.h/cr.w/ratioY()));
  const isLine=$('line').checked;
  $('ypal').disabled=isLine;$('k').disabled=isLine;$('lt').disabled=!isLine;$('clean').disabled=isLine;
  let r;
  if(isLine){
    const S=4,px=downscale(src,cr,w*S,h*S);
    r=lineMode(px,w,h,S,+$('lt').value);
    $('kv').textContent='2';
  }else{
    $('kv').textContent=$('k').value;
    let px=downscale(src,cr,w,h);
    const ct=+$('c').value,sh=+$('sharp').value;
    if(ct){
      const k=ct*2.55,f=(259*(k+255))/(255*(259-k));
      for(let i=0;i<px.length;i+=4)for(let j=0;j<3;j++)px[i+j]=Math.max(0,Math.min(255,f*(px[i+j]-128)+128));
    }
    if(sh)px=sharpen(px,w,h,sh/100*1.6);
    r=kmeans(toLab(px,w*h),px,w*h,+$('k').value);
    const cl=+$('clean').value;
    if(cl)r=compact(cleanup(r.idx,w,h,r.pal.length,cl),r.pal,r.pal.length);
    if($('ypal').checked)r=snapToYarn(r,w,h);
  }
  G={w,h,...r};G.orig=G.pal.map(c=>c.slice());
  if(keep&&keep.pal.length===G.pal.length){G.pal=keep.pal.map(c=>c.slice());if(keep.orig)G.orig=keep.orig.map(c=>c.slice())}
  if(cur&&cur.row>G.h+1)cur.row=G.h+1;
  $('dims').textContent=`${w} × ${h} pontos (${w*h} no total)`;
  (fitMode?fitZoom:draw)();legend();instructions();size();persist();
}
function size(){
  if(!G)return;
  const g=+$('gauge').value||14,r=+$('gaugeR').value||16;
  $('size').textContent=`Tamanho aproximado: ${(G.w/g*10).toFixed(0)} × ${(G.h/r*10).toFixed(0)} cm`;
}
const ratioY=()=>{const g=+$('gauge').value||14,r=+$('gaugeR').value||16;return g/r}; // altura/largura de cada ponto
function drawChart(cv,cell,mode,legendToo,hl){
  const {w,h,idx,pal}=G,cw=cell,chh=Math.max(2,Math.round(cell*ratioY())),mn=Math.min(cw,chh);
  const m=cell>=12?28:24,step=cell>=14?5:10;
  const ly=legendToo?Math.ceil(pal.length/3)*26+16:0;
  cv.width=m*2+w*cw;cv.height=m*2+h*chh+ly;
  const x=cv.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);
  for(let y=0;y<h;y++)for(let i=0;i<w;i++){
    const c=pal[idx[y*w+i]];
    x.fillStyle=mode==='letters'?'#fff':`rgb(${c})`;
    x.fillRect(m+i*cw,m+y*chh,cw,chh);
  }
  if(mn>=6){
    x.strokeStyle='rgba(0,0,0,.22)';x.lineWidth=1;x.beginPath();
    for(let i=0;i<=w;i++){x.moveTo(m+i*cw+.5,m);x.lineTo(m+i*cw+.5,m+h*chh)}
    for(let y=0;y<=h;y++){x.moveTo(m,m+y*chh+.5);x.lineTo(m+w*cw,m+y*chh+.5)}
    x.stroke();
  }
  x.strokeStyle='rgba(0,0,0,.75)';x.lineWidth=1.6;x.beginPath();
  for(let i=0;i<=w;i+=10){x.moveTo(m+i*cw,m);x.lineTo(m+i*cw,m+h*chh)}
  for(let r=0;r<=h;r+=10){const yy=m+(h-r)*chh;x.moveTo(m,yy);x.lineTo(m+w*cw,yy)}
  x.moveTo(m,m);x.lineTo(m+w*cw,m);x.lineTo(m+w*cw,m+h*chh);x.lineTo(m,m+h*chh);x.closePath();
  x.stroke();
  if(mode!=='color'&&mn>=10){
    x.font=`700 ${Math.round(mn*.55)}px system-ui,sans-serif`;x.textAlign='center';x.textBaseline='middle';
    for(let y=0;y<h;y++)for(let i=0;i<w;i++){
      const k=idx[y*w+i],c=pal[k];
      x.fillStyle=mode==='letters'?'#000':(lum(c)>150?'#000':'#fff');
      x.fillText(letter(k),m+i*cw+cw/2,m+y*chh+chh/2+1);
    }
  }
  x.fillStyle='#333';x.font='600 11px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';
  for(let i=1;i<=w;i++)if(i===1||i%step===0){
    const xx=m+(i-.5)*cw;x.fillText(i,xx,m/2);x.fillText(i,xx,m+h*chh+m/2);
  }
  for(let r=1;r<=h;r++)if(r===1||r%step===0){
    const yy=m+(h-r+.5)*chh;x.fillText(r,m/2,yy);x.fillText(r,m+w*cw+m/2,yy);
  }
  if(hl>=1&&hl<=h){
    const yy=m+(h-hl)*chh;
    x.fillStyle='rgba(255,230,0,.28)';x.fillRect(m,yy,w*cw,chh);
    x.strokeStyle='#d4002a';x.lineWidth=Math.max(2,mn/6);x.strokeRect(m,yy,w*cw,chh);
  }
  if(legendToo){
    x.textAlign='left';x.font='600 13px system-ui,sans-serif';
    const colw=(cv.width-m*2)/3;
    pal.forEach((c,k)=>{
      const lx=m+(k%3)*colw,lyy=m*2+h*chh+14+Math.floor(k/3)*26;
      x.fillStyle=`rgb(${c})`;x.fillRect(lx,lyy-9,18,18);
      x.strokeStyle='rgba(0,0,0,.5)';x.lineWidth=1;x.strokeRect(lx+.5,lyy-8.5,18,18);
      x.fillStyle='#222';x.fillText(`${letter(k)}  ${hex(c)}  (${G.counts[k]} · ${fmtM(yarn(k).m)} m)`,lx+26,lyy+1);
    });
  }
}
function draw(){if(G)drawChart($('chart'),+$('zoom').value,$('mode').value,false,cur&&cur.row>0?cur.row:0)}

function yarn(k){ // metros e novelos da cor k
  const cm=+$('yarnCm').value||4,pct=+$('yarnPct').value||0,sk=+$('skein').value||100;
  const m=G.counts[k]*cm*(1+pct/100)/100;
  return{m,sk:Math.max(1,Math.ceil(m/sk*10)/10)};
}
const fmtM=m=>m<10?m.toFixed(1).replace('.',','):Math.round(m);
const fmtSk=n=>String(n).replace('.',',');
const isEdited=k=>G.pal[k].some((v,i)=>v!==G.orig[k][i]);
let ck=-1;
function openColor(k){ck=k;$('cname').textContent='Cor '+letter(k);$('cpick').value=hex(G.pal[k]);$('colordlg').showModal()}
function setColor(k,c){G.pal[k]=c;draw();legend();instructions();persist()}
$('cpick').addEventListener('input',e=>{const v=e.target.value;setColor(ck,[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)))});
$('creset').addEventListener('click',()=>{setColor(ck,G.orig[ck].slice());$('cpick').value=hex(G.orig[ck])});
$('cclose').addEventListener('click',()=>$('colordlg').close());
function legend(){
  const el=$('legend');el.textContent='';
  G.pal.forEach((c,k)=>{
    const d=document.createElement('button');d.type='button';d.className='li'+(isEdited(k)?' edited':'');d.onclick=()=>openColor(k);d.setAttribute('aria-label',`Trocar a cor ${letter(k)}`);
    const s=document.createElement('div');s.className='sw';s.style.background=`rgb(${c})`;
    s.style.color=lum(c)>150?'#000':'#fff';s.textContent=letter(k);
    const t=document.createElement('div');
    const nm=isEdited(k)?'':yarnName(c);t.append(nm?`${nm} · ${hex(c).toUpperCase()}`:hex(c).toUpperCase());
    const sm=document.createElement('small');const y=yarn(k);sm.textContent=`${G.counts[k]} pontos · ≈ ${fmtM(y.m)} m`;const sk=document.createElement('small');sk.textContent=`≈ ${fmtSk(y.sk)} novelo${y.sk>1?'s':''}`;
    t.append(sm,sk);d.append(s,t);el.append(d);
  });
}
function rowRuns(r){ // r = 1..h ; carreira 1 = base
  const {w,h,idx}=G,rtl=$('dir').value==='rtl',y=h-r,back=rtl===(r%2===1);
  const row=[];for(let i=0;i<w;i++)row.push(idx[y*w+i]);
  if(back)row.reverse();
  const runs=[];
  for(const v of row){const l=runs[runs.length-1];if(l&&l[0]===v)l[1]++;else runs.push([v,1])}
  return{runs,back};
}
function instrText(){
  const {w,h}=G,out=[];
  out.push(`Gráfico ${w} × ${h} pontos, ${G.pal.length} cores. Carreira 1 = base.`);
  G.pal.forEach((c,k)=>out.push(`  ${letter(k)} = ${(!isEdited(k)&&yarnName(c)?yarnName(c)+' ':'')}${hex(c).toUpperCase()}  (${G.counts[k]} pontos, ≈ ${fmtM(yarn(k).m)} m)`));
  out.push(`Estimativa de fio: ${+$('yarnCm').value||4} cm por ponto + ${+$('yarnPct').value||0}% de margem.`);
  out.push('');
  for(let r=1;r<=h;r++){
    const {runs,back}=rowRuns(r);
    out.push(`Carreira ${r} (${back?'←':'→'}): ${runs.map(([v,n])=>`${n} ${letter(v)}`).join(', ')}`);
  }
  return out.join('\n');
}
function instructions(){$('instr').textContent=instrText()}

/* ---------- zoom ---------- */
let zraf=0,fitMode=true; // fitMode: o gráfico se reajusta à tela sozinho até o usuário dar zoom
function setZoom(z){
  z=Math.max(3,Math.min(40,Math.round(z)));
  if(z===+$('zoom').value)return;
  fitMode=false;
  const wr=$('chartwrap'),fx=(wr.scrollLeft+wr.clientWidth/2)/wr.scrollWidth,fy=(wr.scrollTop+wr.clientHeight/2)/wr.scrollHeight;
  $('zoom').value=z;$('zv').textContent=z;
  cancelAnimationFrame(zraf);
  zraf=requestAnimationFrame(()=>{
    draw();
    wr.scrollLeft=fx*wr.scrollWidth-wr.clientWidth/2;wr.scrollTop=fy*wr.scrollHeight-wr.clientHeight/2;
    saveSettings();
  });
}
function fitZoom(){
  if(!G)return;
  fitMode=true;
  const wr=$('chartwrap'),avail=wr.clientWidth-2*24-2;
  const z=Math.max(3,Math.min(40,Math.floor(avail/G.w)));
  $('zoom').value=z;$('zv').textContent=z;draw();wr.scrollLeft=0;wr.scrollTop=0;
}
(()=>{
  const wr=$('chartwrap');let d0=0,z0=0;
  const dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  wr.addEventListener('touchstart',e=>{if(e.touches.length===2){d0=dist(e.touches);z0=+$('zoom').value}},{passive:true});
  wr.addEventListener('touchmove',e=>{if(e.touches.length===2&&d0){e.preventDefault();setZoom(z0*dist(e.touches)/d0)}},{passive:false});
  wr.addEventListener('touchend',e=>{if(e.touches.length<2)d0=0});
})();

/* ---------- avisos e compartilhamento ---------- */
let tt=0;
function toast(msg){const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,2600)}
async function shareOrSave(name,blob,title){
  const file=new File([blob],name,{type:blob.type});
  if(navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({files:[file],title});return}
    catch(e){if(e.name==='AbortError')return}
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  toast('Arquivo baixado');
}
$('dlpng').addEventListener('click',()=>{
  const cv=document.createElement('canvas');
  const cell=Math.min(Math.max(24,+$('zoom').value),Math.floor(6500/Math.max(G.w,G.h/ratioY())));
  drawChart(cv,cell,$('mode').value,true,0);
  cv.toBlob(b=>b&&shareOrSave('grafico-croche.png',b,'Gráfico de crochê'),'image/png');
});
$('dltxt').addEventListener('click',()=>shareOrSave('instrucoes-croche.txt',new Blob([instrText()],{type:'text/plain'}),'Instruções de crochê'));
$('copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(instrText());$('copy').textContent='Copiado!'}
  catch(e){$('copy').textContent='Selecione e copie'}
  setTimeout(()=>$('copy').textContent='Copiar',1800);
});

/* ---------- configurações (localStorage) ---------- */
const IDS=['w','k','c','sharp','clean','gauge','gaugeR','yarnCm','yarnPct','skein','mode','dir','zoom','lt'];
const getSettings=()=>{const s={line:$('line').checked,ypal:$('ypal').checked};IDS.forEach(i=>s[i]=$(i).value);return s};
function applySettings(s){
  if(!s)return;
  IDS.forEach(i=>{if(s[i]!=null)$(i).value=s[i]});
  if(s.line!=null)$('line').checked=!!s.line;
  $('ypal').checked=!!s.ypal;
  syncLabels();
}
const saveSettings=()=>{try{localStorage.setItem('croche.settings',JSON.stringify(getSettings()))}catch(e){}};

/* ---------- projetos (IndexedDB) ---------- */
const DB=new Promise((res,rej)=>{
  const q=indexedDB.open('croche',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('projects',{keyPath:'id'});
  q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);
});
async function tx(mode,fn){
  const db=await DB;
  return new Promise((res,rej)=>{
    const t=db.transaction('projects',mode),r=fn(t.objectStore('projects'));
    t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);
  });
}
const dbAll=()=>tx('readonly',s=>s.getAll());
const dbPut=p=>tx('readwrite',s=>s.put(p));
const dbDel=id=>tx('readwrite',s=>s.delete(id));
const dbGet=id=>tx('readonly',s=>s.get(id));

function thumb(){
  const c=document.createElement('canvas'),cell=Math.max(1,Math.floor(96/Math.max(G.w,G.h)));
  c.width=G.w*cell;c.height=G.h*cell;const x=c.getContext('2d');
  for(let y=0;y<G.h;y++)for(let i=0;i<G.w;i++){x.fillStyle=`rgb(${G.pal[G.idx[y*G.w+i]]})`;x.fillRect(i*cell,y*cell,cell,cell)}
  return c.toDataURL('image/png');
}
let pt=0;
function persist(){
  saveSettings();
  if(!cur)return;
  clearTimeout(pt);
  pt=setTimeout(()=>{
    if(!cur||!G)return;
    dbPut({id:cur.id,name:cur.name,updated:Date.now(),blob:cur.blob,settings:getSettings(),crop,row:cur.row||0,w:G.w,h:G.h,thumb:thumb(),edits:G.pal.some((c,k)=>isEdited(k))?{pal:G.pal.map(c=>c.slice()),orig:G.orig.map(c=>c.slice())}:null}).catch(()=>{});
  },500);
}
async function ensureProject(name){
  if(cur)return cur;
  const blob=await new Promise(r=>src.toBlob(r,'image/jpeg',.9));
  cur={id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())),name:name||$('srcname').dataset.name||('Projeto '+new Date().toLocaleDateString('pt-BR')),blob,row:0};
  persist();return cur;
}
$('save').addEventListener('click',async()=>{
  try{await ensureProject();persist();toast('Projeto salvo neste aparelho')}
  catch(e){toast('Não consegui salvar aqui')}
});
async function openProject(id){
  const p=await dbGet(id);if(!p)return;
  const img=new Image(),u=URL.createObjectURL(p.blob);
  img.onload=()=>{
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    c.getContext('2d').drawImage(img,0,0);URL.revokeObjectURL(u);
    applySettings(p.settings);
    cur={id:p.id,name:p.name,blob:p.blob,row:p.row||0};
    pendingEdits=p.edits||null;
    setSource(c,p.name,{crop:p.crop,keep:true});
    $('projdlg').close();toast('Projeto aberto');
  };
  img.src=u;
}
async function renderProjects(){
  const box=$('projlist'),list=(await dbAll()).sort((a,b)=>b.updated-a.updated);
  box.textContent='';
  if(!list.length){const p=document.createElement('p');p.className='hint';p.textContent='Nenhum projeto salvo ainda. Ao escolher uma imagem ou abrir o modo carreira, o projeto é salvo sozinho.';box.append(p);return}
  for(const p of list){
    const d=document.createElement('div');d.className='pj';
    const im=document.createElement('img');im.src=p.thumb||'';im.alt='';
    const m=document.createElement('div');m.className='meta';
    const b=document.createElement('b');b.textContent=p.name;
    m.append(b,`${p.w} × ${p.h} pontos · carreira ${Math.min(p.row||0,p.h)}/${p.h}`);
    const bt=document.createElement('div');bt.className='btns';
    const o=document.createElement('button');o.className='btn sm';o.textContent='Abrir';o.onclick=()=>openProject(p.id);
    const r=document.createElement('button');r.className='btn sec sm';r.textContent='Nome';r.onclick=async()=>{
      const n=prompt('Nome do projeto',p.name);if(n&&n.trim()){const q=await dbGet(p.id);q.name=n.trim().slice(0,60);await dbPut(q);if(cur&&cur.id===p.id)cur.name=q.name;renderProjects()}};
    const x=document.createElement('button');x.className='btn sec sm';x.textContent='Excluir';x.onclick=async()=>{
      if(!confirm(`Excluir "${p.name}"?`))return;await dbDel(p.id);if(cur&&cur.id===p.id)cur=null;renderProjects()};
    bt.append(o,r,x);d.append(im,m,bt);box.append(d);
  }
}
$('projbtn').addEventListener('click',async()=>{await renderProjects();$('projdlg').showModal()});
$('projclose').addEventListener('click',()=>$('projdlg').close());

/* ---------- imagem e recorte ---------- */
function fitImage(img){
  const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height,s=Math.min(1,MAXSIDE/Math.max(W,H));
  const w=Math.max(1,Math.round(W*s)),h=Math.max(1,Math.round(H*s));
  let from=img,fw=W,fh=H;
  while(fw/2>w){const nw=Math.ceil(fw/2),nh=Math.ceil(fh/2),t=document.createElement('canvas');t.width=nw;t.height=nh;
    const x=t.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,nw,nh);x.imageSmoothingQuality='high';x.drawImage(from,0,0,nw,nh);from=t;fw=nw;fh=nh}
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.imageSmoothingQuality='high';x.drawImage(from,0,0,w,h);
  return c;
}
function setSource(canvas,name,o={}){
  src=canvas;crop=o.crop||null;
  const sn=$('srcname');sn.textContent=name;sn.dataset.name=name;
  $('cropbox').hidden=false;
  if(o.auto){
    const ln=looksLikeLineArt();$('line').checked=ln;
    if(ln)sn.textContent=name+' — parece um desenho de linhas: ativei o modo traço.';
  }
  drawCrop();convert();fitZoom();
}
function drawCrop(){
  const cv=$('crop'),s=Math.min(320/src.width,260/src.height);
  cv.width=Math.round(src.width*s);cv.height=Math.round(src.height*s);
  const x=cv.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);
  x.drawImage(src,0,0,cv.width,cv.height);
  if(crop){
    const a=crop.x*s,b=crop.y*s,c=crop.w*s,d=crop.h*s;
    x.fillStyle='rgba(0,0,0,.45)';
    x.fillRect(0,0,cv.width,b);x.fillRect(0,b+d,cv.width,cv.height-b-d);
    x.fillRect(0,b,a,d);x.fillRect(a+c,b,cv.width-a-c,d);
    x.strokeStyle='#e0705f';x.lineWidth=2;x.strokeRect(a+1,b+1,c-2,d-2);
  }
}
(()=>{
  const cv=$('crop');let st=null;
  const pos=e=>{const r=cv.getBoundingClientRect();
    return[Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*src.width,Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*src.height]};
  cv.addEventListener('pointerdown',e=>{st=pos(e);cv.setPointerCapture(e.pointerId)});
  cv.addEventListener('pointermove',e=>{
    if(!st)return;const p=pos(e);
    crop={x:Math.min(st[0],p[0]),y:Math.min(st[1],p[1]),w:Math.abs(p[0]-st[0]),h:Math.abs(p[1]-st[1])};drawCrop();
  });
  cv.addEventListener('pointerup',()=>{
    if(!st)return;st=null;
    if(!crop||crop.w<src.width*.04||crop.h<src.height*.04)crop=null;
    else crop={x:Math.round(crop.x),y:Math.round(crop.y),w:Math.max(1,Math.round(crop.w)),h:Math.max(1,Math.round(crop.h))};
    drawCrop();convert();
  });
  cv.addEventListener('pointercancel',()=>{st=null});
  $('cropclear').addEventListener('click',()=>{crop=null;drawCrop();convert()});
})();
function loadFile(f){
  if(!f||!f.type.startsWith('image/'))return;
  const img=new Image(),u=URL.createObjectURL(f);
  img.onload=async()=>{
    const c=fitImage(img);URL.revokeObjectURL(u);
    cur=null;
    const name=f.name&&f.name!=='image.jpg'?f.name.replace(/\.[^.]+$/,''):'Foto '+new Date().toLocaleDateString('pt-BR');
    setSource(c,name,{auto:true});
    try{await ensureProject(name)}catch(e){}
  };
  img.onerror=()=>{$('srcname').textContent='Não consegui abrir essa imagem.'};
  img.src=u;
}
function sample(){
  const c=document.createElement('canvas');c.width=300;c.height=270;const x=c.getContext('2d');
  x.fillStyle='#f6ecd9';x.fillRect(0,0,300,270);
  x.fillStyle='#cfe3c0';x.fillRect(0,215,300,55);
  x.fillStyle='#d6453d';x.beginPath();x.moveTo(150,215);
  x.bezierCurveTo(30,140,60,30,150,90);x.bezierCurveTo(240,30,270,140,150,215);x.fill();
  x.fillStyle='#f4c542';
  [[60,60],[240,60],[45,180],[255,180]].forEach(([a,b])=>{x.beginPath();x.arc(a,b,16,0,7);x.fill()});
  x.fillStyle='#fff';x.beginPath();x.ellipse(118,95,18,10,-.6,0,7);x.fill();
  return c;
}
$('pick').addEventListener('click',()=>$('file').click());
$('cam').addEventListener('click',()=>$('filecam').click());
for(const i of['file','filecam'])$(i).addEventListener('change',e=>{loadFile(e.target.files[0]);e.target.value=''});
['dragover','dragenter'].forEach(t=>$('drop').addEventListener(t,e=>{e.preventDefault();$('drop').classList.add('over')}));
['dragleave','drop'].forEach(t=>$('drop').addEventListener(t,e=>{e.preventDefault();$('drop').classList.remove('over')}));
$('drop').addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));

/* ---------- controles ---------- */
let raf=0;
const later=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(convert)};
for(const i of['w','k','c','lt','sharp','clean'])$(i).addEventListener('input',()=>{$(LABELS[i]).textContent=$(i).value;later()});
$('line').addEventListener('change',later);
$('ypal').addEventListener('change',later);
$('mode').addEventListener('change',()=>{draw();saveSettings()});
$('dir').addEventListener('change',()=>{instructions();saveSettings();persist()});
for(const i of['yarnCm','yarnPct','skein'])$(i).addEventListener('input',()=>{if(!G)return;legend();instructions();persist()});
for(const i of['gauge','gaugeR'])$(i).addEventListener('change',()=>{later()});
$('zin').addEventListener('click',()=>setZoom(+$('zoom').value+3));
$('zout').addEventListener('click',()=>setZoom(+$('zoom').value-3));
$('zfit').addEventListener('click',fitZoom);

/* ---------- modo carreira ---------- */
const RM={row:1};
let wl=null;
async function lock(){try{wl=await navigator.wakeLock?.request('screen')}catch(e){}}
function unlock(){try{wl&&wl.release()}catch(e){}wl=null}
document.addEventListener('visibilitychange',()=>{if(!$('rm').hidden&&document.visibilityState==='visible')lock()});
async function openRM(){
  if(!G)return;
  try{await ensureProject()}catch(e){}
  if(!cur)cur={id:'tmp',name:'Projeto',blob:null,row:0};
  RM.row=Math.max(1,Math.min(G.h+1,cur.row||1));cur.row=RM.row;
  $('rm').hidden=false;document.body.style.overflow='hidden';
  history.pushState({rm:1},'');lock();renderRM();persist();
}
function closeRM(){
  if($('rm').hidden)return;
  $('rm').hidden=true;document.body.style.overflow='';unlock();draw();
  const wr=$('chartwrap'),{h}=G,z=+$('zoom').value,m=z>=12?28:24;
  if(cur&&cur.row>=1&&cur.row<=h)wr.scrollTop=Math.max(0,m+(h-cur.row)*Math.max(2,Math.round(z*ratioY()))-wr.clientHeight/2);
}
function setRow(n){
  RM.row=Math.max(1,Math.min(G.h+1,n));cur.row=RM.row;
  if(cur.id!=='tmp')persist();renderRM();$('rm').querySelector('.rm-body').scrollTop=0;
}
function runsText(r){return rowRuns(r).runs.map(([v,n])=>`${n} ${letter(v)}`).join(', ')}
function renderRM(){
  const {h}=G,r=RM.row,done=r>h;
  $('rmprog').style.width=Math.min(100,(Math.min(r-1,h)/h)*100)+'%';
  $('rmjump').max=h;$('rmjump').value=done?'':r;
  const box=$('rmruns');box.textContent='';
  if(done){
    $('rmnum').textContent='Peça concluída!';$('rmof').textContent=`${h} carreiras`;
    $('rmdir').textContent='';$('rmnext').textContent='';$('rmtip').hidden=true;
    $('rmnextbtn').disabled=true;$('rmprev').disabled=false;drawStrip(h);return;
  }
  $('rmtip').hidden=false;$('rmnextbtn').disabled=false;$('rmprev').disabled=r<=1;
  $('rmnum').textContent=`Carreira ${r}`;$('rmof').textContent=`de ${h}`;
  const {runs,back}=rowRuns(r);
  $('rmdir').textContent=back?'← da direita para a esquerda':'→ da esquerda para a direita';
  for(const [v,n] of runs){
    const b=document.createElement('button');b.type='button';b.className='run';
    b.setAttribute('aria-label',`${n} pontos da cor ${letter(v)}`);
    const a=document.createElement('span');a.className='rn';a.textContent=n;
    const c=G.pal[v],l=document.createElement('span');l.className='rc';
    l.style.background=`rgb(${c})`;l.style.color=lum(c)>150?'#000':'#fff';l.textContent=letter(v);
    b.append(a,l);b.onclick=()=>b.classList.toggle('done');box.append(b);
  }
  $('rmnextbtn').textContent=r===h?'Terminar ✓':'Próxima ✓';
  $('rmnext').textContent=r<h?`Depois, carreira ${r+1}: ${runsText(r+1)}`:'Esta é a última carreira.';
  drawStrip(r);
}
function drawStrip(r){
  const cv=$('rstrip'),{w,h,idx,pal}=G,cw=cv.parentElement.clientWidth||320;
  const cell=Math.max(2,Math.min(24,Math.floor((cw-2)/w)));
  const cr=Math.min(r,h),top=Math.min(h,cr+5),bot=Math.max(1,cr-3),n=top-bot+1;
  const cy=Math.max(2,Math.round(cell*ratioY()));cv.width=w*cell;cv.height=n*cy;
  const x=cv.getContext('2d');
  for(let rr=top;rr>=bot;rr--){
    const y=(top-rr)*cy;
    for(let i=0;i<w;i++){x.fillStyle=`rgb(${pal[idx[(h-rr)*w+i]]})`;x.fillRect(i*cell,y,cell,cy)}
    if(rr!==r){x.fillStyle='rgba(255,255,255,.55)';x.fillRect(0,y,w*cell,cy)}
  }
  if(r<=h){x.strokeStyle='#d4002a';x.lineWidth=3;const y=(top-r)*cy;x.strokeRect(1.5,y+1.5,w*cell-3,cy-3)}
}
$('rowbtn').addEventListener('click',openRM);
$('rmclose').addEventListener('click',()=>{if(history.state&&history.state.rm)history.back();else closeRM()});
window.addEventListener('popstate',closeRM);
$('rmprev').addEventListener('click',()=>setRow(RM.row-1));
$('rmnextbtn').addEventListener('click',()=>setRow(RM.row+1));
$('rmjump').addEventListener('change',e=>{const n=parseInt(e.target.value,10);if(n)setRow(n)});

/* ---------- fixar gráfico (celular) e layout do PC ---------- */
$('pin').addEventListener('click',()=>{
  const on=$('chartcard').classList.toggle('pinned');
  $('pin').setAttribute('aria-pressed',on);
  try{localStorage.setItem('croche.pin',on?'1':'')}catch(e){}
  if(on)$('chartcard').scrollIntoView({block:'start'});
});
try{if(localStorage.getItem('croche.pin')){$('chartcard').classList.add('pinned');$('pin').setAttribute('aria-pressed','true')}}catch(e){}
function setTab(t){
  document.querySelector('main').dataset.tab=t;
  document.querySelectorAll('.sidetabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===t));
  try{localStorage.setItem('croche.tab',t)}catch(e){}
}
document.querySelectorAll('.sidetabs button').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));
try{setTab(localStorage.getItem('croche.tab')==='instr'?'instr':'cores')}catch(e){setTab('cores')}
let rz=0;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(G&&matchMedia('(min-width:861px)').matches)draw()},150)});

/* ---------- largura das colunas (PC) ---------- */
(()=>{
  const main=document.querySelector('main'),LIM={c1:[260,560,330],c3:[240,560,320]},MIN_CHART=380;
  let cols={};try{cols=JSON.parse(localStorage.getItem('croche.cols')||'{}')||{}}catch(e){}
  const clamp=(k,v)=>{
    const [lo,hi]=LIM[k],other=k==='c1'?(cols.c3||LIM.c3[2]):(cols.c1||LIM.c1[2]);
    const room=main.clientWidth-40-32-other-MIN_CHART; // largura que sobra sem espremer o gráfico
    return Math.round(Math.max(lo,Math.min(hi,room,v)));
  };
  const apply=()=>{
    for(const k of['c1','c3']){if(cols[k])main.style.setProperty('--'+k,cols[k]+'px');else main.style.removeProperty('--'+k)}
  };
  const save=()=>{try{localStorage.setItem('croche.cols',JSON.stringify(cols))}catch(e){}};
  const cur=k=>cols[k]||document.querySelector(k==='c1'?'.left':'#legendcard,#instrcard')?.getBoundingClientRect().width||LIM[k][2];
  function setup(el,k,dir){
    let x0=0,w0=0;
    el.addEventListener('pointerdown',e=>{
      x0=e.clientX;w0=Math.round(k==='c1'?document.querySelector('.left').getBoundingClientRect().width:document.querySelector('.sidetabs').getBoundingClientRect().width);
      el.setPointerCapture(e.pointerId);el.classList.add('drag');document.body.classList.add('resizing');e.preventDefault();
    });
    el.addEventListener('pointermove',e=>{
      if(!el.classList.contains('drag'))return;
      cols[k]=clamp(k,w0+dir*(e.clientX-x0));apply();
    });
    const end=()=>{if(!el.classList.contains('drag'))return;el.classList.remove('drag');document.body.classList.remove('resizing');save();if(G)draw()};
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
    el.addEventListener('dblclick',()=>{delete cols[k];apply();save()});
    el.addEventListener('keydown',e=>{
      const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
      if(!d&&e.key!=='Home')return;e.preventDefault();
      if(e.key==='Home'){delete cols[k]}else{
        const w=k==='c1'?document.querySelector('.left').getBoundingClientRect().width:document.querySelector('.sidetabs').getBoundingClientRect().width;
        cols[k]=clamp(k,Math.round(w)+dir*d*24);
      }
      apply();save();
    });
  }
  setup($('rz1'),'c1',1);setup($('rz2'),'c3',-1);
  apply();
  addEventListener('resize',()=>{let ch=false;for(const k of['c1','c3'])if(cols[k]){const v=clamp(k,cols[k]);if(v!==cols[k]){cols[k]=v;ch=true}}if(ch)apply()});
})();

/* ---------- tutorial ---------- */
function openHelp(topic){
  const d=$('helpdlg');
  d.querySelectorAll('details').forEach(x=>x.open=false);
  const t=topic&&d.querySelector(`details[data-t="${topic}"]`);
  if(t)t.open=true;
  if(!d.open)d.showModal();
  d.scrollTop=0;
  if(t)setTimeout(()=>t.scrollIntoView({block:'start'}),30);
  try{localStorage.setItem('croche.help','1')}catch(e){}
}
document.addEventListener('click',e=>{
  const q=e.target.closest('[data-help]');
  if(q){e.preventDefault();e.stopPropagation();openHelp(q.dataset.help)}
});
$('helpclose').addEventListener('click',()=>$('helpdlg').close());

/* ---------- início ---------- */
try{applySettings(JSON.parse(localStorage.getItem('croche.settings')||'null'))}catch(e){}
syncLabels();
setSource(sample(),'Exemplo: coração (envie sua imagem)');
try{if(!localStorage.getItem('croche.help'))setTimeout(()=>openHelp('comecar'),600)}catch(e){}
window.__test={convert,get G(){return G},instrText,get cur(){return cur}};

if('serviceWorker' in navigator){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had)toast('Nova versão instalada. Feche e abra o app para usar.')});
}
