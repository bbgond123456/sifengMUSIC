// Capture a perfect run. node check/movie.cjs frames <from> <to> | audio
// With OPENING=1 the run includes the opening, from -11 seconds.
const launch=require('./browser.cjs'),fs=require('fs'),[,,mode,from=0,to=116.2]=process.argv,FPS=30,lead=process.env.OPENING?11:0
;(async()=>{
 fs.mkdirSync('check/f',{recursive:true})
 const br=await launch(),p=await br.newPage({viewport:{width:540,height:960}})
 p.on('pageerror',e=>console.log(e.message))
 await p.addInitScript(lead=>{
  window.now=0
  // A steady fake frame clock keeps the 3D at full resolution on slow machines.
  let ms=0;window.requestAnimationFrame=f=>setTimeout(()=>f(ms+=16),60)
  // OscillatorNode.start() without a time means zero in an offline context.
  const start=OscillatorNode.prototype.start
  OscillatorNode.prototype.start=function(t){return start.call(this,t??window.now)}
  window.AudioContext=class extends OfflineAudioContext{
   constructor(){super(2,44100*(118+lead),44100);window.renderAudio=this}
   get currentTime(){return window.now}
   async resume(){}
  }
 },lead)
 await launch.openGame(p);await p.waitForSelector('#go:enabled',{timeout:60000})
 if(lead)await p.evaluate(()=>qa.opening());else await p.click('#go',{timeout:60000})
 await p.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:90000})
 await p.evaluate(lead=>{
  window.todo=qa.notes.flatMap(n=>[[n.s,1],[n.end+.001,0],...Array.from({length:Math.max(0,n.len-1)},(_,j)=>[qa.toSec(n.b+j+1),2])]).sort((a,b)=>a[0]-b[0])
  window.goto=t=>{while(todo.length&&todo[0][0]<=t){const [s,k]=todo.shift();window.now=s+.086+lead;qa.step(s);if(k===1)qa.down('auto');else if(k===0)qa.release('auto')}window.now=t+.086+lead}
 },lead)
 if(mode==='frames'){
  for(let i=Math.round(from*FPS);i<Math.round(to*FPS);i++){
   await p.evaluate(t=>{goto(t);qa.seek(t)},i/FPS)
   await p.screenshot({path:'check/f/'+i+'.jpg',quality:92})
  }
 }else{
  const audio=await p.evaluate(async lead=>{
   goto(116.3);console.log(qa.read().score)
   const buf=await renderAudio.startRendering(),n=Math.round(44100*(116.2+lead)),out=new Float32Array(n*2)
   for(let k=0;k<2;k++){const v=buf.getChannelData(k);for(let i=0;i<n;i++)out[2*i+k]=v[i+Math.round(44100*.086)]}
   let str='';const bytes=new Uint8Array(out.buffer)
   for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
   return btoa(str)
  },lead)
  fs.writeFileSync('check/sound.f32',Buffer.from(audio,'base64'))
 }
 console.log(await p.evaluate(()=>JSON.stringify(qa.read())))
 await br.close()
})().catch(e=>{console.log(e.message);process.exit(1)})
