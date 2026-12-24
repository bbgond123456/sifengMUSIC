import beats from './beats.json'

export const lastKick=beats.length-1
const segment=i=>Math.max(0,Math.min(lastKick-1,i))
// Extend only for the countdown and the final jump. The animation and
// half-beats interpolate between the same measured transients as the music.
export function toSec(beat){
 const i=segment(Math.floor(beat))
 return beats[i].time+(beat-i)*(beats[i+1].time-beats[i].time)
}
export function toBeat(sec){
 let i=0
 while(i<lastKick-1&&beats[i+1].time<=sec)i++
 return i+(sec-beats[i].time)/(beats[i+1].time-beats[i].time)
}
export function weight(beat){
 if(!Number.isInteger(beat))return .42
 const {bass,attack}=beats[beat]
 // Keep the four-beat phrase but also follow the actual snare and bass accents.
 return Math.min(1,.004*bass+.005*attack+(beat%4===0?.24:0))
}
// Each burst is a triplet of taps spaced half a beat apart. The outer
// taps stay on the measured kicks. Short bridges replace one tap each.
export function chart(last,fast,remix=false){
 const notes=[]
 for(let b=0;b<=last;){
  const len=b===12||b===24?2:remix&&(b===4||b===20)?1:0
  notes.push({b,len,s:toSec(b),end:toSec(b+len),done:false})
  b+=len+1
  if(remix?[7,17,19,23].includes(b):fast&&(b===19||b===22)){
   const s=toSec(b-.5)
   notes.push({b:b-.5,len:0,s,end:s,done:false})
  }
 }
 if(remix)for(let i=1;i<notes.length-1;i++){
  if(notes[i].b%1)for(let j=-1;j<=1;j++)notes[i+j].burst=j+2
 }
 return notes
}
