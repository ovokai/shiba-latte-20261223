// Shiba Barista Latte Art Sprint — zero-dependency raster illustration.
// Renders at 2x supersampling, box-downsamples to 1024x1024, encodes PNG by hand.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const W = 1024, H = 1024, S = 2, SW = W * S, SH = H * S;
const buf = new Uint8Array(SW * SH * 3);
type C = [number, number, number];
const hex = (h: string): C => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
function setPx(x:number,y:number,c:C){ if(x<0||y<0||x>=SW||y>=SH) return; const i=(y*SW+x)*3; buf[i]=c[0];buf[i+1]=c[1];buf[i+2]=c[2]; }
function blendPx(x:number,y:number,c:C,a:number){ if(x<0||y<0||x>=SW||y>=SH) return; const i=(y*SW+x)*3; buf[i]=buf[i]*(1-a)+c[0]*a; buf[i+1]=buf[i+1]*(1-a)+c[1]*a; buf[i+2]=buf[i+2]*(1-a)+c[2]*a; }

// vertical gradient background
function vgrad(top:C, bot:C){ for(let y=0;y<SH;y++){ const t=y/SH; const c:C=[top[0]+(bot[0]-top[0])*t, top[1]+(bot[1]-top[1])*t, top[2]+(bot[2]-top[2])*t]; for(let x=0;x<SW;x++) setPx(x,y,c);} }
function rect(x:number,y:number,w:number,h:number,c:C){ const x0=Math.round(x*S),y0=Math.round(y*S),x1=Math.round((x+w)*S),y1=Math.round((y+h)*S); for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++)setPx(xx,yy,c); }
function ellipse(cx:number,cy:number,rx:number,ry:number,c:C,rot=0){
  const R=Math.max(rx,ry), cos=Math.cos(rot), sin=Math.sin(rot);
  const x0=Math.floor((cx-R)*S),x1=Math.ceil((cx+R)*S),y0=Math.floor((cy-R)*S),y1=Math.ceil((cy+R)*S);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){ const dx=x/S-cx, dy=y/S-cy; const u=dx*cos+dy*sin, v=-dx*sin+dy*cos; if((u*u)/(rx*rx)+(v*v)/(ry*ry)<=1) setPx(x,y,c); }
}
function ellipseA(cx:number,cy:number,rx:number,ry:number,c:C,a:number){
  const x0=Math.floor((cx-rx)*S),x1=Math.ceil((cx+rx)*S),y0=Math.floor((cy-ry)*S),y1=Math.ceil((cy+ry)*S);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){ const dx=(x/S-cx)/rx, dy=(y/S-cy)/ry; if(dx*dx+dy*dy<=1) blendPx(x,y,c,a); }
}
function poly(pts:[number,number][],c:C){
  let minY=1e9,maxY=-1e9,minX=1e9,maxX=-1e9;
  for(const p of pts){minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1]);}
  const x0=Math.floor(minX*S),x1=Math.ceil(maxX*S),y0=Math.floor(minY*S),y1=Math.ceil(maxY*S);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const px=x/S, py=y/S; let inside=false;
    for(let i=0,j=pts.length-1;i<pts.length;j=i++){
      const [xi,yi]=pts[i],[xj,yj]=pts[j];
      if(((yi>py)!==(yj>py)) && px < (xj-xi)*(py-yi)/(yj-yi)+xi) inside=!inside;
    }
    if(inside) setPx(x,y,c);
  }
}
function line(x1:number,y1:number,x2:number,y2:number,w:number,c:C){
  const d=Math.hypot(x2-x1,y2-y1), steps=Math.max(2,Math.ceil(d*S));
  for(let i=0;i<=steps;i++){ const t=i/steps; ellipse(x1+(x2-x1)*t, y1+(y2-y1)*t, w/2, w/2, c); }
}
function curve(pts:[number,number][],w:number,c:C){
  // quadratic-ish: sample Catmull-Rom through points
  const P=[pts[0],...pts,pts[pts.length-1]];
  for(let s=0;s<P.length-3;s++){
    for(let i=0;i<=40;i++){ const t=i/40,t2=t*t,t3=t2*t;
      const x=0.5*((2*P[s+1][0])+(-P[s][0]+P[s+2][0])*t+(2*P[s][0]-5*P[s+1][0]+4*P[s+2][0]-P[s+3][0])*t2+(-P[s][0]+3*P[s+1][0]-3*P[s+2][0]+P[s+3][0])*t3);
      const y=0.5*((2*P[s+1][1])+(-P[s][1]+P[s+2][1])*t+(2*P[s][1]-5*P[s+1][1]+4*P[s+2][1]-P[s+3][1])*t2+(-P[s][1]+3*P[s+1][1]-3*P[s+2][1]+P[s+3][1])*t3);
      ellipse(x,y,w/2,w/2,c);
    }
  }
}
function rrect(x:number,y:number,w:number,h:number,r:number,c:C){
  rect(x+r,y,w-2*r,h,c); rect(x,y+r,w,h-2*r,c);
  ellipse(x+r,y+r,r,r,c); ellipse(x+w-r,y+r,r,r,c); ellipse(x+r,y+h-r,r,r,c); ellipse(x+w-r,y+h-r,r,r,c);
}
function heart(cx:number,cy:number,size:number,c:C,sy=1){
  const pts:[number,number][]=[];
  for(let i=0;i<=60;i++){ const t=i/60*Math.PI*2;
    const x=16*Math.pow(Math.sin(t),3);
    const y=13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t);
    pts.push([cx+x*size/16, cy-y*size/16*sy]);
  }
  poly(pts,c);
}
function ring(cx:number,cy:number,r:number,w:number,c:C,a0=0,a1=Math.PI*2){
  const steps=Math.ceil(Math.abs(a1-a0)*r*S/2);
  for(let i=0;i<=steps;i++){ const a=a0+(a1-a0)*i/steps; ellipse(cx+Math.cos(a)*r, cy+Math.sin(a)*r, w/2,w/2,c); }
}

// ---------- palette ----------
const cream=hex('#fff3df'), wall1=hex('#f7d9ae'), wall2=hex('#eebd85');
const orange=hex('#e07b2a'), orangeD=hex('#c45f18'), orangeL=hex('#f09a44');
const furCream=hex('#fff6e8'), ink=hex('#2b1a12'), pink=hex('#f2a49b');
const teal=hex('#1f6f5b'), tealD=hex('#175544'), tealL=hex('#2b8a70');
const wood=hex('#8a5527'), woodD=hex('#6e421d'), woodL=hex('#a86f36');
const coffee=hex('#6b3a1e'), coffeeL=hex('#8a5228'), milk=hex('#fffaf0');
const silver=hex('#cfd6da'), silverD=hex('#9aa7ad'), silverL=hex('#eef3f5');
const red=hex('#c0392b'), gold=hex('#e9b44c');

// ---------- background: cafe wall ----------
vgrad(wall1, wall2);
// wall panel stripes
for(let i=0;i<8;i++) rect(i*128+62,0,4,760,hex('#e3ac72'));
// window / menu board top-right
rrect(716,64,248,300,18,hex('#4a3220'));
rrect(732,80,216,268,12,hex('#2e3b33'));
// chalk menu lines + cup doodle
for(let i=0;i<5;i++){ rect(756,116+i*34, i%2?110:150, 9, hex('#dfe8dc')); ellipse(928,120+i*34,7,7,gold); }
curve([[792,306],[792,330],[856,330],[856,306]],7,hex('#dfe8dc'));
line(788,304,860,304,7,hex('#dfe8dc'));
curve([[856,312],[880,314],[876,330],[856,330]],6,hex('#dfe8dc'));
curve([[812,292],[806,280],[818,270]],5,hex('#dfe8dc'));
curve([[838,292],[832,280],[844,270]],5,hex('#dfe8dc'));
// shelf top-left with jars/cups
rect(48,238,300,16,woodD); rect(48,254,300,6,wood);
const jarCols=['#c0392b','#1f6f5b','#e9b44c','#7a4a21'];
for(let i=0;i<4;i++){ const x=70+i*72; rrect(x,168,52,70,10,hex(jarCols[i])); rect(x+6,156,40,14,woodD); ellipse(x+26,203,15,15,cream); }
// hanging lamps
for(const lx of [170,500]){
  line(lx,0,lx,86,5,ink);
  poly([[lx-52,140],[lx+52,140],[lx+24,84],[lx-24,84]],tealD);
  ellipse(lx,146,20,14,gold); ellipseA(lx,160,74,44,gold,0.16);
}
// bunting
curve([[0,36],[256,92],[512,44],[768,92],[1024,36]],4,hex('#8a5527'));
const bunt=['#c0392b','#e9b44c','#1f6f5b','#f2a49b','#e07b2a'];
for(let i=0;i<13;i++){ const x=40+i*78, y=52+Math.sin(i/12*Math.PI*2)*16; poly([[x,y],[x+44,y+4],[x+22,y+48]],hex(bunt[i%5])); }
// floor / counter
rect(0,790,1024,234,wood);
rect(0,790,1024,22,woodL);
for(let i=0;i<6;i++) rect(0,846+i*32,1024,4,woodD);
ellipseA(512,812,470,26,ink,0.14);

// ---------- curled tail (left) ----------
ring(150,690,86,58,orange,Math.PI*0.7,Math.PI*2.45);
ring(150,690,52,44,orangeL,Math.PI*0.9,Math.PI*2.5);
ellipse(196,618,30,24,furCream);

// ---------- body ----------
ellipse(400,700,215,225,orange);            // torso
ellipse(400,745,150,175,furCream);          // cream chest/belly
// legs/feet behind counter mostly hidden; paws on counter later

// ---------- head ----------
const HX=400, HY=380;
// ears (pointed triangles with rounded feel via layered polys)
poly([[HX-168,HY-92],[HX-196,HY-268],[HX-62,HY-168]],orangeD);
poly([[HX+168,HY-92],[HX+196,HY-268],[HX+62,HY-168]],orangeD);
poly([[HX-152,HY-116],[HX-172,HY-228],[HX-86,HY-158]],pink);
poly([[HX+152,HY-116],[HX+172,HY-228],[HX+86,HY-158]],pink);
ellipse(HX,HY,196,178,orange);               // skull
ellipse(HX,HY-52,178,120,orangeL);           // forehead light
// cream cheeks / muzzle mask (classic shiba urajiro)
ellipse(HX-108,HY+78,96,88,furCream);
ellipse(HX+108,HY+78,96,88,furCream);
ellipse(HX,HY+96,118,92,furCream);
// brow spots (cream dots above eyes)
ellipse(HX-84,HY-64,26,17,furCream,-0.3);
ellipse(HX+84,HY-64,26,17,furCream,0.3);
// eyes: focused, looking down-right toward cup
ellipse(HX-82,HY-6,27,32,ink);
ellipse(HX+82,HY-6,27,32,ink);
ellipse(HX-72,HY+6,10,12,hex('#ffffff'));
ellipse(HX+92,HY+6,10,12,hex('#ffffff'));
ellipse(HX-92,HY-16,6,7,hex('#ffffff'));
ellipse(HX+72,HY-16,6,7,hex('#ffffff'));
// determined eyebrows angled down toward center
line(HX-122,HY-52,HX-48,HY-34,13,orangeD);
line(HX+122,HY-52,HX+48,HY-34,13,orangeD);
// nose + focused mouth (small, tongue tip of concentration)
ellipse(HX,HY+62,34,25,ink);
ellipse(HX-11,HY+54,11,7,hex('#6b5548'));
curve([[HX,HY+86],[HX,HY+104],[HX-30,HY+116]],7,ink);
curve([[HX,HY+104],[HX+30,HY+116]],7,ink);
ellipse(HX+34,HY+122,17,22,pink,0.4);        // tongue sticking out sideways
line(HX+30,HY+106,HX+40,HY+136,4,hex('#d97f74'));
// blush
ellipseA(HX-148,HY+62,34,19,pink,0.65);
ellipseA(HX+148,HY+62,34,19,pink,0.65);
// whisker dots
for(const [dx,dy] of [[-58,84],[-44,96],[58,84],[44,96]] as [number,number][]) ellipse(HX+dx,HY+dy,3.5,3.5,hex('#c9a582'));

// barista cap (flat cap between ears)
ellipse(HX,HY-158,128,52,tealD);
ellipse(HX,HY-176,104,44,teal);
ellipse(HX,HY-140,150,26,tealD);             // brim band
ellipse(HX,HY-196,20,13,gold);               // button
heart(HX,HY-168,15,gold);                    // tiny heart badge on cap

// neckerchief
poly([[HX-72,HY+168],[HX+72,HY+168],[HX,HY+252]],red);
ellipse(HX,HY+172,26,20,hex('#a02c20'));

// ---------- apron ----------
poly([[292,632],[508,632],[548,1024],[252,1024]],teal);
poly([[292,632],[508,632],[520,760],[280,760]],tealL);
// straps
line(322,640,338,556,24,tealD);
line(478,640,462,556,24,tealD);
ellipse(330,632,12,12,gold); ellipse(470,632,12,12,gold);
// waist band + bow at side
rect(262,748,276,30,tealD);
ellipse(538,763,16,16,tealD);
// pocket with paw print
rrect(338,820,124,104,14,tealD);
rrect(338,820,124,26,12,tealL);
ellipse(400,884,22,17,cream);
for(const [dx,dy] of [[-30,-16],[-11,-26],[11,-26],[30,-16]] as [number,number][]) ellipse(400+dx,884+dy,9,12,cream);
// name tag
rrect(352,664,84,36,8,cream);
heart(372,682,10,red); rect(390,676,32,6,ink); rect(390,687,22,5,hex('#8a7a6a'));

// ---------- left arm resting / steadying saucer ----------
curve([[268,640],[196,730],[226,824]],74,orange);
ellipse(238,838,46,32,furCream);             // paw
for(let i=0;i<3;i++) line(214+i*24,820,212+i*24,842,5,hex('#d8bfa4'));

// ---------- cup (foreground right) ----------
const CX=742, CY=800;
// saucer
ellipse(CX,918,196,42,hex('#e8ded0'));
ellipse(CX,910,196,42,cream);
ellipse(CX,908,128,26,hex('#e3d3ba'));
// cup body (trapezoid with curved sides via polygon)
poly([[CX-158,CY-78],[CX+158,CY-78],[CX+128,CY+96],[CX+70,CY+118],[CX-70,CY+118],[CX-128,CY+96]],hex('#fdf8ee'));
poly([[CX-158,CY-78],[CX-104,CY-78],[CX-92,CY+108],[CX-128,CY+96]],hex('#efe2cc')); // shade left
// handle
ring(CX+178,CY+8,58,30,hex('#fdf8ee'),-Math.PI*0.55,Math.PI*0.55);
ring(CX+178,CY+8,58,10,hex('#e3d3ba'),-Math.PI*0.4,Math.PI*0.4);
// decorative band + paw on cup
poly([[CX-146,CY+34],[CX+146,CY+34],[CX+140,CY+66],[CX-140,CY+66]],teal);
ellipse(CX,CY+50,17,13,cream);
for(const [dx,dy] of [[-23,-11],[-8,-19],[8,-19],[23,-11]] as [number,number][]) ellipse(CX+dx,CY+50+dy,7,9,cream);
// coffee surface
ellipse(CX,CY-78,158,46,coffee);
ellipse(CX,CY-80,142,38,coffeeL);
// latte art: rosetta-ish heart + rings (drawn in perspective: squash y via layered ellipses/heart scaled)
ellipse(CX,CY-80,104,29,milk);
ellipse(CX,CY-80,88,23,coffeeL);
heart(CX,CY-80,46,milk,0.58);
// squash heart bottom illusion: overlay coffee sliver? keep simple; add leaf strokes
curve([[CX-70,CY-88],[CX-40,CY-96],[CX-14,CY-92]],6,milk);
curve([[CX+70,CY-88],[CX+40,CY-96],[CX+14,CY-92]],6,milk);
// steam curls
curve([[CX-168,CY-120],[CX-188,CY-164],[CX-160,CY-204],[CX-180,CY-244]],11,hex('#ffffff'));
curve([[CX+66,CY-150],[CX+88,CY-198],[CX+58,CY-240],[CX+80,CY-284]],11,hex('#ffffff'));

// ---------- right arm + milk pitcher pouring ----------
curve([[512,636],[580,600],[600,556]],74,orange);
// pitcher: tilted trapezoid, spout toward cup (down-right)
poly([[612,470],[742,512],[716,640],[618,612]],silver);
poly([[612,470],[664,486],[652,628],[618,612]],silverL);
poly([[742,512],[716,640],[676,632],[700,500]],silverD);
// spout lip
poly([[730,500],[786,540],[742,548]],silverD);
// milk surface inside pitcher top
ellipse(676,492,54,15,silverD,0.32);
ellipse(676,490,46,11,milk,0.32);
// handle
curve([[620,496],[566,520],[578,586],[622,600]],20,silverD);
// paw toes over handle
ellipse(596,548,34,28,furCream);
for(let i=0;i<3;i++) line(578+i*18,532,576+i*18,554,5,hex('#d8bfa4'));
// milk stream from spout to cup heart
curve([[778,542],[776,622],[752,700],[742,724]],13,milk);
curve([[778,542],[770,630],[748,706]],5,hex('#ffffff'));
ellipse(CX,CY-84,16,7,milk);                 // splash pool where stream lands
// a few milk droplets
ellipse(792,600,7,10,milk); ellipse(726,656,6,9,milk); ellipse(800,690,5,7,milk);

// ---------- counter props ----------
// coffee beans scattered
for(const [bx,by,r] of [[120,940,0.4],[168,968,-0.3],[540,952,0.8],[596,978,0.1],[930,962,-0.5]] as [number,number,number][]){
  ellipse(bx,by,17,12,coffee,r); curve([[bx-12,by-6],[bx,by],[bx+12,by+6]],4,coffeeL);
}
// croissant plate left
ellipse(132,886,86,22,cream);
ellipse(132,862,62,34,hex('#d98e3b'));
curve([[92,848],[110,872],[104,884]],7,hex('#b56f24'));
curve([[132,838],[138,866],[132,886]],7,hex('#b56f24'));
curve([[172,848],[156,872],[162,884]],7,hex('#b56f24'));
// small plant on menu-board side shelf, clear of the cup handle
rect(928,470,72,10,woodD);
poly([[946,428],[982,428],[976,470],[952,470]],red);
for(let i=0;i<5;i++){ const a=-Math.PI/2+(i-2)*0.45; ellipse(964+Math.cos(a)*26,404+Math.sin(a)*24,10,20,tealL,a+Math.PI/2); }
// concentration sweat drop flying off the focused brow
poly([[648,300],[626,344],[670,344]],hex('#7fc4e8'));
ellipse(648,346,22,18,hex('#7fc4e8'));
ellipse(640,340,7,9,hex('#dff2fc'));
// sparkles around latte art
for(const [sx,sy] of [[556,660],[924,640],[884,560]] as [number,number][]){
  poly([[sx,sy-26],[sx+7,sy-7],[sx+26,sy],[sx+7,sy+7],[sx,sy+26],[sx-7,sy+7],[sx-26,sy],[sx-7,sy-7]],gold);
}
// soft vignette corners
ellipseA(0,0,340,240,hex('#7a4a21'),0.10);
ellipseA(1024,0,340,240,hex('#7a4a21'),0.10);

// ---------- downsample 2x -> 1x ----------
const out = new Uint8Array(W*H*3);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let r=0,g=0,b=0;
  for(let dy=0;dy<S;dy++)for(let dx=0;dx<S;dx++){ const i=((y*S+dy)*SW+(x*S+dx))*3; r+=buf[i];g+=buf[i+1];b+=buf[i+2]; }
  const o=(y*W+x)*3, n=S*S; out[o]=r/n; out[o+1]=g/n; out[o+2]=b/n;
}

// ---------- PNG encode ----------
const crcTable = new Int32Array(256);
for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c = c&1 ? 0xedb88320 ^ (c>>>1) : c>>>1; crcTable[n]=c; }
function crc32(data:Uint8Array){ let c=0xffffffff; for(let i=0;i<data.length;i++) c = crcTable[(c^data[i])&0xff] ^ (c>>>8); return (c^0xffffffff)>>>0; }
function chunk(type:string, data:Uint8Array){
  const len=new Uint8Array(4); new DataView(len.buffer).setUint32(0,data.length);
  const td=new Uint8Array(4+data.length);
  for(let i=0;i<4;i++) td[i]=type.charCodeAt(i);
  td.set(data,4);
  const crc=new Uint8Array(4); new DataView(crc.buffer).setUint32(0,crc32(td));
  return Buffer.concat([len,td,crc]);
}
const ihdr=new Uint8Array(13); const dv=new DataView(ihdr.buffer);
dv.setUint32(0,W); dv.setUint32(4,H); ihdr[8]=8; ihdr[9]=2; // 8-bit RGB
const raw=new Uint8Array(H*(1+W*3));
for(let y=0;y<H;y++){ raw[y*(1+W*3)]=0; raw.set(out.subarray(y*W*3,(y+1)*W*3), y*(1+W*3)+1); }
const png=Buffer.concat([
  Buffer.from([137,80,78,71,13,10,26,10]),
  chunk('IHDR',ihdr),
  chunk('IDAT',deflateSync(raw,{level:9})),
  chunk('IEND',new Uint8Array(0)),
]);

const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let destDir = OUT_DIR;
try { mkdirSync(destDir,{recursive:true}); }
catch { destDir = join(process.cwd(),'output'); mkdirSync(destDir,{recursive:true}); }
const dest = join(destDir,'entry.png');
try { writeFileSync(dest,png); }
catch { const fb=join(process.cwd(),'output'); mkdirSync(fb,{recursive:true}); writeFileSync(join(fb,'entry.png'),png); chmodSync(join(fb,'entry.png'),0o644); console.log('wrote fallback',join(fb,'entry.png'),png.length); process.exit(0); }
chmodSync(dest,0o644);
console.log('wrote',dest,png.length,'bytes',W+'x'+H);
