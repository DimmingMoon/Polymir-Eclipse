'use strict'
const http=require('node:http'),os=require('node:os'),crypto=require('node:crypto')
const fs=require('node:fs'),path=require('node:path')
const {app,safeStorage}=require('electron')
const port=47831,limit=1024*1024
const hosts=()=>Object.entries(os.networkInterfaces()).sort(([a],[b])=>Number(/tun|vpn|virtual/i.test(a))-Number(/tun|vpn|virtual/i.test(b)))
  .flatMap(([,items])=>items).filter(i=>i.family==='IPv4'&&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)).map(i=>i.address)
function seal(key,data){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-128-gcm',key,iv)
  cipher.setAAD(Buffer.from('polymir-v1/pc'))
  return Buffer.concat([iv,cipher.update(JSON.stringify(data),'utf8'),cipher.final(),cipher.getAuthTag()])
}
function open(key,bytes){
  const decipher=crypto.createDecipheriv('aes-128-gcm',key,bytes.subarray(0,12))
  decipher.setAAD(Buffer.from('polymir-v1/android'))
  decipher.setAuthTag(bytes.subarray(-16))
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString())
}
module.exports=function sync(send){
  const file=path.join(app.getPath('userData'),'polymir-pair')
  let generation=0,server,ip,key,snapshot={marks:[],removed:[],tabs:[]}
  const recent=new Map()
  function status(error=''){
    send({sync:{hosts:hosts(),code:server?.listening?ip+' '+key.toString('base64url'):'',error}})
  }
  function stop(){
    if(server){server.close();server.closeAllConnections();server=null}
    key=null;recent.clear()
  }
  function start(address,secret){
    if(!hosts().includes(address)&&address!=='127.0.0.1')return status('Адрес ПК изменился. Выберите сеть повторно.')
    stop();ip=address;key=secret
    const listener=http.createServer({requestTimeout:8000,headersTimeout:5000},async(req,res)=>{
      try{
        if(req.method!=='POST'||req.url!=='/v1'||req.headers.origin||req.headers['content-type']!=='application/octet-stream')throw Error()
        const parts=[];let n=0
        for await(const part of req){n+=part.length;if(n>limit)throw Error();parts.push(part)}
        if(server!==listener||n<28)throw Error()
        const bytes=Buffer.concat(parts),nonce=bytes.subarray(0,12).toString('base64')
        const data=open(key,bytes),now=Date.now()
        for(const [k,v] of recent)if(v<now)recent.delete(k)
        if(recent.has(nonce)||!Number.isFinite(data.time)||Math.abs(data.time-now)>300000)throw Error()
        recent.set(nonce,now+610000)
        const response=seal(key,{nonce,snapshot})
        if(response.length>limit)throw Error()
        send({peer:data.snapshot})
        res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'})
        res.end(response)
      }catch{res.writeHead(403);res.end()}
    })
    server=listener
    listener.on('error',()=>{if(listener===server){stop();status('Не удалось открыть порт 47831. Проверьте адрес и другие окна Polymir.')}})
    listener.listen(port,address,async()=>{
      if(server!==listener)return
      try{
        const encrypted=await safeStorage.encryptStringAsync(ip+' '+key.toString('base64url'))
        if(server!==listener)return
        fs.writeFileSync(file+'.new',encrypted)
        fs.renameSync(file+'.new',file)
        status()
      }catch{if(server===listener){stop();status('Не удалось сохранить ключ на ПК.')}}
    })
  }
  return async(type,msg)=>{
    if(type==='syncStart'||type==='syncStop')generation++
    if(type==='syncInit'){
      if(!server&&fs.existsSync(file)){
        const init=generation
        try{const [host,token]=(await safeStorage.decryptStringAsync(fs.readFileSync(file))).result.split(' ')
          if(generation!==init||server)return
          return start(host,Buffer.from(token,'base64url'))
        }catch{return status('Создайте новый код сопряжения.')}
      }
      status()
    }
    if(type==='syncStart')start(msg.host,crypto.randomBytes(16))
    if(type==='syncStop'){stop();fs.rmSync(file,{force:true});status()}
    if(type==='syncData')snapshot=msg.snapshot
  }
}
