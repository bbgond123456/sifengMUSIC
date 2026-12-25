import {goldLight} from './gold-light.js'
import {goldStage} from './stage.js'
import {createOpening,openingLength} from './intro.js'
import {actEffect,blast} from './acts.js'
import {concertStage} from './concert.js'
import {lastBeatIndex,songEnd,toSec,toBeat,weight,chart,sections,sectionAt} from './rhythm/score.js'
import * as T from 'three'
import {loadModel} from './glb.js'
const $=s=>document.querySelector(s)
async function run(){
const g=await loadModel('BODYDATA')
const mixer=new T.AnimationMixer(g.scene)
mixer.clipAction(g.animations[0]).play()

const main=$('main'),ctx=$('#fx').getContext('2d'),white='#fffdf0',pink='#ff75bc',lime='#ffdd67',acid='#2dff8e',TAU=Math.PI*2
// One arrangement, two densities, and every section on its own for practice.
const tiers=[10,50,100]
let easy=false,practice=-1
try{easy=localStorage.sfLevel==='easy'}catch{}
// The 1.5 chart has its own maximum, so records start afresh.
const bestKey=()=>easy?'sfBest6Easy':'sfBest6'
// Range of the current run in beats, and its clock limits in song seconds.
let firstBeat=0,lastBeat=lastBeatIndex,startAt=0,limit=songEnd
function setRange(){
 const from=sections[practice]?.b??0,to=sections[practice+1]?.b
 const whole=practice<0
 firstBeat=whole?0:from
 startAt=whole?0:max(0,toSec(from)-2.713)
 const list=chart({easy,from:firstBeat,to:whole?Infinity:to})
 const tail=list.at(-1)
 firstBeat=list[0].b
 lastBeat=tail.b+tail.len
 limit=whole||to===undefined?songEnd:toSec(lastBeat)+.75
 return list
}
let state='menu',muted=false,ac,bus,track,drums,guide,buffer,source,origin,notes=[]
let score=0,earned=0,best=0,combo=0,holding=null,keys=new Set(),fxAt=-100,pressAt=-100,stamp=-100,strays=0,lock=false,bursts=[],msg='',sub='',cursor=0
// Phones start with fewer pixels, no canvas shadows, and no cue under the
// hit: there, the cue would only expose the latency of the speaker.
const phone=matchMedia('(pointer: coarse)').matches||location.hash==='#qa-phone'
function savedVolume(){
 try{const v=parseFloat(localStorage.sfHitVolume);if(v>=0&&v<=3)return v}catch{}
 return 1
}
// Loudness of the hits, chosen on the front page, while paused, or with the slider.
const volumes=[['小',.5],['中',1],['大',1.8],['特大',2.8]]
const volumeRow=()=>'<div id="volume"><span>点击音</span>'+volumes.map(([name,v])=>'<button data-volume="'+v+'" aria-pressed="'+(Math.abs(vol-v)<.01)+'">'+name+'</button>').join('')+'</div>'
function setVolume(v){
 vol=v
 if(drums)drums.gain.value=v
 try{localStorage.sfHitVolume=v}catch{}
 for(const b of document.querySelectorAll('[data-volume]'))b.setAttribute('aria-pressed',Math.abs(vol-b.dataset.volume)<.01)
}
// The song's own context stays asleep while paused, so listen through another.
let probe
function preview(){
 try{
  wakeAudio();probe??=new AudioContext({latencyHint:'interactive'});probe.resume()
  for(const [name,level] of [['drum1',.4],['voice1',.25]]){
   const x=probe.createBufferSource(),g=probe.createGain()
   x.buffer=samples[name];g.gain.value=muted?0:level*vol;x.connect(g).connect(probe.destination);x.start()
  }
 }catch{}
}
// Blurred canvas shadows cost a phone more than the whole 3D scene.
if(phone)Object.defineProperty(ctx,'shadowBlur',{get:()=>0,set(){}})
let offset=0,flash=.7,vol=savedVolume(),guideLevel=phone?0:.2,frozen=0,refresh=true,samples={},sustain=null

let streak=0,missAt=-100
// Time of the last tap in a charge. Taps just after one ends are free.
let mashAt=-100,mashHits=[],boom=null
const extraTap=80
const charging=s=>{const n=notes[cursor];return n?.mash&&s>=n.s-windowSec-epsilon?n:null}
let resumeTimer,remaining=0,newRecord=false,roundOffset=0
let clockOverride=null
// currentTime is the head of the render queue. Judge against the sound
// leaving the device, including the compressor's 6 ms look-ahead.
let outputDelay=0
// A reported output timestamp already includes device latency. Never add
// baseLatency or outputLatency again when this estimate is available.
function syncOutput(){
 if(!ac.getOutputTimestamp||ac.state!=='running')return
 const {contextTime,performanceTime}=ac.getOutputTimestamp()
 const age=(performance.now()-performanceTime)/1000
 if(!(contextTime>0&&age>=0&&age<.25&&performanceTime>=inputSince))return
 const delay=audioNow()-contextTime-age
 if(delay>=0&&delay<.5){
  // Settle during the count-in, then hardly move: a correction shifts the
  // whole picture.
  const delta=delay+.006-outputDelay,settled=++syncs>90
  outputDelay+=settled?Math.max(-.0001,Math.min(.0001,delta*.01)):Math.max(-.003,Math.min(.003,delta*.15))
 }
}
// currentTime moves in steps, up to 40 ms apart on some phones, and is read at
// uneven moments. The page clock carries the song. The largest offset seen in
// the last second is the one read right after a step, and the clock leans
// towards it far too slowly for the eye to notice.
let clockSkew=null,lastTick=-1,lastMove=0,skews=[],syncs=0
function audioNow(page=performance.now()/1000){
 const raw=ac.currentTime,now=performance.now()/1000
 if(raw!==lastTick){
  const seen=raw-now
  if(clockSkew===null||Math.abs(seen-clockSkew)>.08){clockSkew=seen;skews=[]}
  skews.push(seen);if(skews.length>60)skews.shift()
  clockSkew+=Math.max(-.0002,Math.min(.0002,(Math.max(...skews)-clockSkew)*.05))
  lastTick=raw;lastMove=now
 }else if(now-lastMove>.12)return raw
 return page+clockSkew
}
const songTime=audio=>audio-origin-outputDelay-roundOffset/1000
const time=()=>clockOverride??songTime(audioNow())
// Draw for the moment the browser gave this frame, not for the moment the
// script got around to it. A press handled since then is never in the future.
function frameTime(ms){
 if(clockOverride!=null)return clockOverride
 const s=songTime(audioNow(ms/1000)),pressed=bursts.at(-1)?.s
 return pressed>s&&pressed-s<.05?pressed:s
}
let highScore=0
// Frame pacing of the last run, shown with the timing chart.
const frames={count:0,slow:0,sum:0}
function loadBest(){try{highScore=Number(localStorage[bestKey()])||0}catch{highScore=0}}
loadBest()
try{
 const level=localStorage.getItem('sfCue')
 if(level!==null&&+level>=0&&+level<=1)guideLevel=+level
 const saved=Number(localStorage.sfOffset)
 if(Math.abs(saved)<=200&&saved%5===0)offset=saved
}catch{}
// Pointer and keyboard events can queue behind a render. Use their creation time
// for short delays, without carrying elapsed time across a pause.
const queueSec=.160
let inputSince=0,prevSongTime=0,guardUntil=-Infinity
function inputTime(event){
 const now=time()
 if(!event||manual||event.timeStamp<inputSince)return now
 const delay=performance.now()-event.timeStamp
 return delay>0&&delay<=1000*queueSec+1e-5?now-delay/1000:now
}
const points=value=>String(value).padStart(6,'0')
const epsilon=1e-8
// Perfect, Good and the earliest release. Beats are .46 s apart, so even the
// easy windows of two neighbours never touch.
let perfectSec,windowSec,releaseWindow
function setWindows(){[perfectSec,windowSec,releaseWindow]=easy?[.135,.22,.22]:[.105,.19,.18]}
setWindows()
const canRelease=(n,s)=>s>=n.end-releaseWindow-epsilon
const timing=err=>Math.abs(err)<.022?'正中':(err<0?'早 ':'晚 ')+Math.round(Math.abs(err)*1000)+' ms'
function results(){
 const perfect=count(1),good=count(.65),miss=count(0)
 const title=practice>=0?(perfect===notes.length&&!strays?'全完美':best===notes.length&&!strays?'全连击':'练习完成'):perfect===notes.length&&!strays?'全完美':best===notes.length&&!strays?'全连击':accuracy()>.9?'原地飞升':accuracy()>.65?'腾云驾雾':'再听一遍'
 $('h1').textContent=title
 $('h1').classList.toggle('long',title.length>3)
 $('#subtitle').textContent={'全完美':'ALL PERFECT','全连击':'FULL COMBO','原地飞升':'ASCENSION','腾云驾雾':'IN THE CLOUDS','再听一遍':'ENCORE','练习完成':sections[practice]?.name}[title]
 $('h2').textContent=points(score)
 $('#stats').innerHTML=[['准确率',(100*accuracy()).toFixed(1)+'%'],['最高连击',best],['空按',strays],
  ['Perfect',perfect],['Good',good],['Miss',miss]].map(([label,value])=>'<div><strong>'+value+'</strong>'+label+'</div>').join('')
 const hits=notes.filter(n=>n.grade&&!n.mash)
 const mean=hits.reduce((sum,n)=>sum+n.err,0)/Math.max(1,hits.length)
 if(frames.count)$('#pace').textContent='画面 '+Math.round(1000*frames.count/frames.sum)+' 帧/秒 · 卡顿 '+frames.slow+' 次 · 声音延迟 '+Math.round(1000*outputDelay)+' 毫秒'
 $('#trend').textContent=!hits.length?'还没有命中':Math.abs(mean)<.0005?'平均偏差 0 ms':'平均'+(mean<0?'早 ':'晚 ')+Math.round(Math.abs(mean)*1000)+' ms'
 const plot=$('#plot')
 plot.replaceChildren()
 plot.classList.toggle('long',notes.length>60)
 $('#acts').innerHTML=sections.map((part,i)=>{
  const own=notes.filter(n=>sectionAt(n.b)===i)
  if(!own.length)return ''
  const rate=Math.round(100*own.reduce((sum,n)=>sum+(n.grade||0),0)/own.length)
  return '<div><i style="height:'+max(4,rate)+'%"'+(rate===100?' class="full"':'')+'></i><span>'+part.name+'</span></div>'
 }).join('')
 for(const n of notes){
  const dot=document.createElement('i')
  dot.className=!n.grade?'miss':n.grade===1?'perfect':'good'
  dot.style.top=(50-43*(n.grade?n.err:0)/windowSec)+'%'
  plot.append(dot)
 }
 const breaks=notes.some(n=>n.len&&n.grade===0&&n.err!=null)
 const tip=$('#tip'),apply=$('#apply')
 const suggested=Math.max(-200,Math.min(200,roundOffset+Math.round(mean*200)*5))
 const consistent=hits.filter(n=>n.err*mean>0).length>=hits.length*.7
 apply.hidden=true
 if(breaks)tip.textContent='粉桥松早了，按住直到桥尾亮起'
 else if(hits.length<5)tip.textContent='白圈缩到唱片边缘时点按'
 else if(consistent&&Math.abs(mean)>=.025&&suggested!==offset){
  tip.textContent='判定偏移建议 '+(suggested>0?'+':'')+suggested+' ms'
  apply.hidden=false
  apply.onclick=()=>{
   offsetInput.value=suggested
   offsetInput.dispatchEvent(new Event('input',{bubbles:true}))
  }
 }else if(miss)tip.textContent='红叉标出了漏拍的位置'
 else tip.textContent=strays?'看到白圈再出手，减少空按':'每一拍都接住了！'
}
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
 // Crisp means three things here: loudest within the first millisecond, most of
 // it between 2 and 5 kHz, and gone in a tenth of a second. A phone speaker is
 // loud there too. Every act strikes another material; the snap stays the same.
 const bell=(f,t,k)=>(sine(f,t)+.4*sine(2.01*f,t)*env(t,k*.7)+.2*sine(3.03*f,t)*env(t,k*1.6))*env(t,k)*Math.min(1,t*3000)
 const slide=(f0,f1,k,t)=>Math.sin(TAU*(f1*t+(f0-f1)*(1-env(t,k))/k))
 const ring=(t,...parts)=>{let v=0;for(const [f,level,k] of parts)v+=level*sine(f,t)*env(t,k);return v}
 const snap=(t,h)=>ring(t,[2350,.5,150],[3480,.62,170],[4700,.42,230],[6900,.2,380])+.32*h*env(t,650)
 // Noise with its middle at 3.2 kHz, for hands and snares.
 let low=0;const hiss=(t,z)=>(low+=.22*(z-low),5*low*sine(3200,t))
 make('tap',.12,(t,h)=>.8*snap(t,h)+.5*ring(t,[1976,1,42],[3960,.35,90]))
 make('accent',.2,(t,h,z)=>snap(t,h)+.6*hiss(t,z)*env(t,70)+.7*slide(330,150,50,t)*env(t,42))
 make('half',.1,(t,h)=>.6*snap(t,h)+.5*ring(t,[2489,1,70]))
 make('tail',.5,(t,h)=>.8*snap(t,h)+.5*bell(2217,t,18)+(t>.05?.6*bell(2960,t-.05,14):0))
 const drum=[
  (t,h)=>.75*snap(t,h)+.75*ring(t,[1976,1,60],[2990,.4,95]),                                       // temple block
  (t,h)=>.8*snap(t,h)+.7*ring(t,[2620,1,80],[3890,.6,110])+(t>.011?.55*snap(t-.011,h):0),           // bamboo clappers
  (t,h,z)=>.75*snap(t,h)+.95*hiss(t,z)*(env(t,120)+(t>.01?.4*env(t-.01,85):0)),                     // hand clap
  (t,h)=>.6*snap(t,h)+.8*ring(t,[1988,.8,24],[4021,.45,45],[5960,.15,90]),                          // glass
  (t,h)=>.85*snap(t,h)+.85*ring(t,[2349,1,75],[3520,.6,120])+.14*slide(420,190,60,t)*env(t,60),     // opera clapper
  (t,h,z)=>.8*snap(t,h)+.55*hiss(t,z)*env(t,75)+.4*ring(t,[3170,1,32],[4270,.8,40],[5390,.5,52]),   // small cymbal
  (t,h)=>.8*snap(t,h)+.7*ring(t,[2637,1.2,26],[2652,.3,26],[5310,.4,60]),                             // finger bells
  (t,h)=>.6*snap(t,h)+.75*ring(t,[2349,1,55],[4730,.4,90])                                          // finger snap
 ]
 // Plucked strings, quick and bright. The upper partials carry them, so the
 // note is still the note of the song but it speaks where the ear is sharpest.
 const F=740,string=(f,t,k,parts)=>{let v=0;for(let j=0;j<parts.length;j++)v+=parts[j]*sine(f*(j+1)*(1+.0004*j*j),t)*env(t,k*(1+.35*j));return v}
 const voice=[
  t=>string(F,t,15,[.55,.6,.5,.22]),                                                                // small lute
  t=>string(F,t,17,[.45,.65,.6,.4,.22]),                                                            // moon lute
  t=>.6*(string(F*.997,t,15,[.5,.6,.55,.4,.3,.2])+string(F*1.004,t,15,[.5,.6,.55,.4,.3,.2])),       // neon double string
  t=>ring(t,[2*F,.75,11],[4*F+18,.4,20],[F,.35,9]),                                                 // glass
  t=>string(F,t,20,[.4,.75,.5,.45,.3])*(1+.3*sine(31,t)*env(t,30)),                                 // sanxian
  t=>1.1*Math.tanh(1.5*string(F,t,13,[.5,.6,.6,.45,.35,.25])),                                      // full pick
  t=>ring(t,[2*F,.7,12],[3*F+9,.5,16],[F,.4,10],[5.02*F,.25,30]),                                   // chime
  t=>string(F,t,8,[.6,.55,.3,.12])                                                                  // zither
 ]
 drum.forEach((fn,i)=>make('drum'+i,.2,fn))
 voice.forEach((fn,i)=>make('voice'+i,i===3||i===7?.6:.36,t=>fn(t)*Math.min(1,t*3000)))
 make('cue',.07,(t,h)=>.5*sine(1480,t)*env(t,95)+.16*h*env(t,120))
 make('ding',.4,(t,h)=>.36*bell(1480,t,9)+.3*bell(2217,t,12)+.12*h*env(t,50))
 make('thunder',1.5,(t,h)=>(.9*h*(env(t,26)+.35*env(t,3.4)*(.5+.5*Math.sin(47*t+9*Math.sin(13*t))))+.9*Math.sin(TAU*(46*t+34*(1-env(t,9))/9))*env(t,3.6)))
 make('miss',.15,(t,h)=>.47*Math.sin(440*t+14*(1-env(t,35)))*env(t,22)+.2*h*env(t,36))
 make('tick',.09,(t,h)=>.5*sine(920,t)*env(t,56)+.2*h*env(t,80))
}
// F sharp major pentatonic, the scale of the song.
const pitchOf=tone=>2**([0,2,4,7,9][tone%5]/12+floor(tone/5))
let hitCount=0
// Three slightly different strikes in turn, as from a real hand.
// The song leads. A hit stays a little below it even in its first tenth of a
// second, and lives on its crack, not on its size.
const trims=[.49,.56,.58,.42,.57,.48,.47,.35]
function strike(act,level,tone,perfect,accent){
 level*=trims[act]
 play('drum'+act,level*(accent?1:.86),[1,.955,1.05][hitCount++%3])
 // A Good only knocks. A Perfect also sings the note of the song.
 if(perfect){play('voice'+act,level*.62,pitchOf(tone));if(accent)play('voice'+act,level*.3,2*pitchOf(tone))}
}
function play(name,level=1,pitch=1,when=ac.currentTime,out=drums){
 const o=ac.createBufferSource(),v=ac.createGain()
 o.buffer=samples[name];o.playbackRate.value=pitch;v.gain.value=level;o.connect(v).connect(out);o.start(when)
}
// A quiet cue on every target, scheduled on the music clock. Neither a
// delayed frame nor a missed note can move it.
function scheduleGuide(){
 for(const n of notes){
  play('cue',.5*weight(n.b),n.b%4===0?1.19:1,origin+n.s,guide)
  if(n.len)play('cue',.4,.75,origin+n.end,guide)
 }
}
function stopRise(){
 if(!sustain)return
 const {o,v}=sustain,t=ac.currentTime
 v.gain.cancelScheduledValues(t);v.gain.setTargetAtTime(.0001,t,.016);o.stop(t+.06);sustain=null
}
function rising(n){
 const o=ac.createOscillator(),v=ac.createGain()
 const start=Math.max(ac.currentTime,origin+n.s),end=Math.max(start+.05,origin+n.end)
 o.type='triangle';o.frequency.value=220;o.frequency.exponentialRampToValueAtTime(880,end)
 v.gain.setValueAtTime(.035,start);v.gain.exponentialRampToValueAtTime(.092,end-.025)
 v.gain.linearRampToValueAtTime(0,end);o.connect(v).connect(drums);o.start(start);o.stop(end)
 sustain={o,v}
}
let haptics=true,kickAnimation
try{haptics=localStorage.sfVibrate!=='off'}catch{}
function vibrate(pattern){
 if(!haptics||!navigator.vibrate)return
 try{navigator.vibrate(pattern)}catch{} // Embedded players may block the API.
}
const skipOpening=location.hash==='#qa',landAt=.4
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
// Judgement belongs to the press. Weight, light and hit-stop belong to contact.
// Keep both clocks in song seconds so a pause also freezes queued impacts.
// Every touch leaves a mark under the finger, whatever the game makes of it.
const touches=[]
function mark(event){
 if(!event?.clientX&&!event?.clientY)return null
 const box=main.getBoundingClientRect()
 const t={x:(event.clientX-box.left)/box.width*720,y:(event.clientY-box.top)/box.height*1280,s:time(),c:white}
 touches.push(t);if(touches.length>6)touches.shift()
 return t
}
function drawTouches(sec){
 for(const {x,y,s,c} of touches){
  const k=(sec-s)/.24;if(!(k>=0&&k<1))continue
  ctx.save();ctx.globalAlpha=(1-k)**1.5
  if(k<.35){ctx.globalAlpha*=.55;ctx.beginPath();ctx.arc(x,y,46,0,TAU);ctx.fillStyle=c;ctx.fill();ctx.globalAlpha=(1-k)**1.5}
  ctx.beginPath();ctx.arc(x,y,46+74*(1-(1-k)**3),0,TAU);ctx.lineWidth=9*(1-k)+2;ctx.strokeStyle=c;ctx.stroke();ctx.restore()
 }
}
// Everything answers the press at once: sound, motor, light, and the dancer,
// who has been hanging over the record and is slammed onto it. Nothing here may
// wait for the beat, or be dropped because the speaker is slow.
function punch(n,input,release=false){
 const beat=n.b+(release?n.len:0),due=release?n.end:n.s
 const s=Math.max(input,time()),accent=release||weight(beat)>=.79
 const perfect=(n.grade??n.q)===1
 const strength=(release?1:Math.max(.74,Math.min(1,weight(beat)*1.1)))*(perfect?1:.8)
 const nextTime=n.len&&!release?n.end:notes[cursor+1]?.s??(due+1)
 const height=land(beat,s),event={input,s,due,at:s+(height>.15?dropSec:0),height,beat,bridge:!!n.len,release,perfect,strength,accent,late:s-due,
  life:Math.min(.38,Math.max(.14,(nextTime-s)*.78))}
 pressAt=input
 bursts.push(event)
 if(bursts.length>8)bursts.shift()
 const act=sectionAt(min(beat,lastBeatIndex)),name=release?'tail':n.b%1?'half':accent||n.len?'accent':'tap'
 strike(act,({tail:.62,half:.52,accent:.7,tap:.62})[name]*(perfect?1:.8),n.tone,perfect,accent)
 if(name==='tail')play('tail',.1,pitchOf(n.tone)/1.5)
 else if(name==='accent')play('accent',.07)
 if(!release&&tiers.includes(combo))play('ding',.24)
 vibrate(contactPulse(event))
}
// The web vibration API accepts durations, not motor amplitude. A small motor
// needs some 25 ms to be felt at all.
function contactPulse(e){
 if(!e.perfect)return e.release?30:22
 if(e.release)return [45,25,35]
 if(e.bridge)return 38
 if(e.beat%1)return 24
 return e.accent?48:32
}
const contactAt=sec=>bursts.findLast(e=>e.s<=sec)

function detail(open){
 $('#chart').hidden=!open
 $('#detail').setAttribute('aria-expanded',String(open))
 $('#detail').textContent=open?'收起时机图  ⌄':$('#trend').textContent+'  ·  击打时机  ⌃'
}
$('#detail').onclick=()=>detail($('#chart').hidden)
function ui(){
 const menu=state==='menu',playing=state==='play'||state==='resume',end=state==='end'
 main.className=state
 $('section').hidden=playing;$('#pause').hidden=!playing;$('#resume').hidden=state!=='resume'
 $('#again').hidden=menu;$('#settings').hidden=playing;$('#panel').hidden=true
 $('#best').textContent=practice>=0?'分段练习　不计纪录':(end&&newRecord?'新纪录　':'BEST   ')+points(highScore)
 $('#go').disabled=false;$('#go').textContent=menu?'开始演出':end?'再来一局':'继续'
 $('#info').hidden=end;$('#results').hidden=!end
 $('#subtitle').hidden=!end
 if(end){results();detail(false)}
 else if(!playing){
  $('h1').innerHTML=menu?'司凤<em>升天</em>':'暂停'
  $('h2').textContent=menu?(practice<0?'黄金耳道　/　全曲 1:56':'分段练习　/　'+sections[practice].name):'PAUSED'
  $('#info').innerHTML=menu?
   '<div id="guide"><span><i></i>点按</span><span><i class="long"></i>按住</span><span><i class="mash"></i>狂点</span></div>'+
   '<div id="mode"><button data-level="easy" aria-pressed="'+easy+'">轻松</button><button data-level="full" aria-pressed="'+!easy+'">标准</button>'+
   '<button data-practice aria-haspopup="true">'+(practice<0?'全曲':sections[practice].name)+' ▾</button></div>'+volumeRow():
   '<b>'+points(score)+' 分　'+combo+' 连击</b><br>'+(holding?'倒数时重新按住，接上粉桥':'倒数三拍后继续')+volumeRow()
 }
 $('#again').textContent=end?'回首页':'重新开始'
 $('#parts').hidden=true
 refresh=true
}
$('#parts').innerHTML='<b>从哪一段开始</b>'+['全曲',...sections.map(p=>p.name)].map((name,i)=>'<button data-part="'+(i-1)+'">'+name+'</button>').join('')
$('section').addEventListener('click',e=>{
 const b=e.target.closest('[data-level],[data-practice],[data-part],[data-volume]')
 if(b?.dataset.volume){
  setVolume(+b.dataset.volume);preview()
  const slider=$('#panel input');slider.value=100*vol;slider.previousElementSibling.value=Math.round(100*vol)+'%'
  return
 }
 if(!b||state!=='menu')return
 if('practice' in b.dataset){$('#parts').hidden=!$('#parts').hidden;return}
 if(b.dataset.part!==undefined)practice=+b.dataset.part
 else{
  easy=b.dataset.level==='easy';setWindows();loadBest()
  try{localStorage.sfLevel=easy?'easy':'full'}catch{}
 }
 ui()
})
const count=q=>notes.filter(n=>n.grade===q).length
const accuracy=()=>earned/Math.max(1,notes.length+strays)
function wakeAudio(){
 if(ac)return
 // Keep the native sample rate: any other one costs Android its fast path.
 ac=new AudioContext({latencyHint:'interactive'})
 // Play through the silent switch of an iPhone, like any game would.
 try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
 bus=ac.createGain();track=ac.createGain()
 // A compressor would hold every hit back by its look-ahead. This curve is
 // straight up to .7 and rounds off above, with no delay at all.
 const clip=ac.createWaveShaper(),pre=ac.createGain(),curve=new Float32Array(4097)
 for(let i=0;i<4097;i++){const x=(i-2048)/1024,a=Math.abs(x);curve[i]=Math.sign(x)*(a<.7?a:.7+.28*Math.tanh((a-.7)/.28))}
 clip.curve=curve;pre.gain.value=.5
 track.connect(bus);bus.connect(pre).connect(clip).connect(ac.destination);soundBank()
}
let opening=false,openingBuffer,openingSource
async function start(withOpening=false){
 if(lock)return
 lock=true;$('#parts').hidden=true;$('#go').disabled=true;$('#go').textContent='正在载入音乐…'
 try{
 wakeAudio()
 // Disconnect scheduled hits from the previous attempt before resuming audio.
 drums?.disconnect();drums=ac.createGain();drums.connect(bus)
 guide?.disconnect();guide=ac.createGain();guide.gain.value=guideLevel;guide.connect(bus)
 source?.stop();openingSource?.stop();openingSource=null;stopRise();await ac.resume()
 buffer??=await ac.decodeAudioData(Uint8Array.from(atob('SONGDATA'),c=>c.charCodeAt(0)).buffer)
 opening=withOpening
 if(opening)openingBuffer??=await ac.decodeAudioData(Uint8Array.from(atob('OPENDATA'),c=>c.charCodeAt(0)).buffer)

 notes=setRange();setStage();touches.length=0;bursts=[];streak=0;missAt=-100;score=combo=best=earned=strays=cursor=0;holding=null;stamp=fxAt=pressAt=mashAt=-100;mashHits=[];boom=null;keys.clear()
 bus.gain.value=muted?0:1;track.gain.cancelScheduledValues(ac.currentTime);track.gain.value=1.5;drums.gain.value=vol
 roundOffset=offset;if(manual)clockOverride=startAt
 clockSkew=null;lastTick=-1;syncs=0;frames.count=frames.slow=frames.sum=0
 outputDelay=Math.min(.25,(ac.baseLatency||0)+(ac.outputLatency||0))+.006
 let begin=ac.currentTime+.08
 if(opening){
  // The opening lives in negative song time, so pausing and the clock
  // need no special case.
  openingSource=ac.createBufferSource();openingSource.buffer=openingBuffer
  const level=ac.createGain();level.gain.value=.62
  openingSource.connect(level).connect(track);openingSource.start(begin)
  begin+=openingLength
  play('thunder',.36,1,begin-openingLength+9.72);play('thunder',.6,.82,begin+landAt)
 }
 origin=begin-startAt
 // Some decoders keep the MP3 encoder delay. The trimmed length is known.
 const delay=buffer.duration>songEnd+.012?1105/44100:0
 source=ac.createBufferSource();source.buffer=buffer
 let fade=ac.createGain();source.connect(fade).connect(track)
 fade.gain.value=0;fade.gain.linearRampToValueAtTime(1,begin+(startAt?.6:.08))
 fade.gain.setValueAtTime(1,origin+limit-.28);fade.gain.linearRampToValueAtTime(0,origin+limit)
 source.start(begin,delay+startAt);source.stop(origin+limit)
 for(let i=3;i>0;i--)play('tick',.76,i==1?1.38:1,origin+toSec(firstBeat-i))
 scheduleGuide()
 inputSince=performance.now();prevSongTime=time();guardUntil=-Infinity;state='play';ui()
 }catch(e){console.error(e);$('#go').textContent='无法解码，请在 Chrome 重试';$('#go').disabled=false}
 finally{lock=false}
}
function pause(){
 if(state==='pause'){
  state='resume';remaining=3;ui();countIn()
 }else if(state==='play'||state==='resume'){
  clearTimeout(resumeTimer)
  if(state==='play'){
   frozen=time();advance(frozen)
   if(state!=='play')return
   ac.suspend()
  }
  state='pause';keys.clear();if(holding)holding.id=null
  ui()
 }
}
function countIn(){
 if(state!=='resume')return
 $('#beats').textContent=remaining||'按住'
 $('#cue').textContent=holding?(holding.id?'保持按住':'按住屏幕或打击键，接上粉桥'):'准备继续'
 if(remaining){
  resumeTimer=setTimeout(()=>{remaining--;countIn()},(toSec(1)-toSec(0))*1000)
 }else if(!holding||holding.id!=null){
  inputSince=performance.now();prevSongTime=frozen;guardUntil=-Infinity;state='play';ac.resume();ui()
 }
}
function finish(){
 state='end';frozen=limit;stopRise();keys.clear()
 newRecord=practice<0&&score>highScore
 if(newRecord){
  highScore=score
  try{localStorage[bestKey()]=score}catch{}
 }
 ui()
}
function judge(n,value,s,reason=''){
 if(n.done)return
 const held=n===holding
 if(held){stopRise();holding=null}
 streak=value===1?streak+1:0
 n.streak=streak
 if(!value)missAt=s
 n.done=true;n.grade=value;earned+=value
 combo=value?combo+1:0;best=Math.max(best,combo);score+=Math.round(value*(n.len?1500:1000)*(1+Math.min(30,combo)*.01))
 stamp=s;msg=reason||(value===1?'PERFECT':'GOOD')
 sub=n.mash||!value?'':timing(n.err)
 if(value)punch(n,s,held||!!n.mash)
 else if(!value){play('miss',.25);fxAt=s}
 n.at=s;while(notes[cursor]?.done)cursor++
}
// Input uses its creation time. Frames can draw ahead of a queued touch
// without committing a Miss first. After a stall, wait at most queueSec.
function frameCutoff(s){
 if(s-prevSongTime>.045)guardUntil=s+queueSec
 const cutoff=s<guardUntil?s-queueSec:Math.min(prevSongTime,s)
 prevSongTime=s
 return cutoff
}
function advance(s,cutoff=s){
 while(notes[cursor]){
  const n=notes[cursor]
  if(n.mash){
   if(s<n.end||cutoff<n.end)break
   judge(n,n.hits>=n.need?1:n.hits?.65:0,n.end,'')
   if(n.grade){boom={s:Math.max(n.end,time()),count:n.hits,full:n.grade===1};msg='';if(n.hits>=6)play('thunder',.02*min(14,n.hits),1.3)}
   else{msg='MISS';sub='绿色时随便点'}
  }else if(holding){
   // Only releases earlier than the release window could change the grade.
   if(s>=n.end&&cutoff>=n.end-releaseWindow)judge(n,n.q,n.end)
   else {
    if(s>=n.roll){
     if(s<n.roll+.1){vibrate(19)}
     n.inner++
     n.roll=n.inner<n.len?toSec(n.b+n.inner):Infinity
    }
    break
   }
  }else if(cutoff>n.s+windowSec+epsilon)judge(n,0,s,'MISS')
  else break
 }
 if(s>=limit&&(!notes[cursor]||cutoff>=limit))finish()
}
function down(key,event){
 if(state==='resume'&&holding&&!holding.id){
  keys.add(key);holding.id=key
  if(!remaining)countIn()
  else $('#cue').textContent='保持按住'
  return
 }
 if(state!='play'||keys.has(key))return
 if(opening&&time()<landAt){if(time()>.7-openingLength&&!lock)start();return}
 // A press made before this countdown ended belongs to the paused song.
 if(event&&!manual&&event.timeStamp<inputSince)return
 // iOS can suspend the audio behind our back, after a call for instance.
 if(!manual&&ac.state!=='running')ac.resume()
 const touch=mark(event),s=inputTime(event);advance(s);if(state!='play')return
 keys.add(key)
 if(holding)return
 let n=notes[cursor]
 // Warming up before the first note costs nothing, but it is heard.
 if(!n||s<notes[0].s-.24){play('half',.22);return}
 if(charging(s)===n){
  if(s>=n.end)return
  n.hits++;mashAt=s;pressAt=s;if(touch)touch.c=acid
  mashHits.push(s);if(mashHits.length>5)mashHits.shift()
  // No upper limit: past the target every tap is a bonus. The notes climb.
  if(n.hits>n.need)score+=extraTap
  strike(sectionAt(n.b),Math.min(.95,.5+.05*n.hits),Math.min(11,n.hits-1),true,n.hits%4===0)
  vibrate(n.hits%4===0?30:18)
  return
 }
 const d=s-n.s
 if(d< -windowSec-epsilon){
  const before=notes[cursor-1]
  // Fingers do not stop on the dot after a frenzy.
  if(before?.mash&&s<before.end+.42){play('half',.16);return}
  // Debounce extra fingers and never punish a single late press twice.
  if(s-pressAt<.10||s-fxAt<.105)return
  // Beginners may tap along between the notes.
  if(easy){play('half',.16);msg='';return}
  strays++;combo=streak=0;if(touch)touch.c='#ff7974';stamp=fxAt=s;msg='空按';sub='等进圈';play('miss',.32);return
 }

 if(touch)touch.c=lime
 n.err=d;let q=Math.abs(d)<=perfectSec+epsilon?1:.65
 if(n.len){holding=n;n.id=key;n.q=q;n.double=n.len>1&&q===1&&streak>=3;n.inner=1;n.roll=n.len>1?toSec(n.b+1):Infinity;stamp=s;msg='HOLD';sub='';punch(n,s);rising(n)}
 else judge(n,q,s)
}
function release(key,event){
 keys.delete(key)
 if(state==='resume'&&holding?.id===key){
  holding.id=null;$('#cue').textContent='按住屏幕或打击键，接上粉桥';return
 }
 if(state!='play'||!holding||holding.id!==key)return
 const s=inputTime(event),ok=canRelease(holding,s)
 judge(holding,ok?holding.q:0,Math.min(s,holding.end),ok?'':'松早了')
}
// Show the opening on a full run from the front page, not on every retry.
$('#go').onclick=()=>{if(state=='pause')pause();else if(state==='end'||state==='menu')start(state==='menu'&&practice<0&&!skipOpening)}
$('#again').onclick=()=>{if(state=='end'){state='menu';ui()}else if(state==='pause')start()}

$('#pause').onclick=pause
$('#sound').onclick=()=>{muted=!muted;if(bus)bus.gain.value=muted?0:1;$('#sound').setAttribute('aria-pressed',String(muted))}
$('#settings').onclick=()=>$('#panel').hidden=!$('#panel').hidden
main.addEventListener('pointerdown',e=>{
 if(!e.target.closest('#settings,#panel'))$('#panel').hidden=true
})
const hapticButton=$('#vibrate')
function showHaptics(){
 hapticButton.textContent=(navigator.vibrate?'振动与回弹':'画面回弹')+(haptics?'　开':'　关')
 hapticButton.setAttribute('aria-pressed',haptics)
}
hapticButton.onclick=()=>{
 haptics=!haptics;showHaptics()
 try{localStorage.sfVibrate=haptics?'on':'off'}catch{}
 if(haptics){vibrate([36,20,18])}
 else if(navigator.vibrate){try{navigator.vibrate(0)}catch{}}
}
showHaptics()
let offsetInput
function setOffset(value){
 offset=value
 try{localStorage.sfOffset=value}catch{}
 if(state==='end'){
  $('#apply').hidden=true
  $('#tip').textContent='下一局判定偏移 '+(value>0?'+':'')+value+' ms'
 }
}
function setGuide(value){
 guideLevel=value/100
 if(guide)guide.gain.value=guideLevel
 try{localStorage.sfCue=guideLevel}catch{}
}
for(let [name,min,max,step,v,set,unit] of [['点击音量',0,300,10,100*vol,x=>setVolume(x/100),'%'],['判定偏移（下一局生效）',-200,200,5,offset,setOffset,' ms'],['闪光强度',0,100,5,70,x=>flash=x/100,'%'],['节拍提示',0,100,1,Math.round(guideLevel*100),setGuide,'%']]){
 let l=document.createElement('label');l.innerHTML=name+'　<output>'+v+unit+'</output><input type=range min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'">';$('#panel').append(l)
 if(set===setOffset)offsetInput=l.querySelector('input')
 l.oninput=e=>{set(+e.target.value);l.firstElementChild.textContent=e.target.value+unit}
}
onkeydown=e=>{
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 let k=e.code
 if(k=='KeyM')return $('#sound').click()
 if(k=='Escape')return pause()
 if(k==='Enter'&&e.target.matches?.('button,a'))return
 if(state!='play'&&state!=='resume'){if(k=='Space'||k=='Enter'){e.preventDefault();$('#go').click()}return}
 if(['KeyF','ArrowLeft','KeyJ','ArrowRight','Space'].includes(k)){e.preventDefault();down(k,e)}
}
onkeyup=e=>release(e.code,e)
// Listen on the whole page. Tall phones leave bars above and below the 9:16
// stage, and that is exactly where thumbs rest.
document.onpointerdown=e=>{
 if(state!=='play'&&state!=='resume'||e.target.closest?.('button,#panel'))return
 e.preventDefault()
 try{main.setPointerCapture(e.pointerId)}catch{}
 down('p'+e.pointerId,e)
}
document.addEventListener('touchstart',e=>{
 if((state==='play'||state==='resume')&&e.cancelable&&!e.target.closest?.('button,#panel'))e.preventDefault()
},{passive:false})
document.oncontextmenu=e=>e.preventDefault()
onpointerup=onpointercancel=e=>release('p'+e.pointerId,e)
document.onvisibilitychange=()=>{if(document.hidden&&(state==='play'||state==='resume'))pause()}
const R=new T.WebGLRenderer({canvas:$('#gl'),alpha:true,antialias:true,powerPreference:'high-performance'})
R.setSize(phone?540:720,phone?960:1280,false)
const S=new T.Scene(),cam=new T.PerspectiveCamera(43,9/16,.1,65)
const {sin,cos,PI,max,min,floor,abs}=Math, V=(...a)=>new T.Vector3(...a),cl=x=>max(0,min(1,x)),smooth=x=>cl(x)**2*(3-2*cl(x))
const basic=(color,props)=>new T.MeshBasicMaterial({color,...props}),lit=(color,props)=>new T.MeshStandardMaterial({color,roughness:.39,metalness:.33,...props})
function add(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o}
const group=(p,...a)=>add(p,new T.Group(),...a),mesh=(p,geo,mat,...a)=>add(p,new T.Mesh(geo,mat),...a)
function tor(p,r,w,mat,y=0){let m=mesh(p,new T.TorusGeometry(r,w,6,64),mat,0,y);m.rotation.x=PI/2;return m}
const board=group(S),actor=group(S);actor.add(g.scene)
const award=await goldStage(R,actor)
const ambient=new T.HemisphereLight(0xffeedb,0xd6a1d9,1.5)
S.add(ambient)
const key=add(S,new T.DirectionalLight(0xffe8d2,2.7),4,7,5)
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
 ctx.textAlign=align;ctx.fillStyle=c;ctx.font='italic 1000 '+s+'px Arial,Microsoft Yahei';ctx.shadowColor='#11051c'
 if(phone){ctx.fillStyle='#11051cc0';ctx.fillText(v,x+2,y+3);ctx.fillStyle=c}
 ctx.shadowBlur=9;ctx.fillText(v,x,y);ctx.shadowBlur=0
}
function ellipse(x,y,r,col,w=3,sy=.34){
 ctx.beginPath();ctx.ellipse(x,y,r,r*sy,0,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()
}

// Camera-relative coordinates on a continuous helical staircase.
S.fog=new T.Fog(0x401621,10.4,19.6)
const SKY=$('#sky');$('#outer').style.backgroundImage='url('+SKY.src+')'
const FILM=new Image();FILM.src='data:image/webp;base64,FILMDATA'
const backdrop=await concertStage(S,SKY,phone,FILM)
const arc=.84,rise=.63,rad=1.98
const FAR=4.75 // records further round the stairs would sit behind the combo
function loc(q){const a=q*arc-.26;return V(rad*sin(a),rise*q,rad*cos(a))}
const vinyl=basic(0xffffff,{map:texture()}),gold=lit(0xffb438,{metalness:.51,roughness:.22}),edge=basic(0xffce71),hot=basic(0xff5da7)
const base=new T.CylinderGeometry(.683,.655,.095,64),face=new T.CircleGeometry(.681,64),side=lit(0x54222b),hole=basic(0x160d1a)
const dim=basic(0x73453b),rim=basic(0xffedb1),pinkRim=basic(0xff89c3)
// Label and rim of a charge.
const mashMat=[basic(0x12d66c),basic(0x8dffbe)]
let layout=[],pads=[]
const rings=new Map()
function ring(p,r,w,mat,y=0){
 const id=r+'/'+w
 if(!rings.has(id))rings.set(id,new T.TorusGeometry(r,w,6,64))
 const m=mesh(p,rings.get(id),mat,0,y);m.rotation.x=PI/2;return m
}
const label=new T.CircleGeometry(.214,32),spindle=new T.CircleGeometry(.041,16)
function record(n){
 const p=new T.Group(),kind=n.mash?mashMat:null,h=!kind&&(n.len||n.tail)
 mesh(p,base,side,0,-.052)
 mesh(p,face,vinyl).rotation.x=-PI/2
 const band=ring(p,.68,.016,kind?kind[1]:h?pinkRim:edge)
 ring(p,.659,.009,kind?kind[0]:h?hot:gold,-.084)
 mesh(p,label,kind?kind[0]:h?hot:gold,0,.005).rotation.x=-PI/2
 mesh(p,spindle,hole,0,.01).rotation.x=-PI/2
 ring(p,.21,.005,rim,.012)
 return {p,n,band,rim:kind?kind[1]:h?pinkRim:null,scale:1}
}
// The jump that leaves each record. Four whole steps in a row share one
// continuous phrase. Wide gaps turn into long, high leaps.
function choreograph(){
 let wide=0
 for(const [i,a] of layout.entries()){
  const d=layout[i+1]
  if(!d||a.len)continue
  const span=d.b-a.b
  if(span<1.2){
   const clip=[0,1,2,8,0,3,9,10][floor(d.b)%8]
   a.step={clip,lift:clip===0?.87:clip===1?.94:clip===8?.66:.57}
  }else if(span<=2)a.step={clip:wide++%3===1?1:0,lift:span<1.8?1.12:1.24}
  else a.step={clip:0,lift:1.72,hang:true}
 }
 for(let i=0;i+4<layout.length;i++){
  const from=layout[i].b
  if(from<0||from%4||layout[i].phrase)continue
  if([0,1,2,3].every(j=>!layout[i+j].len&&!layout[i+j].tail&&layout[i+j+1].b===from+j+1))
   for(let j=0;j<4;j++)Object.assign(layout[i+j],{phrase:true,step:{clip:14+j,lift:[.43,.82,1.01,.54][j]}})
 }
}
function setStage(){
 for(const {p} of pads)board.remove(p)
 layout=[{b:firstBeat-1,source:-1}]
 notes.forEach((n,source)=>{
  // Shared by the drawing code. The judged fields stay on the note itself.
  const {b,len,mash}=n
  layout.push({b,len,mash,source})
  if(len)layout.push({b:b+len,tail:true,mash,source})
 })
 for(const n of layout)n.s=toSec(n.b)
 moves=[]
 choreograph()
 pads=layout.map((n,i)=>record(n))
}
const padAt=b=>{const i=nodeAt(b);return pads[i].n.b===b?pads[i]:pads[i+1]}
function nodeAt(b){
 let lo=0,hi=max(0,layout.length-2)
 while(lo<hi){const m=lo+hi+1>>1;if(layout[m].b<=b)lo=m;else hi=m-1}
 return lo
}
// Modular bridge: the top, lit edges and grooves all follow the same spline.
function strip(mat,N=96,withUV=false){
 const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array((N+1)*6),3),ix=[]
 for(let i=0;i<2*N;i+=2)ix.push(i,i+1,i+2,i+2,i+1,i+3)
 geo.setAttribute('position',pos);geo.setIndex(ix)
 if(withUV){
  const uv=[]
  for(let i=0;i<=N;i++)uv.push(i/N,0,i/N,1)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 };mat.side=T.DoubleSide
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
const path=(w,offset=0,h=0,profile=null)=>q=>{
 const p=loc(q);p.y+=h+(profile?profile(q):0)
 const r=V(p.x,0,p.z).normalize()
 return [p.clone().addScaledVector(r,offset-w),p.addScaledVector(r,offset+w)]
}
const cable=strip(basic(0xb66a26),192),filament=strip(basic(0xffce60),192)
const deck=basic(0xb22861),pastDeck=basic(0x561c3a),railMat=basic(0xff89c3)
const bridge=strip(deck),pastBridge=strip(pastDeck)
const rails=[strip(railMat),strip(railMat)],bars=[]
// deck, walked deck, rails, walked bars, bars ahead
const bridgeColors={hold:[0xb22861,0x561c3a,0xff89c3,0x75304b,0xffb0c7],mash:[0x0b8f4c,0x0a3d28,0x6dffae,0x14603c,0xc4ffdd]}
// A pair of travelling highlights on the actual curved deck. The local
// radius and angle stay attached to it through the camera turn and flex.
const flow=new T.ShaderMaterial({
 transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 uniforms:{phase:{value:0},level:{value:0},ready:{value:0},thump:{value:0}},
 vertexShader:`
  varying vec2 deck;
  void main(){
   deck=position.xz;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
 fragmentShader:`
  varying vec2 deck;
  uniform float phase,level,ready,thump;
  void main(){
   float q=max(0.,(atan(deck.x,deck.y)+.26)/.84);
   float across=abs(length(deck)-1.98);
   float lane=exp(-36.*abs(across-.41));
   float crest=fract(phase-1.35*q+.28*across);
   float pulse=smoothstep(.64,.98,crest)*(1.-smoothstep(.98,1.,crest));
   float foot=exp(-6.*q)*(1.+thump);
   float wave=exp(-12.*abs(q-.09-.18*thump));
   vec3 tint=mix(vec3(1.,.26,.48),vec3(1.,.74,.15),ready);
   vec3 color=tint*(.23+foot+.48*pulse)+vec3(1.,.89,.59)*(lane*(.45+1.5*pulse)+wave);
   gl_FragColor=vec4(color,level*(1.-smoothstep(.46,.51,across)));
  }`
})
const bridgeLight=strip(flow,48)
const passedBar=basic(0x75304b),aheadBar=basic(0xffb0c7)
for(let i=0;i<32;i++)bars.push(mesh(board,new T.BoxGeometry(.93,.035,.021),aheadBar))
// Sample the actual wrist and toe paths from Ballet. Cache only rig-space
// points, never screen positions, so pause, seek and camera turns are safe.
const trailSteps=phone?16:24,jointFrames=[]
let renderWidth=phone?540:720
const lightFX=goldLight(ctx)
const skull=g.scene.getObjectByName('Head')
const prologue=createOpening({R,ctx,actor,mixer,skull,ear:award.ear,text})
const ribbons=['HandL','HandR','ToeL','ToeR'].map((name,i)=>{
 // One tapered strip per joint. The hot filament and its softer fringe
 // share a draw call, with a longer falloff on the wrists.
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{gain:{value:0},heel:{value:i<2?0:1}},
  vertexShader:`
   varying vec2 along;
   void main(){
    along=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec2 along;
   uniform float gain,heel;
   void main(){
    float t=along.x;
    float y=abs(along.y*2.-1.);
    float core=1.-smoothstep(.035,.19,y);
    // Split the palm stroke into a hot core and two fine gold filaments.
    float lines=(1.-smoothstep(.014,.083,abs(y-.40-.09*sin(t*6.))))*(1.-heel);
    float fringe=(1.-y)*(1.-y);
    float tail=1.-smoothstep(.06,.99,t);
    vec3 gold=mix(vec3(1.,.54,.09),vec3(1.,.83,.46),heel);
    vec3 color=mix(gold,vec3(1.,.98,.84),core*(1.-t));
    float light=(core+.68*lines+.48*fringe)*tail*(1.-heel*.38*t);
    gl_FragColor=vec4(color,gain*light);
   }`
 })
 return {bone:g.scene.getObjectByName(name),mat,draw:strip(mat,trailSteps,true),
  path:Array.from({length:trailSteps+1},()=>V())}
})
function jointsAt(f,inverse){
 if(!jointFrames[f]){
  mixer.setTime(f/60)
  actor.updateMatrixWorld(true)
  jointFrames[f]=ribbons.map(({bone},i)=>
   // The hand origin is the wrist. The skinned fingertips reach 0.166
   // along the bone's local Y; emit just inside the fingertip.
   V(0,i<2?.156:0,0).applyMatrix4(bone.matrixWorld).applyMatrix4(inverse))
 }
 return jointFrames[f]
}
function traceLimbs(b,cycle,sec,m,energy){
 const enabled=b>=firstBeat&&b<lastBeat+.85&&!reducedMotion.matches&&flash>0&&renderWidth>432
 if(!enabled){
  // Without a trail the sparks still need to know where the hands are.
  actor.updateMatrixWorld(true)
  ribbons.forEach(({bone,path,mat,draw},i)=>{
   const p=V(0,i<2?.156:0,0).applyMatrix4(bone.matrixWorld)
   for(const v of path)v.copy(p)
   mat.uniforms.gain.value=0;draw(0,0)
  })
  return
 }
 actor.updateMatrixWorld(true)
 const inverse=actor.matrixWorld.clone().invert()
 const history=.54+.08*energy
 for(let j=0;j<=trailSteps;j++){
  const t=sec-j*history*.46/trailSteps,pose=body(t,cycle),f=pose.pose*60
  const first=jointsAt(floor(f),inverse),last=jointsAt(floor(f)+1,inverse)
  pose.pos.y+=.018+(1-pose.jump)*spring(contactAt(t),t)
  for(let i=0;i<ribbons.length;i++){
   const v=ribbons[i].path[j]
   v.lerpVectors(first[i],last[i],f-floor(f)).multiplyScalar(actor.scale.x).applyQuaternion(actor.quaternion)
   v.add(j?pose.pos:actor.position)
  }
 }
 mixer.setTime(m.pose)
 const eye=cam.getWorldDirection(V()),normal=V()
 const merge=1-cl(ribbons[0].path[0].distanceTo(ribbons[1].path[0])/.37)
 ribbons.forEach(({path,mat,draw},i)=>{
  const length=path[0].distanceTo(path[6])+path[6].distanceTo(path[trailSteps])
  const gain=smooth(length/.69)*smooth((b-firstBeat)/.32)*min(1.4,1.76*flash)
  mat.uniforms.gain.value=gain*(i<2?1.22-.44*merge:.62)
  draw(0,gain>.02?1:0,(q,t)=>{
   const j=Math.round(t*trailSteps),v=path[j]
   const width=(i<2?.110:.056)*(1+.19*energy)*(1-t)**.44
   normal.subVectors(path[min(trailSteps,j+1)],path[max(0,j-1)]).cross(eye).normalize().multiplyScalar(width)
   // Slide older samples down the view ray without changing the projected
   // curve. This lets the face occlude the ribbon as the hands open.
   const point=v.clone().lerp(cam.position,-.13*smooth(t/.23))
   return [point.clone().sub(normal),point.add(normal)]
  })
 })
}
// Side stacks with independent diaphragms pass the camera as the player climbs.
const speakers=group(S),drums3=[],black=lit(0x200d1a),coneMat=lit(0x333042),brass=lit(0x9e4918)
const cab=new T.CylinderGeometry(.93,.89,.36,48),cone=new T.ConeGeometry(.75,.29,40,1,true),cap=new T.SphereGeometry(.28,24,12)
coneMat.side=T.DoubleSide
for(let j=0;j<12;j++){
 const p=group(speakers),d=group(p);d.rotation.x=PI/2
 mesh(d,cab,black);tor(d,.91,.047,brass,.18);tor(d,.86,.012,edge,.215)
 tor(d,.78,.069,black,.18);tor(d,.69,.012,gold,.154)
 const membrane=group(d)
 mesh(membrane,cone,coneMat,0,.13).rotation.x=PI
 mesh(membrane,cap,black,0,.102);tor(membrane,.274,.015,gold,.18)
 drums3.push({p,membrane})
}
const glow=add(S,new T.PointLight(0xffde75,0,4),0,0,0)
const side2=add(S,new T.DirectionalLight(0xffda77,4.8),3,2,-2)
g.scene.traverse(m=>{
 if(m.isMesh&&m.material.isMeshStandardMaterial){
  m.material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
   'outgoingLight += vec3(1.,.51,.16)*pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.)*.83;\n#include <opaque_fragment>')
  }
 }
})
function softShadow(){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=64
 const c=canvas.getContext('2d'),falloff=c.createRadialGradient(32,32,4,32,32,32)
 falloff.addColorStop(0,'#100512')
 falloff.addColorStop(.52,'#100512bb')
 falloff.addColorStop(1,'#10051200')
 c.fillStyle=falloff;c.fillRect(0,0,64,64)
 return new T.CanvasTexture(canvas)
}
const shadow=mesh(S,new T.CircleGeometry(.37,32),basic(0x100512,{transparent:true,opacity:.68}));shadow.rotation.x=-PI/2
shadow.material.map=softShadow()
shadow.scale.set(1.46,1.04,1)
// Depth-tested light moves along the surface of the vinyl. The shoe and
// body naturally occlude the wave, even during a turn or a bridge release.
function makePulse(){
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{phase:{value:0},gain:{value:1},reach:{value:0},release:{value:0},tint:{value:new T.Color()}},
  vertexShader:`
   varying vec2 pt;
   void main(){
    pt=position.xy;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec2 pt;
   uniform float phase, gain, reach, release;
   uniform vec3 tint;
   void main(){
    float r=length(pt);
    // Strike, travelling wave, then a delayed echo on the record rim.
    float t=1.-pow(1.-phase,3.);
    float edge=r-.68;
    float x=edge-reach*t;
    float core=1.-smoothstep(.009,.033+phase*.012,abs(x));
    float rim=exp(-40.*abs(edge));
    float echo=1.-smoothstep(.004,.018,abs(edge-.58*reach*smoothstep(.08,.73,phase)));
    float strike=(1.-smoothstep(.035,.31,phase))*(1.-smoothstep(.14,.61,r));
    float fade=1.-smoothstep(.08,.86,phase);
    float light=fade*(core+.42*exp(-13.*abs(x))+.6*echo)+strike+.78*rim*(1.-phase);
    // Short radial ticks launch on strong hits and turn gold on release.
    float a=atan(pt.y,pt.x);
    float ticks=smoothstep(.88,.99,cos(32.*a));
    float rays=ticks*smoothstep(.01,.06,edge)*(1.-smoothstep(.09,.24,edge));
    rays*=smoothstep(.45,.8,reach)*(1.-smoothstep(.08,.48,phase));
    vec3 shade=mix(tint,vec3(1.,.71,.16),release*smoothstep(.03,.22,phase));
    vec3 color=mix(shade,vec3(1.,.97,.8),min(1.,strike+.78*core+.8*rays));
    gl_FragColor=vec4(color,clamp((light+rays)*gain,0.,1.));
   }`
 })
 const m=mesh(S,new T.PlaneGeometry(3.6,3.6),mat)
 m.rotation.x=-PI/2
 return m
}
const pulseMesh=makePulse()
function lightContact(act,sec){
 const age=act?sec-act.s:Infinity
 pulseMesh.visible=flash>0&&!!act&&age>=0&&age<act.life
 if(!pulseMesh.visible)return
 const pad=padAt(act.beat)
 const u=pulseMesh.material.uniforms
 u.phase.value=age/act.life
 u.gain.value=flash*1.93*act.strength
 u.reach.value=reducedMotion.matches?0:act.release?.94:act.accent?.79:.51
 u.release.value=act.release?1:0
 u.tint.value.set(act.bridge?0xff65aa:0xffbb36)
 pulseMesh.position.copy(pad.p.position)
 pulseMesh.position.y+=.015
 pulseMesh.scale.setScalar(pad.p.scale.x)
}
const shards=add(S,new T.InstancedMesh(new T.OctahedronGeometry(.055),gold,96)),dummy=new T.Object3D()
shards.frustumCulled=false
const dustGeo=new T.BufferGeometry(),coords=new Float32Array(1400*3)
for(let i=0;i<1400;i++)coords.set([4.7*sin(i*78),14*((i*.618)%1)-5,5*cos(i*21)-1],i*3)
dustGeo.setAttribute('position',new T.BufferAttribute(coords,3))
const dust=add(S,new T.Points(dustGeo,new T.PointsMaterial({size:.015,color:0xffef9a,transparent:true,opacity:.78})))
// Lighting follows the arrangement. Each change lands on its first beat.
function lookAt(b){
 const i=sectionAt(max(0,b)),now=sections[i]
 // The climb ends in the neon room, so the drop must leave from there.
 const was=i===5?{look:[0,1,0,0],energy:.92}:sections[i-1]??now
 const t=i?smooth((b-now.b)/(i===5||i===6?.4:.85)):1
 let w=now.look.map((v,j)=>was.look[j]*(1-t)+v*t),energy=was.energy*(1-t)+now.energy*t,dim=1
 if(i===0)dim=.5+.5*smooth(b/26)
 if(i===3)dim=.84
 if(i===4){
  // Forty beats of climbing from the blue room into the neon one.
  const k=smooth((b-118)/36);w=[w[0]*(1-k),k,0,0];energy=.3+.62*k
 }
 // The house goes dark in both rests and comes back on the drop.
 const out=max(smooth((b-30.1)/.5)*(b<32?1:0),smooth((b-160.7)/.6)*(b<164?1:0))
 return {i,w,energy,dim:dim*(1-.84*out),out}
}
// The gold leaf in the air behaves differently in every act: it hangs, falls,
// streaks past, floats up, is caught in the well, or drifts down as confetti.
const airs=[[1,1,.11,0,1],[1.1,1,.2,0,1],[.8,3.4,.5,0,1.05],[1.5,.6,-.16,0,1],[1.1,1.4,.1,.17,.92],[.9,5,1.1,0,1],[1.2,1.6,.35,.03,1.05],[1.9,.8,.22,.01,1]]
function airAt(b){
 // Integrate speeds from act to act, so nothing jumps when they change.
 const i=sectionAt(max(0,b)),t=smooth((b-sections[i].b)/2),now=airs[i],was=airs[max(0,i-1)],mix=j=>was[j]*(1-t)+now[j]*t
 let fall=0,spin=0
 for(let j=0;j<=i;j++){
  const end=j===i?b:sections[j+1].b,span=end-sections[j].b
  fall+=airs[j][2]*span;spin+=airs[j][3]*span
 }
 return {size:mix(0),long:mix(1),wide:mix(4),fall,spin}
}
function environment(b,cycle,power,now,energy,L){
 const alt=cycle*rise,dark=1-L.dim
 const lamp=.3+.7*L.dim
 ambient.intensity=1.5*lamp;key.intensity=2.7*lamp;side2.intensity=4.8*(.5+.5*L.dim)
 for(let [i,{p,membrane}] of drums3.entries()){
  let col=i%2?1:-1,phase=cycle*.26+(col===1?1.2:0)
  let z=-2.55+1.87*cos(phase)
  p.position.set(col*(3.28+.53*sin(phase)),((floor(i/2)*2.36+44000*14.16-alt+col*.76)%14.16)-4.2,z)
  p.rotation.y=-col*(.54+.21*cos(phase));p.rotation.x=.03*sin(now)
  p.visible=p.position.y<8.4
  const beat=floor(b),thump=beat>=0&&beat<=lastBeatIndex?weight(beat)*Math.exp(-9*(b-beat)):0
  membrane.position.y=.05+.14*power+(.074+energy*.14)*(1-.7*dark)*thump
 }
 const air=airAt(b)
 dust.rotation.y=-.15*cycle+now*.035;dust.position.y=-2*sin(cycle*.26)
 for(let i=0;i<96;i++){
  let a=i*74.31+cycle*.09+.06*now+air.spin,r=(3.2+sin(i*.38))*air.wide
  dummy.position.set(r*sin(a),((i*3.751+6000-alt-air.fall)%12)-3,r*cos(a))
  dummy.scale.set(.34*air.size,(i%7?1:2.2)*air.size*air.long,.65*air.size)
  dummy.scale.multiplyScalar(1-smooth((dummy.position.z-1.1)/.9))
  dummy.rotation.set(i+now,i*.3+now*1.21,i*.91)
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
// Trace the projected vinyl rim, shared by the cue, label and impact mask.
function discPath(p,radius){
 let bottom=0
 for(let i=0;i<=56;i++){
  const a=i*TAU/56,[x,y]=screen(V(p.x+cos(a)*radius,p.y+.012,p.z+sin(a)*radius))
  if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)
  bottom=max(bottom,y)
 }
 ctx.closePath()
 return bottom
}
function impact(s,cycle){
 for(let p of bursts){
 const age=s-p.at;if(age<0||age>=p.life)continue
 const v=padPos(p.beat,cycle,s)
 const [x,y]=screen(v),big=p.accent,k=age/p.life,h=Math.sqrt(k),amp=Math.min(1,p.life/.27)*(p.release?1.38:big?1.2:1)*(p.perfect?1:.78)*(.54+.77*flash)
 const c=p.bridge?'#ff88ba':'#ffda36'
 ctx.save();ctx.globalAlpha=(1-k)**1.65
  // One white frame on the record itself, then the shock ring.
 if(age<.09&&flash>0){
  ctx.save();ctx.globalAlpha=min(.8,1.15*flash)*(1-age/.09)
  ctx.beginPath();discPath(v,.70*padAt(p.beat).p.scale.x);ctx.fillStyle=white;ctx.fill();ctx.restore()
 }
 ellipse(x,y,64+(p.release?190:big?165:125)*h*amp,k<.35?white:c,(big?15:11)*(1-k)+1,.46)
 if(p.release&&age<.2&&flash>0&&!reducedMotion.matches){
  // Streaks shoot up with the dancer.
  const t=age/.2
  ctx.save();ctx.globalAlpha=min(1,1.4*flash)*(1-t)**1.4;ctx.fillStyle=lime
  for(let j=0;j<7;j++){
   const sx=x+(j-3)*34,top=y-60-(330+70*sin(j*2.4))*(1-(1-t)**3),len=(150+30*(j%3))*(1-t)
   ctx.beginPath();ctx.moveTo(sx-4,top+len);ctx.lineTo(sx,top);ctx.lineTo(sx+4,top+len);ctx.fill()
  }
  ctx.restore()
 }
 // A delayed fan of sharp glints erupts at the rim. Keep its centre
 // open for the shoe, and use the actual radius on half-beat records.
 const size=padAt(p.beat).p.scale.x
 if(!reducedMotion.matches&&flash>0){
  const t=cl((k-.025)/.88),rush=1-(1-t)**3
  const count=p.release?26:big?20:12
  ctx.save();ctx.globalAlpha*=min(1,t*14)*flash*1.7
  ctx.shadowBlur=7;ctx.shadowColor=c
  for(let j=0;j<count;j++){
   const a=j*2.4,r=size*(.56+(.38+.14*(j%5))*rush*amp)
   if(abs(cos(a))<.36)continue
   const [sx,sy]=screen(V(v.x+cos(a)*r,v.y+.04+4*t*(1-t)*(.14+.1*(j%4))*amp,v.z+sin(a)*r))
   const w=(j%3?13:34)*(1-t)*size
   ctx.save();ctx.translate(sx,sy);ctx.rotate(Math.atan2(sy-y,sx-x))
   ctx.fillStyle=j%3?(p.release?lime:c):white
   ctx.beginPath();ctx.moveTo(-w,0);ctx.lineTo(0,-3);ctx.lineTo(w*.52,0);ctx.lineTo(0,3);ctx.fill()
   ctx.restore()
  }
  ctx.restore()
 }

 ctx.restore()
 }
}


// Poses describe the travel between contacts. Their first quarter accepts
// weight. Rush through it, so the legs push while the body is leaving.
const takeoff=u=>u<.09?.22*u/.09:.22+.78*(u-.09)/.91
// ---- The body ----
// The song moves the stage. The finger moves the dancer. He leaps, hangs over
// the next record, and stays up there until it is pressed. Then he drops in
// three frames, gives for two, and is off again. If the press never comes he
// flies on to the following record without touching this one. Bridges are the
// exception: he lands on a frenzy and leaves every bridge by himself.
// One curve carries the whole flight: the knees give, he pushes off, slows into
// the top, then glides a little lower until the finger calls him down. Height,
// path and pose all start and end their phases without a step in speed.
const dropSec=.045
let moves=[]
function land(beat,s){
 const from=phaseAt(s),i=layout.findIndex(n=>n.b===beat)
 // A snapshot of a snapshot is only needed while that landing is under way.
 if(from.hit?s-from.t>dropSec:s-from.t>.25)from.from=null
 const height=body(s,toBeat(s)).height||0
 // At the very end of a bridge he may have left already.
 moves.push(from.i===i&&from.hit?{i,t:from.t,hit:true,from:null}:{i,t:s,hit:true,from});if(moves.length>12)moves.shift()
 return height
}
// Which record he last left, when, and whether he touched it.
function phaseAt(sec){
 const r=moves.findLast(m=>m.t<=sec)
 let i=r?r.i:0,t=r?r.t:layout[0].s,hit=true,from=r?r.from:null,air=i
 for(let d;(d=layout[i+1]);){
  const auto=d.tail||d.mash,limit=auto?d.s:d.s+windowSec
  if(auto?sec<limit-epsilon:sec<=limit+epsilon)break
  // Past a missed record he keeps the shape he already holds in the air.
  from=auto?null:{i,t,hit,from:hit?null:from,air,sec:limit}
  i++;t=limit;hit=!!auto;if(hit)air=i
 }
 return {i,t,hit,from,air,sec}
}
function leapOf(i){
 const a=layout[i],launch=notes[a.source],run=launch?.streak||0
 let {clip,lift,hang}=a.step
 lift=max(1.05,1.35*lift)*(1+.12*min(1,run/8))
 // Letting go of a bridge is a slingshot.
 if(a.tail&&launch?.grade)lift*=launch.mash?1.12+.035*min(10,launch.hits):1.14
 if(clip===10&&run>=3)clip=11
 // Stay clear of the banner that announces a frenzy.
 return {clip,hang,lift:min(lift,layout[i+1]?.mash?1.35:hang?2.5:2.1)}
}
// Runs on past 1 without a jolt and comes to rest soon after.
const coast=u=>u<=1?u:1+.15*(1-Math.exp((1-u)/.15))
// A push-off: no speed at the ground, none at the top.
const push=x=>1-(1-cl(x)**1.45)**2.7
function body(sec,cycle){
 const last=layout.at(-1)
 if(sec<layout[0].s){const b=toBeat(sec);return {pos:loc(firstBeat-1-cycle),pose:5+smooth((b-firstBeat+5.8)/4.8),jump:0,height:0,beat:b,angle:.08}}
 return settle(phaseAt(sec),cycle)
}
function settle(q,cycle){
 const {i,t,hit,from,air,sec}=q,a=layout[i],d=layout[i+1],launch=notes[a.source]
 const age=sec-t,drop=hit&&from?dropSec:0,go=t+drop
 // Where a missed record left him. It has faded out before the next one.
 const h0=!hit&&from&&age<.25?settle({...from,from:null},cycle).height||0:0
 let m
 if(!d){
  // Curtain: one last leap, and he keeps rising.
  const e=max(0,sec-go)/.46,pos=loc(a.b-cycle)
  if(practice>=0)m={pos,pose:1+.18*sin(PI*cl(e/.9)),jump:0,height:0}
  else{
   const k=cl(e/1.75),curtain=combo===notes.length&&!strays
   pos.y+=2.45*smooth((k-.22)/.78);pos.x+=.62*smooth((k-.15)/.7)
   m={pos,pose:(curtain?13:6)+min(.75,k),jump:smooth(k),height:0}
  }
  m.beat=a.b+e
 }else if(a.len){
  // Long bridges repeat a two-beat turn. The final sample stays on its end pose.
  const start=t+drop,u=cl((sec-start)/max(.05,d.s-start)),turns=a.mash?a.len:max(1,a.len/2),v=u*turns
  m={pos:loc(a.b+a.len*u-cycle),pose:(launch?.double?12:4)+(u<1?v%1:1),jump:0,height:0,beat:a.b+a.len*u}
  // A bridge that was not caught still takes his weight, but softly.
  if(!hit){m.height=h0*(1-smooth(age/.22));m.pos.y+=m.height}
 }else{
  const {lift,hang}=leapOf(i),clip=leapOf(air).clip,length=max(.05,d.s-go),u=max(0,sec-go)/length,ue=coast(u)
  // Up within a third of a second, then a slow glide that is still under way
  // when the beat arrives.
  const top=min(.58,.31/length),rise=push(u/top),glide=1-.2*(max(0,ue-top)/(1-top))**2
  let height=lift*glide*(hit?rise:1)
  if(!hit)height=h0+(height-h0)*smooth(age/.25)
  // Nobody presses for a frenzy, so he comes down for it on his own.
  if(d.mash)height*=1-cl((u-.68)/.32)**2
  // Ahead of the record he left, and back in step with the next one. Past its
  // beat he simply rides along with it.
  const q0=a.b-toBeat(go),span=d.b-toBeat(go),x=min(1,u),lead=hit?min(.95*span,1.9):-span
  const along=u>=1?d.b-toBeat(sec):q0*(1+2*x)*(1-x)**2+lead*x*(1-x)**2+span*x*x*(1-x)
  const pos=loc(along+toBeat(sec)-cycle),foot=pos.clone(),jump=cl(height/1.5)
  pos.y+=height;pos.x+=.075*jump
  // The legs open with the push and only gather once he drops.
  const airborne=leapOf(air).hang,shape=air===i?.5*rise+(hang?.04*sin(PI*x):.12*ue*ue):airborne?.5:.5+.12*1.15**2
  m={pos,foot,pose:clip+shape,jump,height,beat:a.b+(d.b-a.b)*x}
 }
 if(drop&&age<drop){
  // From wherever he was, straight down onto the record under the finger.
  const k=max(0,age/drop),w=settle(from,cycle),pad=loc(a.b-cycle),height=(w.height||0)*(1-k**1.25)
  const ground=w.pos.clone();ground.y-=w.height||0
  m.pos=ground.lerp(pad,k);m.foot=m.pos.clone();m.pos.y+=height
  m.height=height;m.jump=w.jump*(1-k);m.beat=w.beat+(a.b-w.beat)*k
  const clip=floor(min(w.pose,19.999))
  m.pose=w.height>.15?w.pose+(clip+.97-w.pose)*k:w.pose
 }
 m.angle=.08
 return m
}
function spring(event,sec){
 if(!event)return 0
 const age=sec-event.at
 if(age<0||age>=.185)return 0
 // A trampoline: down for a frame, then it throws.
 const press=1-smooth((age-.012)/.045)
 const rebound=sin(PI*cl((age-.045)/.12))
 return event.strength*((event.release?.17:.12)*rebound-.22*press)
}
function padPos(b,cycle,sec){
 const p=loc(b-cycle)
 p.y+=spring(bursts.findLast(e=>e.beat===b),sec)
 return p
}
// A separate portrait camera keeps poses grounded on the flat record.
function portrait(end,ms){
 const t=reducedMotion.matches||end?0:ms*.001
 const split=end&&best===notes.length&&!strays
 mixer.setTime(split?16.58:end&&accuracy()<.65?17.55:15.12)
 award.portrait(end,split,t,end&&accuracy()<.65)
 ctx.clearRect(0,0,720,1280)
 lightFX.reset()
 if(flash>0)lightFX.poster(t,flash,end)
}
let shown=0
function frame(sec,ms,previewAge){
 shown=sec
 const menu=state==='menu',end=state==='end',now=menu?ms/1000:sec
 if(opening&&sec<0&&!menu&&!end){lightFX.reset();prologue.draw(sec+openingLength,flash,reducedMotion.matches);return}
 prologue.release()
 if(menu||end){portrait(end,ms);return}
 if(actor.parent!==S)S.add(actor)
 const b=toBeat(sec)
 // The stage and the camera run on song time and never stop or lurch.
 const cycle=min(lastBeat,max(firstBeat-1,b))
 const act=contactAt(sec),age=act?sec-act.s:100,hold=!!holding
 const hit=act?cl(1-age/min(.205,act.life)):0,pain=cl(1-(sec-fxAt)/.29)
 const power=hit**2*flash*(act?.strength||0)*1.45
 const mash=charging(sec),load=mash?min(1,mash.hits/mash.need):0
 const charge=hold?cl((sec-holding.s)/(holding.end-holding.s)):load
 // Keep a successful early release lit until the scheduled tail hit.
 const sustainNote=holding||notes.find(n=>n.len&&n.grade&&sec>=n.s&&sec<n.end)
 const sliding=!!sustainNote&&sec>=sustainNote.s&&sec<sustainNote.end
 const inner=sliding?floor(b-sustainNote.b):0
 const midAge=inner>0&&inner<sustainNote.len?sec-toSec(sustainNote.b+inner):-1
 const mid=midAge>=0?Math.exp(-16*midAge):0
 const still=reducedMotion.matches||!flash
 const L=lookAt(b),phase=L.i
 // Darken the count-in as well, and light the house on the first beat.
 L.dim*=1-.55*smooth((firstBeat-b)*1.25)
 const elapsed=b<firstBeat?Infinity:sec-toSec(sections[phase].b)
 const [blue,neon,sun,day]=L.w
 const energy=min(1,L.energy+(combo>=tiers[1]?.12:0))
 S.fog.color.set(0x401621).lerp(new T.Color(0x151d45),blue).lerp(new T.Color(0x681351),neon).lerp(new T.Color(0xa44420),sun).lerp(new T.Color(0xc98a5a),day).multiplyScalar(.25+.75*L.dim)
 brass.color.set(0x9e4918).lerp(new T.Color(0x478ce4),blue).lerp(new T.Color(0xe23284),neon).lerp(new T.Color(0xffbe44),sun+day)
 const m=body(sec,cycle),landing=loc(0)
 environment(b,cycle,power,now,energy,L)
 backdrop.update(b,cycle,still?0:flash*(.35+.65*energy),charge,act?.release?age:-1,L,still)
 // Aim through the landing area. Keep impact zoom small, particularly
 // for the two adjacent half-beats, so the next disc stays in view.
 const follow=reducedMotion.matches?0:m.jump*(L.out?1.5:.6)
 const kick=haptics&&!reducedMotion.matches?power+.23*mid:0
 // One short counterstroke on the rebound, independent of frame rate.
 const rebound=kick&&age<.15?sin(TAU*age/.096)*Math.exp(-19*age)*kick:0
 // Ease toward the outside of the turn and keep the next disc to the
 // right. Never rotate the camera with the dancer's pirouette.
 const drift=reducedMotion.matches?0:sin(.5*cycle-.4)
 const sway=.32*drift
 cam.position.set(sway,5+.17*sin(cycle*.37)+.13*follow,9.82+.14*sin(.54*cycle)-kick*.2)
 const aim=V(.115+.045*follow+.085*drift,1.65+.07*follow,0)
 const yaw=still?0:-.34*blue-.12*neon-.41*sun-.2*day
 if(!still){
  cam.position.y+=.72*blue-.38*neon+.26*sun+.5*day
  cam.position.z+=.61*blue-.26*neon+.36*sun+.5*day+.7*L.out
 }
 if(yaw){
  // Pivot around the supporting foot so the bridge turns into depth.
  cam.position.z-=.52*yaw
  const axis=V(0,1,0)
  for(const v of [cam.position,aim])v.sub(landing).applyAxisAngle(axis,yaw).add(landing)
 }
 if(speakers.rotation.y!==yaw){
  speakers.rotation.y=yaw
  speakers.position.copy(landing).sub(landing.clone().applyQuaternion(speakers.quaternion))
 }
 cam.lookAt(aim)
 cam.rotateZ(.009*drift+kick*.012)
 cam.setViewOffset(720,1280,57*yaw,61+kick*4+rebound*7,720,1280);cam.updateMatrixWorld()
 // Small sideways check on a miss. Ease back before the next contact.
 const slip=cl((sec-missAt)/.205)
 const wobble=reducedMotion.matches?0:sin(TAU*slip)*(1-slip)**2
 actor.position.copy(m.pos)
 actor.position.y+=.018+(1-m.jump)*spring(act,sec)
 actor.rotation.set(0,m.angle+yaw-.19*wobble,.23*wobble)
 actor.scale.setScalar(1.11)
 // Knees give for a frame, then the body stretches into the leap. This happens
 // on every contact, however early or late the press was.
 const since=act?sec-act.at:9
 if(since<0&&act.height>.15&&!reducedMotion.matches)actor.scale.y*=1+.13*smooth(1+since/dropSec)
 if(since>=0&&since<.4&&!reducedMotion.matches){
  const squash=(act.release?.24:.25)*act.strength*Math.exp(-15*since)*cos(since*27)
  actor.scale.y*=1-squash;actor.scale.x*=1+.55*squash;actor.scale.z*=1+.55*squash
 }
 // Thrown down from the opening onto the first record.
 const landed=opening?sec-landAt:9
 if(landed<0)actor.position.y+=8.5*(1-cl(sec/landAt)**2)
 else if(landed<.5)actor.scale.y*=1-.30*Math.exp(-9*landed)*cos(landed*30)
 mixer.setTime(m.pose)
 shadow.position.copy(m.foot||m.pos);shadow.position.y+=.024;shadow.visible=true;shadow.material.opacity=.65*(1-m.jump)
 shadow.position.y+=act?spring(act,sec):0
 glow.position.copy(landing);glow.position.y+=.59;glow.position.z+=.58;glow.color.set(hold?pink:0xffc154)
 if(mash)glow.color.set(0xc9ffe0)
 glow.intensity=hold&&sec>=holding.s||mash?3.5+charge*6:hit*14*flash+energy*1.5+7*L.out
 let start=max(firstBeat-1-cycle,-1.6),until=min(lastBeat-cycle,FAR)
 const bridgeNote=layout.find(n=>n.len&&n.b+n.len>=cycle-.6&&n.b<cycle+FAR-.5)
 const left=bridgeNote?bridgeNote.b-cycle:0,right=bridgeNote?min(FAR,left+bridgeNote.len):0
 const wireY=-.28
 // Route the cable below both the levelled vinyl and its spring travel.
 const compression=min(0,spring(act,sec))
 const flex=q=>{
  let y=act?compression*(1-smooth(abs(q-act.beat+cycle)/.67)):0
  return y
 }
 cable(start,until,path(.042,0,wireY,flex));filament(start,until,path(.014,.01,wireY+.021,flex))
 // Move the visual cue forward even if a late tap can still be accepted.
 let guideIndex=cursor
 if(!hold&&!mash)while(notes[guideIndex]&&sec>notes[guideIndex].s+(notes[guideIndex].len?windowSec:.075))guideIndex++
 const next=notes[guideIndex],upcoming=notes[guideIndex+1]
 const busy=hold||!!mash
 const target=next&&(busy?next.b+next.len:next.b)
 const preview=upcoming&&upcoming.b-b<1.65?upcoming.b:null
 // The untraversed section carries the bright rails. Leave a muted
 // ribbon behind the feet and a short moving highlight on the next stripe.
 // Seat both ends just below the vinyl and flex the deck on contact.
 const profile=null
 const front=max(0,left)
 if(bridgeNote){
  const set=bridgeColors[bridgeNote.mash?'mash':'hold']
  ;[deck,pastDeck,railMat,passedBar,aheadBar].forEach((m,i)=>m.color.set(set[i]))
 }
 pastBridge(left,min(0,right),path(.52,0,-.047,profile))
 bridge(front,right,path(.52,0,-.047,profile))
 rails[0](front,right,path(.027,-.52,0,profile));rails[1](front,right,path(.027,.52,0,profile))
 flow.uniforms.phase.value=reducedMotion.matches?0:2*(b-floor(b))
 flow.uniforms.level.value=sliding?flash*(.88+.32*mid):mash&&b>=mash.b?flash*(.3+.7*load):0
 flow.uniforms.thump.value=reducedMotion.matches?0:mid
 flow.uniforms.ready.value=mash?1:sliding&&canRelease(sustainNote,sec)?1:0
 bridgeLight(front,sliding||mash?right:front,path(.51,0,-.034,profile))
 bars.forEach((o,i)=>{
  const count=bridgeNote?max(12,8*bridgeNote.len):0
  o.visible=i<count
  if(!o.visible)return
  let q=left+(i+.5)*bridgeNote.len/count;o.visible=q<right;o.position.copy(loc(q));o.position.y-=.023;o.rotation.y=arc*q-.26-PI/2
  o.material=q<0?passedBar:q<.26&&hold?rim:aheadBar
 })
 for(let {p,n,band,rim:own,scale} of pads){
  const d=n.b-cycle,near=d>=-1.55&&d<FAR
  // Only the records on this turn of the stairs stay in the scene graph.
  if(near!==!!p.parent){if(near)board.add(p);else board.remove(p)}
  if(!near)continue
  p.position.copy(padPos(n.b,cycle,sec))
  let pulse=act?.beat===n.b?hit*act.strength:0
  const size=scale*(1-.040*max(0,d))*smooth((FAR-d)*1.05)*smooth((d+1.55)*1.9)
  p.scale.set(size*(1+.126*pulse),size,size*(1+.126*pulse))
  band.material=own?own:d<-.24||n.b<target&&b>=n.b+.11?dim:n.b===next?.b||n.b===preview?rim:edge
  p.rotation.y=-.93*d+now*(1.4+2*pulse)
 }
 traceLimbs(b,cycle,sec,m,energy)
 lightContact(act,sec)
 backdrop.prepare(R)
 R.render(S,cam)
 ctx.clearRect(0,0,720,1280)
 if(power>.001){
  let g=ctx.createRadialGradient(360,715,250,360,715,772);g.addColorStop(0,'#ffdf4200');g.addColorStop(1,'#ffba30');ctx.globalAlpha=power*.32;ctx.fillStyle=g;ctx.fillRect(0,0,720,1280);ctx.globalAlpha=1
 }
 if(pain){ctx.fillStyle='rgba(255,25,50,'+.21*pain*flash+')';ctx.fillRect(0,0,720,1280)}
 // Keep the upcoming vinyl legible through the previous impact,
 // especially when adjacent half-beats overlap.
 const pad=next&&padAt(target)
 if(!still&&b>=firstBeat&&b<lastBeat+.85){
  const face=screen(V(0,.08,0).applyMatrix4(skull.matrixWorld))
  const cue=pad&&target-b<1.7?screen(pad.p.position):null
  lightFX.play({sec,b,face,cue,energy,flash,hit,charge,elapsed,
   hands:ribbons.slice(0,2).map(({path,mat})=>({
    points:path.map(screen),gain:mat.uniforms.gain.value
   }))})
 }else lightFX.reset()
 ctx.save()
 if(pad&&age<.35&&target-b<1.6){
  ctx.beginPath();ctx.rect(0,0,720,1280)
  discPath(pad.p.position,.68*pad.p.scale.x)
  ctx.clip('evenodd')
 }
 if(act&&act.height>.3&&!still&&sec-act.s<.2){
  // A bolt of light from where he hung down to the record.
  const k=(sec-act.s)/.2,foot=loc(act.beat-cycle),[x0,y0]=screen(foot),[,top]=screen(V(foot.x,foot.y+act.height+1.1,foot.z)),w=(62+34*act.strength)*(1-k)
  const g=ctx.createLinearGradient(0,top,0,y0);g.addColorStop(0,'#ffd45a00');g.addColorStop(.6,'#ffd45a90');g.addColorStop(1,'#fffbe6')
  ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=min(1,.35+flash)*(1-k)**1.3;ctx.fillStyle=g
  ctx.beginPath();ctx.moveTo(x0-w*.35,top);ctx.lineTo(x0+w*.35,top);ctx.lineTo(x0+w,y0);ctx.lineTo(x0-w,y0);ctx.fill();ctx.restore()
 }
 impact(sec,cycle);drawTouches(sec)
 ctx.restore()
 // Keep the release cue at the supporting foot. Use the same threshold
 // as input handling so a displayed release is always accepted.
 if(sliding){
  const [x,y]=screen(landing)
  const ready=canRelease(sustainNote,sec)
  if(mid>.01&&!reducedMotion.matches){
   ctx.save();ctx.globalAlpha=mid*flash
   ellipse(x,y,84+94*(1-mid),white,6,.42)
   drawGlow(x,y,155,pink,.65,.4);ctx.restore()
  }
  // Segments light up at the actual release threshold. Keep the target
  // ring continuous so the closing distance stays easy to judge.
  const tail=padAt(sustainNote.b+sustainNote.len).p
  ctx.save();ctx.globalAlpha=ready?.94:.63
  ctx.lineWidth=ready?7:5;ctx.strokeStyle=ready?lime:pink
  ctx.setLineDash([16,11]);ctx.beginPath()
  discPath(tail.position,.58*tail.scale.x);ctx.stroke()
  ctx.restore()
 }
 if(hold&&sec>=holding.s){
  const [x,y]=screen(landing),ready=canRelease(holding,sec)
  const progress=cl((sec-holding.s)/(holding.end-releaseWindow-holding.s))
  const radius=106
  ctx.save()
  drawGlow(x,y,126,ready?'#ffd594':'#ff3680',.43,.37)
  ctx.lineCap='round'
  for(const [fraction,col,width] of [[1,'#381026',12],[progress,ready?lime:pink,8]]){
   ctx.beginPath()
   ctx.ellipse(x,y,radius,48,0,PI,PI*(1-fraction),true)
   ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke()
  }
  text(ready?'松手':'按住',x,y+91,ready?34:29,ready?lime:white)
  ctx.restore()
 }
 // Project the same radius as the actual vinyl. No independent HUD timing lane.
 if(next){
  const d=target-b,p=pad.p.position
  const [x,y]=screen(p),r=Math.abs(screen(p.clone().add(V(.68*pad.scale,0,0)))[0]-x)
  const c=next.mash?acid:next.len?pink:lime
  if(d<1.42||busy){
   const k=cl(d/(busy?next.len:1))
   const mul=1+k*(busy?.56:.84)
   ctx.save();ctx.globalAlpha=busy?1:cl((1.42-d)*5)*(d<.65?1:.60+.40*smooth(age/.09))
   ctx.shadowColor=c;ctx.shadowBlur=14
   const radius=.68*pad.p.scale.x
   ctx.beginPath();discPath(p,radius);ctx.strokeStyle=c;ctx.lineWidth=6;ctx.stroke()
   ctx.beginPath()
   const bottom=discPath(p,radius*mul)
   ctx.strokeStyle='#24121b';ctx.lineWidth=10;ctx.stroke()
   ctx.strokeStyle=white;ctx.lineWidth=5;ctx.stroke()
   if(!busy&&Math.abs(next.s-sec)<=windowSec)drawGlow(x,y,r*1.3,c,.58,.43)
   ctx.restore()
   if(next.mash);
   else if(next.len&&!hold)text(next.len===1?'短桥':next.len>2?'超长桥':'长桥',x,bottom+30,28,white)

   if(!busy&&d>0){
    ctx.fillStyle=white;ctx.beginPath();ctx.moveTo(x-11,y-29);ctx.lineTo(x+11,y-29);ctx.lineTo(x,y-14);ctx.fill()
   }
  }
 }
 const soon=!busy&&next?.mash&&next.b>b?next.b-b:9
 if(mash||soon<2.6){
  // The whole frame turns green before the hand has to move.
  const beat=still?0:(1-(b-floor(b)))**2,k=mash?1:cl((2.6-soon)*2)
  ctx.save();ctx.strokeStyle=acid
  for(const [w,a] of [[64,.13],[34,.24],[12,.75]]){ctx.globalAlpha=k*a*(.55+.45*beat);ctx.lineWidth=w;ctx.strokeRect(0,0,720,1280)}
  ctx.restore()
 }
 if(mash){
  // Every tap throws a ring and rays from the dancer. The count is the hero.
  const load=min(1,mash.hits/mash.need),pop=still?0:Math.exp(-13*max(0,sec-mashAt)),tint=mash.hits>=12?'#ffffff':mash.hits>=8?'#eaff5c':mash.hits>=mash.need?'#b4ff4a':acid
  const [x,y]=screen(V(0,1,0).applyMatrix4(actor.matrixWorld))
  ctx.save();ctx.globalCompositeOperation='lighter';drawGlow(x,y,170+min(12,mash.hits)*14+60*pop,tint,.16+.3*pop,1)
  if(!still)for(const at of mashHits){
   const k=(sec-at)/.32;if(!(k>=0&&k<1))continue
   const reach=90+260*(1-(1-k)**3)
   ctx.globalAlpha=(1-k)**1.4;ctx.strokeStyle=tint;ctx.lineWidth=13*(1-k)+2
   ctx.beginPath();ctx.arc(x,y,reach,0,TAU);ctx.stroke()
   ctx.lineWidth=7*(1-k)+1;ctx.beginPath()
   for(let j=0;j<10;j++){const a=j*TAU/10+at*7,c=cos(a),d=sin(a);ctx.moveTo(x+c*reach*.72,y+d*reach*.72);ctx.lineTo(x+c*reach*1.25,y+d*reach*1.25)}
   ctx.stroke()
  }
  ctx.restore()
  if(mash.hits){
   ctx.save();ctx.translate(560,600);ctx.rotate(-.1);const size=124+min(12,mash.hits)*5+54*pop
   ctx.font='italic 1000 '+size+'px Arial,sans-serif';ctx.textAlign='center';ctx.lineJoin='round';ctx.lineWidth=20;ctx.strokeStyle='#1b0716';ctx.strokeText(mash.hits,0,0);ctx.fillStyle=tint;ctx.fillText(mash.hits,0,0)
   ctx.restore();text(load>=1?'连击':'再来 '+(mash.need-mash.hits)+' 下',560,652,30,white)
  }
 }
 if(boom&&sec>=boom.s&&sec-boom.s<1){
  const [x,y]=screen(V(0,1,0).applyMatrix4(actor.matrixWorld))
  blast(ctx,min(520,max(200,x)),min(640,max(380,y)),sec-boom.s,boom.count,boom.full,still?0:flash)
 }
 const accent=blue>.5?'#75deff':neon>.5?'#ff79c3':lime
 const wash=ctx.createLinearGradient(0,0,0,192)
 wash.addColorStop(0,'#0a0415f0');wash.addColorStop(1,'#0a041500')
 ctx.fillStyle=wash;ctx.fillRect(0,0,720,192)
 ctx.fillStyle='#ffffff3a';ctx.fillRect(33,110,654,5);ctx.fillStyle=accent;ctx.fillRect(33,110,654*cl((sec-startAt)/(limit-startAt)),5)
 text(sections[phase].name,33,61,34,white,'left')
 text('ACT  0'+(phase+1),35,92,21,accent,'left')
 text(points(score),588,77,49+hit*4,white,'right')
 {
  const reached=tiers.filter(k=>combo>=k).length
  const n=reached&&notes[cursor-1-(combo-tiers[reached-1])]
  const age=n?sec-max(n.at,n.end):1
  award.medal(ctx,age<0?reached-1:reached,age,reducedMotion.matches?0:flash)
 }
 if(combo&&b<lastBeatIndex+.35){
  const scrim=ctx.createRadialGradient(89,338,6,89,338,97)
  scrim.addColorStop(0,'#130b20c4');scrim.addColorStop(1,'#130b2000')
  ctx.fillStyle=scrim;ctx.fillRect(0,240,190,200)
  if(energy)drawGlow(89,350,100,lime,energy*(.25+hit*.3))
  text(combo,89,355,76+hit*13,lime);text('COMBO',89,387,22)
  if(combo>=tiers[0]){
   for(let i=0;i<3;i++){
    const x=67+i*22
    ctx.fillStyle=combo>=tiers[i]?lime:'#ffffff4d'
    ctx.beginPath();ctx.moveTo(x,397);ctx.lineTo(x+7,405);ctx.lineTo(x,413);ctx.lineTo(x-7,405);ctx.fill()
   }
  }
 }
 if(!still)actEffect(ctx,phase,elapsed,flash)
 sectionCard(phase,elapsed,still)
 if(opening&&sec<1.4){
  // Lightning drops the dancer onto the first record.
  const age=sec-landAt,[x,y]=screen(V(landing.x,landing.y+.1,landing.z))
  if(age>-.08&&!still)for(const k of [0,1])prologue.bolt(x+(k?170:-60),-30,x,y,3+k*17+floor(age*24),Math.exp(-6*max(0,age))*(k?.7:1.3),8)
  if(age>=0&&flash){ctx.globalAlpha=.6*flash*Math.exp(-11*age);ctx.fillStyle='#fff3cf';ctx.fillRect(0,0,720,1280);ctx.globalAlpha=1}
 }
 if(b<firstBeat-.08&&cursor===0){
  let count=Math.ceil(firstBeat-b)
  text(count>3?'准备':count,360,460,count>3?52:92,lime)
  text('白圈收至碟边时点按',360,1160,31)
 }else if(!busy&&sec-stamp<.42){
  let k=cl((sec-stamp)/.42)
  ctx.save();ctx.globalAlpha=cl((1-k)*2)
  const labelY=1119-43*k
  text(msg,190,labelY,46+18*hit,!combo?'#ff7974':day>.5?white:lime);if(sub&&sub!=='正中')text(sub,190,labelY+40,27);ctx.restore()
 }
 if(mash||soon<2.6){
  // Announced two beats ahead, right above the dancer where the eyes already
  // are, and once more on the record that starts it.
  const beat=still?0:(1-(b-floor(b)))**2,left=mash?cl((mash.end-sec)/(mash.end-mash.s)):cl(soon/2)
  const enter=mash||still?1:1-(1-cl((2.6-soon)*2.6))**3,k=mash?1+.07*beat:1+.05*beat
  ctx.save();ctx.translate(360-760*(1-enter),228);ctx.rotate(-.045);ctx.transform(1,0,-.16,1,0,0);ctx.scale(k,k)
  ctx.fillStyle='#1b0716';ctx.fillRect(-322,-66,644,142);ctx.fillStyle=mash?'#00c765':'#b9ffd8';ctx.fillRect(-312,-56,624,122)
  ctx.fillStyle=mash?'#eaff5c':'#00c765';ctx.fillRect(-312,52,624*left,14)
  ctx.font='700 '+(mash?92:76)+'px Poster,"Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.lineJoin='round'
  ctx.lineWidth=16;ctx.strokeStyle='#1b0716';const label=mash?'狂点！！':'准备狂点 '+max(1,Math.ceil(soon-.02))
  if(mash)ctx.strokeText(label,0,34);ctx.fillStyle=mash?white:'#1b0716';ctx.fillText(label,0,mash?34:28);ctx.restore()
  const spot=screen(mash?landing:padAt(next.b).p.position)
  ctx.save();ctx.globalAlpha=mash?1:enter;text('狂点',spot[0],min(1180,spot[1]+118),48+12*beat,mash?white:'#8dffbe');ctx.restore()
 } else if(!hold&&next&&next.b-b<1.68&&next.b>b){
  const line=1206
  if(next.mash);
  else if(next.len)text(({1:'短桥　按住一拍',2:'长桥　按住两拍'})[next.len]??'超长桥　按住四拍',360,line,31,'#ffc0dd')
 }
 // Rests longer than two beats count the player back in.
 const rest=next&&!busy&&b>=firstBeat?next.b-b:0
 if(rest>.08&&rest<=3&&next.b-(notes[guideIndex-1]?.b??next.b)-(notes[guideIndex-1]?.len??0)>2){
  const n=Math.ceil(rest),k=rest-n+1
  ctx.save();ctx.globalAlpha=cl(k*3)
  text(n,360,L.out?1040:1100,(L.out?104:58)+34*k**3,L.out?white:lime)
  ctx.restore()
 }
}
// Name the new scene for about a second, above the path.
function sectionCard(i,age,still){
 const {name,hint}=sections[i],life=hint?1.6:1.25
 if(!(age>=0&&age<life))return
 const t=age/life,slide=still?0:(1-smooth(t*5))*-90+smooth((t-.8)*5)*90
 ctx.save();ctx.globalAlpha=cl(t*9)*cl((1-t)*6)
 ctx.translate(360+slide,300)
 ctx.fillStyle='#110916d0'
 ctx.beginPath();ctx.moveTo(-160,-62);ctx.lineTo(178,-62);ctx.lineTo(160,26);ctx.lineTo(-178,26);ctx.fill()
 ctx.fillStyle=lime;ctx.fillRect(-172,26,332,5)
 text(name,0,4,66,white)
 if(hint){ctx.fillStyle='#110916d0';ctx.fillRect(-190,38,380,48);text(hint,0,73,30,lime)}
 ctx.restore()
}
setRange();ui()
// Shed 3D pixels, then the limb trails, after sustained slow frames. Keep the
// 2D timing overlay at native resolution.
let lastFrame=0,slowFrames=0
function resize(width){renderWidth=width;R.setSize(width,width*16/9,false);slowFrames=0}
function adaptResolution(ms,s){
 const gap=ms-lastFrame
 lastFrame=ms
 if(state==='play'&&gap>0&&gap<1000){frames.count++;frames.sum+=gap;if(gap>34)frames.slow++}
 if(!ms||document.hidden||!(state==='menu'||state==='play'))return
 slowFrames=gap>22&&gap<400?min(40,slowFrames+(gap>36?2:1)):max(0,slowFrames-.5)
 if(slowFrames<14||renderWidth<=432)return
 // Reallocating costs a frame. Slip it in right after a hit.
 const next=notes[cursor]
 if(state==='play'&&(holding||next&&s>next.s-.3))return
 resize(renderWidth>540?540:432)
}
// Compile every shader, upload every mesh and texture and sample every pose
// behind the loading screen. Any of these costs a visible hitch mid-song.
function prime(){
 notes=setRange();setStage();S.add(actor)
 const undo=[]
 S.traverse(o=>{
  const {visible,frustumCulled}=o;undo.push(()=>Object.assign(o,{visible,frustumCulled}))
  o.visible=true;o.frustumCulled=false
 })
 R.compile(S,cam);backdrop.prepare(R);R.render(S,cam)
 for(const f of undo)f()
 actor.updateMatrixWorld(true)
 const inverse=actor.matrixWorld.clone().invert()
 for(let i=0;i<=1200;i++)jointsAt(i,inverse)
 award.medal(ctx,1,1,0);award.medal(ctx,0,1,0)
 for(const t of [.6,2,6.3,8.4,10])prologue.draw(t,flash,false)
 prologue.release();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,720,1280)
 notes=[]
}
function tick(ms){
 if(!manual&&state==='play')syncOutput()
 const s=state==='play'?frameTime(ms):frozen
 if(!manual)adaptResolution(ms,s)
 if(!manual&&state==='play')advance(s,frameCutoff(s))
 if(!manual&&(state==='play'||state==='menu'||refresh)){frame(s,ms);refresh=false}
 requestAnimationFrame(tick)
}
let manual=false
if(location.hash.startsWith('#qa'))window.qa={opening:()=>start(true),shown:()=>shown,read:()=>({state,opening,combo,streak,score,earned,strays,cursor,notes:notes.length,acc:accuracy(),audio:buffer?.duration,holding:!!holding,releaseReady:!!holding&&canRelease(holding,time()),renderWidth,draw:R.info.render.calls,impactVisible:pulseMesh.visible,tier:award.tier(),section:state==='play'?sectionAt(max(0,toBeat(time()))):-1,handFX:lightFX.read(),backdrop:backdrop.read(),range:[firstBeat,lastBeat,startAt,limit]}),sections,dance:s=>{const m=body(s,min(lastBeat,max(firstBeat-1,toBeat(s))))
  const event=contactAt(s)
  return {b:m.beat,pose:m.pose,jump:m.jump,height:m.height,x:m.pos.x,z:m.pos.z,contact:event?.beat,life:event?.life,compression:spring(event,s)}},get notes(){return notes},time,down,release,advance,
 toSec,toBeat,step:s=>{manual=true;clockOverride=s;if(state==='play')advance(s)},seek:s=>{window.qa.step(s);frame(s,s*1000)},render:s=>frame(s,s*1000)}
prime()
requestAnimationFrame(tick)
}
run().catch(e=>{console.error(e);$('#go').textContent='请使用支持 WebGL 的浏览器'})




