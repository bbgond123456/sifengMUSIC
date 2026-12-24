import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {weight} from './rhythm/score.js'

// The distant set rides with the camera, behind the playable world.
// Each GLB has one mesh. Copies share its geometry, textures and material.
export async function stageKit(renderer,scene,camera){
 const loader=new GLTFLoader()
 const [woofer,record,ear,frame,box]=await Promise.all(
  ['WOOFERDATA','VINYLDATA','EARDATA','RISERDATA','BALCONYDATA'].map(async data=>{
   const glb=await loader.parseAsync(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,'')
   return glb.scene.children[0]
  }))
 const tile=await new T.TextureLoader().loadAsync('BRIDGEDATA')
 tile.colorSpace=T.SRGBColorSpace
 tile.wrapS=T.RepeatWrapping
 tile.anisotropy=4
 const pm=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
 const env=pm.fromScene(room,.04).texture
 room.dispose();pm.dispose()
 // Keep the character lighting unchanged.
 for(const [model,strength] of [[ear,.73],[record,.17],[woofer,.13],[frame,.18],[box,.15]]){
  const m=model.material
  m.envMap=env;m.envMapIntensity=strength
  m.color.multiplyScalar(model===ear?.71:model===record?.83:.54)
 }
 record.material.map.anisotropy=4
 // In local space the grooves rotate with the platter, not with the HUD.
 record.material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 platter;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nplatter=position.xz;')
  shader.fragmentShader='varying vec2 platter;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float r=length(platter);
   float groove=cos(r*445.)*(1.-smoothstep(.004,.011,fwidth(r)));
   float shine=pow(abs(dot(platter/max(.001,r),vec2(.8,.6))),18.);
   vec3 lacquer=outgoingLight*(.28+.14*groove)+vec3(.018,.014,.027)
      +vec3(.14,.107,.09)*shine*(.77+.23*groove);
   outgoingLight=mix(outgoingLight,lacquer,smoothstep(.149,.162,r)*(1.-smoothstep(.48,.496,r)));
   #include <opaque_fragment>`)
 }
 const drive={value:0}
 woofer.material.onBeforeCompile=shader=>{
  shader.uniforms.pressure=drive
  shader.vertexShader='uniform float pressure;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   float cone=1.-smoothstep(.12,.385,length(position.yz));
   transformed.x+=pressure*cone*.062*smoothstep(-.11,-.02,position.x);
  `)
 }
 function mount(parent,model,size,x=0,y=0,z=0){
  const o=model.clone()
  o.scale.setScalar(size);o.position.set(x,y,z)
  o.rotation.y=-Math.PI/2
  parent.add(o)
  return o
 }
 const set=new T.Group()
 scene.add(camera);camera.add(set)
 const crest=mount(set,ear,1.88,0,3.37,0)
 for(let i=0;i<4;i++){
  const y=1.03-i*2.68
  mount(set,frame,2.72,0,y,-.31)
  mount(set,woofer,1.33,0,y,.025)
 }
 const wings=[-1,1].map(side=>{
  const wing=mount(set,box,3.45,side*4.03,2,-.6)
  wing.rotation.y-=side*.79
  return wing
 })
 function update(b,cycle,level,charge,last){
  const beat=Math.floor(b),phase=b-beat
  drive.value=b<0||beat>last?0:level*weight(beat)*Math.exp(-7*phase)
  const sway=Math.sin(cycle*.42)*level
  set.position.set(.19+.54*sway,0,-16+.18*drive.value)
  crest.rotation.y=-Math.PI/2+.29*sway
  crest.rotation.z=.085*level*Math.sin(cycle*.77)
  crest.scale.setScalar(1.88+.12*drive.value)
  crest.material.emissive.setRGB(1,.27,.012)
  crest.material.emissiveIntensity=.045+.44*drive.value+.16*charge*level
  wings.forEach((wing,i)=>wing.position.y=2+.56*Math.sin(cycle*.38+i)*level)
 }
 return {tile,record,woofer,mount,update,read:()=>({ear:ear.geometry.index.count/3,drive:drive.value})}
}
