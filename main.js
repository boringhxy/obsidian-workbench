const {Plugin, ItemView, Modal, Notice} = require('obsidian');
const VIEW='yu-workbench-home', BASE='工具/个人工作台/', TASK_PATH=BASE+'待办收件箱.md';
const GROUPS=['学术研究','语言学习','个人管理','实习与发展'];
const LEGACY={'论文':0,'毕业论文':0,'科研项目':0,'课程':0,'数字人文':0,'英语':1,'韩语':1,'琐事':2,'个人管理':2,'实习':3};
const STUDIES=['英语单词','韩语','AI+线上课','清代文化史','数字人文实践'];
const localDate=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const shiftDate=(v,n)=>{const d=new Date(v+'T12:00:00');d.setDate(d.getDate()+n);return localDate(d);};
const dateOK=v=>!v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&localDate(new Date(v+'T12:00:00'))===v);
const timeOK=v=>!v||/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const PRIORITIES={none:'无',low:'低',medium:'中',high:'高'},PRIORITY_MARK={none:'',low:'🔽',medium:'🔼',high:'⏫'};
const clean=v=>String(v||'').replace(/[\r\n]+/g,' ').trim();
const getGroups=data=>[...GROUPS,...(data?.directions||[]).map(d=>d.name)];
const getStudies=data=>[...new Set([...STUDIES,...(data?.studyOrder||[]),...Object.keys(data?.studies||{})])];
const groupOf=(p,directions=[])=>directions.find(d=>d.id===p)?.name||(GROUPS.includes(p)?p:GROUPS[LEGACY[p]??2]);
function itemName(value){const name=clean(value).normalize('NFC');if(!name)throw Error('请填写名称');if(name.length>60)throw Error('名称请控制在60字以内');if(['__proto__','prototype','constructor'].includes(name))throw Error('请换一个名称');return name;}
const linkOK=url=>!url||/^(https?:\/\/|obsidian:\/\/|\[\[[^\n]+\]\]$)/i.test(url);
function itemSchedule(record){
 const fields=['startDate','dueDate','nextDate','nextTime'];const schedule=Object.fromEntries(fields.map(k=>[k,clean(record[k])]));
 for(const key of ['startDate','dueDate','nextDate'])if(!dateOK(schedule[key]))throw Error('请选择有效的计划日期');
 if(!timeOK(schedule.nextTime))throw Error('时间请使用24小时制，例如14:30');
 if(schedule.nextTime&&!schedule.nextDate)throw Error('请先设置下一步完成日期，再设置时间');
 if((schedule.nextDate||schedule.nextTime)&&!clean(record.next))throw Error('请填写下一步要完成什么');
 if(schedule.startDate&&schedule.dueDate&&schedule.startDate>schedule.dueDate)throw Error('目标完成日期不能早于开始日期');
 if(schedule.nextDate&&schedule.startDate&&schedule.nextDate<schedule.startDate)throw Error('下一步完成日期不能早于开始日期');
 if(schedule.nextDate&&schedule.dueDate&&schedule.nextDate>schedule.dueDate)throw Error('下一步完成日期不能晚于项目目标完成日期');
 return schedule;
}
function deadlineLabel(date,time='',now=new Date()){
 const today=localDate(now);const days=Math.round((new Date(date+'T12:00:00')-new Date(today+'T12:00:00'))/86400000);
 const late=days<0||(days===0&&time&&time<`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`);
 return {late:!!late,soon:!late&&days<=7,text:days<0?`已过目标日期 ${-days} 天`:late?'已过计划时间':days===0?'今天到期':days===1?'明天到期':`还有 ${days} 天`};
}
function plannedEntries(items){return items.flatMap(item=>[
 ...(item.next&&item.nextDate?[{item,kind:'下一步',title:item.next,date:item.nextDate,time:item.nextTime||''}]:[]),
 ...(item.dueDate?[{item,kind:'项目目标',title:item.name,date:item.dueDate,time:''}]:[])
 ]).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'23:59').localeCompare(b.time||'23:59')||a.item.name.localeCompare(b.item.name));}
function parseTasks(text,directions=[]){let heading='',fence=false;const out=[],lines=text.split('\n');lines.forEach((raw,line)=>{
 if(/^\s*(```|~~~)/.test(raw)){fence=!fence;return;}if(fence)return;
 if(/^## /.test(raw))heading=raw.slice(3).trim();const m=raw.match(/^(\s*-\s+\[([ xX])\]\s+)(.*)$/);if(!m)return;
 const metaRaw=/^\s*<!-- yu:[\w-]+ -->(?:\s+<!-- yu-note:[^ ]* -->)?\s*$/.test(lines[line-1]||'')?lines[line-1]:'';const metadata=metaRaw||raw;const body=m[3],end=body.search(/\s+(?:#方向\/|#项目\/|📅|✅|<!--|🔁|⏳|🛫|[⏫🔼🔽🔺⏬])/u);
 const inferred=({'Historia':'论文','日记研究':'毕业论文','语言学习':'语言学习','课程与数字人文':'课程','实习申请':'实习'})[heading]||heading;
 const project=body.match(/#方向\/([^\s]+)/u)?.[1]||inferred||'个人管理';
 out.push({raw,line,title:end<0?body:body.slice(0,end),done:m[2]!==' ',project,explicitItemId:body.match(/#项目\/([\w-]+)/u)?.[1]||'',category:groupOf(project,directions),date:body.match(/📅️?\s*(\d{4}-\d{2}-\d{2})/u)?.[1]||'',time:body.match(/📅️?\s*\d{4}-\d{2}-\d{2}[ T](\d{1,2}:\d{2})/u)?.[1]?.padStart(5,'0')||'',priority:body.includes('⏫')?'high':body.includes('🔼')?'medium':body.includes('🔽')?'low':'none',notes:(()=>{try{return decodeURIComponent(metadata.match(/<!-- yu-note:([^ ]*) -->/)?.[1]||'');}catch{return '';}})(),metaRaw,id:metadata.match(/<!-- yu:([\w-]+) -->/)?.[1]||null});
 });return out;}
function makeTask(title,project,date,id,directions=[],itemId='',items=[],details={}){
 title=clean(title);if(!title)throw Error('请填写任务名称');if(/<!--|[📅⏫🔼🔽🔺⏬✅🔁⏳🛫]|#方向\/|#项目\//u.test(title))throw Error('请使用所属项目和日期选项填写任务信息');if(!dateOK(date))throw Error('日期无效');if(!timeOK(details.time))throw Error('时间请使用24小时制，例如14:30');if(details.time&&!date)throw Error('请先选择日期，再设置时间');if(details.priority&&!PRIORITIES[details.priority])throw Error('优先级无效');if((details.notes||'').length>3000)throw Error('备注请控制在3000字以内');
 if(itemId){if(!items.some(i=>i.id===itemId))throw Error('找不到所属项目');}
 else if(!GROUPS.includes(project)&&LEGACY[project]===undefined&&!directions.some(d=>d.id===project))throw Error('请选择有效方向');
 return `<!-- yu:${id} -->${details.notes?' <!-- yu-note:'+encodeURIComponent(details.notes.trim())+' -->':''}\n- [ ] ${title} ${itemId?'#项目/'+itemId:'#方向/'+project}${date?' 📅 '+date+(details.time?' '+details.time:''):''}${PRIORITY_MARK[details.priority]?' '+PRIORITY_MARK[details.priority]:''}`;
}
function removeTask(text,task){
 const matches=parseTasks(text).filter(t=>task.id?t.id===task.id:!t.id&&t.raw===task.raw);
 const current=matches[0];
 if(matches.length!==1||current.raw!==task.raw||current.metaRaw!==task.metaRaw||
    current.project!==task.project||(!task.id&&current.line!==task.line))
   throw Error('任务已变更或存在重复记录，请重新打开核对');
 const lines=text.split('\n');
 const meta=current.metaRaw?1:0;
 lines.splice(current.line-meta,1+meta);
 return lines.join('\n');
}
function changeTask(text,task,patch,directions=[],items=[]){
 const lines=text.split('\n');let i=task.id?lines.findIndex(l=>l.includes(`<!-- yu:${task.id} -->`)):(lines[task.line]===task.raw?task.line:lines.indexOf(task.raw));
 if(i>=0&&!parseTasks(lines[i]).length)i++;if(i<0||i>=lines.length)throw Error('任务已变更，请刷新后再操作');const current=parseTasks(text).find(t=>t.line===i);if(!current)throw Error('任务格式已变更');let raw=lines[i];
 if(patch.title!==undefined){if(raw!==task.raw||(current.metaRaw||'')!==(task.metaRaw||''))throw Error('任务已变更，请刷新后再编辑');const itemId=patch.itemId===undefined?current.explicitItemId:patch.itemId;
 const details={time:patch.time===undefined?current.time:patch.time,priority:patch.priority===undefined?current.priority:patch.priority,notes:patch.notes===undefined?current.notes:patch.notes};
 makeTask(patch.title,patch.project,patch.date,'check',directions,itemId,items,details);
 const m=raw.match(/^(\s*-\s+\[[ xX]\]\s+)(.*)$/);let suffix=m[2].slice(current.title.length).replace(/\s+#(?:方向|项目)\/[^\s]+/gu,'').replace(/\s+📅️?\s*\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?/gu,'');
 if(patch.priority!==undefined)suffix=suffix.replace(/\s+[⏫🔼🔽]/gu,'');if(patch.notes!==undefined)suffix=suffix.replace(/\s*<!-- yu-note:[^ ]* -->/g,'');
 raw=m[1]+clean(patch.title)+' '+(itemId?'#项目/'+itemId:'#方向/'+patch.project)+(patch.date?' 📅 '+patch.date+(details.time?' '+details.time:''):'')+(patch.priority!==undefined&&PRIORITY_MARK[patch.priority]?' '+PRIORITY_MARK[patch.priority]:'')+suffix+(patch.notes!==undefined&&details.notes?' <!-- yu-note:'+encodeURIComponent(details.notes.trim())+' -->':'');
 }
 if(patch.done!==undefined){if(/🔁/u.test(raw))throw Error('重复任务请在 Tasks 中完成');raw=raw.replace(/^(\s*-\s+\[)[ xX](\])/,'$1'+(patch.done?'x':' ')+'$2').replace(/\s+✅\s*\d{4}-\d{2}-\d{2}/gu,'');if(patch.done)raw+=' ✅ '+localDate();}
 const notes=patch.notes===undefined?current.notes:patch.notes;raw=raw.replace(/\s*<!-- yu:[\w-]+ -->/g,'').replace(/\s*<!-- yu-note:[^ ]* -->/g,'');lines[i]=raw;
 if(current.id||notes){const prefix=`<!-- yu:${current.id||newId('task')} -->${notes?' <!-- yu-note:'+encodeURIComponent(notes.trim())+' -->':''}`;if(current.metaRaw)lines[i-1]=prefix;else lines.splice(i,0,prefix);}
 return lines.join('\n');
}
function importProgress(data,text){const d=JSON.parse(JSON.stringify(data||{}));d.progress??={};d.categoryProgress??={};d.studies??={};d.directions??=[];d.studyOrder??=[];let section='';
 for(const line of text.split('\n')){if(/^## /.test(line))section=line.slice(3);if(!line.startsWith('|'))continue;const cells=line.split('|').slice(1,-1).map(x=>x.trim());
 if(section==='本周方向'&&cells.length>=4&&cells[0]!=='方向'&&!cells[0].startsWith('---')){const key=({'Historia':'论文','毕业论文 · 日记研究':'毕业论文','实习申请':'实习','数字人文':'数字人文'})[cells[0]];if(key&&!d.progress[key])d.progress[key]={stage:cells[1],next:cells[3]};}
 if(section==='学习轮换'&&STUDIES.includes(cells[0])&&!d.studies[cells[0]]){const old=d.progress[({'英语单词':'英语','韩语':'韩语','AI+线上课':'课程','数字人文实践':'数字人文'})[cells[0]]];d.studies[cells[0]]={stage:old?.stage||(/^待/.test(cells[2])?'':cells[2]),next:old?.next||'',link:old?.link||(/^待/.test(cells[3])?'':cells[3])};}}
 for(const g of GROUPS){if(d.categoryProgress[g])continue;const entries=Object.entries(d.progress).filter(([k])=>groupOf(k)===g);d.categoryProgress[g]={stage:entries.filter(([,v])=>v.stage).map(([k,v])=>`${k}：${v.stage}`).join('；'),next:entries.filter(([,v])=>v.next).map(([k,v])=>`${k}：${v.next}`).join('；'),link:entries.find(([,v])=>v.link)?.[1].link||''};}return d;}

const directionId=(data,name)=>data?.directions?.find(d=>d.name===name)?.id||name;
const directionName=(data,id)=>id?groupOf(id,data?.directions||[]):'待选择方向';
const knownDirection=(data,id)=>GROUPS.includes(id)||(data.directions||[]).some(d=>d.id===id);
const sameName=(a,b)=>a.normalize('NFC').toLocaleLowerCase()===b.normalize('NFC').toLocaleLowerCase();
const newId=prefix=>prefix+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10);
const legacyItemKey=task=>({'论文':'paper','毕业论文':'diaries','英语':'study-0','韩语':'study-1','数字人文':'study-4','实习':'internship'})[task.project]||(task.project==='课程'?(task.title.includes('清代文化史')?'study-3':task.title.includes('AI')?'study-2':'courses'):'');
function migrateData(saved,note,source=''){
 const d=importProgress(saved,note);if(d.schemaVersion>=3&&Array.isArray(d.items))return d;
 d.items=Array.isArray(d.items)?d.items:[];const tasks=parseTasks(source,d.directions);
 const push=(id,name,direction,record={})=>{if(d.items.some(i=>i.id===id))return;d.items.push({...record,id,name,direction,stage:record.stage||'',next:record.next||'',link:record.link||''});};
 const studyDirections=['语言学习','语言学习','学术研究','学术研究','学术研究'];
 for(const [index,name]of getStudies(d).entries()){
  const record=d.studies[name]||d.progress[({'英语单词':'英语','韩语':'韩语','AI+线上课':'课程','数字人文实践':'数字人文'})[name]]||{};const direction=knownDirection(d,record.direction)?record.direction:(studyDirections[index]||'');
  push('study-'+index,name,direction,record);
 }
 for(const [id,name,key]of [['paper','论文修改','论文'],['diaries','日记研究','毕业论文'],['internship','实习申请','实习'],['courses','线上课程','课程']]){
  if(d.progress[key]||tasks.some(t=>legacyItemKey(t)===id)){
   if(id==='courses'&&!tasks.some(t=>legacyItemKey(t)==='courses'))continue;
   push(id,name,groupOf(key),d.progress[key]);
  }
 }
 for(const [index,[key,record]]of Object.entries(d.progress).entries()){
  if(['论文','毕业论文','实习','课程','英语','韩语','数字人文'].includes(key)||(!record.stage&&!record.next&&!record.link))continue;
  const direction=knownDirection(d,key)?key:(LEGACY[key]!==undefined?GROUPS[LEGACY[key]]:'');
  push('legacy-extra-'+index,key==='琐事'?'日常事务':key,direction,record);
 }
 // Keep manually written direction records as projects; generated summaries are rebuilt below.
 for(const name of getGroups(d)){
  const r=d.categoryProgress[name]||{};if(!r.stage&&!r.next&&!r.link)continue;
  const entries=Object.entries(d.progress).filter(([key])=>groupOf(key,d.directions)===name);
  const stage=entries.filter(([,v])=>v.stage).map(([k,v])=>`${k}：${v.stage}`).join('；');
  const next=entries.filter(([,v])=>v.next).map(([k,v])=>`${k}：${v.next}`).join('；');
  const link=entries.find(([,v])=>v.link)?.[1].link||'';
  if((r.stage||'')===stage&&(r.next||'')===next&&(r.link||'')===link)continue;
  let id='direction-record-'+getGroups(d).indexOf(name);push(id,name+'记录',directionId(d,name),r);
 }
 d.schemaVersion=3;return d;
}
function resolveTasks(source,data){
 return parseTasks(source,data?.directions||[]).map(t=>{
  const itemId=t.explicitItemId||legacyItemKey(t);const item=(data?.items||[]).find(i=>i.id===itemId);
  const direction=item?item.direction:(knownDirection(data,t.project)?t.project:directionId(data,groupOf(t.project,data.directions)));
  return {...t,itemId:item?.id||'',missingItem:!!t.explicitItemId&&!item,itemName:item?.name||'',direction,category:directionName(data,direction)};
 });
}
function summaryFor(tasks,items,direction){const ts=tasks.filter(t=>t.direction===direction);return {items:items.filter(i=>i.direction===direction),total:ts.length,done:ts.filter(t=>t.done).length,pending:ts.filter(t=>!t.done).length,unassigned:ts.filter(t=>!t.itemId)};}

function validateSyncConfig(config,profiles,vaultPath){
 const enabled=(profiles.profiles||[]).filter(p=>p.enabled);const active=enabled.find(p=>p.id===profiles.activeProfileId);
 if(!active||enabled.length!==1)throw Error('请在 Remindian 中只启用当前知识库的工作台配置');
 for(const c of [config,active.config||{}]){
  if(!vaultPath||c.vaultPath!==vaultPath)throw Error('同步工具选择了其他知识库，请先核对');
  if(c.taskSourceType!=='obsidianTasks'||c.taskDestinationType!=='appleReminders'||c.defaultList!=='工作台')throw Error('同步来源或目标清单与工作台不一致');
  if(c.dryRunMode)throw Error('Remindian 当前是预览模式，不会实际同步');
  if(!c.enableAutoSync||!c.enableFileWatcher||!c.syncOnLaunch)throw Error('请先开启 Remindian 的自动同步、文件监听和启动同步');
  if(JSON.stringify(c.includedFolders)!==JSON.stringify([BASE.slice(0,-1)])||JSON.stringify(c.syncedRemindersLists)!==JSON.stringify(['工作台'])||c.globalFilter||c.includedNoteTags?.length)throw Error('同步扫描范围或过滤条件与工作台不一致，请先核对');
 }
}
async function wakeRemindian(runtime,vaultPath){
 if(runtime.platform!=='darwin')return 'unsupported';
 let config,profiles;try{config=await runtime.readJSON('config.json');profiles=await runtime.readJSON('profiles.json');}catch(e){if(e.code==='ENOENT')return 'not-configured';throw Error('无法读取同步配置，请在 Remindian 中检查');}
 validateSyncConfig(config,profiles,vaultPath);
 try{await runtime.run('/usr/bin/pgrep',['-x','Remindian']);return 'running';}catch(e){if(e.code!==1)throw Error('无法检查同步工具是否运行，请手动打开 Remindian');}
 try{await runtime.run('/usr/bin/open',['-g','-a','/Applications/Remindian.app']);return 'started';}catch{throw Error('未能启动同步工具，请确认已安装 Remindian 并手动打开');}
}
function syncMessage(config,entry,modifiedMs,vaultPath,now=Date.now()){
 if(vaultPath&&config.vaultPath!==vaultPath)return '提醒事项：同步工具选择了其他知识库，请检查。';
 if(config.defaultList!=='工作台')return '提醒事项：目标清单不是“工作台”，请检查。';
 if(config.dryRunMode)return '提醒事项：当前为预览模式，不会实际同步。';
 if(!config.includeDueTime||!config.addReminderAlarm)return '提醒事项：具体时间或闹钟未启用，请安装本次更新。';
 if(!entry)return '提醒事项：尚无同步记录，请打开 Remindian 完成首次同步。';
 if(entry.result?.errorCount)return '提醒事项：最近一次同步有错误，请打开 Remindian 查看。';
 if(entry.result?.isDryRun)return '提醒事项：最近一次是预览同步，尚未实际写入。';
 if(!Number.isFinite(entry.timestamp))return '提醒事项：同步记录缺少有效时间，请打开 Remindian 检查。';
 const last=(entry.timestamp+978307200)*1000;const label=new Date(last).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});const stale=now-last>Math.max(180000,(config.syncIntervalMinutes||1)*180000);
 if(config.enableAutoSync===false||config.enableFileWatcher===false)return '提醒事项：自动同步或文件监听未开启，请在 Remindian 中开启。';
 if(stale&&modifiedMs>last+1000)return '已保存，等待提醒事项更新；同步记录已停滞（上次 '+label+'）。请打开 Remindian，必要时点 Sync Now。';
 if(stale)return '提醒事项：最近没有新的同步记录（上次 '+label+'），保存任务时会检查同步工具。';
 if(modifiedMs>last+1000)return '已保存，等待提醒事项同步 · 上次 '+label+'。请保持 Remindian 运行。';
 return '同步记录已更新 · '+label+'。可在提醒事项“工作台”清单核对。';
}
function el(p,t,c,text){const n=document.createElement(t);if(c)n.className=c;if(text!==undefined)n.textContent=text;if(t==='label')n.style.color='var(--yu-ink, #303c30)';if(c&&/yuw-field-help|yuw-form-intro/.test(c))n.style.color='var(--yu-muted, #64715e)';p.appendChild(n);return n;}
function button(p,text,fn,c=''){const n=el(p,'button',c,text);n.type='button';n.style.color=c.split(' ').includes('yuw-primary')?'#fff':'var(--yu-ink, #303c30)';n.addEventListener('click',fn);return n;}
function input(p,type,value,label){const n=el(p,'input');n.type=type;n.style.color='var(--yu-ink, #303c30)';n.value=value||'';if(label)n.setAttribute('aria-label',label);return n;}
function select(p,items,value){const n=el(p,'select');n.style.color='var(--yu-ink, #303c30)';for(const [v,t]of items){const o=el(n,'option','',t);o.value=v;}n.value=value;return n;}
const KO_PATH='输出/21-Projects/韩语学习计划.md';
const KO_START='2026-12-28',KO_END='2027-09-30';
const koHabits=['背词','网课','语法','精听','跟读','自测'];
function koWeek(text,date){
 const i=(new Date(date+'T12:00:00').getDay()+6)%7;
 const start=shiftDate(date,-i);
 const row=text.split('\n').find(l=>l.startsWith('| '+start+' | '));
 if(!row)throw Error('未找到本周记录');
 const cells=row.split('|').map(x=>x.trim());
 return {i,start,row,cells,mark:cells[i+2]};
}
function koToggle(text,date,name,on){
 if(!dateOK(date)||date<KO_START||date>KO_END)throw Error('日期超出计划');
 const w=koWeek(text,date),v=w.mark;
 const valid=['✓','◐',...koHabits];
 if(!valid.includes(name)||!(['·','休','—'].includes(v)||v.split('、').every(x=>valid.includes(x))))throw Error('记录格式已变更，请核对');
 const set=new Set(v.split('、').filter(x=>valid.includes(x)));
 if(on)set.add(name);else set.delete(name);
 w.cells[w.i+2]=valid.filter(x=>set.has(x)).join('、')||(w.i===4?'休':'·');
 return text.replace(w.row,'| '+w.cells.slice(1,-1).join(' | ')+' |');
}
async function koCard(view,box,date,draw){
 const vault=view.app.vault,file=vault.getAbstractFileByPath(KO_PATH);
 const text=await vault.read(file),w=koWeek(text,date),today=localDate();
 const days=Array.from({length:7},(_,i)=>shiftDate(w.start,i));
 const studied=(v,d)=>d<=today&&!!v&&!['休','—','·'].includes(v);
 const count=days.filter((d,i)=>studied(w.cells[i+2],d)).length;
 let total=0;
 for(const line of text.split('\n').filter(x=>/^\| 20\d\d-\d\d-\d\d \|/.test(x))){
  const cells=line.split('|').map(x=>x.trim());
  for(let i=0;i<7;i++)if(studied(cells[i+2],shiftDate(cells[1],i)))total++;
 }
 el(box,'strong','', '本周已学 '+count+' 天 · 累计 '+total+' 天');
 const grid=el(box,'div','yu-ko-grid');
 el(grid,'span','','打卡');
 days.forEach((d,i)=>{
   const b=button(grid,'一二三四五六日'[i],()=>draw(d));
   el(b,'small','',d.slice(-2));b.title=d;b.disabled=d<KO_START||d>KO_END;
   if(d===date)b.classList.add('ko-selected');
   if(d===today)b.classList.add('ko-today');
 });
 function line(name,label){
  el(grid,'span','',label);
  days.forEach((d,i)=>{
   const wrap=el(grid,'label',d===today?'ko-today':'');
   if(d<KO_START||d>KO_END){wrap.textContent='—';return}
   const cb=el(wrap,'input');cb.type='checkbox';cb.checked=w.cells[i+2].split('、').includes(name);
   wrap.title=d+' '+label;cb.setAttribute('aria-label',wrap.title);
   cb.onchange=async()=>{
    const value=cb.checked;cb.disabled=true;
    try{
     await vault.process(file,old=>koToggle(old,d,name,value));
     if(box.isConnected)await draw(date);
    }catch(e){cb.checked=!value;cb.disabled=false;new Notice(e.message)}
   };
  });
 }
 koHabits.forEach(n=>line(n,n));
 for(const [key,label] of [['✓','完整'],['◐','轻量']])if(w.cells.some(x=>x.split('、').includes(key)))line(key,label);
 el(box,'p','yuw-small','勾选任意一项即记 1 天，可补记或取消。未来日期的勾选到当天计入。');
 const task=date===KO_START?'先读 학교、학생、도서관，再听第一课，标出忘记的音。':date<'2027-01-04'?text.split('\n').find(l=>l.includes(' 周'+'一二三四五六日'[w.i]+' | '))?.split('|')[2]:['马黎娜网课 · 手写笔记','课文盲听 · 对照原文跟读','继续网课 · 整理语法','听写两句 · 替换造句','休息','影子跟读 · 录音对比','闭卷自测 · 确定下周起点'][w.i];
 el(box,'strong','',date+' · 21:00');
 el(box,'p','',task);
}
async function inlineStudy(view,row){
 const file=view.app.vault.getAbstractFileByPath(KO_PATH);
 if(!file)return;
 const text=await view.app.vault.read(file);
 const start=KO_START,end=KO_END;
 const nav=el(row,'div','yuw-filters'),day=el(row,'div');
 const draw=d=>{
   if(!d||!dateOK(d))return;
   d=d<start?start:d>end?end:d;
   view.koDate=d;picker.value=d;prev.disabled=d===start;next.disabled=d===end;
   day.replaceChildren();
   return koCard(view,el(day,'div'),d,draw);
 };
 const prev=button(nav,'‹ 上周',()=>draw(shiftDate(picker.value,-7)),'yuw-edit');
 const picker=el(nav,'input');picker.type='date';picker.min=start;picker.max=end;
 picker.setAttribute('aria-label','韩语学习日期');picker.onchange=()=>draw(picker.value);
 const next=button(nav,'下周 ›',()=>draw(shiftDate(picker.value,7)),'yuw-edit');
 button(nav,'今天',()=>draw(localDate()),'yuw-edit');
 await draw(view.koDate||localDate());
 function fold(label,key){
   const panel=el(row,'details','yuw-history');panel.open=!!view[key];
   el(panel,'summary','',label);panel.ontoggle=()=>{if(panel.isConnected)view[key]=panel.open};
   return panel;
 }
 const roadmap=fold('学习安排 · 恢复周与九个月计划','koRoad');
 for(const line of text.split('## 掌握情况')[0].split('\n')){
   if(line.startsWith('## '))el(roadmap,'strong','',line.slice(3));
   if(/^\| \d/.test(line))el(roadmap,'p','yuw-small',line.slice(1,-1).split('|').join(' · '));
   if(line.startsWith('周一'))el(roadmap,'p','yuw-small',line);
   for(const m of line.matchAll(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g))button(roadmap,m[1],()=>openLink(view.app,m[2]),'yuw-edit');
 }
 const lessons=text.split('\n').filter(x=>x.startsWith('| 第')&&x.includes('册 · '));
 const done=lessons.filter(l=>l.split('✓').length===7).length;
 const skills=fold('分课掌握 · 已通过 '+done+' / '+lessons.length+' 课','koSkills');
 const choose=el(skills,'select');choose.setAttribute('aria-label','选择教材课次');
 lessons.forEach((l,i)=>{const op=el(choose,'option','',l.split('|')[1].trim());op.value=String(i)});
 choose.value=String(view.koLesson||0);
 const checks=el(skills,'div','yuw-filters');
 choose.onchange=()=>{
   checks.replaceChildren();view.koLesson=Number(choose.value);
   const line=lessons[view.koLesson];if(!line)return;
   const cells=line.split('|');
   ['网课','词汇','语法','精听','跟读','复测'].forEach((name,i)=>{
     const mark=cells[i+2].trim();
     button(checks,name+' '+mark,async()=>{
       try{await view.app.vault.process(file,old=>{
         if(!old.includes(line))throw Error('进度已更新，请重试');
         const updated=cells.slice();updated[i+2]=mark==='✓'?(i===0&&line.startsWith('| 第一册 · 1 |')?' 部分 ':' ○ '):' ✓ ';
         return old.replace(line,updated.join('|'));
       })}catch(e){new Notice(e.message)}
     },mark==='✓'?'yuw-primary':'yuw-edit');
   });
 };choose.onchange();
}
function openLink(app,link){if(link.startsWith('[[')){const [path,label]=link.slice(2,-2).split('|');app.workspace.openLinkText(path,'',true);}else if(/^(https?:\/\/|obsidian:\/\/)/i.test(link))window.open(link,'_blank','noopener');}
let fieldSequence=0;
function prepareForm(root,intro){root.classList.add('yuw-form');root.style.color='var(--yu-ink, #303c30)';root.style.backgroundColor='var(--yu-form-bg, #fff)';return ()=>el(root,'p','yuw-form-intro',intro);}
function progressExamples(name=''){
 if(/英语|单词/.test(name))return ['例如：已复习词表第1—3组，易错词还需巩固','例如：复习第3组易错词，并完成一次自测'];
 if(/韩语|韩国/.test(name))return ['例如：延世韩国语第3课，已学语法，听力未完成','例如：听两遍第3课对话，并完成课后练习'];
 if(/论文|研究|日记/.test(name))return ['例如：已读3篇文献，正在比较史料处理方法','例如：整理下一篇论文的研究问题与材料来源'];
 return ['例如：已完成第一阶段，第二阶段正在整理材料','例如：整理下一阶段需要的材料和待办'];
}

function formField(parent,labelText,value,placeholder,description,aria=labelText){const id='yuw-field-'+(++fieldSequence);const label=el(parent,'label','yuw-field-label',labelText);label.setAttribute('for',id);const field=input(parent,'text',value,aria);field.id=id;field.placeholder=placeholder;if(description){const help=el(parent,'p','yuw-field-help',description);help.id=id+'-help';field.setAttribute('aria-describedby',help.id);}return field;}
function selectField(parent,labelText,options,value,description,aria=labelText){const id='yuw-field-'+(++fieldSequence);const label=el(parent,'label','yuw-field-label',labelText);label.setAttribute('for',id);const field=select(parent,options,value);field.id=id;field.setAttribute('aria-label',aria);if(description){const p=el(parent,'p','yuw-field-help',description);p.id=id+'-help';field.setAttribute('aria-describedby',p.id);}return field;}
function dateField(parent,label,value,description){const field=formField(parent,label,value,'',description,label);field.type='date';return field;}
function renderDeadline(parent,label,date,time=''){
 const status=deadlineLabel(date,time);const line=el(parent,'p','yuw-plan-date'+(status.late?' yuw-late':status.soon?' yuw-plan-soon':''));
 el(line,'span','',label+'：'+date+(time?' '+time:''));el(line,'strong','',status.text);return line;
}
class ConfirmTaskRemoval extends Modal{
 constructor(owner){super(owner.plugin.app);this.owner=owner;}
 onOpen(){
  const {task,plugin}=this.owner,r=this.contentEl;
  el(r,'h2','','删除这条提醒事项？');
  el(r,'p','',task.title);
  el(r,'p','', [task.itemName||task.project,task.date,task.time].filter(Boolean).join(' · '));
  el(r,'p','','将从待办收件箱和工作台移除此任务及备注，保留所属项目、学习计划和打卡记录。Remindian 同步后可能影响苹果提醒事项。');
  const actions=el(r,'div','yuw-actions');
  const cancel=button(actions,'取消',()=>this.close());
  const yes=button(actions,'确认删除',async()=>{
    if(yes.disabled)return;
    yes.disabled=cancel.disabled=true;
    try{await plugin.deleteTask(task);this.close();this.owner.close();new Notice('已从工作台删除提醒事项');}
    catch(e){yes.disabled=cancel.disabled=false;new Notice(e.message);}
  },'mod-warning');
  yes.style.color='var(--text-on-accent)';cancel.focus();
 }
}
class TaskModal extends Modal{
 constructor(plugin,view,task=null,itemId='',direction='',initial={}){super(plugin.app);Object.assign(this,{plugin,view,task,itemId,direction,initial});}
 onOpen(){const r=this.contentEl;const explain=prepareForm(r,'先写要做的事，再按需要设置日期、具体时间和优先级。');el(r,'h2','',this.task?'提醒事项详情':'新建提醒事项');explain();if(this.task){
 const del=button(r,'删除提醒事项',()=>new ConfirmTaskRemoval(this).open());
 del.style.setProperty('color','var(--text-error)','important');
 del.style.marginBottom='12px';
}const f=el(r,'form');const original=this.task||this.initial;
 const title=formField(f,'标题（必填）',original.title,'例如：完成第3课韩语听力','用一件可以勾选完成的事作为标题。','任务名称');title.required=true;
 const notesLabel=el(f,'label','yuw-field-label','备注');const notes=el(f,'textarea','yuw-task-notes');notes.value=original.notes||'';notes.rows=3;notes.maxLength=3000;notes.id='yuw-field-'+(++fieldSequence);notesLabel.setAttribute('for',notes.id);notes.setAttribute('aria-label','任务备注');notes.placeholder='补充材料、步骤或注意事项…';el(f,'p','yuw-field-help','备注保存在工作台，可在详情中继续编辑；提醒事项端的备注同步尚未验证。');
 const chosen=this.plugin.data.items.find(i=>i.id===(original.itemId||this.itemId));
 const initialDirection=chosen?chosen.direction:((original.direction||this.direction)||directionId(this.plugin.data,this.view.filter||GROUPS[0]));
 const direction=selectField(f,'方向',[['','请选择方向'],...getGroups(this.plugin.data).map(g=>[directionId(this.plugin.data,g),g])],initialDirection,'例如学术研究、语言学习。','任务方向');direction.required=true;
 const item=selectField(f,'项目／学习事项',[],chosen?.id||'','和今日列表使用同一条任务，完成后一起更新。','任务所属项目');
 const drawItems=selected=>{item.replaceChildren();for(const [value,label]of [['','暂不归入项目'],...this.plugin.data.items.filter(i=>i.direction===direction.value).map(i=>[i.id,i.name])]){const o=el(item,'option','',label);o.value=value;}item.value=selected||'';};drawItems(chosen?.id);direction.addEventListener('change',()=>drawItems(''));
 const schedule=el(f,'section','yuw-reminder-schedule');
 const toggle=(text,aria,checked)=>{const label=el(schedule,'label','yuw-toggle');const cb=input(label,'checkbox','',aria);cb.checked=checked;el(label,'span','',text);return cb;};
 const initialDate=this.task?this.task.date:(original.date===undefined?(this.itemId?'':this.view.date):original.date);
 const dated=toggle('日期','启用任务日期',!!initialDate);const label=el(schedule,'label','yuw-field-label','提醒日期');const date=input(schedule,'date',initialDate,'任务日期');date.id='yuw-field-'+(++fieldSequence);label.setAttribute('for',date.id);
 const chips=el(schedule,'div','yuw-date-chips');for(const [text,value]of [['今天',localDate()],['明天',shiftDate(localDate(),1)]])button(chips,text,()=>{dated.checked=true;date.value=value;drawSchedule();});button(chips,'不设日期',()=>{dated.checked=false;date.value='';timed.checked=false;drawSchedule();});
 const timed=toggle('时间','启用任务时间',!!original.time);const timeLabel=el(schedule,'label','yuw-field-label','提醒时间');const time=input(schedule,'time',original.time||'09:00','任务时间');time.id='yuw-field-'+(++fieldSequence);timeLabel.setAttribute('for',time.id);time.step='60';
 const hint=el(schedule,'p','yuw-field-help','只设日期为全天事项；开启时间后按所选时间提醒。使用这台电脑的本地时区。');
 const drawSchedule=()=>{date.disabled=!dated.checked;date.required=dated.checked;timed.disabled=!dated.checked;time.disabled=!dated.checked||!timed.checked;time.required=dated.checked&&timed.checked;hint.textContent=dated.checked?(timed.checked?'将在所选日期的 '+time.value+' 提醒；使用这台电脑的本地时区。':'全天事项；开启“时间”可指定几点提醒。仅有日期的事项使用同步工具设置的默认提醒时间。'):'未设日期，保存在方向和项目中，提醒事项的“今天”列表不会显示它。';};
 dated.addEventListener('change',()=>{if(dated.checked&&!date.value)date.value=this.view.date;drawSchedule();});timed.addEventListener('change',drawSchedule);time.addEventListener('change',drawSchedule);date.addEventListener('change',()=>{dated.checked=!!date.value;drawSchedule();});drawSchedule();
 const priority=selectField(f,'优先级',Object.entries(PRIORITIES),original.priority||'none','高优先级用于需要优先处理的事情。','任务优先级');
 el(f,'p','yuw-field-help','提醒事项清单：工作台。保存后由 Remindian 同步；请保持 Remindian 运行。');
 const actions=el(f,'div','yuw-actions');button(actions,'取消',()=>this.close());const save=el(actions,'button','yuw-primary',this.task?'保存更改':'添加提醒事项');save.type='submit';f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{if(!knownDirection(this.plugin.data,direction.value))throw Error('请选择所属方向');const project=this.task&&!item.value&&this.task.direction===direction.value&&!this.task.itemId?this.task.project:direction.value;const patch={title:title.value,project,itemId:item.value,date:dated.checked?date.value:'',time:dated.checked&&timed.checked?time.value:'',priority:priority.value,notes:notes.value};if(this.task)await this.plugin.updateTask(this.task,patch);else await this.plugin.addTask(patch);this.close();new Notice('已保存到知识库');await this.view.refresh();}catch(e){new Notice(e.message);save.disabled=false;}});title.focus();}
}
class DirectionModal extends Modal{
 constructor(plugin,view){super(plugin.app);Object.assign(this,{plugin,view});}
 onOpen(){const r=this.contentEl;const explain=prepareForm(r,'方向是项目的大类。例如“语言学习”可以包含“英语单词”和“延世韩国语”；具体待办放在各项目下面。');el(r,'h2','','新建方向');explain();const f=el(r,'form');const name=formField(f,'方向名称（必填）','','例如：运动健康','给一类持续关注的事情起名，例如“运动健康”。任务完成数量由所属项目自动汇总，不必重复填写。','名称');name.required=true;name.maxLength=60;const a=el(f,'div','yuw-actions');button(a,'取消',()=>this.close());const save=el(a,'button','yuw-primary','新建方向');save.type='submit';f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await this.plugin.createDirection(name.value);this.close();await this.view.refresh();}catch(e){new Notice(e.message);save.disabled=false;}});name.focus();}
}
class ItemModal extends Modal{
 constructor(plugin,view,item=null,direction=''){super(plugin.app);Object.assign(this,{plugin,view,item,direction});}
 onOpen(){const r=this.contentEl;const explain=prepareForm(r,'项目或学习事项是一件需要持续推进的事，例如“日记研究”或“延世韩国语”。这里记录做到哪里、计划何时完成；保存后可在项目卡片中添加具体任务。');el(r,'h2','',this.item?'编辑项目与进度':'新建项目／学习事项');explain();const f=el(r,'form');const examples=progressExamples(this.item?.name);const name=formField(f,'项目／学习事项名称（必填）',this.item?.name,'例如：日记研究、延世韩国语','填写具体研究项目、课程或学习内容，例如“民国女中教育论文”“延世韩国语1”，便于和其他项目区分。','名称');name.required=true;name.maxLength=60;
 const direction=selectField(f,'所属方向（必选）',[['','请选择方向'],...getGroups(this.plugin.data).map(g=>[directionId(this.plugin.data,g),g])],this.item?this.item.direction:this.direction,'选择这个项目属于哪个大类。保存后，项目及其任务会一起计入该方向的汇总。','项目所属方向');direction.required=true;
 const dates=el(f,'fieldset','yuw-plan-fields');el(dates,'legend','','项目时间（可选）');const dateGrid=el(dates,'div','yuw-plan-grid');
 const startWrap=el(dateGrid,'div'),dueWrap=el(dateGrid,'div');
 const startDate=dateField(startWrap,'开始日期',this.item?.startDate,'准备从哪一天开始推进，可留空。');const dueDate=dateField(dueWrap,'目标完成日期',this.item?.dueDate,'整个项目或这门课程计划在哪一天完成。');
 const stage=formField(f,'当前进度（可选）',this.item?.stage,examples[0],'记录已做到哪里、哪些部分仍未完成，方便下次接着做。这里由你记录，任务完成数量会自动统计。','当前进度');const next=formField(f,'下一步（可选）',this.item?.next,examples[1],'写下下一轮要完成什么，并在下方安排完成时间。保存后会显示在项目卡片和近期计划中。','下一步');const nextGrid=el(f,'div','yuw-plan-grid');const nextDateWrap=el(nextGrid,'div'),nextTimeWrap=el(nextGrid,'div');
 const nextDate=dateField(nextDateWrap,'下一步完成日期',this.item?.nextDate,'例如：这周五完成第一课。');const nextTime=formField(nextTimeWrap,'具体时间（可选）',this.item?.nextTime,'','按需要设置几点完成；留空则按全天显示。','下一步完成时间');nextTime.type='time';nextTime.step='60';
 const dateLimits=()=>{dueDate.min=startDate.value;nextDate.min=startDate.value;nextDate.max=dueDate.value;};startDate.addEventListener('change',dateLimits);dueDate.addEventListener('change',dateLimits);dateLimits();
 const link=formField(f,'资料或课程入口（可选）',this.item?.link,'[[笔记名]] 或 https://…','粘贴课程、文稿或资料网页地址；也可填写 [[英语笔记]] 这样的库内链接。保存后点击“打开资料”即可进入。没有链接可留空。','资料或课程入口');const a=el(f,'div','yuw-actions');button(a,'取消',()=>this.close());const save=el(a,'button','yuw-primary',this.item?'保存项目':'新建项目');save.type='submit';f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{const id=await this.plugin.saveItem({id:this.item?.id,name:name.value,direction:direction.value,stage:stage.value,next:next.value,link:link.value,startDate:startDate.value,dueDate:dueDate.value,nextDate:nextDate.value,nextTime:nextTime.value});this.view.projectDirection=direction.value;this.view.itemFilter=id;this.close();await this.view.refresh();}catch(e){new Notice(e.message);save.disabled=false;}});name.focus();}
}
function focusState(d){
 return d.focusV2??={logs:[],active:null,plans:{},todos:[]};
}
function focusKey(t){
 return t.id?'id:'+t.id:'legacy:'+JSON.stringify([t.project,t.explicitItemId,t.title,t.date,t.time]);
}
function focusTime(ms){
 const sec=Math.floor(ms/1000);
 return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':');
}
function period(date,range){
 const offset=(new Date(date+'T12:00:00').getDay()+6)%7;
 const a=shiftDate(date,range===7?-offset:1-range);
 return [new Date(a+'T00:00:00').getTime(),new Date(shiftDate(a,range)+'T00:00:00').getTime()];
}
function focusSummary(f,date,range){
 const [a,b]=period(date,range),groups=new Map(),lines=[];let total=0;
 for(const l of f.logs){
  const ms=Math.min(b,l.end)-Math.max(a,l.start);
  if(ms<=0)continue;
  total+=ms;groups.set(l.group,(groups.get(l.group)||0)+ms);lines.push({...l,ms});
 }
 return {total,groups,lines:lines.sort((x,y)=>y.start-x.start)};
}
function addFocus(f,l){
 if(!Number.isFinite(l.start)||!Number.isFinite(l.end)||l.end<=l.start||l.end>Date.now()+1000)throw Error('请检查起止时间');
 if(f.logs.some(x=>l.start<x.end&&x.start<l.end)||(f.active&&l.end>f.active.start))throw Error('时段重叠，未重复记录');
 f.logs.push(l);
}
function startFocus(f,record){
 if(f.active)throw Error('请先结束正在进行的计时');
 f.active={...record,id:newId('log'),start:Date.now(),source:'工作台'};
}
function stopFocus(f,id){
 if(!f.active||f.active.id!==id)throw Error('计时已变化');
 const l={...f.active,end:Date.now()};f.active=null;addFocus(f,l);return l;
}
function updateSnapshot(f,source){
 const lines=source.trim().split(/\r?\n/),found=new Set();
 const rows=lines.map(line=>{
  const m=line.trim().match(/^[-*]?\s*\[([ xX])\]\s+(.+)$/);
  if(!m||found.has(m[2]))throw Error('请按示例填写，重名任务需区分');
  found.add(m[2]);const old=f.todos.find(t=>t.title===m[2]);
  return {id:old?.id||newId('ti'),title:m[2],done:m[1]!==' '};
 });
 f.todos=rows;f.snapshot=localDate()+' · 手动更新';
}
function focusTask(t){return {key:focusKey(t),title:t.title,group:t.itemName||t.category||'其他'};}
function focusRun(plugin,fn){return plugin.writeData(d=>fn(focusState(d))).catch(e=>new Notice(e.message));}
function focusTools(view,parent,t){
 const f=focusState(view.plugin.data),rec=focusTask(t);
 const actual=f.logs.filter(x=>x.key===rec.key).reduce((n,x)=>n+x.end-x.start,0);
 const plan=f.plans[rec.key]||0;
 const bar=el(parent,'div','yu2-line');
 if(plan||actual)el(bar,'small','', (plan?'计划 '+plan+' 分 · ':'')+'实际 '+focusTime(actual)+(plan?' · 偏差 '+Math.round(actual/60000-plan)+' 分':''));
 if(!t.done&&!f.active)button(bar,'▷ 计时',()=>focusRun(view.plugin,x=>startFocus(x,rec)),'yuw-edit');
 if(f.active?.key===rec.key)button(bar,'结束计时',()=>finishFocus(view.plugin,f.active),'yuw-edit');
 button(bar,'时长与补记',()=>new FocusEditor(view.plugin,rec,view.date).open(),'yuw-edit');
}
async function recordKorean(plugin,log){
 if(!log.habit)return;
 const d=localDate(new Date(log.start));
 try{
  const file=plugin.app.vault.getAbstractFileByPath(KO_PATH);
  if(!file)throw Error('找不到韩语计划');
  await plugin.app.vault.process(file,text=>koToggle(text,d,log.habit,true));
 }catch(e){new Notice('日志已保存，韩语打卡失败：'+e.message)}
}
async function finishFocus(plugin,active){
 try{
  const log=await plugin.writeData(d=>stopFocus(focusState(d),active.id));await recordKorean(plugin,log);
  new Notice('已保存计时，待办状态保持不变');
 }catch(e){new Notice(e.message)}
}
class FocusEditor extends Modal{
 constructor(plugin,record,date){super(plugin.app);Object.assign(this,{plugin,record,date});}
 onOpen(){
  const r=this.contentEl,rec=this.record,f=focusState(this.plugin.data);
  el(r,'h3','',rec.title);
  const n=formField(r,'计划分钟数',String(f.plans[rec.key]||''),'例如 40','清空可取消计划时长','计划分钟数');
  n.type='number';n.min='1';n.max='10080';
  button(r,'保存计划',async()=>{
   const v=Number(n.value);if(n.validity.badInput||!Number.isInteger(v)||v<0||v>10080)return new Notice('请填写有效分钟数');
   try{await this.plugin.writeData(d=>{focusState(d).plans[rec.key]=v});this.close()}catch(e){new Notice(e.message)}
  },'yuw-primary');
  el(r,'h3','','补记已结束的时段');
  const fields=['开始','结束'].map(label=>{el(r,'p','',label);const i=el(r,'input');i.type='datetime-local';i.value=this.date+'T'+new Date().toTimeString().slice(0,5);return i});
  const src=select(r,[['手动','手动补记'],['TiTi 手录','TiTi 日志手动录入']],'手动');
  button(r,'保存日志',async()=>{
   try{const log={...rec,id:newId('log'),start:Date.parse(fields[0].value),end:Date.parse(fields[1].value),source:src.value};await this.plugin.writeData(d=>addFocus(focusState(d),log));await recordKorean(this.plugin,log);this.close()}catch(e){new Notice(e.message)}
  },'yuw-primary');
 }
}
class SnapshotEditor extends Modal{
 constructor(p){super(p.app);this.p=p}
 onOpen(){
  const r=this.contentEl,f=focusState(this.p.data);
  el(r,'h3','','更新 TiTi 待办快照');
  el(r,'p','','每行一项，[ ] 待办，[x] 完成。保存将替换本地快照，不修改 TiTi、苹果提醒事项或历史日志。');
  const area=el(r,'textarea');area.rows=10;area.style.width='100%';area.value=f.todos.map(t=>'['+(t.done?'x':' ')+'] '+t.title).join('\n');
  button(r,'保存本地快照',async()=>{try{await this.p.writeData(d=>updateSnapshot(focusState(d),area.value));this.close()}catch(e){new Notice(e.message)}},'yuw-primary');
 }
}
function focusDashboard(view,parent,tasks){
 const f=focusState(view.plugin.data),box=el(parent,'section','yuw-card yu2');
 const h=el(box,'div','yuw-section-head');el(h,'h2','','专注与日志');
 button(h,'自由计时',()=>new FreeFocus(view).open(),'yuw-edit');
 if(f.active){
  const a=f.active,b=el(box,'div','yu2-line');el(b,'strong','',a.title);
  const clock=el(b,'strong','yu2-clock');view.tickFocus=()=>clock.textContent=focusTime(Math.max(0,Date.now()-a.start));view.tickFocus();
  button(b,'结束并保存',()=>finishFocus(view.plugin,a),'yuw-primary');
 }else view.tickFocus=null;
 const controls=el(box,'div','yu2-line'),body=el(box,'div');
 const day=el(controls,'input');day.type='date';day.value=view.logDay||view.date;
 const mode=select(controls,[[1,'当日'],[7,'所在周'],[30,'近 30 天'],[90,'近 90 天']],String(view.logRange||1));
 function draw(){
  if(!day.value||!dateOK(day.value))return;
  view.logRange=Number(mode.value);view.logDay=day.value;
  const a=focusSummary(f,day.value,view.logRange);
  body.replaceChildren();el(body,'h3','yu2-clock',focusTime(a.total)+' · '+a.lines.length+' 段');
  for(const [group,ms] of [...a.groups].sort((a,b)=>b[1]-a[1])){
   const r=el(body,'div','yu2-line');el(r,'span','',group);const meter=el(r,'progress');meter.max=a.total;meter.value=ms;el(r,'small','',focusTime(ms));
  }
  if(!a.lines.length)el(body,'p','yuw-small','暂无已结束的计时。可从待办开始，或用「自由计时」补记。');
  const fmt=ms=>localDate(new Date(ms)).slice(5)+' '+new Date(ms).toTimeString().slice(0,5);
  for(const l of a.lines){
   const r=el(body,'div','yu2-log');el(r,'strong','',l.title+' · '+focusTime(l.ms));
   el(r,'div','yuw-small',fmt(l.start)+' — '+fmt(l.end)+' · '+l.group+' · '+l.source);
  }
 }
 mode.onchange=day.onchange=draw;button(controls,'今日日志',()=>{day.value=localDate();mode.value='1';draw()},'yuw-edit');draw();
 const snap=el(box,'details','yuw-history');snap.open=!!view.showTi;snap.ontoggle=()=>{if(snap.isConnected)view.showTi=snap.open};
 el(snap,'summary','', 'TiTi 待办 · '+f.todos.filter(x=>!x.done).length+' 项未完成 · 本地快照');
 el(snap,'p','yuw-small',(f.snapshot||'尚未读取')+'。未实时连接，以下计时保存在工作台。');
 button(snap,'更新快照',()=>new SnapshotEditor(view.plugin).open(),'yuw-edit');
 for(const t of f.todos){
  const line=el(snap,'div','yu2-log');el(line,'span','',(t.done?'✓ ':'○ ')+t.title);
  focusTools(view,line,{...t,itemName:'TiTi'});
 }
}
class FreeFocus extends Modal{
 constructor(view){super(view.app);this.view=view}
 onOpen(){
  const r=this.contentEl,p=this.view.plugin;
  el(r,'h3','','自由计时与补记');
  const g=select(r,[['其他','其他'],...p.data.items.map(i=>[i.name,i.name])],'其他');
  const n=formField(r,'内容','','如 阅读日记','未填时使用项目名','计时内容');
  const habit=select(r,[['','不联动打卡'],...koHabits.map(x=>[x,'结束时打卡 · '+x])],'');
  const sync=()=>{habit.hidden=g.value!=='韩语';if(habit.hidden)habit.value=''};g.onchange=sync;sync();
  const rec=()=>({habit:habit.value,key:'free:'+JSON.stringify([g.value,n.value.trim()]),title:n.value.trim()||habit.value||g.value,group:g.value});
  if(!focusState(p.data).active)button(r,'开始计时',async()=>{try{await p.writeData(d=>startFocus(focusState(d),rec()));this.close()}catch(e){new Notice(e.message)}},'yuw-primary');
  button(r,'补记时段',()=>{this.close();new FocusEditor(p,rec(),this.view.date).open()},'yuw-edit');
 }
}

class WorkbenchView extends ItemView{
 constructor(leaf,plugin){super(leaf);this.plugin=plugin;this.date=localDate();this.filter='';this.showOverdue=false;this.projectDirection='';this.itemFilter='';this.queue=Promise.resolve();}
 async updateSyncStatus(){const label=this.syncLabel;if(label?.isConnected)label.textContent=await this.plugin.syncStatus();}
 getViewType(){return VIEW;}getDisplayText(){return '我的工作台';}getIcon(){return 'panels-top-left';}async onOpen(){await this.refresh();}
 refresh(){this.queue=this.queue.catch(()=>{}).then(()=>this.render()).catch(e=>new Notice('工作台：'+e.message));return this.queue;}
 taskRow(parent,task){const row=el(parent,'div','yuw-task'+(task.done?' is-done':''));row.setAttribute('data-task-id',task.id||'line-'+task.line);const cb=input(row,'checkbox','','完成任务：'+task.title);cb.checked=task.done;cb.addEventListener('change',async()=>{cb.disabled=true;try{await this.plugin.updateTask(task,{done:cb.checked});}catch(e){cb.checked=task.done;new Notice(e.message);}finally{cb.disabled=false;}});const desc=el(row,'div','yuw-task-desc');el(desc,'span','yuw-task-title',task.title);el(desc,'div','yuw-task-meta',[task.category,task.itemName||(task.missingItem?'所属项目缺失':'未归入项目'),task.date?(task.date+(task.time?' '+task.time:' · 全天')):'未设日期',task.priority!=='none'?'优先级：'+PRIORITIES[task.priority]:''].filter(Boolean).join(' · '));if(task.notes)el(desc,'p','yuw-task-note-preview',task.notes);focusTools(this,desc,task);button(row,'编辑',()=>new TaskModal(this.plugin,this,task).open(),'yuw-edit');}
 async render(){const tasks=await this.plugin.readTasks();const groups=getGroups(this.plugin.data);if(!this.containerEl.isConnected)return;const c=this.contentEl;c.replaceChildren();c.classList.add('yuw-root');const layout=el(c,'div','yuw-layout');const side=el(layout,'aside','yuw-sidebar');el(side,'h2','','我的工作台');
 for(const [label,id]of [['今日任务','tasks'],['各方向推进','directions'],['项目与学习进度','study']])button(side,label,()=>{if(id==='tasks'){this.date=localDate();this.filter='';this.refresh();}else main.querySelector('#yuw-'+id).scrollIntoView({behavior:'smooth',block:'start'});});
 el(side,'div','yuw-side-bottom');button(side,'知识库',()=>this.app.workspace.openLinkText('首页','',true));button(side,'任务原文',()=>this.app.workspace.openLinkText(TASK_PATH,'',true));
 const main=el(layout,'main','yuw-main');const header=el(main,'header','yuw-header');const heading=el(header,'div');el(heading,'h1','','我的工作台');el(heading,'p','yuw-muted',new Date(this.date+'T12:00:00').toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'}));button(header,'＋ 添加任务',()=>new TaskModal(this.plugin,this).open(),'yuw-primary');
 const sync=el(main,'div','yuw-sync-status');this.syncLabel=el(sync,'span','',await this.plugin.syncStatus());button(sync,'检查同步',()=>this.updateSyncStatus(),'yuw-edit');button(sync,'打开 Remindian',()=>this.plugin.openSyncApp(),'yuw-edit');const autoLabel=el(sync,'label','yuw-sync-auto');const auto=input(autoLabel,'checkbox','','保存任务时后台启动同步工具');auto.checked=this.plugin.data.autoLaunchRemindian!==false;el(autoLabel,'span','','保存任务时后台启动同步工具');auto.addEventListener('change',()=>this.plugin.writeData(next=>{next.autoLaunchRemindian=auto.checked;}));
 const selected=tasks.filter(t=>(!this.filter||t.category===this.filter));const dated=selected.filter(t=>t.date===this.date),done=dated.filter(t=>t.done).length;const metrics=el(main,'div','yuw-metrics');for(const [label,n]of [['当日任务',dated.length],['已经完成',done],['待完成',dated.length-done]]){const x=el(metrics,'div','yuw-metric');el(x,'span','yuw-muted',label);el(x,'strong','',String(n));}
 focusDashboard(this,main,tasks);
 const card=el(main,'section','yuw-card');card.id='yuw-tasks';const head=el(card,'div','yuw-section-head');el(head,'h2','',this.date===localDate()?'今日任务':'当日任务');const controls=el(head,'div','yuw-date-controls');button(controls,'‹',()=>{this.date=shiftDate(this.date,-1);this.refresh();}).setAttribute('aria-label','前一天');const date=input(controls,'date',this.date,'选择任务日期');date.addEventListener('change',()=>{if(date.value&&dateOK(date.value)){this.date=date.value;this.refresh();}});button(controls,'›',()=>{this.date=shiftDate(this.date,1);this.refresh();}).setAttribute('aria-label','后一天');button(controls,'今天',()=>{this.date=localDate();this.refresh();},'yuw-edit');
 const week=el(card,'div','yuw-week');const offset=(new Date(this.date+'T12:00:00').getDay()+6)%7;for(let i=0;i<7;i++){const d=shiftDate(this.date,i-offset);const b=button(week,'',()=>{this.date=d;this.refresh();},d===this.date?'selected':'');b.setAttribute('aria-label',d);el(b,'small','','一二三四五六日'[i]);el(b,'strong','',String(Number(d.slice(-2))));el(b,'span','yuw-week-dot',selected.some(t=>t.date===d&&!t.done)?'•':'·');}
 const filters=el(card,'div','yuw-filters');for(const g of ['',...groups])button(filters,g||'全部',()=>{this.filter=g;this.refresh();},this.filter===g?'is-active':'');
 const quick=el(card,'form','yuw-quick');const text=input(quick,'text','','快速添加任务');text.required=true;text.placeholder='添加具体任务…';const group=select(quick,groups.map(g=>[directionId(this.plugin.data,g),g]),directionId(this.plugin.data,this.filter||GROUPS[0]));group.setAttribute('aria-label','快速任务方向');
 const project=select(quick,[],'');project.setAttribute('aria-label','快速任务所属项目');const drawQuickProjects=()=>{project.replaceChildren();for(const [value,label]of [['','暂不归入项目'],...this.plugin.data.items.filter(i=>i.direction===group.value).map(i=>[i.id,i.name])]){const option=el(project,'option','',label);option.value=value;}project.value='';};drawQuickProjects();group.addEventListener('change',drawQuickProjects);
 const quickTimeLabel=el(quick,'label','yuw-quick-time');el(quickTimeLabel,'span','','时间（可选）');const quickTime=input(quickTimeLabel,'time','','快速任务时间');quickTime.step='60';quickTime.title='可选：指定当天几点提醒';button(quick,'详情',()=>new TaskModal(this.plugin,this,null,project.value,group.value,{title:text.value,date:this.date,time:quickTime.value,itemId:project.value,direction:group.value}).open(),'yuw-edit');
 const add=el(quick,'button','','＋');add.type='submit';add.setAttribute('aria-label','保存快速任务');quick.addEventListener('submit',async e=>{e.preventDefault();add.disabled=true;try{await this.plugin.addTask({title:text.value,project:group.value,itemId:project.value,date:this.date,time:quickTime.value});new Notice('已保存到知识库');await this.refresh();}catch(e){new Notice(e.message);add.disabled=false;}});
 const late=selected.filter(t=>!t.done&&t.date&&t.date<this.date);const l=el(card,'label','yuw-overdue');const cb=input(l,'checkbox','','显示此前未完成');cb.checked=this.showOverdue;el(l,'span','',`此前未完成 ${late.length}`);cb.addEventListener('change',()=>{this.showOverdue=cb.checked;this.refresh();});const visible=selected.filter(t=>t.date===this.date||(this.showOverdue&&!t.done&&t.date&&t.date<this.date)).sort((a,b)=>Number(a.done)-Number(b.done)||a.date.localeCompare(b.date)||(a.time||'99:99').localeCompare(b.time||'99:99'));if(!visible.length)el(card,'div','yuw-empty','暂无任务');for(const t of visible)this.taskRow(card,t);

 const plans=el(main,'section','yuw-card yuw-plans');const ph=el(plans,'div','yuw-section-head');el(ph,'h2','','近期计划');el(plans,'p','yuw-small','显示已过期及未来7天的项目目标和下一步安排。');
 const entries=plannedEntries(this.plugin.data.items).filter(e=>e.date<=shiftDate(localDate(),7));
 if(!entries.length)el(plans,'p','yuw-small','暂无近期计划。在“编辑项目与进度”中设置目标完成日期或下一步完成日期。');
 for(const entry of entries){const plan=el(plans,'div','yuw-plan-row');const detail=el(plan,'div');el(detail,'div','yuw-plan-title',entry.item.name+' · '+entry.kind+'：'+entry.title);renderDeadline(detail,'计划完成',entry.date,entry.time);button(plan,'查看项目',async()=>{this.projectDirection=entry.item.direction;this.itemFilter=entry.item.id;await this.refresh();this.contentEl.querySelector('#yuw-study')?.scrollIntoView({behavior:'smooth',block:'start'});},'yuw-edit');}
 const directions=el(main,'section','yuw-projects');directions.id='yuw-directions';const dh=el(directions,'div','yuw-section-head');el(dh,'h2','','各方向推进');button(dh,'＋ 新建方向',()=>new DirectionModal(this.plugin,this).open(),'yuw-edit');const grid=el(directions,'div','yuw-project-grid');
 for(const g of groups){const direction=directionId(this.plugin.data,g);const summary=summaryFor(tasks,this.plugin.data.items,direction);const p=el(grid,'article','yuw-card yuw-direction');const h=el(p,'div','yuw-section-head');el(h,'h3','',g);button(h,'＋ 项目',()=>new ItemModal(this.plugin,this,null,direction).open(),'yuw-edit');
 el(p,'p','yuw-direction-counts',`${summary.items.length} 个项目 · ${summary.pending} 项待办 · 已完成 ${summary.done} / ${summary.total}`);const track=el(p,'progress');track.max=Math.max(1,summary.total);track.value=summary.done;track.setAttribute('aria-label',g+'任务完成情况');
 const links=el(p,'div','yuw-item-links');for(const item of summary.items){const b=button(links,'',async()=>{this.projectDirection=direction;this.itemFilter=item.id;await this.refresh();this.contentEl.querySelector('#yuw-study')?.scrollIntoView({behavior:'smooth',block:'start'});},'yuw-item-link');el(b,'span','',item.name);el(b,'small','',[item.stage||'未记录进度',item.nextDate?'下一步 '+item.nextDate:item.dueDate?'目标 '+item.dueDate:''].filter(Boolean).join(' · '));}
 if(!summary.items.length)el(p,'p','yuw-small','暂无项目');
 if(summary.unassigned.length){const loose=el(p,'details','yuw-history');el(loose,'summary','',`未归入项目 ${summary.unassigned.length} 项`);for(const task of summary.unassigned)this.taskRow(loose,task);}
 }
 const study=el(main,'section','yuw-projects');study.id='yuw-study';const sh=el(study,'div','yuw-section-head');el(sh,'h2','','项目与学习进度');button(sh,'＋ 新建项目／学习事项',()=>new ItemModal(this.plugin,this).open(),'yuw-edit');
 const projectFilters=el(study,'div','yuw-filters');const selectDirection=select(projectFilters,[['','全部方向'],...groups.map(g=>[directionId(this.plugin.data,g),g]),['__unclassified','待选择方向']],this.projectDirection);selectDirection.setAttribute('aria-label','筛选项目方向');selectDirection.addEventListener('change',()=>{this.projectDirection=selectDirection.value;this.itemFilter='';this.refresh();});
 if(this.itemFilter)button(projectFilters,'显示全部项目',()=>{this.itemFilter='';this.projectDirection='';this.refresh();},'yuw-edit');
 const rows=el(study,'div','yuw-project-grid');const visibleItems=this.plugin.data.items.filter(i=>(!this.projectDirection||(this.projectDirection==='__unclassified'?!i.direction:i.direction===this.projectDirection))&&(!this.itemFilter||i.id===this.itemFilter));
 if(!visibleItems.length)el(rows,'div','yuw-empty','暂无项目');
 for(const item of visibleItems){const row=el(rows,'article','yuw-card yuw-project');row.setAttribute('data-item-id',item.id);const h=el(row,'div','yuw-section-head');el(h,'h3','',item.name);const actions=el(h,'div','yuw-project-actions');button(actions,'编辑项目与进度',()=>new ItemModal(this.plugin,this,item).open(),'yuw-edit');button(actions,item.direction?'＋ 任务':'选择所属方向',()=>item.direction?new TaskModal(this.plugin,this,null,item.id).open():new ItemModal(this.plugin,this,item).open(),'yuw-edit');
 el(row,'p','yuw-project-direction',directionName(this.plugin.data,item.direction));if(item.startDate)el(row,'p','yuw-small','开始：'+item.startDate);if(item.dueDate)renderDeadline(row,'项目目标',item.dueDate);
 el(row,'p','yuw-stage',item.stage||(item.id==='study-1'?'延世韩国语 · 晚间学习':'未记录进度'));if(item.id==='study-1'){
 const region=el(row,'div');region.style.minWidth='0';
 this.reloadKorean=async()=>{
  const panel=document.createElement('div');this.lastKoPanel=panel;
  try{await inlineStudy(this,panel)}catch(e){el(panel,'p','','计划读取失败：'+e.message)}
  if(this.lastKoPanel===panel)region.replaceChildren(panel);
 };await this.reloadKorean();
}if(item.next){el(row,'p','yuw-next','下一步：'+item.next);if(item.nextDate)renderDeadline(row,'下一步完成',item.nextDate,item.nextTime);if(item.direction)button(row,'安排为任务',()=>new TaskModal(this.plugin,this,null,item.id,item.direction,{title:item.next,date:item.nextDate||'',time:item.nextTime||''}).open(),'yuw-edit');}if(item.link&&item.link!=='[[韩语学习计划]]')button(row,'打开资料 ↗',()=>openLink(this.app,item.link),'yuw-link');
 const itemTasks=tasks.filter(t=>t.itemId===item.id),completed=itemTasks.filter(t=>t.done);el(row,'div','yuw-small',`任务完成 ${completed.length} / ${itemTasks.length}`);const track=el(row,'progress');track.max=Math.max(1,itemTasks.length);track.value=completed.length;track.setAttribute('aria-label',item.name+'任务完成情况');
 const list=el(row,'div','yuw-project-tasks');const pending=itemTasks.filter(t=>!t.done).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));if(!pending.length)el(list,'p','yuw-project-empty','暂无待办');for(const task of pending)this.taskRow(list,task);
 if(completed.length){const history=el(row,'details','yuw-history');el(history,'summary','',`已完成 ${completed.length}`);for(const task of completed)this.taskRow(history,task);}
 }

 }
}
class YuWorkbench extends Plugin{
 async onload(){
  const saved=await this.loadData();const v=this.app.vault;const note=v.getAbstractFileByPath(BASE+'方向与进度.md'),taskFile=v.getAbstractFileByPath(TASK_PATH);
  this.data=migrateData(saved,note?await v.read(note):'',taskFile?await v.read(taskFile):'');
  if(saved?.schemaVersion!==3)await this.saveData(this.data);
  this.registerInterval(window.setInterval(()=>{for(const leaf of this.app.workspace.getLeavesOfType(VIEW))leaf.view.tickFocus?.()},1000));
  this.registerView(VIEW,leaf=>new WorkbenchView(leaf,this));this.addRibbonIcon('panels-top-left','打开我的工作台',()=>this.open());this.addCommand({id:'open',name:'打开我的工作台',callback:()=>this.open()});this.registerObsidianProtocolHandler('yu-workbench',()=>this.open());
  for(const name of ['modify','create','delete'])this.registerEvent(v.on(name,f=>{if(f.path===TASK_PATH)this.refreshViews();else if(f.path===KO_PATH){for(const leaf of this.app.workspace.getLeavesOfType(VIEW))leaf.view.reloadKorean?.();}}));this.app.workspace.onLayoutReady(()=>{if(!this.stopped)this.open().catch(e=>new Notice(e.message));});this.lastToday=localDate();this.registerInterval(window.setInterval(()=>{const today=localDate();if(today!==this.lastToday){for(const l of this.app.workspace.getLeavesOfType(VIEW))if(l.view.date===this.lastToday)l.view.date=today;this.lastToday=today;this.refreshViews();}else for(const leaf of this.app.workspace.getLeavesOfType(VIEW))leaf.view.updateSyncStatus?.();},60000));
 }
 onunload(){this.stopped=true;}
 async syncStatus(){
  try{const fs=require('fs'),path=require('path'),os=require('os');const base=path.join(os.homedir(),'Library/Containers/com.remindian.app/Data/Library/Application Support/Remindian');const config=JSON.parse(await fs.promises.readFile(path.join(base,'config.json'),'utf8'));const log=JSON.parse(await fs.promises.readFile(path.join(base,'sync_log.json'),'utf8'));const latest=log.entries?.[0];if(this.syncLaunchError){if(Number.isFinite(latest?.timestamp)&&(latest.timestamp+978307200)*1000>(this.syncLaunchErrorAt||0))this.syncLaunchError='';else return '任务已保存，提醒事项未更新：'+this.syncLaunchError;}const file=this.app.vault.getAbstractFileByPath(TASK_PATH);return syncMessage(config,log.entries?.[0],file?.stat?.mtime||0,this.app.vault.adapter?.getBasePath?.());}catch{return this.syncLaunchError?'任务已保存，提醒事项未更新：'+this.syncLaunchError:'提醒事项：暂时无法读取同步记录，请在 Remindian 中检查。';}
 }
 async requestReminderSync(){
  if(this.data?.autoLaunchRemindian===false||this.stopped)return 'disabled';
  if(this.syncWake)return this.syncWake;
  if(this.lastSyncWake&&Date.now()-this.lastSyncWake<5000)return 'cooldown';
  this.lastSyncWake=Date.now();this.syncLaunchError='';
  this.syncWake=(async()=>{try{
   const os=require('os'),fs=require('fs'),path=require('path'),execFile=require('child_process').execFile;const base=path.join(os.homedir(),'Library/Containers/com.remindian.app/Data/Library/Application Support/Remindian');
   const runtime=this.syncRuntime||{platform:os.platform(),readJSON:async name=>JSON.parse(await fs.promises.readFile(path.join(base,name),'utf8')),run:(file,args)=>new Promise((resolve,reject)=>execFile(file,args,{timeout:4000,maxBuffer:65536},(error,stdout)=>error?reject(error):resolve(stdout)))};
   const result=await wakeRemindian(runtime,this.app.vault.adapter?.getBasePath?.());if(result==='started')new Notice('已在后台启动同步工具，等待提醒事项更新');return result;
  }catch(e){this.syncLaunchError=e.message;this.syncLaunchErrorAt=Date.now();new Notice('任务已保存，但提醒事项同步未启动：'+e.message);return 'failed';}})();
  try{return await this.syncWake;}finally{this.syncWake=null;for(const leaf of this.app.workspace.getLeavesOfType(VIEW))leaf.view.updateSyncStatus?.();}
 }
 async openSyncApp(){try{const electron=require('electron');const shell=electron.shell||electron.remote?.shell;if(!shell)throw Error('无法打开应用');const error=await shell.openPath('/Applications/Remindian.app');if(error)throw Error(error);new Notice('已打开 Remindian；如未自动同步，请点窗口右上角 Sync Now。');}catch{new Notice('请打开“应用程序”中的 Remindian，点击右上角 Sync Now。');}}
 async ensureFile(){const v=this.app.vault;let f=v.getAbstractFileByPath(TASK_PATH);if(f)return f;let p='';for(const part of BASE.slice(0,-1).split('/')){p=p?p+'/'+part:part;if(!v.getAbstractFileByPath(p))await v.createFolder(p);}return v.create(TASK_PATH,'---\ntype: "项目"\ntags:\n  - stage/整理\n  - type/项目\n  - field/数字人文\n---\n# 待办收件箱\n\n## 工作台任务\n');}
 async readTasks(){const f=this.app.vault.getAbstractFileByPath(TASK_PATH);return f?resolveTasks(await this.app.vault.read(f),this.data||{directions:[],items:[]}):[];}
 async addTask(p){const project=this.projectForCategory(p.project);const line=makeTask(p.title,project,p.date,newId('task'),this.data?.directions||[],p.itemId||'',this.data?.items||[],p);this.writes=(this.writes||Promise.resolve()).catch(()=>{}).then(async()=>{const f=await this.ensureFile();await this.app.vault.process(f,text=>text.replace(/\s*$/,'')+(text.includes('## 工作台任务')?'\n':'\n\n## 工作台任务\n')+line+'\n');this.refreshViews();this.requestReminderSync();});return this.writes;}
 async deleteTask(task){
  const f=this.app.vault.getAbstractFileByPath(TASK_PATH);
  if(!f)throw Error('找不到待办收件箱');
  await this.app.vault.process(f,text=>removeTask(text,task));
  this.refreshViews();this.requestReminderSync();
 }
 async updateTask(task,patch){const f=this.app.vault.getAbstractFileByPath(TASK_PATH);if(!f)throw Error('找不到任务源文件');await this.app.vault.process(f,text=>changeTask(text,task,patch,this.data?.directions||[],this.data?.items||[]));this.refreshViews();this.requestReminderSync();}
 projectForCategory(name){return directionId(this.data,name);}
 writeData(mutator){this.preferenceWrites=(this.preferenceWrites||Promise.resolve()).catch(()=>{}).then(async()=>{const next=JSON.parse(JSON.stringify(this.data));const result=mutator(next);await this.saveData(next);this.data=next;this.refreshViews();return result;});return this.preferenceWrites;}
 async createDirection(value){const name=itemName(value);return this.writeData(next=>{if(getGroups(next).some(n=>sameName(n,name)))throw Error('已有同名方向');const id=newId('自定义');next.directions.push({id,name});return id;});}
 async saveItem(record){const name=itemName(record.name);const link=(record.link||'').trim();if(!linkOK(link))throw Error('请填写有效资料入口');return this.writeData(next=>{
  if(!knownDirection(next,record.direction))throw Error('请选择所属方向');
  const index=record.id?next.items.findIndex(i=>i.id===record.id):-1;if(record.id&&index<0)throw Error('项目已变更，请刷新后再编辑');
  if(next.items.some(i=>i.id!==record.id&&i.direction===record.direction&&sameName(i.name,name)))throw Error('这个方向下已有同名项目');
  const item={...(index>=0?next.items[index]:{}),id:record.id||newId('project'),name,direction:record.direction,stage:clean(record.stage),next:clean(record.next),link,...itemSchedule({...((index>=0)?next.items[index]:{}),...record})};
  if(index>=0)next.items[index]=item;else next.items.push(item);return item.id;
 });}
 refreshViews(){for(const l of this.app.workspace.getLeavesOfType(VIEW))l.view.refresh();}
 async open(){if(this.opening)return this.opening;this.opening=(async()=>{let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];if(!leaf){leaf=this.app.workspace.getLeaf('tab');await leaf.setViewState({type:VIEW,active:true});}await this.app.workspace.revealLeaf(leaf);})();try{return await this.opening;}finally{this.opening=null;}}
}
module.exports=YuWorkbench;module.exports.core={focusDashboard,focusState,focusKey,focusSummary,addFocus,startFocus,stopFocus,updateSnapshot,period,koToggle,focusTime,removeTask,parseTasks,makeTask,changeTask,localDate,shiftDate,dateOK,groupOf,importProgress,getGroups,getStudies,itemName,GROUPS,STUDIES,migrateData,resolveTasks,summaryFor,directionId,directionName,timeOK,syncMessage,validateSyncConfig,wakeRemindian,itemSchedule,deadlineLabel,plannedEntries};
