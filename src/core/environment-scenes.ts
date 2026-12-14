import {
  Box3, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
  Quaternion, Shape, SphereGeometry, Vector3, type Texture,
} from 'three'
import { createRealisticKit, type RealisticKit, type SceneMotion, type XYZ } from './realistic-scene-kit'
import { createRealisticScene, updateRealisticScene, resetRealisticSceneMotion, exportRealisticScene } from './realistic-scenes'
import { createMatteChillerPlant, updateMatteChillerPlant, exportMatteChillerPlant, resetMatteChillerMotion } from './matte-chiller-plant'
import { type EnvironmentModelKind } from './environment-catalog'
import type { RealisticModelKind } from './realistic-scene-catalog'
import { environmentSurfaces, seededRandom, type SurfaceKind } from './environment-surfaces'
import { createOfficeElevator, elevatorSnapshot, requestElevatorFloor, runElevator, updateOfficeElevator, resetOfficeElevator, type OfficeElevator } from './office-elevator'
import { installElectricalRoomDynamics, electricalSnapshot, updateElectricalRoom, resetElectricalRoom, type ElectricalMotion } from './electrical-room-dynamics'

interface EnvironmentMotion {kind:EnvironmentModelKind;legacy:boolean;surface?:SceneMotion;lamps:MeshStandardMaterial[];lights:PointLight[];elevator?:OfficeElevator;power?:ElectricalMotion}
const motions=new WeakMap<Group,EnvironmentMotion>()
const outdoor=(kind:string)=>kind==='environment-park'||kind==='environment-campus'
type Surfaces=ReturnType<typeof environmentSurfaces>

function planting(k:RealisticKit,s:Surfaces,positions:XYZ[]){
  const rnd=seededRandom(7931),mat=s.foliage(),count=positions.length*170,leaves=new InstancedMesh(new PlaneGeometry(1,1),mat,count)
  const matrix=new Matrix4(),q=new Quaternion(),color=new Color(),bark=s.material('wood','#a7a08d'),up=new Vector3(0,1,0)
  leaves.name='Natural_layered_tree_foliage';leaves.castShadow=leaves.receiveShadow=true
  positions.forEach((p,t)=>{
    const h=3.7+rnd()*1.2,g=k.group('Natural_landscape_tree',p)
    k.cylinder(g,'Bark_trunk',[0,0,0],[0,h*.78,0],.09,bark,.025)
    for(let i=0;i<5;i++){const a=i*2.4;k.cylinder(g,'Tree_branch',[0,h*.4,0],[Math.cos(a)*.85,h*.86,Math.sin(a)*.85],.028,bark,.006)}
    for(let i=0;i<170;i++){
      const a=rnd()*6.28,v=rnd()*2-1,r=Math.cbrt(rnd()),spread=Math.sqrt(1-v*v)*r
      q.setFromAxisAngle(up,rnd()*6.28).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),rnd()*Math.PI))
      const size=.7+rnd()*.75;matrix.compose(new Vector3(p[0]+Math.cos(a)*spread*1.7,p[1]+h*.87+v*r*1.6,p[2]+Math.sin(a)*spread*1.5),q,new Vector3(size,size,1))
      const index=t*170+i;leaves.setMatrixAt(index,matrix);leaves.setColorAt(index,color.setHSL(.22,.09,.72+rnd()*.23))
    }
  });k.root.add(leaves)
  // Fine cards form low planting beds, with none of the old low-poly ball-shaped bushes.
  const shrubs=new InstancedMesh(new PlaneGeometry(.8,.8),mat,2600);shrubs.name='Natural_groundcover';shrubs.castShadow=shrubs.receiveShadow=true
  for(let i=0;i<shrubs.count;i++){const a=rnd()*6.28,r=1+rnd()*.04;q.setFromAxisAngle(up,a).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),rnd()*3.14));matrix.compose(new Vector3(Math.cos(a)*16*r,.25+rnd()*.4,Math.sin(a)*14*r),q,new Vector3(1,1,1));shrubs.setMatrixAt(i,matrix)}k.root.add(shrubs)
}
function architecture(k:RealisticKit,s:Surfaces,p:XYZ,name:string,w:number,d:number,floors:number){
  const {box,batch,m}=k,g=k.group(name,p),h=floors*1.28,stone=s.material('stone','#e2ded2'),steel=s.material('metal','#46545a',.75,.27)
  const glass=new MeshStandardMaterial({color:'#4a6973',metalness:.68,roughness:.15});glass.name='Architectural_reflective_glazing';k.motion.lamps.push(glass)
  box(g,'Concrete_structure',[0,h/2+.28,0],[w,h,d],stone,.12)
  box(g,'Stone_plinth',[0,.3,0],[w+.25,.28,d+.25],s.material('stone','#888d89'),.08)
  const windows:XYZ[]=[],mullions:XYZ[]=[],sideWindows:XYZ[]=[]
  for(let f=0;f<floors;f++){
    const y=.4+f*1.28
    box(g,'Horizontal_floor_band',[0,y,0],[w+.09,.15,d+.08],stone,.025)
    for(const z of[-d/2-.02,d/2+.02])for(let x=-w/2+.42;x<w/2-.25;x+=.87){windows.push([x,y+.66,z]);mullions.push([x+.4,y+.66,z+Math.sign(z)*.035])}
    for(const x of[-w/2-.02,w/2+.02])for(let z=-d/2+.4;z<d/2-.2;z+=.87)sideWindows.push([x,y+.66,z])
    box(g,'External_sunshade',[0,y+1.12,d/2+.2],[w,.06,.4],steel,.015)
  }
  const frontGlass=batch(g,'Curtainwall_glass',[.78,.99,.035],windows,glass),tone=new Color()
  for(let i=0;i<windows.length;i++)frontGlass.setColorAt(i,tone.setRGB(.7+(i%7)*.045,.76+(i%5)*.045,.8+(i%3)*.055))
  batch(g,'Curtainwall_mullions',[.036,1.06,.07],mullions,steel)
  batch(g,'Side_glass',[.035,.99,.78],sideWindows,glass)
  for(const x of[-w/2+.14,0,w/2-.14])box(g,'Facade_fins',[x,h/2+.3,d/2+.1],[.14,h,.2],stone,.01)
  box(g,'Roof_parapet_front',[0,h+.48,d/2],[w+.15,.4,.16],stone)
  box(g,'Roof_parapet_back',[0,h+.48,-d/2],[w+.15,.4,.16],stone)
  for(const x of[-w/2,w/2])box(g,'Roof_parapet_side',[x,h+.48,0],[.16,.4,d],stone)
  box(g,'Roof_membrane',[0,h+.31,0],[w-.2,.05,d-.2],s.material('concrete','#89928e'),0)
  for(const x of[-w*.22,w*.22]){
    box(g,'Rooftop_condensing_unit',[x,h+.7,0],[1.5,.7,1.3],s.material('paint','#e4e3da'))
    box(g,'AC_louvre_recess',[x,h+.7,.66],[1.32,.47,.03],m.dark,0);k.slats(g,[x,h+.7,.68],1.3,.45,16)
    k.fan(g,`${name.replace(/\s/g,'_')}_roof_${x<0?'L':'R'}`,[x,h+1.07,0],.47,false)
    k.pipe(g,'Roof_refrigerant_pipe',[[x,h+.5,-.7],[x,h+.5,-1.3],[x+.7,h+.5,-1.3]],m.steel,.025)
  }
  box(g,'Entrance_canopy',[0,1.8,d/2+.65],[2.9,.12,1.6],steel,.03)
  box(g,'Entrance_lobby_glass',[0,1.02,d/2+.055],[2.5,1.5,.04],glass,.01)
  for(const x of[-1.2,0,1.2])box(g,'Entrance_door_frame',[x,1.02,d/2+.11],[.045,1.55,.06],steel,0)
  for(const x of[-.16,.16])box(g,'Door_pull_handle',[x,.95,d/2+.16],[.025,.33,.04],m.steel,.005)
  box(g,'Entrance_step',[0,.28,d/2+.7],[3.1,.12,1.45],stone,.04)
  box(g,'Building_identity',[0,2.22,d/2+.03],[2.6,.45,.025],s.sign(name),0)
  return g
}
function outdoorEnvironment(k:RealisticKit,s:Surfaces,school:boolean){
  const {root,m,box}=k,turf=s.material('grass'),paving=s.material('stone'),asphalt=s.material('concrete','#636e70'),steel=s.material('metal','#7c8581',.7,.35)
  const ground=k.mesh(root,'Continuous_living_landscape',new PlaneGeometry(500,500),turf,[0,.225,0]);ground.rotation.x=-Math.PI/2
  box(root,'Asphalt_campus_ring',[0,.24,0],[38,.08,34],asphalt,3.1)
  box(root,'Curb_stone',[0,.3,0],[32.5,.12,28.5],paving,2.8)
  box(root,'Central_landscaped_site',[0,.37,0],[31.8,.06,27.8],turf,2.5)
  box(root,'Pedestrian_plaza',[0,.412,1],[12,.035,20],paving,1.5)
  for(const x of[-9.5,9.5])box(root,'Pedestrian_connections',[x,.414,1],[1.25,.035,25],paving,.4)
  box(root,'Entrance_axis',[0,.414,14.5],[3,.035,10],paving,.2)
  if(school){
    architecture(k,s,[-11,0,-6],'教学楼 A',7,5,5);architecture(k,s,[0,0,-10],'图书馆',8,5.5,6)
    architecture(k,s,[-11,0,6],'教学楼 B',7,5.5,5);architecture(k,s,[11,0,7],'综合活动中心',7.5,5.5,4)
    const field=k.group('Athletic_ground',[10,.42,-6]),trackMat=s.material('epoxy','#ad5e48')
    const shape=new Shape();shape.absellipse(0,0,5.7,4.2,0,Math.PI*2,false,0)
    const track=k.water(field,'EPDM_track',shape,[0,.025,0]);track.material=trackMat
    box(field,'Football_turf',[0,.06,0],[7.5,.035,4.4],s.material('grass','#c4d19a'),.2)
    for(const z of[-2.1,2.1])box(field,'Touchline',[0,.085,z],[7.2,.01,.035],m.white,0)
    for(const x of[-3.6,0,3.6])box(field,'Pitch_marking',[x,.085,0],[.035,.01,4.2],m.white,0)
    k.ring(field,'Centre_circle',[0,.085,0],.8,.022,m.white)
    for(const r of[4.9,5.2,5.5]){const ring=k.ring(field,'Running_lane',[0,.06,0],r,.018,m.white);ring.scale.z=.735}
    for(const x of[-3.65,3.65]){for(const z of[-.65,.65])box(field,'Goalpost',[x,.52,z],[.04,.9,.04],m.white,0);box(field,'Goal_crossbar',[x,.97,0],[.04,.04,1.35],m.white,0)}
    for(let i=0;i<6;i++)box(root,'School_steps',[0,.45+i*.055,-6.5-i*.2],[5,.11,.32],paving,.01)
  }else{
    architecture(k,s,[-11,0,-6],'研发中心 A',7,5.5,6);architecture(k,s,[0,0,-10],'创新中心',8,5.5,8)
    architecture(k,s,[11,0,-6],'研发中心 B',7,5.5,6);architecture(k,s,[11,0,7],'总部办公楼',7.5,6,6)
    const pavilion=k.group('Glass_exhibition_hall',[-10,0,7]),glass=new MeshStandardMaterial({color:'#5d7c83',metalness:.65,roughness:.15})
    k.cylinder(pavilion,'Exhibition_glass',[0,.4,0],[0,2.4,0],2.5,glass).scale.x=1.5
    k.cylinder(pavilion,'Exhibition_roof',[0,2.4,0],[0,2.6,0],2.7,paving).scale.x=1.5
    for(let i=0;i<32;i++){const a=i/32*Math.PI*2;box(pavilion,'Curtainwall_frames',[Math.cos(a)*3.76,1.4,Math.sin(a)*2.51],[.035,2.1,.035],steel,0)}
    const shape=new Shape();shape.moveTo(-2.8,-1.4);shape.bezierCurveTo(-3.4,.8,-1.7,3.4,.7,3);shape.bezierCurveTo(3.8,2.7,4,-1.1,1.4,-2);shape.bezierCurveTo(-.2,-3,-2.5,-2.8,-2.8,-1.4)
    const water=k.water(root,'Landscape_water',shape,[0,.45,5]);(water.material as MeshStandardMaterial).color.set('#4b8b8f');(water.material as MeshStandardMaterial).roughness=.14
    const rock=s.material('stone','#919484')
    for(let i=0;i<22;i++){const a=i/22*Math.PI*2,r=1+(i%3)*.05;const b=k.mesh(root,'Natural_pond_boulder',k.cached('pond_boulder',()=>new SphereGeometry(.35,12,9)),rock,[Math.cos(a)*3.3*r,.6,5+Math.sin(a)*2.65*r]);b.scale.set(1.3,.6+(i%4)*.15,1)}
    for(let i=0;i<4;i++){const b=k.box(root,'Cascade_rock_sill',[1.6,.7+i*.12,2.6+i*.23],[1.3,.24,.4],rock,.12);b.rotation.y=.2}
    const fall=k.material('#b2dfe0',.1,.13);fall.transparent=true;fall.opacity=.7;k.motion.lamps.push(fall)
    k.box(root,'Small_garden_cascade',[1.6,.81,3.18],[.95,.66,.035],fall,0).rotation.x=-.18
  }
  const rnd=seededRandom(89371),trees:XYZ[]=[]
  for(let i=0;i<38;i++){const a=i/38*Math.PI*2;trees.push([Math.cos(a)*(20+rnd()*4),.25,Math.sin(a)*(18+rnd()*4)])}
  for(const p of[[-5,.43,-2],[5,.43,1],[-5,.43,7],[5,.43,10],[-14,.43,12],[13,.43,12]] as XYZ[])trees.push(p)
  planting(k,s,trees)
  const wood=s.material('wood'),lamp=s.material('paint','#eee6cf');k.motion.lamps.push(lamp)
  for(const x of[-5.2,5.2])for(const z of[-3,3,10]){
    for(let i=0;i<5;i++)box(root,'Timber_bench_board',[x,.92,z+i*.09],[1.6,.06,.065],wood,.01)
    for(const dx of[-.6,.6])box(root,'Bench_cast_iron_support',[x+dx,.65,z+.17],[.07,.55,.35],m.dark,.01)
  }
  for(let i=0;i<18;i++){const a=i/18*Math.PI*2,x=Math.cos(a)*16.8,z=Math.sin(a)*14.8;k.cylinder(root,'Garden_lamp_post',[x,.3,z],[x,3,z],.035,m.dark);box(root,'LED_lamp_head',[x,3,z],[.42,.08,.25],lamp,.03)}
  for(let x=-14;x<15;x+=2.3){box(root,'Parking_line',[x,.291,15.7],[.04,.01,2.4],m.white,0)}
  for(const x of[-10,-3,7,12]){
    const g=k.group('Visitor_parked_vehicle',[x,.31,15.7]),paint=s.material('paint',x>0?'#445761':'#c5c6b9',.4,.25)
    box(g,'Vehicle_body',[0,.5,0],[1.45,.55,2.8],paint,.22);box(g,'Vehicle_cabin',[0,.89,-.1],[1.28,.5,1.4],paint,.19)
    box(g,'Vehicle_glazing',[0,.94,.62],[1.09,.32,.035],m.glass,.03).rotation.x=.45
    for(const xx of[-.65,.65])for(const z of[-.9,.9])k.cylinder(g,'Vehicle_tyre',[xx-.1,.3,z],[xx+.1,.3,z],.27,m.rubber)
  }
  box(root,'Entry_gate_sign',[0,3,18],[5,.72,.1],s.sign(school?'智慧校园 · 主入口':'软件园 · 主入口'),.03)
  for(const x of[-2.5,2.5])box(root,'Gate_columns',[x,1.65,18],[.18,3,.18],steel)
}

function refinishEquipment(root:Group,s:Surfaces,lamps:MeshStandardMaterial[]){
  const cache=new Map<string,MeshStandardMaterial>()
  root.traverse(o=>{
    const mesh=o as Mesh;if(!mesh.isMesh)return
    const current=mesh.material as MeshStandardMaterial;if(!current?.isMeshStandardMaterial||current.transparent||/Flow|_Water$|Contact_shadow|Soft_contact/.test(mesh.name))return
    let type:SurfaceKind='paint',color='#dddcd1',metal=.15,rough=.6
    const n=mesh.name
    if(/Concrete|Foundation|plinth|Pad|pad|Floor_joint/i.test(n)){type='concrete';color='#b9c0b8';rough=.9;metal=0}
    else if(/Floor_slab|Raised_floor/.test(n)){type='carpet';color='#c0c1b8';rough=.95;metal=0}
    else if(/Worktop|Seat_board|Timber/.test(n)){type='wood';color='#d8c6a6';metal=0;rough=.68}
    else if(/Glaz|window|Windshield|Side_glass/.test(n)){type='metal';color='#536f78';metal=.65;rough=.16}
    else if(/steel|Steel|Flange|flange|Bolt|bolt|louvre|Louvre|Gauge|Pipe_support|Stainless|Tank|panel_press|Panel_press|Duct|Shaft|Alloy|handwheel/i.test(n)){type='metal';color='#c4ccc9';metal=.78;rough=.3}
    else if(current.color.r>.25&&current.color.b<current.color.r*.65){color='#a92e23';metal=.35;rough=.44}
    else if(current.color.b>current.color.r*1.25){color='#28546e';metal=.35;rough=.4}
    else if(current.color.r<.13&&current.color.g<.18){color='#353d40';type='paint';metal=.4;rough=.48}
    else if(/Chair|seat|Seat/.test(n)){type='carpet';color='#a8aeaa';metal=0;rough=.95}
    if(/Pilot_lamp|LED|diffuser|Luminaire|Server_chassis|Rack_front|Fan_hub|Swept_blade/.test(n))return
    const key=current.uuid+type+color
    let mat=cache.get(key)
    if(!mat){mat=s.material(type,color,metal,rough);cache.set(key,mat);if(/Glaz|window/.test(n)){mat.name='Environment_glazing';lamps.push(mat)}}
    mesh.material=mat
  })
}
function roomEnvironment(root:Group,k:RealisticKit,s:Surfaces,kind:EnvironmentModelKind,state:EnvironmentMotion){
  const {box,m}=k,parking=kind==='environment-parking',w=parking?22:18,d=parking?18:16
  root.getObjectByName('Room_shell')?.removeFromParent();root.getObjectByName('Room')?.removeFromParent()
  const floor=s.material('epoxy',parking?'#868b84':'#a2b1ab',.08,.53),wall=s.material('concrete','#dbdad0'),steel=s.material('metal','#9fa8a3',.75,.3)
  const floorMap=floor.map!.clone();floorMap.repeat.set(120,120);floorMap.needsUpdate=true;s.textures.push(floorMap);floor.map=floor.bumpMap=floorMap
  const plane=k.mesh(k.root,'Continuous_industrial_floor',new PlaneGeometry(300,300),floor,[0,.232,0]);plane.rotation.x=-Math.PI/2
  box(k.root,'Rear_building_envelope',[0,2.9,-d/2],[w,5.5,.2],wall,.01)
  box(k.root,'Left_building_envelope',[-w/2,2.9,0],[.2,5.5,d],wall,.01)
  const skirting=s.material('epoxy','#6e827b',.04,.65)
  box(k.root,'Wall_protective_coating',[0,.77,-d/2+.12],[w,1.05,.03],skirting,0)
  box(k.root,'Wall_protective_coating',[-w/2+.12,.77,0],[.03,1.05,d],skirting,0)
  for(const x of[-w/2+1,0,w/2-1]){
    box(k.root,'Concrete_service_column',[x,2.7,-d/2+.24],[.34,5,.34],wall,.02)
    box(k.root,'Overhead_concrete_beam',[x,5.2,0],[.22,.3,d],wall,.015)
  }
  const warm=s.material('paint','#f3eadb');warm.emissive.set('#fff0c5');warm.emissiveIntensity=.7;state.lamps.push(warm)
  for(const x of[-5,0,5])for(const z of[-4,3]){
    box(k.root,'Suspended_linear_light',[x,4.45,z],[2.2,.08,.18],m.dark,.015)
    box(k.root,'Diffused_light_emitter',[x,4.4,z],[2.08,.025,.14],warm,.01)
    for(const dx of[-.8,.8])k.cylinder(k.root,'Luminaire_suspension',[x+dx,4.5,z],[x+dx,5.1,z],.006,steel)
  }
  for(const p of[[-4,3.8,1],[4,3.8,-3]] as XYZ[]){const light=new PointLight('#fff1cf',10,20,2);light.position.set(...p);state.lights.push(light);k.root.add(light)}
  const sign=kind==='environment-ahu'?'空调新风机房':kind==='environment-water-pump'?'生活供水泵房':kind==='environment-fire-pump'?'消防泵房':kind==='environment-electrical'?'高低压配电室':kind==='environment-data-center'?'数据中心 · 冷通道':kind==='environment-chiller'?'中央空调冷站':'地下车库 · B1'
  box(k.root,'Industrial_room_sign',[0,3.9,-d/2+.13],[4.3,.65,.035],s.sign(sign),0)
  box(k.root,'Safety_notice',[w/2-2,2.2,-d/2+.13],[1.4,.7,.025],s.sign('设备区域  注意安全','#8c7337','#fff1c9'),0)
  const door=box(k.root,'Fire_exit_door',[-w/2+2,1.6,-d/2+.14],[1.3,2.7,.06],s.material('paint','#536b64'),.02)
  box(k.root,'Exit_sign',[-w/2+2,3.1,door.position.z+.04],[1.2,.25,.02],s.sign('安全出口 EXIT','#326744','#d8ead5'),0)
  box(k.root,'Door_push_bar',[-w/2+2,1.6,door.position.z+.05],[1.03,.04,.05],steel)
  for(let x=-w/2+1;x<w/2;x+=2.4)box(k.root,'Expansion_joint',[x,.237,0],[.009,.004,60],m.dark,0)
  const drain=s.material('metal','#66716c',.75,.35)
  for(let i=0;i<50;i++)box(k.root,'Floor_trench_grate',[-6+i*.22,.245,5.6],[.13,.013,.24],drain,0)
  for(const x of[-5,5]){
    k.pipe(k.root,'Utility_service_pipe',[[x,.6,-d/2+.35],[x,4.9,-d/2+.35],[x,4.9,4]],steel,.035)
    for(let z=-6;z<5;z+=2)box(k.root,'Service_pipe_hanger',[x,5.12,z],[.035,.4,.035],m.steel,0)
  }
  if(parking){
    for(const x of[-4,4]){
      const fan=k.group('Ceiling_jet_exhaust_fan',[x,3.6,-.2])
      k.cylinder(fan,'Ventilation_casing',[0,0,-.9],[0,0,.35],.4,s.material('metal','#9caaa9',.7,.3))
      k.fan(fan,`Garage_exhaust_${x}`,[0,0,.42],.35)
      for(const dx of[-.2,.2])k.cylinder(fan,'Fan_suspension',[dx,.3,-.4],[dx,1.35,-.4],.018,steel)
    }
    for(const x of[-7,0,7])box(k.root,'Garage_direction_sign',[x,2.8,-3.5],[2.1,.45,.05],s.sign('P  停车区  →'),0)
    for(const z of[-1.5,1.5])box(k.root,'Reflective_road_marking',[0,.255,z],[15,.007,.035],m.white,0)
  }
}
function pumpShafts(root:Group,k:RealisticKit){
  const shafts:Mesh[]=[];root.traverse(o=>{if(o.name==='Shaft_coupling')shafts.push(o as Mesh)})
  shafts.forEach((shaft,i)=>{
    const rotor=k.group(`Rotor_Pump_shaft_${i+1}`,shaft.position.toArray() as XYZ,shaft.parent as Group)
    rotor.userData.rotorAxis='x'
    for(let n=0;n<4;n++){
      const a=n*Math.PI/2
      k.box(rotor,'Coupling_bolt',[.035,Math.cos(a)*.105,Math.sin(a)*.105],[.14,.028,.028],k.m.steel,.006)
    }
    k.box(rotor,'Coupling_rotation_mark',[0,.115,0],[.16,.025,.035],k.m.yellow,.005)
    k.motion.rotors.push({object:rotor,axis:'x'})
  })
}
function rebuiltOffice(k:RealisticKit,s:Surfaces,state:EnvironmentMotion){
  const {root,box,m}=k,stone=s.material('paint','#adbcc6',.24,.55),concrete=s.material('concrete','#8c9aa5'),wood=s.material('wood','#9aabb5'),carpet=s.material('carpet','#667c8e'),steel=s.material('metal','#536e82',.72,.27)
  const glass=new MeshStandardMaterial({color:'#3c6c88',metalness:.7,roughness:.12});glass.name='Environment_glazing';state.lamps.push(glass)
  const light=s.material('paint','#d8edf7');light.userData.emissionColor='#a7d9f5';state.lamps.push(light)
  const techFrame=s.material('metal','#294458',.58,.34),accent=s.material('paint','#72aeca',.3,.35);accent.userData.emissionColor='#65b9dc';state.lamps.push(accent)
  const forecourt=concrete.clone(),forecourtMap=concrete.map!.clone();forecourtMap.repeat.set(120,120);forecourtMap.needsUpdate=true;s.textures.push(forecourtMap);forecourt.map=forecourt.bumpMap=forecourtMap
  const ground=k.mesh(root,'Building_forecourt',new PlaneGeometry(300,300),forecourt,[0,.1,0]);ground.rotation.x=-Math.PI/2
  for(let floor=0;floor<5;floor++){
    const g=k.group(`Occupied_office_floor_${floor+1}`,[0,.3+floor*2.7,0])
    // Real openings let the cabin pass between stories instead of intersecting floor slabs.
    box(g,'Structural_floor',[-1.65,.1,0],[18.7,.2,12],concrete,.025)
    box(g,'Lift_landing_floor',[9.35,.1,4.25],[3.3,.2,3.5],concrete,.025)
    box(g,'Stair_core_floor',[9.35,.1,-3.25],[3.3,.2,5.5],concrete,.025)
    box(g,'Outer_slab_edge',[10.85,.1,0],[.3,.2,12],concrete,.015)
    box(g,'Carpet_floor_finish',[-2,.212,0],[17.4,.025,11.5],carpet,.005)
    box(g,'Rear_stone_wall',[0,1.5,-5.9],[22,2.6,.15],stone,.02)
    for(let x=-9.5;x<10;x+=1.7){box(g,'Rear_curtain_glass',[x,1.55,-5.8],[1.5,1.65,.04],glass,.01);box(g,'Glazing_reveal',[x+.8,1.55,-5.75],[.06,1.8,.12],steel,0)}
    for(const x of[-10.8,-1,10.8])box(g,'Concrete_frame_column',[x,1.5,5.7],[.28,2.6,.3],techFrame,.02)
    box(g,'Exposed_floor_edge',[0,.1,6],[22,.26,.24],techFrame,.02)
    box(g,'Floor_edge_LED',[0,.265,6.06],[21.6,.025,.025],accent,.005)
    box(g,'Core_solid_wall',[7.6,1.5,-.3],[.16,2.6,10.8],stone,.02)
    box(g,'Oak_acoustic_core_face',[7.5,1.6,0],[.03,2.1,2.8],wood,.005)
    for(let step=0;step<10;step++)box(g,'Stair_tread',[9.1,.28+step*.26,-5.8+step*.48],[1.8,.15,.5],concrete,.005)
    for(const z of[-2.8,2.3])for(const x of[-7,-3,1,5]){
      if(floor===0&&x===-7){
        if(z<0){box(g,'BMS_control_console',[-7,.75,z],[2.5,1.2,.8],steel,.05);box(g,'BMS_overview_display',[-7,1.65,z-.3],[2.3,.95,.04],s.sign('楼宇监控 BMS','#183e4c','#98d6ce'),.02)}
        else k.cabinet(g,'BMS_equipment_cabinet',[-7,0,z],1.25,1.8)
        continue
      }
      const desk=k.group('Office_workstation',[x,.22,z],g)
      box(desk,'Oak_worktop',[0,.75,0],[2.25,.065,1],wood,.025)
      for(const dx of[-.9,.9])box(desk,'Steel_desk_leg',[dx,.4,0],[.045,.7,.8],steel,.008)
      box(desk,'Pedestal_drawers',[.7,.35,0],[.42,.65,.73],stone,.018)
      for(const y of[.2,.42,.61])box(desk,'Drawer_handle',[.7,y,.37],[.24,.018,.025],steel,.003)
      box(desk,'Monitor_back',[0,1.12,-.18],[.75,.45,.05],m.dark,.025)
      box(desk,'Monitor_screen',[0,1.12,-.145],[.69,.39,.012],s.sign('工作台 DESKTOP','#25404b','#9ab8b6'),0)
      box(desk,'Monitor_stand',[0,.88,-.18],[.035,.2,.035],steel)
      box(desk,'Keyboard',[0,.79,.18],[.6,.025,.2],m.dark,.01)
      box(desk,'Mouse',[.45,.8,.18],[.08,.04,.13],m.dark,.03)
      box(desk,'Desk_document',[-.63,.789,.12],[.3,.009,.4],m.white,0)
      const chair=k.group('Task_chair',[0,0,.95],desk)
      box(chair,'Fabric_seat',[0,.48,0],[.52,.09,.52],s.material('carpet','#51666a'),.07)
      box(chair,'Mesh_backrest',[0,.8,.25],[.52,.6,.045],s.material('carpet','#4f6267'),.055)
      k.cylinder(chair,'Gas_lift',[0,.1,0],[0,.45,0],.035,steel)
      for(let n=0;n<5;n++){const a=n/5*Math.PI*2;k.cylinder(chair,'Chair_base_spoke',[0,.12,0],[Math.cos(a)*.3,.08,Math.sin(a)*.3],.018,steel)}
    }
    if(floor===0)box(g,'BMS_plantroom_partition',[-4.8,1.5,-.2],[.13,2.6,10.6],stone,.02)
    for(const x of[-7,-3,1,5])for(const z of[-2.8,2.3])box(g,'Linear_office_light',[x,2.61,z],[1.6,.035,.13],light,.005)
    box(g,'Floor_number_sign',[7.48,1.95,3.7],[.035,.45,1.1],s.sign(`F${floor+1} 办公区`),0).rotation.y=Math.PI/2
  }
  box(root,'Roof_waterproofing',[0,13.95,0],[22.3,.18,12.3],techFrame,.025)
  for(const x of[-6,0,6]){box(root,'Rooftop_AHU_casing',[x,14.45,0],[2.6,.9,2.2],stone,.05);k.fan(root,`Office_roof_${x}`,[x,14.93,0],.68,false)}
  for(let i=0;i<3;i++)box(root,'Entry_granite_step',[0,.18+i*.07,6.6+i*.35],[16,.12,1],stone,.02)
  for(const x of[-13,13])box(root,'Landscape_planter',[x,.5,1],[1.5,.6,11],s.material('stone','#7d8b7c'),.1)
  state.elevator=createOfficeElevator(k,s)
}

export function createEnvironmentScene(kind:EnvironmentModelKind):Group {
  const outside=outdoor(kind),office=kind==='environment-building',chiller=kind==='environment-chiller',s=environmentSurfaces(),k=createRealisticKit('Photoreal_environment_details')
  const state:EnvironmentMotion={kind,legacy:!outside&&!office,lamps:[],lights:[]}
  let root:Group
  if(outside){root=k.root;outdoorEnvironment(k,s,kind==='environment-campus');state.surface=k.motion}
  else if(office){root=k.root;rebuiltOffice(k,s,state);state.surface=k.motion}
  else{
    root=chiller?createMatteChillerPlant():createRealisticScene(kind.replace('environment-','realistic-') as RealisticModelKind)
    refinishEquipment(root,s,state.lamps)
    roomEnvironment(root,k,s,kind,state)
    if(kind==='environment-water-pump'||kind==='environment-fire-pump')pumpShafts(root,k)
    if(kind==='environment-electrical')state.power=installElectricalRoomDynamics(root,k)
    root.add(k.root)
  }
  k.finish()
  state.surface=k.motion
  const oldTextures:Texture[]=root.userData.ownedTextures??[]
  root.userData.ownedTextures=[...new Set([...oldTextures,...(k.root.userData.ownedTextures??[]),...s.textures,...(state.power?.textures??[])])]
  if(root!==k.root)delete k.root.userData.ownedTextures
  root.name=kind;root.userData.presentation='realistic-environment';root.userData.environmentKind=kind
  root.userData.environmentVersion=2;root.userData.hasLights=true
  root.userData.hasWater=kind==='environment-park';root.userData.animated=chiller||!!root.userData.animated||!!state.surface?.rotors.length||!!state.power
  root.userData.environmentOutdoor=outside
  root.userData.hasElevator=!!state.elevator
  if(office)root.userData.officeStyle='modern-tech'
  root.userData.environmentCamera=outside?{target:[0,1,0],position:[24,24,32]}:office?{target:[0,6.4,0],position:[16,13,23]}:kind==='environment-data-center'?{target:[0,1.2,-1],position:[7,4.2,10.8]}:{target:[0,1.4,-.6],position:[8.5,4.8,10.5]}
  root.userData.groundBounds=new Box3(new Vector3(outside?-21:office?-14:-10,0,outside?-19:-9),new Vector3(outside?21:office?14:10,outside?12:office?16:6,outside?19:9))
  motions.set(root,state);root.updateMatrixWorld(true);return root
}
export function updateEnvironmentScene(root:Group,delta:number,running:boolean,water:boolean,lights:boolean){
  const state=motions.get(root);if(!state)return false
  const dt=Math.max(0,Math.min(.05,delta));let moving=false
  if(state.legacy)moving=state.kind==='environment-chiller'?updateMatteChillerPlant(root,dt,running):updateRealisticScene(root,dt,running,water,lights)
  const surface=state.surface
  if(surface){
    if(water)surface.water.value+=dt
    const target=running?1:0;surface.velocity+=Math.sign(target-surface.velocity)*Math.min(Math.abs(target-surface.velocity),dt/1.5)
    for(const rotor of surface.rotors)rotor.object.rotation[rotor.axis]=(rotor.object.rotation[rotor.axis]+dt*surface.velocity*5.2)%(Math.PI*2)
    for(const lamp of surface.lamps){lamp.emissive.set(lights?'#ffdeab':'#000000');lamp.emissiveIntensity=lights?(lamp.name==='Architectural_reflective_glazing'?.025:.5):0}
    moving=moving||!!((water&&root.userData.hasWater)||(surface.velocity>.0001&&surface.rotors.length))
  }
  for(const lamp of state.lamps){lamp.emissive.set(lights?(lamp.userData.emissionColor??'#fff0cf'):'#000000');lamp.emissiveIntensity=lights?(lamp.name==='Environment_glazing'?.04:.7):0}
  for(const light of state.lights)light.intensity=lights?22:4
  if(state.elevator)moving=updateOfficeElevator(state.elevator,dt)||moving
  if(state.power)moving=updateElectricalRoom(state.power,dt,running)||moving
  return moving
}
export function resetEnvironmentMotion(root:Group){
  const state=motions.get(root)
  if(state?.surface)state.surface.velocity=0
  if(state?.elevator)resetOfficeElevator(state.elevator)
  if(state?.power)resetElectricalRoom(state.power)
  if(state?.kind==='environment-chiller')resetMatteChillerMotion(root)
  else resetRealisticSceneMotion(root)
}
export function environmentElectrical(root?:Group){
  const power=root&&motions.get(root)?.power
  return power?electricalSnapshot(power):undefined
}
export function environmentElevator(root?:Group){
  const elevator=root&&motions.get(root)?.elevator
  return elevator?elevatorSnapshot(elevator):undefined
}
export function selectEnvironmentElevatorFloor(root:Group,floor:number){
  const elevator=motions.get(root)?.elevator
  return elevator?requestElevatorFloor(elevator,floor):false
}
export function setEnvironmentElevatorRunning(root:Group,on:boolean){
  const elevator=motions.get(root)?.elevator
  if(elevator)runElevator(elevator,on)
}
export async function exportEnvironmentScene(root:Group){
  return motions.get(root)?.kind==='environment-chiller'?exportMatteChillerPlant(root):exportRealisticScene(root)
}
