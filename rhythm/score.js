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
// hint names the move an act introduces.
export const sections=[
 {b:0,  name:'侧耳',look:[0,0,0,0],energy:.05},
 {b:32, name:'入场',look:[0,0,0,0],energy:.5},
 {b:64, name:'霓虹',look:[0,1,0,0],energy:.72,hint:'绿碟　按下就往上滑'},
 {b:96, name:'静场',look:[1,0,0,0],energy:.12,hint:'先听一遍　再照着打'},
 {b:112,name:'盘旋',look:[1,0,0,0],energy:.3, hint:'橙桥　能点多快点多快'},
 {b:164,name:'升天',look:[0,0,1,0],energy:1},
 {b:196,name:'天光',look:[0,0,0,1],energy:1},
 {b:228,name:'谢幕',look:[0,0,0,1],energy:.35}
]
export const sectionAt=b=>{let i=0;while(sections[i+1]?.b<=b)i++;return i}

// The whole chart is written by hand against the measured accents.
//   b            tap              [b, n]        hold for n beats
//   up(b)        tap and swipe, then a two-beat leap
//   echo(b)      answers the same rhythm heard four beats earlier
//   mash(b,n,k)  k taps in n beats, at any speed
const up=b=>({b,flick:true}),echo=b=>({b,echo:true}),mash=(b,len,need)=>({b,len,need,mash:true})
const phrases=[
 // 侧耳: two-beat steps teach the ring, one bridge teaches the hold. Beats 30
 // and 31 drop out of the recording, so one long leap opens the chorus.
 0,2,4,6,[8,2],12,14,15,[16,1],18,19,20,21,22,[24,2],27,28,29,
 // 入场
 32,33,34,35,[36,1],38,38.5,39,40,41,42,43,[44,2],47,48,48.5,49,50,50.5,51,[52,1],54,54.5,55,[56,2],59,
 60,61,62,
 // 霓虹: every phrase runs into a leap, the last time into two in a row.
 64,65,up(66),          68,69,70,71,            72,73,up(74),          76,76.5,77,up(78),
 up(80),up(82),         84,85,85.5,87,          [88,1],90,91,91.5,     92,93,up(94),
 // 静场: beats 96 to 99 and 104 to 107 are for listening.
 echo(100),echo(101),echo(102),
 echo(108),echo(109),echo(109.5),echo(110),
 // 盘旋: thin at first, denser every four bars, up to the long charge.
 112,114,115,           116,117,119,            120,[122,1],           124,125,126,127.5,
 128,129,130,131,       mash(132,2,5),135,      136,137,[138,1],       140,141,141.5,143,
 144,145,145.5,146,147, 148,149,149.5,up(150),  152,152.5,153,154,154.5,155,
 // Everything stops for beats 161 to 163. The dancer hangs in the dark.
 mash(156,4,10),
 // 升天: the drop is a leap.
 up(164),166,167,       168,169,170.5,171,      [172,2],175,175.5,     176,177,177.5,178.5,
 up(180),182,183,183.5, 184,184.5,185,186,187,  [188,1],190,190.5,191, 192,193,up(194),
 // 天光: all of it together.
 196,197.5,198,199,     200,201,201.5,202,203,  204,205,205.5,206,207,207.5, 208,209,209.5,[210,1],
 212,213,213.5,up(214), mash(216,2,5),219,219.5, 220,221,222,222.5,223, 224,224.5,225,up(226),
 // 谢幕
 228,229,[230,4],236,237,[238,4],242.5,243
].map(x=>Array.isArray(x)?{b:x[0],len:x[1]}:typeof x==='number'?{b:x}:x)
// The dancer rides these stretches with a hand to the ear, nothing to press.
export const listenBeats=4
export const listens=[96,104]

// easy keeps every bridge and leap, drops the half beats and asks for fewer taps.
export function chart({easy=false,from=0,to=Infinity}={}){
 const notes=phrases.filter(({b})=>b>=from&&b<to&&!(easy&&b%1&&b<242))
  .map(n=>{
   const len=n.len||0,note={...n,len,s:toSec(n.b),end:toSec(n.b+len),done:false}
   if(n.mash){note.hits=0;if(easy)note.need=Math.ceil(n.need*.6)}
   return note
  })
 // Number the taps inside each run of half beats, for the cue dots.
 const plain=n=>n&&!n.len&&!n.echo
 for(let i=0;i<notes.length;){
  let j=i
  while(plain(notes[j])&&plain(notes[j+1])&&notes[j+1].b-notes[j].b===.5)j++
  if(j>i)for(let k=i;k<=j;k++){notes[k].burst=k-i+1;notes[k].run=j-i+1}
  i=j+1
 }
 return notes
}
