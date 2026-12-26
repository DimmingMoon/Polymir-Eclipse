'use strict'
let releaseCandidate=null,releaseMessage=''
function channelURL(text){
  const u=new URL(text)
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.pathname.endsWith('/releases.json'))throw Error()
  return u.href
}
async function validateRelease(envelope){
  const key=await crypto.subtle.importKey('spki',decode(releasePublicKey),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify'])
  const bytes=decode(envelope.payload)
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(envelope.signature),bytes))throw Error()
  const data=JSON.parse(new TextDecoder().decode(bytes))
  const file=mobile?data.files.android:data.files.windows
  if(!Number.isSafeInteger(data.build)||!/^\d[.0-9a-z-]{1,48}$/i.test(data.version)||
     !/^Polymir[\w.-]*\.(apk|exe)$/.test(file.file)||!Number.isSafeInteger(file.size)||file.size<=0||
     file.size>450000000||!/^[a-f0-9]{64}$/.test(file.sha256))throw Error()
  return {version:data.version,build:data.build,...file}
}
function releaseStatus(s){
  releaseMessage=s
  if(menu==='settings'&&section==='about')settings('about')
}
async function acceptRelease(d){
  if(d.channel!==store.channel)return
  try{
    const file=await validateRelease(JSON.parse(d.manifest))
    if(d.channel!==store.channel)return
    store.checked=Date.now();save()
    releaseCandidate=file.build>(window.ignis||mobile?22:10)?{...file,url:new URL(file.file,d.channel).href}:null
    if(releaseCandidate)toast('Доступна версия '+file.version)
    releaseStatus(releaseCandidate?'Новая версия '+file.version:'Обновлений нет')
  }catch{releaseStatus('Ошибка подписи или формата списка релизов.')}
}
function updatesPanel(){
  return group('Обновления приложения', '<section class="feed"><label>Адрес канала HTTPS<input id="feedURL" placeholder="https://…/releases.json" value="'+esc(store.channel||'')+'"></label><small>'+esc(releaseMessage||'Публичный канал не настроен. Для своего сервера укажите адрес подписанного списка релизов.')+'</small>'+
    commandButton('setFeed','Проверить','refresh-cw')+(store.channel?commandButton('removeFeed','Отключить','unlink'):'')+
    (releaseCandidate?commandButton('fetchRelease','Загрузить','download'):'')+'</section>'+
    (store.channel?toggle('autoCheck','Проверять раз в сутки','Установка новой версии требует подтверждения.'):''))
}
function checkReleases(){
  if(!store.channel)return
  send('manifest',{url:channelURL(store.channel)})
}
function releaseAction(a){
  if(a==='setFeed'){
    try{
      store.channel=channelURL($('#feedURL').value.trim());releaseCandidate=null;save()
      releaseStatus('Проверка…');checkReleases()
    }catch{toast('Нужен адрес HTTPS с окончанием /releases.json')}
  }else if(a==='removeFeed'){
    delete store.channel;delete store.checked;store.autoCheck=false;releaseCandidate=null;save();releaseStatus('')
  }else if(a==='fetchRelease'&&releaseCandidate){
    send('getRelease',{file:releaseCandidate});releaseStatus('Проверка пакета…')
  }else return false
  return true
}
