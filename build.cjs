const fs=require('fs'),read=p=>fs.readFileSync(p)
const out=require('esbuild').buildSync({entryPoints:['game.js'],bundle:true,write:false,minify:true})
let html=read('base.html').toString()
for(let i=0;i<1;i++)html=html.replace('PLATE'+i,'data:image/webp;base64,'+read('assets/stage'+i+'.webp').toString('base64'))
let js=out.outputFiles[0].text.replace('BODYDATA',read('assets/drop.glb').toString('base64')).replace('SONGDATA',read('assets/drop.wav').toString('base64'))
fs.writeFileSync('index.html',html.replace('/*APP*/',()=>js))


