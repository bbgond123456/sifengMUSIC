import {goldLight} from './gold-light.js'
import {goldStage} from './stage.js'
import {concertStage} from './concert.js'
import {lastKick,toSec,toBeat,weight,chart} from './rhythm/score.js'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const $=s=>document.querySelector(s)
async function run(){
const g=await new GLTFLoader().parseAsync(Uint8Array.from(atob('BODYDATA'),c=>c.charCodeAt(0)).buffer,'')
const mixer=new T.AnimationMixer(g.scene)
mixer.clipAction(g.animations[0]).play()

const main=$('main'),ctx=$('#fx').getContext('2d'),white='#fffdf0',pink='#ff75bc',lime='#ffdd67',TAU=Math.PI*2
const params=new URLSearchParams(location.search)
const concert=(params.get('concert')??document.documentElement.dataset.concert)==='1'
const review=(params.get('ui')??document.documentElement.dataset.ui)==='1'
const sample=!review&&params.get('sample')==='1'
const studio=!review&&(params.get('look')??document.documentElement.dataset.look)==='1'
if(studio)main.classList.add('studio')
const fast=!sample&&params.get('chart')==='fast'
const remix=!sample&&!fast&&!studio&&!concert&&params.get('chart')!=='classic'
const stages=!studio&&!concert&&!sample
const gates=[5,10,20],acts=['黄金耳道','午夜蓝调','霓虹回旋','日出狂欢']
const lastBeat=sample?8:lastKick,limit=sample?6.75:16,bestKey=sample?'sfDropSample':fast?'sfDrop':remix?'sfRemix':'sfKick'
const scoreNotes=()=>chart(lastBeat,fast,remix)
let state='menu',muted=false,ac,bus,track,drums,guide,buffer,source,origin,notes=[]
let score=0,earned=0,best=0,combo=0,holding=null,keys=new Set(),fxAt=-100,pressAt=-100,stamp=-100,strays=0,lock=false,bursts=[],msg='',sub='',cursor=0
let offset=0,flash=.56,vol=.77,guideLevel=.72,frozen=0,refresh=true,samples={},sustain=null

let actStart=[],sceneMix=0,streak=0,missAt=-100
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
 const delay=ac.currentTime-contextTime-age
 if(delay>=0&&delay<.5){
  const delta=delay+.006-outputDelay
  outputDelay+=Math.max(-.003,Math.min(.003,delta*.15))
 }
}
const time=()=>clockOverride??(ac.currentTime-origin-outputDelay-roundOffset/1000)
const color=n=>n.len?pink:lime
let highScore=0
try{
 highScore=Number(localStorage[bestKey])||0
 const level=localStorage.getItem('sfGuide')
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
const perfectSec=.085,windowSec=.16,epsilon=1e-8,launchPhase=.22,releaseWindow=.14
const canRelease=(n,s)=>s>=n.end-releaseWindow-epsilon
const timing=err=>Math.abs(err)<.022?'正中':(err<0?'早 ':'晚 ')+Math.round(Math.abs(err)*1000)+' ms'
function results(){
 const perfect=count(1),good=count(.65),miss=count(0)
 const title=perfect===notes.length&&!strays?'全完美':best===notes.length&&!strays?'全连击':accuracy()>.9?'原地飞升':accuracy()>.65?'腾云驾雾':'再听一遍'
 $('h1').textContent=title
 $('h1').classList.toggle('long',title.length>3)
 $('#subtitle').textContent={'全完美':'ALL PERFECT','全连击':'FULL COMBO','原地飞升':'ASCENSION','腾云驾雾':'IN THE CLOUDS','再听一遍':'ENCORE'}[title]
 $('h2').textContent=points(score)
 $('#stats').innerHTML=[['准确率',(100*accuracy()).toFixed(1)+'%'],['最高连击',best],['空按',strays],
  ['Perfect',perfect],['Good',good],['Miss',miss]].map(([label,value])=>'<div><strong>'+value+'</strong>'+label+'</div>').join('')
 const hits=notes.filter(n=>n.grade)
 const mean=hits.reduce((sum,n)=>sum+n.err,0)/Math.max(1,hits.length)
 $('#trend').textContent=!hits.length?'还没有命中':Math.abs(mean)<.0005?'平均偏差 0 ms':'平均'+(mean<0?'早 ':'晚 ')+Math.round(Math.abs(mean)*1000)+' ms'
 const plot=$('#plot')
 plot.replaceChildren()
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
 // Impact layers: sub body, short snare attack and a glass rim audible on phone speakers.
 // A short pitched wood attack remains audible on small phone speakers.
 make('pulse',.085,t=>(.82*sine(1190,t)+.43*sine(1785,t))*env(t,90)+.52*sine(320,t)*env(t,53))
 make('body',.13,t=>(.72*sine(96,t)+.42*sine(192,t))*env(t,32)*Math.min(1,t*600))
 make('hat',.09,(t,h)=>h*.7*env(t,63)+.55*sine(1620,t)*env(t,93))
 make('ding',.33,(t,h)=>.4*(sine(1760,t)+.38*sine(2640,t))*env(t,12)+.3*h*env(t,35))
 make('miss',.15,(t,h)=>.47*Math.sin(440*t+14*(1-env(t,35)))*env(t,22)+.2*h*env(t,36))
 // A short upper-register snap on the two ends, with no second bass hit.
 make('snap',.11,(t,h)=>.44*h*env(t,70)+(.65*sine(780,t)+.3*sine(2340,t))*env(t,39))
 make('tick',.09,(t,h)=>.5*sine(920,t)*env(t,56)+.2*h*env(t,80))
}
function play(name,level=1,pitch=1,when=ac.currentTime,out=drums){
 const o=ac.createBufferSource(),v=ac.createGain()
 o.buffer=samples[name];o.playbackRate.value=pitch;v.gain.value=level;o.connect(v).connect(out);o.start(when)
}
// Schedule on the source timeline, including the middle and tail of each
// bridge. Neither a delayed frame nor a missed note can move these pulses.
function scheduleGuide(){
 for(let b=0;b<=lastBeat;b++){
  const w=weight(b),at=origin+toSec(b)
  play('pulse',.56*w,b%4===0?1.18:1,at,guide)
  if(w>.78)play('body',.34*w,1,at,guide)
 }
 for(const n of notes)if(n.b%1)play('hat',.31,1,origin+n.s,guide)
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
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
function recoil(force){
 if(!haptics||manual||reducedMotion.matches||!$('#stage').animate)return
 kickAnimation?.cancel()
 // Recoil once on contact, independently of the WebGL draw.
 kickAnimation=$('#stage').animate([
  {transform:'scale('+(1+.032*force)+') translateY('+force*.77+'%)'},
  {transform:'scale('+(1+.019*force)+') translateY('+(-force*.56)+'%)',offset:.28},
  {transform:'scale('+(1+.008*force)+') translateY('+force*.22+'%)',offset:.59},
  {transform:'none'}
 ],{duration:165,easing:'ease-out'})
}
// Judgement belongs to the press. Weight, light and hit-stop belong to contact.
// Keep both clocks in song seconds so a pause also freezes queued impacts.
function punch(n,input,release=false){
 const beat=n.b+(release?n.len:0),due=release?n.end:n.s
 const s=Math.max(input,due),accent=release||weight(beat)>=.79
 const perfect=(n.grade??n.q)===1
 const strength=(release?1:Math.min(1,weight(beat)*1.1))*(perfect?1:.74)
 const nextTime=n.len&&!release?n.end:notes[cursor+1]?.s??(due+1)
 // Once the dancer has left, only acknowledge the disc that was pressed.
 const departed=input-due>launchPhase*(nextTime-due)
 const event={input,s,beat,bridge:!!n.len,release,perfect,strength,accent,departed,late:input-due,
  life:Math.min(.35,Math.max(.085,(nextTime-s)*.78)),sent:false}
 pressAt=input
 bursts.push(event)
 if(bursts.length>8)bursts.shift()

 // Only a light confirmation follows the hand. Never duck the song or
 // replay its bass transient late, particularly after a stalled frame.
 const now=ac.currentTime,at=Math.max(now,origin+due)
 if(now-origin-due<.145){
  if(n.len&&perfect)play('snap',release?.42:.29,release?1.32:.92,at)
  const bright=release||[5,10,20].includes(combo)&&!n.len
  play('ding',bright?.45:perfect?.29:.18,bright?1.32:perfect?1:.78,at)
 }
 sendContact(event,input)
}
// The web vibration API accepts durations, not motor amplitude. Leave
// headroom between ordinary steps, a downbeat, bridge pickup and release.
function contactPulse(e){
 if(e.departed)return 10
 if(!e.perfect)return e.release?[24,18,13]:16
 if(e.release)return [42,22,29]
 if(e.bridge)return [24,16,30]
 if(e.beat%1)return 17
 return e.accent?[36,20,18]:26
}
function sendContact(e,sec){
 if(e.sent||sec<e.s)return
 e.sent=true
 if(sec-e.s>=e.life)return
 vibrate(contactPulse(e))
 recoil(e.strength*(e.release?1.17:e.accent?1:.72))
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
 main.className=state+(studio?' studio':'')
 $('section').hidden=playing;$('#pause').hidden=!playing;$('#resume').hidden=state!=='resume'
 $('#again').hidden=menu;$('#settings').hidden=playing;$('#panel').hidden=true
 $('#best').textContent=(end&&newRecord?'新纪录　':'BEST   ')+points(highScore)
 $('#go').disabled=false;$('#go').textContent=menu?'开始演出':end?'再来一局':'继续'
 $('#info').hidden=end;$('#results').hidden=!end
 $('#subtitle').hidden=!end
 if(end){results();detail(false)}
 else if(!playing){
  $('h1').innerHTML=menu?'司凤<em>升天</em>':'暂停'
  const variation=sample?'手感小样':concert?'共鸣舞台':studio?'舞台小样':fast?'加速半拍':'128 BPM　16s'
  $('h2').textContent=menu?'黄金耳道　/　'+variation:'PAUSED'
  const options=stages&&!fast?'<div id="mode">'+[['classic','经典 · 24 拍'],['remix','变奏 · 26 拍']].map(([id,label])=>
   '<a href="?chart='+id+(review?'&ui=1&view=menu':'&ui=0')+'"'+(remix===(id==='remix')?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</div>':''
  $('#info').innerHTML=menu&&sample?'白圈收至碟边时，<b>点屏幕或按空格</b><br>倒数后连打 9 拍　·　约 4 秒':menu?
   '<div id="guide"><span><i></i>点按</span>'+(remix?'<span><i class="triple"></i>连点三下</span>':'')+'<span><i class="long"></i>按住到尾</span></div>'+options:
   '<b>'+points(score)+' 分　'+combo+' 连击</b><br>'+(holding?'倒数时重新按住，接上粉桥':'倒数三拍后继续')
 }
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
 bus=ac.createGain();track=ac.createGain()
 let comp=ac.createDynamicsCompressor()
 comp.threshold.value=-6;comp.ratio.value=5;comp.attack.value=.001;comp.release.value=.09;comp.knee.value=4
 track.connect(bus);bus.connect(comp).connect(ac.destination);soundBank()
 }
 // Disconnect scheduled hits from the previous attempt before resuming audio.
 drums?.disconnect();drums=ac.createGain();drums.connect(bus)
 guide?.disconnect();guide=ac.createGain();guide.gain.value=guideLevel;guide.connect(bus)
 source?.stop();stopRise();await ac.resume()
 buffer??=await ac.decodeAudioData(Uint8Array.from(atob('SONGDATA'),c=>c.charCodeAt(0)).buffer)

 notes=scoreNotes();actStart=[];sceneMix=0;bursts=[];streak=0;missAt=-100;score=combo=best=earned=strays=cursor=0;holding=null;stamp=fxAt=pressAt=-100;keys.clear()
 bus.gain.value=muted?0:.91;track.gain.cancelScheduledValues(ac.currentTime);track.gain.value=.81;drums.gain.value=vol
 roundOffset=offset;if(manual)clockOverride=0
 outputDelay=Math.min(.25,(ac.baseLatency||0)+(ac.outputLatency||0))+.006
 origin=ac.currentTime+.08
 source=ac.createBufferSource();source.buffer=buffer
 let fade=ac.createGain();source.connect(fade).connect(track)
 fade.gain.value=0;fade.gain.linearRampToValueAtTime(1,origin+.08)
 fade.gain.setValueAtTime(1,origin+limit-.28);fade.gain.linearRampToValueAtTime(0,origin+limit)
 source.start(origin);source.stop(origin+limit)
 for(let i=3;i>0;i--)play('tick',.76,i==1?1.38:1,origin+toSec(-i))
 scheduleGuide()
 inputSince=performance.now();prevSongTime=time();guardUntil=-Infinity;state='play';ui()
 }catch(e){console.error(e);$('#go').textContent='无法解码，请在 Chrome 重试';$('#go').disabled=false}
 finally{lock=false}
}
function pause(){
 if(review)return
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
 newRecord=score>highScore
 if(newRecord){
  highScore=score
  try{localStorage[bestKey]=score}catch{}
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
 // Keep unlocked scenery through a broken chain. Only the ear and score
 // multiplier reset. Early inputs wait for the audible contact.
 if(stages&&gates[actStart.length]===combo)actStart.push(max(s,n.end))
 stamp=s;msg=reason||(value===1?'PERFECT':'GOOD')
 sub=value?timing(n.err):''
 if(value)punch(n,s,held)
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
 for(const event of bursts)sendContact(event,s)
 while(notes[cursor]){
  const n=notes[cursor]
  if(holding){
   // Only releases earlier than the release window could change the grade.
   if(s>=n.end&&cutoff>=n.end-releaseWindow)judge(n,n.q,n.end)
   else {
    if(s>=n.roll){
     if(s<n.roll+.1){vibrate(19);recoil(.38)}
     n.roll=Infinity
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
 if(review||state!='play'||keys.has(key))return
 const s=inputTime(event);advance(s);if(state!='play')return
 keys.add(key)
 if(holding)return
 let n=notes[cursor]
 if(!n||s<notes[0].s-.24)return
 // Half-beats overlap by about 86 ms. A tie still belongs to the earlier note.
 const next=notes[cursor+1]
 if(next&&s>=next.s-windowSec-epsilon&&s>(n.s+next.s)/2+epsilon){
  judge(n,0,s,'MISS');n=next
 }
 const d=s-n.s
 if(d< -windowSec-epsilon){
  // Debounce extra fingers and never punish a single late press twice.
  if(s-pressAt<.10||s-fxAt<.105)return
  strays++;combo=streak=0;stamp=fxAt=s;msg='空按';sub='等进圈';play('miss',.32);return
 }

 n.err=d;let q=Math.abs(d)<=perfectSec+epsilon?1:.65
 if(n.len){holding=n;n.id=key;n.q=q;n.double=n.len>1&&q===1&&streak>=3;n.roll=n.len>1?toSec(n.b+1):Infinity;stamp=s;msg='HOLD';sub='';punch(n,s);rising(n)}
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
$('#go').onclick=()=>{if(state=='pause')pause();else if(state==='end'||state==='menu')start()}
$('#again').onclick=()=>{if(state=='end'){state='menu';ui()}else if(state==='pause')start()}

$('#pause').onclick=pause
$('#sound').onclick=()=>{muted=!muted;if(bus)bus.gain.value=muted?0:.91;$('#sound').setAttribute('aria-pressed',String(muted))}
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
 if(haptics){vibrate([36,20,18]);recoil(1)}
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
 try{localStorage.sfGuide=guideLevel}catch{}
}
for(let [name,min,max,step,v,set,unit] of [['打击音量',0,125,5,77,x=>{vol=x/100;if(drums)drums.gain.value=vol},'%'],['判定偏移（下一局生效）',-200,200,5,offset,setOffset,' ms'],['闪光强度',0,100,5,56,x=>flash=x/100,'%'],['重音提示',0,100,1,Math.round(guideLevel*100),setGuide,'%']]){
 let l=document.createElement('label');l.innerHTML=name+'　<output>'+v+unit+'</output><input type=range min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'">';$('#panel').append(l)
 if(set===setOffset)offsetInput=l.querySelector('input')
 l.oninput=e=>{set(+e.target.value);l.firstElementChild.textContent=e.target.value+unit}
}
onkeydown=e=>{
 if(review)return
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 let k=e.code
 if(k=='KeyM')return $('#sound').click()
 if(k=='Escape')return pause()
 if(k==='Enter'&&e.target.matches?.('button,a'))return
 if(state!='play'&&state!=='resume'){if(k=='Space'||k=='Enter'){e.preventDefault();$('#go').click()}return}
 if(['KeyF','ArrowLeft','KeyJ','ArrowRight','Space'].includes(k)){e.preventDefault();down(k,e)}
}
onkeyup=e=>release(e.code,e)
main.onpointerdown=e=>{if((state==='play'||state==='resume')&&!e.target.closest('button')){e.preventDefault();main.setPointerCapture(e.pointerId);down('p'+e.pointerId,e)}}
onpointerup=onpointercancel=e=>release('p'+e.pointerId,e)
document.onvisibilitychange=()=>{if(document.hidden&&(state==='play'||state==='resume'))pause()}
const R=new T.WebGLRenderer({canvas:$('#gl'),alpha:true,antialias:true,powerPreference:'high-performance'})
R.setSize(720,1280,false)
const S=new T.Scene(),cam=new T.PerspectiveCamera(43,9/16,.1,65)
const {sin,cos,PI,max,min,floor,abs}=Math, V=(...a)=>new T.Vector3(...a),cl=x=>max(0,min(1,x)),smooth=x=>cl(x)**2*(3-2*cl(x))
const basic=(color,props)=>new T.MeshBasicMaterial({color,...props}),lit=(color,props)=>new T.MeshStandardMaterial({color,roughness:.39,metalness:.33,...props})
function add(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o}
const group=(p,...a)=>add(p,new T.Group(),...a),mesh=(p,geo,mat,...a)=>add(p,new T.Mesh(geo,mat),...a)
function tor(p,r,w,mat,y=0){let m=mesh(p,new T.TorusGeometry(r,w,6,64),mat,0,y);m.rotation.x=PI/2;return m}
const board=group(S),actor=group(S);actor.add(g.scene)
const award=await goldStage(R,actor)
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
const beams=$('#beams')
const SKY=$('#sky');$('#outer').style.backgroundImage='url('+SKY.src+')'
const showConcert=concert||stages?await concertStage(S,SKY):null
const arc=.84,rise=.63,rad=1.98
function loc(q){const a=q*arc-.26;return V(rad*sin(a),rise*q,rad*cos(a))}
const vinyl=basic(0xffffff,{map:texture()}),gold=lit(0xffb438,{metalness:.51,roughness:.22}),edge=basic(0xffce71),hot=basic(0xff5da7)
const base=new T.CylinderGeometry(.683,.655,.095,64),face=new T.CircleGeometry(.681,64),side=lit(0x54222b),hole=basic(0x160d1a)
const dim=basic(0x73453b),rim=basic(0xffedb1),pinkRim=basic(0xff89c3)
const layout=[{b:-1},...scoreNotes().flatMap(n=>n.len?[n,{b:n.b+n.len,tail:true}]:[n])]
// Tail pads use the bridge judgement for the jump off the bridge.
let sourceIndex=-1,gesture=0
for(const pad of layout){
 if(pad.b>=0&&!pad.tail)sourceIndex++
 pad.source=sourceIndex
 if(pad.b%1)pad.listen=18+(gesture++%2)
}
const quick=basic(0x55f7ee)
const pads=layout.map((n,i)=>{
 const p=group(board),h=n.len||n.tail
 mesh(p,base,side,0,-.052)
 mesh(p,face,vinyl).rotation.x=-PI/2
 let band=tor(p,.68,.016,h?pinkRim:edge)
 tor(p,.659,.009,h?hot:gold,-.084)
 mesh(p,new T.CircleGeometry(.214,32),h?hot:n.burst?quick:gold,0,.005).rotation.x=-PI/2
 mesh(p,new T.CircleGeometry(.041,16),hole,0,.01).rotation.x=-PI/2
 tor(p,.21,.005,rim,.012)
 const small=layout[i-1]?.b===n.b-.5||layout[i+1]?.b===n.b+.5
 return {p,n,band,scale:small?.62:1}
})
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
const bridge=strip(basic(0xb22861)),pastBridge=strip(basic(0x561c3a))
const rails=[strip(pinkRim),strip(pinkRim)],bars=[]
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
const passedBar=basic(0x75304b),aheadBar=basic(studio?0xf574a7:0xffb0c7)
for(let i=0;i<16;i++)bars.push(mesh(board,new T.BoxGeometry(.93,.035,.021),aheadBar))
// Sample the actual wrist and toe paths from Ballet. Cache only rig-space
// points, never screen positions, so pause, seek and camera turns are safe.
const trailSteps=24,jointFrames=[]
const lightFX=goldLight(ctx)
const skull=g.scene.getObjectByName('Head')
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
function traceLimbs(dance,cycle,sec,m,energy){
 const enabled=dance>=0&&dance<27.85&&!reducedMotion.matches&&flash>0
 if(!enabled){
  for(const r of ribbons)r.draw(0,0)
  return
 }
 actor.updateMatrixWorld(true)
 const inverse=actor.matrixWorld.clone().invert()
 const history=.54+.08*energy
 for(let j=0;j<=trailSteps;j++){
  const beat=dance-j*history/trailSteps
  const pose=motion(beat,cycle),f=pose.pose*60
  const first=jointsAt(floor(f),inverse),last=jointsAt(floor(f)+1,inverse)
  // Carry the trail down the moving staircase during a sustained turn.
  if(holdBeat(beat))pose.pos.copy(loc(beat-cycle))
  const t=sec-(dance-beat)*(toSec(beat+1)-toSec(beat))
  const e=contactAt(t)
  pose.pos.y+=.018+(e?.departed?0:(1-pose.jump)*spring(e,t))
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
  const gain=smooth(length/.69)*smooth(dance/.32)*min(1.4,1.76*flash)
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
function holdBeat(b){return layout.some(n=>n.len&&b>=n.b&&b<n.b+n.len)}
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
const coneDrive={value:0}
if(studio){
 // Keep specular highlights on the brass, but let the cabinets fall into shadow.
 brass.color.set(0x71341c)
 coneMat.color.set(0x1a1121)
 black.color.set(0x100916)
 edge.color.set(0xbe773b)
 // Engrave the cone in its local coordinates so the fine brass marks
 // foreshorten with the speaker. All twelve share one beat envelope.
 coneMat.onBeforeCompile=shader=>{
  shader.uniforms.coneDrive=coneDrive
  shader.vertexShader='varying vec2 coneXY;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\n coneXY=position.xz;')
  shader.fragmentShader='varying vec2 coneXY; uniform float coneDrive;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float radius=length(coneXY);
   float aa=max(.003,fwidth(radius));
   float angle=atan(coneXY.y,coneXY.x);
   float engraving=cos(36.*angle);
   float tick=smoothstep(.48,.9,engraving);
   float start=.583-.045*step(.8,cos(12.*angle))-.04*coneDrive;
   float mark=smoothstep(start-aa,start+aa,radius)*(1.-smoothstep(.647-aa,.647+aa,radius));
   float ring=1.-smoothstep(.002,.006+aa,abs(radius-.416));
   outgoingLight*=.93+.07*cos(175.*radius)*(1.-smoothstep(.01,.03,aa));
   outgoingLight+=vec3(1.,.39,.095)*(.065+.35*coneDrive)*(tick*mark+.45*ring);
   #include <opaque_fragment>`)
 }
 S.fog=new T.Fog(0x391321,9.85,16.8)
}
const glow=add(S,new T.PointLight(0xffde75,0,4),0,0,0)
add(S,new T.DirectionalLight(0xffda77,4.8),3,2,-2)
g.scene.traverse(m=>{
 if(m.isMesh&&m.material.isMeshStandardMaterial){
  if(studio&&m.material.name==='Smoke')m.material.roughness=.12
  m.material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
   studio?`
   // A narrow champagne sidelight, strongest on the outside of the turn.
   float rim = 1.0 - clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   float side = smoothstep(-.45,.8,-normal.x + .4*normal.y);
   outgoingLight *= vec3(1.12,1.13,1.18);
   outgoingLight += mix(vec3(.61,.28,.12),vec3(2.,1.37,.66),side)*pow(rim,2.6);
   #include <opaque_fragment>`:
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
 pulseMesh.visible=flash>0&&!!act&&!act.departed&&age>=0&&age<act.life
 if(!pulseMesh.visible)return
 const pad=pads.find(o=>o.n.b===act.beat)
 const u=pulseMesh.material.uniforms
 u.phase.value=age/act.life
 u.gain.value=flash*(studio?1.52:1.93)*act.strength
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
function environment(b,cycle,power,now,energy,charge){
 const dark=smooth(-b*1.25),alt=cycle*rise
 const change=studio?smooth(b-14):0
 beams.style.opacity=studio?(.12+change*.25+power*.2)*flash:cl((energy+charge*.45)*(.48+power)*flash*1.65)
 if(energy||charge)beams.style.transform='rotate('+(reducedMotion.matches?0:8*sin(b*.75))+'deg)'
 SKY.style.transform='translate('+2.2*sin(cycle*.28)+'%,'+(-1.2+1.2*cos(cycle*.44))+'%) scale('+(1.09+.084*sin(.16*cycle)**2+power*.1)+')'
 const brightness=studio?.75-.32*dark+.14*power+.09*change:.86-.45*dark+power*.32+energy*.12+charge*.07
 SKY.style.filter='brightness('+brightness+') saturate('+((studio?1.03:1.16)-dark*.64)+')'
 if(studio){
  const beat=floor(b)
  coneDrive.value=state!=='menu'&&beat>=0&&beat<=lastBeat&&!reducedMotion.matches
   ?flash*weight(beat)*Math.exp(-7*(b-beat)):0
 }
 for(let [i,{p,membrane}] of drums3.entries()){
  let col=i%2?1:-1,phase=cycle*.26+(col===1?1.2:0)
  let z=-2.55+1.87*cos(phase)
  p.position.set(col*(3.28+.53*sin(phase)),((floor(i/2)*2.36+44-alt+col*.76)%14.16)-4.2,z)
  p.rotation.y=-col*(.54+.21*cos(phase));p.rotation.x=.03*sin(now)
  p.visible=p.position.y<8.4
  membrane.position.y=studio?.05+.19*coneDrive.value:.05+.14*power+(.074+energy*.14)*(1-dark)*Math.exp(-9*(b-floor(b)))
 }
 dust.rotation.y=-.15*cycle+now*.035;dust.position.y=-2*sin(cycle*.26)
 for(let i=0;i<96;i++){
  let a=i*74.31+cycle*.09+.06*now,r=3.2+sin(i*.38)
  dummy.position.set(r*sin(a),((i*3.751+60-alt-now*.24)%12)-3,r*cos(a))
  dummy.scale.set(.34,i%7?1:2.2,.65)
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
 const age=s-p.s;if(age<0||age>=p.life)continue
 const v=padPos(p.beat,cycle,s)
 const [x,y]=screen(v),big=p.accent,k=age/p.life,h=Math.sqrt(k),amp=Math.min(1,p.life/.27)*(p.release?1.38:big?1.2:1)*(p.perfect?1:.78)*(.54+.77*flash)
 const c=p.bridge?'#ff88ba':'#ffda36'
 ctx.save();ctx.globalAlpha=(1-k)**1.65
 if(p.departed){
  ellipse(x,y,55+55*h,c,8*(1-k),.46)
  ctx.restore()
  continue
 }
 // A delayed fan of sharp glints erupts at the rim. Keep its centre
 // open for the shoe, and use the actual radius on half-beat records.
 const size=pads.find(o=>o.n.b===p.beat).p.scale.x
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


// Poses describe the travel between contacts. The first quarter accepts weight.
function motion(b,cycle){
 let i=0;while(i<layout.length-2&&layout[i+1].b<=b)i++
 const a=layout[i],d=layout[i+1],span=d.b-a.b,u=cl((b-a.b)/span)
 const launch=notes[a.source],run=launch?.streak||0
 const t=cl((u-launchPhase)/(1-launchPhase)),travel=smooth(t),jump=4*t*(1-t)
 // Clips 14–17 form a continuous four-beat phrase. Use it only where
 // the chart has four uninterrupted full steps, never on a half-beat.
 const linked=b>=0&&b<4||b>=8&&b<12
 // A broad leap into each downbeat, smaller linking steps between accents.
 let clip=span<.8?7:[0,1,2,8,0,3,9,10][d.b%8]
 if(linked)clip=14+a.b%4
 if(clip===10&&run>=3)clip=11
 if(a.len)return {pos:loc(0),pose:(launch?.double?12:4)+u,jump:0,angle:.08}
 if(b< -1)return {pos:loc(-1-cycle),pose:5+smooth((b+5.8)/4.8),jump:0,angle:.08}
 if(sample&&b>=lastBeat)return {pos:loc(0),pose:1+.18*sin(PI*cl((b-lastBeat)/.62)),jump:0,angle:.08}
 if(b>=27){
  let t=cl((b-27)/1.43),pos=loc(27-cycle)
  pos.y+=2.45*smooth((t-.22)/.78)
  const curtain=combo===notes.length&&!strays
  return {pos,pose:(curtain?13:6)+min(.75,t),jump:smooth(t),angle:.08}
 }
 let pos=loc(a.b-cycle).lerp(loc(d.b-cycle),travel)
 const lift=linked?[.43,.82,1.01,.54][clip-14]:span<.8?.26:clip===0?.87:clip===1||clip===11?.94:clip===8?.66:.57
 // Blend in the earned extension only once the takeoff has been judged.
 const extension=run?smooth((b-toBeat(launch.at))/.3)*min(1,run/8):0
 pos.y+=jump*lift*(1+.21*extension)
 pos.x+=.075*jump
 // Keep an unbroken arm phrase over both half-beat jumps. The
 // first half gathers at the ear, the second flicks the hand overhead.
 const listen=a.listen??d.listen
 return {pos,pose:listen===undefined?clip+u:listen+b-Math.floor(a.b),jump,angle:.08}
}
// Only the choreography clock pauses. The audio cursor, input events and
// shrinking timing ring continue to use the unmodified song time.
function danceTime(sec){
 const act=contactAt(sec),age=sec-act?.s
 if(!act?.perfect||act.late>.035||reducedMotion.matches||age>=.145)return sec
 return sec-min(.035,age)*(1-smooth((age-.035)/.11))
}
function spring(event,sec){
 if(!event)return 0
 const age=sec-event.s
 if(age<0||age>=.185)return 0
 const press=1-smooth((age-.035)/.078)
 const rebound=sin(PI*cl((age-.089)/.096))
 return event.strength*(.063*rebound-.185*press)
}
// Level the ends of the studio bridge as each record moves under the
// supporting toe. Use the same vertical offset for the deck and record.
function bridgeLift(q){return -rise*q*(1-smooth((abs(q)-.42)/.6))}
function padPos(b,cycle,sec){
 const p=loc(b-cycle)
 if(studio&&layout.some(n=>n.b===b&&(n.len||n.tail)))p.y+=bridgeLift(b-cycle)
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
function frame(sec,ms,previewAge){
 const menu=state==='menu',end=state==='end',now=menu?ms/1000:sec
 if(menu||end){portrait(end,ms);return}
 if(actor.parent!==S)S.add(actor)
 const b=menu?-1:toBeat(sec),dance=menu?-1:toBeat(danceTime(sec))
 const cycle=menu?-1+.06*sin(now*1.8):min(lastBeat,max(-1,dance))
 const act=contactAt(sec),age=act?sec-act.s:100,hold=!!holding
 const hit=act?cl(1-age/min(.205,act.life)):0,pain=cl(1-(sec-fxAt)/.29)
 const power=act?.departed?0:hit**2*flash*(act?.strength||0)*1.25
 const charge=hold?cl((sec-holding.s)/(holding.end-holding.s)):0
 // Keep a successful early release lit until the scheduled tail hit.
 const sustainNote=holding||notes.find(n=>n.len&&n.grade&&sec>=n.s&&sec<n.end)
 const sliding=!!sustainNote&&sec>=sustainNote.s&&sec<sustainNote.end
 const midAge=sliding?sec-toSec(sustainNote.b+1):-1
 const mid=midAge>=0?Math.exp(-16*midAge):0
 const phase=actStart.filter(t=>t<=sec).length
 const elapsed=phase?sec-actStart[phase-1]:Infinity
 const still=reducedMotion.matches||!flash
 sceneMix=phase&&!(still||review)?phase-1+smooth(elapsed/.39):phase
 const energy=stages?sceneMix/3:combo<10?0:combo>=20?1:.55
 const blue=cl(1-abs(sceneMix-1)),neon=cl(1-abs(sceneMix-2)),sun=cl(sceneMix-2)
 if(stages){
  S.fog.color.set(0x401621).lerp(new T.Color(0x151d45),blue).lerp(new T.Color(0x681351),neon).lerp(new T.Color(0xa44420),sun)
  brass.color.set(0x9e4918).lerp(new T.Color(0x478ce4),blue).lerp(new T.Color(0xe23284),neon).lerp(new T.Color(0xffbe44),sun)
 }
 const m=motion(dance,cycle),landing=loc(0)
 if(menu){m.pos.set(-.24,.21+.08*sin(now*2),2.08);m.pose=6.75;m.angle=.05+.23*sin(now*1.65)}
 environment(menu?0:b,cycle,power,now,energy,charge)
 if(showConcert){
  const level=still?0:flash*(concert?1:cl(sceneMix)*.74)
  showConcert.update(b,cycle,level,charge,act?.release?age:-1,lastBeat,sceneMix,still)
 }
 // Aim through the landing area. Keep impact zoom small, particularly
 // for the two adjacent half-beats, so the next disc stays in view.
 const follow=menu||reducedMotion.matches?0:m.jump
 const kick=haptics&&!reducedMotion.matches?power+.23*mid:0
 // One short counterstroke on the rebound, independent of frame rate.
 const rebound=kick&&age<.15?sin(TAU*age/.096)*Math.exp(-19*age)*kick:0
 // Ease toward the outside of the turn and keep the next disc to the
 // right. Never rotate the camera with the dancer's pirouette.
 const drift=menu||reducedMotion.matches?0:sin(.5*cycle-.4)
 const sway=(studio?.14:.32)*drift
 cam.position.set(sway,5+.17*sin(cycle*.37)+.13*follow,9.82+.14*sin(.54*cycle)-kick*.27)
 const aim=V(.115+.045*follow+(studio?.04:.085)*drift,1.65+.07*follow,0)
 const yaw=studio?-.42:still?0:-.34*blue-.12*neon-.41*sun
 if(!still){
  cam.position.y+=.72*blue-.38*neon+.26*sun
  cam.position.z+=.61*blue-.26*neon+.36*sun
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
 cam.setViewOffset(720,1280,57*yaw,menu?49:61+kick*9+rebound*13,720,1280);cam.updateMatrixWorld()
 // Small sideways check on a miss. Ease back before the next contact.
 const slip=cl((sec-missAt)/.205)
 const wobble=menu||reducedMotion.matches?0:sin(TAU*slip)*(1-slip)**2
 actor.position.copy(m.pos)
 actor.position.y+=.018+(act?.departed?0:(1-m.jump)*spring(act,sec))
 actor.rotation.set(0,m.angle+yaw-.19*wobble,.23*wobble)
 actor.scale.setScalar(menu?1.34:1.11)
 mixer.setTime(m.pose)
 shadow.position.copy(landing);shadow.position.y+=.024;shadow.visible=!menu;shadow.material.opacity=.65*(1-m.jump)
 shadow.position.y+=act&&!act.departed?spring(act,sec):0
 glow.position.copy(landing);glow.position.y+=.59;glow.position.z+=.58;glow.color.set(hold?pink:0xffc154)
 glow.intensity=menu?2.4:hold&&sec>=holding.s?3.5+charge*6:(act?.departed?0:hit*10*flash)+energy*1.5
 if(studio&&!menu)glow.intensity*=.58
 let start=max(-1-cycle,-1.6),until=min(lastBeat-cycle,6.35)
 const bridgeNote=layout.find(n=>n.len&&n.b+n.len>=cycle-(remix?.6:1.5)&&n.b<cycle+5.85)
 const left=bridgeNote?bridgeNote.b-cycle:0,right=bridgeNote?min(6.35,left+bridgeNote.len):0
 const wireY=-.28
 // Route the cable below both the levelled vinyl and its spring travel.
 const compression=min(0,spring(act,sec))
 const flex=q=>{
  let y=act?compression*(1-smooth(abs(q-act.beat+cycle)/.67)):0
  if(studio&&bridgeNote){
   const end=q<left+bridgeNote.len/2?left:left+bridgeNote.len
   y+=min(0,bridgeLift(end)-rise*(q-end))*(1-smooth((abs(q-end)-.44)/.46))
  }
  return y
 }
 cable(start,until,path(.042,0,wireY,flex));filament(start,until,path(.014,.01,wireY+.021,flex))
 // Move the visual cue forward even if a late tap can still be accepted.
 let guideIndex=cursor
 if(!hold)while(notes[guideIndex]&&sec>notes[guideIndex].s+(notes[guideIndex].len?windowSec:.075))guideIndex++
 const next=notes[guideIndex],upcoming=notes[guideIndex+1]
 const target=next&&(hold?next.b+next.len:next.b)
 const preview=upcoming&&upcoming.b-b<1.65?upcoming.b:null
 // The untraversed section carries the bright rails. Leave a muted
 // ribbon behind the feet and a short moving highlight on the next stripe.
 // Seat both ends just below the vinyl and flex the deck on contact.
 const press=bridgeNote&&act?.bridge?spring(act,sec):0
 const profile=studio&&bridgeNote?q=>{
  const t=q-left,remain=bridgeNote.len-t
  const entry=1-smooth((t-.28)/.39),exit=1-smooth((remain-.28)/.39)
  const y0=bridgeLift(left)+(act?.release?0:press)
  const y1=bridgeLift(left+bridgeNote.len)+(act?.release?press:0)
  return .047+entry*(y0-rise*t-.08)+exit*(y1+rise*remain-.08)
 }:null
 const front=max(0,left)
 pastBridge(left,min(0,right),path(.52,0,-.047,profile))
 bridge(front,right,path(.52,0,-.047,profile))
 rails[0](front,right,path(.027,-.52,0,profile));rails[1](front,right,path(.027,.52,0,profile))
 flow.uniforms.phase.value=reducedMotion.matches?0:2*(b-floor(b))
 flow.uniforms.level.value=sliding?flash*(.88+.32*mid):0
 flow.uniforms.thump.value=reducedMotion.matches?0:mid
 flow.uniforms.ready.value=sliding&&canRelease(sustainNote,sec)?1:0
 bridgeLight(front,sliding?right:front,path(.51,0,-.034,profile))
 bars.forEach((o,i)=>{
  o.visible=!!bridgeNote
  if(!o.visible)return
  let q=left+(i+.5)*bridgeNote.len/bars.length;o.visible=q<right;o.position.copy(loc(q));o.position.y-=.023;o.rotation.y=arc*q-.26-PI/2
  if(profile)o.position.y+=profile(q)
  o.material=q<0?passedBar:q<.26&&hold?rim:aheadBar
 })
 for(let {p,n,band,scale} of pads){
  const d=n.b-cycle
  p.visible=d>=-1.55&&d<6.35;if(!p.visible)continue
  p.position.copy(padPos(n.b,cycle,sec))
  if(menu&&n.b===-1)p.position.set(-.24,-.03,2.08)
  let pulse=act?.beat===n.b?hit*act.strength:0
  const size=menu&&n.b===-1?1.31:scale*(1-.040*max(0,d))*smooth((6.35-d)*1.05)*smooth((d+1.55)*1.9)
  p.scale.set(size*(1+.126*pulse),size,size*(1+.126*pulse))
  band.material=n.len||n.tail?pinkRim:d<-.24||n.b<target&&b>=n.b+.11?dim:n.b===next?.b||n.b===preview?rim:n.burst?quick:edge
  p.rotation.y=-.93*d+now*(1.4+2*pulse)
 }
 traceLimbs(dance,cycle,sec,m,energy)
 lightContact(act,sec)
 R.render(S,cam)
 ctx.clearRect(0,0,720,1280)
 if(!studio&&power>.001){
  let g=ctx.createRadialGradient(360,715,250,360,715,772);g.addColorStop(0,'#ffdf4200');g.addColorStop(1,'#ffba30');ctx.globalAlpha=power*.32;ctx.fillStyle=g;ctx.fillRect(0,0,720,1280);ctx.globalAlpha=1
 }
 if(pain){ctx.fillStyle='rgba(255,25,50,'+.21*pain*flash+')';ctx.fillRect(0,0,720,1280)}
 // Keep the upcoming vinyl legible through the previous impact,
 // especially when adjacent half-beats overlap.
 const pad=next&&pads.find(p=>p.n.b===target)
 if(!still&&dance>=0&&dance<27.85){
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
 impact(sec,cycle)
 ctx.restore()
 // A small unfilled mark confirms an early press without lighting the stage.
 const pending=bursts.at(-1)
 if(pending&&sec<pending.s){
  const accepted=pads.find(p=>p.n.b===pending.beat).p
  const fraction=cl((sec-pending.input)/(pending.s-pending.input))
  ctx.beginPath();discPath(accepted.position,(.28+.34*fraction)*accepted.scale.x)
  ctx.strokeStyle=white;ctx.lineWidth=4;ctx.stroke()
 }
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
  const tail=pads.find(o=>o.n.b===sustainNote.b+sustainNote.len).p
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
  drawGlow(x,y,126,ready?'#ffd594':'#ff3680',studio?.19:.43,.37)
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
  const c=next.len?pink:next.burst?'#63ffed':lime
  if(d<1.42||hold){
   const k=cl(d/(hold?next.len:1))
   const mul=1+k*(studio?(hold?.40:.51):(hold?.56:.84))
   ctx.save();ctx.globalAlpha=hold?1:cl((1.42-d)*5)*(d<.65?1:.60+.40*smooth(age/.09))
   ctx.shadowColor=c;ctx.shadowBlur=14
   const radius=.68*pad.p.scale.x
   ctx.beginPath();discPath(p,radius);ctx.strokeStyle=c;ctx.lineWidth=6;ctx.stroke()
   ctx.beginPath()
   const bottom=discPath(p,radius*mul)
   ctx.strokeStyle='#24121b';ctx.lineWidth=10;ctx.stroke()
   ctx.strokeStyle=white;ctx.lineWidth=5;ctx.stroke()
   if(!hold&&Math.abs(next.s-sec)<=windowSec)drawGlow(x,y,r*1.3,c,studio?.23:.58,.43)
   ctx.restore()
   if(next.len&&!hold)text(next.len===1?'短桥':'长桥',x,bottom+30,28,white)
   if(next.burst&&!hold){
    for(let j=1;j<=3;j++){
     ctx.fillStyle=j<next.burst?'#4d5d64':j===next.burst?white:c
     ctx.beginPath();ctx.arc(x+(j-2)*19,bottom+19,j===next.burst?7:5,0,TAU);ctx.fill()
    }
   }
   if(!hold&&d>0){
    ctx.fillStyle=white;ctx.beginPath();ctx.moveTo(x-11,y-29);ctx.lineTo(x+11,y-29);ctx.lineTo(x,y-14);ctx.fill()
   }
  }
 }
 const accent=[lime,'#75deff','#ff79c3','#ffda4a'][phase]
 const wash=ctx.createLinearGradient(0,0,0,192)
 wash.addColorStop(0,'#0a0415f0');wash.addColorStop(1,'#0a041500')
 ctx.fillStyle=wash;ctx.fillRect(0,0,720,192)
 ctx.fillStyle='#ffffff3a';ctx.fillRect(33,110,654,5);ctx.fillStyle=accent;ctx.fillRect(33,110,654*cl(sec/limit),5)
 if(studio&&combo){
  text(combo,33,161,53+hit*6,lime,'left')
  const x=45+ctx.measureText(String(combo)).width
  text('COMBO',x,153,22,white,'left')
  for(let i=0;i<3;i++){
   ctx.fillStyle=combo>=[5,10,20][i]?lime:'#ffffff4d'
   ctx.fillRect(x+26*i,161,21,4)
  }
 }else{
  text(acts[phase],33,61,34,white,'left')
  text('STAGE  0'+(phase+1),35,92,21,accent,'left')
 }
 text(points(score),588,77,49+hit*4,white,'right')
 if(!studio){
  const milestone=combo>=20?20:combo>=10?10:5
  const n=notes[cursor-1-(combo-milestone)]
  const age=combo>=milestone&&n?sec-max(n.at,n.end):1
  award.medal(ctx,age<0?milestone-1:combo,previewAge??age,reducedMotion.matches?0:flash)
 }
 if(combo&&!studio){
  const scrim=ctx.createRadialGradient(89,338,6,89,338,97)
  scrim.addColorStop(0,'#130b20c4');scrim.addColorStop(1,'#130b2000')
  ctx.fillStyle=scrim;ctx.fillRect(0,240,190,200)
  if(energy)drawGlow(89,350,100,lime,energy*(.25+hit*.3))
  text(combo,89,355,76+hit*13,lime);text('COMBO',89,387,22)
  if(combo>=5){
   for(let i=0;i<3;i++){
    const x=67+i*22
    ctx.fillStyle=combo>=[5,10,20][i]?lime:'#ffffff4d'
    ctx.beginPath();ctx.moveTo(x,397);ctx.lineTo(x+7,405);ctx.lineTo(x,413);ctx.lineTo(x-7,405);ctx.fill()
   }
  }
 }
 if(b<-.08&&cursor===0){
  let count=Math.ceil(-b)
  text(count>3?'准备':count,360,460,count>3?52:92,lime)
  text('白圈收至碟边时点按',360,1160,31)
 }else if(!hold&&sec-stamp<.34){
  let k=cl((sec-stamp)/.34)
  ctx.save();ctx.globalAlpha=cl((1-k)*2)
  const labelY=(studio?1186:1119)-43*k
  text(msg,161,labelY,39+11*hit,combo?lime:'#ff7974');if(sub&&sub!=='正中')text(sub,161,labelY+40,27);ctx.restore()
 }
 if(!hold&&next&&next.b-b<1.68&&next.b>b){
  const line=review?1167:1206
  if(next.len)text(next.len===1?'短桥　按住一拍':'长桥　按住两拍',360,line,31,'#ffc0dd')
  else if(next.burst)text('三连点　● ● ●',360,line,31,'#63ffed')
 }
}
// UI samples use the real renderer and results layout without starting the
// audio clock, dispatching input, or writing a score to local storage.
let sampleFrame
function reviewPage(view,level=10){
 cancelAnimationFrame(sampleFrame)
 $('#levels').hidden=view!=='play'
 for(const button of document.querySelectorAll('#levels button'))button.setAttribute('aria-pressed',String(parseInt(button.textContent)===level))
 state=view
 notes=scoreNotes()
 const end=view==='end',count=end?notes.length:level
 cursor=best=combo=earned=streak=count
 score=0
 for(let i=0;i<count;i++){
  const n=notes[i]
  Object.assign(n,{grade:1,done:true,err:0,at:n.end,streak:i+1})
  score+=Math.round((n.len?1500:1000)*(1+(i+1)*.01))
 }
 actStart=gates.filter(k=>k<=count).map(k=>notes[k-1].end)
 const t=count?notes[count-1].end+(notes[count]?.b-notes[count-1].b===.5?.10:.21):notes[0].s-.22
 stamp=notes[count-1]?.end??-100;msg='PERFECT'
 newRecord=end
 highScore=score
 ui()
 $('#best').textContent=end?'示例成绩　'+points(score):'界面预览'
 const gameLink=remix?'?ui=0':'?ui=0&chart=classic'
 $('#switch a').href=gameLink
 $('#go').onclick=()=>{if(view==='pause')reviewPage('play',level);else location.search=gameLink}
 $('#again').onclick=()=>reviewPage('menu')
 $('#pause').onclick=()=>reviewPage('pause',level)
 $('#settings').hidden=true
 $('#sound').hidden=true
 if(view==='pause')$('#again').textContent='回首页'
 for(const tab of document.querySelectorAll('[data-view]'))tab.setAttribute('aria-pressed',String(tab.dataset.view===view))
 frame(t,0)
 if(view==='play'&&!reducedMotion.matches){
  // Show a complete reward with the gameplay paused on the same frame.
  let start
  function reward(now){
   start??=now
   const dt=Math.min(.62,(now-start)/1000)
   frame(t,0,dt)
   if(dt<.62)sampleFrame=requestAnimationFrame(reward)
  }
  sampleFrame=requestAnimationFrame(reward)
 }
}
if(review){
 for(const button of document.querySelectorAll('#levels button'))button.onclick=()=>reviewPage('play',parseInt(button.textContent))
 document.body.classList.add('review')
 $('#switch').hidden=false
 for(const tab of document.querySelectorAll('[data-view]'))tab.onclick=()=>reviewPage(tab.dataset.view)
 reviewPage(params.get('view')==='menu'?'menu':'end')
}else ui()
// Shed some 3D pixels after sustained slow frames. Keep the 2D timing
// overlay at native resolution and never reallocate during a scored jump.
let lastFrame=0,slowFrames=0,renderWidth=720
function adaptResolution(ms,s){
 const gap=ms-lastFrame
 lastFrame=ms
 if(!ms||document.hidden||!(state==='menu'||state==='play'&&s<1.95)){
  slowFrames=0;return
 }
 slowFrames=gap>36?slowFrames+1:max(0,slowFrames-1)
 if(slowFrames>=8&&renderWidth>405){
  renderWidth=renderWidth===720?540:405
  R.setSize(renderWidth,renderWidth*16/9,false)
  slowFrames=0
 }
}
function tick(ms){
 if(!manual&&state==='play')syncOutput()
 const s=state==='play'?time():frozen
 if(!manual)adaptResolution(ms,s)
 if(!manual&&state==='play')advance(s,frameCutoff(s))
 if(!manual&&(state==='play'||state==='menu'||refresh)){frame(s,ms);refresh=false}
 requestAnimationFrame(tick)
}
let manual=review
if(location.hash==='#qa')window.qa={read:()=>({state,combo,streak,score,earned,strays,cursor,notes:notes.length,acc:accuracy(),audio:buffer?.duration,holding:!!holding,releaseReady:!!holding&&canRelease(holding,time()),renderWidth,draw:R.info.render.calls,impactVisible:pulseMesh.visible,tier:award.tier(),stage:sceneMix,handFX:lightFX.read(),concert:concert?showConcert.read():undefined}),dance:s=>{const b=toBeat(danceTime(s)),m=motion(b,min(lastBeat,max(-1,b)))
  const event=contactAt(s)
  return {b,pose:m.pose,jump:m.jump,contact:event?.beat,departed:event?.departed,life:event?.life,compression:spring(event,s)}},get notes(){return notes},time,down,release,advance,
 step:s=>{manual=true;clockOverride=s;if(state==='play')advance(s)},seek:s=>{window.qa.step(s);frame(s,s*1000)},render:s=>frame(s,s*1000)}
if(!review)requestAnimationFrame(tick)
}
run().catch(e=>{console.error(e);$('#go').textContent='请使用支持 WebGL 的浏览器'})




