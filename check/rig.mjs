import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {AnimationMixer,LoopOnce,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Skip textures in the in-memory GLB so this test runs without a browser.
const file=readFileSync(process.argv[2]||'assets/drop.glb')
const size=file.readUInt32LE(12)
const data=JSON.parse(file.subarray(20,20+size))
for(const mesh of data.meshes)for(const p of mesh.primitives)delete p.material
delete data.images;delete data.textures;delete data.materials
file.fill(32,20,20+size)
file.write(JSON.stringify(data),20)
const {scene,animations}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'')
assert.equal(animations[0].duration,20)
const mixer=new AnimationMixer(scene)
mixer.clipAction(animations[0]).setLoop(LoopOnce,1).play().clampWhenFinished=true

// Test the skinned shoes, including the part of each sole beyond the toe bone.
const body=scene.getObjectByName('Sifeng'),pos=body.geometry.attributes.position
const right=[],left=[],v=new Vector3()
for(let i=0;i<pos.count;i++){
 if(pos.getY(i)<.115)(pos.getX(i)>0?left:right).push(i)
}
assert.ok(right.length&&left.length)
function lowest(indices){
 const low=new Vector3(0,Infinity,0)
 for(const i of indices){
  body.getVertexPosition(i,v).applyMatrix4(body.matrixWorld)
  if(v.y<low.y)low.copy(v)
 }
 return low
}

// In high fifth the two palms should frame a gap even when the torso turns.
const bones=body.skeleton.bones
const {skinIndex,skinWeight}=body.geometry.attributes
function hand(side){
 const index=bones.findIndex(b=>b.name==='Hand'+side),ids=[]
 for(let i=0;i<pos.count;i++)for(let j=0;j<4;j++){
  if(skinIndex.getComponent(i,j)===index&&skinWeight.getComponent(i,j)>.45)ids.push(i)
 }
 assert.ok(ids.length)
 return ids
}
const palms=[hand('L'),hand('R')]
const armL=scene.getObjectByName('UpperArmL'),armR=scene.getObjectByName('UpperArmR')
const axis=new Vector3()
function handGap(){
 armL.getWorldPosition(axis).sub(armR.getWorldPosition(v)).normalize()
 return palms.reduce((gap,ids,side)=>{
  let inner=Infinity
  for(const i of ids){
   const along=axis.dot(body.getVertexPosition(i,v).applyMatrix4(body.matrixWorld))
   inner=Math.min(inner,side?-along:along)
  }
  return gap+inner
 },0)
}

const prev=new Map(),peaks={},turns={4:0,12:0}
let fingers=Infinity
const gestures=[]
let groundError=0,pivotRadius=0,clearance=Infinity
const fps=60
const head=scene.getObjectByName("Head"),rest=head.quaternion.clone()
// Measure drift relative to the skull, independently of the neck pose.
const face=[],chin=[],headIndex=bones.indexOf(head)
for(let i=0;i<pos.count;i++){
 const y=pos.getY(i),z=pos.getZ(i)
 if(y>=1.542&&z>.106&&y<1.60)chin.push(i)
 if(y>=1.611||y>=1.542&&z>.106)face.push(i)
}
assert.ok(chin.length>50&&face.length>500)
const skull=new Vector3()
let maxDrift=0
for(let frame=0;frame<=20*fps;frame++){
 mixer.setTime(frame/fps)
 scene.updateMatrixWorld(true)
 const clip=Math.floor(frame/fps),f=frame%fps
 for(const {name,quaternion:q} of bones){
  if(prev.has(name)){
   const degrees=180/Math.PI*q.angleTo(prev.get(name))
   if(name==='Root'&&clip in turns&&f>0)turns[clip]+=degrees
   peaks[name]=Math.max(peaks[name]??0,degrees)
  }
  prev.set(name,q.clone())
 }
 if(frame%6===0||[907,995,1053].includes(frame)){
  for(const i of face){
   skull.fromBufferAttribute(pos,i).applyMatrix4(body.bindMatrix)
    .applyMatrix4(body.skeleton.boneInverses[headIndex]).applyMatrix4(head.matrixWorld)
   body.getVertexPosition(i,v).applyMatrix4(body.matrixWorld)
   maxDrift=Math.max(maxDrift,v.distanceTo(skull))
  }
 }
 if((clip===18||clip===19)&&(f===20||f===45)){
  const palm=scene.getObjectByName(clip===18?'HandL':'HandR')
  const delta=palm.localToWorld(new Vector3(0,.156,0)).sub(head.localToWorld(new Vector3(0,.08,0)))
  if(f===20){
   assert.ok(delta.length()>.14&&delta.length()<.36,'Check ear gesture clearance')
   assert.ok((clip===18?1:-1)*delta.x>.13,'Hand crossed the face')
  }else assert.ok(delta.y>.4,'Arm did not extend above the head')
  gestures.push(delta)
 }
 if(frame===0)rest.copy(head.quaternion)
 if(frame===8)assert.ok(head.quaternion.angleTo(rest)>.11,'Missing landing nod')
 if([1,6,10,12,13].includes(clip)&&f>=23&&f<=31)fingers=Math.min(fingers,handGap())
 if(clip===4||clip===12){
  const toe=lowest(right)
  groundError=Math.max(groundError,Math.abs(toe.y))
  if(f>=21&&f<=45)pivotRadius=Math.max(pivotRadius,Math.hypot(toe.x,toe.z))
 }
 if((clip===15||clip===17)&&f<=12){
  groundError=Math.max(groundError,Math.abs(lowest(right).y))
  clearance=Math.min(clearance,lowest(left).y)
 }
}
assert.equal(gestures.length,4)
const wrist=Math.max(peaks.HandL,peaks.HandR)
console.log('Ballet at 60 Hz', {wrist,head:peaks.Head,groundError,pivotRadius,clearance,fingers,turns})
assert.ok(wrist<7&&peaks.Head<10,'Wrist or spotting snap')
for(const [name,angle] of Object.entries(peaks))assert.ok(angle<22,name+' rotation spike')
assert.ok(groundError<.005,'Right sole lost contact')
assert.ok(pivotRadius<.01,'Pirouette slid off centre')
assert.ok(clearance>.2,'Free foot dropped on single-leg landing')
assert.ok(fingers>.012&&fingers<.15,'Check fingertips in high fifth')
assert.ok(Math.abs(turns[4]-360)<1&&Math.abs(turns[12]-720)<1,'Missing pirouette rotation')
console.log('Face vertices',face.length,'chin',chin.length,'max drift',maxDrift)
assert.ok(maxDrift<.0001,'Facial geometry moves relative to the skull')
