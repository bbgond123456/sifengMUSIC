// Play the whole song in real time on the audio clock. Drawing is stubbed,
// so this measures drift and scheduling rather than the speed of the GPU.
const launch=require('./browser.cjs'),assert=require('node:assert/strict')
;(async()=>{
 const br=await launch(),p=await br.newPage({viewport:{width:390,height:844},hasTouch:true})
 p.on('pageerror',e=>console.log('err',e.message))
 await p.addInitScript(()=>{for(const k of ['drawElements','drawArrays','drawElementsInstanced'])WebGL2RenderingContext.prototype[k]=()=>{}})
 await launch.openGame(p)
 await p.waitForSelector('#go:enabled')
 await p.tap('#go');await p.waitForFunction(()=>window.qa?.read().state==='play')
 const result=await p.evaluate(()=>new Promise(resolve=>{
  const events=qa.notes.flatMap(n=>[[n.s,'keydown'],[n.end+(n.len?.01:.03),'keyup']]).sort((a,b)=>a[0]-b[0])
  const t0=performance.now(),s0=qa.time();let frames=0,drift=0
  function step(){
   frames++
   if(qa.read().state==='play')drift=Math.max(drift,Math.abs((performance.now()-t0)/1000-(qa.time()-s0)))
   while(events.length&&events[0][0]<=qa.time())dispatchEvent(new KeyboardEvent(events.shift()[1],{code:'Space'}))
   if(qa.read().state==='end'){
    const errors=qa.notes.filter(n=>n.err!=null).map(n=>n.err*1000).sort((a,b)=>a-b)
    resolve({...qa.read(),frames,seconds:(performance.now()-t0)/1000,driftMs:drift*1000,medianLate:errors[errors.length>>1],maxLate:errors.at(-1)})
   }else requestAnimationFrame(step)
  }
  step()
 }))
 console.log(result)
 assert.equal(result.combo,result.notes)
 await br.close()
})().catch(e=>{console.log(e.message);process.exit(1)})
