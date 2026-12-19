'use strict'
const defaultLinks=[
  {name:'YouTube',url:'https://youtube.com/'},
  {name:'Figma',url:'https://figma.com/'},
  {name:'Spotify',url:'https://open.spotify.com/'},
  {name:'Telegram',url:'https://web.telegram.org/'}
]
const quickLimit=8
function quickLinks(){
  if(!Array.isArray(store.quickLinks))return defaultLinks
  return store.quickLinks.filter(x=>publicUrl(x?.url)&&typeof x.name==='string'&&x.name.trim()).slice(0,quickLimit)
}
function quickIcon(url){
  const host=new URL(url).hostname.replace(/^www\./,'')
  const known=defaultLinks.find(x=>new URL(x.url).hostname===host)
  if(artworkCache.has(new URL(url).origin))return siteIcon(url)
  if(known)return icon(known.name.toLowerCase())
  return icon('link')
}
function drawQuick(){
  const links=quickLinks()
  $('#links').innerHTML='<section id="quickGrid">'+links.map(({name,url},i)=>
    '<button data-a="link:'+i+'" data-quick="'+i+'" title="'+esc(name+' · '+url)+'">'+quickIcon(url)+'<span>'+esc(name)+'</span></button>'
  ).join('')+'</section><section id="quickControls">'+
    (links.length<quickLimit?tool('quickNew','plus','Добавить'):'')+tool('quickManage','settings-2','Настроить')+'</section>'
  bindQuickDrag($('#quickGrid'))
  refreshQuickIcons()
  $('#quickGrid').oncontextmenu=e=>{
    const button=e.target.closest('[data-quick]')
    if(button){e.preventDefault();editQuick(+button.dataset.quick)}
  }
}
function commitQuick(next){
  const old=store.quickLinks
  store.quickLinks=next
  if(!save()){store.quickLinks=old;return}
  drawQuick()
  return true
}
function quickManager(){
  const links=quickLinks()
  const arrow=(a,i,n,label,disabled)=>'<button data-a="'+a+':'+i+'" title="'+label+'" aria-label="'+label+'" '+(disabled?'disabled':'')+'>'+icon(n)+'</button>'
  popup('Быстрые ссылки','<section class="quickManager"><small>Нажмите на сайт для изменения. Перетащите его или используйте стрелки для сортировки.</small>'+
    links.map(({name,url},i)=>'<section class="quickLine"><button data-a="quickEdit:'+i+'">'+quickIcon(url)+'<span>'+esc(name)+'<small>'+esc(new URL(url).host)+'</small></span></button>'+
      arrow('quickUp',i,'arrow-up','Переместить выше',i===0)+arrow('quickDown',i,'arrow-down','Переместить ниже',i===links.length-1)+btn('quickRemove:'+i,'trash-2','Удалить ссылку')+'</section>').join('')+
    '<section class="quickActions">'+tool('quickReset','rotate-cw','Сбросить')+
    (links.length<quickLimit?tool('quickNew','plus','Добавить'):tool('escape','check','Готово'))+'</section></section>','quick')
  bindQuickDrag($('.quickManager'),true)
}
function editQuick(i){
  const links=quickLinks(),item=links[i]
  if(!item&&links.length>=quickLimit)return quickManager()
  popup(item?'Изменить ссылку':'Новая ссылка','<section class="quickEdit">'+
    '<label>Название<input id="quickName" maxlength="48" autocomplete="off" placeholder="Например, Discord" value="'+esc(item?.name||'')+'"></label>'+
    '<label>Адрес сайта<input id="quickUrl" type="url" autocomplete="off" spellcheck="false" placeholder="discord.com" value="'+esc(item?.url||'')+'"></label>'+
    '<small id="quickError" role="alert"></small><section class="quickActions">'+
    (item?tool('quickRemove:'+i,'trash-2','Удалить'):tool('quickManage','arrow-left','К списку'))+
    '<button id="quickSave">'+icon('check')+'Сохранить</button></section></section>','quick')
  const name=$('#quickName'),address=$('#quickUrl')
  $('#quickSave').onclick=()=>{
    const raw=address.value.trim()
    let url
    try{
      if(!raw||/\s/.test(raw)||raw.includes('://')&&!/^https?:\/\//i.test(raw))throw Error()
      url=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw)
      if(!publicUrl(url.href)||(!url.hostname.includes('.')&&url.hostname!=='localhost'&&!url.hostname.startsWith('[')))throw Error()
    }catch{
      $('#quickError').textContent='Проверьте адрес. Например, https://discord.com/'
      address.focus();return
    }
    if(links.some((x,j)=>j!==i&&x.url===url.href)){
      $('#quickError').textContent='Такая ссылка уже есть.';return
    }
    const next=links.slice()
    next[item?i:links.length]={name:name.value.trim()||url.hostname.replace(/^www\./,''),url:url.href}
    if(commitQuick(next))quickManager()
  }
  name.onkeydown=e=>{if(e.key==='Enter')address.focus()}
  address.onkeydown=e=>{if(e.key==='Enter')$('#quickSave').click()}
  name.focus();name.select()
}
function quickAction(a,v){
  if(!a.startsWith('quick'))return false
  const i=Number(v),links=quickLinks()
  switch(a){
    case 'quickManage':quickManager();break
    case 'quickNew':editQuick(-1);break
    case 'quickEdit':editQuick(i);break
    case 'quickUp':case 'quickDown':{
      const j=i+(a==='quickUp'?-1:1)
      if(!links[i]||!links[j])break
      const next=links.slice()
      ;[next[i],next[j]]=[next[j],next[i]]
      if(commitQuick(next))quickManager()
      break
    }
    case 'quickReset':case 'quickRemove':{
      const reset=a==='quickReset'
      popup(reset?'Вернуть стандартные ссылки?':'Удалить ссылку?',
        '<p>'+esc(reset?'Ваш список заменят YouTube, Figma, Spotify и Telegram.':links[i].name)+'</p><section class="quickActions">'+tool('quickManage','arrow-left','Отмена')+'<button id="quickConfirm">'+(reset?'Сбросить':'Удалить')+'</button></section>','quick')
      $('#quickConfirm').onclick=()=>{if(commitQuick(reset?defaultLinks:links.filter((_,j)=>i!==j)))quickManager()}
      break
    }
    default:return false
  }
  return true
}
