import { CanvasTexture, DataTexture, Group, LinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture } from 'three'
import type { RealisticKit, XYZ } from './realistic-scene-kit'

export interface ElectricalSnapshot {phase:'off'|'starting'|'on'|'stopping';energized:boolean;level:number;cabinets:number;transformers:number}
export interface ElectricalMotion {
  level:number;time:number;energized:boolean;meterTick:number
  cabinets:number;transformers:number;indicators:MeshStandardMaterial[];handles:Group[]
  flows:{mesh:Mesh;texture:DataTexture;material:MeshStandardMaterial}[]
  meter:MeshStandardMaterial;meterTexture:Texture;paintMeter:(time:number,on:boolean)=>void;textures:Texture[]
}
function meterDisplay(){
  if(typeof document==='undefined'){
    const texture=new DataTexture(new Uint8Array([12,29,34,255]),1,1,RGBAFormat);texture.needsUpdate=true
    return {texture: texture as Texture,paint:(_time:number,_on:boolean)=>{}}
  }
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128
  const ctx=canvas.getContext('2d')!,texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace
  const paint=(time:number,on:boolean)=>{
    ctx.fillStyle=on?'#092a30':'#101d22';ctx.fillRect(0,0,256,128)
    ctx.fillStyle=on?'#b5f0d8':'#465a61';ctx.font='600 22px Arial';ctx.fillText(on?'RUN':'OFF',15,30)
    ctx.fillStyle=on?'#539a96':'#354b51';ctx.font='10px Arial';ctx.fillText('SIMULATION',158,26)
    ctx.strokeStyle=on?'#1e4b53':'#26363b';ctx.lineWidth=1
    for(let x=16;x<244;x+=28){ctx.beginPath();ctx.moveTo(x,45);ctx.lineTo(x,110);ctx.stroke()}
    for(let y=48;y<116;y+=20){ctx.beginPath();ctx.moveTo(16,y);ctx.lineTo(242,y);ctx.stroke()}
    if(on){
      ctx.strokeStyle='#81e4ca';ctx.lineWidth=2;ctx.beginPath()
      for(let x=16;x<=242;x++){const y=72+Math.sin(x*.09-time*3)*12+Math.sin(x*.041-time)*4;x===16?ctx.moveTo(x,y):ctx.lineTo(x,y)}ctx.stroke()
      ctx.fillStyle='#5da9c6';ctx.fillRect(16,108,100+Math.sin(time)*14,5)
    }else{ctx.fillStyle='#334c53';ctx.fillRect(16,108,44,4)}
    texture.needsUpdate=true
  }
  paint(0,false);return {texture: texture as Texture,paint}
}

/** The electrical equipment stays still. Only signals, switch handles and cable highlights animate. */
export function installElectricalRoomDynamics(root:Group,k:RealisticKit):ElectricalMotion {
  const display=meterDisplay(),meter=new MeshStandardMaterial({map:display.texture,emissiveMap:display.texture,color:'#45616b',emissive:'#8bcfca',emissiveIntensity:0,metalness:.08,roughness:.25})
  meter.name='Electrical_meter_display'
  const motion:ElectricalMotion={level:0,time:0,energized:false,meterTick:0,cabinets:0,transformers:0,indicators:[],handles:[],flows:[],meter,meterTexture:display.texture,paintMeter:display.paint,textures:[display.texture]}
  const cabinets:Group[]=[],transformers:Group[]=[]
  root.traverse(o=>{
    if(o.type!=='Group')return
    if(/^(HV|LV)_switchgear_/.test(o.name))cabinets.push(o as Group)
    if(/^Transformer_\d+$/.test(o.name))transformers.push(o as Group)
  })
  motion.cabinets=cabinets.length;motion.transformers=transformers.length
  for(const [index,cabinet]of cabinets.entries()){
    // Face the LV control panels toward their clear maintenance aisle and the initial view.
    if(cabinet.name.startsWith('LV_switchgear_'))cabinet.rotation.y=Math.PI/2
    const lamps:Mesh[]=[]
    cabinet.traverse(o=>{
      if(o.name==='Meter_glass')(o as Mesh).material=meter
      if(o.name==='Pilot_lamp')lamps.push(o as Mesh)
    })
    lamps.forEach((lamp,i)=>{
      const material=(lamp.material as MeshStandardMaterial).clone();material.emissiveIntensity=0
      material.name=i===0?'Electrical_run_indicator':'Electrical_aux_indicator';lamp.material=material
      if(i===0)motion.indicators.push(material)
    })
    const handle=k.group(`Electrical_breaker_handle_${index+1}`,[0,1.47,.54],cabinet)
    k.box(handle,'Breaker_operating_lever',[0,.07,.025],[.045,.17,.055],k.m.dark,.01)
    k.box(handle,'Breaker_position_mark',[0,.155,.055],[.05,.025,.01],k.m.yellow,.003)
    handle.rotation.z=-Math.PI/4;motion.handles.push(handle)
  }
  const cableMaterial=k.material('#465959',.5,.65),trayMaterial=k.material('#98a5a0',.7,.4)
  function circuit(name:string,points:XYZ[]){
    const cable=k.pipe(k.root,name,points,cableMaterial,.038,false),length=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-points[i]![0],p[1]-points[i]![1],p[2]-points[i]![2]),0)
    const bytes=new Uint8Array(128*4)
    for(let x=0;x<128;x++){
      const band=Math.pow(Math.max(0,Math.cos((x/128-.5)*Math.PI*2)),5)
      bytes.set([120,221,216,Math.round(band*210)],x*4)
    }
    const texture=new DataTexture(bytes,128,1,RGBAFormat);texture.colorSpace=SRGBColorSpace;texture.wrapS=RepeatWrapping;texture.repeat.x=Math.max(1,length/1.5);texture.magFilter=texture.minFilter=LinearFilter;texture.needsUpdate=true
    const material=new MeshStandardMaterial({map:texture,emissiveMap:texture,color:'#b5e9df',emissive:'#81dcd0',emissiveIntensity:.7,roughness:.65,transparent:true,depthWrite:false,opacity:0})
    material.name='Electrical_energy_highlight'
    const geometry=cable.geometry.clone(),p=geometry.getAttribute('position'),n=geometry.getAttribute('normal')
    for(let i=0;i<p.count;i++)p.setXYZ(i,p.getX(i)+n.getX(i)*.004,p.getY(i)+n.getY(i)*.004,p.getZ(i)+n.getZ(i)*.004)
    const glow=new Mesh(geometry,material);glow.name=name+'_Energy';glow.castShadow=false;glow.visible=false;k.root.add(glow)
    motion.flows.push({mesh:glow,texture,material});motion.textures.push(texture)
  }
  circuit('Electrical_incoming',[[-5.75,2.95,-5.35],[-5.75,3.43,-5.35],[-5.75,3.43,-4]])
  circuit('Electrical_HV_bus',[[-5.75,3.43,-4],[1.1,3.43,-4]])
  for(const x of[-3.3,1.1]){
    k.box(k.root,'Transformer_cable_tray',[x,3.25,-1.75],[.42,.13,4.8],trayMaterial,.01)
    circuit(`Electrical_transformer_${x<0?'A':'B'}`,[[x,3.43,-4],[x,3.43,.5],[x,2.65,.5]])
    k.cylinder(k.root,'Cable_tray_suspension',[x,3.25,-1.75],[x,5.02,-1.75],.016,trayMaterial)
  }
  for(const [i,x]of[-3.3,1.1].entries()){
    const z=1.7+i*.8,start=x+1.4
    circuit(`Electrical_transformer_output_${i+1}`,[[x+1.1,2.3,.7],[start,2.3,.7],[start,3.43,.7],[start,3.43,z],[4.9,3.43,z]])
    k.box(k.root,'Transformer_output_tray',[(start+4.9)/2,3.25,z],[4.9-start+.2,.13,.4],trayMaterial,.01)
  }
  k.box(k.root,'LV_cable_tray',[4.9,3.25,.65],[.42,.13,9.4],trayMaterial,.01)
  circuit('Electrical_LV_bus',[[4.9,3.43,-4],[4.9,3.43,5.1]])
  for(let i=0;i<4;i++){
    const z=-3.5+i*2.1
    circuit(`Electrical_LV_feeder_${i+1}`,[[4.9,3.43,z],[5.6,3.43,z],[5.6,2.95,z]])
  }
  updateElectricalRoom(motion,0,false);return motion
}
export function electricalSnapshot(state:ElectricalMotion):ElectricalSnapshot {
  return {phase:state.energized?(state.level<.999?'starting':'on'):(state.level>.001?'stopping':'off'),energized:state.energized,level:Math.round(state.level*100)/100,cabinets:state.cabinets,transformers:state.transformers}
}
export function updateElectricalRoom(state:ElectricalMotion,delta:number,on:boolean){
  const dt=Math.max(0,Math.min(.05,delta)),changed=state.energized!==on;state.energized=on
  const target=on?1:0;state.level+=Math.sign(target-state.level)*Math.min(Math.abs(target-state.level),dt/.65)
  if(state.level>.0001)state.time+=dt
  for(const flow of state.flows){
    flow.texture.offset.x=(state.time*-.5)%1;flow.material.opacity=state.level*.68;flow.mesh.visible=state.level>.0001
  }
  state.indicators.forEach(material=>{material.emissive.set('#8bf1b5');material.emissiveIntensity=on?1.1:0})
  state.handles.forEach(handle=>{handle.rotation.z=-Math.PI/4+state.level*Math.PI/2})
  state.meter.color.set(on?'#ffffff':'#45616b');state.meter.emissiveIntensity=on?.6:0
  state.meterTick+=dt
  if(changed||(on&&state.meterTick>=.16)){state.paintMeter(state.time,on);state.meterTick=0}
  return on||state.level>.0001
}
export function resetElectricalRoom(state:ElectricalMotion){
  state.level=state.time=state.meterTick=0;state.energized=false;state.paintMeter(0,false);updateElectricalRoom(state,0,false)
}
