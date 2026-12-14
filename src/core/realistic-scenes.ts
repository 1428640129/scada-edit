import { AnimationClip, Group, Quaternion, QuaternionKeyframeTrack, Shape, SphereGeometry, Vector3 } from 'three'
import { createRealisticKit, type RealisticKit, type XYZ, type SceneMotion } from './realistic-scene-kit'
import type { RealisticModelKind } from './realistic-scene-catalog'

const motions=new WeakMap<Group,SceneMotion>()
function office(k:RealisticKit,name:string,p:XYZ,w:number,d:number,floors:number){
  const {m,box,batch,group,contact}=k,g=group(name,p),h=floors*.72
  contact(g,[0,.237,0],w+1,d+1)
  box(g,'Foundation',[0,.35,0],[w+.35,.22,d+.35],m.floor,.1)
  box(g,'Opaque_interior',[0,.48+h/2,0],[w-.2,h,d-.2],m.wall)
  const fronts:XYZ[]=[],sides:XYZ[]=[]
  for(let floor=0;floor<floors;floor++){
    const y=.5+floor*.72
    box(g,'Floor_slab',[0,y,0],[w+.1,.1,d+.1],m.white)
    for(const z of [-d/2,d/2])for(let x=-w/2+.24;x<w/2;x+=.5)fronts.push([x,y+.37,z+Math.sign(z)*.025])
    for(const x of [-w/2,w/2])for(let z=-d/2+.24;z<d/2;z+=.5)sides.push([x+Math.sign(x)*.025,y+.37,z])
  }
  batch(g,'Glazed_front_windows',[.43,.54,.035],fronts,k.window)
  batch(g,'Glazed_side_windows',[.035,.54,.43],sides,k.window)
  const posts:XYZ[]=[]
  for(let x=-w/2;x<=w/2+.01;x+=1)for(const z of [-d/2-.05,d/2+.05])posts.push([x,.48+h/2,z])
  batch(g,'Facade_pilasters',[.08,h,.07],posts,m.white)
  box(g,'Roof_coping',[0,.54+h,0],[w+.2,.18,d+.2],m.white,.05)
  box(g,'Roof_setback',[0,.65+h,0],[w-.25,.09,d-.25],m.floor,.02)
  for(const x of [-w*.23,w*.23]){
    box(g,'Rooftop_plant',[x,.96+h,0],[.72,.48,.65],m.white)
    box(g,'Roof_grille',[x,.96+h,.334],[.58,.3,.02],m.dark,0);k.slats(g,[x,.96+h,.35],.56,.28,9)
  }
  box(g,'Entrance_glazing',[0,.9,d/2+.1],[.85,.8,.04],k.window)
  box(g,'Entrance_canopy',[0,1.43,d/2+.48],[1.55,.09,1],m.white)
  for(const x of [-.64,.64])box(g,'Entrance_column',[x,.87,d/2+.76],[.06,1.05,.06],m.steel)
  return g
}
function campus(k:RealisticKit,school:boolean){
  const {root,m,box,group,pipe,tree}=k,w=19,d=15
  const site=group('Landscape_site')
  box(site,'Rounded_site_base',[0,.02,0],[w,.44,d],m.floor,.7)
  box(site,'Perimeter_road',[0,.27,0],[w-.7,.07,d-.7],m.road,.65)
  box(site,'Inner_landscape',[0,.32,0],[w-2.4,.07,d-2.4],m.grass,.55)
  // Paved circulation separates planting from buildings and keeps every entrance accessible.
  box(site,'Central_paved_court',[0,.375,.2],[7.1,.04,6.1],m.wall,.45)
  box(site,'Entry_walk',[0,.385,5.1],[2.2,.04,3.8],m.wall,.15)
  for(const x of [-5.8,5.8])box(site,'Footpath',[x,.385,0],[1.1,.04,11.6],m.wall,.2)
  if(school){
    office(k,'Teaching_block_A',[-5.8,0,-3.5],4.6,2.4,4)
    office(k,'Teaching_block_B',[-5.8,0,2.4],4.6,2.8,4)
    office(k,'Library',[0,0,-4.3],4.5,2.9,5)
    office(k,'Student_activity',[5.9,0,3],4.2,2.7,3)
    const field=group('Athletics_track',[5.7,.37,-3.4]);field.rotation.y=.03
    const oval=(rx:number,rz:number)=>{const s=new Shape();s.absellipse(0,0,rx,rz,0,Math.PI*2,false,0);return s}
    const track=k.water(field,'Running_track_geometry',oval(2.7,2.25),[0,.01,0]);track.material=m.red
    box(field,'Playing_field',[0,.055,0],[3.4,.04,2.2],m.grass,.1)
    for(const z of [-.98,.98])box(field,'Pitch_line',[0,.081,z],[3.2,.007,.025],m.white,0)
    for(const x of [-1.6,0,1.6])box(field,'Pitch_line',[x,.081,0],[.025,.007,2],m.white,0)
    k.ring(field,'Centre_circle',[0,.085,0],.42,.014,m.white)
    for(const rx of [2.42,2.58]){const ring=k.ring(field,'Track_lane',[0,.04,0],rx,.014,m.white);ring.scale.z=.83}
    for(const x of [-1.63,1.63]){for(const z of [-.4,.4])box(field,'Goal_post',[x,.36,z],[.025,.55,.025],m.white,0);box(field,'Goal_crossbar',[x,.64,0],[.025,.025,.8],m.white,0)}
  }else{
    office(k,'Research_building_A',[-5.6,0,-3.5],4.4,3.1,5)
    office(k,'Innovation_tower',[.1,0,-4.6],4.3,3.0,7)
    office(k,'Research_building_B',[5.9,0,-2.8],3.8,3.3,5)
    office(k,'Research_building_C',[5.8,0,3.6],4.1,3.1,5)
    const pavilion=group('Exhibition_pavilion',[-5.1,0,3.7])
    k.cylinder(pavilion,'Pavilion_glass',[0,.4,0],[0,1.35,0],1.5,k.window).scale.set(1.45,1,1)
    k.cylinder(pavilion,'Pavilion_roof',[0,1.35,0],[0,1.5,0],1.63,m.white).scale.set(1.45,1,1)
    k.cylinder(pavilion,'Roof_skylight',[0,1.51,0],[0,1.53,0],.95,m.glass).scale.set(1.45,1,1)
    for(let i=0;i<18;i++){const a=i*Math.PI/9;box(pavilion,'Glazing_mullion',[Math.cos(a)*2.18,.88,Math.sin(a)*1.5],[.025,.94,.025],m.steel,0)}
    const pond=new Shape();pond.moveTo(-1.8,-.8);pond.bezierCurveTo(-2.2,1.2,-.4,1.9,1.4,1.3);pond.bezierCurveTo(2.3,.5,1.4,-1.5,-.2,-1.4);pond.bezierCurveTo(-.9,-1.5,-1.5,-1.2,-1.8,-.8)
    k.water(root,'Landscape_water',pond,[.3,.43,2.5])
    // Rock sill and two shallow steps belong to the water garden, outside the access path.
    for(let i=0;i<7;i++){const rock=k.mesh(root,'Water_garden_boulder',k.cached('rock',()=>new SphereGeometry(.23,12,8)),m.floor,[1.6+i%2*.28,.58+i%3*.08,1.7+i*.19]);rock.scale.set(1.4,1,1.1)}
  }
  for(const x of [-8,8])for(let z=-5.5;z<=5.5;z+=2.2)tree(root,[x,.35,z],.85+(z%2)*.04)
  for(const p of [[-2.8,.38,-1],[2.8,.38,-.4],[-2.7,.38,3.2],[2.2,.38,4.1]] as XYZ[])tree(root,p,1.05)
  for(const x of [-2.5,2.5])for(const z of [-1.6,1.1]){
    box(root,'Timber_bench',[x,.72,z],[1.2,.1,.37],m.bark)
    for(const xx of [x-.45,x+.45])box(root,'Bench_leg',[xx,.55,z],[.055,.3,.25],m.steel)
  }
  for(let i=0;i<12;i++){
    const x=i<6?-7.5+i*2.8:-7.5+(i-6)*2.8,z=i<6?-6.3:6.3
    const lamp=k.material('#d7dce0',.1,.5);k.motion.lamps.push(lamp)
    box(root,'Path_bollard',[x,.62,z],[.1,.5,.1],m.dark)
    box(root,'Bollard_diffuser',[x,.88,z],[.12,.1,.12],lamp)
  }
  for(const x of [-1.35,1.35])box(root,'Gate_pier',[x,.72,7.05],[.25,.8,.3],m.white)
  box(root,'Gate_barrier',[0,.84,7.05],[2.4,.035,.035],m.steel)
  for(let x=-7.5;x<8;x+=1.1)box(site,'Parking_bay_line',[x,.317,-6.65],[.025,.01,.9],m.white,0)
  return root
}
// Avoid loading any image as a substitute for geometry.
function airHandler(k:RealisticKit,p:XYZ,name:string){
  const {m,box,group}=k,g=group(name,p)
  k.contact(g,[0,.24,0],5.5,2.9);box(g,'Concrete_plinth',[0,.36,0],[5.1,.24,2.45],m.floor,.1)
  for(const x of [-1.9,1.9])box(g,'Steel_support',[x,.62,0],[.14,.3,1.95],m.steel)
  box(g,'AHU_chassis',[0,1.62,0],[4.8,1.8,2.05],m.white,.055)
  box(g,'Access_panel_left',[-1.6,1.62,1.045],[1.52,1.67,.035],m.white)
  box(g,'Filter_recess',[-1.6,1.62,1.07],[1.25,1.32,.02],m.dark,0);k.slats(g,[-1.6,1.62,1.09],1.22,1.29,30)
  box(g,'Fan_access_cavity',[0,1.62,1.045],[1.58,1.67,.04],m.dark)
  k.fan(g,name+'_supply',[0,1.62,1.11],.63)
  box(g,'Service_panel',[1.63,1.62,1.05],[1.51,1.67,.035],m.white)
  for(const x of [.99,2.22])box(g,'Panel_latch',[x,1.62,1.085],[.035,.22,.035],m.dark)
  box(g,'Section_divider',[-.81,1.62,1.1],[.04,1.78,.06],m.blue)
  box(g,'Section_divider',[.81,1.62,1.1],[.04,1.78,.06],m.blue)
  for(const x of [-2.44,2.44])box(g,'Blue_corner',[x,1.62,0],[.08,1.83,2.08],m.blue)
  box(g,'Outlet_neck',[1.45,2.7,0],[1.1,.35,1.05],m.steel)
  return g
}
function duct(k:RealisticKit,name:string,points:XYZ[],size:XYZ=[1.1,.75,.85]){
  const g=k.group(name)
  for(let i=0;i<points.length-1;i++){
    const a=new Vector3(...points[i]!),b=new Vector3(...points[i+1]!),length=a.distanceTo(b)
    const mesh=k.box(g,'Galvanized_duct',a.clone().add(b).multiplyScalar(.5).toArray() as XYZ,[size[0],size[1],length+.05],k.m.steel,.045)
    mesh.quaternion.setFromUnitVectors(new Vector3(0,0,1),b.sub(a).normalize())
    for(let d=.25;d<length;d+=.55){const p=new Vector3(0,0,d-length/2).applyQuaternion(mesh.quaternion).add(mesh.position)
      const seam=k.box(g,'Duct_joint',p.toArray() as XYZ,[size[0]+.04,size[1]+.04,.025],k.m.aluminum,.01);seam.quaternion.copy(mesh.quaternion)
    }
  }
  return g
}
function ahuRoom(k:RealisticKit){
  k.room();airHandler(k,[-1.2,0,-2.8],'AHU_1');airHandler(k,[-1.2,0,2],'AHU_2')
  duct(k,'Supply_main',[[.25,2.86,-2.8],[.25,3.7,-2.8],[5.4,3.7,-2.8],[5.4,3.7,4.8]])
  duct(k,'Return_main',[[.25,2.86,2],[.25,3.35,2],[-5.4,3.35,2],[-5.4,3.35,-5.8]],[.9,.65,.75])
  k.cabinet(k.root,'AHU_control',[6,0,-4.7],1.1,2.5)
  k.box(k.root,'Maintenance_walk',[3.6,.24,.4],[1.2,.012,10.3],k.m.walk,.1)
  k.box(k.root,'Wall_intake_grille',[-5.4,2,-6.24],[2.1,1.2,.06],k.m.dark)
  k.slats(k.root,[-5.4,2,-6.18],2,1.1,18)
}
function sectionalTank(k:RealisticKit,p:XYZ,name:string,w=4,h=2.5,d=2.6){
  const {m,box,group}=k,g=group(name,p)
  k.contact(g,[0,.24,0],w+1,d+1);box(g,'Tank_base',[0,.38,0],[w+.35,.28,d+.35],m.floor)
  box(g,'Stainless_water_tank',[0,.55+h/2,0],[w,h,d],m.steel,.07)
  for(let x=-w/2+.25;x<w/2;x+=.52)for(let y=.8;y<h+.5;y+=.55){
    const panel=box(g,'Pressed_steel_panel',[x,y,d/2+.015],[.48,.51,.025],m.aluminum,.035)
    const dome=k.mesh(g,'Panel_pressing',k.cached('tank_dome',()=>new SphereGeometry(.18,16,12)),m.steel,[x,y,d/2+.045]);dome.scale.z=.3
    panel.castShadow=false
  }
  for(let x=-w/2;x<=w/2;x+=.52)box(g,'Panel_seam',[x,.55+h/2,d/2+.05],[.013,h,.025],m.steel,0)
  k.cylinder(g,'Tank_manhole',[0,h+.56,0],[0,h+.68,0],.42,m.steel)
  return g
}
function pumpRoom(k:RealisticKit,fire:boolean){
  const {root,m,box,pipe}=k,paint=fire?m.red:m.blue
  k.room();sectionalTank(k,[-4.4,0,-4.2],fire?'Fire_reserve_tank':'Domestic_water_tank',4.7,2.7,2.7)
  k.cabinet(root,'Pump_control_cabinet',[5.9,0,-4.7],1.2,2.8)
  for(let i=0;i<3;i++){
    const z=-1.8+i*2.2,x=.8
    const small=fire&&i===2
    const scale=small?.7:1,pump=k.pump(root,small?'Jockey_pump':`Pump_${i+1}`,[x,0,z],paint,scale)
    // Dedicated branches keep supply and return headers separate and leave a clear aisle.
    pipe(root,`Suction_branch_${i}`,[[x-.55*scale,.96*scale,z+.67*scale],[-1.5,.96*scale,z+.67*scale],[-1.5,.96,z+.67*scale]],paint,.13,true)
    pipe(root,`Discharge_branch_${i}`,[[x-.55*scale,1.63*scale,z],[x-.55*scale,2.3,z],[3.5,2.3,z]],paint,.12,true)
    k.valve(root,[2.25,2.3,z],paint);k.gauge(root,[2.85,2.72,z]);pump.userData.equipment='pump'
  }
  pipe(root,'Suction_header',[[-1.5,.96,5],[-1.5,.96,-4.2],[-2.05,.96,-4.2]],paint,.2,true)
  pipe(root,'Discharge_header',[[3.5,2.3,5],[3.5,2.3,-5.7],[3.5,3.4,-5.7],[-3.3,3.4,-5.7]],paint,.18,true)
  for(const z of [-3.5,0,3.5]){k.flange(root,[-1.5,.96,z],'z',.24);box(root,'Pipe_support',[-1.5,.6,z],[.08,.65,.08],m.steel)}
  if(fire){
    const vessel=k.group('Pressure_maintenance_vessel',[-5.5,0,1.9])
    k.cylinder(vessel,'Vessel_shell',[0,.65,0],[0,2.35,0],.55,m.red)
    for(const y of [.65,2.35]){const cap=k.mesh(vessel,'Vessel_dished_head',k.cached('vessel_cap',()=>new SphereGeometry(.55,24,16)),m.red,[0,y,0]);cap.scale.y=.35}
    for(const x of [-.35,.35])box(vessel,'Vessel_leg',[x,.42,0],[.12,.48,.16],m.steel)
    k.gauge(vessel,[.35,2.1,.45]);box(root,'Fire_hose_cabinet',[5.6,1.6,-6.22],[1.15,1.7,.18],m.red)
  }
  box(root,'Maintenance_aisle',[-4.7,.243,2.5],[1,.015,6],m.walk,.1)
}
function transformer(k:RealisticKit,p:XYZ,name:string){
  const {m,box,group}=k,g=group(name,p)
  k.contact(g,[0,.24,0],3.6,3.1);box(g,'Transformer_pad',[0,.4,0],[3.2,.3,2.4],m.floor)
  box(g,'Magnetic_core',[0,1.5,0],[2.4,1.7,.6],m.dark)
  for(const x of [-.8,0,.8]){
    k.cylinder(g,'Resin_winding',[x,.75,0],[x,2.15,0],.3,m.copper)
    for(let y=.8;y<2.15;y+=.08)k.ring(g,'Coil_turn',[x,y,0],.305,.014,m.copper)
    k.cylinder(g,'HV_bushing',[x,2.16,0],[x,2.6,0],.075,m.white)
  }
  for(const y of [.63,2.28])box(g,'Clamping_frame',[0,y,0],[2.7,.15,.9],m.steel)
  for(const x of [-1.3,1.3])for(const z of [-.7,.7])box(g,'Safety_cage_post',[x,1.4,z],[.045,1.9,.045],m.aluminum)
  for(const z of [-.72,.72])k.batch(g,'Safety_mesh',[.018,1.8,.015],Array.from({length:25},(_,i)=>[-1.25+i*.105,1.4,z] as XYZ),m.steel)
  return g
}
function electrical(k:RealisticKit){
  const {root,m,box}=k;k.room(17,14)
  for(let i=0;i<6;i++)k.cabinet(root,`HV_switchgear_${i+1}`,[-5.75+i*1.55,0,-5.45],1.46,2.8)
  for(let i=0;i<4;i++){const g=k.cabinet(root,`LV_switchgear_${i+1}`,[6.1,0,-3.5+i*2.1],1.7,2.7);g.rotation.y=-Math.PI/2}
  transformer(k,[-3.3,0,.5],'Transformer_1');transformer(k,[1.1,0,.5],'Transformer_2')
  duct(k,'Cable_trunk',[[-6.1,3.3,-4],[5.5,3.3,-4]],[.65,.18,.65])
  for(const z of [-3.2,3.2])box(root,'Access_lane',[0,.243,z],[12,.012,.9],m.walk,.12)
  box(root,'Vent_recess',[-5.5,2.3,-6.75],[2,1.1,.04],m.dark);k.slats(root,[-5.5,2.3,-6.71],1.9,1,17)
}
function car(k:RealisticKit,p:XYZ,color:string){
  const {m,box,group}=k,g=group('Parked_car',p),paint=k.material(color,.35,.32)
  box(g,'Body',[0,.7,0],[1.25,.48,2.55],paint,.18)
  box(g,'Passenger_cabin',[0,1.04,-.15],[1.1,.46,1.45],paint,.2)
  box(g,'Windshield',[0,1.08,.57],[.94,.32,.035],m.glass,.05).rotation.x=.38
  for(const x of [-.55,.55])box(g,'Side_glass',[x,1.1,-.15],[.025,.27,1.08],m.glass,.035)
  for(const x of [-.6,.6])for(const z of [-.78,.78]){
    k.cylinder(g,'Tyre',[x-.07,.5,z],[x+.07,.5,z],.25,m.rubber)
    k.cylinder(g,'Alloy_wheel',[x+Math.sign(x)*.08,.5,z],[x+Math.sign(x)*.09,.5,z],.15,m.steel)
  }
  for(const x of [-.42,.42]){box(g,'Headlight',[x,.75,1.27],[.27,.1,.025],m.white);box(g,'Tail_light',[x,.75,-1.27],[.26,.09,.025],m.red)}
  return g
}
function parking(k:RealisticKit){
  const {root,m,box}=k;k.room(20,15,3.1)
  box(root,'Driving_lane',[0,.244,0],[16,.014,3],m.walk,.25)
  for(const z of [-4,4])for(let x=-6.7;x<=6.7;x+=2.25){
    box(root,'Parking_bay_side',[x,.249,z],[.035,.012,3.35],m.white,0)
    box(root,'Parking_bay_end',[x+1.05,.249,z+Math.sign(z)*1.65],[2.1,.012,.035],m.white,0)
    box(root,'Wheel_stop',[x+1.05,.32,z+Math.sign(z)*1.1],[1.05,.15,.15],m.dark)
  }
  for(const p of [[-5.6,.24,-4],[1.15,.24,-4],[5.65,.24,4],[-3.35,.24,4]] as XYZ[])car(k,p,['#c2c8d1','#677d92','#f0f1ef','#98a3af'][Math.abs(Math.round(p[0]))%4]!)
  for(const x of [-7,0,7])for(const z of [-1.7,5.9]){
    box(root,'Structural_column',[x,1.65,z],[.42,2.8,.42],m.wall)
    box(root,'Column_bumper',[x,.75,z],[.45,.65,.45],m.yellow)
    box(root,'Overhead_beam',[0,3.05,z],[18,.32,.35],m.white)
  }
  for(let i=0;i<4;i++){
    const g=k.group(`EV_charger_${i+1}`,[-5.6+i*2.25,0,-6.2]);box(g,'Charger_pedestal',[0,.9,0],[.35,1.3,.3],m.white)
    box(g,'Charger_screen',[0,1.25,.16],[.24,.25,.025],m.dark)
    k.pipe(g,'Charging_cable',[[.19,1.2,.1],[.36,.65,.1],[.2,.45,.3]],m.rubber,.025)
  }
  box(root,'Entrance_ramp',[8.3,.58,-4],[2.3,.18,4.3],m.floor,.03).rotation.x=-.16
  box(root,'Barrier_post',[7.3,.8,-1.6],[.3,1.1,.3],m.white);box(root,'Barrier_arm',[8.15,1.2,-1.6],[1.9,.06,.06],m.red)
}
function dataCenter(k:RealisticKit){
  const {root,m,box,group}=k;k.room(16,14)
  for(let x=-7;x<=7;x+=1)for(let z=-5.8;z<=5.8;z+=1)box(root,'Raised_floor_tile',[x,.255,z],[.98,.04,.98],m.floor,.005)
  for(const x of [-2.6,2.6])for(let i=0;i<5;i++){
    const z=-3.9+i*1.9,g=group(`Server_rack_${x<0?'A':'B'}_${i+1}`,[x,0,z])
    k.contact(g,[0,.28,0],2,1.9);box(g,'Rack_frame',[0,1.62,0],[1.25,2.65,1.5],m.dark)
    box(g,'Rack_front',[0,1.62,.763],[1.13,2.5,.025],m.rubber)
    for(let u=0;u<12;u++){
      const y=.49+u*.188;box(g,'Server_chassis',[0,y,.79],[1.04,.158,.04],m.steel,.009)
      k.slats(g,[-.1,y,.816],.69,.12,4,m.dark)
      for(const xx of [.37,.43]){const led=k.material('#5d9d84',.02,.4);led.emissive.set('#4d9b76');led.emissiveIntensity=.5;box(g,'Activity_LED',[xx,y,.824],[.018,.022,.009],led,0)}
    }
    box(g,'Rack_handle',[.51,1.6,.81],[.026,.28,.04],m.aluminum)
    k.fan(g,`Rack_${x<0?'A':'B'}_${i}`,[0,2.99,0],.32,false)
  }
  for(const x of [-5.5,0,5.5])k.cabinet(root,'Precision_cooling_unit',[x,0,-5.7],1.8,2.8)
  box(root,'Cold_aisle',[0,.285,.3],[2.25,.018,10.8],m.walk,.06)
  duct(k,'Cable_tray_left',[[-2.6,3.3,-5.6],[-2.6,3.3,5.4]],[.65,.15,.65])
  duct(k,'Cable_tray_right',[[2.6,3.3,-5.6],[2.6,3.3,5.4]],[.65,.15,.65])
  for(let z=-5;z<=5;z+=.65)for(const x of [-2.6,2.6])box(root,'Tray_rung',[x,3.41,z],[.76,.04,.04],m.aluminum)
}
function buildingCutaway(k:RealisticKit){
  const {root,m,box,group}=k
  box(root,'Building_foundation',[0,.1,0],[12,.4,8],m.floor,.2)
  for(let floor=0;floor<5;floor++){
    const y=.36+floor*1.65,g=group(`Office_floor_${floor+1}`,[0,y,0])
    box(g,'Floor_slab',[0,.05,0],[11.5,.17,7.5],m.white)
    box(g,'Rear_envelope',[0,.85,-3.65],[11.5,1.5,.15],m.wall)
    for(const x of [-5.65,5.65]){box(g,'Side_envelope',[x,.85,0],[.15,1.5,7.3],m.wall);box(g,'Side_glazing',[x+Math.sign(x)*.08,.91,0],[.025,.95,6.5],k.window)}
    for(const x of [-5.5,0,5.5])box(g,'Structural_column',[x,.84,3.5],[.13,1.5,.13],m.white)
    box(g,'Service_core_partition',[2.9,.85,-.6],[.12,1.5,5.2],m.wall)
    for(let i=0;i<10;i++)box(g,'Stair_tread',[4,.17+i*.145,-2.7+i*.34],[1.35,.12,.35],m.floor,.006)
    for(const x of [-3.6,-.8])for(const z of [-1.8,1.3]){
      box(g,'Office_worktop',[x,.7,z],[1.8,.08,.8],m.white)
      for(const xx of [x-.68,x+.68])box(g,'Desk_leg',[xx,.42,z],[.04,.56,.6],m.steel)
      box(g,'Monitor',[x,.98,z-.23],[.5,.32,.035],m.dark)
      box(g,'Monitor_stand',[x,.79,z-.23],[.035,.12,.035],m.steel)
      box(g,'Office_chair_seat',[x,.48,z+.55],[.42,.08,.42],m.trim,.06)
      box(g,'Chair_back',[x,.7,z+.73],[.42,.43,.06],m.trim,.05)
      k.cylinder(g,'Chair_pedestal',[x,.15,z+.55],[x,.45,z+.55],.025)
    }
    for(let x=-4.5;x<2.5;x+=1.4)box(g,'Rear_window',[x,.95,-3.56],[1.1,.85,.03],k.window)
    if(floor===0){box(g,'BMS_control',[4,.75,2.4],[1.2,1.15,.6],m.white);box(g,'BMS_display',[4,.94,2.71],[.54,.27,.025],m.dark);box(g,'Plantroom_equipment',[-4.3,.7,-1.5],[2,.95,1.2],m.blue)}
  }
  box(root,'Roof_cap',[0,8.65,0],[11.8,.18,7.8],m.white,.05)
  for(const x of [-3,0,3]){box(root,'Rooftop_AHU',[x,9.05,0],[1.7,.65,1.4],m.white);k.fan(root,`Roof_${x}`,[x,9.4,0],.4,false)}
  k.motion.lamps.push(k.window)
}

export function createRealisticScene(kind:RealisticModelKind){
  const k=createRealisticKit(kind)
  switch(kind){
    case 'realistic-park':campus(k,false);break
    case 'realistic-campus':campus(k,true);break
    case 'realistic-building':buildingCutaway(k);break
    case 'realistic-ahu':ahuRoom(k);break
    case 'realistic-water-pump':pumpRoom(k,false);break
    case 'realistic-electrical':electrical(k);break
    case 'realistic-parking':parking(k);break
    case 'realistic-data-center':dataCenter(k);break
    case 'realistic-fire-pump':pumpRoom(k,true);break
  }
  const root=k.finish();root.userData.realisticScene=kind
  motions.set(root,k.motion);return root
}
export function updateRealisticScene(root:Group,delta:number,running:boolean,waterRunning:boolean,lights:boolean){
  const state=motions.get(root);if(!state)return false
  const dt=Math.max(0,Math.min(.05,delta)),target=running?1:0
  state.velocity+=Math.sign(target-state.velocity)*Math.min(Math.abs(target-state.velocity),dt/1.5)
  for(const rotor of state.rotors)rotor.object.rotation[rotor.axis]=(rotor.object.rotation[rotor.axis]+dt*state.velocity*5.2)%(Math.PI*2)
  state.flows.forEach((texture,i)=>{texture.offset.x=(texture.offset.x+dt*state.velocity*(i%2?.24:-.24))%1})
  if(waterRunning)state.water.value+=dt
  for(const lamp of state.lamps){lamp.emissive.set(lights?'#ffe2b9':'#000000');lamp.emissiveIntensity=lights?.42:0}
  return !!((state.velocity>.0001&&(state.rotors.length||state.flows.length))||(waterRunning&&root.userData.hasWater))
}
export function resetRealisticSceneMotion(root:Group){
  const state=motions.get(root)
  if(state)state.velocity=0
}
export async function exportRealisticScene(root:Group){
  const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js'),owned=root.userData.ownedTextures
  delete root.userData.ownedTextures
  let copy:Group
  try{copy=root.clone(true)}finally{root.userData.ownedTextures=owned}
  const tracks:QuaternionKeyframeTrack[]=[]
  copy.traverse(object=>{
    const axis=object.userData.rotorAxis==='x'?new Vector3(1,0,0):object.userData.rotorAxis==='y'?new Vector3(0,1,0):new Vector3(0,0,1)
    object.userData={}
    if(!(object instanceof Group)||!object.name.startsWith('Rotor_'))return
    const values:number[]=[],base=object.quaternion.clone()
    for(let i=0;i<=4;i++)values.push(...base.clone().multiply(new Quaternion().setFromAxisAngle(axis,i*Math.PI/2)).toArray())
    tracks.push(new QuaternionKeyframeTrack(`${object.name}.quaternion`,[0,.3,.6,.9,1.2],values))
  })
  return await new GLTFExporter().parseAsync(copy,{binary:true,onlyVisible:true,animations:tracks.length?[new AnimationClip('Equipment_fans_running',1.2,tracks)]:[]}) as ArrayBuffer
}
