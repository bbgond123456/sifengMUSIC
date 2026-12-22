const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs')
;(async()=>{
 fs.mkdirSync('check/f',{recursive:true})
 const br=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const p=await br.newPage({viewport:{width:720,height:1280}})
 p.on('pageerror',e=>console.log(e.message))
 await p.addInitScript(()=>{
 window.now=0
 window.AudioContext=class extends OfflineAudioContext{
  constructor(){super(2,44100*17,44100);window.renderAudio=this}
  get currentTime(){return window.now}
  async resume(){}
 }
 })
 await p.goto(require('url').pathToFileURL(path.resolve('index.html')).href+'#qa')
 await p.click('#go',{timeout:6000});await p.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:6000})
 let notes=await p.evaluate(()=>qa.notes),events=notes.flatMap(n=>[[n.s,'down'],[n.end+.01,'up']])
 for(let i=0;i<480;i++){
 const t=i/30,todo=[];while(events.length&&events[0][0]<=t+1e-6)todo.push(events.shift())
 await p.evaluate(([todo,t])=>{for(let [s,k] of todo){window.now=s+.08;qa.seek(s);if(k=='down')qa.down('auto');else qa.release('auto')}window.now=t+.08;qa.seek(t)},[todo,t])
 await p.screenshot({path:'check/f/'+i+'.jpg',quality:94})
 if(i%90===0)console.log('frame',i)
 }
 console.log(await p.evaluate(()=>qa.read()))
 let audio=await p.evaluate(async()=>{
 let buf=await renderAudio.startRendering(),out=new Int16Array(44100*16*2)
 for(let k=0;k<2;k++){
 const v=buf.getChannelData(k)
 for(let i=0;i<44100*16;i++)out[2*i+k]=Math.round(32766*Math.max(-1,Math.min(1,v[i+Math.round(44100*.086)])))
 }
 let str='',bytes=new Uint8Array(out.buffer)
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return btoa(str)
 })
 fs.writeFileSync('check/sound.raw',Buffer.from(audio,'base64'))
 await br.close()
})().catch(e=>{console.log(e.message);process.exit(1)})
