import beats from './beats.json' with {type:'json'}
import tune from './tune.json' with {type:'json'}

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
// hint names the move an act introduces.
export const sections=[
 {b:0,  name:'侧耳',look:[0,0,0,0],energy:.05},
 {b:32, name:'入场',look:[0,0,0,0],energy:.5,hint:'变绿就狂点　越多越炸'},
 {b:64, name:'霓虹',look:[0,1,0,0],energy:.72},
 {b:96, name:'静场',look:[1,0,0,0],energy:.12},
 {b:112,name:'盘旋',look:[1,0,0,0],energy:.3},
 {b:164,name:'升天',look:[0,0,1,0],energy:1},
 {b:196,name:'天光',look:[0,0,0,1],energy:1},
 {b:228,name:'谢幕',look:[.7,0,.3,0],energy:.35}
]
export const sectionAt=b=>{let i=0;while(sections[i+1]?.b<=b)i++;return i}

// The whole chart is written by hand against the measured accents. Every press
// falls on a beat that can be heard; beats where the recording has nothing to
// answer the finger (16, 24, 104, 168, 203, 205, 207, 229, 238) stay empty.
// Where the drums run, the player simply taps at will.
//   b            tap              [b, n]        hold for n beats
//   mash(b,n,k)  as many taps as possible in n beats, k of them for a Perfect
// A frenzy always leaves a free beat before the next note.
const mash=(b,len=2,need=4)=>({b,len,need,mash:true})
const phrases=[
 // 侧耳: two-beat steps teach the ring, one bridge teaches the hold. Beats 30
 // and 31 drop out of the recording, so one long leap opens the chorus.
 0,2,4,6,[8,2],12,14,[15,2],18,19,20,21,[22,4],27,28,29,
 // 入场
 32,33,34,35,           [36,1],mash(38),        41,42,43,              [44,2],47,
 mash(48),51,           [52,1],54,55,           [56,2],59,             60,61,62,63,
 // 霓虹
 64,65,66,              68,69,70,71,            72,73,74,              mash(76),
 80,82,                 84,85,86,87,            [88,1],90,91,          92,93,94,
 // 静场: room to breathe, on two long bridges.
 96,[98,4],103,[106,4],111,
 // 盘旋: thin at first, denser every four bars, up to the long frenzy.
 112,114,115,           116,117,119,            120,121,[122,1],       124,125,126,127,
 128,129,131,           mash(132),135,          136,137,[138,1],       141,142,143,
 144,145,146,147,       mash(148),151,          152,153,154,155,
 // Everything stops for beats 161 to 163. The dancer hangs in the dark.
 mash(156,4,8),
 // 升天: the drop is a leap.
 164,166,167,           169,170,171,            [172,2],175,           176,177,179,
 mash(180),183,         184,185,186,187,        [188,1],190,191,       192,193,194,195,
 // 天光: all of it together.
 196,198,199,           mash(200),              204,206,               208,209,[210,1],
 212,213,214,215,       mash(216),219,          220,221,222,223,       mash(224),
 // 谢幕
 228,[230,4],235,236,[237,4],242,243
].map(x=>Array.isArray(x)?{b:x[0],len:x[1]}:typeof x==='number'?{b:x}:x)
// easy keeps every bridge and frenzy, halves the targets, and lifts every other
// step out of a walk, so most taps are two beats apart.
export function chart({easy=false,from=0,to=Infinity}={}){
 const step=i=>{
  const [a,n,z]=[phrases[i-1],phrases[i],phrases[i+1]]
  return n.b%2===1&&!n.len&&a&&z&&n.b-a.b-(a.len||0)<=1&&z.b-n.b<=1
 }
 const notes=phrases.filter((n,i)=>n.b>=from&&n.b<to&&!(easy&&step(i)))
  .map(n=>{
   const len=n.len||0,note={...n,len,s:toSec(n.b),end:toSec(n.b+len),done:false}
   if(n.mash){note.hits=0;if(easy)note.need=n.need/2}
   return note
  })
 // Tune every hit to the song. When a note would repeat, take the runner-up.
 let last=-1
 for(const n of notes){
  const i=2*Math.floor(n.b),first=+tune[i],second=+tune[i+1]
  last=n.tone=first===last?second:first
  n.second=n.tone===first?second:first
 }
 return notes
}
