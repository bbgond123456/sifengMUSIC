import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const $=s=>document.querySelector(s)
async function run(){
const g=await new GLTFLoader().parseAsync(Uint8Array.from(atob('BODYDATA'),c=>c.charCodeAt(0)).buffer,'')
const mixer=new T.AnimationMixer(g.scene)
mixer.clipAction(g.animations[0]).play()

const main=$('main'),ctx=$('#fx').getContext('2d'),white='#fffdf0',pink='#ff75bc',lime='#ffdd67',TAU=Math.PI*2
let state='menu',muted=false,ac,bus,track,drums,buffer,source,origin,notes=[],limit=16
let score=0,earned=0,best=0,combo=0,holding=null,keys=new Set(),pressedAt=-100,fxAt=-100,hitAt=-100,stamp=-100,early=0,strays=0,lock=false,bursts=[],msg='',sub='',cursor=0
let offset=0,flash=.56,vol=.77,frozen=0,refresh=true,samples={},sustain=null

const grid=[2.704554,6.451625,10.199324,13.946931,17.693354]
function toSec(b){let i=Math.max(0,Math.min(3,Math.floor(b/8)));return grid[i]+(grid[i+1]-grid[i])*(b/8-i)}
function toBeat(s){let i=0;while(i<3&&grid[i+1]<s)i++;return 8*(i+(s-grid[i])/(grid[i+1]-grid[i]))}
function chart(){return [0,1,2,3,4,5,6,7,8,9,10,11,[12,2],15,16,17,18,18.5,19,20,21,21.5,22,23,[24,2],27].map(v=>{
 const [b,len=0]=Array.isArray(v)?v:[v];return {b,len,s:toSec(b),end:toSec(b+len),done:false}
})}
let clockOverride=null
const time=()=>clockOverride??(ac.currentTime-origin-offset/1000)
const color=n=>n.len?pink:lime
function record(set){try{let best=+localStorage.sfDrop||0;if(set&&score>best)localStorage.sfDrop=best=score;return String(best).padStart(6,'0')}catch{return '000000'}}
function soundBank(){
 const rate=ac.sampleRate
 function make(n,seconds,fn){
  let a=ac.createBuffer(1,Math.ceil(rate*seconds),rate),v=a.getChannelData(0),prev=0
  for(let i=0;i<v.length;i++){
   const t=i/rate,z=Math.random()*2-1
   v[i]=Math.tanh(fn(t,z-prev,z))*Math.min(1,(seconds-t)*500);prev=z
  }
  samples[n]=a
 }
 const env=(t,k)=>Math.exp(-k*t),sine=(f,t)=>Math.sin(TAU*f*t)
 // Impact layers: sub body, short snare attack and a glass rim audible on phone speakers.
 make('kick',.22,(t,h)=>1.18*Math.sin(TAU*72*t+12*(1-env(t,85)))*env(t,21)+.57*h*env(t,145)+.5*sine(910,t)*env(t,90))
 make('snap',.18,(t,h,z)=>.73*z*(env(t,42)+.6*env(Math.abs(t-.016),115))+.83*sine(216,t)*env(t,30)+.46*sine(1270,t)*env(t,70))
 make('hat',.09,(t,h)=>h*.7*env(t,63)+.55*sine(1620,t)*env(t,93))
 make('ding',.33,(t,h)=>.4*(sine(1760,t)+.38*sine(2640,t))*env(t,12)+.3*h*env(t,35))
 make('miss',.15,(t,h)=>.47*Math.sin(440*t+14*(1-env(t,35)))*env(t,22)+.2*h*env(t,36))
 make('tick',.09,(t,h)=>.5*sine(920,t)*env(t,56)+.2*h*env(t,80))
}
function play(name,level=1,pitch=1,when=ac.currentTime){
 const o=ac.createBufferSource(),v=ac.createGain()
 o.buffer=samples[name];o.playbackRate.value=pitch;v.gain.value=level;o.connect(v).connect(drums);o.start(when)
}
function stopRise(){
 if(!sustain)return
 const {o,v}=sustain,t=ac.currentTime
 v.gain.setTargetAtTime(.0001,t,.016);o.stop(t+.06);sustain=null
}
function rising(n){
 let o=ac.createOscillator(),v=ac.createGain(),now=ac.currentTime
 o.type='triangle';o.frequency.value=220;o.frequency.exponentialRampToValueAtTime(880,now+Math.max(.05,n.end-time()))
 v.gain.value=.095;o.connect(v).connect(drums);o.start();sustain={o,v}
}
function punch(n,s,release=false){
 const now=ac.currentTime
 track.gain.cancelScheduledValues(now);track.gain.setValueAtTime(.41,now);track.gain.linearRampToValueAtTime(.81,now+.073)
 let part=n.b%1?'hat':n.b%2?'snap':'kick'
 play(part,part==='hat'?.69:.81)
 if(n.b%4===0&&!release){play('snap',.42,.8);play('ding',.34,.75)}
 if(n.len&&!release)play('ding',.38,.75)
 if(navigator.vibrate&&!muted&&flash>.1&&navigator.userActivation?.isActive&&window.top===window)navigator.vibrate(n.b%4===0?23:10)
 if(part=='snap')play('kick',.28,1.22)
 if(release||(combo>0&&combo%8==0)){play('ding',.51,release?1.5:1);play('ding',.31,1.5,now+.065)}
 hitAt=s;bursts.push({s,c:release?'#fff':color(n),n,release});if(bursts.length>8)bursts.shift()
}

function ui(){
 const menu=state==='menu',playing=state==='play',end=state==='end'
 main.classList.toggle('menu',menu);$('section').hidden=playing;$('#pause').hidden=!playing
 $('#again').hidden=menu;$('#settings').hidden=playing;$('#panel').hidden=true
 $('#best').textContent='GOLDEN EAR   /   BEST '+record()
 $('#go').disabled=false;$('#go').textContent=menu?'开打　▶':end?'再来一局　↻':'继续　▶'
 $('h1').textContent=menu?'司凤升天':end?(accuracy()>.9?'原地飞升':accuracy()>.65?'腾云驾雾':'再听一遍'):'暂停'
 $('h2').textContent=menu?'黄金耳道　/　I REALLY':end?String(score).padStart(6,'0')+' PTS':'PAUSED'
 $('#info').innerHTML=end?'准确率 '+(100*accuracy()).toFixed(1)+'%　最高连击 '+best+'　空按 '+strays+'<br>Perfect '+count(1)+'　 Good '+count(.65)+'　 Miss '+count(0):menu?'白圈收至碟边时，<b>点屏幕或按空格</b><br><span style="color:#ff92cc">粉色长桥</span>　按住直到桥尾　·　16 秒':holding?'继续后请立即按住':'准备好再出发'
 $('#again').textContent=end?'回首页':'重新开始'
 refresh=true
}
const count=q=>notes.filter(n=>n.grade===q).length
const accuracy=()=>earned/Math.max(1,notes.length+strays)
async function start(){
 if(lock)return
 lock=true;$('#go').disabled=true;$('#go').textContent='正在载入音乐…'
 try{
 if(!ac){
 ac=new AudioContext({latencyHint:'interactive',sampleRate:44100})
 bus=ac.createGain();drums=ac.createGain();track=ac.createGain()
 let comp=ac.createDynamicsCompressor()
 comp.threshold.value=-6;comp.ratio.value=5;comp.attack.value=.001;comp.release.value=.09;comp.knee.value=4
 track.connect(bus);drums.connect(bus);bus.connect(comp).connect(ac.destination);soundBank()
 }
 await ac.resume();source?.stop();stopRise()
 buffer??=await ac.decodeAudioData(Uint8Array.from(atob('SONGDATA'),c=>c.charCodeAt(0)).buffer)

 notes=chart();bursts=[];score=combo=best=earned=strays=cursor=0;holding=null;stamp=pressedAt=fxAt=hitAt=-100;keys.clear()
 bus.gain.value=muted?0:.91;track.gain.cancelScheduledValues(ac.currentTime);track.gain.value=.81;drums.gain.value=vol
 origin=ac.currentTime+.08
 source=ac.createBufferSource();source.buffer=buffer
 let fade=ac.createGain();source.connect(fade).connect(track)
 fade.gain.value=0;fade.gain.linearRampToValueAtTime(1,origin+.08)
 fade.gain.setValueAtTime(1,origin+limit-.28);fade.gain.linearRampToValueAtTime(0,origin+limit)
 source.start(origin);source.stop(origin+limit)
 for(let i=3;i>0;i--)play('tick',.76,i==1?1.38:1,origin+toSec(-i))
 state='play';ui()
 }catch(e){console.error(e);$('#go').textContent='无法解码，请在 Chrome 重试';$('#go').disabled=false}
 finally{lock=false}
}
function pause(){
 if(state=='play'){frozen=time();state='pause';ac.suspend();keys.clear();if(holding){holding.id=null;holding.regrab=frozen+.32};ui()}
 else if(state=='pause'){state='play';ac.resume();ui()}
}
function finish(){
 state='end';frozen=limit;stopRise();keys.clear()
 record(true);ui()
}
function judge(n,value,s,reason=''){
 if(n.done)return
 const held=n===holding
 if(held){stopRise();holding=null}
 n.done=true;n.grade=value;earned+=value
 combo=value?combo+1:0;best=Math.max(best,combo);score+=Math.round(value*(n.len?1500:1000)*(1+Math.min(30,combo)*.01))
 stamp=s;msg=reason||(value===1?'PERFECT':'GOOD')
 sub=value&&!held?(Math.abs(n.err)<.022?'正中':n.err<0?'稍早':'稍晚'):''
 if(value)punch(n,s,held)
 else if(!value){play('miss',.54);fxAt=s;track.gain.setTargetAtTime(.37,ac.currentTime,.009);track.gain.setTargetAtTime(.81,ac.currentTime+.09,.05)}
 n.at=s;while(notes[cursor]?.done)cursor++
}
const windowSec=.124
function advance(s){
 while(notes[cursor]){
  const n=notes[cursor]
  if(holding){
   if(s>=n.end)judge(n,n.id?n.q:0,s,n.id?'':'MISS')
   else if(!n.id&&s>n.regrab)judge(n,0,s,'长按中断')
   else {if(s>=n.roll){play('hat',.45);n.roll+=.231}break}
  }else if(s>n.s+windowSec)judge(n,0,s,'MISS')
  else break
 }
 if(s>=limit)finish()
}
function down(key,lane){
 if(state!='play'||keys.has(key))return
 let s=time();advance(s);if(state!='play')return
 keys.add(key);pressedAt=s
 if(holding){
  if(holding.id==null)holding.id=key
  return
 }
 const n=notes[cursor]
 if(!n||s<notes[0].s-.24)return
 let d=s-n.s
 if(d< -windowSec){
  if(s-hitAt<.095)return
  strays++;combo=0;stamp=fxAt=s;msg='空按';sub='等进圈';play('miss',.32);return
 }

 n.err=d;let q=Math.abs(d)<=.067?1:.65
 if(n.len){holding=n;n.id=key;n.q=q;n.roll=s+.23;stamp=s;msg='HOLD';sub='';punch(n,s);rising(n)}
 else judge(n,q,s)
}
function release(key){
 keys.delete(key)
 if(state!='play'||!holding||holding.id!==key)return
 const s=time(),ok=s>=holding.end-.104
 judge(holding,ok?holding.q:0,s,ok?'':'松早了')
}
$('#go').onclick=()=>{if(state=='pause')pause();else if(state==='end'||state==='menu')start()}
$('#again').onclick=()=>{if(state=='end'){state='menu';ui()}else if(state==='pause')start()}

$('#pause').onclick=pause
$('#sound').onclick=()=>{muted=!muted;if(bus)bus.gain.value=muted?0:.91;$('#sound').textContent=muted?'静音':'有声'}
$('#settings').onclick=()=>$('#panel').hidden=!$('#panel').hidden
for(let [name,min,max,step,v,set,unit] of [['打击音量',0,125,5,77,x=>{vol=x/100;if(drums)drums.gain.value=vol},'%'],['判定偏移（偏晚就调正）',-200,200,5,0,x=>offset=x,' ms'],['闪光强度',0,100,5,56,x=>flash=x/100,'%']]){
 let l=document.createElement('label');l.innerHTML=name+'　<output>'+v+unit+'</output><input type=range min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'">';$('#panel').append(l);l.oninput=e=>{set(+e.target.value);l.firstElementChild.textContent=e.target.value+unit}
}
onkeydown=e=>{
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 let k=e.code
 if(k=='KeyM')return $('#sound').click()
 if(k=='Escape')return pause()
 if(state!='play'){if(k=='Space'||k=='Enter'){e.preventDefault();$('#go').click()}return}
 let lane=['KeyF','ArrowLeft'].includes(k)?1:['KeyJ','ArrowRight'].includes(k)?2:0
 if(lane||k=='Space'){e.preventDefault();down(k,lane)}
}
onkeyup=e=>release(e.code)
main.onpointerdown=e=>{if(state=='play'&&!e.target.closest('button')){e.preventDefault();main.setPointerCapture(e.pointerId);down('p'+e.pointerId,e.clientX<innerWidth/2?1:2)}}
onpointerup=onpointercancel=e=>release('p'+e.pointerId)
document.onvisibilitychange=()=>{if(document.hidden&&state=='play')pause()}
const R=new T.WebGLRenderer({canvas:$('#gl'),alpha:true,antialias:true,powerPreference:'high-performance'})
R.setSize(720,1280,false)
const S=new T.Scene(),cam=new T.PerspectiveCamera(43,9/16,.1,65)
const {sin,cos,PI,max,min,floor,abs}=Math, V=(...a)=>new T.Vector3(...a),cl=x=>max(0,min(1,x)),smooth=x=>cl(x)**2*(3-2*cl(x))
const basic=(color,props)=>new T.MeshBasicMaterial({color,...props}),lit=(color,props)=>new T.MeshStandardMaterial({color,roughness:.39,metalness:.33,...props})
function add(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o}
const group=(p,...a)=>add(p,new T.Group(),...a),mesh=(p,geo,mat,...a)=>add(p,new T.Mesh(geo,mat),...a)
function tor(p,r,w,mat,y=0){let m=mesh(p,new T.TorusGeometry(r,w,6,64),mat,0,y);m.rotation.x=PI/2;return m}
const board=group(S),actor=group(S);actor.add(g.scene)
S.add(new T.HemisphereLight(0xffeedb,0xd6a1d9,1.5))
add(S,new T.DirectionalLight(0xffe8d2,2.7),4,7,5)
const backLight=add(S,new T.DirectionalLight(0xffb550,5),-4,3,-3)
const fill=add(S,new T.DirectionalLight(0xc9ddff,1.7),-3,1,3)
function texture(){
 let el=document.createElement('canvas');el.width=el.height=512;let c=el.getContext('2d');c.translate(256,256)
 c.fillStyle='#110e18';c.fillRect(-256,-256,512,512)
 for(let i=65;i<255;i+=2){c.strokeStyle=i%7?'#37313f':'#685b6b';c.lineWidth=.75;c.beginPath();c.arc(0,0,i,0,TAU);c.stroke()}
 let g=c.createConicGradient(.18,0,0);for(let i=0;i<=16;i++)g.addColorStop(i/16,i%4==1?'#eddcff52':'#190e2100')
 c.fillStyle=g;c.fillRect(-256,-256,512,512)
 let t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
function screen(o){let p=o.clone().project(cam);return [360*(1+p.x),640*(1-p.y)]}
function text(v,x,y,s,c='#fff',align='center'){
 ctx.textAlign=align;ctx.fillStyle=c;ctx.font='italic 1000 '+s+'px Arial,Microsoft Yahei';ctx.shadowColor='#11051c';ctx.shadowBlur=9;ctx.fillText(v,x,y);ctx.shadowBlur=0
}
function ellipse(x,y,r,col,w=3,sy=.34){
 ctx.beginPath();ctx.ellipse(x,y,r,r*sy,0,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()
}

// Camera-relative coordinates on a continuous helical staircase.
S.fog=new T.Fog(0x401621,10.4,19.6)
const SKY=$('#sky');$('#outer').style.backgroundImage='url('+SKY.src+')'
const arc=.84,rise=.63,rad=1.98
function loc(q){const a=q*arc-.26;return V(rad*sin(a),rise*q,rad*cos(a))}
const vinyl=basic(0xffffff,{map:texture()}),gold=lit(0xffb438,{metalness:.51,roughness:.22}),edge=basic(0xffce71),hot=basic(0xff5da7)
const base=new T.CylinderGeometry(.683,.655,.095,64),face=new T.CircleGeometry(.681,64),side=lit(0x54222b),hole=basic(0x160d1a)
const dim=basic(0x73453b),rim=basic(0xffedb1),pinkRim=basic(0xff89c3)
const layout=[{b:-1},...chart().flatMap(n=>n.len?[n,{b:n.b+n.len,tail:true}]:[n])]
const pads=layout.map((n,i)=>{
 const p=group(board),h=n.len||n.tail
 mesh(p,base,side,0,-.052)
 mesh(p,face,vinyl).rotation.x=-PI/2
 let band=tor(p,.68,.016,h?pinkRim:edge)
 tor(p,.659,.009,h?hot:gold,-.084)
 mesh(p,new T.CircleGeometry(.214,32),h?hot:gold,0,.005).rotation.x=-PI/2
 mesh(p,new T.CircleGeometry(.041,16),hole,0,.01).rotation.x=-PI/2
 tor(p,.21,.005,rim,.012)
 const small=layout[i-1]?.b===n.b-.5||layout[i+1]?.b===n.b+.5
 return {p,n,band,scale:small?.62:1}
})
// Modular bridge: the top, lit edges and grooves all follow the same spline.
function strip(mat,N=96){
 const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array((N+1)*6),3),ix=[]
 for(let i=0;i<2*N;i+=2)ix.push(i,i+1,i+2,i+2,i+1,i+3)
 geo.setAttribute('position',pos);geo.setIndex(ix);mat.side=T.DoubleSide
 const m=mesh(board,geo,mat);m.frustumCulled=false
 return (start,end,fn)=>{
  m.visible=end>start;if(!m.visible)return
  for(let i=0;i<=N;i++){
   const t=i/N,[a,b]=fn(start+(end-start)*t,t)
   a.toArray(pos.array,6*i);b.toArray(pos.array,6*i+3)
  }
  pos.needsUpdate=true
 }
}
const path=(w,offset=0,h=0)=>q=>{
 const p=loc(q);p.y+=h
 const r=V(p.x,0,p.z).normalize()
 return [p.clone().addScaledVector(r,offset-w),p.addScaledVector(r,offset+w)]
}
const cable=strip(basic(0xb66a26),192),filament=strip(basic(0xffce60),192)
const bridge=strip(basic(0xbd2564)),rails=[strip(pinkRim),strip(pinkRim)],bridgeLight=strip(basic(0xff99ca)),bars=[]
for(let i=0;i<22;i++)bars.push(mesh(board,new T.BoxGeometry(1.02,.04,.025),rim))
const trails=[strip(basic(0xffc849,{transparent:true,opacity:.88,depthWrite:false}),40),strip(basic(0xfff3af,{transparent:true,opacity:.84,depthWrite:false}),40)]
// Side stacks with independent diaphragms pass the camera as the player climbs.
const drums3=[],black=lit(0x200d1a),coneMat=lit(0x333042),brass=lit(0x9e4918)
const cab=new T.CylinderGeometry(.93,.89,.36,48),cone=new T.ConeGeometry(.75,.29,40,1,true),cap=new T.SphereGeometry(.28,24,12)
coneMat.side=T.DoubleSide
for(let j=0;j<12;j++){
 const p=group(S),d=group(p);d.rotation.x=PI/2
 mesh(d,cab,black);tor(d,.91,.047,brass,.18);tor(d,.86,.012,edge,.215)
 tor(d,.78,.069,black,.18);tor(d,.69,.012,gold,.154)
 const membrane=group(d)
 mesh(membrane,cone,coneMat,0,.13).rotation.x=PI
 mesh(membrane,cap,black,0,.102);tor(membrane,.274,.015,gold,.18)
 drums3.push({p,membrane})
}
const glow=add(S,new T.PointLight(0xffde75,0,4),0,0,0)
add(S,new T.DirectionalLight(0xffda77,4.8),3,2,-2)
g.scene.traverse(m=>{
 if(m.isMesh&&m.material.isMeshStandardMaterial){
  m.material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
   'outgoingLight += vec3(1.,.51,.16)*pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.)*.83;\n#include <opaque_fragment>')
  }
 }
})
const shadow=mesh(S,new T.CircleGeometry(.37,32),basic(0x100512,{transparent:true,opacity:.68}));shadow.rotation.x=-PI/2
const shards=add(S,new T.InstancedMesh(new T.OctahedronGeometry(.055),gold,96)),dummy=new T.Object3D()
shards.frustumCulled=false
const dustGeo=new T.BufferGeometry(),coords=new Float32Array(1400*3)
for(let i=0;i<1400;i++)coords.set([4.7*sin(i*78),14*((i*.618)%1)-5,5*cos(i*21)-1],i*3)
dustGeo.setAttribute('position',new T.BufferAttribute(coords,3))
const dust=add(S,new T.Points(dustGeo,new T.PointsMaterial({size:.015,color:0xffef9a,transparent:true,opacity:.78})))
function environment(b,cycle,power,now){
 const dark=smooth(-b*1.25),alt=cycle*rise
 SKY.style.transform='translate('+2.2*sin(cycle*.28)+'%,'+(-1.2+1.2*cos(cycle*.44))+'%) scale('+(1.09+.084*sin(.16*cycle)**2+power*.1)+')'
 SKY.style.filter='brightness('+(.86-.45*dark+power*.75)+') saturate('+(1.16-dark*.64)+')'
 for(let [i,{p,membrane}] of drums3.entries()){
  let col=i%2?1:-1,phase=cycle*.26+(col===1?1.2:0)
  let z=-2.55+1.87*cos(phase)
  p.position.set(col*(3.28+.53*sin(phase)),((floor(i/2)*2.36+44-alt+col*.76)%14.16)-4.2,z)
  p.rotation.y=-col*(.54+.21*cos(phase));p.rotation.x=.03*sin(now)
  p.visible=p.position.y<8.4
  membrane.position.y=.05+.14*power+.074*(1-dark)*Math.exp(-9*(b-floor(b)))
 }
 dust.rotation.y=-.15*cycle+now*.035;dust.position.y=-2*sin(cycle*.26)
 for(let i=0;i<96;i++){
  let a=i*74.31+cycle*.09+.06*now,r=3.2+sin(i*.38)
  dummy.position.set(r*sin(a),((i*3.751+60-alt-now*.24)%12)-3,r*cos(a))
  dummy.scale.set(.34,i%7?1:2.2,.65);dummy.rotation.set(i+now,i*.3+now*1.21,i*.91)
  dummy.updateMatrix();shards.setMatrixAt(i,dummy.matrix)
 }
 shards.instanceMatrix.needsUpdate=true
}
function drawGlow(x,y,r,c,alpha,ratio=1){
 ctx.save();ctx.translate(x,y);ctx.scale(1,ratio);ctx.globalAlpha*=alpha
 let grad=ctx.createRadialGradient(0,0,0,0,0,r)
 grad.addColorStop(0,c);grad.addColorStop(.3,c+'98');grad.addColorStop(1,c+'00')
 ctx.fillStyle=grad;ctx.fillRect(-r,-r,2*r,2*r);ctx.restore()
}
function impact(s,cycle){
 for(let p of bursts){
 const age=s-p.s;if(age<0||age>.39)continue
 const q=(p.release?p.n.b+p.n.len:p.n.b)-cycle,v=loc(q)
 v.y-=.12*cl(1-age/.17)
 const [x,y]=screen(v),big=p.release||p.n.b%4===0,k=age/.39,h=Math.sqrt(k),amp=(big?1.22:1)*(.54+.77*flash)
 const c=p.n.len?'#ff69c5':'#ffc52e'
 ctx.save();ctx.globalAlpha=(1-k)**1.65
 drawGlow(x,y,230*amp,c,.94,.6);drawGlow(x,y,163*amp,'#fffedd',cl(1-3*k),.47)
 ctx.shadowBlur=11;ctx.shadowColor=c
 ellipse(x,y,83+h*189*amp,c,13*(1-k),.39)
 ellipse(x,y,88+h*147*amp,white,3,.39)
 for(let j=0;j<(big?38:23);j++){
  const a=j*2.4,r=(74+(j%6)*29)*(1-(1-k)**3)*amp
  ctx.save();ctx.translate(x+cos(a)*r,y+sin(a)*r*.39-(j%7*21+37)*4*k*(1-k));ctx.rotate(a+4*k)
  ctx.fillStyle=j%3?white:c;ctx.fillRect(-4,-2,8+(j%4+1)*6*(1-k),3+(j%3)*2);ctx.restore()
 }
 ctx.restore()
 }
}


// Poses describe the travel between contacts. The first quarter accepts weight.
function motion(b,cycle){
 let i=0;while(i<layout.length-2&&layout[i+1].b<=b)i++
 const a=layout[i],d=layout[i+1],span=d.b-a.b,u=cl((b-a.b)/span)
 let travel=smooth((u-.23)/.76),jump=4*travel*(1-travel)
 let clip=d.b%4===0?0:[1,2,3,0,7,1,3,0][(d.b|0)%8]
 if(span<.8)clip=7
 if(a.len){
  let pos=loc(b-cycle);return {pos,pose:4+((b-a.b)%1),jump:0,angle:.18,slide:true}
 }
 if(b< -1)return {pos:loc(-1-cycle),pose:5+smooth((b+5.8)/4.8),jump:0,angle:.25}
 if(b>=27){
  let t=cl((b-27)/1.43),pos=loc(27-cycle)
  pos.y+=2.45*smooth((t-.22)/.78)
  return {pos,pose:6+min(.59,t),jump:smooth(t),angle:.19}
 }
 let pos=loc(a.b-cycle).lerp(loc(d.b-cycle),travel)
 pos.y+=jump*(span<.8?.44:clip===0?1.07:.91)
 pos.z+=.12*jump;pos.x+=.13*jump
 return {pos,pose:clip+u,jump,angle:.22+.37*jump}
}
function padPos(b,cycle,sec){
 let p=loc(b-cycle),z=bursts.findLast(e=>(e.release?e.n.b+e.n.len:e.n.b)===b)
 if(z)p.y-=.137*cl(1-(sec-z.s)/.17)
 return p
}
function frame(sec,ms){
 const menu=state==='menu',end=state==='end',now=menu?ms/1000:sec
 const b=menu?-1:toBeat(sec),cycle=menu?-1+.06*sin(now*1.8):min(27,max(-1,b))
 const age=sec-hitAt,hit=cl(1-age/.205),pain=cl(1-(sec-fxAt)/.29),hold=!!holding
 const act=bursts.at(-1),heavy=act&&(act.release||act.n.b%4===0),power=hit**2*flash*(heavy?1.3:.8)
 environment(menu?0:b,cycle,power,now)
 const sway=.43*sin(cycle*.58),shake=power*.091
 cam.position.set(sway+shake*sin(95*age),5.0+.26*sin(cycle*.37)-power*.27,9.82+.19*sin(.54*cycle)-power*.62)
 cam.lookAt(.06,1.65,0);cam.rotateZ(.025*sin(cycle*.68)+shake*.20)
 cam.setViewOffset(720,1280,0,menu?49:61+power*19,720,1280);cam.updateMatrixWorld()
 const contact=act?(act.release?act.n.b+act.n.len:act.n.b):-99
 // Ease an early, accepted input onto the live disc without moving the music clock.
 const phase=menu?b:max(b,contact)
 const m=motion(phase,cycle),landing=loc(0)
 if(phase>b&&m.slide)m.pos.copy(loc(contact-cycle))
 if(menu){m.pos.set(-.24,.21+.08*sin(now*2),2.08);m.pose=.553+.045*sin(now*2);m.angle=.18}
 if(!menu&&sec>=0){
  const failed=notes.findLast(n=>n.done&&n.grade===0)
  if(failed&&b>=failed.b&&b<failed.b+(failed.len||1)){
   m.pose=7.14+.86*smooth((b-failed.b-(failed.len||1)+.24)/.24)
   m.pos.y-=.64*m.jump;m.jump*=.22
  }
 }
 actor.position.copy(m.pos)
 actor.position.y+=.024-.137*cl(1-age/.17)-.08*pain
 actor.rotation.set(.26*pain,m.angle,pain*.45)
 actor.scale.setScalar(menu?1.34:1.11)
 mixer.setTime(m.pose)
 shadow.position.copy(landing);shadow.position.y+=.024;shadow.visible=!menu;shadow.material.opacity=.65*(1-m.jump)
 glow.position.copy(landing);glow.position.y+=.59;glow.position.z+=.58;glow.color.set(hold?pink:0xffc154)
 glow.intensity=menu?2.4:hold?3.5:hit*10*flash
 let start=max(-1-cycle,-1.6),until=min(27-cycle,6.35)
 cable(start,until,path(.042,0,-.075));filament(start,until,path(.014,.01,-.054))
 const next=notes[cursor],bridgeNote=layout.find(n=>n.len&&n.b+n.len>=cycle-1.5&&n.b<cycle+5.85)
 const left=bridgeNote?bridgeNote.b-cycle:0,right=bridgeNote?min(6.35,left+bridgeNote.len):0
 bridge(left,right,path(.52,0,-.047));rails[0](left,right,path(.027,-.52));rails[1](left,right,path(.027,.52))
 bridgeLight(0,hold?max(0,right):0,path(.36,0,-.036))
 bars.forEach((o,i)=>{
  o.visible=!!bridgeNote
  if(!o.visible)return
  let q=left+(i+.5)/11;o.visible=q<right;o.position.copy(loc(q));o.position.y-=.023;o.rotation.y=arc*q-.26-PI/2
  o.material=q<0?dim:rim
 })
 for(let {p,n,band,scale} of pads){
  const d=n.b-cycle
  p.visible=d>=-1.55&&d<6.35;if(!p.visible)continue
  p.position.copy(padPos(n.b,cycle,sec))
  if(menu&&n.b===-1)p.position.set(-.24,-.03,2.08)
  let pulse=act&&(act.release?act.n.b+act.n.len:act.n.b)===n.b?hit:0
  const size=menu&&n.b===-1?1.31:scale*(1-.040*max(0,d))*smooth((6.35-d)*1.05)*smooth((d+1.55)*1.9)
  p.scale.set(size*(1+.126*pulse),size,size*(1+.126*pulse))
  band.material=n.len||n.tail?pinkRim:d<-.24?dim:d<1.2?rim:edge
  p.rotation.y=-.93*d+now*(1.4+2*pulse)
 }
 for(let i=0;i<2;i++){
  const spin=b*TAU+now*.8
  trails[i](0,menu||hold||m.jump>.005||hit>0?1:0,(q,t)=>{
   let a=spin-t*4.75+i*PI,r=.66+.31*t
   let old=menu?m.pos.clone():motion(b-t*.78,cycle).pos
   old.y+=1.27-.64*t+.24*sin(a);old.x+=cos(a)*r;old.z+=sin(a)*r
   let width=(1-t)**.69*(i?.036:.065)*(menu||hold?1:cl(m.jump*2+hit))
   return [old,old.clone().add(V(.023*width,width,.01))]
  })
 }
 R.render(S,cam)
 ctx.clearRect(0,0,720,1280)
 if(menu||end)return
 if(power>.001){
  let g=ctx.createRadialGradient(360,715,250,360,715,772);g.addColorStop(0,'#ffdf4200');g.addColorStop(1,'#ffba30');ctx.globalAlpha=power*.54;ctx.fillStyle=g;ctx.fillRect(0,0,720,1280);ctx.globalAlpha=1
 }
 if(pain){ctx.fillStyle='rgba(255,25,50,'+.21*pain*flash+')';ctx.fillRect(0,0,720,1280)}
 impact(sec,cycle)
 // Project the same radius as the actual vinyl. No independent HUD timing lane.
 if(next){
  let target=hold?next.b+next.len:next.b
  let d=target-b,pad=pads.find(p=>p.n.b===target),p=pad.p.position.clone()
  const [x,y]=screen(p),r=Math.abs(screen(p.clone().add(V(.68*pad.scale,0,0)))[0]-x)
  const c=next.len?pink:lime
  if(d<1.22||hold){
   const k=cl(d/(hold?next.len:1)),mul=1+.93*k
   ctx.save();ctx.globalAlpha=hold?1:cl((1.22-d)*5)*(.17+.83*smooth(age/.155))
   ctx.shadowColor=c;ctx.shadowBlur=14
   function ring(radius,col,width){
    ctx.beginPath()
    for(let i=0;i<=56;i++){
     let a=i*TAU/56,pt=p.clone().add(V(cos(a)*radius,.012,sin(a)*radius)),[u,v]=screen(pt)
     if(i===0)ctx.moveTo(u,v);else ctx.lineTo(u,v)
    }
    ctx.closePath();ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke()
   }
   ring(.68*pad.p.scale.x,c,6)
   ring(.68*pad.p.scale.x*mul,'#24121b',10)
   ring(.68*pad.p.scale.x*mul,white,5)
   if(!hold&&d<.24)drawGlow(x,y,r*1.3,c,.58,.43)
   ctx.restore()
   if(next.len)text(hold?'按住':'长按',x,y+1,28,white)
   if(!hold&&d>.13){
    ctx.fillStyle=white;ctx.beginPath();ctx.moveTo(x-11,y-29);ctx.lineTo(x+11,y-29);ctx.lineTo(x,y-14);ctx.fill()
   }
  }
 }
 ctx.fillStyle='#351b24';ctx.fillRect(32,99,656,5);ctx.fillStyle=lime;ctx.fillRect(32,99,656*cl(sec/16),5)
 text('黄金耳道',34,152,27,white,'left');text(String(score).padStart(6,'0'),686,155,40+hit*4,white,'right')
 if(combo){
  text(combo,89,355,76+hit*13,lime);text('COMBO',89,387,22)
 }
 if(b<-.08&&cursor===0){
  let count=Math.ceil(-b)
  text(count>3?'准备':count,360,460,count>3?52:92,lime)
  text('白圈收至碟边时点按',360,1160,31)
 }else if(hold){
  const a=cl((holding.end-sec)/(holding.end-holding.s))
  text('HOLD',96,448,37,pink)
  ctx.fillStyle='#3f142e';ctx.fillRect(40,464,110,7);ctx.fillStyle=pink;ctx.fillRect(40,464,110*a,7)
 }else if(sec-stamp<.34){
  let k=cl((sec-stamp)/.34)
  ctx.save();ctx.globalAlpha=cl((1-k)*2)
  text(msg,161,1140-43*k,39+11*hit,combo?lime:'#ff7974');if(sub&&sub!=='正中')text(sub,161,1180-43*k,27);ctx.restore()
 }
 if(next?.len&&!hold&&next.b-b<1.67&&next.b>b)text('粉桥　按住到末端',388,1234,31,'#ffc0dd')
}
ui()
function tick(ms){
 const s=state==='play'?time():frozen
 if(!manual&&state==='play')advance(s)
 if(!manual&&(state!=='pause'||refresh)){frame(s,ms);refresh=false}
 requestAnimationFrame(tick)
}
let manual=false
if(location.hash==='#qa')window.qa={read:()=>({state,combo,score,earned,strays,cursor,notes:notes.length,acc:accuracy(),audio:buffer?.duration,holding:!!holding,draw:R.info.render.calls}),get notes(){return notes},time,down,release,advance,
 seek:s=>{manual=true;clockOverride=s;advance(s);frame(s,s*1000)},render:s=>frame(s,s*1000)}
requestAnimationFrame(tick)
}
run().catch(e=>{console.error(e);$('#go').textContent='请使用支持 WebGL 的浏览器'})




