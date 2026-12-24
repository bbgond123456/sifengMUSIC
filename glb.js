import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// GLTFLoader reads embedded images back through blob: URLs. Sandboxed previews
// and strict pages refuse those, so decode the bytes directly instead.
class EmbeddedImages{
 constructor(parser){
  const cache=new Map()
  parser.loadImageSource=(index,loader)=>{
   if(cache.has(index))return cache.get(index).then(t=>t.clone())
   const {bufferView,mimeType}=parser.json.images[index]
   const texture=parser.getDependency('bufferView',bufferView).then(async bytes=>{
    const blob=new Blob([bytes],{type:mimeType})
    // The loader picks bitmaps only where the browser honours these options.
    const image=loader.isImageBitmapLoader?
     await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'}):await picture(blob)
    const t=new T.Texture(image)
    t.needsUpdate=true;t.userData.mimeType=mimeType
    return t
   }).catch(error=>{console.error('Could not decode image '+index,error);throw error})
   cache.set(index,texture)
   return texture
  }
 }
 get name(){return 'EMBEDDED_IMAGES'}
}
const picture=blob=>new Promise((resolve,reject)=>{
 const reader=new FileReader()
 reader.onerror=reject
 reader.onload=()=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=reader.result}
 reader.readAsDataURL(blob)
})
export function loadModel(base64){
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
 return new GLTFLoader().register(parser=>new EmbeddedImages(parser)).parseAsync(bytes.buffer,'')
}
