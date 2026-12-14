import { Group, Mesh, MeshStandardMaterial } from 'three'
import type { RealisticKit } from './realistic-scene-kit'
import type { environmentSurfaces } from './environment-surfaces'

type Phase='idle'|'closing'|'moving'|'opening'|'waiting'|'paused'
export interface ElevatorSnapshot {floor:number;target:number;position:number;phase:Phase;running:boolean;automatic:boolean;doors:number}
export interface OfficeElevator {
  car:Group;doors:Mesh[];landings:Mesh[][];indicators:MeshStandardMaterial[]
  y:number;floor:number;target:number;velocity:number;open:number;wait:number;phase:Phase;automatic:boolean;direction:1|-1
}
const base=.3,spacing=2.7,floors=5
export function createOfficeElevator(k:RealisticKit,s:ReturnType<typeof environmentSurfaces>):OfficeElevator {
  const shaft=k.group('Office_glass_elevator_shaft',[9.3,0,1]),steel=s.material('metal','#5d7584',.72,.27),frame=s.material('paint','#233849',.45,.42)
  const accent=s.material('paint','#7bbccf',.25,.35);accent.emissive.set('#579fbf');accent.emissiveIntensity=.4
  const glass=new MeshStandardMaterial({color:'#83b3c5',transparent:true,opacity:.17,metalness:.3,roughness:.13,depthWrite:false})
  for(const x of[-1.4,1.4])for(const z of[-1.45,1.45])k.box(shaft,'Elevator_structural_frame',[x,7.02,z],[.1,13.8,.1],frame,.015)
  for(const x of[-1.43,1.43])k.box(shaft,'Shaft_safety_glazing',[x,7,0],[.025,13.45,2.8],glass,0)
  for(const x of[-1.2,1.2])k.cylinder(shaft,'Elevator_guide_rail',[x,base,-1.25],[x,13.9,-1.25],.028,steel)
  k.box(shaft,'Shaft_rear_glazing',[0,7,-1.47],[2.75,13.45,.025],glass,0)
  k.box(shaft,'Shaft_vertical_LED',[-1.46,7,1.48],[.035,13.45,.025],accent,0)
  const car=k.group('Elevator_car',[0,base,0],shaft),doorMat=s.material('metal','#a1b1b7',.72,.27)
  k.box(car,'Cabin_platform',[0,.14,0],[2.5,.17,2.6],steel,.02)
  k.box(car,'Cabin_ceiling',[0,2.48,0],[2.5,.12,2.6],frame,.02)
  k.box(car,'Cabin_rear_panel',[0,1.33,-1.23],[2.44,2.25,.08],s.material('metal','#5a7485',.7,.3),.02)
  for(const x of[-1.2,1.2])k.box(car,'Cabin_side_glass',[x,1.33,0],[.035,2.25,2.45],glass,0)
  k.box(car,'Cabin_floor_finish',[0,.24,0],[2.38,.03,2.42],s.material('stone','#747e88'),.01)
  k.box(car,'Cabin_light',[0,2.4,.2],[1.8,.035,.8],accent,.015)
  k.cylinder(car,'Cabin_handrail',[-1.08,1.1,-1.12],[1.08,1.1,-1.12],.022,steel)
  const doors=[-.53,.53].map((x,i)=>k.box(car,`Cabin_sliding_door_${i}`,[x,1.34,1.29],[1.055,2.2,.035],doorMat,.01))
  const landings:Mesh[][]=[],indicators:MeshStandardMaterial[]=[]
  for(let f=0;f<floors;f++){
    const y=base+f*spacing
    for(const x of[-1.29,1.29])k.box(shaft,'Landing_door_jamb',[x,y+1.35,1.5],[.12,2.5,.2],steel,.01)
    k.box(shaft,'Landing_header',[0,y+2.6,1.5],[2.7,.16,.2],frame,.01)
    k.box(shaft,'Landing_threshold',[0,y+.23,1.52],[2.7,.045,.35],steel,.005)
    landings.push([-.54,.54].map((x,i)=>k.box(shaft,`Landing_${f+1}_door_${i}`,[x,y+1.36,1.46],[1.06,2.2,.035],doorMat,.01)))
    const display=s.material('paint',`#${(0x274758+f).toString(16)}`,.15,.4).clone();display.emissive.set('#6ac0e5');display.emissiveIntensity=.1;indicators.push(display)
    k.box(shaft,'Landing_arrival_indicator',[1.48,y+1.6,1.55],[.1,.22,.055],display,.01)
    k.box(shaft,'Floor_identity',[0,y+2.6,1.62],[.9,.13,.02],s.sign(`${f+1} F`,'#172d3c','#a9d9e5'),0)
  }
  const elevator:OfficeElevator={car,doors,landings,indicators,y:base,floor:1,target:1,velocity:0,open:1,wait:0,phase:'idle',automatic:false,direction:1}
  pose(elevator);return elevator
}
function pose(e:OfficeElevator){
  e.car.position.y=e.y
  e.doors.forEach((door,i)=>{door.position.x=(i?1:-1)*(.53+e.open*.38)})
  e.landings.forEach((doors,f)=>{
    const open=Math.abs(e.y-(base+f*spacing))<.025?e.open:0
    doors.forEach((door,i)=>{door.position.x=(i?1:-1)*(.54+open*.38)})
    e.indicators[f]!.emissiveIntensity=Math.abs(e.y-(base+f*spacing))<.15?.65:.08
  })
}
export function elevatorSnapshot(e:OfficeElevator):ElevatorSnapshot {
  return {floor:e.floor,target:e.target,position:Math.round(((e.y-base)/spacing+1)*100)/100,phase:e.phase,running:e.phase!=='idle'&&e.phase!=='paused',automatic:e.automatic,doors:Math.round(e.open*100)/100}
}
export function requestElevatorFloor(e:OfficeElevator,floor:number){
  if(!Number.isInteger(floor)||floor<1||floor>floors)return false
  e.automatic=false;e.target=floor;e.wait=0
  e.phase=Math.abs(e.y-(base+(floor-1)*spacing))<.015?'opening':'closing';return true
}
export function runElevator(e:OfficeElevator,on:boolean){
  e.automatic=on
  if(!on){e.phase='paused';e.velocity=0;return}
  if(Math.abs(e.y-(base+(e.target-1)*spacing))<.015){e.direction=e.floor===floors?-1:e.floor===1?1:e.direction;e.target=Math.max(1,Math.min(floors,e.floor+e.direction))}
  e.phase='closing';e.wait=0
}
export function updateOfficeElevator(e:OfficeElevator,delta:number){
  const dt=Math.max(0,Math.min(.05,delta))
  if(e.phase==='closing'){
    e.open=Math.max(0,e.open-dt/ .65);if(e.open===0)e.phase='moving'
  }else if(e.phase==='moving'){
    const targetY=base+(e.target-1)*spacing,distance=targetY-e.y,direction=Math.sign(distance)
    const desired=Math.min(2,Math.sqrt(Math.abs(distance)*5))
    e.velocity+=Math.sign(desired-e.velocity)*Math.min(Math.abs(desired-e.velocity),dt*2.5)
    const travel=Math.min(Math.abs(distance),e.velocity*dt);e.y+=direction*travel
    if(Math.abs(targetY-e.y)<.004){e.y=targetY;e.floor=e.target;e.velocity=0;e.phase='opening'}
  }else if(e.phase==='opening'){
    e.open=Math.min(1,e.open+dt/.65)
    if(e.open===1){e.phase=e.automatic?'waiting':'idle';e.wait=.9}
  }else if(e.phase==='waiting'){
    e.wait-=dt
    if(e.wait<=0){e.direction=e.floor===floors?-1:e.floor===1?1:e.direction;e.target=e.floor+e.direction;e.phase='closing'}
  }
  pose(e);return e.phase!=='idle'&&e.phase!=='paused'
}
export function resetOfficeElevator(e:OfficeElevator){
  e.y=base;e.floor=e.target=1;e.velocity=0;e.open=1;e.phase='idle';e.automatic=false;e.wait=0;pose(e)
}
