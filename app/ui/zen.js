'use strict'
const zenThemes=['Zen Dark','Zen Light','Zen Sakura']
const classicThemes=['Затмение','Мрамор','AMOLED']

function applyZen(){
  const scene=zenThemes.includes(store.theme)?store.theme.slice(4).toLowerCase():''
  if(scene)body.dataset.scene=scene
  else delete body.dataset.scene
  body.classList.toggle('live',!!(scene&&store.live&&store.motion&&!store.wall))
  body.classList.toggle('dimScene',!!store.dim)
  const control=$('#theme')
  control.dataset.a=scene?'section:look':'light'
  control.title=scene?'Оформление':'Приглушить свет'
  control.setAttribute('aria-label',control.title)
  control.innerHTML=scene?icon('settings-2'):''
  $('#query button').innerHTML=icon(scene?'arrow-right':'arrow-up-right')
}
function spaceMenu(){
  flyout('spaces','Пространства',spaces.map(([symbol,name],i)=>
    '<button data-a="space:'+i+'" aria-current="'+(i===space)+'">'+icon(symbol)+name+
    '<small>'+tabs.filter(t=>t.space===i).length+'</small>'+(i===space?icon('check'):'')+'</button>').join(''))
}

let hintField,hintTimer,hintRequest=0,hintIndex=-1,hintRows=[]
function hintBox(field){
  return $(field.id==='search'?'#matches':'#addressHints')
}
function hideHints(){
  clearTimeout(hintTimer)
  hintRequest++
  if(!hintField)return
  const box=hintBox(hintField)
  hintField.setAttribute('aria-expanded','false')
  hintField.removeAttribute('aria-activedescendant')
  hintField=null
  box.hidden=true
  box.replaceChildren()
  if(box.id==='addressHints')layout()
}
function placeHints(){
  const box=$('#addressHints')
  if(box.hidden)return
  const rect=$('#url').getBoundingClientRect()
  Object.assign(box.style,{left:rect.left+'px',width:rect.width+'px',top:rect.bottom+5+'px'})
  layout()
}
function drawHints(extra=[]){
  const field=hintField, box=hintBox(field)
  const q=field.value.trim().toLowerCase()
  const sources=[...quickLinks(),
    {name:'YouTube Music',url:'https://music.youtube.com/'},
    {name:'YouTube Studio',url:'https://studio.youtube.com/'}]
  if(!current.secret)sources.push(...store.marks,...visits)
  const rows=[],seen=new Set()
  const limit=field.id==='search'?3:6
  for(const entry of sources){
    const name=String(entry.name||entry.title||entry.url)
    const host=new URL(entry.url).hostname.replace(/^www\./,'')
    if(![name,entry.url.replace(/^https?:\/\//,'')].some(s=>s.toLowerCase().includes(q)))continue
    if(seen.has(entry.url))continue
    seen.add(entry.url)
    rows.push({name,host,value:entry.url,svg:host.endsWith('.youtube.com')?icon('youtube'):quickIcon(entry.url)})
    if(rows.length===limit)break
  }
  for(const name of extra){
    if(typeof name==='string'&&name.length<160&&!rows.some(r=>r.name.toLowerCase()===name.toLowerCase()))
      rows.push({name,value:name,svg:icon('search')})
  }
  if(rows.length<limit)rows.push({name:'Искать «'+field.value.trim()+'»',value:field.value,svg:icon('search')})
  hintRows=rows.slice(0,limit)
  hintIndex=-1
  field.removeAttribute('aria-activedescendant')
  box.innerHTML=hintRows.map((row,i)=>'<div id="hint'+i+'" role="option" aria-selected="false" data-index="'+i+'">'+row.svg+
    '<b>'+esc(row.name)+'</b><small>'+esc(row.host||'')+'</small></div>').join('')
  box.hidden=false
  field.setAttribute('aria-expanded','true')
  placeHints()
}
function receiveHints(d){
  if(hintField&&store.onlineHints&&!current.secret&&d.suggest===hintRequest&&hintIndex<0&&Array.isArray(d.items))drawHints(d.items.slice(0,6))
}
function initZen(){
  body.insertAdjacentHTML('beforeend','<div id="addressHints" role="listbox" hidden></div>')
  $('#weather').innerHTML=Array.from({length:44},(_,i)=>
    '<i style="left:'+((i*37)%100)+'%;--delay:-'+(i*2.7)+'s;--speed:'+(10+i%9)+'s;--level:'+(i*17%48)+'%"></i>').join('')
  window.addEventListener('resize',placeHints)
  for(const field of window.ignis?[$('#search'),$('#url')]:[$('#search')]){
    const box=hintBox(field)
    field.setAttribute('role','combobox')
    field.setAttribute('aria-autocomplete','list')
    field.setAttribute('aria-expanded','false')
    field.setAttribute('aria-controls',box.id)
    field.addEventListener('blur',()=>{if(hintField===field)hideHints()})
    field.addEventListener('input',()=>{
      hideHints()
      const query=field.value.trim()
      if(!query||query.length>160||field!==document.activeElement)return
      hintField=field
      drawHints()
      if(window.ignis&&store.onlineHints&&!current.secret&&query.length>=2&&/^[\p{L}\p{N} -]+$/u.test(query)){
        const request=hintRequest
        hintTimer=setTimeout(()=>send('suggest',{query,request}),260)
      }
    })
    function accept(index){
      const value=hintRows[index]?.value||field.value
      field.blur()
      closePanel()
      go(value)
    }
    box.onpointerdown=e=>{
      const option=e.target.closest('[data-index]')
      if(option&&e.button===0){e.preventDefault();accept(+option.dataset.index)}
    }
    field.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='Enter'){e.preventDefault();accept(hintField===field?hintIndex:-1);return}
      if(field!==hintField)return
      if(e.key==='Escape'){hideHints();e.stopPropagation();e.preventDefault();return}
      if(!['ArrowDown','ArrowUp'].includes(e.key))return
      e.preventDefault()
      const count=hintRows.length
      hintIndex=e.key==='ArrowDown'?(hintIndex+1)%count:hintIndex<=0?count-1:hintIndex-1
      Array.from(box.children).forEach((el,i)=>el.setAttribute('aria-selected',i===hintIndex))
      field.setAttribute('aria-activedescendant','hint'+hintIndex)
      box.children[hintIndex].scrollIntoView({block:'nearest'})
    }
  }
}

function themeChoices(){
  return '<section class="themeChoices" aria-label="Темы Zen">'+zenThemes.map((name,i)=>
    '<button data-a="scene:'+i+'" aria-pressed="'+(store.theme===name)+'">'+
    '<img src="zen-'+name.slice(4).toLowerCase()+'.png" alt=""><span>'+name+'</span>'+
    (store.theme===name?icon('check'):'')+'</button>').join('')+'</section>'
}
