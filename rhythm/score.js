import beats from './beats.json' with {type:'json'}

// 244 measured beats. The recording speeds up from 128 to 130.7 BPM, so
// every beat keeps its own time and half beats interpolate between them.
export const lastBeatIndex=beats.length-1
export const songEnd=116.2
const segment=i=>Math.max(0,Math.min(lastBeatIndex-1,i))
export function toSec(beat){
 const i=segment(Math.floor(beat))
 return beats[i].time+(beat-i)*(beats[i+1].time-beats[i].time)
}
export function toBeat(sec){
 let lo=0,hi=lastBeatIndex-1
 while(lo<hi){const m=lo+hi+1>>1;if(beats[m].time<=sec)lo=m;else hi=m-1}
 return lo+(sec-beats[lo].time)/(beats[lo+1].time-beats[lo].time)
}
export function weight(beat){
 const i=Math.max(0,Math.min(lastBeatIndex,Math.floor(beat)))
 if(beat%1)return .3+.003*beats[i].half
 const {bass,attack}=beats[i]
 return Math.min(1,.12+.0028*bass+.0052*attack+(i%4===0?.18:0))
}
// look: night, neon, sunrise and daylight treatments of the gold ear canal.
export const sections=[
 {b:0,  name:'侧耳',look:[0,0,0,0],energy:.05},
 {b:32, name:'入场',look:[0,0,0,0],energy:.5},
 {b:64, name:'霓虹',look:[0,1,0,0],energy:.72},
 {b:96, name:'静场',look:[1,0,0,0],energy:.12},
 {b:112,name:'盘旋',look:[1,0,0,0],energy:.3},
 {b:164,name:'升天',look:[0,0,1,0],energy:1},
 {b:196,name:'天光',look:[0,0,0,1],energy:1},
 {b:228,name:'谢幕',look:[0,0,0,1],energy:.35}
]
export const sectionAt=b=>{let i=0;while(sections[i+1]?.b<=b)i++;return i}

// Fixed phrases, written as beat or [beat, hold length].
const phrases={
 // Two-beat steps teach the ring, one bridge teaches the hold. Beats 30
 // and 31 drop out of the recording, so one long leap opens the chorus.
 0:[0,2,4,5,6,[8,2],12,13,14,15,[16,1],18,19,20,21,22,[24,2],27,28,29],
 32:[32,33,34,35,[36,1],38,38.5,39,40,41,42,43,[44,2],47,48,48.5,49,50,50.5,51,[52,1],54,54.5,55,[56,2],59],
 96:[96,[98,4],104,[106,4]],
 // Everything stops for beats 161 to 163. The dancer hangs in the dark.
 156:[156,156.5,157,157.5,158,159,160],
 224:[224,224.5,225,225.5,226,226.5,227],
 228:[228,229,[230,4],236,237,[238,4],242.5,243]
}
// Bars between the fixed phrases pick the pattern that lands on the
// strongest measured accents. Repeats cost points, so phrases keep changing.
const P={
 walk:[0,1,2,3],late:[0,1,2,2.5,3],early:[0,.5,1,2,3],middle:[0,1,1.5,2,3],
 lift:[0,1,2,3,3.5],short:[0,[1,1],3],push:[0,1.5,2,3],pull:[0,1,2.5,3],
 long:[0,[1,2]],pair:[0,.5,1,2,2.5,3],roll:[0,1,1.5,2,2.5,3],rush:[0,.5,1,1.5,2,3],
 drive:[0,1,2,2.5,3,3.5]
}
const plan=[
 [60,96,['walk','late','middle','short','walk','late','long','early','roll']],
 [112,128,['walk','late','short','middle']],
 [128,144,['late','early','lift','short','pull','middle']],
 [144,156,['pair','roll','drive','rush']],
 [164,196,['push','pull','late','pair','short','roll','middle','long','drive']],
 [196,224,['pull','push','roll','drive','short','pair','rush','late','long']]
]
function accent(b){
 const i=Math.floor(b),{attack,half,bass}=beats[Math.min(lastBeatIndex,i)]
 return b%1?half:attack+.15*bass
}
function pickBar(bar,names,used){
 let best,top=-Infinity
 for(const name of names){
  const hits=P[name].flatMap(x=>Array.isArray(x)?[bar+x[0],bar+x[0]+x[1]]:[bar+x])
  const mean=hits.reduce((sum,b)=>sum+accent(b),0)/hits.length
  const recent=used.lastIndexOf(name),gap=recent<0?9:used.length-recent
  const value=mean+1.6*hits.length-(gap<2?60:gap<4?14:gap<6?5:0)-4*used.filter(n=>n===name).length
  if(value>top){top=value;best=name}
 }
 used.push(best);return best
}
function fullChart(){
 const list=Object.values(phrases).flat()
 for(const [from,to,names] of plan){
  const used=[]
  for(let bar=from;bar<to;bar+=4)
   for(const x of P[pickBar(bar,names,used)])list.push(Array.isArray(x)?[bar+x[0],x[1]]:bar+x)
 }
 return list.map(x=>Array.isArray(x)?x:[x,0]).sort((a,b)=>a[0]-b[0])
}
// easy keeps every bridge and drops the half beats.
export function chart({easy=false,from=0,to=Infinity}={}){
 const notes=fullChart().filter(([b])=>b>=from&&b<to&&!(easy&&b%1&&b<242))
  .map(([b,len])=>({b,len,s:toSec(b),end:toSec(b+len),done:false}))
 // Number the taps inside each run of half beats, for the cue dots.
 for(let i=0;i<notes.length;){
  let j=i
  while(!notes[j].len&&notes[j+1]&&!notes[j+1].len&&notes[j+1].b-notes[j].b===.5)j++
  if(j>i)for(let k=i;k<=j;k++){notes[k].burst=k-i+1;notes[k].run=j-i+1}
  i=j+1
 }
 return notes
}
