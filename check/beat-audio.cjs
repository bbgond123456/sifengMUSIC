// Render the shipping mix without any taps. Every main pulse must already
// have been scheduled from the music origin before the first frame.
const launch=require('./browser.cjs'),assert=require('node:assert/strict')
const fs=require('node:fs'),beats=require('../rhythm/beats.json')
;(async()=>{
 const br=await launch()
 try{
  const p=await br.newPage()
  await p.addInitScript(()=>{
   window.requestAnimationFrame=()=>0
   window.starts=[]
   const start=AudioBufferSourceNode.prototype.start
   AudioBufferSourceNode.prototype.start=function(when,...args){
    starts.push({when,duration:this.buffer.duration})
    return start.call(this,when,...args)
   }
   window.AudioContext=class extends OfflineAudioContext{
    constructor(){super(2,17*44100,44100);window.mix=this}
    async resume(){}
   }
  })
  const classic=process.argv.includes('--classic')
  await launch.openGame(p,classic?'?chart=classic':'')
  await p.waitForFunction(()=>!!window.qa,null,{polling:50,timeout:90000})
  await p.evaluate(()=>{qa.step(0);document.querySelector('#go').click()})
  await p.waitForFunction(()=>qa.read().state==='play',null,{polling:50})
  const {starts,notes}=await p.evaluate(()=>({starts,notes:qa.notes}))
  const origin=starts.find(s=>s.duration===16).when
  const pulses=starts.filter(s=>Math.abs(s.duration-.085)<.0001)
  assert.equal(pulses.length,28)
  for(const [i,s] of pulses.entries())assert.ok(Math.abs(s.when-origin-beats[i].time)<1/44100)
  assert.equal(notes.length,classic?24:26)
  assert.equal(notes.filter(n=>n.len).length,classic?2:4)
  const expected=b=>b%1?(beats[Math.floor(b)].time+beats[Math.ceil(b)].time)/2:beats[b].time
  assert.ok(notes.every(n=>n.s===expected(n.b)&&n.end===expected(n.b+n.len)))
  const halves=notes.filter(n=>n.b%1)
  const hats=starts.filter(s=>s.when>=origin+beats[0].time&&Math.abs(s.duration-.09)<.0001)
  assert.equal(hats.length,halves.length)
  for(const [i,h] of hats.entries())assert.ok(Math.abs(h.when-origin-halves[i].s)<1/44100)
  console.log('28 pulses on the music clock,',notes.length,'targets,',halves.length,'half beats.')
  if(process.argv.includes('--schedule-only'))return
  const raw=await p.evaluate(async origin=>{
   const audio=await mix.startRendering()
   const pcm=new Int16Array(44100*16*2)
   const offset=Math.round(44100*(origin+.006))
   for(let ch=0;ch<2;ch++){
    const v=audio.getChannelData(ch)
    for(let i=0;i<44100*16;i++)pcm[i*2+ch]=Math.round(32766*Math.max(-1,Math.min(1,v[i+offset])))
   }
   let s=''
   const bytes=new Uint8Array(pcm.buffer)
   for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
   return btoa(s)
  },origin)
  const bytes=Buffer.from(raw,'base64')
  assert.ok(bytes.some(v=>v!==0))
  fs.writeFileSync('check/guide.raw',bytes)
  console.log('Rendered check/guide.raw.')
 }finally{await br.close()}
})().catch(e=>{console.error(e);process.exit(1)})
