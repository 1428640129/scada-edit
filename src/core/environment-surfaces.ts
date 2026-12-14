import { CanvasTexture, Color, DataTexture, DoubleSide, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture } from 'three'
export type SurfaceKind='concrete'|'stone'|'epoxy'|'paint'|'metal'|'wood'|'grass'|'carpet'|'brick'
const buffers=new Map<SurfaceKind,Uint8Array>()
export function seededRandom(seed:number){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
function surfacePixels(kind:SurfaceKind){
  if(buffers.has(kind))return buffers.get(kind)!
  const bytes=new Uint8Array(256*256*4),rnd=seededRandom(71381),base:Record<SurfaceKind,[number,number,number]>={concrete:[173,171,163],stone:[202,198,183],epoxy:[171,181,177],paint:[229,230,223],metal:[212,215,214],wood:[153,117,76],grass:[81,115,44],carpet:[106,113,118],brick:[170,159,137]}
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const noise=(rnd()-.5)*22,cloud=Math.sin(x*.071+Math.cos(y*.033)*3)*Math.sin(y*.047)*7
    let grain=noise+cloud*(kind==='concrete'||kind==='epoxy'||kind==='paint'?.2:1)
    if(kind==='metal')grain=(Math.sin(y*4.2)*8+(rnd()-.5)*13)
    if(kind==='wood')grain=Math.sin(x*.29+Math.sin(y*.025)*2)*14+Math.sin(x*2.1)*4+noise*.3
    if(kind==='grass')grain=noise*2+Math.sin(x*.8)*Math.cos(y*1.2)*8
    if(kind==='carpet')grain=((x+y)%2?8:-8)+noise*.6
    if(kind==='stone'&&(x%64<1||y%64<1))grain-=30
    if(kind==='brick'&&(y%32<2||(x+(Math.floor(y/32)%2)*32)%64<2))grain-=43
    const rgb=base[kind];bytes.set([Math.max(0,rgb[0]+grain),Math.max(0,rgb[1]+grain),Math.max(0,rgb[2]+grain),255],(y*256+x)*4)
  }
  buffers.set(kind,bytes);return bytes
}
export function environmentSurfaces(){
  const textures:Texture[]=[],maps=new Map<SurfaceKind,Texture>()
  const materials=new Map<string,MeshStandardMaterial>(),signs=new Map<string,MeshStandardMaterial>()
  function map(kind:SurfaceKind){
    if(maps.has(kind))return maps.get(kind)!
    if(kind==='grass'&&typeof document!=='undefined'){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1024
      const ctx=canvas.getContext('2d')!,rnd=seededRandom(2731)
      ctx.fillStyle='#567838';ctx.fillRect(0,0,1024,1024)
      for(let i=0;i<160000;i++){const x=rnd()*1024,y=rnd()*1024;ctx.strokeStyle=`hsla(${75+rnd()*28},${30+rnd()*30}%,${22+rnd()*26}%,.65)`;ctx.lineWidth=.5+rnd()*1.1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(rnd()-.5)*4,y-1-rnd()*5);ctx.stroke()}
      const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;t.wrapS=t.wrapT=RepeatWrapping;t.repeat.set(65,65);t.anisotropy=8;t.name='PBR_grass';textures.push(t);maps.set(kind,t);return t
    }
    const t=new DataTexture(surfacePixels(kind),256,256,RGBAFormat);t.colorSpace=SRGBColorSpace;t.wrapS=t.wrapT=RepeatWrapping
    t.repeat.set(kind==='grass'?30:kind==='metal'?2:kind==='wood'?2:8,kind==='grass'?30:kind==='metal'?12:kind==='wood'?2:8)
    t.generateMipmaps=true;t.minFilter=LinearMipmapLinearFilter;t.anisotropy=8;t.needsUpdate=true;t.name=`PBR_${kind}`;textures.push(t);maps.set(kind,t);return t
  }
  function material(kind:SurfaceKind,color='#ffffff',metalness=0,roughness=.85){
    const key=[kind,color,metalness,roughness].join(':');if(materials.has(key))return materials.get(key)!
    const t=map(kind),mat=new MeshStandardMaterial({color,map:t,bumpMap:t,bumpScale:kind==='grass'?.025:kind==='concrete'?.006:kind==='metal'||kind==='epoxy'?.0015:.003,metalness,roughness})
    mat.name=`Surface_${kind}`;materials.set(key,mat);return mat
  }
  function foliage(){
    if(typeof document!=='undefined'){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d')!,rnd=seededRandom(1731)
      for(let i=0;i<180;i++){
        const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*94,x=128+Math.cos(a)*r,y=128+Math.sin(a)*r,light=22+rnd()*21,g=ctx.createLinearGradient(x-4,y-8,x+5,y+9)
        g.addColorStop(0,`hsl(${83+rnd()*25} 39% ${light+10}%)`);g.addColorStop(1,`hsl(100 44% ${light-7}%)`)
        ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x,y,3+rnd()*5,7+rnd()*7,rnd()*6,0,Math.PI*2);ctx.fill()
      }
      const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;textures.push(t)
      const mat=new MeshStandardMaterial({map:t,alphaTest:.45,side:DoubleSide,roughness:1});mat.name='Surface_individual_leaves';return mat
    }
    const bytes=new Uint8Array(256*256*4),rnd=seededRandom(1731),c=new Color()
    for(let i=0;i<165;i++){
      const a=rnd()*6.28,r=Math.sqrt(rnd())*100,cx=128+Math.cos(a)*r,cy=128+Math.sin(a)*r,angle=rnd()*6.28,rx=3+rnd()*4,ry=6+rnd()*7
      c.setHSL(.21+rnd()*.07,.4,.19+rnd()*.17)
      for(let y=Math.max(0,Math.floor(cy-15));y<Math.min(256,cy+15);y++)for(let x=Math.max(0,Math.floor(cx-15));x<Math.min(256,cx+15);x++){
        const u=(x-cx)*Math.cos(angle)+(y-cy)*Math.sin(angle),v=-(x-cx)*Math.sin(angle)+(y-cy)*Math.cos(angle)
        if(u*u/(rx*rx)+v*v/(ry*ry)>1)continue
        const lit=.8+.2*(1-u/rx);bytes.set([c.r*255*lit,c.g*255*lit,c.b*255*lit,255],(y*256+x)*4)
      }
    }
    const t=new DataTexture(bytes,256,256,RGBAFormat);t.colorSpace=SRGBColorSpace;t.generateMipmaps=true;t.minFilter=LinearMipmapLinearFilter;t.needsUpdate=true;textures.push(t)
    const mat=new MeshStandardMaterial({map:t,alphaTest:.45,side:DoubleSide,roughness:1});mat.name='Surface_individual_leaves';return mat
  }
  function sign(text:string,bg='#173c46',fg='#d7eadf'){
    const key=[text,bg,fg].join(':');if(signs.has(key))return signs.get(key)!
    if(typeof document==='undefined')return new MeshStandardMaterial({color:bg})
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128
    const ctx=canvas.getContext('2d')!;ctx.fillStyle=bg;ctx.fillRect(0,0,512,128);ctx.strokeStyle=fg;ctx.lineWidth=3;ctx.strokeRect(7,7,498,114)
    ctx.font='500 38px Microsoft YaHei, sans-serif';ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,67,470)
    const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;textures.push(t);const mat=new MeshStandardMaterial({map:t,roughness:.65});signs.set(key,mat);return mat
  }
  return {textures,map,material,foliage,sign}
}
