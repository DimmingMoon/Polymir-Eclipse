'use strict'
// Only the trusted shell handles plaintext. Remote WebViews never receive this bridge.
let vaultKey=null,vaultSalt=null,vaultRows=[],vaultTimeout,revision=0
const utf8=new TextEncoder()
const encode=bytes=>btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(''))
const decode=str=>Uint8Array.from(atob(str),ch=>ch.charCodeAt(0))
function lockVault(){
  revision++
  clearTimeout(vaultTimeout)
  vaultKey=null;vaultSalt=null;vaultRows=[]
}
window.polymirLock=()=>{if(menu==='vault')closePanel();else lockVault()}
window.addEventListener('blur',()=>{if(menu==='vault')window.polymirLock()})
function openVault(){
  library('vault','<p>Открытие…</p>')
  send('vaultRead')
}
async function derive(password,salt){
  const raw=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function persistVault(){
  const r=revision,iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},vaultKey,utf8.encode(JSON.stringify(vaultRows)))
  if(r===revision)send('vaultWrite',{blob:JSON.stringify({salt:encode(vaultSalt),iv:encode(iv),data:encode(new Uint8Array(data))})})
}
function vaultUpdate(d){
  if(d.vaultSaved){if(menu==='vault')toast('Сейф сохранён');return true}
  if(!('vaultBlob' in d))return false
  if(menu!=='vault')return true
  const blob=d.vaultBlob
  $('#shelfBody').innerHTML='<section class="vaultGate">'+icon('lock-keyhole')+'<strong>'+(blob?'Сейф заблокирован':'Защитите свои пароли')+'</strong></section><p>'+(blob?'Введите мастер-пароль.':'Создайте мастер-пароль от 12 символов. Восстановить его нельзя. Данные доступны только на этом устройстве.')+'</p><input type="password" id="master" autocomplete="off" placeholder="Мастер-пароль">'+(!blob?'<input type="password" id="confirmMaster" autocomplete="off" placeholder="Повторите пароль">':'')+'<button id="unlock">'+icon('lock-keyhole')+(blob?'Открыть':'Создать')+'</button>'
  $('#master').focus()
  $('#unlock').onclick=async()=>{
    const r=revision,pass=$('#master').value
    if(pass.length<12||(!blob&&$('#confirmMaster').value!==pass))return toast('Проверьте длину и совпадение паролей')
    $('#unlock').disabled=true
    try{
      const box=blob?JSON.parse(blob):null
      const salt=box?decode(box.salt):crypto.getRandomValues(new Uint8Array(16))
      const key=await derive(pass,salt)
      const rows=box?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(box.iv)},key,decode(box.data)))):[]
      if(r!==revision)return
      vaultRows=rows;vaultKey=key;vaultSalt=salt
      if(!box)await persistVault()
      if(r===revision)drawVault()
    }catch{if(r===revision){toast('Не удалось открыть сейф. Проверьте пароль.');$('#unlock').disabled=false}}
  }
  return true
}
function drawVault(){
  clearTimeout(vaultTimeout);vaultTimeout=setTimeout(window.polymirLock,90000)
  $('#shelfBody').innerHTML='<section class="shelfLine"><input id="vaultFilter" placeholder="Поиск по сайту или логину" aria-label="Поиск по сейфу">'+btn('escape','lock','Заблокировать')+'</section><p>Автоблокировка через 90 секунд и при выходе из окна. Пароли вводятся вручную.</p>'+
    vaultRows.map((m,i)=>'<section class="vaultItem"><strong>'+esc(m.label)+'</strong><small>'+esc(m.login)+'</small><div><input type="password" readonly id="pw'+i+'" aria-label="Пароль">'+
    '<button data-show="'+i+'">Показать</button><button data-rm="'+i+'" aria-label="Удалить">'+icon('trash-2')+'</button></div></section>').join('')+
    '<input id="domain" maxlength="160" placeholder="Сайт" value="'+esc(current.secret?'':hostname())+'"><input id="login" maxlength="256" placeholder="Логин" autocomplete="off"><input id="password" type="password" maxlength="1024" placeholder="Пароль" autocomplete="new-password"><button id="generate">Сгенерировать</button><button id="addPassword">Сохранить</button>'
  $('#vaultFilter').oninput=e=>{
    const q=e.target.value.toLowerCase()
    document.querySelectorAll('.vaultItem').forEach((el,i)=>el.hidden=!(vaultRows[i].label+' '+vaultRows[i].login).toLowerCase().includes(q))
  }
  $('#generate').onclick=()=>{$('#password').value=encode(crypto.getRandomValues(new Uint8Array(18)))}
  $('#addPassword').onclick=async()=>{
    const label=$('#domain').value.trim(),login=$('#login').value,password=$('#password').value
    if(!label||!password)return toast('Укажите сайт и пароль')
    vaultRows.push({label,login,password})
    await persistVault();if(vaultKey)drawVault()
  }
  $('article').querySelectorAll('[data-show]').forEach(b=>b.onclick=()=>{
    const input=$('#pw'+b.dataset.show),visible=input.type==='text'
    input.type=visible?'password':'text';input.value=visible?'':vaultRows[b.dataset.show].password
    b.textContent=visible?'Показать':'Скрыть'
  })
  $('article').querySelectorAll('[data-rm]').forEach(b=>b.onclick=async()=>{
    if(!b.dataset.ok){b.dataset.ok='1';b.textContent='Удалить?';return}
    vaultRows.splice(+b.dataset.rm,1);await persistVault();if(vaultKey)drawVault()
  })
}
