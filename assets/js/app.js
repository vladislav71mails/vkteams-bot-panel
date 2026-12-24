
'use strict';
let lastEventId=0,isPolling=false,isBroadcasting=false,stopBroadcastRequested=false;const chats=new Map(),$=id=>document.getElementById(id);
const TEMPLATE='#опрос\nУважаемые коллеги!\n\nЗапускаем опрос по базе знаний. Будем благодарны за обратную связь.\n\n**Ссылка:** [Открыть опрос](https://example.com)\n\n**Время прохождения:** около 5 минут\n\nСпасибо!';
let persistedEventLogs=[],eventLogWriteTimer=null;
function renderEventLogs(){const root=$('settingsEventLog');if(!root)return;root.innerHTML='';if(!persistedEventLogs.length){root.append(makeNode('div','empty','Журнал пока пуст.'));return;}persistedEventLogs.slice(-200).reverse().forEach(item=>{const d=makeNode('div','logline '+(item.type||'info'));const when=new Date(item.at||Date.now());d.textContent='['+when.toLocaleString()+'] '+String(item.message||'');root.append(d);});}
function log(msg,type='info'){const at=new Date(),item={message:String(msg),type:String(type||'info'),at:at.toISOString()};persistedEventLogs.push(item);if(persistedEventLogs.length>2000)persistedEventLogs=persistedEventLogs.slice(-2000);const line='['+at.toLocaleTimeString()+'] '+item.message;const legacy=$('log');if(legacy){const d=makeNode('div','logline '+item.type,line);legacy.prepend(d);while(legacy.children.length>120)legacy.lastChild.remove();}renderEventLogs();clearTimeout(eventLogWriteTimer);eventLogWriteTimer=setTimeout(()=>post('/api/logs',{logs:persistedEventLogs.slice(-2000)}).catch(()=>{}),300);}
async function loadEventLogs(){try{const d=await getJson('/api/logs'),loaded=Array.isArray(d.logs)?d.logs:[];persistedEventLogs=[...loaded,...persistedEventLogs].slice(-2000);renderEventLogs();}catch(e){const root=$('settingsEventLog');if(root)root.textContent='Не удалось загрузить журнал: '+e.message;}}
async function clearEventLogs(){if(!confirm('Очистить сохранённый журнал событий?'))return;try{await post('/api/logs',{clear:true});persistedEventLogs=[];renderEventLogs();log('Журнал событий очищен','success');}catch(e){alert('Не удалось очистить журнал: '+e.message);}}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function domain(s){s=String(s||'').trim().replace(/^@+/,'');return s?'@'+s:'';}
async function readJsonResponse(r,url){const raw=await r.text();let j;try{j=raw?JSON.parse(raw):{};}catch{throw Error((url||'Запрос')+': сервер вернул не JSON (HTTP '+r.status+'): '+raw.slice(0,180));}if(!r.ok||j.ok===false)throw Error((j.description||j.error||'Ошибка запроса')+' (HTTP '+r.status+', '+(url||'API')+')');return j;}
async function getJson(url){const r=await fetch(url,{headers:{Accept:'application/json'}});return readJsonResponse(r,url);}
async function post(url,data){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)});return readJsonResponse(r,url);}
async function api(method,params={}){const j=await post('/api/request',{method,params});if(!j.ok)throw Error(j.description||JSON.stringify(j));return j;}
let uiPreferencesTimer=null;async function loadUiPreferences(){try{const d=await getJson('/api/ui-preferences');if(d.configured&&d.preferences){dmKeyboardRows=Array.isArray(d.preferences.dmKeyboardRows)?d.preferences.dmKeyboardRows:[];broadcastKeyboardRows=Array.isArray(d.preferences.broadcastKeyboardRows)?d.preferences.broadcastKeyboardRows:[];renderKeyboardBuilder('dmKeyboard',dmKeyboardRows);renderKeyboardBuilder('broadcastKeyboard',broadcastKeyboardRows);previews();}}catch(e){log('Не удалось загрузить персональные настройки кнопок: '+e.message,'error');}}
function queueUiPreferencesSave(){clearTimeout(uiPreferencesTimer);uiPreferencesTimer=setTimeout(async()=>{try{await post('/api/ui-preferences',{dmKeyboardRows,broadcastKeyboardRows});}catch(e){log('Не удалось сохранить персональные настройки кнопок: '+e.message,'error');}},450);}
async function loadStorageStatus(){const root=$('storageStatus');if(!root)return;try{const d=await getJson('/api/storage');root.innerHTML='';const head=makeNode('div','storage-path','Папка данных: '+d.directory);root.append(head);const status=makeNode('div',d.writable?'storage-ok':'storage-error',d.writable?'Хранилище доступно для записи':'Нет доступа к папке хранения');root.append(status);(d.files||[]).forEach(f=>{const row=makeNode('div','storage-file'),name=makeNode('span','',f.name),info=makeNode('span','',f.exists?(Math.ceil(f.size/1024)+' КБ · '+new Date(f.modifiedAt).toLocaleString()):'ещё не создан');row.append(name,info);root.append(row);});}catch(e){root.textContent='Не удалось проверить хранилище: '+e.message;}}
async function loadConfig(){try{const c=await(await fetch('/api/config')).json();$('apiUrl').value=c.apiBase;$('broadcastDomain').value=c.broadcastDomain;$('broadcastDelay').value=c.broadcastDelay;$('token').placeholder=c.configured?'Токен уже сохранён. Введите новый для замены.':'Введите токен бота';await loadEventLogs();if(c.configured){const ok=await test();if(ok&&!isPolling)startPoll();}await loadUiPreferences();await loadStorageStatus();}catch(e){log('Не удалось загрузить настройки: '+e.message,'error');}}
async function save(){try{const d={token:$('token').value.trim(),apiBase:$('apiUrl').value.trim(),broadcastDomain:domain($('broadcastDomain').value),broadcastDelay:$('broadcastDelay').value};await post('/api/settings',d);$('token').value='';$('broadcastDomain').value=d.broadcastDomain;log('Настройки сохранены локально','success');await loadConfig();}catch(e){log('Ошибка сохранения: '+e.message,'error');alert(e.message);}}
function connection(ok,label){$('connStatus').className='status'+(ok?' online':'');$('connText').textContent=label;}
async function test(){try{const d=await api('self/get'),n=d.nick||d.firstName||d.userId||'Подключено';connection(true,'Бот: '+n);log('Соединение успешно: '+n,'success');return true;}catch(e){connection(false,'Нет соединения');log('Ошибка API: '+e.message,'error');return false;}}
function parse(s){s=String(s||'');let text='',last=0,m;const f={},re=/(\[([^\[\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([\s\S]+?)\*\*|[\x60]([^\x60\n]+)[\x60]|\*([^*\n]+)\*)/g;while((m=re.exec(s))){text+=s.slice(last,m.index);const o=text.length;let v,k;if(m[2]){v=m[2];k='link';(f.link||(f.link=[])).push({offset:o,length:v.length,url:m[3]});}else if(m[4]){v=m[4];k='bold';(f.bold||(f.bold=[])).push({offset:o,length:v.length});}else if(m[5]){v=m[5];k='inline_code';(f.inline_code||(f.inline_code=[])).push({offset:o,length:v.length});}else{v=m[6];k='italic';(f.italic||(f.italic=[])).push({offset:o,length:v.length});}text+=v;last=re.lastIndex;}text+=s.slice(last);return{text,format:Object.keys(f).length?f:null};}
function html(p){if(!p.text)return '<span style="color:#a0aaba">Предпросмотр появится здесь</span>';const events=new Map(),add=(pos,v,close=false)=>{if(!events.has(pos))events.set(pos,{open:[],close:[]});events.get(pos)[close?'close':'open'].push(v);},f=p.format||{};[['bold','strong'],['italic','em'],['inline_code','code']].forEach(([k,t])=>(f[k]||[]).forEach(x=>{add(x.offset,'<'+t+'>');add(x.offset+x.length,'</'+t+'>',true);}));(f.link||[]).forEach(x=>{const u=/^https?:\/\//i.test(x.url)?x.url:'#';add(x.offset,'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">');add(x.offset+x.length,'</a>',true);});let out='';for(let i=0;i<=p.text.length;i++){const e=events.get(i);if(e)out+=e.close.join('')+e.open.join('');if(i<p.text.length)out+=esc(p.text[i]);}return out;}
let dmKeyboardRows=[],broadcastKeyboardRows=[];
function makeNode(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function renderKeyboardBuilder(containerId,rows){
 const root=$(containerId);root.innerHTML='';
 const bar=makeNode('div','kb-toolbar');bar.append(makeNode('strong','', 'Кнопки под сообщением'));
 const controls=makeNode('div','actions');
 const add=makeNode('button','btn secondary kb-add','+ Добавить кнопку');add.type='button';add.onclick=()=>{if(!rows.length)rows.push([]);if(rows[rows.length-1].length>=8)return alert('В одном ряду может быть не более 8 кнопок. Создайте новый ряд.');rows[rows.length-1].push({text:'Открыть сайт',url:'https://example.com'});renderKeyboardBuilder(containerId,rows);previews();queueUiPreferencesSave();};
 const row=makeNode('button','btn secondary kb-add','+ Новый ряд');row.type='button';row.onclick=()=>{if(rows.length>=8)return alert('Максимум 8 рядов кнопок');rows.push([{text:'Новая кнопка',url:'https://example.com'}]);renderKeyboardBuilder(containerId,rows);previews();queueUiPreferencesSave();};
 controls.append(add,row);bar.append(controls);root.append(bar);
 if(!rows.length){root.append(makeNode('div','kb-empty','Добавь кнопки-ссылки: они будут открывать сайт прямо из сообщения.'));return;}
 rows.forEach((items,ri)=>{
  const group=makeNode('div','kb-row');group.append(makeNode('span','kb-order','Ряд '+(ri+1)));
  items.forEach((item,bi)=>{
   const label=document.createElement('input');label.placeholder='Текст кнопки';label.maxLength=40;label.value=item.text||'';label.setAttribute('aria-label','Текст кнопки');label.oninput=()=>{item.text=label.value;previews();queueUiPreferencesSave();};
   const url=document.createElement('input');url.className='kb-url';url.placeholder='https://example.com';url.value=item.url||'';url.setAttribute('aria-label','Адрес сайта');url.oninput=()=>{item.url=url.value;previews();queueUiPreferencesSave();};
   const style=document.createElement('select');style.setAttribute('aria-label','Стиль кнопки');
   [['base','Обычная'],['primary','Основная'],['attention','Важная']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;style.append(o);});style.value=item.style||'base';style.onchange=()=>{item.style=style.value;queueUiPreferencesSave();};
   const del=makeNode('button','kb-remove','Удалить');del.type='button';del.onclick=()=>{items.splice(bi,1);if(!items.length)rows.splice(ri,1);renderKeyboardBuilder(containerId,rows);previews();queueUiPreferencesSave();};
   group.append(label,url,style,del);
  });
  root.append(group);
 });
}
function getKeyboard(rows){
 const clean=rows.map(r=>r.map(b=>{const text=String(b.text||'').trim(),url=String(b.url||'').trim();if(!text)throw Error('У каждой кнопки должно быть название');let u;try{u=new URL(url);}catch{throw Error('Укажите корректную ссылку для кнопки «'+text+'»');}if(!['http:','https:'].includes(u.protocol))throw Error('Разрешены только ссылки http:// и https://');return {text,url:u.href,style:b.style||'base'};})).filter(r=>r.length);
 if(clean.some(r=>r.length>8))throw Error('В одном ряду может быть не более 8 кнопок');
 return clean.length?clean:null;
}
function keyboardPreview(rows){try{const kb=getKeyboard(rows);if(!kb)return '';return '<div class="kb-preview">'+kb.flat().map(b=>'<span class="kb-chip">'+esc(b.text)+' ↗</span>').join('')+'</div>';}catch(e){return '<div class="kb-empty">Проверьте названия и URL кнопок перед отправкой.</div>';}}
function previews(){$('dmPreview').innerHTML=html(parse($('messageText').value))+keyboardPreview(dmKeyboardRows);$('broadcastPreview').innerHTML=html(parse($('broadcastText').value))+keyboardPreview(broadcastKeyboardRows);}
function toolbar(id,a){const t=$(id);if(a==='template')t.value=TEMPLATE;else{const s=t.selectionStart||0,e=t.selectionEnd||0,v=t.value.slice(s,e),r=a==='bold'?'**'+(v||'жирный текст')+'**':a==='italic'?'*'+(v||'курсив')+'*':'['+(v||'текст ссылки')+'](https://example.com)';t.setRangeText(r,s,e,'end');}previews();t.focus();}
async function send(){const id=$('chatId').value.trim(),raw=$('messageText').value.trim();if(!id||!raw)return alert('Укажите Chat ID и текст сообщения');const p=parse(raw),b=$('btnSend');let keyboard;try{keyboard=getKeyboard(dmKeyboardRows);}catch(e){alert(e.message);return;}b.disabled=true;b.textContent='Отправка…';try{const q={chatId:id,text:p.text};if(p.format)q.format=JSON.stringify(p.format);if(keyboard)q.inlineKeyboardMarkup=JSON.stringify(keyboard);const d=await api('messages/sendText',q);log('Отправлено в '+id+' · ID '+(d.msgId||'—'),'success');add({direction:'outgoing',chatId:id,text:p.text,format:p.format,time:new Date()});$('messageText').value='';previews();}catch(e){log('Ошибка отправки: '+e.message,'error');alert(e.message);}finally{b.disabled=false;b.innerHTML='<svg class="icon"><use href="#send"/></svg>Отправить';}}
function recipients(s,d){return [...new Set(s.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean).map(x=>x.includes('@')||!d?x:x+d))];}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function broadcast(){if(isBroadcasting)return;const list=recipients($('broadcastList').value,domain($('broadcastDomain').value)),p=parse($('broadcastText').value.trim());if(!list.length||!p.text)return alert('Укажите получателей и текст');let keyboard;try{keyboard=getKeyboard(broadcastKeyboardRows);}catch(e){alert(e.message);return;}if(!confirm('Отправить сообщение '+list.length+' получателям?'))return;const delay=Math.max(50,Math.min(10000,Number($('broadcastDelay').value)||250));isBroadcasting=true;stopBroadcastRequested=false;$('btnStartBroadcast').disabled=true;$('btnStopBroadcast').disabled=false;let ok=0,bad=0;log('Рассылка запущена. Получателей: '+list.length);for(let i=0;i<list.length;i++){if(stopBroadcastRequested)break;const id=list[i];$('broadcastProgress').textContent='Обработано '+i+'/'+list.length+' · успешно '+ok+' · ошибок '+bad;try{const q={chatId:id,text:p.text};if(p.format)q.format=JSON.stringify(p.format);if(keyboard)q.inlineKeyboardMarkup=JSON.stringify(keyboard);await api('messages/sendText',q);ok++;add({direction:'outgoing',chatId:id,text:p.text,format:p.format,time:new Date()});}catch(e){bad++;log('Не отправлено '+id+': '+e.message,'error');}if(i<list.length-1&&!stopBroadcastRequested)await wait(delay);}isBroadcasting=false;$('btnStartBroadcast').disabled=false;$('btnStopBroadcast').disabled=true;$('broadcastProgress').textContent=(stopBroadcastRequested?'Остановлено':'Завершено')+' · успешно '+ok+' · ошибок '+bad+' · всего '+list.length;log('Рассылка завершена: '+ok+' успешно, '+bad+' ошибок',bad?'error':'success');}
function add(o){const list=$('messages');if(list.querySelector('.empty'))list.innerHTML='';const a=document.createElement('article');a.className='msg '+o.direction;const m=document.createElement('div');m.className='meta';m.textContent=(o.from|| (o.direction==='incoming'?'Пользователь':'Бот'))+' · '+o.chatId+' · '+o.time.toLocaleTimeString();const b=document.createElement('div');b.className='msgbody';b.innerHTML=o.format?html({text:o.text,format:o.format}):esc(o.text);a.append(m,b);list.prepend(a);while(list.children.length>150)list.lastChild.remove();if(o.chatId){chats.set(o.chatId,{title:o.from||o.chatId,text:String(o.text||'').slice(0,40),time:o.time.toLocaleTimeString()});renderChats();}}
function renderChats(){const list=$('chatsList');if(!list)return;list.innerHTML='';if(!chats.size){list.innerHTML='<div class="empty">Чаты появятся после получения сообщений</div>';return;}[...chats.entries()].reverse().forEach(([id,c])=>{const b=document.createElement('button');b.className='chat';const l=document.createElement('span');l.textContent=c.title+' · '+c.text;const r=document.createElement('span');r.className='chatid';r.textContent=id;b.append(l,r);b.onclick=()=>{$('chatId').value=id;$('chatId').focus();};list.append(b);});}
async function poll(){const d=await api('events/get',{lastEventId,pollTime:25});(d.events||[]).forEach(e=>{lastEventId=Math.max(lastEventId,e.eventId||0);if(e.type==='newMessage'||e.type==='NEW_MESSAGE'){const p=e.payload||e,id=(p.chat&&p.chat.chatId)||(p.from&&p.from.userId)||p.chatId||'unknown',text=p.text||(p.message&&p.message.text)||'',from=(p.from&&(p.from.firstName||p.from.nick||p.from.userId))||'Пользователь';add({direction:'incoming',chatId:id,text,from,time:new Date()});log('Входящее сообщение от '+from);}});}
async function startPoll(){if(isPolling)return;isPolling=true;$('btnPoll').innerHTML='<svg class="icon"><use href="#stop"/></svg>Остановить приём';$('btnPoll').className='btn danger';log('Приём запущен');while(isPolling){try{await poll();}catch(e){if(!isPolling)break;log('Ошибка приёма: '+e.message,'error');await wait(3000);}}}
function stopPoll(){isPolling=false;$('btnPoll').innerHTML='<svg class="icon"><use href="#play"/></svg>Запустить приём';$('btnPoll').className='btn success';log('Приём остановлен');}

/* Local employee directory and typo-tolerant recipient search */
let employees=[],selectedEmployeeIds=new Set(),employeeMatches=[];
const empNorm=v=>String(v||'').toLocaleLowerCase('ru').replace(/ё/g,'е').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zа-я0-9@._+-]+/gi,' ').trim();
function editDistance(a,b){if(a===b)return 0;if(!a.length)return b.length;if(!b.length)return a.length;let prev=Array.from({length:b.length+1},(_,i)=>i),cur=[];for(let i=1;i<=a.length;i++){cur=[i];for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));[prev,cur]=[cur,prev];}return prev[b.length];}
function employeeScore(e,q){if(!q)return 1;const fields=[e.surname,e.firstName,e.patronymic,e.position,e.group,e.chatId,e.email,e.notes].map(empNorm).filter(Boolean),full=empNorm([e.surname,e.firstName,e.patronymic].join(' ')),query=empNorm(q);if(fields.some(x=>x.includes(query)))return 100;const tokens=query.split(' ').filter(Boolean);let score=0;for(const t of tokens){let best=0;for(const f of fields){for(const word of f.split(' ')){if(word.startsWith(t)||t.startsWith(word))best=Math.max(best,75-Math.abs(word.length-t.length));else if(Math.min(word.length,t.length)>=4){const d=editDistance(word,t);if(d<=Math.max(1,Math.floor(Math.min(word.length,t.length)*.25)))best=Math.max(best,65-d*8);}}}score+=best;}return score/tokens.length;}
function employeeFullName(e){return [e.surname,e.firstName,e.patronymic].filter(Boolean).join(' ');}
function mergeLinkedVkEmployeeDuplicates(){let changed=false;for(const vkEmp of [...employees]){if(!String(vkEmp.id||'').startsWith('vk_')||!vkEmp.chatId)continue;const key=employeeIdentityKey(employeeFullName(vkEmp));if(!key)continue;const same=employees.filter(x=>employeeIdentityKey(employeeFullName(x))===key),vkMatches=same.filter(x=>String(x.id||'').startsWith('vk_')),canonical=same.filter(x=>!String(x.id||'').startsWith('vk_'));if(vkMatches.length!==1||canonical.length!==1)continue;const target=canonical[0];target.chatId=target.chatId||vkEmp.chatId;target.userId=target.userId||vkEmp.userId;target.messenger_user_id=target.messenger_user_id||vkEmp.messenger_user_id||vkEmp.userId;target.avatarUrl=target.avatarUrl||vkEmp.avatarUrl;target.email=target.email||vkEmp.email;employees=employees.filter(x=>x!==vkEmp);selectedEmployeeIds.delete(vkEmp.id);changed=true;}return changed;}
async function loadEmployees(){try{const r=await fetch('/api/employees');const d=await r.json();if(!r.ok)throw Error(d.description||'Не удалось загрузить справочник');employees=Array.isArray(d.employees)?d.employees:[];if(typeof refreshProfileTargets==='function')refreshProfileTargets();if(mergeLinkedVkEmployeeDuplicates()){const saved=await fetch('/api/employees',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({employees})});const result=await saved.json();if(!saved.ok||!result.ok)throw Error(result.description||'Не удалось объединить дубли карточек');log('Объединена повторная карточка VK Teams с существующей записью справочника.','success');}if($('chatKindFilter')?.value==='on_shift_today')renderConversationList();renderEmployees();if(typeof renderEmployeeSuggestions==='function')renderEmployeeSuggestions();if(typeof renderWorkspaceUI==='function')renderWorkspaceUI();}catch(e){$('employeeCount').textContent='Ошибка загрузки: '+e.message;log('Справочник: '+e.message,'error');}}
function updateEmployeeFilters(){const groups=[...new Set(employees.map(e=>e.group).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru')),positions=[...new Set(employees.map(e=>e.position).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));[['employeeGroupFilter',groups,'Все группы'],['employeePositionFilter',positions,'Все должности']].forEach(([id,items,label])=>{const el=$(id),old=el.value;el.innerHTML='<option value="">'+label+'</option>'+items.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');el.value=items.includes(old)?old:'';});$('employeeGroupOptions').innerHTML=groups.map(x=>'<option value="'+esc(x)+'"></option>').join('');$('employeePositionOptions').innerHTML=positions.map(x=>'<option value="'+esc(x)+'"></option>').join('');}
function renderEmployees(){updateEmployeeFilters();const q=$('employeeSearch').value,group=$('employeeGroupFilter').value,pos=$('employeePositionFilter').value;employeeMatches=employees.map(e=>({e,score:employeeScore(e,q)})).filter(x=>(!q||x.score>=45)&&(!group||x.e.group===group)&&(!pos||x.e.position===pos)).sort((a,b)=>b.score-a.score||employeeFullName(a.e).localeCompare(employeeFullName(b.e),'ru'));$('employeeCount').textContent='Найдено: '+employeeMatches.length+' из '+employees.length+' · выбрано: '+selectedEmployeeIds.size;const list=$('employeeList');list.innerHTML='';if(!employeeMatches.length){list.innerHTML='<div class="employee-empty">Ничего не найдено. Попробуйте сократить запрос или проверить написание.</div>';return;}employeeMatches.forEach(({e,score})=>{const row=makeNode('div','employee-item'),avatar=avatarNode(employeeFullName(e),e.avatarUrl,'employee-avatar'),check=document.createElement('input');check.type='checkbox';check.checked=selectedEmployeeIds.has(e.id);check.onchange=()=>{check.checked?selectedEmployeeIds.add(e.id):selectedEmployeeIds.delete(e.id);renderEmployees();};const main=makeNode('div','employee-main'),name=makeNode('div','employee-name',employeeFullName(e)),meta=makeNode('div','employee-meta',[e.position,e.group,e.chatId?'VK Teams подключён':'VK Teams ID не указан'].filter(Boolean).join(' · ')),pills=makeNode('div','');if(e.email)pills.append(makeNode('span','employee-pill',e.email));if(score<100&&$('employeeSearch').value)pills.append(makeNode('span','employee-pill','Возможное совпадение'));main.append(name,meta,pills);const actions=makeNode('div','employee-actions'),write=makeNode('button','','Написать'),edit=makeNode('button','','Изменить'),del=makeNode('button','','Удалить');write.disabled=!e.chatId;write.title=e.chatId?'Открыть личное сообщение':'Сначала укажите VK Teams ID / Chat ID в карточке сотрудника';write.onclick=()=>{if(!e.chatId)return;activateView('messages');selectConversation(e.chatId,e);$('messageText').focus();};edit.onclick=()=>showEmployeeForm(e);del.onclick=async()=>{if(!confirm('Удалить сотрудника '+employeeFullName(e)+'?'))return;employees=employees.filter(x=>x.id!==e.id);selectedEmployeeIds.delete(e.id);await saveEmployees();};actions.append(write,edit,del);row.append(check,avatar,main,actions);list.append(row);});}
async function saveEmployees(){try{const r=await fetch('/api/employees',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({employees})}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.description||'Не удалось сохранить');await loadEmployees();log('Справочник сохранён ('+employees.length+' сотрудников)','success');}catch(e){log('Ошибка сохранения справочника: '+e.message,'error');alert(e.message);}}
async function bulkRemoveSelectedEmployees(){const ids=[...selectedEmployeeIds].filter(id=>employees.some(e=>String(e.id)===String(id)));if(!ids.length)return alert('Сначала отметьте сотрудников флажками в списке.');const names=ids.map(id=>employeeFullName(employees.find(e=>String(e.id)===String(id)))).filter(Boolean);if(!confirm('Удалить из справочника сотрудников: '+ids.length+'?\n\nИх существующие клетки в графике будут заменены надписью «Не работает», часы обнулятся. История графика сохранится.\n\n'+names.slice(0,12).join('\n')+(names.length>12?'\n…':'')+'\n\nДействие нельзя отменить автоматически.'))return;const button=$('employeeBulkRemoveBtn');button.disabled=true;try{const r=await fetch('/api/employees/bulk-remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.description||'Не удалось выполнить массовое удаление');selectedEmployeeIds.clear();await loadEmployees();window.dispatchEvent(new Event('schedule-data-changed'));log('Удалено из справочника: '+d.removed+'; отмечено «Не работает» в графике: '+d.markedEntries,'success');alert('Готово. Удалено сотрудников: '+d.removed+'. Ячеек графика отмечено «Не работает»: '+d.markedEntries+'.');}catch(e){log('Массовое удаление: '+e.message,'error');alert(e.message);}finally{button.disabled=false;}}
function showEmployeeForm(e={}){$('employeeForm').hidden=false;$('employeeId').value=e.id||'';$('employeeSurname').value=e.surname||'';$('employeeFirstName').value=e.firstName||'';$('employeePatronymic').value=e.patronymic||'';$('employeePosition').value=e.position||'';$('employeeGroup').value=e.group||'';$('employeeChatId').value=e.chatId||'';$('employeeEmail').value=e.email||'';$('employeeNotes').value=e.notes||'';$('employeeImportAliases').value=(e.importAliases||[]).join('; ');$('employeeSurname').focus();}
function hideEmployeeForm(){$('employeeForm').hidden=true;}
async function saveEmployeeForm(){const surname=$('employeeSurname').value.trim(),firstName=$('employeeFirstName').value.trim(),chatId=$('employeeChatId').value.trim(),id=$('employeeId').value||('emp_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7));if(!surname||!firstName)return alert('Укажите фамилию и имя сотрудника. VK Teams ID можно добавить позже.');const idx=employees.findIndex(x=>x.id===id),e={...(idx>=0?employees[idx]:{}),id,surname,firstName,patronymic:$('employeePatronymic').value.trim(),position:$('employeePosition').value.trim(),group:$('employeeGroup').value.trim(),chatId,email:$('employeeEmail').value.trim(),notes:$('employeeNotes').value.trim(),importAliases:$('employeeImportAliases').value.split(/[;\\n]+/).map(x=>x.trim()).filter(Boolean)};if(idx>=0)employees[idx]=e;else employees.push(e);hideEmployeeForm();await saveEmployees();}
function addSelectedToBroadcast(){const ids=selectedEmployeeIds,recipients=employees.filter(e=>ids.has(e.id)&&e.chatId).map(e=>e.chatId),existing=$('broadcastList').value.split(/[\\n,;]+/).map(x=>x.trim()).filter(Boolean),all=[...new Set([...existing,...recipients])];$('broadcastList').value=all.join('\\n');log('В рассылку добавлено адресатов: '+recipients.length,'success');}
function exportEmployees(){const cols=['surname','firstName','patronymic','position','group','chatId','email','notes'],csv=[cols.join(';'),...employees.map(e=>cols.map(k=>'"'+String(e[k]||'').replace(/"/g,'""')+'"').join(';'))].join('\\r\\n'),blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vk-teams-employees.csv';a.click();URL.revokeObjectURL(url);}
function importEmployees(file){const reader=new FileReader();reader.onload=async()=>{const lines=String(reader.result||'').replace(/^\\ufeff/,'').split(/\\r?\\n/).filter(Boolean),parseLine=line=>{const out=[];let cur='',quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&line[i+1]==='"'&&quoted){cur+='"';i++;}else if(c==='"')quoted=!quoted;else if((c===';'||c===',')&&!quoted){out.push(cur);cur='';}else cur+=c;}out.push(cur);return out;};if(lines.length<2)return alert('В CSV нет строк сотрудников.');const headers=parseLine(lines.shift()).map(x=>empNorm(x).replace(/ /g,'')),map={surname:['surname','фамилия'],firstname:['firstname','имя'],patronymic:['patronymic','отчество'],position:['position','должность'],group:['group','группа','отдел'],chatid:['chatid','vkteamsid','id','чатid'],email:['email','почта','ник'],notes:['notes','заметка']},keyFor=k=>headers.findIndex(h=>map[k].includes(h));let added=0;for(const line of lines){const v=parseLine(line),get=k=>{const i=keyFor(k);return i>=0?(v[i]||'').trim():'';},surname=get('surname'),firstName=get('firstname'),chatId=get('chatid');if(!surname&&!firstName)continue;const existing=employees.find(e=>(chatId&&empNorm(e.chatId)===empNorm(chatId))||(!chatId&&empNorm(employeeFullName(e))===empNorm([surname,firstName].join(' ')))),e={id:existing?.id||('emp_'+Date.now().toString(36)+'_'+added),surname,firstName,patronymic:get('patronymic'),position:get('position'),group:get('group'),chatId,email:get('email'),notes:get('notes')};if(existing)Object.assign(existing,e);else employees.push(e);added++;}await saveEmployees();alert('Импортировано / обновлено: '+added);};reader.readAsText(file,'utf-8');}
$('employeeSearch').addEventListener('input',renderEmployees);$('employeeGroupFilter').onchange=renderEmployees;$('employeePositionFilter').onchange=renderEmployees;$('employeeAddBtn').onclick=()=>showEmployeeForm();$('employeeCancelBtn').onclick=hideEmployeeForm;$('employeeSaveBtn').onclick=saveEmployeeForm;$('employeeSelectAllBtn').onclick=()=>{employeeMatches.forEach(x=>selectedEmployeeIds.add(x.e.id));renderEmployees();};$('employeeClearSelectionBtn').onclick=()=>{selectedEmployeeIds.clear();renderEmployees();};$('employeeToBroadcastBtn').onclick=addSelectedToBroadcast;$('employeeBulkRemoveBtn').onclick=bulkRemoveSelectedEmployees;$('employeeExportBtn').onclick=exportEmployees;$('employeeImportBtn').onclick=()=>$('employeeImportFile').click();$('employeeImportFile').onchange=e=>{if(e.target.files[0])importEmployees(e.target.files[0]);e.target.value='';};loadEmployees();

$('btnSave').onclick=save;$('btnTest').onclick=test;$('btnSend').onclick=send;$('btnClearText').onclick=()=>{$('messageText').value='';previews();};$('btnStartBroadcast').onclick=broadcast;$('btnStopBroadcast').onclick=()=>stopBroadcastRequested=true;$('btnPoll').onclick=()=>isPolling?stopPoll():startPoll();$('btnClearMsg').onclick=()=>{$('messages').innerHTML='<div class="empty">Лента очищена</div>';};
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>toolbar(b.dataset.target,b.dataset.action));['messageText','broadcastText'].forEach(id=>$(id).addEventListener('input',previews));$('messageText').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))send();});renderKeyboardBuilder('dmKeyboard',dmKeyboardRows);renderKeyboardBuilder('broadcastKeyboard',broadcastKeyboardRows);const clearLog=$('btnClearEventLog');if(clearLog)clearLog.onclick=clearEventLogs;loadConfig();previews();renderChats();

/* Application navigation */
const viewMeta={schedule:['Графики и расписание','Импорт готового Excel-графика, календарь смен и согласование заявок'],messages:['Личные сообщения','Отправка сообщений и управление диалогами'],workspaces:['Рабочие пространства смен','Состав смены, связанные чаты и задачи'],automation:['Автоматизация','Единая библиотека правил и макросов'],assistant:['Настройки бота','Меню личных сообщений, поведение, правила и интеграции'],broadcast:['Массовые рассылки','Управление получателями и отправкой сообщений'],directory:['Справочник сотрудников','Единая адресная книга и быстрый поиск получателей'],settings:['Настройки подключения','Конфигурация Bot API, журнал событий и параметры отправки']};
function activateView(name){if(!viewMeta[name])return;document.querySelectorAll('.view-panel').forEach(x=>x.classList.toggle('active',x.id==='view-'+name));document.querySelectorAll('.nav-item[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===name));$('pageTitle').textContent=viewMeta[name][0];$('pageSubtitle').textContent=viewMeta[name][1];$('appSidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');}
document.querySelectorAll('.nav-item[data-view]').forEach(b=>b.addEventListener('click',()=>activateView(b.dataset.view)));
$('mobileMenu').addEventListener('click',()=>{$('appSidebar').classList.toggle('open');$('sidebarBackdrop').classList.toggle('open');});
$('sidebarBackdrop').addEventListener('click',()=>{$('appSidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');});
/* Employee editor is presented as a dialog on top of the current screen. */
const employeeDialog=$('employeeForm');
if(employeeDialog){const dialogHead=document.createElement('div');dialogHead.className='employee-dialog-head full';dialogHead.innerHTML='<div><strong id="employeeDialogTitle">Сотрудник</strong><p>Карточка сотрудника адресной книги</p></div><button type="button" class="employee-dialog-close" aria-label="Закрыть">×</button>';employeeDialog.prepend(dialogHead);dialogHead.querySelector('button').onclick=hideEmployeeForm;const originalShow=showEmployeeForm;showEmployeeForm=function(employee){originalShow(employee);$('employeeDialogTitle').textContent=employee?'Редактирование сотрудника':'Новый сотрудник';};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!employeeDialog.hidden)hideEmployeeForm();});}
activateView('messages');


/* Messenger workspace: durable local history, employee lookup and reusable macros. */
let conversationMessages=[],activeChatId='',activeEmployee=null,macroItems=[],knownChats=[],shiftWorkspaces=[],automationTriggers=[],automationFolders=[],workspaceSelection=new Set(),selectedMacroButtons=[],selectedMacroId='',profileLookups=new Set(),extendedDataLoaded=false,pendingAutoStart=false,editingTriggerId='';
const defaultMacros=[
{id:'status',title:'Уточнить статус',text:'Привет, {имя}! Подскажи, пожалуйста, какой сейчас статус по задаче? Удаётся двигаться в согласованном темпе? Если есть риск задержки, напиши, что мешает и какая помощь нужна.'},
{id:'help',title:'Предложить помощь',text:'Привет, {имя}! Нужна ли тебе помощь, дополнительные материалы или подключение коллег? Если есть сложности, давай обсудим, как лучше их решить.'},
{id:'handover',title:'Обсудить передачу',text:'Привет, {имя}! Если сейчас не получается продолжить, давай обсудим передачу задачи. Напиши, пожалуйста, что уже сделано, что осталось и где находятся необходимые материалы.'},
{id:'ack',title:'Подтвердить получение',text:'Привет, {имя}! Подтверди, пожалуйста, что сообщение получил(а), и сориентируй, когда сможешь вернуться с ответом.'},
{id:'reminder',title:'Мягкое напоминание',text:'Привет, {имя}! Возвращаюсь к нашему вопросу. Подскажи, пожалуйста, когда будет удобно дать обратную связь?'},
{id:'thanks',title:'Благодарность',text:'Спасибо за обратную связь и работу над вопросом, {имя}! Если появятся дополнительные вопросы или понадобится помощь — напиши.'}
];
function displayEmployee(e){return employeeFullName(e)||e.displayName||e.email||e.chatId||'Сотрудник';}
function initials(s){return String(s||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toLocaleUpperCase('ru')||'?';}
async function persistConversation(o){try{await post('/api/conversations',o);return true;}catch(e){log('Не удалось сохранить историю диалога: '+e.message,'error');return false;}}
function messagesForChat(id){return conversationMessages.filter(x=>x.chatId===id).sort((a,b)=>new Date(a.timestamp)-new Date(b.timestamp));}
function conversationTitle(id){const e=employees.find(x=>x.chatId===id);return e?displayEmployee(e):id;}
let shiftScheduleCache=null;
function localIsoDate(d=new Date()){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function todayShiftEmployees(){if(!shiftScheduleCache?.schedule)return [];const date=localIsoDate(),entries=shiftScheduleCache.schedule.entries||[];const personKey=v=>empNorm(v).split(' ').sort().join(' '),mapped=entries.filter(x=>String(x.scheduleDate||'').slice(0,10)===date&&String(x.status||'').toLowerCase()==='working').map(x=>{const found=employees.find(e=>String(e.id)===String(x.employeeId))||employees.find(e=>personKey(employeeFullName(e))===personKey(x.employeeName));if(found)return {...found,_scheduleDepartment:x.department||x.team||x.role||'',_schedulePosition:x.role||x.role_label||''};const parts=String(x.employeeName||'').trim().split(/\s+/);return {id:x.employeeId||'schedule_'+empNorm(x.employeeName),surname:parts[0]||'',firstName:parts.slice(1).join(' '),group:x.department||x.team||'',department:x.department||x.team||'',position:x.role||x.role_label||'',chatId:'',avatarUrl:x.avatarUrl||'',scheduleName:x.employeeName};});return mapped.filter((e,i,a)=>a.findIndex(z=>String(z.id)===String(e.id))===i);}
async function refreshShiftSchedule(){try{const date=localIsoDate();shiftScheduleCache=await getJson('/api/schedule/today?date='+encodeURIComponent(date));}catch(e){shiftScheduleCache=null;log('Не удалось загрузить график смен на сегодня: '+e.message,'error');}}
function renderConversationList(){
 const root=$('dmConversations');if(!root)return;if(typeof refreshProfileTargets==='function')refreshProfileTargets();const q=empNorm($('conversationSearch')?.value||''),groups=new Map();
 conversationMessages.forEach(m=>{const prev=groups.get(m.chatId);if(!prev||new Date(m.timestamp)>new Date(prev.timestamp))groups.set(m.chatId,m);});
 const rows=[...groups.entries()].filter(([id,m])=>!q||empNorm(conversationTitle(id)+' '+id+' '+m.text).includes(q)).sort((a,b)=>new Date(b[1].timestamp)-new Date(a[1].timestamp));
 root.innerHTML='';if(!rows.length){root.innerHTML='<div class="empty">Пока нет сохранённых диалогов. Найдите сотрудника выше и отправьте первое сообщение.</div>';return;}
 rows.forEach(([id,m])=>{const b=makeNode('button','conversation-item'+(id===activeChatId?' active':'')),av=avatarNode(conversationTitle(id),conversationAvatar(id),'conversation-avatar'),copy=makeNode('span','conversation-copy'),name=makeNode('strong','',conversationTitle(id)),last=makeNode('span','',(m.direction==='outgoing'?'Вы: ':'')+m.text),time=makeNode('span','conversation-time',new Date(m.timestamp).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));copy.append(name,last);b.append(av,copy,time);b.onclick=()=>selectConversation(id);root.append(b);});
}
function renderThread(){
 const root=$('threadMessages');if(!root)return;root.innerHTML='';
 if(!activeChatId){root.innerHTML='<div class="thread-welcome"><strong>Рабочие диалоги</strong><span>Найдите сотрудника слева или выберите существующий чат. Ответы будут сохраняться в истории.</span></div>';return;}
 const title=conversationTitle(activeChatId);$('activeChatName').textContent=title;$('activeChatMeta').textContent=activeEmployee?.group||activeEmployee?.position||activeChatId;const activeAvatar=$('activeChatAvatar');activeAvatar.textContent='';const activeAvatarUrl=conversationAvatar(activeChatId);if(activeAvatarUrl){const img=document.createElement('img');img.src=activeAvatarUrl;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.remove();activeAvatar.textContent=initials(title);};activeAvatar.append(img);}else activeAvatar.textContent=initials(title);
 const items=messagesForChat(activeChatId);if(!items.length){root.innerHTML='<div class="thread-welcome"><strong>Начните диалог</strong><span>История появится здесь после отправки первого сообщения и получения ответа.</span></div>';return;}
 let day='';items.forEach(m=>{const dt=new Date(m.timestamp),key=dt.toLocaleDateString();if(key!==day){day=key;root.append(makeNode('div','thread-day',dt.toLocaleDateString('ru',{day:'numeric',month:'long',year:'numeric'})));}const bubble=makeNode('article','thread-bubble '+(m.direction==='outgoing'?'outgoing':'incoming')),body=makeNode('div','',m.text),meta=makeNode('div','bubble-meta',(m.direction==='outgoing'?'Вы':'Сотрудник')+' · '+dt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));bubble.append(body,meta);root.append(bubble);});
 root.scrollTop=root.scrollHeight;
}
function selectConversation(id,employee=null){activeChatId=String(id||'');activeEmployee=employee||employees.find(x=>x.chatId===activeChatId)||null;$('chatId').value=activeChatId;renderConversationList();renderThread();$('messageText').focus();}
function renderEmployeeSuggestions(){
 const root=$('employeeSearchResults');if(!root)return;const q=$('dmEmployeeSearch').value.trim();root.innerHTML='';if(!q){root.hidden=true;return;}
 const matches=employees.map(e=>({e,score:employeeScore(e,q)})).filter(x=>x.e.chatId&&x.score>=35).sort((a,b)=>b.score-a.score).slice(0,8);
 if(!matches.length){root.hidden=false;root.innerHTML='<div class="recipient-result"><strong>Не найдено</strong><span>Добавьте сотрудника в справочник или уточните запрос.</span></div>';return;}
 root.hidden=false;matches.forEach(({e})=>{const b=makeNode('button','recipient-result'),name=makeNode('strong','',displayEmployee(e)),meta=makeNode('span','',[e.group,e.position,e.chatId].filter(Boolean).join(' · '));b.append(name,meta);b.onclick=()=>{selectConversation(e.chatId,e);$('dmEmployeeSearch').value='';root.hidden=true;};root.append(b);});
}
function macroText(m){const e=activeEmployee||employees.find(x=>x.chatId===activeChatId)||{},c=chatRecord(activeChatId);return String(m.text||'').replaceAll('{имя}',e.firstName||c?.title||displayEmployee(e)).replaceAll('{фамилия}',e.surname||'').replaceAll('{отдел}',e.department||e.group||'').replaceAll('{должность}',e.position||'');}
function renderMacroSelect(query=''){const el=$('messageMacro');if(!el)return;const old=el.value,q=empNorm(query);const filtered=macroItems.filter(m=>!q||empNorm([m.title,m.text,m.department,m.folderPath,(m.buttons||[]).map(b=>b.text).join(' ')].join(' ')).includes(q));el.innerHTML='<option value="">'+(filtered.length?'Выберите шаблон…':'Ничего не найдено')+'</option>'+filtered.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.title)+'</option>').join('');if(filtered.some(m=>m.id===old))el.value=old;syncSelectedMacro();el.onchange=syncSelectedMacro;}
async function loadMacros(){try{const d=await getJson('/api/macros');macroItems=Array.isArray(d.macros)?d.macros.map(x=>({...x,department:String(x.department||''),folderPath:String(x.folderPath||''),buttons:Array.isArray(x.buttons)?x.buttons:[]})):(d.configured?[]:defaultMacros.map(x=>({...x,department:'',folderPath:'',buttons:[]})));if(!d.configured)await post('/api/macros',{macros:macroItems});renderMacroSelect($('macroSearch')?.value||'');}catch(e){macroItems=defaultMacros.map(x=>({...x,department:'',folderPath:'',buttons:[]}));renderMacroSelect($('macroSearch')?.value||'');log('Не удалось загрузить шаблоны: '+e.message,'error');}}
async function loadConversations(){try{const d=await getJson('/api/conversations');conversationMessages=Array.isArray(d.messages)?d.messages:[];renderConversationList();renderThread();}catch(e){log('Не удалось загрузить историю диалогов: '+e.message,'error');}}
function insertSelectedMacro(){const m=macroItems.find(x=>x.id===$('messageMacro').value);if(!m)return alert('Сначала выберите шаблон.');$('messageText').value=macroText(m);$('messageText').focus();previews();}
function openMacroEditorLegacy(){const root=$('macroEditorList');root.innerHTML='';macroItems.forEach((m,i)=>{const row=makeNode('div','macro-editor-item'+(focusMacroId===m.id?' focused':'')),title=document.createElement('input'),body=document.createElement('textarea'),del=makeNode('button','btn danger small','Удалить');title.value=m.title;body.value=m.text;title.setAttribute('aria-label','Название шаблона');body.setAttribute('aria-label','Текст шаблона');title.oninput=()=>m.title=title.value;body.oninput=()=>m.text=body.value;del.onclick=()=>{macroItems.splice(i,1);openMacroEditor();};row.append(title,body,del);root.append(row);});$('macroModal').hidden=false;}
async function saveMacroEditorLegacy(){macroItems=macroItems.filter(x=>x.title.trim()&&x.text.trim());try{await post('/api/macros',{macros:macroItems});$('macroModal').hidden=true;renderMacroSelect();log('Шаблоны сообщений сохранены','success');}catch(e){alert('Не удалось сохранить шаблоны: '+e.message);}}
async function send(){
 const id=activeChatId||$('chatId').value.trim(),raw=$('messageText').value.trim();if(!id)return alert('Сначала найдите сотрудника в справочнике или выберите диалог.');if(!raw)return alert('Введите текст сообщения.');
 const p=parse(raw),b=$('btnSend');let keyboard;try{keyboard=getKeyboard(dmKeyboardRows);}catch(e){alert(e.message);return;}b.disabled=true;b.textContent='Отправка…';
 try{const q={chatId:id,text:p.text};if(p.format)q.format=JSON.stringify(p.format);if(keyboard)q.inlineKeyboardMarkup=JSON.stringify(keyboard);const d=await api('messages/sendText',q),item={direction:'outgoing',chatId:id,text:p.text,format:p.format,msgId:d.msgId||d.msg_id||'',timestamp:new Date().toISOString()};conversationMessages.push(item);await persistConversation(item);selectConversation(id);$('messageText').value='';previews();log('Сообщение отправлено: '+conversationTitle(id)+' · '+(d.msgId||'без ID'),'success');}
 catch(e){log('Ошибка отправки: '+e.message,'error');alert(e.message);}finally{b.disabled=false;b.textContent='Отправить ↗';}
}
async function poll(){
 const d=await api('events/get',{lastEventId,pollTime:25});for(const e of (d.events||[])){lastEventId=Math.max(lastEventId,Number(e.eventId)||0);if(!['newMessage','NEW_MESSAGE'].includes(e.type))continue;const p=e.payload||e,msg=p.message||p,id=(p.chat&&p.chat.chatId)||(p.from&&p.from.userId)||p.chatId||'',textValue=msg.text||p.text||(msg.body&&msg.body.text)||'';if(!id||!textValue)continue;const from=(p.from&&(p.from.firstName||p.from.nick||p.from.userId))||'Сотрудник',item={direction:'incoming',chatId:id,text:textValue,from,eventId:String(e.eventId||''),msgId:String(msg.msgId||p.msgId||''),timestamp:new Date().toISOString()};if((item.eventId&&conversationMessages.some(x=>x.eventId===item.eventId))||(item.msgId&&conversationMessages.some(x=>x.msgId===item.msgId)))continue;conversationMessages.push(item);await persistConversation(item);if(!activeChatId)selectConversation(id);else{renderConversationList();if(activeChatId===id)renderThread();}}
}
function add(o){
 const item={direction:o.direction==='incoming'?'incoming':'outgoing',chatId:String(o.chatId||''),text:String(o.text||''),from:o.from||'',timestamp:(o.time instanceof Date?o.time:new Date()).toISOString(),msgId:o.msgId||'',eventId:o.eventId||''};
 const exists=(item.eventId&&conversationMessages.some(x=>x.eventId===item.eventId))||(item.msgId&&conversationMessages.some(x=>x.msgId===item.msgId));if(!exists){conversationMessages.push(item);persistConversation(item);}
 renderConversationList();if(activeChatId===item.chatId)renderThread();
 if($('messages')){const a=makeNode('article','msg '+item.direction),meta=makeNode('div','meta',(item.from||(item.direction==='incoming'?'Сотрудник':'Вы'))+' · '+item.chatId+' · '+new Date(item.timestamp).toLocaleTimeString()),body=makeNode('div','msgbody',item.text);a.append(meta,body);if($('messages').querySelector('.empty'))$('messages').innerHTML='';$('messages').prepend(a);}
}
function startPoll(){if(isPolling)return;isPolling=true;$('btnPoll').innerHTML='<svg class="icon"><use href="#stop"/></svg>Остановить приём';$('btnPoll').className='btn danger';$('messengerPollStatus').textContent='Получаем ответы…';$('btnMessengerPoll').textContent='■ Остановить входящие';log('Приём входящих событий запущен');(async()=>{while(isPolling){try{await poll();}catch(e){if(!isPolling)break;log('Ошибка приёма: '+e.message,'error');$('messengerPollStatus').textContent='Ошибка: '+e.message;await wait(3000);}}})();$('messengerPollStatus').textContent='Приём активен';}
function stopPoll(){isPolling=false;$('btnPoll').innerHTML='<svg class="icon"><use href="#play"/></svg>Запустить приём';$('btnPoll').className='btn success';$('messengerPollStatus').textContent='Приём выключен';$('btnMessengerPoll').textContent='▶ Включить входящие';log('Приём входящих событий остановлен');}
async function saveEmployeeForm(){
 const chatId=$('employeeChatId').value.trim();if(!chatId)return alert('Для отправки сообщений укажите VK Teams ID / Chat ID. Остальные поля можно заполнить позднее.');
 const id=$('employeeId').value||('emp_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7)),e={id,surname:$('employeeSurname').value.trim(),firstName:$('employeeFirstName').value.trim(),patronymic:$('employeePatronymic').value.trim(),position:$('employeePosition').value.trim(),group:$('employeeGroup').value.trim(),chatId,email:$('employeeEmail').value.trim(),notes:$('employeeNotes').value.trim()};
 const idx=employees.findIndex(x=>x.id===id);if(idx>=0)employees[idx]=e;else employees.push(e);hideEmployeeForm();await saveEmployees();renderEmployeeSuggestions();renderConversationList();
}
function showEmployeeForm(e={}){$('employeeForm').hidden=false;$('employeeId').value=e.id||'';$('employeeSurname').value=e.surname||'';$('employeeFirstName').value=e.firstName||'';$('employeePatronymic').value=e.patronymic||'';$('employeePosition').value=e.position||'';$('employeeGroup').value=e.group||'';$('employeeChatId').value=e.chatId||'';$('employeeEmail').value=e.email||'';$('employeeNotes').value=e.notes||'';$('employeeSurname').focus();const t=$('employeeDialogTitle');if(t)t.textContent=e.id?'Редактирование сотрудника':'Новый сотрудник';}
async function refreshAvatars(){
 const button=$('btnRefreshAvatars');if(button){button.disabled=true;button.textContent='Обновляем…';}
 let employeeUpdated=0,chatUpdated=0,failed=0,notFound=0;
 try{
  for(const employee of employees){const userId=String(employee.userId||employee.messenger_user_id||employee.chatId||'').trim();if(!userId)continue;try{const info=await api('chats/getInfo',{chatId:userId});const avatar=profileAvatar(info);if(avatar&&avatar!==employee.avatarUrl){employee.avatarUrl=avatar;employeeUpdated++;}else if(!avatar)notFound++;}catch(e){failed++;}}
  for(const chat of knownChats){if(!chat.chatId)continue;try{const info=await api('chats/getInfo',{chatId:chat.chatId});const data=info.chat||info;const avatar=profileAvatar(data);if(avatar&&avatar!==chat.avatarUrl){chat.avatarUrl=avatar;chatUpdated++;}else if(!avatar)notFound++;if(data.title)chat.title=data.title;}catch(e){failed++;}}
  const saved=await fetch('/api/employees',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({employees})}),result=await saved.json();if(!saved.ok||result.ok===false)throw Error(result.description||'Не удалось сохранить аватары сотрудников');
  await saveKnownChats();renderEmployees();renderConversationList();renderThread();log('Обновление аватаров: сотрудники '+employeeUpdated+', чаты '+chatUpdated+', без фото '+notFound+(failed?' · ошибки API '+failed:''),'success');
 }catch(e){log('Не удалось обновить аватары: '+e.message,'error');alert(e.message);}
 finally{if(button){button.disabled=false;button.textContent='Обновить аватары';}}
}
function initMessenger(){
 const refreshAvatarsButton=$('btnRefreshAvatars');if(refreshAvatarsButton)refreshAvatarsButton.onclick=refreshAvatars;
 const macroManage=$('btnMacroManage');if(macroManage)macroManage.onclick=()=>{activateView('automation');document.querySelector('[data-automation-tab="macros"]')?.click();};
 const macroSearch=$('macroSearch');if(macroSearch)macroSearch.addEventListener('input',()=>renderMacroSelect(macroSearch.value));
 $('dmEmployeeSearch').addEventListener('input',renderEmployeeSuggestions);$('conversationSearch').addEventListener('input',renderConversationList);// The extended messenger initializer wires the shift filter and refreshes the date-specific schedule.
 $('btnMessengerPoll').onclick=()=>isPolling?stopPoll():startPoll();
 $('btnChatRefresh').onclick=loadConversations;$('btnMacroInsert').onclick=insertSelectedMacro;
 $('btnMacroClose').onclick=$('btnMacroCancel').onclick=()=>$('macroModal').hidden=true;
 $('btnMacroAdd').onclick=()=>{const title=$('newMacroTitle').value.trim(),textValue=$('newMacroText').value.trim();if(!title||!textValue)return alert('Укажите название и текст шаблона.');const item={id:'macro_'+Date.now().toString(36),title,text:textValue,department:$('automationDepartmentFilter')?.value||'',folderPath:$('automationFolderFilter')?.value&&$('automationFolderFilter').value!=='__all__'?$('automationFolderFilter').value:'',buttons:[]};macroItems.push(item);$('newMacroTitle').value='';$('newMacroText').value='';openMacroEditor(item.id);};
 $('btnMacroSave').onclick=saveMacroEditor;$('macroModal').addEventListener('click',e=>{if(e.target===$('macroModal'))$('macroModal').hidden=true;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('macroModal').hidden)$('macroModal').hidden=true;});
 $('messageText').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send();}});
 loadConversations();loadMacros().then(renderAutomationMacros);renderEmployeeSuggestions();
}
initMessenger();


/* Follow-up hardening: tolerate successful API responses without an explicit ok field. */
async function api(method,params={}){const j=await post('/api/request',{method,params});if(j.ok===false)throw Error(j.description||JSON.stringify(j));return j;}
function employeeFullName(e){return [e.surname,e.firstName,e.patronymic].filter(Boolean).join(' ')||e.displayName||e.email||e.chatId||'Без имени';}
async function loadEmployees(){try{const r=await fetch('/api/employees'),d=await r.json();if(!r.ok)throw Error(d.description||'Не удалось загрузить справочник');employees=Array.isArray(d.employees)?d.employees:[];renderEmployees();renderEmployeeSuggestions();renderConversationList();renderWorkspaceUI();}catch(e){$('employeeCount').textContent='Ошибка загрузки: '+e.message;log('Справочник: '+e.message,'error');}}
async function loadConfig(){
 try{const c=await(await fetch('/api/config')).json();$('apiUrl').value=c.apiBase;$('broadcastDomain').value=c.broadcastDomain;$('broadcastDelay').value=c.broadcastDelay;$('token').placeholder=c.configured?'Токен уже сохранён. Введите новый для замены.':'Введите токен бота';
  if(c.configured){try{const d=await api('self/get'),n=d.nick||d.firstName||d.userId||'Подключено';connection(true,'Бот: '+n);log('Токен и подключение проверены','success');if(extendedDataLoaded){if(!isPolling)startPoll();}else pendingAutoStart=true;}catch(e){connection(false,'Ошибка токена/API');log('Проверка токена не пройдена: '+e.message,'error');}}
 }catch(e){log('Не удалось загрузить настройки: '+e.message,'error');}
}


/* Messenger workspace extensions: groups, channels, profiles, shift workspaces and triggers. */

function normalizedChatType(v){const x=String(v||'').toLowerCase();if(x.includes('channel'))return 'channel';if(x.includes('group')||x.includes('chat'))return 'group';if(x.includes('private')||x.includes('direct')||x.includes('user'))return 'private';return 'unknown';}
function eventPayload(e){return e&&e.payload&&typeof e.payload==='object'?e.payload:e||{};}
function eventChat(p){return p.chat||p.conversation||p.chatInfo||p.message?.chat||p.callbackQuery?.message?.chat||p.callback_query?.message?.chat||p.callback?.message?.chat||{};}
function eventChatId(p){const c=eventChat(p),u=eventUser(p);return String(c.chatId||c.chat_id||c.id||p.chatId||p.chat_id||p.conversationId||u.userId||u.user_id||u.id||'').trim();}
function eventUser(p){return p.from||p.from_||p.fromUser||p.user||p.sender||p.from_user||p.message?.from||p.message?.from_||p.callbackQuery?.from||p.callback_query?.from||p.callback?.from||{};}
function profileAvatar(u){if(!u||typeof u!=='object')return '';const keys=['avatarUrl','avatar_url','avatar','photoUrl','photo_url','photo','photos','picture','smallPhoto','bigPhoto','preview','url','href','src','user','contact','chat','profile','members','users'];const seen=new Set(),queue=[u];while(queue.length){const value=queue.shift();if(!value||typeof value!=='object'||seen.has(value))continue;seen.add(value);if(Array.isArray(value)){queue.push(...value.slice(0,20));continue;}for(const key of keys){const v=value[key];if(typeof v==='string'&&/^https?:\/\//i.test(v)){if(/\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(v)||/avatar|get\?|photo|image/i.test(v))return v;}else if(v&&typeof v==='object')queue.push(v);}}return '';}
function profileName(u){return [u.firstName||u.first_name,u.lastName||u.last_name].filter(Boolean).join(' ').trim()||u.name||u.fullName||u.full_name||u.nick||u.username||u.userId||u.user_id||'';}
function ensureChat(p,eventType){
 const c=eventChat(p),u=eventUser(p),userId=String(u.userId||u.user_id||u.id||''),chatId=eventChatId(p)||userId;
 if(!chatId)return null;
 const type=normalizedChatType(c.type||p.chatType||p.chat_type||(c.title||c.name?'group':'private')),name=String(c.title||c.name||c.displayName||'').trim(),sender=profileName(u),avatar=type==='private'?profileAvatar(u):profileAvatar(c);
 let item=knownChats.find(x=>x.chatId===chatId);
 if(!item){item={chatId,title:name||(type==='private'?sender:'Чат '+chatId),type,readEnabled:true,updatedAt:new Date().toISOString(),avatarUrl:avatar};knownChats.unshift(item);}
 else{if(name)item.title=name;else if(type==='private'&&sender&&item.readEnabled!==false)item.title=sender;if(type!=='unknown')item.type=type;if(avatar&&item.readEnabled!==false)item.avatarUrl=avatar;item.updatedAt=new Date().toISOString();}
 if(userId)item.userId=userId;
 if(sender&&item.readEnabled!==false)item.lastSender=sender;
 item.lastEventType=eventType||'';
 if(extendedDataLoaded)saveKnownChats();
 return {item,user:u,userId,sender,avatar};
}
async function saveKnownChats(){try{await post('/api/chats',{chats:knownChats});}catch(e){log('Не удалось сохранить список чатов: '+e.message,'error');}}
async function saveShiftWorkspaces(){try{await post('/api/workspaces',{workspaces:shiftWorkspaces});}catch(e){log('Не удалось сохранить рабочие пространства: '+e.message,'error');}}
async function saveAutomationTriggers(){try{const d=await post('/api/triggers',{triggers:automationTriggers});if(Number(d.count)!==automationTriggers.length)throw Error('Сервер сохранил '+(d.count??'неизвестно')+' из '+automationTriggers.length+' триггеров. Проверьте версию server.js.');log('Триггеры сохранены: '+d.count,'success');return true;}catch(e){log('Не удалось сохранить триггеры: '+e.message,'error');return false;}}
async function loadExtendedData(){
 const tasks=await Promise.allSettled([getJson('/api/chats'),getJson('/api/workspaces'),getJson('/api/triggers'),getJson('/api/automation/folders')]);
 const [chatResult,workspaceResult,triggerResult,folderResult]=tasks;
 if(chatResult.status==='fulfilled'){
  const stored=Array.isArray(chatResult.value.chats)?chatResult.value.chats:[],merged=[...stored,...knownChats.filter(x=>!stored.some(y=>y.chatId===x.chatId))],hadLocalChats=merged.length>stored.length;
  knownChats=merged;if(hadLocalChats)saveKnownChats();
 }else log('Не удалось загрузить список чатов: '+chatResult.reason.message,'error');
 if(workspaceResult.status==='fulfilled')shiftWorkspaces=Array.isArray(workspaceResult.value.workspaces)?workspaceResult.value.workspaces:[];
 else log('Не удалось загрузить рабочие пространства: '+workspaceResult.reason.message,'error');
 if(triggerResult.status==='fulfilled'){
  const t=triggerResult.value;automationTriggers=Array.isArray(t.triggers)?t.triggers.map((raw,i)=>{const x={...(raw||{})};x.id=String(x.id||x.triggerId||('legacy_trigger_'+i));x.title=String(x.title||x.name||('Старое правило '+(i+1)));x.event=['callback','callbackQuery','button'].includes(x.event||x.type)?'callback':'message';x.chatId=String(x.chatId||x.sourceChatId||'');x.contains=String(x.contains||x.textContains||x.keyword||'');x.callbackData=String(x.callbackData||x.callback||'');x.targetChatId=String(x.targetChatId||x.notifyChatId||x.recipientChatId||x.targetChat||x.recipient||'');x.message=String(x.message||x.response||x.actionText||'Уведомление от бота');x.enabled=x.enabled!==false&&x.isEnabled!==false&&x.active!==false&&x.isActive!==false&&x.status!=='disabled';return x;}):[];
  if(!t.configured){automationTriggers=defaultTriggerExamples();if(!await saveAutomationTriggers())automationTriggers=[];else log('Добавлены примеры триггеров. Укажите адресата и включите нужные правила.','success');}
 }else{automationTriggers=[];log('Не удалось загрузить триггеры: '+triggerResult.reason.message,'error');}
 if(folderResult.status==='fulfilled')automationFolders=Array.isArray(folderResult.value.folders)?folderResult.value.folders:[];else log('Не удалось загрузить папки автоматизации: '+folderResult.reason.message,'error');
 extendedDataLoaded=true;renderAutomationFolders();renderConversationList();renderWorkspaceUI();renderTriggerList();renderMacroSelect($('macroSearch')?.value||'');renderAutomationMacros();
 if(pendingAutoStart&&!isPolling){pendingAutoStart=false;startPoll();}
}
function chatRecord(id){return knownChats.find(x=>x.chatId===id)||null;}
function avatarNode(title,url,cls='conversation-avatar'){
 const n=makeNode('span',cls),fallback=()=>{n.textContent=initials(title);};if(url&&/^https?:\/\//i.test(url)){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.remove();fallback();};n.append(img);}else fallback();return n;
}
function conversationTitle(id){const e=employees.find(x=>x.chatId===id),c=chatRecord(id);return e?displayEmployee(e):(c?.title||id);}
function conversationAvatar(id){const e=employees.find(x=>x.chatId===id),c=chatRecord(id);return (e&&e.avatarUrl)||(c&&c.avatarUrl)||'';}
function renderConversationList(){
 const root=$('dmConversations');if(!root)return;
 const q=empNorm($('conversationSearch')?.value||''),kind=$('chatKindFilter')?.value||'all',latest=new Map();
 conversationMessages.forEach(m=>{const prev=latest.get(m.chatId);if(!prev||new Date(m.timestamp)>new Date(prev.timestamp))latest.set(m.chatId,m);});
 let registryChanged=false;
 latest.forEach((m,id)=>{if(!chatRecord(id)){const employee=employees.find(e=>e.chatId===id);knownChats.push({chatId:id,title:m.chatTitle||(employee?displayEmployee(employee):id),type:m.chatType||'private',readEnabled:true,updatedAt:m.timestamp||new Date().toISOString(),avatarUrl:m.avatarUrl||employee?.avatarUrl||'',lastMessage:m.text||'',lastSender:m.senderName||m.from||''});registryChanged=true;}});
 if(registryChanged&&extendedDataLoaded)saveKnownChats();
 const options=$('knownChatOptions');if(options)options.innerHTML=knownChats.map(c=>'<option value="'+esc(c.chatId)+'">'+esc(c.title||c.chatId)+' · '+esc(c.type||'чат')+'</option>').join('');
 const onShift=kind==='on_shift_today'?todayShiftEmployees():[];const controls=$('onShiftControls'),departmentPicker=$('onShiftDepartmentFilter'),sortPicker=$('onShiftSort');if(controls)controls.hidden=kind!=='on_shift_today';if(departmentPicker){const old=departmentPicker.value,departments=[...new Set(onShift.map(e=>e._scheduleDepartment||e.department||e.group||'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));departmentPicker.innerHTML='<option value="">Все отделы</option>'+departments.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');departmentPicker.value=departments.includes(old)?old:'';}const department=departmentPicker?.value||'',sort=sortPicker?.value||'alphabet';const sortValue=e=>({alphabet:displayEmployee(e),department:e._scheduleDepartment||e.department||e.group||'—',position:e._schedulePosition||e.position||e.role_label||'—'}[sort]||displayEmployee(e));const visibleShift=onShift.filter(e=>!department||(e._scheduleDepartment||e.department||e.group||'')===department).sort((a,b)=>sortValue(a).localeCompare(sortValue(b),'ru')||displayEmployee(a).localeCompare(displayEmployee(b),'ru'));const ids=kind==='on_shift_today'?new Set(visibleShift.filter(e=>e.chatId).map(e=>e.chatId)):new Set([...knownChats.map(c=>c.chatId),...latest.keys()]);
 const rows=[...ids].map(id=>({id,c:chatRecord(id),m:latest.get(id)})).filter(x=>(kind==='on_shift_today'||kind==='all'||(x.c?.type||'private')===kind)&&(!q||empNorm(conversationTitle(x.id)+' '+x.id+' '+(x.m?.text||'')).includes(q))).sort((a,b)=>kind==='on_shift_today'?sortValue(visibleShift.find(e=>e.chatId===a.id)||{}).localeCompare(sortValue(visibleShift.find(e=>e.chatId===b.id)||{}),'ru'):new Date(b.m?.timestamp||b.c?.updatedAt||0)-new Date(a.m?.timestamp||a.c?.updatedAt||0));
 root.innerHTML='';const count=$('knownChatCount');if(count)count.textContent=kind==='on_shift_today'?visibleShift.length+' сотрудников на смене сегодня':rows.length+' чатов';
 if(!rows.length&&kind!=='on_shift_today'){root.innerHTML='<div class="empty">Чатов пока нет. Добавьте бота в группу или начните личный диалог, чтобы панель обнаружила чат.</div>';return;}
 if(!rows.length&&kind==='on_shift_today')root.innerHTML='<div class="empty">'+(visibleShift.length?'Сотрудники найдены по графику, но у них пока нет привязанного VK Teams ID.':'На сегодня не найдено рабочих смен. Проверьте, что сохранён график за текущий месяц.')+'</div>';
 rows.forEach(({id,c,m})=>{
  const b=makeNode('button','conversation-item'+(id===activeChatId?' active':'')),av=avatarNode(conversationTitle(id),conversationAvatar(id)),copy=makeNode('span','conversation-copy'),name=makeNode('strong','',conversationTitle(id)),kindLabel=kind==='on_shift_today'?'Смена сегодня':c?.type==='group'?'Группа':c?.type==='channel'?'Канал':'Личный чат',last=makeNode('span','',(m?(m.direction==='outgoing'?'Вы: ':'')+m.text:(c?.lastMessage||kindLabel))),time=makeNode('span','conversation-time',m?new Date(m.timestamp).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'');
  if(c&&!c.readEnabled)last.textContent='Чтение отключено';
  copy.append(name,last);b.append(av,copy,time);b.onclick=()=>selectConversation(id);root.append(b);
 });
 if(kind==='on_shift_today'){const unlinked=visibleShift.filter(e=>!e.chatId);if(unlinked.length){const note=makeNode('div','empty','Есть в графике, но без VK Teams ID: '+unlinked.map(e=>employeeFullName(e)||e.scheduleName||e.id).join(', '));root.append(note);}}
}
function renderThread(){
 const root=$('threadMessages');if(!root)return;root.innerHTML='';
 if(!activeChatId){root.innerHTML='<div class="thread-welcome"><strong>Рабочие диалоги</strong><span>Выберите личный или групповой чат слева.</span></div>';return;}
 const title=conversationTitle(activeChatId),record=chatRecord(activeChatId),employee=employees.find(x=>x.chatId===activeChatId);
 $('activeChatName').textContent=title;
 $('activeChatMeta').textContent=[record?.type==='group'?'Групповой чат':record?.type==='channel'?'Канал':'Личный чат',employee?.group,employee?.position,activeChatId].filter(Boolean).join(' · ');
 const av=$('activeChatAvatar');if(av){av.innerHTML='';const n=avatarNode(title,conversationAvatar(activeChatId),'chat-avatar');av.replaceWith(n);n.id='activeChatAvatar';}
 const toggle=$('btnChatReadToggle');if(toggle){toggle.disabled=false;toggle.textContent='Чтение: '+(record?.readEnabled===false?'выкл.':'вкл.');toggle.classList.toggle('danger',record?.readEnabled===false);}
 const items=messagesForChat(activeChatId);
 if(record?.readEnabled===false){root.innerHTML='<div class="thread-welcome"><strong>Чтение этого чата отключено</strong><span>События продолжают поступать, но текст сообщений не сохраняется и триггеры не запускаются. Включите чтение, чтобы продолжить.</span></div>';return;}
 if(!items.length){root.innerHTML='<div class="thread-welcome"><strong>Начните диалог</strong><span>История появится после отправки первого сообщения или получения события.</span></div>';return;}
 let day='';items.forEach(m=>{const dt=new Date(m.timestamp),key=dt.toLocaleDateString();if(key!==day){day=key;root.append(makeNode('div','thread-day',dt.toLocaleDateString('ru',{day:'numeric',month:'long',year:'numeric'})));}const bubble=makeNode('article','thread-bubble '+(m.direction==='outgoing'?'outgoing':'incoming')),sender=makeNode('div','bubble-sender',m.senderName||m.from||(m.direction==='outgoing'?'Вы':'Сотрудник')),body=makeNode('div','thread-body',m.text),meta=makeNode('div','bubble-meta',(m.editedAt?'изменено · ':'')+dt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));if(m.direction==='incoming'&&m.avatarUrl)bubble.append(avatarNode(sender.textContent,m.avatarUrl,'thread-message-avatar'));bubble.append(sender,body,meta);if(m.direction==='outgoing'&&m.msgId){const actions=makeNode('div','thread-message-actions'),edit=makeNode('button','btn secondary small','Изменить'),del=makeNode('button','btn danger small','Удалить');edit.type=del.type='button';edit.onclick=async()=>{const value=prompt('Изменить отправленное сообщение:',m.text);if(value===null||!value.trim()||value.trim()===m.text)return;try{await post('/api/messages/edit',{chatId:m.chatId,msgId:m.msgId,text:value.trim()});m.text=value.trim();m.editedAt=new Date().toISOString();await persistConversation(m);renderThread();renderConversationList();}catch(e){alert(e.message);}};del.onclick=async()=>{if(!confirm('Удалить сообщение бота из чата?'))return;try{await post('/api/messages/delete',{chatId:m.chatId,msgId:m.msgId});conversationMessages=conversationMessages.filter(x=>x!==m);renderThread();renderConversationList();}catch(e){alert(e.message);}};actions.append(edit,del);bubble.append(actions);}root.append(bubble);});
 root.scrollTop=root.scrollHeight;
}
function selectConversation(id,employee=null){
 activeChatId=String(id||'');activeEmployee=employee||employees.find(x=>x.chatId===activeChatId)||null;
 if(!activeEmployee){const c=chatRecord(activeChatId);if(c&&c.userId)activeEmployee={chatId:activeChatId,userId:c.userId,firstName:c.title||'',avatarUrl:c.avatarUrl||''};}
 $('chatId').value=activeChatId;renderConversationList();renderThread();if($('messageText'))$('messageText').focus();
}
function renderEmployeeSuggestions(){
 const root=$('employeeSearchResults');if(!root)return;const q=$('dmEmployeeSearch').value.trim();root.innerHTML='';if(!q){root.hidden=true;return;}
 const candidates=[...employees];
 knownChats.filter(c=>c.type==='private'&&!employees.some(e=>e.chatId===c.chatId)).forEach(c=>candidates.push({id:'chat_'+c.chatId,chatId:c.chatId,firstName:c.title||'',avatarUrl:c.avatarUrl||'',userId:c.userId||''}));
 const matches=candidates.map(e=>({e,score:employeeScore(e,q)})).filter(x=>x.e.chatId&&x.score>=35).sort((a,b)=>b.score-a.score).slice(0,10);
 if(!matches.length){root.hidden=false;root.innerHTML='<div class="recipient-result"><strong>Не найдено</strong><span>Сотрудник появится здесь после первого сообщения боту или добавления в справочник.</span></div>';return;}
 root.hidden=false;matches.forEach(({e})=>{const b=makeNode('button','recipient-result'),name=makeNode('strong','',displayEmployee(e)),meta=makeNode('span','',[e.group,e.position,e.chatId].filter(Boolean).join(' · '));b.append(name,meta);b.onclick=()=>{selectConversation(e.chatId,e);$('dmEmployeeSearch').value='';root.hidden=true;};root.append(b);});
}
function employeeIdentityKey(value){return empNorm(value).split(' ').filter(Boolean).sort().join(' ');}
async function hydrateProfile(chatId,userId,user){
 const id=String(chatId||userId||''),profileId=String(userId||id);if(!id||profileLookups.has(id))return;profileLookups.add(id);
 try{
  const d=await api('chats/getInfo',{chatId:id}),u={...user,...d},name=profileName(u),avatar=profileAvatar(d)||profileAvatar(u),record=chatRecord(chatId);
  if(record){if(name)record.title=name;if(avatar)record.avatarUrl=avatar;if(u.type)record.type=normalizedChatType(u.type);await saveKnownChats();}
  const first=u.firstName||u.first_name||name.split(' ')[0]||'',last=u.lastName||u.last_name||name.split(' ').slice(1).join(' '),key=employeeIdentityKey(name);
  let emp=employees.find(x=>String(x.chatId||'')===id||String(x.userId||'')===profileId||String(x.messenger_user_id||'')===profileId);
  // A schedule/import directory card is the canonical employee record. Attach VK Teams
  // identifiers to it instead of creating a second card for the same full name.
  const sameName=key?employees.filter(x=>x!==emp&&employeeIdentityKey(employeeFullName(x))===key):[];
  const canonical=sameName.filter(x=>!String(x.id||'').startsWith('vk_'));
  if(canonical.length===1){
   const target=canonical[0];
   if(emp&&emp!==target){
    target.firstName=target.firstName||emp.firstName;target.surname=target.surname||emp.surname;target.patronymic=target.patronymic||emp.patronymic;
    target.position=target.position||emp.position;target.group=target.group||emp.group;target.team=target.team||emp.team;target.department=target.department||emp.department;
    target.role_label=target.role_label||emp.role_label;target.email=target.email||emp.email;target.notes=target.notes||emp.notes;
    if(emp.avatarUrl)target.avatarUrl=target.avatarUrl||emp.avatarUrl;
    employees=employees.filter(x=>x!==emp);
   }
   emp=target;
  }else if(!emp&&canonical.length>1){
   log('Профиль VK Teams «'+name+'» не привязан: в справочнике найдено несколько сотрудников с таким ФИО. Укажите ID вручную, чтобы избежать ошибочной привязки.','error');
  }
  if(emp){
   // Keep the directory's spelling and organizational fields; only fill missing name parts.
   if(first&&!emp.firstName)emp.firstName=first;if(last&&!emp.surname)emp.surname=last;
   if(u.nick)emp.email=emp.email||u.nick;if(avatar)emp.avatarUrl=avatar;
   emp.chatId=id;emp.userId=profileId;emp.messenger_user_id=emp.messenger_user_id||profileId;
   await saveEmployees();
  }else if(name&&canonical.length===0){
   employees.push({id:'vk_'+profileId,chatId:id,userId:profileId,messenger_user_id:profileId,surname:last,firstName:first||name,patronymic:'',position:'',group:'',email:u.nick||'',notes:'',avatarUrl:avatar,source:'vk_teams'});
   await saveEmployees();
  }
  renderConversationList();if(activeChatId===chatId)renderThread();
 }catch(e){log('Не удалось обновить профиль VK Teams ('+id+'): '+e.message,'error');}
}
function macroText(m){const e=activeEmployee||employees.find(x=>x.chatId===activeChatId)||{},c=chatRecord(activeChatId);return String(m.text||'').replaceAll('{имя}',e.firstName||c?.title||displayEmployee(e)).replaceAll('{фамилия}',e.surname||'').replaceAll('{отдел}',e.department||e.group||'').replaceAll('{должность}',e.position||'');}
function syncSelectedMacro(){const m=macroItems.find(x=>x.id===$('messageMacro')?.value);selectedMacroId=m?.id||'';selectedMacroButtons=m&&Array.isArray(m.buttons)?m.buttons.map(b=>({...b})):[];}
function renderMacroSelect(query=''){const el=$('messageMacro');if(!el)return;const old=el.value,q=empNorm(query);const filtered=macroItems.filter(m=>!q||empNorm([m.title,m.text,m.department,m.folderPath,(m.buttons||[]).map(b=>b.text).join(' ')].join(' ')).includes(q));el.innerHTML='<option value="">'+(filtered.length?'Выберите шаблон…':'Ничего не найдено')+'</option>'+filtered.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.title)+(m.buttons?.length?' · с кнопками ('+m.buttons.length+')':'')+'</option>').join('');if(filtered.some(m=>m.id===old))el.value=old;syncSelectedMacro();el.onchange=syncSelectedMacro;}
function insertSelectedMacro(){const m=macroItems.find(x=>x.id===$('messageMacro').value);if(!m)return alert('Сначала выберите шаблон.');syncSelectedMacro();$('messageText').value=macroText(m);$('messageText').focus();previews();}
function macroKeyboard(){const buttons=[],unavailable=[];selectedMacroButtons.forEach(b=>{const t=automationTriggers.find(x=>x.id===b.triggerId);if(t&&t.event==='callback'&&t.enabled!==false&&String(t.targetChatId||'').trim())buttons.push({text:b.text,callbackData:'trigger:'+t.id,style:'primary'});else unavailable.push(b.text||b.triggerId);});if(unavailable.length)log('Кнопки макроса пропущены: включите связанные callback-триггеры и укажите им чат назначения ('+unavailable.join(', ')+')','error');const rows=[];for(let i=0;i<buttons.length;i+=3)rows.push(buttons.slice(i,i+3));return rows.length?rows:null;}
function openMacroEditor(focusMacroId=''){
 const root=$('macroEditorList');root.innerHTML='';
 macroItems.forEach((m,i)=>{
  if(!Array.isArray(m.buttons))m.buttons=[];
  const row=makeNode('div','macro-editor-item'+(focusMacroId===m.id?' focused':'')),title=document.createElement('input'),body=document.createElement('textarea'),del=makeNode('button','btn danger small','Удалить'),meta=makeNode('div','macro-editor-meta'),department=document.createElement('input'),folder=document.createElement('select');
  title.value=m.title;body.value=m.text;department.value=m.department||'';department.placeholder='Отдел';folder.innerHTML=folderSelectOptions(m.folderPath||'');title.setAttribute('aria-label','Название шаблона');body.setAttribute('aria-label','Текст шаблона');title.oninput=()=>m.title=title.value;body.oninput=()=>m.text=body.value;department.oninput=()=>m.department=department.value;folder.value=m.folderPath||'';folder.onchange=()=>m.folderPath=folder.value;meta.append(department,folder);del.onclick=()=>{macroItems.splice(i,1);openMacroEditor();};
  const actionBox=makeNode('div','macro-action-editor'),label=makeNode('strong','','Кнопки действий'),controls=makeNode('div','macro-action-controls'),caption=document.createElement('input'),pick=document.createElement('select'),addButton=makeNode('button','btn secondary small','Добавить кнопку');
  caption.placeholder='Подпись кнопки';const callbackTriggers=automationTriggers.filter(t=>t.event==='callback');pick.innerHTML='<option value="">Выберите callback-триггер…</option>'+callbackTriggers.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+(t.enabled===false||!String(t.targetChatId||'').trim()?' · выключен':' · активен')+'</option>').join('');if(!callbackTriggers.length)pick.disabled=true;
  addButton.type='button';addButton.onclick=()=>{const triggerId=pick.value,textValue=caption.value.trim();if(!triggerId||!textValue)return alert('Укажите подпись и выберите callback-триггер.');m.buttons.push({text:textValue,triggerId});caption.value='';renderMacroButtonList(m,buttonList);};
  const buttonList=makeNode('div','macro-button-list');renderMacroButtonList(m,buttonList);controls.append(caption,pick,addButton);if(!callbackTriggers.length){const hint=makeNode('div','macro-editor-trigger-hint','Чтобы добавить кнопку, сначала создайте callback-триггер.');const createTrigger=makeNode('button','btn secondary small','Создать callback-триггер');createTrigger.type='button';createTrigger.onclick=()=>{ $('macroModal').hidden=true;activateView('automation');document.querySelector('[data-automation-tab="triggers"]')?.click();showTriggerEditor();resetTriggerForm();$('triggerEvent').value='callback';$('triggerContainsWrap').hidden=true;$('triggerCallbackWrap').hidden=false;$('triggerTitle').focus();};hint.append(createTrigger);actionBox.append(hint);}else if(!callbackTriggers.some(t=>t.enabled!==false&&String(t.targetChatId||'').trim()))actionBox.append(makeNode('small','hint','Кнопку можно добавить к макросу, но для её работы включите связанный триггер и укажите чат назначения.'));actionBox.append(label,controls,buttonList);row.append(title,body,meta,del,actionBox);root.append(row);
 });
 $('macroModal').hidden=false;
 if(focusMacroId){const focused=[...root.children].find((node,i)=>macroItems[i]?.id===focusMacroId);focused?.scrollIntoView({block:'center'});}
}
function renderMacroButtonList(m,root){root.innerHTML='';(m.buttons||[]).forEach((b,i)=>{const chip=makeNode('span','macro-action-chip',b.text+' · '+(automationTriggers.find(t=>t.id===b.triggerId)?.title||'триггер'));const x=makeNode('button','','×');x.type='button';x.onclick=()=>{m.buttons.splice(i,1);renderMacroButtonList(m,root);};chip.append(x);root.append(chip);});}
async function saveMacroEditor(){
 const cleaned=macroItems.filter(x=>String(x.title||'').trim()&&String(x.text||'').trim());
 try{const d=await post('/api/macros',{macros:cleaned});if(Number(d.count)!==cleaned.length)throw Error('Сервер сохранил '+(d.count??'неизвестно')+' из '+cleaned.length+' макросов. Проверьте версию server.js.');
  macroItems=cleaned;$('macroModal').hidden=true;renderMacroSelect($('macroSearch')?.value||'');renderAutomationFolders();renderAutomationMacros();log('Библиотека макросов сохранена: '+d.count,'success');
 }catch(e){alert('Не удалось сохранить шаблоны: '+e.message);log('Ошибка сохранения макросов: '+e.message,'error');}
}
async function send(){
 const id=activeChatId||$('chatId').value.trim(),raw=$('messageText').value.trim();if(!id)return alert('Сначала найдите сотрудника или выберите чат.');if(!raw)return alert('Введите текст сообщения.');
 const p=parse(raw),b=$('btnSend');let keyboard;try{keyboard=getKeyboard(dmKeyboardRows);}catch(e){alert(e.message);return;}
 syncSelectedMacro();const actionRows=macroKeyboard();if(actionRows)keyboard=[...(keyboard||[]),...actionRows];if(keyboard&&keyboard.length>8)return alert('В одном сообщении допускается не более 8 рядов кнопок.');if(selectedMacroButtons.length&&!actionRows)log('Сообщение будет отправлено без кнопок макроса: проверьте, что связанные callback-триггеры включены и у них задан адресат.','error');
 b.disabled=true;b.textContent='Отправка…';
 try{
  const q={chatId:id,text:p.text};if(p.format)q.format=JSON.stringify(p.format);if(keyboard?.length)q.inlineKeyboardMarkup=JSON.stringify(keyboard);
  const d=await api('messages/sendText',q),item={direction:'outgoing',chatId:id,text:p.text,msgId:d.msgId||d.msg_id||'',timestamp:new Date().toISOString(),chatTitle:conversationTitle(id),chatType:chatRecord(id)?.type||'private'};
  conversationMessages.push(item);await persistConversation(item);selectConversation(id);$('messageText').value='';$('messageMacro').value='';selectedMacroId='';selectedMacroButtons=[];previews();log('Сообщение отправлено: '+conversationTitle(id)+' · '+(d.msgId||d.msg_id||'без ID'),'success');
 }catch(e){log('Ошибка отправки: '+e.message,'error');alert(e.message);}finally{b.disabled=false;b.textContent='Отправить ↗';}
}
async function executeTriggers(kind,p,chatId,user){
  const outer=p||{};p=outer.callbackQuery||outer.callback_query||outer;user=user||eventUser(outer)||p.from||p.from_||p.user||{};
  const data=String(p.callbackData||p.callback_data||p.data||p.button?.callbackData||p.button?.callback_data||''),textValue=String((p.message||p).text||p.text||'').toLocaleLowerCase('ru'),sender=profileName(user)||'Сотрудник',employee=employees.find(x=>x.chatId===chatId||x.userId===user.userId||x.userId===user.user_id||x.userId===user.id)||{},chat=chatRecord(chatId);
  const firstName=employee.firstName||user.firstName||user.first_name||sender.split(' ')[0]||sender,lastName=employee.surname||user.lastName||user.last_name||sender.split(' ').slice(1).join(' '),department=employee.group||'',position=employee.position||'',buttonText=String(p.buttonText||p.button_text||p.button?.text||p.text||data||'Кнопка');
  const isMatch=t=>t&&t.event===kind&&(kind==='callback'?(data===('trigger:'+t.id)||data===t.callbackData||data===t.id):(!t.contains||textValue.includes(String(t.contains).toLocaleLowerCase('ru'))));
  let candidates=automationTriggers.filter(isMatch);
  // Refresh once: another open panel tab may have changed triggers after this tab loaded.
  if(kind==='callback'&&!candidates.length){
   try{const latest=await getJson('/api/triggers');if(Array.isArray(latest.triggers)){automationTriggers=latest.triggers;renderTriggerList();renderMacroSelect();candidates=automationTriggers.filter(isMatch);}}
   catch(e){log('Не удалось обновить триггеры перед обработкой кнопки: '+e.message,'error');}
  }
  const matches=candidates.filter(t=>t.enabled!==false&&(!t.chatId||String(t.chatId)===String(chatId))&&String(t.targetChatId||'').trim());
  let completed=0;
  if(kind==='callback'&&!matches.length){
   const byId=candidates[0],reason=!byId?'ID кнопки не найден среди callback-триггеров':byId.enabled===false?'найденный триггер выключен':byId.chatId&&String(byId.chatId)!==String(chatId)?'триггер ограничен другим исходным чатом':'у триггера не указан чат назначения';
   log('Callback не выполнен: '+data+' · '+reason+' · '+sender,'error');
  }
  for(const t of matches){
   const actionButton=String(p.buttonText||p.button_text||p.button?.text||t.title||buttonText);const msg=String(t.message||'').replaceAll('{имя}',firstName).replaceAll('{фамилия}',lastName).replaceAll('{отдел}',department).replaceAll('{должность}',position).replaceAll('{сотрудник}',sender).replaceAll('{кнопка}',actionButton).replaceAll('{действие}',t.title).replaceAll('{чат}',chat?.title||chatId).replaceAll('{текст}',String((p.message||p).text||p.text||''));
   try{await api('messages/sendText',{chatId:t.targetChatId,text:msg});completed++;log('Триггер выполнен: '+t.title+' · '+sender+' → '+t.targetChatId,'success');}
   catch(e){log('Ошибка триггера «'+t.title+'»: '+e.message,'error');}
  }
  return completed;
}
function resolveAssistantProfile(chatId,user){const userId=String(user?.userId||user?.user_id||user?.id||''),emp=employees.find(x=>userId&&[x.userId,x.messenger_user_id,x.chatId].some(v=>String(v||'')===userId))||employees.find(x=>String(x.chatId||'')===String(chatId));const department=String(emp?.department||emp?.group||emp?.team||'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е');const norm=v=>String(v||'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е');const rank={chat:4,user:3,department:2,tag:1};return (coordinatorConfig.profiles||[]).filter(p=>p.enabled!==false&&((p.scope==='chat'&&String(p.match)===String(chatId))||(p.scope==='user'&&String(p.match)===userId)||(p.scope==='department'&&norm(p.match)===department))).sort((a,b)=>(rank[b.scope]||0)-(rank[a.scope]||0))[0]||null;}
async function sendRichBotMessage(chatId,markdown){const p=parse(markdown),q={chatId,text:p.text};if(p.format)q.format=JSON.stringify(p.format);return api('messages/sendText',q);}
async function respondScheduleButton(chatId,user,period){
 await refreshShiftSchedule();
 const userId=String(user?.userId||user?.user_id||user?.id||''),userName=profileName(user)||'';
 const norm=v=>String(v||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/gi,' ').trim().replace(/\s+/g,' '),personKey=v=>norm(v).split(' ').sort().join(' ');
 const employee=employees.find(e=>(e.chatId&&String(e.chatId)===String(chatId))||(userId&&(String(e.userId)===userId||String(e.messenger_user_id)===userId||String(e.chatId)===userId)))||employees.find(e=>userName&&personKey(employeeFullName(e))===personKey(userName));
 if(!employee){await api('messages/sendText',{chatId,text:'Не удалось сопоставить ваш аккаунт со справочником сотрудников. Попросите руководителя указать ваш VK Teams ID в карточке.'});return;}
 const schedule=shiftScheduleCache?.schedule;if(!schedule){await api('messages/sendText',{chatId,text:'График пока не загружен. Уточните расписание у руководителя.'});return;}
 const visibility=schedule.visibility||'published',accessGroup=String(schedule.visibilityGroup||'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е'),employeeGroups=[employee.department,employee.group,employee.team].map(x=>String(x||'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е')).filter(Boolean);if(visibility==='closed'){await api('messages/sendText',{chatId,text:'Просмотр графика сейчас закрыт. Обратитесь к руководителю.'});return;}if(visibility==='group'&&!employeeGroups.includes(accessGroup)){await api('messages/sendText',{chatId,text:'Этот график открыт только для выбранной группы. Если вы считаете, что это ошибка, обратитесь к руководителю.'});return;}
 const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),end=new Date(start);
 const dateKey=d=>localIsoDate(d),periodTitle={schedule_today:'сегодня',schedule_tomorrow:'завтра',schedule_week:'на текущей неделе',schedule_month:'на текущем месяце'}[period]||'на выбранный период';
 if(period==='schedule_tomorrow'){start.setDate(start.getDate()+1);end.setTime(start.getTime());}
 else if(period==='schedule_week'){const day=(start.getDay()+6)%7;start.setDate(start.getDate()-day);end.setTime(start.getTime());end.setDate(start.getDate()+6);}
 else if(period==='schedule_month'){const selectedMonth=String(schedule.month||'');if(/^\d{4}-\d{2}$/.test(selectedMonth)){const [sy,sm]=selectedMonth.split('-').map(Number);start.setFullYear(sy,sm-1,1);end.setFullYear(sy,sm,0);}else{start.setDate(1);end.setFullYear(start.getFullYear(),start.getMonth()+1,0);}}
 else end.setTime(start.getTime());
 const entries=(schedule.entries||[]).filter(x=>{const d=String(x.scheduleDate||'');return d>=dateKey(start)&&d<=dateKey(end)&&(String(x.employeeId)===String(employee.id)||personKey(x.employeeName)===personKey(employeeFullName(employee)));}).sort((a,b)=>a.scheduleDate.localeCompare(b.scheduleDate));
 if(!entries.length){const team=employee.department||employee.group||({line_1:'1 линия',line_2:'2 линия',management:'Management',tech_leads:'Tech leads'}[employee.team]||''),role=employee.role_label||employee.position||'';if(employee.has_shift_matrix===false||employee.status==='not_scheduled'){await sendRichBotMessage(chatId,'**ИНФОРМАЦИЯ О ГРАФИКЕ**\n\nДля вас не ведётся помесячная матрица смен.\n**Команда:** '+(team||'не указана')+'\n**Роль:** '+(role||'не указана')+'\n\nЗаявки на отпуск, больничный, отгул и другие изменения можно передать на ручное согласование руководителю.');return;}await sendRichBotMessage(chatId,'**ГРАФИК СМЕН**\n\nВ графике нет назначений для вас '+periodTitle+'. Если это ошибка, обратитесь к руководителю.');return;}
 const lines=entries.map(x=>{const shift=(schedule.shiftTypes||[]).find(t=>t.code===x.shiftCode),time=shift?.time||[x.startsAt,x.endsAt].filter(Boolean).join('–');const status=x.status==='day_off'?'Выходной':x.status==='absence'?'Отсутствие':x.shiftCode,day=new Date(x.scheduleDate+'T00:00:00').toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'short'}).toLocaleUpperCase('ru-RU');return '**'+day+'**\n'+status+(time?' · **'+time+'**':'')+(Number(x.hours)?' · '+Number(x.hours)+' ч':'');});
 const total=entries.reduce((n,x)=>n+(Number(x.hours)||0),0),range=dateKey(start)===dateKey(end)?new Date(start).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):new Date(start).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})+' — '+new Date(end).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
 await sendRichBotMessage(chatId,'**ГРАФИК СМЕН**\n'+range+' · '+periodTitle+'\n\n'+lines.join('\n\n')+'\n\n**ИТОГО: '+total+' ч · '+entries.length+' '+(entries.length===1?'назначение':entries.length<5?'назначения':'назначений')+'**');
}
function activeMenuForChat(chatId,user){const profile=resolveAssistantProfile(chatId,user||{});return profile?.customMenuEnabled===true?(profile.privateMenu||[]):(Array.isArray(coordinatorConfig.privateMenu)&&coordinatorConfig.privateMenu.length?coordinatorConfig.privateMenu:defaultPrivateMenu);}
function menuNodeAtPath(menu,path){let items=menu,node=null;for(const id of path){node=(items||[]).find(x=>String(x.id)===String(id));if(!node||node.action!=='submenu')return null;items=Array.isArray(node.children)?node.children:[];}return {items:items||[],node};}
function findMenuItem(items,id){for(const item of items||[]){if(String(item.id)===String(id))return item;const found=findMenuItem(item.children,id);if(found)return found;}return null;}
async function sendPrivateMenu(chatId,user,path=[],intro=''){
 await loadCoordinatorConfig();const menu=activeMenuForChat(chatId,user),resolved=menuNodeAtPath(menu,path);if(!resolved){log('Не найден раздел меню: '+path.join('/'),'warning');if(path.length)await api('messages/sendText',{chatId,text:'Не удалось открыть этот раздел. Показываю главное меню.'});return sendPrivateMenu(chatId,user,[],path.length?'Главное меню':'Выберите раздел меню:');}
 const labels=[];let items=menu;for(const id of path){const node=(items||[]).find(x=>String(x.id)===String(id));if(!node)break;labels.push(node.label||'Меню');items=node.children||[];}
 const rows=[];for(let i=0;i<resolved.items.length;i+=2)rows.push(resolved.items.slice(i,i+2).map(x=>({text:String(x.label||'Кнопка').slice(0,40),callbackData:x.action==='submenu'?'menupath:'+path.concat(String(x.id)).join('/'):'menu:'+x.id,style:'primary'})));
 if(path.length){const parent=path.slice(0,-1).join('/');rows.push([{text:'← Назад',callbackData:'menuback:'+parent,style:'base'}]);}
 const title=path.length?'Меню: '+labels.join(' / '):'Меню';const payload={chatId,text:intro||title};if(rows.length)payload.inlineKeyboardMarkup=JSON.stringify(rows);await api('messages/sendText',payload);
}
async function respondAssistantInChat(chatId,textValue,user={}){
 await loadCoordinatorConfig();
 const q=String(textValue||'').toLocaleLowerCase('ru'),count=knownChats.length,groups=knownChats.filter(c=>c.type==='group').length,channels=knownChats.filter(c=>c.type==='channel').length;
 let answer='Спасибо за сообщение! Выберите нужный пункт меню — я покажу информацию или выполню доступное действие.';
 if(/статус|работаешь|подключен/.test(q))answer='Я на связи: могу принимать сообщения и выполнять настроенные действия.';
 else if(/групп|канал|чат/.test(q))answer='В локальном реестре панели '+count+' чатов: '+groups+' групповых и '+channels+' каналов.';
 await sendPrivateMenu(chatId,user||{},[],answer);
}
async function processCallbackEvent(e,p,chatId,user){
 const outer=p||{};p=outer.callbackQuery||outer.callback_query||outer.callback||outer;user=user||eventUser(p);const queryId=String(p.queryId||p.query_id||p.id||outer.queryId||outer.query_id||'');const data=String(p.callbackData||p.callback_data||p.data||p.value||outer.callbackData||outer.callback_data||outer.data||'');const eventId=String(e.eventId||e.event_id||'');const dedupeKey=eventId||queryId;
 const duplicate=!!dedupeKey&&conversationMessages.some(x=>String(x.eventId||x.msgId||'')===dedupeKey);let completed=0;
 if(!duplicate){
  const sender=profileName(user)||'Сотрудник',item={direction:'incoming',chatId,text:'Нажата кнопка: '+(data||'без кода'),from:sender,senderName:sender,senderId:String(user.userId||user.user_id||user.id||''),eventType:e.type||'callbackQuery',eventId:dedupeKey,timestamp:new Date().toISOString()};
  conversationMessages.push(item);await persistConversation(item);completed=(data.startsWith('assistant:')||data.startsWith('menu:')||data.startsWith('menupath:')||data.startsWith('menuback:'))?0:await executeTriggers('callback',p,chatId,user);
 }
 if(queryId){try{await api('messages/answerCallbackQuery',{queryId,text:duplicate?'Действие уже обработано':(data.startsWith('menu:')||data.startsWith('assistant:')||data.startsWith('menupath:')||data.startsWith('menuback:'))?'Открываю меню / выполняю действие':completed?'Уведомление отправлено':'Нажатие получено, подходящий триггер не найден'});}catch(err){log('Не удалось подтвердить нажатие кнопки: '+err.message,'error');}}
 if(!duplicate&&chatId&&data.startsWith('assistant:')){const command=data.slice(10),count=knownChats.length,groups=knownChats.filter(c=>c.type==='group').length,channels=knownChats.filter(c=>c.type==='channel').length;const answer=command==='chats'?'Сейчас я вижу '+count+' чатов: '+groups+' групповых и '+channels+' каналов.':command==='status'?'Бот принимает события и готов отправлять сообщения в доступные чаты.':'Я умею принимать личные и групповые сообщения, отвечать на кнопки, запускать автоматические сценарии и отправлять сообщения в личные и групповые чаты.';await api('messages/sendText',{chatId,text:answer});}
 if(!duplicate&&chatId&&data.startsWith('menupath:')){await sendPrivateMenu(chatId,user,data.slice('menupath:'.length).split('/').filter(Boolean));return;}
 if(!duplicate&&chatId&&data.startsWith('menuback:')){await sendPrivateMenu(chatId,user,data.slice(9).split('/').filter(Boolean));return;}
 if(!duplicate&&chatId&&data.startsWith('menu:')){
  const id=data.slice(5),profile=resolveAssistantProfile(chatId,user);
  const activeMenu=profile?.customMenuEnabled===true?(profile.privateMenu||[]):(coordinatorConfig.privateMenu||[]);
  const item=findMenuItem(activeMenu,id);
  if(item){
   if(['schedule_today','schedule_tomorrow','schedule_week','schedule_month'].includes(item.action)){await respondScheduleButton(chatId,user,item.action);return;}
   const emp=employees.find(x=>String(x.chatId)===String(chatId)||String(x.userId)===String(user?.userId||user?.user_id||user?.id||''))||{},sender=profileName(user)||emp.firstName||'Сотрудник',department=emp.group||'',button=String(item.label||'Кнопка'),stamp=new Date().toISOString();
   const actions=Array.isArray(item.actions)&&item.actions.length?item.actions:[...(item.response?[{type:'reply',text:item.response}]:[]),...(item.url?[{type:'open_url',url:item.url}]:[]),...(item.notifyChatId?[{type:'notify',targetChatId:item.notifyChatId,text:'{сотрудник} нажал кнопку «{кнопка}» в чате {чат}.'}]:[]),...(item.tableId?[{type:'record',tableId:item.tableId}]:[])];
   for(const a of actions){try{
    const msg=String(a.text||'').replaceAll('{сотрудник}',sender).replaceAll('{кнопка}',button).replaceAll('{чат}',chatId).replaceAll('{отдел}',department).replaceAll('{дата}',stamp);
    if(a.type==='reply'&&msg)await api('messages/sendText',{chatId,text:msg});
    else if(a.type==='open_url'&&a.url)await api('messages/sendText',{chatId,text:(msg?msg+'\\n':'')+'Откройте ссылку: '+a.url});
    else if(a.type==='notify'&&a.targetChatId)await api('messages/sendText',{chatId:a.targetChatId,text:msg||sender+' нажал кнопку «'+button+'» в чате '+chatId+'.'});
    else if(a.type==='record'&&a.tableId){const table=coordinatorTables.find(t=>t.id===a.tableId);if(table){const values={};table.columns.forEach(col=>{if(/дата|время/i.test(col))values[col]=stamp;else if(/чат/i.test(col))values[col]=chatId;else if(/сотрудник|автор|фио/i.test(col))values[col]=sender;else if(/отдел/i.test(col))values[col]=department;else if(/кнопк|ответ|выбор/i.test(col))values[col]=button;else if(/событ|действие/i.test(col))values[col]='Нажатие кнопки';else values[col]='';});table.rows.push({id:'row_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),createdAt:stamp,chatId,sender,tag:'button:'+id,values});if(table.rows.length>5000)table.rows=table.rows.slice(-5000);await post('/api/assistant-tables',{tables:coordinatorTables});renderCoordinatorConfig();}}
   }catch(err){log('Ошибка действия кнопки «'+button+'»: '+err.message,'error');}}
  }
 }
}
async function poll(){
 const d=await api('events/get',{lastEventId,pollTime:25});
 for(const e of (d.events||[])){
  lastEventId=Math.max(lastEventId,Number(e.eventId)||0);const p=eventPayload(e),type=String(e.type||'').toLowerCase(),chatId=eventChatId(p),user=eventUser(p);
  const isMessage=type==='newmessage'||type==='new_message',isCallback=type==='callbackquery'||type==='callback_query';
  const info=ensureChat(p,e.type||'');
  if(!chatId)continue;
  const record=chatRecord(chatId);
  if(record?.readEnabled!==false&&info&&info.item.type==='private'&&(!info.item.avatarUrl||!user.firstName&&!user.first_name))hydrateProfile(info.item.chatId,info.userId||info.item.chatId,user);
  if(isCallback){
   if(record?.readEnabled!==false)await processCallbackEvent(e,p,chatId,user);else{const queryId=String(p.queryId||p.query_id||'');if(queryId)try{await api('messages/answerCallbackQuery',{queryId,text:'Чтение и действия в этом чате отключены'});}catch(err){log('Не удалось подтвердить callback: '+err.message,'error');}}
   renderConversationList();continue;
  }
  if(!isMessage){
   if(type==='newchatmembers'||type==='new_chat_members'||type==='leftchatmembers'||type==='left_chat_members'){renderConversationList();log('Обновлён состав чата: '+(record?.title||chatId));}
   continue;
  }
  if(record?.readEnabled===false){renderConversationList();continue;}
  const msg=p.message||p,textValue=String(msg.text||p.text||(msg.body&&msg.body.text)||'').trim();
  if(!textValue)continue;
  const senderName=profileName(user),sender=senderName||'Сотрудник',avatar=profileAvatar(user),userId=String(user.userId||user.user_id||user.id||'');
  if(record){record.lastMessage=textValue.slice(0,240);record.lastSender=sender;if(avatar)record.avatarUrl=avatar;if(record.type==='private'&&sender)record.title=sender;}
  const emp=record?.type==='private'?employees.find(x=>x.chatId===chatId):null;
  let profileChanged=false;
  if(emp){if(userId&&emp.userId!==userId){emp.userId=userId;profileChanged=true;}if(user.firstName||user.first_name){emp.firstName=user.firstName||user.first_name;profileChanged=true;}if(user.lastName||user.last_name){emp.surname=user.lastName||user.last_name;profileChanged=true;}if(avatar&&emp.avatarUrl!==avatar){emp.avatarUrl=avatar;profileChanged=true;}}
  else if(record?.type==='private'&&senderName){const resolvedId=userId||chatId;employees.push({id:'vk_'+resolvedId,chatId,userId:resolvedId,surname:user.lastName||user.last_name||'',firstName:user.firstName||user.first_name||senderName,patronymic:'',position:'',group:'',email:user.nick||'',notes:'',avatarUrl:avatar});profileChanged=true;}
  if(profileChanged)await saveEmployees();
  const item={direction:'incoming',chatId,text:textValue,from:sender,senderName:sender,senderId:userId,avatarUrl:avatar,chatTitle:record?.title||'',chatType:record?.type||'unknown',eventType:e.type||'',eventId:String(e.eventId||''),msgId:String(msg.msgId||msg.msg_id||p.msgId||''),timestamp:msg.timestamp?new Date(Number(msg.timestamp)>1e12?Number(msg.timestamp):Number(msg.timestamp)*1000).toISOString():new Date().toISOString()};
  const duplicate=(item.eventId&&conversationMessages.some(x=>x.eventId===item.eventId))||(item.msgId&&conversationMessages.some(x=>x.msgId===item.msgId));
  let triggered=0;
  if(!duplicate){conversationMessages.push(item);await persistConversation(item);triggered=await executeTriggers('message',p,chatId,user);await processCoordinatorRules(item);if(typeof processGroupTabulator==='function')await processGroupTabulator(item);}
  if(!activeChatId)selectConversation(chatId);else{renderConversationList();if(activeChatId===chatId)renderThread();}
  if(!duplicate&&record?.type==='private'&&!triggered){try{await respondAssistantInChat(chatId,textValue,user);}catch(e){log('Помощник не смог ответить: '+e.message,'error');}}
 }
}
function renderWorkspaceUI(){
 const root=$('workspaceMembers');if(!root)return;root.innerHTML='';
 if(!employees.length){root.innerHTML='<div class="empty">Справочник пока пуст. Добавьте сотрудников в разделе «Справочник».</div>';}
 employees.slice().sort((a,b)=>displayEmployee(a).localeCompare(displayEmployee(b),'ru')).forEach(e=>{
  const label=makeNode('label','workspace-member'),check=document.createElement('input');check.type='checkbox';check.checked=workspaceSelection.has(e.id);check.onchange=()=>{check.checked?workspaceSelection.add(e.id):workspaceSelection.delete(e.id);updateWorkspaceCount();};
  const main=makeNode('span','workspace-member-copy'),name=makeNode('strong','',displayEmployee(e)),meta=makeNode('small','',[e.group,e.position].filter(Boolean).join(' · ')||e.chatId);main.append(name,meta);label.append(check,main);root.append(label);
 });
 updateWorkspaceCount();const list=$('workspaceList');if(list){list.innerHTML='';if(!shiftWorkspaces.length)list.innerHTML='<div class="empty">Пока нет рабочих пространств. Создайте первое пространство смены.</div>';shiftWorkspaces.slice().reverse().forEach(w=>{
  const card=makeNode('article','workspace-card'),head=makeNode('div','workspace-card-head'),title=makeNode('strong','',w.title),date=makeNode('span','',w.shiftDate||'Дата не указана'),members=makeNode('div','workspace-member-pills'),actions=makeNode('div','actions');
  head.append(title,date);(w.memberIds||[]).forEach(id=>{const e=employees.find(x=>x.id===id);if(e)members.append(makeNode('span','employee-pill',displayEmployee(e)+(e.chatId?'':' · без VK Teams ID')));});
  const open=makeNode('button','btn secondary small','Открыть диалоги'),del=makeNode('button','btn danger small','Удалить');open.type=del.type='button';open.onclick=()=>{activateView('messages');const first=employees.find(x=>(w.memberIds||[]).includes(x.id)&&x.chatId);if(first)selectConversation(first.chatId,first);};del.onclick=async()=>{if(!confirm('Удалить пространство «'+w.title+'»?'))return;shiftWorkspaces=shiftWorkspaces.filter(x=>x.id!==w.id);await saveShiftWorkspaces();renderWorkspaceUI();};actions.append(open,del);card.append(head,members,actions);list.append(card);
 });}
}
function updateWorkspaceCount(){const el=$('workspaceEmployeeCount');if(el)el.textContent='Выбрано: '+workspaceSelection.size+' из '+employees.length;}
async function createWorkspace(){
 const title=$('workspaceTitle').value.trim();if(!title)return alert('Укажите название рабочего пространства.');
 const eligible=[...workspaceSelection].filter(id=>employees.some(e=>e.id===id));if(!eligible.length)return alert('Выберите хотя бы одного сотрудника. Список заполняется из общего справочника.');
 const item={id:'ws_'+Date.now().toString(36),title,shiftDate:$('workspaceDate').value||new Date().toISOString().slice(0,10),memberIds:eligible,chatIds:employees.filter(e=>eligible.includes(e.id)&&e.chatId).map(e=>e.chatId),createdAt:new Date().toISOString()};
 shiftWorkspaces.push(item);await saveShiftWorkspaces();workspaceSelection.clear();$('workspaceTitle').value='';renderWorkspaceUI();log('Создано рабочее пространство «'+title+'»','success');
}
function defaultTriggerExamples(){return [
 {id:'sample_callback_help',title:'Пример · Нужна помощь',event:'callback',chatId:'',contains:'',callbackData:'trigger:sample_callback_help',targetChatId:'',message:'Сотрудник {сотрудник} нажал кнопку «{кнопка}» и запросил помощь. Отдел: {отдел}.',enabled:false,sample:true},
 {id:'sample_callback_break',title:'Пример · Начало перерыва',event:'callback',chatId:'',contains:'',callbackData:'trigger:sample_callback_break',targetChatId:'',message:'{сотрудник} сообщил о начале перерыва через кнопку «{кнопка}».',enabled:false,sample:true},
 {id:'sample_message_late',title:'Пример · Сотрудник опаздывает',event:'message',chatId:'',contains:'опоздаю',callbackData:'',targetChatId:'',message:'Сотрудник {сотрудник} сообщил: «{текст}». Отдел: {отдел}.',enabled:false,sample:true},
 {id:'sample_message_help',title:'Пример · Запрос помощи по сообщению',event:'message',chatId:'',contains:'нужна помощь',callbackData:'',targetChatId:'',message:'Сотрудник {сотрудник} написал, что ему нужна помощь. Отдел: {отдел}.',enabled:false,sample:true}
];}
function resetTriggerForm(){editingTriggerId='';if($('triggerEditorTitle'))$('triggerEditorTitle').textContent='Новое правило';if($('triggerEditorState'))$('triggerEditorState').textContent='Черновик';['triggerTitle','triggerChatId','triggerContains','triggerCallbackData','triggerTargetChatId','triggerMessage','triggerDepartment'].forEach(id=>$(id).value='');$('triggerFolder').value='';$('triggerEvent').value='message';$('triggerContainsWrap').hidden=false;$('triggerCallbackWrap').hidden=true;$('btnTriggerSave').textContent='Сохранить триггер';$('btnTriggerCancel').hidden=true;}
function closeTriggerEditor(){const card=document.querySelector('.automation-editor-card'),grid=document.querySelector('.automation-grid');if(card)card.hidden=true;if(grid)grid.classList.add('editor-closed');editingTriggerId='';renderTriggerList();}
function showTriggerEditor(){const card=document.querySelector('.automation-editor-card'),grid=document.querySelector('.automation-grid');if(card)card.hidden=false;if(grid)grid.classList.remove('editor-closed');}
function editTrigger(id){const t=automationTriggers.find(x=>x.id===id);if(!t)return;if(editingTriggerId===id&&!document.querySelector('.automation-editor-card')?.hidden){closeTriggerEditor();return;}showTriggerEditor();editingTriggerId=id;if($('triggerEditorTitle'))$('triggerEditorTitle').textContent='Редактирование правила';if($('triggerEditorState'))$('triggerEditorState').textContent=t.enabled===false?'Выключено':'Активно';renderTriggerList();$('triggerTitle').value=t.title||'';$('triggerEvent').value=t.event||'message';$('triggerChatId').value=t.chatId||'';$('triggerContains').value=t.contains||'';$('triggerCallbackData').value=t.callbackData||'';$('triggerTargetChatId').value=t.targetChatId||'';$('triggerMessage').value=t.message||'';$('triggerDepartment').value=t.department||'';$('triggerFolder').value=t.folderPath||'';$('triggerContainsWrap').hidden=t.event!=='message';$('triggerCallbackWrap').hidden=t.event!=='callback';$('btnTriggerSave').textContent='Сохранить изменения';$('btnTriggerCancel').hidden=false;$('triggerTitle').scrollIntoView({behavior:'smooth',block:'center'});$('triggerTitle').focus();}
function folderSelectOptions(selected=''){return '<option value="">Без папки</option>'+automationFolders.slice().sort((a,b)=>a.localeCompare(b,'ru')).map(path=>'<option value="'+esc(path)+'">'+esc(path.replace(/\//g,' / '))+'</option>').join('');}
function automationItemMatches(item){const folder=$('automationFolderFilter')?.value||'__all__',department=$('automationDepartmentFilter')?.value||'';return (folder==='__all__'||String(item.folderPath||'')===folder)&&(!department||String(item.department||'')===department);}
async function saveAutomationFolders(){try{await post('/api/automation/folders',{folders:automationFolders});return true;}catch(e){log('Не удалось сохранить папки: '+e.message,'error');return false;}}
function renderAutomationFolders(){const folder=$('automationFolderFilter'),department=$('automationDepartmentFilter');if(folder){const old=folder.value;folder.innerHTML='<option value="__all__">Все папки</option>'+automationFolders.slice().sort((a,b)=>a.localeCompare(b,'ru')).map(path=>'<option value="'+esc(path)+'">'+esc(path.replace(/\//g,' / '))+'</option>').join('');folder.value=[...folder.options].some(o=>o.value===old)?old:'__all__';}if(department){const old=department.value,values=[...new Set([...macroItems,...automationTriggers].map(x=>String(x.department||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));department.innerHTML='<option value="">Все отделы</option>'+values.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');department.value=values.includes(old)?old:'';}const triggerFolder=$('triggerFolder');if(triggerFolder){const old=triggerFolder.value;triggerFolder.innerHTML=folderSelectOptions(old);triggerFolder.value=old;}renderTriggerList();renderAutomationMacros();}
async function createAutomationFolder(nested){const parent=$('automationFolderFilter')?.value||'__all__';if(nested&&parent==='__all__')return alert('Сначала выберите родительскую папку.');const name=String(prompt(nested?'Название вложенной папки':'Название папки')||'').trim().replace(/[\\/]+/g,' ').slice(0,60);if(!name)return;const path=(nested?parent+'/':'')+name;if(automationFolders.includes(path))return alert('Такая папка уже существует.');automationFolders.push(path);if(await saveAutomationFolders()){renderAutomationFolders();$('automationFolderFilter').value=path;renderTriggerList();renderAutomationMacros();log('Создана папка «'+path+'»','success');}}
function renderTriggerList(){
 const root=$('triggerList');if(!root)return;
 const q=String($('triggerSearch')?.value||'').trim().toLocaleLowerCase('ru'),filter=$('triggerStatusFilter')?.value||'all';
 const filtered=automationTriggers.filter(t=>{
  const hay=[t.title,t.message,t.contains,t.targetChatId,t.chatId,t.event,t.department,t.folderPath].join(' ').toLocaleLowerCase('ru');
  if(q&&!hay.includes(q))return false;if(!automationItemMatches(t))return false;
  if(filter==='enabled'&&t.enabled===false)return false;
  if(filter==='disabled'&&t.enabled!==false)return false;
  if(filter==='draft'&&String(t.targetChatId||'').trim())return false;
  return true;
 });
 const count=$('triggerCount');if(count)count.textContent=String(automationTriggers.length);
 const meta=$('triggerListMeta');if(meta)meta.textContent=filtered.length+' из '+automationTriggers.length+' правил';
 root.innerHTML='';
 if(!filtered.length){root.append(makeNode('div','empty',automationTriggers.length?'По заданным условиям ничего не найдено.':'Триггеров пока нет. Создайте первое правило.'));return;}
 filtered.forEach(t=>{
  const row=makeNode('article','automation-trigger-item'+(editingTriggerId===t.id?' selected':''));row.tabIndex=0;row.setAttribute('role','button');row.setAttribute('aria-label','Редактировать '+t.title);
  const copy=makeNode('div','automation-trigger-copy'),name=makeNode('strong','',t.title||'Без названия'),metaLine=makeNode('div','automation-trigger-badges');
  metaLine.append(makeNode('span','automation-badge '+(t.event==='callback'?'callback':'message'),t.event==='callback'?'Callback-кнопка':'Сообщение'));
  if(t.targetChatId)metaLine.append(makeNode('span','automation-badge ok','Адресат задан'));
  else metaLine.append(makeNode('span','automation-badge warn','Нет адресата'));
  const detail=makeNode('small','',t.event==='callback'?'Код: '+(t.callbackData||'не задан'):(t.contains?'Текст: «'+t.contains+'»':'Любой текст'));
  const status=makeNode('span','automation-trigger-status '+(t.enabled===false?'off':(!t.targetChatId?'draft':'on')),t.enabled===false?(t.targetChatId?'Выключен':'Черновик'): 'Активен');
  copy.append(name,metaLine,detail,status);
  const actions=makeNode('div','automation-trigger-actions'),toggle=makeNode('button','automation-toggle'+(t.enabled===false?'':' on'),t.enabled===false?'Выкл.':'Вкл.'),del=makeNode('button','automation-delete','Удалить');
  toggle.type=del.type='button';toggle.disabled=false;toggle.title=t.enabled===false?'Включить правило':'Выключить правило';
  toggle.onclick=async e=>{e.stopPropagation();if(t.enabled===false&&!String(t.targetChatId||'').trim()){alert('Перед включением укажите чат назначения в настройках правила.');editTrigger(t.id);return;}const old=t.enabled;t.enabled=t.enabled===false;if(!await saveAutomationTriggers()){t.enabled=old;return;}renderTriggerList();renderAutomationMacros();};
  del.onclick=async e=>{e.stopPropagation();if(!confirm('Удалить триггер «'+t.title+'»?'))return;const old=automationTriggers.slice();automationTriggers=automationTriggers.filter(x=>x.id!==t.id);if(!await saveAutomationTriggers()){automationTriggers=old;return;}if(editingTriggerId===t.id)resetTriggerForm();renderTriggerList();renderMacroSelect();renderAutomationMacros();};
  actions.append(toggle,del);row.append(copy,actions);
  const choose=()=>editTrigger(t.id);row.onclick=choose;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}};
  root.append(row);
 });
}
function renderAutomationMacros(){
 const root=$('automationMacroList');if(!root)return;
 const count=$('automationMacroCount');if(count)count.textContent=String(macroItems.length);
 const q=empNorm($('automationMacroSearch')?.value||'');root.innerHTML='';
 const filtered=macroItems.filter(m=>(!q||empNorm([m.title,m.text,m.department,m.folderPath,(m.buttons||[]).map(b=>b.text).join(' ')].join(' ')).includes(q))&&automationItemMatches(m));
 if(!filtered.length){root.append(makeNode('div','empty',macroItems.length?'Поиск и фильтры не нашли макросы.':'Макросов пока нет. Создайте первый макрос.'));return;}
 filtered.forEach(m=>{
  const card=makeNode('article','automation-macro-card'),head=makeNode('div','automation-macro-card-head'),title=makeNode('strong','',m.title||'Без названия'),buttonCount=makeNode('span','',((m.buttons||[]).length)+' кнопок');
  head.append(title,buttonCount);const body=makeNode('p','',m.text||''),metaLine=makeNode('div','automation-macro-meta',[m.department,m.folderPath].filter(Boolean).join(' · ')||'Без отдела · Без папки');
  const footer=makeNode('div','automation-macro-card-foot'),tags=makeNode('div','automation-macro-tags');
  (m.buttons||[]).forEach(b=>{const t=automationTriggers.find(x=>x.id===b.triggerId);tags.append(makeNode('span','automation-badge '+(t&&t.enabled!==false&&t.targetChatId?'ok':'warn'),b.text+' · '+(t?.title||'триггер не найден')));});
  if(!(m.buttons||[]).length)tags.append(makeNode('span','automation-badge','Без кнопок действий'));
  const edit=makeNode('button','btn secondary small','Редактировать');edit.type='button';edit.onclick=()=>openMacroEditor(m.id);footer.append(tags,edit);card.append(head,body,metaLine,footer);root.append(card);
 });
}
function initAutomationWorkspace(){
 document.querySelectorAll('[data-automation-tab]').forEach(tab=>tab.addEventListener('click',()=>{
  const target=tab.dataset.automationTab;
  document.querySelectorAll('[data-automation-tab]').forEach(x=>x.classList.toggle('active',x===tab));
  const triggers=$('automationTriggersPanel'),macros=$('automationMacrosPanel');
  if(triggers){triggers.hidden=target!=='triggers';triggers.classList.toggle('active',target==='triggers');}
  if(macros){macros.hidden=target!=='macros';macros.classList.toggle('active',target==='macros');}
  if(target==='macros')renderAutomationMacros();
 }));
 const search=$('triggerSearch');if(search)search.addEventListener('input',renderTriggerList);
 const filter=$('triggerStatusFilter');if(filter)filter.addEventListener('change',renderTriggerList);
 const create=$('btnTriggerNew');if(create)create.onclick=()=>{showTriggerEditor();resetTriggerForm();$('triggerTitle').focus();};
 const close=$('btnTriggerEditorClose');if(close)close.onclick=closeTriggerEditor;
 const macroSearch=$('automationMacroSearch');if(macroSearch)macroSearch.addEventListener('input',renderAutomationMacros);
 const newMacro=$('btnAutomationNewMacro');if(newMacro)newMacro.onclick=()=>{openMacroEditor();$('newMacroTitle').focus();};
 const createFolder=$('btnCreateAutomationFolder');if(createFolder)createFolder.onclick=()=>createAutomationFolder(false);const createSubfolder=$('btnCreateAutomationSubfolder');if(createSubfolder)createSubfolder.onclick=()=>createAutomationFolder(true);
 const folderFilter=$('automationFolderFilter');if(folderFilter)folderFilter.onchange=()=>{renderTriggerList();renderAutomationMacros();};const departmentFilter=$('automationDepartmentFilter');if(departmentFilter)departmentFilter.onchange=()=>{renderTriggerList();renderAutomationMacros();};
 document.querySelectorAll('[data-trigger-variable]').forEach(button=>button.addEventListener('click',()=>{
  const field=$('triggerMessage'),value=button.dataset.triggerVariable||'';if(!field)return;
  const start=field.selectionStart??field.value.length,end=field.selectionEnd??start;
  field.setRangeText(value,start,end,'end');field.focus();
 }));
}
async function createTrigger(){
 const title=$('triggerTitle').value.trim(),event=$('triggerEvent').value,targetChatId=$('triggerTargetChatId').value.trim(),message=$('triggerMessage').value.trim(),callbackData=$('triggerCallbackData').value.trim();
 if(!title||!message)return alert('Заполните название и текст действия.');if(callbackData.length>64)return alert('Код callback-кнопки не должен превышать 64 символа.');
 const id=editingTriggerId||'tr_'+Date.now().toString(36),previous=automationTriggers.find(x=>x.id===id),updated={...(previous||{}),id,title,event,chatId:$('triggerChatId').value.trim(),contains:event==='message'?$('triggerContains').value.trim():'',callbackData:event==='callback'?(callbackData||'trigger:'+id):'',targetChatId,message,department:$('triggerDepartment').value.trim(),folderPath:$('triggerFolder').value||'',enabled:!!targetChatId&&(previous?previous.enabled!==false:true),sample:false};
 if(previous){const i=automationTriggers.findIndex(x=>x.id===id);automationTriggers[i]=updated;}else automationTriggers.push(updated);
 if(!await saveAutomationTriggers()){if(previous){automationTriggers[automationTriggers.findIndex(x=>x.id===id)]=previous;}else automationTriggers=automationTriggers.filter(x=>x.id!==id);return;}
 resetTriggerForm();renderTriggerList();renderMacroSelect();renderAutomationMacros();log((previous?'Обновлён':'Создан')+' триггер «'+title+'»'+(targetChatId?'':' — сохранён как черновик, укажите адресата для включения'),'success');
}
function assistantSay(text,kind='assistant',actions=[]){
 const root=$('assistantThread');if(!root)return;const item=makeNode('article','assistant-message '+kind),name=makeNode('strong','',kind==='user'?'Вы':'Помощник'),body=makeNode('p','',text);item.append(name,body);
 if(actions.length){const box=makeNode('div','assistant-actions');actions.forEach(a=>{const b=makeNode('button','btn secondary small',a.label);b.type='button';b.onclick=()=>runAssistantAction(a.action);box.append(b);});item.append(box);}root.append(item);root.scrollTop=root.scrollHeight;
}
function runAssistantAction(action){
 if(action==='chats'){activateView('messages');$('chatKindFilter').value='all';renderConversationList();}
 else if(action==='groups'){activateView('messages');$('chatKindFilter').value='group';renderConversationList();}
 else if(action==='channels'){activateView('messages');$('chatKindFilter').value='channel';renderConversationList();}
 else if(action==='workspace'){activateView('workspaces');}
 else if(action==='automation'){activateView('automation');}
 else if(action==='directory'){activateView('directory');}
 else if(action==='startPoll'){if(!isPolling)startPoll();activateView('messages');}
}
function assistantRespond(raw){
 const q=String(raw||'').toLocaleLowerCase('ru'),count=knownChats.length,groups=knownChats.filter(c=>c.type==='group').length,channels=knownChats.filter(c=>c.type==='channel').length;
 if(/групп|чат/.test(q))return {text:'В реестре панели сейчас '+count+' чатов: '+groups+' групповых и '+channels+' каналов. Новые чаты появляются после событий, полученных ботом. Я могу открыть общий список или отфильтровать группы и каналы.',actions:[{label:'Все чаты',action:'chats'},{label:'Групповые',action:'groups'},{label:'Каналы',action:'channels'}]};
 if(/смен|пространств|активн/.test(q))return {text:'Рабочее пространство смены создаётся из выбранных сотрудников справочника. Отметьте тех, кто сейчас на смене, задайте название и дату — затем можно переходить к их диалогам.',actions:[{label:'Создать пространство',action:'workspace'},{label:'Открыть справочник',action:'directory'}]};
 if(/триггер|кнопк|автомат/.test(q))return {text:'Триггер реагирует на входящее сообщение или callback-нажатие. Можно ограничить его конкретным чатом, задать ключевое слово и отправлять ответ в личный или групповой чат. Кнопку макроса можно связать с callback-триггером.',actions:[{label:'Настроить триггеры',action:'automation'}]};
 if(/входящ|ответ|читать|прием|приём/.test(q))return {text:'Включите приём событий в разделе «Сообщения». Для каждого чата отдельно можно выключить сохранение текста и запуск триггеров — остальные чаты продолжат обрабатываться.',actions:[{label:'Открыть мессенджер',action:'chats'},{label:'Запустить приём',action:'startPoll'}]};
 if(/сотрудник|справочник|поиск/.test(q))return {text:'Сотрудников можно искать по ФИО, отделу, должности и VK Teams ID. После входящего сообщения профиль и аватар обновляются из данных события и, если доступно, через chats/getInfo.',actions:[{label:'Открыть справочник',action:'directory'},{label:'Открыть чаты',action:'chats'}]};
 return {text:'Я умею помогать с личными и групповыми чатами, рабочими пространствами смен, макросами и триггерами. Спросите, например: «покажи групповые чаты», «создай пространство смены» или «как настроить триггер».',actions:[{label:'Чаты',action:'chats'},{label:'Рабочие пространства',action:'workspace'},{label:'Триггеры',action:'automation'}]};
}
function assistantSend(){
 const input=$('assistantInput'),raw=input.value.trim();if(!raw)return;assistantSay(raw,'user');input.value='';const answer=assistantRespond(raw);assistantSay(answer.text,'assistant',answer.actions);
}
function initExtendedFeatures(){
 const kind=$('chatKindFilter');if(kind)kind.onchange=()=>{if(kind.value==='on_shift_today')refreshShiftSchedule().then(renderConversationList);else renderConversationList();};const shiftDept=$('onShiftDepartmentFilter');if(shiftDept)shiftDept.onchange=renderConversationList;const shiftSort=$('onShiftSort');if(shiftSort)shiftSort.onchange=renderConversationList;
 const toggle=$('btnChatReadToggle');if(toggle)toggle.onclick=async()=>{const c=chatRecord(activeChatId);if(!c)return;c.readEnabled=c.readEnabled===false;await saveKnownChats();renderConversationList();renderThread();log('Чтение чата '+(c.readEnabled?'включено':'отключено')+': '+conversationTitle(activeChatId));};
 const info=$('btnChatInfo');if(info)info.onclick=async()=>{if(!activeChatId)return alert('Сначала выберите чат.');try{const d=await api('chats/getInfo',{chatId:activeChatId}),c=chatRecord(activeChatId)||ensureChat({chat:{chatId:activeChatId}},'manual')?.item;if(c){c.title=d.title||profileName(d)||c.title;c.type=normalizedChatType(d.type||c.type);c.avatarUrl=profileAvatar(d)||c.avatarUrl;await saveKnownChats();renderConversationList();renderThread();}alert('Информация обновлена. Тип: '+(d.type||'не указан')+(d.title?' · '+d.title:''));}catch(e){alert('Не удалось получить информацию о чате: '+e.message);}};
 const create=$('btnWorkspaceCreate');if(create)create.onclick=createWorkspace;
 const all=$('btnWorkspaceSelectAll');if(all)all.onclick=()=>{employees.forEach(e=>workspaceSelection.add(e.id));renderWorkspaceUI();};
 const event=$('triggerEvent');if(event)event.onchange=()=>{$('triggerContainsWrap').hidden=event.value!=='message';$('triggerCallbackWrap').hidden=event.value!=='callback';};
 initAutomationWorkspace();const triggerSave=$('btnTriggerSave');if(triggerSave)triggerSave.onclick=createTrigger;const triggerCancel=$('btnTriggerCancel');if(triggerCancel)triggerCancel.onclick=resetTriggerForm;
 const assistantButton=$('btnAssistantSend');if(assistantButton)assistantButton.onclick=assistantSend;
 const assistantInput=$('assistantInput');if(assistantInput)assistantInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();assistantSend();}});
 document.querySelectorAll('[data-assistant-action]').forEach(b=>b.onclick=()=>runAssistantAction(b.dataset.assistantAction));
 loadExtendedData().then(()=>{renderEmployeeSuggestions();renderConversationList();});
 const storageRefresh=$('btnStorageRefresh');if(storageRefresh)storageRefresh.onclick=loadStorageStatus;
 const menuAdd=$('btnPrivateMenuAdd');if(menuAdd)menuAdd.onclick=addPrivateMenuItem;const menuSave=$('btnPrivateMenuSave');if(menuSave)menuSave.onclick=savePrivateMenu;const menuReset=$('btnPrivateMenuReset');if(menuReset)menuReset.onclick=()=>{if(!confirm('Восстановить стандартное меню?'))return;coordinatorConfig.privateMenu=defaultPrivateMenu.map(x=>({...x}));renderPrivateMenu();savePrivateMenu();};
 const capAdd=$('btnCapabilityAdd');if(capAdd)capAdd.onclick=addCoordinatorCapability;const profileAdd=$('btnProfileAdd');if(profileAdd)profileAdd.onclick=addCoordinatorProfile;const departmentsAdd=$('btnProfilesForDepartments');if(departmentsAdd)departmentsAdd.onclick=addProfilesForDepartments;const scanMembers=$('btnScanGroupMembers');if(scanMembers)scanMembers.onclick=scanGroupMembers;const profileScope=$('profileScope');if(profileScope)profileScope.onchange=refreshProfileTargets;const profileEmployee=$('profileEmployeePicker');if(profileEmployee)profileEmployee.onchange=()=>{const e=employees.find(x=>String(x.id)===profileEmployee.value),id=e&&(e.userId||e.messenger_user_id||e.chatId);if(id)$('profileMatch').value=id;else if(e)alert('У этого сотрудника пока нет VK Teams ID. Сначала выполните сканирование его группового чата или укажите ID вручную.');};const tableAdd=$('btnTableAdd');if(tableAdd)tableAdd.onclick=addCoordinatorTable;const ruleAdd=$('btnRuleAdd');if(ruleAdd)ruleAdd.onclick=addCoordinatorRule;const configSave=$('btnAssistantConfigSave');if(configSave)configSave.onclick=saveCoordinatorConfig;loadCoordinatorConfig().then(()=>{if(typeof renderGroupTabulator==='function')renderGroupTabulator();});if(typeof initGroupTabulator==='function')initGroupTabulator();
}
let coordinatorConfig={capabilities:[],profiles:[],rules:[],privateMenu:[]},coordinatorTables=[];let coordinatorConfigReady=false,coordinatorConfigPromise=null;
const defaultPrivateMenu=[
 {id:'schedule',label:'График',action:'submenu',children:[
  {id:'schedule_today',label:'На сегодня',action:'schedule_today',response:''},
  {id:'schedule_tomorrow',label:'На завтра',action:'schedule_tomorrow',response:''},
  {id:'schedule_week',label:'На неделю',action:'schedule_week',response:''},
  {id:'schedule_month',label:'На месяц',action:'schedule_month',response:''}
 ]},
 {id:'status',label:'Статус бота',action:'status',response:'Бот на связи и готов принимать сообщения.'},
 {id:'help',label:'Возможности',action:'help',response:'Я могу показывать доступные команды, помогать с чатами и выполнять настроенные действия.'},
 {id:'chats',label:'Мои чаты',action:'chats',response:'Откройте список диалогов в панели.'}
];
function cloneDefaultMenu(){return JSON.parse(JSON.stringify(defaultPrivateMenu));}
function cloneMenuWithFreshIds(items,prefix='menu'){return (items||[]).map(x=>({...JSON.parse(JSON.stringify(x)),id:prefix+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),children:cloneMenuWithFreshIds(x.children||[],prefix)}));}
function migrateMenuTree(menu){
 const items=Array.isArray(menu)?menu:[],schedule=items.filter(x=>String(x.action||'').startsWith('schedule_')),other=items.filter(x=>!String(x.action||'').startsWith('schedule_'));
 if(schedule.length&&!other.some(x=>x.action==='submenu'&&(x.id==='schedule'||x.label==='График')))other.unshift({id:'schedule',label:'График',action:'submenu',children:schedule.map(x=>({...x,children:[]}))});
 return other;
}
function renderPrivateMenu(){
 const root=$('privateMenuList');if(!root)return;root.innerHTML='';
 const picker=$('privateMenuProfile');if(picker){const current=picker.value;picker.innerHTML='<option value="">Общее меню · все остальные</option>';(coordinatorConfig.profiles||[]).filter(p=>p.enabled!==false).forEach(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name+' · '+({chat:'чат',user:'сотрудник',department:'отдел',tag:'тег'}[p.scope]||p.scope)+': '+p.match;picker.append(o);});if([...picker.options].some(o=>o.value===current))picker.value=current;picker.onchange=()=>{const p=(coordinatorConfig.profiles||[]).find(x=>x.id===picker.value);if(p){p.customMenuEnabled=true;if(!Array.isArray(p.privateMenu)||!p.privateMenu.length)p.privateMenu=cloneMenuWithFreshIds(coordinatorConfig.privateMenu?.length?coordinatorConfig.privateMenu:defaultPrivateMenu,'pm');}renderPrivateMenu();};}
 const selectedProfile=(coordinatorConfig.profiles||[]).find(p=>p.id===picker?.value);
 const menu=selectedProfile&&selectedProfile.customMenuEnabled===true?(selectedProfile.privateMenu||(selectedProfile.privateMenu=[])):(coordinatorConfig.privateMenu||(coordinatorConfig.privateMenu=cloneDefaultMenu()));
 const actionOptions=[['submenu','Открыть вложенное меню'],['schedule_today','График · сегодня'],['schedule_tomorrow','График · завтра'],['schedule_week','График · неделя'],['schedule_month','График · месяц'],['status','Показать статус'],['help','Показать возможности'],['chats','Показать мои чаты'],['reply','Отправить свой текст'],['url','Отправить ссылку']];
 const renderItems=(items,depth,container)=>{
  items.forEach((item,index)=>{
   if(!Array.isArray(item.children))item.children=[];
   const row=makeNode('div','private-menu-row'+(depth?' private-menu-nested':''));row.style.marginLeft=(depth*18)+'px';
   const head=makeNode('div','private-menu-row-head'),number=makeNode('span','private-menu-number',depth?('↳ '+(index+1)):String(index+1)),remove=makeNode('button','btn danger small','Удалить');
   const label=document.createElement('input');label.value=item.label||'';label.placeholder='Текст кнопки';label.maxLength=40;label.setAttribute('aria-label','Подпись кнопки');label.oninput=()=>item.label=label.value;
   const action=document.createElement('select');actionOptions.forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;action.append(o);});action.value=item.action||'reply';action.onchange=()=>{item.action=action.value;if(item.action==='submenu'&&!item.children.length)item.children.push({id:'menu_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,5),label:'Новая кнопка',action:'reply',response:''});renderPrivateMenu();};
   const tools=makeNode('div','private-menu-tools'),up=makeNode('button','btn secondary small','↑'),down=makeNode('button','btn secondary small','↓');up.type=down.type=remove.type='button';up.disabled=index===0;down.disabled=index===items.length-1;
   up.onclick=()=>{[items[index-1],items[index]]=[items[index],items[index-1]];renderPrivateMenu();};down.onclick=()=>{[items[index+1],items[index]]=[items[index],items[index+1]];renderPrivateMenu();};remove.onclick=()=>{items.splice(index,1);renderPrivateMenu();};tools.append(up,down,remove);head.append(number,label,tools);row.append(head,action);
   if(item.action==='submenu'){
    const addChild=makeNode('button','btn secondary small','+ Добавить вложенную кнопку');addChild.type='button';addChild.onclick=()=>{item.children.push({id:'menu_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,5),label:'Новая кнопка',action:'reply',response:''});renderPrivateMenu();};row.append(addChild);
   }else{
    const response=document.createElement('textarea');response.rows=2;response.placeholder='Текст ответа';response.value=item.response||'';response.oninput=()=>item.response=response.value;
    const url=document.createElement('input');url.type='url';url.placeholder='Ссылка https://...';url.value=item.url||'';url.oninput=()=>item.url=url.value;
    const notify=document.createElement('input');notify.placeholder='Chat ID для уведомления';notify.value=item.notifyChatId||'';notify.oninput=()=>item.notifyChatId=notify.value;
    const table=document.createElement('select');const empty=document.createElement('option');empty.value='';empty.textContent='Не записывать в таблицу';table.append(empty);coordinatorTables.forEach(t=>{const o=document.createElement('option');o.value=t.id;o.textContent='Записать в таблицу: '+t.name;table.append(o);});table.value=item.tableId||'';table.onchange=()=>item.tableId=table.value;
    row.append(response);if(item.action==='url')row.append(url);row.append(notify,table);
    const chain=makeNode('div','private-menu-action-chain'),chainTitle=makeNode('strong','','Цепочка действий (по порядку)'),steps=Array.isArray(item.actions)?item.actions:(item.actions=[]);
    steps.forEach((step,si)=>{
     const stepRow=makeNode('div','private-menu-action-step'),kind=document.createElement('select');
     [['reply','Ответить сообщением'],['open_url','Отправить ссылку'],['notify','Уведомить чат'],['record','Записать в таблицу']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;kind.append(o);});kind.value=step.type||'reply';kind.onchange=()=>{step.type=kind.value;renderPrivateMenu();};
     const textInput=document.createElement('input');textInput.placeholder='Текст / шаблон сообщения';textInput.value=step.text||'';textInput.oninput=()=>step.text=textInput.value;
     stepRow.append(kind,textInput);
     if(step.type==='open_url'){const urlInput=document.createElement('input');urlInput.placeholder='URL';urlInput.value=step.url||'';urlInput.oninput=()=>step.url=urlInput.value;stepRow.append(urlInput);}
     if(step.type==='notify'){const targetInput=document.createElement('input');targetInput.placeholder='Chat ID получателя уведомления';targetInput.value=step.targetChatId||'';targetInput.oninput=()=>step.targetChatId=targetInput.value;stepRow.append(targetInput);}
     if(step.type==='record'){const tableInput=document.createElement('select'),none=document.createElement('option');none.value='';none.textContent='Таблица';tableInput.append(none);coordinatorTables.forEach(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.name;tableInput.append(o);});tableInput.value=step.tableId||'';tableInput.onchange=()=>step.tableId=tableInput.value;stepRow.append(tableInput);}
     const stepRemove=makeNode('button','btn danger small','Удалить шаг');stepRemove.type='button';stepRemove.onclick=()=>{steps.splice(si,1);renderPrivateMenu();};stepRow.append(stepRemove);chain.append(stepRow);
    });
    const addStep=makeNode('button','btn secondary small','+ Добавить действие');addStep.type='button';addStep.onclick=()=>{steps.push({type:'reply',text:'Действие выполнено'});renderPrivateMenu();};chain.prepend(chainTitle);chain.append(addStep);row.append(chain);
   }
   container.append(row);
   if(item.action==='submenu'&&item.children.length){const children=makeNode('div','private-menu-children');container.append(children);renderItems(item.children,depth+1,children);}
  });
 };
 renderItems(menu,0,root);
 if(!menu.length)root.innerHTML='<div class="empty">Кнопок пока нет. Добавьте первую кнопку меню.</div>';
}
function activePrivateMenu(){const p=(coordinatorConfig.profiles||[]).find(x=>x.id===$('privateMenuProfile')?.value);return p?(p.privateMenu||(p.privateMenu=[])):coordinatorConfig.privateMenu;}
function addPrivateMenuItem(){activePrivateMenu().push({id:'menu_'+Date.now().toString(36),label:'Новая кнопка',action:'reply',response:'',url:'',notifyChatId:'',tableId:'',actions:[],children:[]});renderPrivateMenu();}
async function savePrivateMenu(){const menu=activePrivateMenu();const clean=items=>{for(let i=items.length-1;i>=0;i--){const x=items[i];if(!String(x.label||'').trim())items.splice(i,1);else if(Array.isArray(x.children))clean(x.children);}};clean(menu);const ok=await saveCoordinatorConfig();if(ok)renderPrivateMenu();}
async function loadCoordinatorConfig(){if(coordinatorConfigReady)return;if(coordinatorConfigPromise)return coordinatorConfigPromise;coordinatorConfigPromise=(async()=>{try{const [c,t]=await Promise.all([getJson('/api/assistant-config'),getJson('/api/assistant-tables')]);coordinatorConfig=c.config||coordinatorConfig;coordinatorConfig.privateMenu=Array.isArray(coordinatorConfig.privateMenu)&&coordinatorConfig.privateMenu.length?coordinatorConfig.privateMenu:cloneDefaultMenu();let menuMigrated=false;const migratedMenu=migrateMenuTree(coordinatorConfig.privateMenu);if(JSON.stringify(migratedMenu)!==JSON.stringify(coordinatorConfig.privateMenu)){coordinatorConfig.privateMenu=migratedMenu;menuMigrated=true;}for(const profile of coordinatorConfig.profiles||[]){if(profile.customMenuEnabled!==true)continue;profile.privateMenu=Array.isArray(profile.privateMenu)&&profile.privateMenu.length?profile.privateMenu:cloneMenuWithFreshIds(coordinatorConfig.privateMenu,'pm');const migratedProfile=migrateMenuTree(profile.privateMenu);if(JSON.stringify(migratedProfile)!==JSON.stringify(profile.privateMenu)){profile.privateMenu=migratedProfile;menuMigrated=true;}}if(menuMigrated)await post('/api/assistant-config',{config:coordinatorConfig});coordinatorTables=t.tables||[];if(!coordinatorTables.length){coordinatorTables=[{id:'tbl_group_chat_register',name:'Табель и блокировки из чата',columns:['Тип записи','Дата','Сотрудник','Часы','Начало','Окончание','Причина / задача','Исходное сообщение','Групповой чат','Автор сообщения'],rows:[]}];await post('/api/assistant-tables',{tables:coordinatorTables});}renderCoordinatorConfig();renderPrivateMenu();coordinatorConfigReady=true;}catch(e){log('Не удалось загрузить настройки Помощника бота: '+e.message,'error');}})();return coordinatorConfigPromise;}
async function saveCoordinatorConfig(){try{const c=await post('/api/assistant-config',{config:coordinatorConfig});const t=await post('/api/assistant-tables',{tables:coordinatorTables});if(c.ok===false||t.ok===false)throw Error(c.description||t.description||'Сервер отклонил сохранение');log('Настройки бота и таблицы сохранены','success');renderCoordinatorConfig();return true;}catch(e){log('Не удалось сохранить настройки: '+e.message,'error');alert('Не удалось сохранить настройки: '+e.message);return false;}}
let assistantSaveTimer=null;function queueAssistantSave(){clearTimeout(assistantSaveTimer);assistantSaveTimer=setTimeout(()=>saveCoordinatorConfig(),500);}
function configRow(title,meta,onDelete,onEdit){const row=makeNode('div','config-row'),copy=makeNode('div','config-row-copy'),strong=makeNode('strong','',title),small=makeNode('small','',meta),tools=makeNode('div','actions'),del=makeNode('button','btn danger small','Удалить');copy.append(strong,small);del.type='button';del.onclick=async()=>{const result=onDelete?await onDelete():true;if(result===false)return;await saveCoordinatorConfig();renderCoordinatorConfig();renderPrivateMenu();};tools.append(del);if(onEdit){const edit=makeNode('button','btn secondary small','Изменить');edit.type='button';edit.onclick=async()=>{const result=await onEdit();if(result!==false){await saveCoordinatorConfig();renderCoordinatorConfig();renderPrivateMenu();}};tools.prepend(edit);}row.append(copy,tools);return row;}
function renderCoordinatorConfig(){
 const caps=$('capabilityList'),profiles=$('profileList'),tables=$('tableList'),rules=$('ruleList');if(!caps)return;
 refreshProfileTargets();
 caps.innerHTML='';
 coordinatorConfig.capabilities.forEach((x,i)=>caps.append(configRow(x.title,x.description+' · '+(x.enabled?'включено':'выключено'),()=>{coordinatorConfig.capabilities.splice(i,1);},async()=>{const title=prompt('Название возможности',x.title);if(title===null)return false;const action=prompt('Команда / действие',x.action||'');if(action===null)return false;const description=prompt('Описание',x.description||'');if(description===null)return false;x.title=title.trim();x.action=action.trim();x.description=description.trim();return true;})));
 profiles.innerHTML='';
 coordinatorConfig.profiles.forEach((x,i)=>profiles.append(configRow(x.name,x.scope+': '+x.match+' · '+x.style+(x.privateMenu?.length?' · отдельное меню':' · общее меню'),()=>{coordinatorConfig.profiles.splice(i,1);},async()=>{const name=prompt('Название профиля',x.name);if(name===null)return false;const match=prompt('Значение условия ('+x.scope+')',x.match);if(match===null)return false;const welcome=prompt('Приветствие',x.welcome||'');if(welcome===null)return false;x.name=name.trim();x.match=match.trim();x.welcome=welcome;return true;})));
 tables.innerHTML='';
 coordinatorTables.forEach((x,i)=>tables.append(configRow(x.name,x.columns.join(' · ')+' · строк: '+x.rows.length,()=>{if(!confirm('Удалить таблицу и все её строки?'))return false;coordinatorTables.splice(i,1);coordinatorConfig.rules=coordinatorConfig.rules.filter(r=>r.tableId!==x.id);coordinatorConfig.profiles.forEach(p=>{p.privateMenu=(p.privateMenu||[]).map(m=>({...m,tableId:m.tableId===x.id?'':m.tableId}));});},async()=>{const name=prompt('Название таблицы',x.name);if(name===null)return false;const cols=prompt('Колонки через запятую',x.columns.join(', '));if(cols===null)return false;x.name=name.trim();x.columns=cols.split(',').map(v=>v.trim()).filter(Boolean).slice(0,30);return x.columns.length>0;})));
 rules.innerHTML='';
 coordinatorConfig.rules.forEach((x,i)=>rules.append(configRow('#'+x.tag+' → '+(coordinatorTables.find(t=>t.id===x.tableId)?.name||'таблица удалена'),(x.chatId?'Чат '+x.chatId:'Все чаты')+' · '+(x.enabled?'включено':'выключено'),()=>{coordinatorConfig.rules.splice(i,1);},async()=>{const title=prompt('Название правила',x.title);if(title===null)return false;const tag=prompt('Тег без #',x.tag);if(tag===null)return false;const chat=prompt('Chat ID (пусто — любой)',x.chatId||'');if(chat===null)return false;x.title=title.trim();x.tag=tag.trim().replace(/^#/,'');x.chatId=chat.trim();return true;})));
 const select=$('ruleTable');if(select){select.innerHTML='';coordinatorTables.forEach(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.name;select.append(o);});}
}
function addCoordinatorCapability(){const title=$('capTitle').value.trim(),action=$('capAction').value.trim(),description=$('capDescription').value.trim();if(!title)return alert('Укажите название возможности.');coordinatorConfig.capabilities.push({id:'cap_'+Date.now().toString(36),title,action,description,enabled:true});['capTitle','capAction','capDescription'].forEach(id=>$(id).value='');renderCoordinatorConfig();queueAssistantSave();}
function refreshProfileTargets(){
 const groups=[...new Set((employees||[]).map(e=>String(e.department||e.group||e.team||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 const dl=$('profileMatchOptions');if(dl)dl.innerHTML=groups.map(x=>'<option value="'+esc(x)+'"></option>').join('');
 const empSelect=$('profileEmployeePicker');if(empSelect){const old=empSelect.value;empSelect.innerHTML='<option value="">Выберите сотрудника</option>'+(employees||[]).slice().sort((a,b)=>employeeFullName(a).localeCompare(employeeFullName(b),'ru')).map(e=>{const id=e.userId||e.messenger_user_id||e.chatId||'';return '<option value="'+esc(e.id)+'" '+(!id?'disabled':'')+'>'+esc(employeeFullName(e))+(id?'':' · VK Teams ID не указан')+'</option>';}).join('');empSelect.value=old;}
 const chatSelect=$('memberScanChat');if(chatSelect){const old=chatSelect.value,items=(knownChats||[]).filter(c=>['group','channel'].includes(c.type));chatSelect.innerHTML='<option value="">Выберите групповой чат</option>'+items.map(c=>'<option value="'+esc(c.chatId)+'">'+esc(c.title||c.chatId)+' · '+esc(c.type)+'</option>').join('');if(items.some(c=>c.chatId===old))chatSelect.value=old;}
 const scope=$('profileScope')?.value,wrap=$('profileEmployeePickerWrap');if(wrap)wrap.hidden=scope!=='user';
 const help=$('profileMatchHelp');if(help)help.textContent=scope==='department'?'Выберите точное название отдела из списка. Профиль применится всем сотрудникам этого отдела.':scope==='user'?'Выберите сотрудника с привязанным VK Teams ID или вставьте ID вручную.':'Укажите точный Chat ID группового чата.';
}
function addProfilesForDepartments(){const groups=[...new Set((employees||[]).map(e=>String(e.department||e.group||e.team||'').trim()).filter(Boolean))];if(!groups.length)return alert('В справочнике пока нет заполненных отделов или команд. Заполните поле «Отдел / группа» в карточках сотрудников.');let added=0;for(const group of groups){if(coordinatorConfig.profiles.some(p=>p.scope==='department'&&String(p.match).trim().toLocaleLowerCase('ru')===group.toLocaleLowerCase('ru')))continue;coordinatorConfig.profiles.push({id:'profile_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),name:'Меню · '+group,scope:'department',match:group,style:'default',welcome:'',customMenuEnabled:true,privateMenu:cloneMenuWithFreshIds(coordinatorConfig.privateMenu?.length?coordinatorConfig.privateMenu:defaultPrivateMenu,'dept'),enabled:true,capabilityIds:[]});added++;}renderCoordinatorConfig();renderPrivateMenu();queueAssistantSave();alert(added?'Создано профилей отделов: '+added+'. Теперь выберите нужный отдел в списке «Редактировать меню для».':'Для всех отделов профили уже существуют.');}
async function scanGroupMembers(){const chatId=$('memberScanChat')?.value;if(!chatId)return alert('Выберите групповой чат.');const btn=$('btnScanGroupMembers'),root=$('memberScanResult');btn.disabled=true;btn.textContent='Сканирование…';root.innerHTML='<div class="empty">Получаем участников и сопоставляем их со справочником. Это может занять некоторое время.</div>';try{const result=await post('/api/chats/scan-members',{chatId});const rows=result.results||[];root.innerHTML='<div class="notice">Чат: '+esc(result.chatTitle||chatId)+' · Участников: '+result.total+' · Привязано автоматически: '+result.linked+' · Неоднозначных: '+result.ambiguous+' · Не найдено: '+result.unmatched+(result.limited?' · Достигнут лимит 1000 участников':'')+'</div>'+rows.map(x=>'<div class="config-row"><div class="config-row-copy"><strong>'+esc(x.fullName||x.userId)+'</strong><small>'+esc(x.userId)+' · '+({linked:'привязан',already_linked:'уже привязан',ambiguous:'несколько совпадений — выберите сотрудника вручную',unmatched:'не найден автоматически — можно связать вручную'}[x.status]||x.status)+'</small>'+(x.status==='ambiguous'||x.status==='unmatched'?'<div class="actions"><select data-member-employee="'+esc(x.userId)+'"><option value="">Выберите сотрудника</option>'+(employees||[]).map(e=>'<option value="'+esc(e.id)+'">'+esc(employeeFullName(e))+'</option>').join('')+'</select><button class="btn secondary small" type="button" data-member-link="'+esc(x.userId)+'">Привязать</button></div>':'')+'</div></div>').join('');root.querySelectorAll('[data-member-link]').forEach(button=>button.onclick=async()=>{const userId=button.dataset.memberLink,select=root.querySelector('[data-member-employee="'+CSS.escape(userId)+'"]'),employeeId=select?.value;if(!employeeId)return alert('Выберите сотрудника.');button.disabled=true;try{await post('/api/chats/link-member',{chatId,userId,employeeId});await loadEmployees();log('VK Teams ID привязан вручную: '+userId,'success');button.closest('.config-row').querySelector('small').textContent=userId+' · привязан вручную';button.closest('.actions').remove();}catch(e){alert(e.message);}finally{button.disabled=false;}});if(result.linked){await loadEmployees();log('Из участников группового чата привязано VK Teams ID: '+result.linked,'success');}}catch(e){root.innerHTML='<div class="notice">'+esc(e.message)+'</div>';log('Сканирование участников: '+e.message,'error');}finally{btn.disabled=false;btn.textContent='Сканировать участников';}}
function addCoordinatorProfile(){const name=$('profileName').value.trim(),match=$('profileMatch').value.trim();if(!name||!match)return alert('Укажите название и условие профиля.');const profile={id:'profile_'+Date.now().toString(36),name,scope:$('profileScope').value,match,style:$('profileStyle').value,welcome:$('profileWelcome').value.trim(),customMenuEnabled:true,privateMenu:cloneMenuWithFreshIds(coordinatorConfig.privateMenu?.length?coordinatorConfig.privateMenu:defaultPrivateMenu,'pm'),enabled:true,capabilityIds:[]};coordinatorConfig.profiles.push(profile);['profileName','profileMatch','profileWelcome'].forEach(id=>$(id).value='');if($('profileOwnMenu'))$('profileOwnMenu').checked=true;renderCoordinatorConfig();renderPrivateMenu();if($('privateMenuProfile')){$('privateMenuProfile').value=profile.id;renderPrivateMenu();}queueAssistantSave();}
function addCoordinatorTable(){const name=$('tableName').value.trim(),columns=$('tableColumns').value.split(',').map(x=>x.trim()).filter(Boolean);if(!name||!columns.length)return alert('Укажите название таблицы и хотя бы одну колонку.');coordinatorTables.push({id:'tbl_'+Date.now().toString(36),name,columns,rows:[]});$('tableName').value='';$('tableColumns').value='';renderCoordinatorConfig();renderPrivateMenu();queueAssistantSave();}
function addCoordinatorRule(){const title=$('ruleTitle').value.trim(),tag=$('ruleTag').value.trim().replace(/^#/,'');if(!title||!tag||!$('ruleTable').value)return alert('Укажите название, тег и таблицу.');coordinatorConfig.rules.push({id:'rule_'+Date.now().toString(36),title,tag,chatId:$('ruleChatId').value.trim(),tableId:$('ruleTable').value,includeText:$('ruleIncludeText').checked,enabled:true});['ruleTitle','ruleTag','ruleChatId'].forEach(id=>$(id).value='');renderCoordinatorConfig();queueAssistantSave();}
async function processCoordinatorRules(item){let changed=false;for(const rule of coordinatorConfig.rules){if(!rule.enabled||rule.chatId&&rule.chatId!==item.chatId)continue;const re=new RegExp('(?:^|\\\\s)#'+String(rule.tag).replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')+'(?:\\\\b|$)','i');if(!re.test(item.text||''))continue;const table=coordinatorTables.find(t=>t.id===rule.tableId);if(!table)continue;const values={};table.columns.forEach(col=>{if(/дата|время/i.test(col))values[col]=item.timestamp||new Date().toISOString();else if(/чат/i.test(col))values[col]=item.chatTitle||item.chatId;else if(/сотрудник|автор|фио/i.test(col))values[col]=item.senderName||item.from||'';else if(/отдел/i.test(col))values[col]=employees.find(e=>e.chatId===item.chatId)?.group||'';else if(/тег/i.test(col))values[col]='#'+rule.tag;else if(/сообщен|текст|комментар/i.test(col))values[col]=rule.includeText?item.text:'';else values[col]='';});table.rows.push({id:'row_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),createdAt:new Date().toISOString(),chatId:item.chatId,sender:item.senderName||item.from||'',tag:rule.tag,values});if(table.rows.length>5000)table.rows=table.rows.slice(-5000);changed=true;}if(changed){try{await post('/api/assistant-tables',{tables:coordinatorTables});renderCoordinatorConfig();}catch(e){log('Не удалось записать строку в мини-таблицу: '+e.message,'error');}}}

initExtendedFeatures();
