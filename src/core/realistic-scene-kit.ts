import {
  Box3, BoxGeometry, BufferGeometry, Color, CurvePath, CylinderGeometry, DataTexture, DoubleSide, ExtrudeGeometry,
  Euler, Group, InstancedMesh, LinearFilter, LineCurve3, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, QuadraticBezierCurve3, Quaternion, RepeatWrapping, RGBAFormat, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
export type XYZ = [number,number,number]
export interface SceneMotion {
  rotors:{object:Group;axis:'x'|'y'|'z'}[]; flows:DataTexture[]; water:{value:number}; lamps:MeshStandardMaterial[]; velocity:number
}
export function createRealisticKit(name: string) {
  const root=new Group(); root.name=name; root.userData.presentation='matte-chiller-room'
  const geometries=new Map<string,BufferGeometry>(), textures:DataTexture[]=[]
  const motion:SceneMotion={rotors:[],flows:[],water:{value:0},lamps:[],velocity:0}
  const cached=(key:string,build:()=>BufferGeometry)=>{if(!geometries.has(key))geometries.set(key,build());return geometries.get(key)!}
  const pixels=new Uint8Array(64*64*4)
  let seed=91271
  for(let i=0;i<pixels.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const n=160+seed%80;pixels.set([n,n,n,255],i)}
  const grain=new DataTexture(pixels,64,64,RGBAFormat);grain.wrapS=grain.wrapT=RepeatWrapping;grain.repeat.set(9,9);grain.magFilter=grain.minFilter=LinearFilter;grain.needsUpdate=true;textures.push(grain)
  function material(color:string,metalness=.12,roughness=.75) {return new MeshStandardMaterial({color,metalness,roughness,bumpMap:grain,bumpScale:.004})}
  const m={
    white:material('#d9dce0'),wall:material('#dedfe1',.01,.87),floor:material('#c6cbd1',.02,.9),
    steel:material('#9fa8b0',.65,.4),aluminum:material('#aeb6bc',.5,.5),blue:material('#355f91',.2,.65),teal:material('#739e98',.15,.72),
    trim:material('#7188a1',.12,.7),dark:material('#303b46',.3,.64),rubber:material('#202831',.02,.92),
    glass:material('#7294a8',.38,.2),walk:material('#8fa8c2',.02,.9),grass:material('#66845a',.01,.96),
    leaf:material('#58754b',.01,.95),bark:material('#7a7265',.01,.95),red:material('#a83c36',.25,.65),
    copper:material('#b5754a',.7,.38),road:material('#a5aeb7',.01,.96),yellow:material('#dbc480',.01,.85),
  }
  const glass=new MeshStandardMaterial({color:'#aac0cc',metalness:.2,roughness:.16,transparent:true,opacity:.28,depthWrite:false,side:DoubleSide})
  const window=material('#698b9e',.35,.25);motion.lamps.push(window)
  function group(name:string,p:XYZ=[0,0,0],parent:Group=root){const g=new Group();g.name=name;g.position.set(...p);parent.add(g);return g}
  function mesh(parent:Group,name:string,geo:BufferGeometry,mat:MeshStandardMaterial|MeshBasicMaterial,p:XYZ=[0,0,0]){
    const item=new Mesh(geo,mat);item.name=name;item.position.set(...p);item.castShadow=item.receiveShadow=true;parent.add(item);return item
  }
  function box(parent:Group,name:string,p:XYZ,size:XYZ,mat=m.white,r=.025){
    return mesh(parent,name,cached(`b${size}:${r}`,()=>r?new RoundedBoxGeometry(...size,2,Math.min(r,Math.min(...size)/3)):new BoxGeometry(...size)),mat,p)
  }
  function cylinder(parent:Group,name:string,a:XYZ,b:XYZ,r:number,mat=m.steel,r2=r){
    const from=new Vector3(...a),to=new Vector3(...b),delta=to.clone().sub(from)
    const item=mesh(parent,name,cached(`c${r}:${r2}:${delta.length().toFixed(4)}`,()=>new CylinderGeometry(r2,r,delta.length(),24)),mat,from.add(to).multiplyScalar(.5).toArray() as XYZ)
    item.quaternion.setFromUnitVectors(new Vector3(0,1,0),delta.normalize());return item
  }
  function ring(parent:Group,name:string,p:XYZ,r:number,t=.025,mat=m.steel,axis:'x'|'y'|'z'='y'){
    const item=mesh(parent,name,cached(`t${r}:${t}`,()=>new TorusGeometry(r,t,8,48)),mat,p)
    if(axis==='y')item.rotation.x=-Math.PI/2;if(axis==='x')item.rotation.y=Math.PI/2;return item
  }
  function batch(parent:Group,name:string,size:XYZ,points:XYZ[],mat=m.steel,rotation:XYZ=[0,0,0]){
    const item=new InstancedMesh(cached(`ib${size}`,()=>new BoxGeometry(...size)),mat,points.length);item.name=name
    const matrix=new Matrix4(),q=new Quaternion().setFromEuler(new Euler(...rotation))
    points.forEach((p,i)=>{matrix.compose(new Vector3(...p),q,new Vector3(1,1,1));item.setMatrixAt(i,matrix)})
    item.castShadow=item.receiveShadow=true;parent.add(item);return item
  }
  function slats(parent:Group,p:XYZ,w:number,h:number,n=22,mat=m.aluminum){
    return batch(parent,'Ventilation_louvres',[w,h/n*.38,.025],Array.from({length:n},(_,i)=>[p[0],p[1]-h/2+(i+.5)*h/n,p[2]] as XYZ),mat)
  }
  const shadowPixels=new Uint8Array(64*64*4)
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const d=Math.pow(Math.abs((x-31.5)/31.5),4)+Math.pow(Math.abs((y-31.5)/31.5),4)
    shadowPixels.set([47,53,61,Math.round(Math.pow(Math.max(0,1-d),2)*62)],(y*64+x)*4)
  }
  const shadow=new DataTexture(shadowPixels,64,64,RGBAFormat);shadow.needsUpdate=true;textures.push(shadow)
  const shadowMat=new MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false})
  function contact(parent:Group,p:XYZ,w:number,d:number){const item=mesh(parent,'Contact_shadow',cached(`s${w}:${d}`,()=>new PlaneGeometry(w,d)),shadowMat,p);item.rotation.x=-Math.PI/2;item.castShadow=false;return item}
  function pipe(parent:Group,name:string,points:XYZ[],mat=m.blue,r=.11,flow=false){
    const ps=points.map(p=>new Vector3(...p)),path=new CurvePath<Vector3>();let previous=ps[0]!
    for(let i=1;i<ps.length-1;i++){
      const current=ps[i]!,next=ps[i+1]!,radius=Math.min(.28,current.distanceTo(previous)*.4,current.distanceTo(next)*.4)
      const enter=current.clone().add(previous.clone().sub(current).normalize().multiplyScalar(radius)),exit=current.clone().add(next.clone().sub(current).normalize().multiplyScalar(radius))
      path.add(new LineCurve3(previous,enter));path.add(new QuadraticBezierCurve3(enter,current,exit));previous=exit
    }
    path.add(new LineCurve3(previous,ps.at(-1)!))
    const geo=new TubeGeometry(path,Math.max(24,Math.ceil(path.getLength()*12)),r,12,false)
    const item=mesh(parent,name,geo,mat)
    if(flow){
      const bytes=new Uint8Array(128*4)
      for(let x=0;x<128;x++){const alpha=Math.round(Math.pow(Math.max(0,Math.cos(x/128*Math.PI*4)),6)*150);bytes.set([215,239,245,alpha],x*4)}
      const texture=new DataTexture(bytes,128,1,RGBAFormat);texture.wrapS=RepeatWrapping;texture.repeat.x=path.getLength()/2;texture.magFilter=texture.minFilter=LinearFilter;texture.needsUpdate=true
      textures.push(texture);motion.flows.push(texture)
      mesh(parent,name+'_Flow',new TubeGeometry(path,Math.max(24,Math.ceil(path.getLength()*12)),r*1.015,12,false),new MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,metalness:.05,roughness:.5}))
    }
    return item
  }
  function flange(parent:Group,p:XYZ,axis:'x'|'y'|'z'='z',r=.16){
    ring(parent,'Pipe_flange',p,r,.035,m.steel,axis)
    for(let i=0;i<6;i++){const a=i*Math.PI/3,u=Math.cos(a)*r,v=Math.sin(a)*r
      box(parent,'Flange_bolt',axis==='x'?[p[0]+.04,p[1]+u,p[2]+v]:axis==='y'?[p[0]+u,p[1]+.04,p[2]+v]:[p[0]+u,p[1]+v,p[2]+.04],[.035,.035,.035],m.dark,.005)
    }
  }
  function gauge(parent:Group,p:XYZ){
    cylinder(parent,'Gauge_stem',[p[0],p[1]-.23,p[2]],p,.02)
    cylinder(parent,'Gauge_bezel',[p[0],p[1],p[2]-.04],[p[0],p[1],p[2]+.04],.12)
    cylinder(parent,'Gauge_dial',[p[0],p[1],p[2]+.041],[p[0],p[1],p[2]+.048],.103,m.white)
    for(let i=0;i<8;i++){const a=(i/7*1.5+.25)*Math.PI;const tick=box(parent,'Dial_tick',[p[0]+Math.cos(a)*.081,p[1]+Math.sin(a)*.081,p[2]+.052],[.012,.025,.005],m.dark,0);tick.rotation.z=a-Math.PI/2}
    const needle=box(parent,'Gauge_needle',[p[0]-.02,p[1]+.025,p[2]+.056],[.009,.12,.006],m.red,0);needle.rotation.z=-.6
  }
  function valve(parent:Group,p:XYZ,mat=m.blue){
    cylinder(parent,'Valve_body',[p[0]-.2,p[1],p[2]],[p[0]+.2,p[1],p[2]],.19,mat)
    cylinder(parent,'Valve_stem',p,[p[0],p[1]+.35,p[2]],.03)
    ring(parent,'Valve_handwheel',[p[0],p[1]+.38,p[2]],.18,.02,mat)
    for(let i=0;i<4;i++){const a=i*Math.PI/2;cylinder(parent,'Handwheel_spoke',[p[0],p[1]+.38,p[2]],[p[0]+Math.cos(a)*.18,p[1]+.38,p[2]+Math.sin(a)*.18],.013,mat)}
  }
  function room(w=16,d=13,h=3.8){
    const g=group('Room_shell')
    box(g,'Concrete_slab',[0,.02,0],[w,.42,d],m.floor,.22)
    box(g,'Rear_wall',[0,.22+h/2,-d/2+.12],[w-.1,h,.2],m.wall)
    box(g,'Rear_coping',[0,.28+h,-d/2+.12],[w,.14,.28],m.trim)
    box(g,'Left_wall',[-w/2+.12,1.35,-.45],[.2,2.25,d-1],m.wall)
    box(g,'Left_coping',[-w/2+.12,2.5,-.45],[.28,.14,d-.9],m.trim)
    box(g,'Right_parapet',[w/2-.12,.56,0],[.2,.7,d-.1],m.wall)
    box(g,'Right_coping',[w/2-.12,.94,0],[.28,.12,d],m.trim)
    for(const [x,ww]of[[-w/2+1.4,2.6],[2.2,w-7.2]])box(g,'Front_parapet',[x,.5,d/2-.12],[ww,.58,.2],m.wall)
    for(const x of [-w/2+2.75,-w/2+4.7])box(g,'Entrance_post',[x,.73,d/2-.12],[.15,1.1,.28],m.white)
    box(g,'Entrance_glass',[-w/2+3.72,.7,d/2-.12],[1.8,1,.025],glass,0)
    for(let x=-w/2+1;x<w/2;x+=2)box(g,'Floor_joint',[x,.233,0],[.008,.004,d-.5],m.aluminum,0)
    for(let z=-d/2+1;z<d/2;z+=2)box(g,'Floor_joint',[0,.233,z],[w-.5,.004,.008],m.aluminum,0)
    for(const x of [-w*.35,0,w*.35]){
      box(g,'Wall_luminaire',[x,h-.1,-d/2+.24],[.65,.06,.15],m.white)
      const warm=material('#fff4dc',.02,.4);warm.emissive.set('#ffe6b5');warm.emissiveIntensity=.35
      motion.lamps.push(warm)
      box(g,'Luminaire_diffuser',[x,h-.14,-d/2+.31],[.58,.025,.1],warm)
    }
    return g
  }
  function cabinet(parent:Group,name:string,p:XYZ,w=1.1,h=2.7,mat=m.white){
    const g=group(name,p,parent);contact(g,[0,.239,0],w*1.4,1.6)
    box(g,'Plinth',[0,.35,0],[w+.08,.22,1.1],m.floor)
    box(g,'Enclosure',[0,.48+h/2,0],[w,h,.92],mat)
    box(g,'Door',[0,.48+h/2,.474],[w-.07,h-.08,.026],mat)
    box(g,'Door_handle',[w*.34,1.6,.51],[.025,.24,.03],m.dark)
    box(g,'Vent_recess',[0,.8,.49],[w*.76,.35,.02],m.dark,0);slats(g,[0,.8,.51],w*.74,.33,10)
    box(g,'Meter_frame',[0,2.25,.496],[w*.42,.32,.025],m.dark)
    box(g,'Meter_glass',[0,2.25,.515],[w*.34,.22,.012],m.glass)
    for(const [i,col] of ['#5b9579','#bd6d58','#bfab72'].entries()){
      const led=material(col,.04,.4);led.emissive.set(col);led.emissiveIntensity=.35
      cylinder(g,'Pilot_lamp',[-.17+i*.17,1.95,.5],[-.17+i*.17,1.95,.53],.025,led)
    }
    return g
  }
  function pump(parent:Group,name:string,p:XYZ,mat=m.blue,scale=1){
    const g=group(name,p,parent);g.scale.setScalar(scale);contact(g,[0,.24,0],2.6,1.9)
    box(g,'Concrete_base',[0,.35,0],[2.3,.22,1.5],m.floor)
    box(g,'Steel_skid',[0,.53,0],[2.05,.12,.8],m.steel)
    for(const x of [-.75,.65])for(const z of [-.28,.28])box(g,'Isolation_foot',[x,.61,z],[.25,.13,.16],m.dark)
    cylinder(g,'Motor_casing',[.25,.96,0],[1.0,.96,0],.31,mat)
    for(let i=0;i<16;i++){const a=i*Math.PI/8;const fin=box(g,'Motor_cooling_fin',[.65,.96+Math.cos(a)*.306,Math.sin(a)*.306],[.68,.045,.055],mat,.005);fin.rotation.x=-a}
    box(g,'Motor_terminal_box',[.64,1.32,0],[.32,.2,.28],mat)
    cylinder(g,'Motor_end_guard',[.99,.96,0],[1.08,.96,0],.32,mat)
    cylinder(g,'Shaft_coupling',[-.22,.96,0],[.25,.96,0],.11,m.steel)
    const volute=mesh(g,'Pump_volute',cached('volute',()=>new SphereGeometry(.38,24,16)),m.steel,[-.55,.96,0]);volute.scale.set(.58,1,1)
    cylinder(g,'Pump_suction',[-.55,.96,.2],[-.55,.96,.67],.13,m.steel);flange(g,[-.55,.96,.58])
    cylinder(g,'Pump_discharge',[-.55,1.1,0],[-.55,1.63,0],.12,m.steel);flange(g,[-.55,1.52,0],'y')
    return g
  }
  const bladeShape=new Shape();bladeShape.moveTo(.08,-.04);bladeShape.bezierCurveTo(.25,-.17,.48,-.2,.52,-.03);bladeShape.bezierCurveTo(.55,.1,.45,.24,.34,.27);bladeShape.bezierCurveTo(.27,.15,.17,.1,.08,.07);bladeShape.closePath()
  const bladeGeo=new ExtrudeGeometry(bladeShape,{depth:.025,bevelEnabled:true,bevelSize:.01,bevelThickness:.006,bevelSegments:1,curveSegments:9})
  function fan(parent:Group,name:string,p:XYZ,r=.65,front=true){
    const g=group(name,p,parent)
    if(!front)g.rotation.x=-Math.PI/2
    cylinder(g,'Fan_recess',[0,0,-.09],[0,0,.02],r,m.dark)
    ring(g,'Fixed_fan_rim',[0,0,.04],r,.035,m.steel,'z')
    const rotor=group('Rotor_'+name,[0,0,.07],g);rotor.scale.setScalar(r/.6)
    for(let i=0;i<7;i++){const blade=mesh(rotor,'Swept_blade',bladeGeo,m.dark);blade.rotation.z=i*Math.PI*2/7}
    cylinder(rotor,'Fan_hub',[0,0,-.01],[0,0,.1],.1,m.steel)
    rotor.userData.rotorAxis='z';motion.rotors.push({object:rotor,axis:'z'})
    for(const radius of [.3,.55,.82])ring(g,'Fixed_wire_guard',[0,0,.18],r*radius,.006,m.steel,'z')
    for(let i=0;i<4;i++){const a=i*Math.PI/2;cylinder(g,'Guard_spoke',[0,0,.18],[Math.cos(a)*r,Math.sin(a)*r,.18],.006)}
    return g
  }
  function tree(parent:Group,p:XYZ,s=1){
    const g=group('Landscape_tree',p,parent);g.scale.setScalar(s)
    cylinder(g,'Trunk',[0,.25,0],[0,1.45,0],.055,m.bark,.027)
    for(let i=0;i<5;i++){const a=i*2.4;cylinder(g,'Tree_branch',[0,.9+i*.08,0],[Math.cos(a)*.35,1.65,Math.sin(a)*.35],.023,m.bark,.008)}
    const leafShape=new Shape();leafShape.moveTo(0,-.5);leafShape.bezierCurveTo(-.5,-.1,-.35,.38,0,.5);leafShape.bezierCurveTo(.35,.38,.5,-.1,0,-.5)
    const leaves=cached('tree_leaves',()=>new ShapeGeometry(leafShape,4)),leafMaterial=m.leaf.clone();leafMaterial.side=DoubleSide
    const item=new InstancedMesh(leaves,leafMaterial,220),matrix=new Matrix4()
    for(let i=0;i<220;i++){
      const a=i*2.39996,r=.55*Math.cbrt(((i*73)%223)/223),v=(i*.618)%1,latitude=Math.acos(2*v-1)
      const position=new Vector3(Math.cos(a)*Math.sin(latitude)*r,1.5+Math.cos(latitude)*r*1.25,Math.sin(a)*Math.sin(latitude)*r)
      matrix.compose(position,new Quaternion().setFromEuler(new Euler(i*1.31,i*.73,i*.27)),new Vector3(.19,.26,.19));item.setMatrixAt(i,matrix)
      item.setColorAt(i,new Color().setScalar(.8+(i%7)*.055))
    }
    item.name='Tree_canopy';item.castShadow=item.receiveShadow=true;g.add(item);return g
  }
  function water(parent:Group,name:string,shape:Shape,p:XYZ){
    const geo=new ExtrudeGeometry(shape,{depth:.025,bevelEnabled:false,curveSegments:32});geo.rotateX(-Math.PI/2)
    const mat=material('#6d9ca9',.23,.24);mat.onBeforeCompile=shader=>{
      shader.uniforms.sceneWaterTime=motion.water
      shader.vertexShader='varying vec3 vSceneWater;\n'+shader.vertexShader
      shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvSceneWater=(modelMatrix*vec4(transformed,1.0)).xyz;')
      shader.fragmentShader='varying vec3 vSceneWater;\nuniform float sceneWaterTime;\n'+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        float a=vSceneWater.x*7.0+vSceneWater.z*4.0+sceneWaterTime;float b=vSceneWater.z*11.0-sceneWaterTime*.8;
        normal=normalize(normal+mat3(viewMatrix)*vec3(cos(a)*.09,0.0,cos(b)*.07));
        diffuseColor.rgb+=vec3(.015,.025,.03)*smoothstep(.7,1.0,sin(a)*sin(b));`)
    };mat.customProgramCacheKey=()=> 'realistic-scene-water-v1'
    return mesh(parent,name,geo,mat,p)
  }
  function finish(){root.userData.ownedTextures=textures;root.userData.animated=motion.rotors.length>0||motion.flows.length>0;root.userData.hasWater=root.getObjectByName('Landscape_water')!==undefined;root.userData.hasLights=motion.lamps.length>1;root.updateMatrixWorld(true);return root}
  return {root,m,glass,window,motion,material,group,mesh,box,cylinder,ring,batch,slats,contact,pipe,flange,gauge,valve,room,cabinet,pump,fan,tree,water,finish,cached}
}
export type RealisticKit=ReturnType<typeof createRealisticKit>
