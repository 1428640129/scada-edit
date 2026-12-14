import {
  Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide,
  Group, InstancedMesh, LineSegments, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  Points, Quaternion, RepeatWrapping, ShaderMaterial, Shape, ShapeGeometry,
  SRGBColorSpace, Vector3, type Texture,
} from 'three'
import { createRealisticKit, type XYZ } from './realistic-scene-kit'

export type ParkDeviceKind = 'irrigation' | 'lighting' | 'camera' | 'environment' | 'broadcast'
export const smartParkDevices: {id:string;name:string;kind:ParkDeviceKind;position:XYZ}[] = [
  {id:'spray-1',name:'中央草坪喷灌',kind:'irrigation',position:[-3,.12,2]},
  {id:'spray-2',name:'南侧草坪喷灌',kind:'irrigation',position:[2,.12,9]},
  {id:'spray-3',name:'东侧草坪喷灌',kind:'irrigation',position:[6,.12,1]},
  {id:'spray-4',name:'北侧草坪喷灌',kind:'irrigation',position:[0,.12,-6]},
  ...Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return {id:`lamp-${i+1}`,name:`园路照明 ${String(i+1).padStart(2,'0')}`,kind:'lighting' as const,position:[Math.cos(a)*11.7,.1,Math.sin(a)*15.7+2] as XYZ}}),
  {id:'camera-1',name:'北入口摄像机',kind:'camera',position:[-11,.1,-13]},
  {id:'camera-2',name:'南入口摄像机',kind:'camera',position:[11,.1,15]},
  {id:'environment-1',name:'草坪环境传感器',kind:'environment',position:[-11,.1,4]},
  {id:'environment-2',name:'林下环境传感器',kind:'environment',position:[12,.1,-5]},
  {id:'speaker-1',name:'东侧公共广播',kind:'broadcast',position:[13,.1,7]},
  {id:'speaker-2',name:'西侧公共广播',kind:'broadcast',position:[-13,.1,-5]},
]
export const smartParkSprinklerIds = smartParkDevices.filter(d=>d.kind==='irrigation').map(d=>d.id)
interface ParkMotion { time:{value:number}; sprays:Map<string,Group>; lamps:MeshStandardMaterial[]; pools:{value:number}[] }
const motions = new WeakMap<Group,ParkMotion>()
function randomSource(seed:number) {return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}

// Textures describe surfaces, not a flattened picture of the park. Everything remains real geometry.
function surfaceTexture(kind:'grass'|'stone'|'foliage'):CanvasTexture {
  const c=document.createElement('canvas');c.width=c.height=kind==='foliage'?256:1024
  const ctx=c.getContext('2d')!,rnd=randomSource(2731),size=c.width
  if(kind==='foliage') {
    for(let i=0;i<180;i++) {
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*94,x=128+Math.cos(a)*r,y=128+Math.sin(a)*r
      const g=ctx.createLinearGradient(x-4,y-8,x+5,y+9)
      const light=22+rnd()*21;g.addColorStop(0,`hsl(${83+rnd()*25} 39% ${light+10}%)`);g.addColorStop(1,`hsl(100 44% ${light-7}%)`)
      ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x,y,3+rnd()*5,7+rnd()*7,rnd()*6,0,Math.PI*2);ctx.fill()
    }
  } else {
    ctx.fillStyle=kind==='grass'?'#567838':'#b2b2a7';ctx.fillRect(0,0,size,size)
    for(let i=0;i<150000;i++) {
      const x=rnd()*size,y=rnd()*size,v=rnd()
      ctx.strokeStyle=kind==='grass'?`hsla(${75+rnd()*28},${30+rnd()*30}%,${22+v*26}%,.65)`:`rgba(${v>.5?'240,236,224':'62,68,60'},.08)`
      ctx.lineWidth=.5+rnd()*1.1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(rnd()-.5)*4,y-1-rnd()*5);ctx.stroke()
    }
    if(kind==='stone') {ctx.strokeStyle='rgba(63,71,67,.17)';ctx.lineWidth=2;for(let y=0;y<1024;y+=128){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1024,y);ctx.stroke();for(let x=(y/128%2)*128;x<1024;x+=256){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+128);ctx.stroke()}}}
  }
  const texture=new CanvasTexture(c);texture.colorSpace=SRGBColorSpace;texture.anisotropy=8
  if(kind!=='foliage'){texture.wrapS=texture.wrapT=RepeatWrapping;texture.repeat.set(kind==='grass'?14:9,kind==='grass'?14:9)}
  return texture
}
function ellipse(rx:number,rz:number,cx=0,cz=2) {const s=new Shape();for(let i=0;i<=160;i++){const a=i/160*Math.PI*2,x=cx+Math.cos(a)*rx*(1+.035*Math.sin(a*3)),z=cz+Math.sin(a)*rz;i?s.lineTo(x,z):s.moveTo(x,z)}s.closePath();return s}

export function createSmartPark():Group {
  const k=createRealisticKit('智慧公园 · 三维交互示例'),{root,m}=k,rnd=randomSource(8951)
  root.userData.presentation='smart-park'
  root.userData.groundBounds=new Box3(new Vector3(-14,0,-13),new Vector3(14,5,18))
  const state:ParkMotion={time:{value:0},sprays:new Map(),lamps:[],pools:[]};motions.set(root,state)
  const textures:Texture[]=[surfaceTexture('grass'),surfaceTexture('stone'),surfaceTexture('foliage')]
  const turf=new MeshStandardMaterial({color:'#9cae71',map:textures[0],bumpMap:textures[0],bumpScale:.055,roughness:1})
  const stone=new MeshStandardMaterial({color:'#c1c1b5',map:textures[1],bumpMap:textures[1],bumpScale:.012,roughness:.95})
  const bark=k.material('#625541',0,1)
  const ground=k.mesh(root,'真实草地地面',new PlaneGeometry(90,90),turf,[0,-.025,0]);ground.rotation.x=-Math.PI/2
  function flat(name:string,shape:Shape,y:number,mat=stone) {const mesh=k.mesh(root,name,new ShapeGeometry(shape,24),mat,[0,y,0]);mesh.rotation.x=Math.PI/2;mesh.material.side=DoubleSide;return mesh}
  const path=ellipse(11.2,15.4);path.holes.push(ellipse(9.65,13.85));flat('环形石材园路',path,.012)
  for(const [rx,rz]of[[11.28,15.48],[9.6,13.8]]){const edge=ellipse(rx!,rz!);edge.holes.push(ellipse(rx!-.09,rz!-.09));flat('园路石材收边',edge,.025,k.material('#d7d6c9',0,.88))}
  // Behind the lawn, a cross path joins the pavilion and both park entrances.
  k.box(root,'后侧广场',[0,.01,-14.8],[34,.045,3],stone,0)
  k.box(root,'南入口步道',[0,.012,21.2],[3,.04,9],stone,0)

  // Fine blades make grazing-angle turf read as grass rather than a green plastic disc.
  const bladeGeo=new BufferGeometry();bladeGeo.setAttribute('position',new BufferAttribute(new Float32Array([
    -.012,0,0,.012,0,0,.008,.04,.006, 0,0,-.012,0,0,.012,-.006,.032,.01,
  ]),3));bladeGeo.computeVertexNormals()
  const grass=new InstancedMesh(bladeGeo,new MeshStandardMaterial({color:'#698b43',side:DoubleSide,roughness:1}),34000)
  grass.name='草坪细叶实例';const matrix=new Matrix4(),q=new Quaternion(),up=new Vector3(0,1,0),color=new Color()
  for(let i=0;i<grass.count;i++){const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*.997,x=Math.cos(a)*9.5*r,z=Math.sin(a)*13.7*r+2;q.setFromAxisAngle(up,rnd()*6.28);matrix.compose(new Vector3(x,.012,z),q,new Vector3(1,.55+rnd(),1));grass.setMatrixAt(i,matrix);grass.setColorAt(i,color.setHSL(.21+rnd()*.045,.12,.74+rnd()*.2))}
  grass.receiveShadow=true;root.add(grass)

  const leaves=new InstancedMesh(new PlaneGeometry(1,1),new MeshStandardMaterial({map:textures[2],alphaTest:.44,side:DoubleSide,roughness:1}),12000)
  leaves.name='层叠树叶实例';leaves.castShadow=true;leaves.receiveShadow=true;let leafIndex=0
  const shrubs=new InstancedMesh(new PlaneGeometry(1,1),new MeshStandardMaterial({map:textures[2],alphaTest:.4,side:DoubleSide,roughness:1}),4400)
  shrubs.name='低矮景观灌木';shrubs.castShadow=shrubs.receiveShadow=true
  for(let i=0;i<shrubs.count;i++){
    const inner=i>3500,a=inner?-.7+rnd()*1.2:rnd()*Math.PI*2,ring=inner?.67+rnd()*.045:1.08+rnd()*.075
    q.setFromAxisAngle(up,rnd()*6.28);q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),rnd()*Math.PI))
    matrix.compose(new Vector3(Math.cos(a)*11.4*ring,.15+rnd()*.6,Math.sin(a)*15.7*ring+2),q,new Vector3(.6+rnd()*.4,.65+rnd()*.3,1));shrubs.setMatrixAt(i,matrix);shrubs.setColorAt(i,color.setHSL(.21+rnd()*.03,.1,.7+rnd()*.25))
  }root.add(shrubs)
  function tree(x:number,z:number,size=1) {
    const h=(3.6+rnd()*.9)*size,g=k.group('阔叶乔木',[x,0,z]);k.cylinder(g,'真实树干',[0,0,0],[0,h*.75,0],.11*size,bark,.045*size)
    for(let b=0;b<5;b++){const a=b*2.4;k.cylinder(g,'分叉树枝',[0,h*.4,0],[Math.cos(a)*size*.8,h*.82,Math.sin(a)*size*.8],.04*size,bark,.015*size)}
    for(let i=0;i<180&&leafIndex<leaves.count;i++){
      const a=rnd()*Math.PI*2,c=rnd()*2-1,r=Math.cbrt(rnd()),w=Math.sqrt(1-c*c)*r
      const pos=new Vector3(x+Math.cos(a)*w*1.65*size,h*.85+c*r*1.6*size,z+Math.sin(a)*w*1.5*size)
      q.setFromAxisAngle(up,rnd()*6.28);q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),rnd()*Math.PI))
      const s=(.8+rnd()*.6)*size;matrix.compose(pos,q,new Vector3(s,s,1));leaves.setMatrixAt(leafIndex,matrix);leaves.setColorAt(leafIndex++,color.setHSL(.21+rnd()*.04,.15,.58+rnd()*.25))
    }
  }
  for(let i=0;i<42;i++){const a=i/42*Math.PI*2;tree(Math.cos(a)*(14+rnd()*5),Math.sin(a)*(18+rnd()*4)+2,.8+rnd()*.45)}
  for(let i=0;i<15;i++)tree(-27+rnd()*54,-21-rnd()*8,1.1+rnd()*.35)
  leaves.count=leafIndex;root.add(leaves)

  // Raised timber pavilion, benches and planting are usable outdoor objects, never office furniture.
  const pavilion=k.group('林下休憩亭',[12.8,0,-11]);k.box(pavilion,'石材台基',[0,.1,0],[4.4,.22,3.6],stone,.08)
  for(const x of[-1.8,1.8])for(const z of[-1.3,1.3])k.box(pavilion,'亭柱',[x,1.6,z],[.12,3,.12],m.dark,.01)
  for(let i=0;i<22;i++)k.box(pavilion,'木质遮阳格栅',[-2.05+i*.2,3.15,0],[.11,.12,3.8],k.material('#9b8b72',0,.9),.01)
  for(const a of[-.5,1.8,2.9,4.2]) {
    const x=Math.cos(a)*12.3,z=Math.sin(a)*16.3+2,g=k.group('园路长椅',[x,.05,z]);g.rotation.y=-a
    for(let i=0;i<5;i++)k.box(g,'实木座板',[0,.48,-.22+i*.11],[1.7,.065,.085],m.bark,.012)
    for(const x of[-.6,.6])k.box(g,'铸铁椅脚',[x,.24,0],[.08,.46,.4],m.dark,.01)
  }
  function building(x:number,z:number,w:number,d:number,h:number) {
    const b=k.group('周边建筑',[x,0,z]);k.box(b,'混凝土外墙',[0,h/2,0],[w,h,d],m.white,.1)
    const glazing=k.material('#516a73',.45,.23);state.lamps.push(glazing)
    for(let f=0;f<Math.floor(h/1.1);f++) {
      k.box(b,'落地玻璃带',[0,.7+f*1.1,d/2+.02],[w-.6,.74,.035],glazing,.01)
      for(let j=0;j<w/1.15;j++)k.box(b,'玻璃竖梃',[-w/2+.35+j*1.15,.7+f*1.1,d/2+.05],[.055,.78,.065],m.trim,0)
    }
    k.box(b,'顶部檐口',[0,h+.1,0],[w+.3,.22,d+.25],m.trim,.02)
  }
  building(-20,-25,15,7,9);building(5,-29,17,8,13);building(25,-20,12,9,10)

  const sprayGeometry=new BufferGeometry(),n=4800,flight=new Float32Array(n*4),lineFlight=new Float32Array(900*2*4),lineEnds=new Float32Array(900*2)
  for(let i=0;i<n;i++){flight.set([rnd()*Math.PI*2,2.6+rnd()*1.9,rnd(),rnd()],i*4)}
  for(let i=0;i<900;i++)for(let end=0;end<2;end++){lineFlight.set([i/900*Math.PI*2,3.2+(i%7)*.2,(i*.618)%1,(i*.317)%1],(i*2+end)*4);lineEnds[i*2+end]=end}
  sprayGeometry.setAttribute('position',new BufferAttribute(new Float32Array(n*3),3));sprayGeometry.setAttribute('flight',new BufferAttribute(flight,4))
  const lineGeometry=new BufferGeometry();lineGeometry.setAttribute('position',new BufferAttribute(new Float32Array(900*2*3),3));lineGeometry.setAttribute('flight',new BufferAttribute(lineFlight,4));lineGeometry.setAttribute('tail',new BufferAttribute(lineEnds,1))
  function sprayMaterial(trail=false) {
    return new ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:state.time},
      vertexShader:`attribute vec4 flight; ${trail?'attribute float tail;':''} uniform float uTime; varying float vAlpha;
      void main(){float t=fract(flight.z+uTime*(.66+flight.w*.17)${trail?'-tail*.013':''});float a=flight.x+sin(uTime*.3)*.3;
      vec3 p=vec3(cos(a)*flight.y*t,.17+flight.y*1.6*t*(1.-t),sin(a)*flight.y*t);
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(175./max(1.,-mv.z),2.8,5.5);
      vAlpha=(.3+flight.w*.5)*(1.-smoothstep(.72,1.,t));}`,
      fragmentShader:`varying float vAlpha;void main(){${trail?'float a=vAlpha*.7;':'float d=length(gl_PointCoord-.5);if(d>.5)discard;float a=vAlpha*(1.-smoothstep(.05,.5,d));'}gl_FragColor=vec4(.9,.97,1.,a);}`,
    })
  }
  const dropMaterial=sprayMaterial(),trailMaterial=sprayMaterial(true)
  for(const device of smartParkDevices) {
    const g=k.group(device.name,device.position)
    if(device.kind==='irrigation') {
      k.cylinder(g,'喷灌头',[0,-.1,0],[0,.12,0],.055,m.dark);k.cylinder(g,'金属喷嘴',[0,.08,0],[0,.15,0],.04,m.steel)
      const spray=k.group('水雾粒子',[0,0,0],g),drops=new Points(sprayGeometry,dropMaterial),lines=new LineSegments(lineGeometry,trailMaterial)
      drops.frustumCulled=lines.frustumCulled=false;spray.add(lines,drops);state.sprays.set(device.id,spray)
    } else if(device.kind==='lighting') {
      k.cylinder(g,'灯杆',[0,0,0],[0,2.5,0],.035,m.dark)
      k.box(g,'灯具顶盖',[0,2.61,0],[.4,.09,.32],m.dark,.025)
      const bulb=k.material('#dce7d7',.1,.3);state.lamps.push(bulb);k.box(g,'发光面',[0,2.55,0],[.32,.06,.25],bulb,.015)
      const pool=new Mesh(new PlaneGeometry(2.5,2.5),new ShaderMaterial({transparent:true,depthWrite:false,uniforms:{on:{value:0}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float on;varying vec2 vUv;void main(){gl_FragColor=vec4(1.,.78,.37,pow(max(0.,1.-length(vUv-.5)*2.),2.)*.27*on);}'}))
      pool.name='灯光地面光斑';pool.rotation.x=-Math.PI/2;pool.position.y=.04;g.add(pool)
      state.pools.push(pool.material.uniforms.on!)
    } else {
      k.cylinder(g,'设备立杆',[0,0,0],[0,2.4,0],.04,m.steel)
      k.box(g,device.kind==='camera'?'摄像机':device.kind==='broadcast'?'广播音柱':'环境传感器',[0,2.4,0],[.24,.36,.26],m.white,.03)
      if(device.kind==='camera')k.cylinder(g,'镜头',[0,2.4,.1],[0,2.4,.2],.065,m.dark)
    }
  }
  // The kit owns its grain and contact maps even when its finish helper is not used.
  k.finish();root.userData.presentation='smart-park';root.userData.ownedTextures=[...root.userData.ownedTextures,...textures]
  root.updateMatrixWorld(true);return root
}
export function updateSmartPark(root:Group,dt:number,active:readonly string[],lights:boolean) {
  const state=motions.get(root);if(!state)return false
  if(active.length)state.time.value+=Math.max(0,Math.min(.1,dt))
  state.sprays.forEach((spray,id)=>{spray.visible=active.includes(id)})
  for(const material of state.lamps){material.emissive.set(lights?'#ffd58a':'#000000');material.emissiveIntensity=lights ? .65 : 0}
  for(const pool of state.pools)pool.value=lights?1:0
  return active.length>0
}
