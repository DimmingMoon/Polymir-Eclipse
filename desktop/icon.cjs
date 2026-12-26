const fs=require('node:fs'),{Resvg}=require('@resvg/resvg-js')
const sizes=[16,24,32,48,64,128,256],header=Buffer.alloc(6+16*sizes.length)
header[2]=1;header[4]=sizes.length
let offset=header.length
const images=sizes.map((width,i)=>{
 const bytes=new Resvg(fs.readFileSync('ignis.svg'),{fitTo:{mode:'width',value:width}}).render().asPng()
 const j=6+16*i
 header[j]=header[j+1]=width%256;header[j+4]=1;header[j+6]=32
 header.writeUInt32LE(bytes.length,j+8);header.writeUInt32LE(offset,j+12)
 offset+=bytes.length
 return bytes
})
fs.writeFileSync('ignis.ico',Buffer.concat([header,...images]))
