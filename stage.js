import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Render the original A ear in HUD coordinates. It has no world-space
// collision or camera shake and never changes the playable scene lighting.
export async function goldStage(renderer,actor){
 const glb=await new GLTFLoader().parseAsync(Uint8Array.from(atob('EARDATA'),c=>c.charCodeAt(0)).buffer,'')
 const ear=glb.scene.children[0],pair=ear.clone()
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-360,360,640,-640,1,2000)
 cam.position.z=1000
 const key=new T.DirectionalLight(0xffecd1,3.1),rim=new T.DirectionalLight(0xffbd69,5.1)
 key.position.set(3,6,5);rim.position.set(-4,3,-3)
 scene.add(ear,pair,key,rim,new T.HemisphereLight(0xffedd2,0xce90a3,1.65))
 // Broad metallic reflections without a second environment-map render pass.
 ear.material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 n=normalize(normal);
   float gleam=pow(max(0.,dot(n,normalize(vec3(-.45,.56,.88)))),12.);
   float reflection=.15+.26*max(0.,n.y)+.28*pow(1.-abs(n.z),1.5);
   outgoingLight=outgoingLight*.47+diffuseColor.rgb*reflection+vec3(1.,.67,.23)*gleam;
   #include <opaque_fragment>`)
 }
 const light=ear.material.emissive
 function portrait(end,split,seconds,crouch){
  scene.add(actor)
  actor.rotation.set(0,split?-.06:.13+.09*Math.sin(seconds),0)
  const scale=split?248:end?161:241
  actor.scale.setScalar(scale)
  actor.position.set(split?-12:5,640-(end?742:850)-(split?.78*scale:crouch?.50*scale:0),0)
  pair.visible=true
  light.setRGB(.05,.013,0)
  for(const [i,m] of [ear,pair].entries()){
   const side=i?1:-1
   m.position.set(side*292,640-(end?528:552),-50)
   m.rotation.set(0,-Math.PI/2+.13*Math.sin(seconds),-.18)
   m.scale.set(-side*78,78,78)
  }
  renderer.render(scene,cam)
 }
 let tier=0
 function medal(ctx,combo,age,level){
  tier=combo>=20?3:combo>=10?2:combo>=5?1:0
  if(!tier)return
  const t=Math.max(0,Math.min(1,age/.62)),pulse=Math.sin(Math.PI*t)*level
  pair.visible=false
  ear.position.set(-271,411,0)
  ear.rotation.set(0,-Math.PI/2+pulse*(tier>1?1.6:.5),-.09)
  ear.scale.setScalar(66+tier*5+18*pulse)
  light.setRGB(.08+pulse*.56,.02+pulse*.18,0)
  renderer.autoClear=false
  renderer.clearDepth()
  renderer.render(scene,cam)
  renderer.autoClear=true
  ctx.save()
  ctx.translate(89,229)
  ctx.strokeStyle='#ffe197';ctx.lineWidth=2.2
  ctx.globalAlpha=.46+pulse*.5
  ctx.beginPath();ctx.arc(0,0,45,.32,Math.PI*2-.32);ctx.stroke()
  if(pulse>0&&tier>=2){
   ctx.globalAlpha=pulse
   ctx.lineWidth=4
   ctx.beginPath();ctx.arc(0,0,46,t*7,t*7+1.9);ctx.stroke()
   if(tier===3){
    ctx.lineWidth=2
    ctx.beginPath();ctx.arc(0,0,46+38*t,0,2*Math.PI);ctx.stroke()
    for(let i=0;i<12;i++){
     ctx.rotate(Math.PI/6)
     ctx.fillStyle='#ffe7a3';ctx.fillRect(54+35*t,0,10,3)
    }
   }
  }
  ctx.restore()
 }
 return {portrait,medal,tier:()=>tier}
}
