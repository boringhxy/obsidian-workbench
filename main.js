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
 const automatic=view.plugin?.ti?.habits||new Set();
 const studied=(v,d)=>d<=today&&(koHabits.some(n=>automatic.has(d+'|'+n))||!!v&&!['休','—','·'].includes(v));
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
   if(automatic.has(d+'|'+name)&&!cb.checked){cb.checked=true;cb.disabled=true;wrap.title='来自 TiTi 计时 · 只读';return}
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
 if(!file)throw Error('未找到学习记录');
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
 const drawItems=selected=>{item.replaceChildren();for(const [value,label]of [['','暂不归入项目'],...this.plugin.data.items.filter(i=>i.direction===direction.value&&(!i.cStatus||i.id===selected)).map(i=>[i.id,i.name])]){const o=el(item,'option','',label);o.value=value;}item.value=selected||'';};drawItems(chosen?.id);direction.addEventListener('change',()=>drawItems(''));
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
 const typeC=selectField(f,'项目类型',cKinds.map(t=>[t,t]),this.item?cType(this.item):this.view.desk?.page===3?'学习项目':'普通项目','科研项目会在项目内显示文献、史料、写作及研究日志。','项目类型');
 const dates=el(f,'fieldset','yuw-plan-fields');el(dates,'legend','','项目时间（可选）');const dateGrid=el(dates,'div','yuw-plan-grid');
 const startWrap=el(dateGrid,'div'),dueWrap=el(dateGrid,'div');
 const startDate=dateField(startWrap,'开始日期',this.item?.startDate,'准备从哪一天开始推进，可留空。');const dueDate=dateField(dueWrap,'目标完成日期',this.item?.dueDate,'整个项目或这门课程计划在哪一天完成。');
 const stage=formField(f,'当前进度（可选）',this.item?.stage,examples[0],'记录已做到哪里、哪些部分仍未完成，方便下次接着做。这里由你记录，任务完成数量会自动统计。','当前进度');const next=formField(f,'下一步（可选）',this.item?.next,examples[1],'写下下一轮要完成什么，并在下方安排完成时间。保存后会显示在项目卡片和近期计划中。','下一步');const nextGrid=el(f,'div','yuw-plan-grid');const nextDateWrap=el(nextGrid,'div'),nextTimeWrap=el(nextGrid,'div');
 const nextDate=dateField(nextDateWrap,'下一步完成日期',this.item?.nextDate,'例如：这周五完成第一课。');const nextTime=formField(nextTimeWrap,'具体时间（可选）',this.item?.nextTime,'','按需要设置几点完成；留空则按全天显示。','下一步完成时间');nextTime.type='time';nextTime.step='60';
 const dateLimits=()=>{dueDate.min=startDate.value;nextDate.min=startDate.value;nextDate.max=dueDate.value;};startDate.addEventListener('change',dateLimits);dueDate.addEventListener('change',dateLimits);dateLimits();
 const link=formField(f,'资料或课程入口（可选）',this.item?.link,'[[笔记名]] 或 https://…','粘贴课程、文稿或资料网页地址；也可填写 [[英语笔记]] 这样的库内链接。保存后点击“打开资料”即可进入。没有链接可留空。','资料或课程入口');const a=el(f,'div','yuw-actions');button(a,'取消',()=>this.close());const save=el(a,'button','yuw-primary',this.item?'保存项目':'新建项目');save.type='submit';f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{const id=await this.plugin.saveItem({cType:typeC.value,id:this.item?.id,name:name.value,direction:direction.value,stage:stage.value,next:next.value,link:link.value,startDate:startDate.value,dueDate:dueDate.value,nextDate:nextDate.value,nextTime:nextTime.value});this.view.projectDirection=direction.value;this.view.itemFilter=id;this.close();await this.view.refresh();}catch(e){new Notice(e.message);save.disabled=false;}});name.focus();}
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

function tiNames(snapshot){return [...new Set([snapshot.data[4].recordTask,...snapshot.data[1].map(t=>t.taskName)].filter(Boolean))]}
function clockConfirmed(before,after,name,stop){
 if(!stop)return !!after.active&&after.active.name===name&&Number.isFinite(after.active.start)&&!before.active;
 return !after.active&&after.logs.some(l=>!l.issue&&l.group===name&&Math.abs(l.start-before.active.start)<1500&&l.end>l.start&&!before.logs.some(b=>b.group===name&&b.start===l.start&&b.end===l.end));
}
async function clockBridge(p,req){
 const path=require('path'),base=p.app.vault.adapter.getBasePath();
 const file=path.join(base,p.manifest.dir||p.app.vault.configDir+'/plugins/yu-workbench','TiTiClock');
 const code=await new Promise((resolve,reject)=>{
  const proc=require('child_process').execFile(file,[],{timeout:14000},(err,out)=>{
   if(err&&['ENOENT','EACCES','ENOEXEC'].includes(err.code))return resolve('missing-helper');
   if(err)return reject(Error('TiTi 控制未确认，请检查秒表状态。不会重复发送。'));
   resolve(out.trim());
  });
  proc.stdin?.on('error',()=>{});proc.stdin?.end(JSON.stringify(req));
 });
 if(['missing-helper','untrusted'].includes(code))return tiBridge(req);
 return code;
}
async function commandClock(p,name,expected=null){
 const tell=msg=>{p.tiResult=msg;new Notice(msg,6500);for(const leaf of p.app.workspace.getLeavesOfType(VIEW))leaf.view.redrawTi?.()};
 if(p.tiBusy)return new Notice('TiTi 正在处理操作');
 p.tiBusy=true;
 try{
  if(!p.data.tiReadOnly||p.stopped||focusState(p.data).active)throw Error('请连接 TiTi，并结束旧的工作台计时');
  const before=await readTiTi(),stop=!!expected;
  if(stop&&(!before.active||before.active.start!==expected.start||before.active.name!==expected.name))throw Error('计时已变更，未停止其他记录');
  if(!stop&&(before.active||!tiNames(before).includes(name)))throw Error('请检查 TiTi 当前状态与项目');
  const timer=before.data[4];
  p.tiResult=stop?'正在等待 TiTi 保存日志…':'正在请求 TiTi 启动…';
  for(const leaf of p.app.workspace.getLeavesOfType(VIEW))leaf.view.redrawTi?.();
  const out=await clockBridge(p,{op:stop?'clockStop':'clockStart',name,current:timer.recordTask,mode:timer.recordingMode});
  if(out!=='pressed')throw Error(({project:'未能选中「'+name+'」，为防止记错项目，未启动',busy:'TiTi 已在计时',noStop:'未找到停止按钮，请检查 TiTi',page:'无法识别秒表标签，未操作',noTab:'未找到计时标签',noWindow:'TiTi 没有可操作的窗口',notReady:'未能在后台切换秒表，未启动或停止计时',multiple:'无法区分多个 TiTi 窗口',process:'未找到 TiTi 进程'})[out]||'无法定位 TiTi 正计时窗口 · '+out);
  for(let i=0;i<12;i++){
   await new Promise(r=>setTimeout(r,500));
   const after=await readTiTi();
   if(clockConfirmed(before,after,name,stop)){
    await pollTiTi(p);tell(stop?'TiTi 已保存 · '+name:'TiTi 已开始 · '+name);return true;
   }
  }
  throw Error('尚未从 TiTi 读回确认，请查看 TiTi，未另建本地记录');
 }catch(e){tell(e.message);await pollTiTi(p)}finally{p.tiBusy=false}
}
function chooseClock(view,title){
 const p=view.plugin;
 if(!p.ti||p.tiError||!p.data.tiReadOnly)return new Notice('请先连接 TiTi 并刷新');
 if(p.ti.active)return new Notice('TiTi 已在计时，请先结束当前记录');
 const names=tiNames(p.ti);
 if(title&&names.includes(title))return commandClock(p,title);
 if(p.clockDialog)return;
 const m=new Modal(p.app);p.clockDialog=m;m.onClose=()=>{p.clockDialog=null};m.open();const root=m.contentEl;
 el(root,'h3','',title?'为「'+title+'」选择 TiTi 项目':'选择 TiTi 计时项目');
 el(root,'p','','记录在所选 TiTi 项目下，使用正计时。');
 const sel=select(root,names.map(n=>[n,n]),names[0]);
 button(root,'启动 TiTi',()=>{m.close();commandClock(p,sel.value)},'yuw-primary');
}
function focusTools(view,parent,t){
 const f=focusState(view.plugin.data),rec=focusTask(t);
 const actual=f.logs.filter(x=>x.key===rec.key).reduce((n,x)=>n+x.end-x.start,0);
 const plan=f.plans[rec.key]||0;
 const bar=el(parent,'div','yu2-line');
 if(plan||actual)el(bar,'small','', (plan?'计划 '+plan+' 分 · ':'')+'工作台历史 '+focusTime(actual)+(plan?' · 偏差 '+Math.round(actual/60000-plan)+' 分':''));
 if(!t.done&&!f.active)button(bar,'▷ TiTi 计时',()=>chooseClock(view,t.title.trim()),'yuw-edit');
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
function parseTiTi([todo,tasks,history,daily,timer]){
 const todos=[],logs=[],seen=new Set(),idset=new Set(),dates=new Set();
 for(const group of todo.todoGroups){
  if(typeof group.groupName!=='string')throw Error('分组格式变化');
  for(const t of group.todos){
   if(typeof t.text!=='string'||typeof t.isDone!=='boolean'||!Number.isInteger(t.id))throw Error('待办格式变化');
   const id='ti:'+JSON.stringify([group.groupName,t.id,t.text]);
   if(idset.has(id))throw Error('待办标识重复');
   idset.add(id);todos.push({id,title:t.text,done:t.isDone,itemName:group.groupName,current:group.groupName===todo.currentGroupName});
  }
 }
 for(const day of [...history,daily]){
  if(!day.taskHistorys||!Number.isFinite(Date.parse(day.day)))throw Error('日志格式变化');
  for(const [group,events] of Object.entries(day.taskHistorys)){
   for(const ev of events){
    const start=Date.parse(ev.startDate),end=Date.parse(ev.endDate);
    if(!Number.isFinite(start)||!Number.isFinite(end))throw Error('时间格式变化');
    const key=JSON.stringify([group,start,end]);
    if(seen.has(key))continue;
    seen.add(key);dates.add(day.day);
    logs.push({group,title:group,start,end,source:'TiTi',issue:end<=start?'无有效时长':end-start>86400000?'超过 24 小时':end>Date.now()?'结束时间异常':''});
   }
  }
 }
 if(typeof timer.recording!=='boolean'||!Array.isArray(tasks))throw Error('计时格式变化');
 const active=timer.recording?{name:timer.recordTask,start:Date.parse(timer.recordStartAt)}:null;
 const habits=new Set();
 for(const l of logs){
  const match=l.group.match(/^韩语[ ·\-：:／/]*(背词|网课|语法|精听|跟读|自测)$/);
  if(match&&!l.issue)habits.add(localDate(new Date(l.start))+'|'+match[1]);
 }
 return {todos,logs,active,habits,days:dates.size,targets:tasks.filter(t=>t.isTaskTargetTimeOn)};
}
async function readTiTi(previous){
 if(typeof process==='undefined'||process.platform!=='darwin')throw Error('仅 Mac 支持');
 const fs=require('fs').promises,path=require('path');
 const base=path.join(require('os').homedir(),'Library/Containers/com.FDEE.TiTi/Data/Documents');
 const paths=['todolist','tasks','dailys','daily','recordTimes'].map(k=>path.join(base,k+'.json'));
 async function signatures(){return Promise.all(paths.map(async p=>{
  const s=await fs.lstat(p);if(!s.isFile()||s.size>64*1024*1024)throw Error('文件异常');
  return [s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
 }))}
 const before=await signatures();
 if(previous&&before.join()===previous.signature)return previous;
 const data=await Promise.all(paths.map(async(p,i)=>previous?.marks[i]===before[i]?previous.data[i]:JSON.parse(await fs.readFile(p,'utf8'))));
 if(before.join()!==(await signatures()).join())throw Error('文件更新中');
 return {...parseTiTi(data),data,marks:before,signature:before.join(),readAt:new Date()};
}

// Serialized as fixed JXA source. User text is passed only through stdin.
function tiNative(request,events){
 let apps=events.applicationProcesses.whose({bundleIdentifier:'com.FDEE.TiTi'})();
 if(!apps.length){
  const app=events.applicationProcesses.byName('TiTi');
  if(app.exists()&&String(app.bundleIdentifier()).toLowerCase()==='com.fdee.titi')apps=[app];
 }
 if(!apps.length)return 'process';
 const visible=[];
 for(const app of apps){
  const ws=typeof app.windows==='function'?app.windows():app.windows;
  for(const w of ws){
   if(attr(w,'AXIdentifier')==='SceneWindow'||attr(w,'AXTitle')==='TiTi'||(apps.length===1&&ws.length===1))visible.push(w);
  }
 }
 if(visible.length!==1){
  const primary=visible.filter(w=>Number(attr(w,'AXMain'))===1);
  if(primary.length===1)visible.splice(0,visible.length,primary[0]);
  else return 'window-'+visible.length;
 }
 const win=visible[0];
 function attr(n,k){try{return n.attributes.byName(k).value()}catch(e){return null}}
 function label(n){
  for(const k of ['AXDescription','AXTitle','AXValue']){const v=attr(n,k);if(typeof v==='string'&&v)return v}
  for(const k of ['description','title','value','name']){try{const v=n[k]();if(typeof v==='string'&&v)return v}catch(e){}}
  return '';
 }
 function children(n){return n.uiElements()}
 function find(root,role,name){
  const matches=[];
  function visit(n,d){
   if(d>12)return;
   const r=n.role();
   if(r===role&&(role==="AXTextField"?attr(n,"AXPlaceholderValue"):label(n))===name)matches.push(n);
   if(['AXButton','AXTextField','AXStaticText','AXRadioButton'].indexOf(r)<0)
    children(n).forEach(x=>visit(x,d+1));
  }
  visit(root,0);
  return matches.length===1?matches[0]:null;
 }

 if(['clockProbe','clockStart','clockStop'].includes(request.op)){
  function scan(){
   const nodes=[];
   function visit(n,d){
    if(d>10)return;
    const role=n.role();
    if(['AXButton','AXRadioButton','AXStaticText'].includes(role)){
     nodes.push({n,role,name:String(label(n)).split('\uFE0E').join('').split('\uFE0F').join('')});return;
    }
    children(n).forEach(c=>visit(c,d+1));
   }
   visit(win,0);return nodes;
  }
  function one(nodes,name,role='AXButton'){
   const a=nodes.filter(x=>x.role===role&&x.name===name);return a.length===1?a[0].n:null;
  }
  function press(n){n.actions.byName('AXPress').perform();delay(0.35)}
  function stopwatch(ns){const t=one(ns,'Stopwatch','AXRadioButton');return !!one(ns,'clock.arrow.2.circlepath')||!!(t&&Number(attr(t,'AXValue')))}
  function waitUntil(fn){for(let j=0;j<8;j++){const current=scan();if(fn(current))return current;delay(0.2)}return []}
  let nodes=scan();
  if(request.op==='clockProbe')return one(nodes,'◼')?'active':one(nodes,'▶')?'available':one(nodes,'Stopwatch','AXRadioButton')?'tab':'missing';
  if(request.op==='clockStop'){
   if(!one(nodes,'◼')){
    const tab=one(nodes,request.mode===2?'Stopwatch':'Timer','AXRadioButton');
    if(!tab)return 'page';press(tab);nodes=waitUntil(ns=>one(ns,'◼'));
   }
   const stop=one(nodes,'◼');if(!stop)return 'noStop';
   press(stop);return 'pressed';
  }
  if(one(nodes,'◼'))return 'busy';
  const tab=one(nodes,'Stopwatch','AXRadioButton');
  if(!tab)return 'page';
  if(!stopwatch(nodes)){press(tab);nodes=waitUntil(ns=>stopwatch(ns)&&one(ns,'▶'))}
  if(!one(nodes,'▶')||!stopwatch(nodes))return 'page';
  if(!one(nodes,request.name)){
   const current=one(nodes,request.current);if(!current)return 'project';
   press(current);nodes=waitUntil(ns=>one(ns,'close'));
   const target=nodes.filter(x=>x.role==='AXStaticText'&&(x.name===request.name||x.name.startsWith(request.name+', 设定目标时间:')));
   if(target.length!==1)return 'project';
   press(target[0].n);nodes=waitUntil(ns=>one(ns,request.name)&&one(ns,'▶'));
  }
  const start=one(nodes,'▶');
  if(!start||!one(nodes,request.name)||!stopwatch(nodes))return 'project';
  press(start);return 'pressed';
 }
 if(!find(win,'AXButton','添加')){
  const todoTab=find(win,'AXRadioButton','Todo');
  if(!todoTab)return 'noTodoTab';
  if(!Number(attr(todoTab,'AXValue')))todoTab.actions.byName('AXPress').perform();
  for(let i=0;i<8;i++){delay(0.25);if(find(win,'AXButton','添加'))break}
 }
 if(request.op==='inspect')return find(win,'AXButton','添加')?'ready':'todo';
 function ready(){return find(win,'AXButton',request.group)&&find(win,'AXButton','添加')}
 if(!find(win,'AXButton','添加'))return 'addButton';
 if(!find(win,'AXButton',request.group))return 'group';
 if(request.op==='probe')return 'ready';
 if(request.op==='add'){
  const field=find(win,'AXTextField','Add new Todo')||find(win,'AXTextField','');
  if(!field||attr(field,'AXPlaceholderValue')!=='Add new Todo'||(attr(field,'AXValue')??'')!=='')return 'field';
  field.value=request.title;
  delay(0.25);
  const add=ready();
  if(!add||attr(field,'AXValue')!==request.title)return 'field';
  add.actions.byName('AXPress').perform();
  return 'pressed';
 }
 if(!['done','undo'].includes(request.op))return 'invalid';
 const text=find(win,'AXStaticText',request.title);
 if(!text)return 'row';
 const row=text.parent();
 const items=children(row);
 if(items.length!==2||items[0].role()!=='AXStaticText'||label(items[0])!==request.title||
    items[1].role()!=='AXButton'||(request.op==='done'?(label(items[1])!=='正方形'||attr(items[1],'AXSelected')):label(items[1])!=='已选择'))return 'row';
 items[1].actions.byName('AXPress').perform();
 return 'pressed';
}
function tiRequest(snapshot,op,title,id){
 const group=snapshot.data[0].currentGroupName;
 if(!group||snapshot.data[0].todoGroups.filter(g=>g.groupName===group).length!==1)throw Error('请在 TiTi 选择唯一分组');
 const matches=snapshot.todos.filter(t=>t.title.trim()===title);
 if(op==='add'&&matches.length)throw Error('TiTi 已有同名待办，未重复添加');
 if(['done','undo'].includes(op)&&(matches.length!==1||matches[0].id!==id||!matches[0].current||matches[0].done!==(op==='undo')))throw Error('任务已变化、重名或不在当前分组，请刷新');
 return {group,title,op};
}
function tiBridge(req){
 const source='function run(){ObjC.import("Foundation");var data=$.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;var input=ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data,$.NSUTF8StringEncoding));return ('+tiNative.toString()+')(JSON.parse(input),Application("System Events"))}';
 return new Promise((resolve,reject)=>{
  const child=require('child_process').execFile('/usr/bin/osascript',['-l','JavaScript','-e',source],{timeout:30000},(err,out)=>{
   if(err){
    const msg=err.message.trim().split('\n').pop()||'';
    const code=(err.message.match(/\(-\d+\)/g)||[]).pop()||'';
    reject(Error(code==='(-25211)'?'辅助功能不可用，请检查 Obsidian 的系统授权':code==='(-1743)'?'Obsidian 无法控制系统事件':err.killed?'检测超时，请查看 Mac 上是否有 Obsidian 授权弹窗':('辅助操作未完成 '+code+' '+msg.slice(0,140))));
   }
   else resolve(out.trim());
  });
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(req));
 });
}
async function tiSend(p,op,title='',id=''){
 if(p.tiBusy){new Notice('正在核对 TiTi，请勿重复操作');return}
 p.tiBusy=true;
 const say=message=>{p.tiResult=message;for(const l of p.app.workspace.getLeavesOfType(VIEW))l.view.contentEl?.querySelectorAll('.ti-result').forEach(n=>n.textContent=message)};
 say('正在核对 TiTi…');
 try{
  const req=tiRequest(await readTiTi(),op,title,id);
  if(!p.data.tiReadOnly||p.stopped||req.group!==p.ti?.data[0].currentGroupName)throw Error('请刷新分组后重试');
  const result=await (p.todoTransport?p.todoTransport(req):clockBridge(p,req));
  if(result==='ready')return say('已找到 TiTi 的添加按钮和当前分组，未写入');
  if(result!=='pressed')throw Error(({process:'未找到 TiTi 进程',window:'请保留一个 TiTi 窗口',group:'无法确认 TiTi 当前分组',addButton:'后台打开待办页后未识别到添加按钮',field:'请检查 TiTi 输入栏，未点击添加',row:'无法唯一定位未完成项，请在 TiTi 中显示该行'})[result]||'请打开中文版 TiTi → Todo 并确认当前分组');
  for(let i=0;i<8;i++){
   await new Promise(r=>setTimeout(r,500));
   const rows=(await readTiTi()).todos.filter(t=>t.title.trim()===title);
   if(rows.length===1&&rows[0].itemName===req.group&&(op==='add'||rows[0].id===id)&&rows[0].done===(op==='done')){
    await pollTiTi(p);say('已核对 TiTi 变化');new Notice('已从 TiTi 读回并核对'+(op==='add'?'新增任务':'完成状态'));return rows[0];
   }
  }
  throw Error('尚未读回，请先检查 TiTi，避免重复操作');
 }catch(e){say(e.message);new Notice(e.message,8000)}finally{p.tiBusy=false}
}


function tiPair(d,task){return task.id&&d.tiLinks?.find(x=>x.local===task.id)}
function queueTodo(p,id,group){
 if(!p.data.tiReadOnly||!id||p.stopped)return;
 const run=async()=>{
  const local=(await p.readTasks()).filter(t=>t.id===id);
  if(local.length!==1||p.stopped||!p.data.tiReadOnly)return;
  const task=local[0],title=task.title.trim(),link=tiPair(p.data,task);
  if(!title||/🔁/.test(task.raw))return;
  if(p.tiBusy||!p.ti||p.tiError||!group||group!==p.ti.data[0].currentGroupName)throw Error('TiTi 分组不可用，请在任务旁重试');
  const send=p.sendTodo||tiSend;
  let t;
  if(!link){
   if(p.ti.todos.some(x=>x.title.trim()===title))throw Error('TiTi 已有同名待办，请手动关联');
   t=await send(p,'add',title);
   if(!t)return;
   const now=(await p.readTasks()).filter(x=>x.id===id);
   if(now.length!==1||now[0].title.trim()!==title||t.itemName!==group)return;
   await pairTi(p,{...now[0],done:false},t);
  }else{
   t=p.ti.todos.find(x=>x.id===link.remote);
   if(!t||t.title.trim()!==title||!t.current)throw Error('TiTi 项目或标题已变化，请核对关联');
  }
  const live=(await p.readTasks()).find(x=>x.id===id);
  if(!live||live.title.trim()!==title||tiPair(p.data,live)?.remote!==t.id)return;
  if(live.done!==t.done)t=await send(p,live.done?'done':'undo',title,t.id);
  if(t&&t.done===live.done&&tiPair(p.data,live)?.done!==live.done)
   await p.writeData(d=>{const x=tiPair(d,live);if(x?.remote===t.id)x.done=t.done});
 };
 p.todoWrites=(p.todoWrites||Promise.resolve()).then(run).catch(e=>new Notice('工作台已保存。'+e.message));
 return p.todoWrites;
}
async function pairTi(p,task,t){
 if(!task.id||!t||task.done!==t.done||task.title.trim()!==t.title.trim()||task.raw.includes('🔁'))return new Notice('需使用有编号、同名且状态一致的非重复任务');
 await p.writeData(d=>{
  const a=d.tiLinks||=[];
  if(a.some(x=>x.local===task.id||x.remote===t.id))throw Error('任务已经关联');
  a.push({local:task.id,remote:t.id,title:t.title.trim(),done:t.done});
 });
}
async function pullTi(p){
 if(!p.data.tiLinks?.length||p.pulling||p.tiError||!p.ti)return;
 p.pulling=true;
 try{
  const tasks=await p.readTasks();
  for(const link of p.data.tiLinks){
   const remote=p.ti.todos.find(t=>t.id===link.remote);
   const local=tasks.filter(t=>t.id===link.local);
   if(!remote||local.length!==1||local[0].title.trim()!==link.title||remote.done===link.done)continue;
   if(p.stopped||!p.data.tiReadOnly||tiPair(p.data,local[0])?.remote!==remote.id)return;
   if(local[0].done!==remote.done){
    const file=p.app.vault.getAbstractFileByPath(TASK_PATH);
    await p.app.vault.process(file,text=>{
     const rows=resolveTasks(text,p.data).filter(t=>t.id===link.local);
     if(rows.length!==1||rows[0].raw!==local[0].raw)throw Error('待办有变动，请刷新');
     return changeTask(text,rows[0],{done:remote.done},p.data.directions,p.data.items);
    });
    p.requestReminderSync();
   }
   await p.writeData(d=>{const x=tiPair(d,local[0]);if(x?.remote===remote.id)x.done=remote.done});
  }
 }catch(e){p.tiResult='关联状态更新失败，请核对待办';p.refreshViews()}finally{p.pulling=false}
}
async function pollTiTi(p,manual=false){
 if(p.scanningTi||p.stopped||!p.data?.tiReadOnly||(!manual&&p.tiDenied))return;
 p.scanningTi=true;
 const old=p.ti,err=p.tiError;
 try{p.ti=await readTiTi(old);p.tiError='';p.tiDenied=false}
 catch(e){p.tiDenied=['EPERM','EACCES'].includes(e.code);p.tiError=p.tiDenied?'读取暂停，允许 Obsidian 读取 TiTi 后点刷新':e.code==='ENOENT'?'未找到 Mac 端 TiTi 文件':'暂时无法读取，请稍后重试'}
 finally{p.scanningTi=false}
 if(p.stopped||!p.data.tiReadOnly){p.ti=null;return}
 await pullTi(p);
 if(!p.tiBusy&&p.ti&&old&&(old.active?.start!==p.ti.active?.start||old.logs.length!==p.ti.logs.length))p.tiResult='';
 if(old!==p.ti||err!==p.tiError||manual){
  for(const leaf of p.app.workspace.getLeavesOfType(VIEW)){
   leaf.view.redrawTi?.();leaf.view.contentEl?.querySelectorAll?.(".yu-ti-match").forEach(b=>b.checkTi?.());if(old?.marks[2]!==p.ti?.marks[2]||old?.marks[3]!==p.ti?.marks[3])leaf.view.reloadKorean?.();
  }
  if(manual)new Notice(p.tiError||'已核对 TiTi 本地数据');
 }
}
function tiSummary(logs,date,range){
 const [a,b]=range===0?[-Infinity,Infinity]:period(date,range);
 let until=-Infinity,total=0,overlap=0,anomalies=0;
 const groups=new Map(),lines=[];
 for(const l of [...logs].sort((x,y)=>x.start-y.start||x.end-y.end)){
  if(l.issue){
   if(l.start>=a&&l.start<b){lines.push({...l,ms:0});anomalies++}
   continue;
  }
  const left=Math.max(a,l.start),right=Math.min(b,l.end);
  if(right<=left)continue;
  const ms=Math.max(0,right-Math.max(left,until)),cut=right-left-ms;
  until=Math.max(until,right);total+=ms;overlap+=cut;
  if(ms)groups.set(l.group,(groups.get(l.group)||0)+ms);
  lines.push({...l,ms,cut});
 }
 return {groups,lines:lines.reverse(),total,overlap,anomalies};
}

function focusDashboard(view,parent,tasks){
 const area=el(parent,'div');
 view.redrawTi=()=>{area.replaceChildren();renderFocusPanel(view,area,tasks)};
 view.redrawTi();
}
function renderFocusPanel(view,parent,tasks){
 const ti=view.plugin.ti;

 const f=focusState(view.plugin.data),box=el(parent,'section','yuw-card yu2');
 const h=el(box,'div','yuw-section-head');el(h,'h2','','专注与日志');
 if(ti&&!ti.active&&!f.active)button(h,'启动 TiTi',()=>chooseClock(view),'yuw-primary');
 button(h,'本地补记',()=>new FreeFocus(view).open(),'yuw-edit');
 if(f.active){
  const a=f.active,b=el(box,'div','yu2-line');el(b,'strong','',a.title);
  const clock=el(b,'strong','yu2-clock');view.tickFocus=()=>clock.textContent=focusTime(Math.max(0,Date.now()-a.start));view.tickFocus();
  button(b,'结束并保存',()=>finishFocus(view.plugin,a),'yuw-primary');
 }else view.tickFocus=null;
 const status=el(box,'div','yu2-line');if(view.desk?.page===5&&!view.legacy)status.style.display='none';
 if(view.plugin.data.tiReadOnly){
  el(status,'small','',view.plugin.tiError?(view.plugin.tiError+(ti?' · 显示上次数据':'')):ti?'TiTi · 自动读取 · '+ti.days+' 天 / '+ti.logs.length+' 段 · 3 秒轮询':'TiTi · 读取中');
  if(view.plugin.tiError)button(status,'检测辅助功能',async()=>{try{const result=await tiBridge({op:'inspect'});view.plugin.tiResult=result==='ready'?'可以访问 TiTi 新增按钮':'请打开 TiTi 的 Todo 页'}catch(e){view.plugin.tiResult=e.message}view.redrawTi()},'yuw-edit');
  if(ti&&!view.plugin.tiError&&!ti.active)button(status,'短测 4 秒（会记入 TiTi）',async()=>{
   const p=view.plugin;
   if(p.clockTest||p.tiBusy)return;
   p.clockTest=true;
   try{
    const name=ti.data[4].recordTask;
    if(!await commandClock(p,name))return;
    const a=p.ti?.active;
    if(!a||a.name!==name)return;
    await new Promise(r=>setTimeout(r,4000));
    if(p.stopped)return;
    const done=await commandClock(p,name,a);
    if(done){p.tiResult='短测通过 · 已从 TiTi 读回开始、停止和日志';view.redrawTi()}
   }finally{p.clockTest=false}
  },'yuw-edit');
  if(ti&&!view.plugin.tiError)button(status,'检测秒表',async()=>{
   const p=view.plugin;
   try{const r=await clockBridge(p,{op:'clockProbe'});p.tiResult=({available:'已识别 TiTi 开始按钮',active:'已识别 TiTi 停止按钮',tab:'已识别正计时标签页'})[r]||'秒表检测 · '+r}catch(e){p.tiResult=e.message}
   view.redrawTi();
  },'yuw-edit');
  if(ti&&!view.plugin.tiError){
   const label=el(status,'label','yuw-small');
   const auto=input(label,'checkbox','','新建任务同时发送到 TiTi');auto.checked=view.plugin.data.tiAutoTodos!==false;
   auto.onchange=()=>view.plugin.writeData(d=>{d.tiAutoTodos=auto.checked});
   el(label,'span','','新建任务同时发到 TiTi · '+ti.data[0].currentGroupName);
  }
  if(ti&&!view.plugin.tiError)button(status,'待办自检',()=>view.plugin.tiTest(),'yuw-edit');
  if(ti&&!view.plugin.tiError)button(status,'检测反向连接',()=>tiSend(view.plugin,'probe'),'yuw-edit');
  button(status,'刷新',()=>pollTiTi(view.plugin,true),'yuw-edit');
  el(status,'small','ti-result',view.plugin.tiResult||'');
  button(status,'断开',async()=>{view.plugin.ti=null;view.plugin.tiError='';await view.plugin.writeData(d=>{d.tiReadOnly=false})},'yuw-edit');
 }else if(typeof process!=='undefined'&&process.platform==='darwin'){
  button(status,'连接本机 TiTi（自动读取）',async()=>{await view.plugin.writeData(d=>{d.tiReadOnly=true});await pollTiTi(view.plugin,true)},'yuw-edit');
 }
 if(ti){
  const now=el(box,'div','yu2-line');
  const tick=view.tickFocus;
  view.tickFocus=()=>{tick?.();const a=ti.active;
    now.textContent=a?'TiTi 正在计时 · '+a.name+(Number.isFinite(a.start)?' · 启动后 '+focusTime(Math.max(0,Date.now()-a.start)):''):'TiTi · 当前未计时'};
  view.tickFocus();
  if(ti.active)button(box,'结束并保存到 TiTi',()=>commandClock(view.plugin,ti.active.name,ti.active),'yuw-primary');
 }
 const controls=el(box,'div','yu2-line'),body=el(box,'div');
 const day=el(controls,'input');day.type='date';day.value=view.logDay||view.date;
 const mode=select(controls,[[1,'当日'],[7,'所在周'],[30,'近 30 天'],[90,'近 90 天'],[0,'全部历史']],String(view.logRange??1));
 const source=select(controls,ti?[['both','合并去重'],['ti','仅 TiTi'],['local','仅工作台']]:[['local','仅工作台']],ti?(view.tiSource||'ti'):'local');
 source.onchange=()=>{view.tiSource=source.value;draw()};
 function draw(){
  if(!day.value||!dateOK(day.value))return;
  view.logRange=Number(mode.value);view.logDay=day.value;
  const external=(ti?.logs||[]).filter(l=>!cState(view.plugin.data).hidden.includes(cRemote(l)));const logs=source.value==='ti'?external:source.value==='both'?[...f.logs,...external]:f.logs;
  const a=tiSummary(logs,day.value,view.logRange);
  body.replaceChildren();el(body,'h3','yu2-clock',focusTime(a.total)+' · '+a.lines.length+' 段');
  if(a.overlap||a.anomalies)el(body,'p','yuw-small','按开始时间优先，扣除重叠 '+focusTime(a.overlap)+' · '+a.anomalies+' 条异常未计入');
  for(const [group,ms] of [...a.groups].sort((a,b)=>b[1]-a[1])){
   const r=el(body,'div','yu2-line');el(r,'span','',group);const meter=el(r,'progress');meter.max=a.total;meter.value=ms;el(r,'small','',focusTime(ms));
  }
  if(!a.lines.length)el(body,'p','yuw-small','暂无已结束的计时。可从待办启动 TiTi。');
  const fmt=ms=>localDate(new Date(ms))+' '+new Date(ms).toTimeString().slice(0,8);
  const list=a.lines.length>8?el(body,'details','yuw-history'):body;
  if(list!==body)el(list,'summary','','展开全部 '+a.lines.length+' 段日志');
  for(const l of a.lines){
   const r=el(list,'div','yu2-log');cLogActions(view,r,l);el(r,'strong','',l.title+' · '+(l.issue||focusTime(l.ms))+(l.cut?' · 已扣重叠':''));
   el(r,'div','yuw-small',fmt(l.start)+' — '+fmt(l.end)+' · '+l.group+' · '+l.source);
  }
 }
 mode.onchange=day.onchange=draw;button(controls,'今日日志',()=>{day.value=localDate();mode.value='1';draw()},'yuw-edit');draw();
 const snap=el(box,'details','yuw-history');snap.open=view.showTi??!!ti;snap.ontoggle=()=>{if(snap.isConnected)view.showTi=snap.open};
 const todos=ti?ti.todos:f.todos;
 el(snap,'summary','', 'TiTi 待办 · '+todos.filter(x=>!x.done).length+' 项未完成 · '+(ti?'全部分组':'手动快照'));
 if(ti){
  el(snap,'p','yuw-small','发送和勾选会尝试在后台选择 TiTi 待办页。正计时由 TiTi 记录，补记与旧记录在「仅工作台」中查看。');
  for(const [group,rows] of [...new Set(todos.map(x=>x.itemName))].map(g=>[g,todos.filter(x=>x.itemName===g)]).sort((a,b)=>Number(b[1][0].current)-Number(a[1][0].current))){
   const part=el(snap,'details','yuw-history');part.open=rows[0].current;
   el(part,'summary','',group+' · '+rows.filter(x=>x.done).length+'/'+rows.length);
   for(const t of rows){const line=el(part,'div','yu2-log');el(line,'span','',(t.done?'✓ ':'○ ')+t.title);focusTools(view,line,t);
    if(t.current&&!view.plugin.tiError)button(line,t.done?'在 TiTi 取消完成':'在 TiTi 勾选',()=>tiSend(view.plugin,t.done?'undo':'done',t.title.trim(),t.id),'yuw-edit');
   }
  }
 }else{
  el(snap,'p','yuw-small',(f.snapshot||'尚未读取')+' · 本地快照');
  button(snap,'更新快照',()=>new SnapshotEditor(view.plugin).open(),'yuw-edit');
  for(const t of todos){const line=el(snap,'div','yu2-log');el(line,'span','',(t.done?'✓ ':'○ ')+t.title);focusTools(view,line,{...t,itemName:'TiTi'})}
 }
}
class FreeFocus extends Modal{
 constructor(view){super(view.app);this.view=view}
 onOpen(){
  const r=this.contentEl,p=this.view.plugin;
  el(r,'h3','','仅补记到工作台');
  const g=select(r,[['其他','其他'],...p.data.items.map(i=>[i.name,i.name])],'其他');
  const n=formField(r,'内容','','如 阅读日记','未填时使用项目名','计时内容');
  const habit=select(r,[['','不联动打卡'],...koHabits.map(x=>[x,'结束时打卡 · '+x])],'');
  const sync=()=>{habit.hidden=g.value!=='韩语';if(habit.hidden)habit.value=''};g.onchange=sync;sync();
  const rec=()=>({habit:habit.value,key:'free:'+JSON.stringify([g.value,n.value.trim()]),title:n.value.trim()||habit.value||g.value,group:g.value});
  button(r,'补记时段',()=>{this.close();new FocusEditor(p,rec(),this.view.date).open()},'yuw-edit');
 }
}


// Compact workspace. Stable IDs keep associations independent of titles.

// Tencent WeChatReading, read-only subset. Never persist the credential in plugin data.
const WR_SECRET='yu-workbench-weread';
const wrKey=p=>p.app.secretStorage?.getSecret(WR_SECRET)||'';
async function wrGet(key,api_name,args={}){
 if(!key||/\s/.test(key))throw Error('请填写有效的微信读书 API Key');
 if(!['/shelf/sync','/book/getprogress','/book/bookmarklist','/review/list/mine'].includes(api_name))throw Error('不支持该接口');
 let r;
 try{r=await require('obsidian').requestUrl({url:'https://i.weread.qq.com/api/agent/gateway',method:'POST',headers:{Authorization:'Bearer '+key},contentType:'application/json',body:JSON.stringify({...args,api_name,skill_version:'1.0.7'}),throw:false})}catch{throw Error('无法连接微信读书，请检查网络后重试')}
 if(r.status===401||r.status===403)throw Error('授权已失效，请重新获取并填写 API Key');
 if(r.status!==200)throw Error('微信读书请求失败 · HTTP '+r.status);
 let x;try{x=r.json}catch{}
 if(!x||typeof x!=='object'||Number(x.errcode||0))throw Error('微信读书没有返回有效数据，请检查密钥及授权');
 if(x.upgrade_info)new Notice('微信读书接口有新版');
 return x.data&&typeof x.data==='object'&&!Array.isArray(x.data)?x.data:x
}
async function wrRead(key,bookId,notes){
 const info=await wrGet(key,'/book/getprogress',{bookId}),book=info.book||{},entries=[];
 if(!Number.isFinite(book.progress)||book.progress<0||book.progress>100)throw Error('未取得有效阅读进度，未修改书籍');
 if(notes){
  const marks=await wrGet(key,'/book/bookmarklist',{bookId});
  for(const x of marks.updated||[])if(x.bookmarkId&&x.markText)entries.push(['m'+x.bookmarkId,'划线',x.markText,x.createTime]);
  let synckey=0;
  for(let i=0;i<50;i++){
   const data=await wrGet(key,'/review/list/mine',{bookid:bookId,synckey,count:50});
   for(const item of data.reviews||[]){const x=item.review;if(x?.reviewId&&x.content)entries.push(['r'+x.reviewId,'想法',[x.abstract,x.content].filter(Boolean).join('\n\n'),x.createTime])}
   if(!Number(data.hasMore))break;
   if(!data.synckey||data.synckey===synckey||i===49)throw Error('笔记分页异常，请先只更新进度');
   synckey=data.synckey
  }
 }
 return {book,entries,notes}
}
function wrMerge(d,info,result,target){
 const s=cState(d),id=String(info.bookId),{book,entries}=result;
 let b=s.records.find(t=>t.kind==='书籍'&&t.wrId===id);
 if(b?.cStatus)throw Error('该书已归档或删除，请先恢复');
 if(target){
  const chosen=s.records.find(t=>t.kind==='书籍'&&t.id===target&&!t.cStatus);
  if(!chosen||chosen.wrId&&chosen.wrId!==id||b&&b.id!==target)throw Error('书籍关联已变化，请刷新');
  b=chosen;if(b.source==='纸质书')b.source='双版本'
 }
 if(!b){
  b={id:newId('record'),kind:'书籍',parent:'',name:info.title,author:info.author||'',source:'微信读书',date:localDate(),lists:[]};
  s.records.unshift(b)
 }
 b.wrProgressLoaded=true;if(result.notes)b.wrNotesLoaded=true;b.wrId=id;b.pct=String(book.progress);b.wrSync=localDate();
 if(Number.isFinite(book.recordReadingTime))b.wrSeconds=book.recordReadingTime;
 if(/^https:\/\/weread\.qq\.com\//i.test(info.readerLink||''))b.wrLink=info.readerLink;
 if(!b.state||b.source==='微信读书'&& !['搁置','重读'].includes(b.state))b.state=book.progress===100?'已读':book.progress?'在读':'想读';
 const known=new Set(s.records.filter(t=>t.book===b.id).map(t=>t.wrNote));let added=0;
 for(const [uid,label,body,ts]of entries){
  if(known.has(uid))continue;known.add(uid);added++;
  s.records.unshift({id:newId('record'),kind:'摘录笔记',parent:'',book:b.id,wrNote:uid,name:label+' · '+b.name,source:'微信读书',body,date:ts?localDate(new Date(ts*1000)):localDate()})
 }
 return {added,id:b.id}
}
function wrShelfAdd(d,books){
 const s=cState(d),seen=new Set(s.records.filter(x=>x.kind==='书籍'&&x.wrId).map(x=>String(x.wrId)));
 const added=[];let invalid=0;
 for(const b of books){
  const id=String(b?.bookId??'').trim(),name=String(b?.title??'').trim();
  if(!id||!name){invalid++;continue}
  if(seen.has(id))continue;
  seen.add(id);
  const finished=Number(b.finishReading)===1;
  const t={id:newId('record'),kind:'书籍',parent:'',name,author:String(b.author||''),source:'微信读书',date:localDate(),lists:[],wrId:id,wrSync:localDate(),state:finished?'已读':Number(b.readUpdateTime)>0?'在读':'想读',pct:finished?'100':''};
  if(/^https:\/\/weread\.qq\.com\//i.test(b.readerLink||''))t.wrLink=b.readerLink;
  added.push(t)
 }
 s.records=added.concat(s.records);
 return {added:added.length,skipped:books.length-added.length-invalid,invalid}
}
function wrUpdateUI(p){
 for(const leaf of p.app.workspace.getLeavesOfType(VIEW))leaf.view.wrPaint?.()
}
async function wrSyncAll(p){
 if(p.wrBulkBusy)return;
 const token=wrKey(p);
 if(!token)throw Error('请先连接微信读书');
 const job=p.wrAll={running:true,cancel:false,total:0,ok:0,failed:0,added:0,notes:0,text:'正在读取微信读书书架…'};
 p.wrBulkBusy=true;
 const guard=()=>{if(p.stopped||wrKey(p)!==token)throw Error('连接已变化，同步中止')};
 const paint=text=>{job.text=text;if(!p.stopped)wrUpdateUI(p)};
 const summary=()=>'已同步 '+job.ok+' / '+job.total+' 本 · 新书 '+job.added+' 本 · 新笔记 '+job.notes+' 条'+(job.failed?' · 失败 '+job.failed+' 本，'+job.last:'');
 try{
  paint(job.text);
  const shelf=await wrGet(token,'/shelf/sync');guard();
  if(!Array.isArray(shelf.books))throw Error('未收到有效书架，请重新验证连接');
  if(job.cancel)return paint('同步已停止');
  const byId=new Map(shelf.books.filter(x=>x?.bookId&&x.title).map(x=>[String(x.bookId),x]));
  const result=await p.writeData(d=>{guard();return wrShelfAdd(d,shelf.books)});
  job.added=result.added;
  const todo=cState(p.data).records.filter(x=>x.kind==='书籍'&&!x.cStatus&&byId.has(x.wrId));
  job.total=todo.length;
  let errors=0;
  for(let i=0;i<todo.length&&!job.cancel;){
   const chunk=[];
   while(i<todo.length&&chunk.length<10&&!job.cancel){
    guard();
    const b=todo[i++];
    paint('正在同步 '+i+' / '+job.total+' 本 · '+b.name);
    try{
     const data=await wrRead(token,b.wrId,true);
     chunk.push([b,data]);errors=0
    }catch(e){
     job.failed++;job.last=e.message;
     if(++errors>=3||/授权|429|403|401/.test(e.message)){job.cancel=true;break}
    }
    if(i<todo.length&&!job.cancel)await new Promise(resolve=>setTimeout(resolve,400))
   }
   if(chunk.length){
    const saved=await p.writeData(d=>{
     guard();let ok=0,notes=0;
     for(const [b,data] of chunk){
      const current=cState(d).records.find(t=>t.id===b.id);
      if(!current||current.cStatus||current.wrId!==b.wrId)continue;
      notes+=wrMerge(d,byId.get(b.wrId),data,b.id).added;ok++
     }
     return {ok,notes}
    });
    job.ok+=saved.ok;job.notes+=saved.notes
   }
  }
  job.text=(job.cancel?'同步已停止':job.ok===job.total?'同步完成':'部分完成')+' · '+summary()
 }catch(e){job.text='同步中止 · '+e.message+' · '+summary()}
 finally{p.wrBulkBusy=false;job.running=false;if(!p.stopped){wrUpdateUI(p);new Notice(job.text)}}
}

function wrBulk(p,body,token,books,status,verify,draw){
 const box=el(body,'div'),controls=el(box,'div');controls.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
 const mode=select(controls,[['fast','仅添加书籍'],['progress','书籍和进度'],['notes','书籍、进度和笔记']],'fast');
 const desc=el(box,'small');desc.style.cssText='display:block;margin:8px 0 14px';
 const explain=()=>desc.textContent='包含所有分页和私密书籍，不受搜索影响，不含有声专辑。'+(mode.value==='fast'?'只新增，已有记录保持原样。':'仅补齐未同步的内容，关闭窗口可中止，再次导入可续传。');
 mode.onchange=explain;explain();
 let canceled=false;
 const valid=()=>!p.stopped&&body.isConnected&&box.isConnected&&wrKey(p)===token;
 const start=button(controls,'全部导入',async()=>{
  if(p.wrBulkBusy||!valid())return new Notice('请等待当前导入完成，或重新验证书架');
  const type=mode.value,notes=type==='notes';
  p.wrBulkBusy=true;canceled=false;mode.disabled=start.disabled=verify.disabled=true;stop.hidden=type==='fast';
  let msg='';
  try{
   const count=await p.writeData(d=>{if(!valid())throw Error('连接已变化');return wrShelfAdd(d,books)});
   msg='新增 '+count.added+' 本 · 已有或重复 '+count.skipped+' 本'+(count.invalid?' · 无效 '+count.invalid+' 条':'');
   if(type!=='fast'){
    const remote=new Set(books.map(b=>String(b?.bookId)));
    const todo=cState(p.data).records.filter(b=>b.kind==='书籍'&&b.wrId&&remote.has(b.wrId)&&!b.cStatus&&(notes?!b.wrNotesLoaded:!b.wrProgressLoaded));
    let ok=0,fail=0,added=0,consecutive=0,last='';
    for(let i=0;i<todo.length&&!canceled&&valid();){
     const queue=[];
     while(i<todo.length&&queue.length<10&&valid()&&!canceled){
      const b=todo[i++];status.textContent=msg+' · 补齐 '+i+' / '+todo.length+' · '+b.name;
      try{
       const result=await wrRead(token,b.wrId,notes);queue.push([b,result]);consecutive=0
      }catch(e){
       fail++;last=e.message;
       if(++consecutive>=3||/授权|429|403|401/.test(last)){canceled=true;break}
      }
      if(i<todo.length)await new Promise(resolve=>setTimeout(resolve,400))
     }
     if(queue.length&&valid())await p.writeData(d=>{
      if(!valid())throw Error('连接已变化');
      for(const [b,result] of queue){
       const current=cState(d).records.find(t=>t.id===b.id);
       if(!current||current.cStatus||current.wrId!==b.wrId)continue;
       added+=wrMerge(d,{bookId:b.wrId},result,b.id).added;ok++
      }
     })
    }
    msg+=(canceled?' · 已停止':'')+' · 补齐 '+ok+' 本 · 新增笔记 '+added+' 条'+(fail?' · 失败 '+fail+' 本，'+last:'')
   }
   if(valid()){draw();new Notice(msg)}
  }catch(e){msg+=' · '+e.message}
  finally{status.textContent=msg;p.wrBulkBusy=false;mode.disabled=start.disabled=verify.disabled=false;stop.hidden=true}
 },'yuw-primary');
 const stop=button(controls,'停止补齐',()=>{canceled=true});stop.hidden=true
}

function wrDialog(v,target){
 const p=v.plugin,m=new Modal(p.app);m.open();const a=m.contentEl;
 el(a,'h2','','微信读书 · 官方 API');
 if(!p.app.secretStorage){el(a,'p','','请更新 Obsidian 至 1.11.4 或更高版本');return}
 el(a,'p','','在官方页面「快速配置 → 2 获取 API Key」登录。验证成功后保存在 Obsidian 密钥库。只向微信读书请求数据，不回写。');
 button(a,'打开官方授权页 ↗',()=>window.open('https://weread.qq.com/r/weread-skills','_blank','noopener'));
 const key=input(a,'password','','微信读书 API Key');key.autocomplete='off';key.spellcheck=false;key.style.cssText='width:100%;margin:14px 0';key.placeholder=wrKey(p)?'已保存，留空使用原密钥':'粘贴微信读书 API Key';
 const status=el(a,'p','',''),body=el(a,'div');
 const sync=async(info,id,notes)=>{
  if(p.wrBulkBusy)return new Notice('正在批量导入');const token=wrKey(p);status.textContent='正在读取…';
  try{
   const result=await wrRead(token,String(info.bookId),notes);
   if(wrKey(p)!==token||p.stopped)throw Error('连接已变化，请重新操作');
   const saved=await p.writeData(d=>wrMerge(d,info,result,id));
   new Notice('进度 '+result.book.progress+'% · 新增笔记 '+saved.added+' 条');m.close()
  }catch(e){status.textContent=e.message}
 };
 const actions=(r,info,id)=>{
  for(const [name,notes] of [['仅进度',false],['进度和笔记',true]]){
   const b=button(r,name,async()=>{b.disabled=true;try{await sync(info,id,notes)}finally{b.disabled=false}})
  }
 };
 if(target?.wrId&&wrKey(p)){
  el(body,'p','','更新《'+target.name+'》');actions(body,{bookId:target.wrId},target.id)
 }
 const verify=button(a,'验证并读取书架',async()=>{
  verify.disabled=true;body.replaceChildren();status.textContent='正在连接…';
  try{
   const token=key.value.trim()||wrKey(p),res=await wrGet(token,'/shelf/sync');
   if(!Array.isArray(res.books))throw Error('未取得书架，请核对授权');
   if(!a.isConnected)return;
   if(key.value.trim()){try{p.app.secretStorage.setSecret(WR_SECRET,token)}catch{throw Error('写入密钥库失败')}key.value='';key.placeholder='已保存，留空使用原密钥'}
   status.textContent='已连接 · 电子书等 '+res.books.length+' 本 · 有声专辑 '+(res.albums?.length||0)+' 个。请选择导入方式。';
   if(target)el(body,'p','','当前关联至《'+target.name+'》，保留本地笔记与纸书页码。');
   if(!target)wrBulk(p,body,token,res.books,status,verify,()=>draw());
   const search=input(body,'search','','筛选书架');search.placeholder='书名或作者';search.style.width='100%';
   const list=el(body,'div');list.style.cssText='max-height:38vh;overflow:auto';
   const draw=()=>{list.replaceChildren();const matches=res.books.filter(b=>b.bookId&&b.title&&(!target?.wrId||target.wrId===String(b.bookId))&&(b.title+' '+b.author).toLowerCase().includes(search.value.toLowerCase()));
    let offset=0;function more(){
     for(const b of matches.slice(offset,offset+40)){
      const row=el(list,'div');row.style.cssText='padding:10px 0;border-bottom:1px solid var(--background-modifier-border)';
      const known=cState(p.data).records.find(x=>x.wrId===String(b.bookId));
      el(row,'p','',(known?'已关联 · ':'')+b.title+' · '+(b.author||''));
      actions(row,b,target?.id)
     }
     offset+=40;if(matches.length>offset){const next=button(list,'显示更多',()=>{next.remove();more()})}
    }more()
   };search.oninput=draw;draw()
  }catch(e){status.textContent=e.message}finally{verify.disabled=false}
 },'yuw-primary');
 button(a,'断开本机连接',()=>{p.app.secretStorage.setSecret(WR_SECRET,'');key.value='';body.replaceChildren();m.close();new Notice('工作台已断开。已导入的书籍和笔记保留。')})
}


const cKinds=['普通项目','科研项目','学习项目'];
const cType=x=>x.cType||(x.id.startsWith('study-')||/课程|学习|应用开发|应用实践/.test(x.name)?'学习项目':x.direction==='学术研究'?'科研项目':'普通项目');
const cPages=['今日首页','日程计划','项目管理','学习中心','阅读书房','专注统计','知识积累','工作台设置'];
const cResearch=['研究概览','文献管理','史料管理','论文写作','问题与想法','导师反馈','研究日志'];
const cColors=['#7e3b2f','#c58572','#e8cec4','#9f776a','#b4513f','#d9b2a7'];
function cState(d){return d.deskC??={records:[],removed:[],hidden:[]}}
function cSummary(p,date,days=1){
 const f=focusState(p.data),s=cState(p.data);
 const all=[...f.logs,...(p.ti?.logs||[]).filter(x=>!s.hidden.includes(cRemote(x)))];
 return tiSummary(all,date,days)
}
function cRemote(l){return JSON.stringify([l.start,l.end,l.title,l.group])}
async function cRender(v){
 v.wrPaint=null;
 const p=v.plugin,d=p.data,s=cState(d),f=focusState(d),today=localDate(),tasks=await p.readTasks();
 if(!v.containerEl.isConnected)return;
 const u=v.desk??={page:0,tab:0,date:today,filter:'',project:'',book:'',batch:false,ids:new Set()};
 const c=v.contentEl;c.replaceChildren();c.classList.add('yuw-root','yuC');v.redrawTi=v.tickFocus=v.reloadKorean=null;
 const wrap=el(c,'div','app'),side=el(wrap,'aside'),m=el(wrap,'main');
 const div=(a,k,t)=>el(a,'div',k,t),small=(a,t)=>el(a,'small','',t),h=(a,t)=>el(a,'h2','',t),head=a=>div(a,'head'),card=(a,k='card')=>div(a,k);
 const B=(a,t,fn,k='')=>{const b=el(a,'button',k,t);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(err){new Notice(err.message)}finally{b.disabled=false}};return b};
 const refresh=()=>v.refresh(),go=(page,opt={})=>{Object.assign(u,{page,tab:0,filter:'',project:'',book:'',batch:false,ids:new Set(),date:today,query:'',state:'',scope:''},opt);v.date=u.date;v.filter='';v.logDay=today;c.scrollTop=0;return refresh()};
 const sub=(idx)=>{u.tab=idx;u.ids.clear();u.batch=false;u.query='';u.filter='';u.state='';return refresh()};
 const tabs=(a,list,idx=u.tab,fn=sub)=>{const r=div(a,'tabs');list.forEach((t,i)=>B(r,t,()=>fn(i),idx===i?'active':''))};
 const top=(title,add,fn)=>{const r=el(m,'header');el(r,'h1','',title);if(add)B(r,'＋ '+add,fn,'primary');return r};
 const meter=(a,n)=>{const b=el(div(a,'track'),'i');b.style.width=Math.min(100,Math.max(0,n))+'%'};
 const metrics=ls=>{const grid=div(m,'metrics');for(const [name,num] of ls){const r=div(grid,'metric');el(r,'span','',name);el(r,'strong','',num)}};
 const popup=(title)=>{const modal=new Modal(p.app);modal.open();const a=modal.contentEl;a.classList.add('yuC');h(a,title);return {a,close:()=>modal.close()}};
 const confirm=(text,fn,name='移入回收站')=>{const {a,close}=popup(name);el(a,'p','text',text);const r=head(a);B(r,'取消',close);B(r,name,async()=>{await fn();close()},'primary')};
 const form=(title,spec,save)=>{
  const {a,close}=popup(title),fields={};
  for(const [key,label,init,kind='text'] of spec){
   const box=el(a,'label','',label);
   const n=Array.isArray(kind)?select(box,kind.map(x=>Array.isArray(x)?x:[x,x]),String(init??'')):kind==='area'?el(box,'textarea'):input(box,kind,'',label);
   if(kind==='area')n.rows=4;n.value=String(init??'');if(kind==='datetime-local')n.step='1';fields[key]=n;
  }
  const r=head(a);B(r,'取消',close);B(r,'保存',async()=>{
   const o=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value.trim()]));
   if('name'in o&&!o.name)throw Error('请填写名称或标题');
   if(o.link&&!linkOK(o.link))throw Error('请输入 [[笔记名]] 或有效链接');
   await save(o);close()
  },'primary');
 };
 const all=[...d.items,...s.records,...d.directions],active=x=>!x.cStatus;
 const items=d.items.filter(active),recs=(kind,parent)=>s.records.filter(x=>active(x)&&x.kind===kind&&(parent===undefined||x.parent===parent));
 const lookup=(data,id)=>[...data.items,...cState(data).records,...data.directions].find(x=>x.id===id);
 const update=fn=>p.writeData(data=>fn(data,cState(data)));
 const patch=(x,o)=>update(data=>{const y=lookup(data,x.id);if(!y||JSON.stringify(x)!==JSON.stringify(y))throw Error('记录已变化，请刷新');Object.assign(y,o)});
 const status=(list,state)=>{if(!list.length)return new Notice('请先选择记录');
  const perform=async()=>{await update((data,st)=>{
   for(const x of list){
    const y=lookup(data,x.id);if(!y||y.cStatus!==x.cStatus)throw Error('记录已变化');
    if(state==='purge'){
     if(y.cStatus!=='trash')throw Error('仅能清空已删除记录');
     if(tasks.some(t=>t.itemId===x.id||t.direction===x.id)||[...data.items,...st.records].some(t=>t.parent===x.id||t.direction===x.id||t.book===x.id||t.lists?.includes(x.id)||t.chapter===x.id)||f.logs.some(l=>l.book===x.id)||f.active?.book===x.id)throw Error('仍有关联记录，请先解除关联或保留在回收站');
     for(const arr of [data.items,st.records,data.directions]){const i=arr.indexOf(y);if(i>=0)arr.splice(i,1)}
    }else{y.cStatus=state==='restore'?y.cBefore||'':state;if(state==='trash')y.cBefore=x.cStatus||'';else delete y.cBefore}
   }
  });u.ids.clear();u.batch=false;if(list.some(x=>[u.project,u.book].includes(x.id))){u.project='';u.book='';u.tab=0}await refresh()};
  if(state==='trash'||state==='purge')confirm(list.slice(0,5).map(x=>x.name).join('、')+'（共 '+list.length+' 项）\n'+(state==='purge'?'永久删除工作台记录，无法撤销。':'可从工作台设置恢复。关联任务、笔记、计时和外部数据会保留。'),perform,state==='purge'?'彻底删除':'移入回收站');else return perform()
 };
 const menu=(a,x,edit,extra=[])=>{
  if(u.batch){const n=input(a,'checkbox','',x.name);n.checked=u.ids.has(x.id);n.onchange=()=>n.checked?u.ids.add(x.id):u.ids.delete(x.id);return}
  const b=B(a,'···',()=>{const {a,close}=popup(x.name);
   for(const [t,fn] of [['编辑',edit],...extra,['归档',()=>status([x],'archive')],['删除',()=>status([x],'trash')]])B(div(a,'row'),t,()=>{close();return fn()},t==='删除'?'danger':'')
  });b.setAttribute('aria-label',x.name+' 的操作')
 };
 const batch=(a,list)=>{if(!list.length&&!u.batch)return;const r=div(a,'flex');B(r,u.batch?'结束选择':'批量管理',()=>{u.batch=!u.batch;u.ids.clear();return refresh()});
 if(u.batch){B(r,'全选',()=>{u.ids=new Set(list.map(x=>x.id));return refresh()});for(const [t,k]of [['归档','archive'],['删除','trash']])B(r,t,()=>status(list.filter(x=>u.ids.has(x.id)),k),'soft')}};
 const opts=arr=>[['','未选择'],...arr.map(x=>[x.id,x.name])];
 const books=recs('书籍'),lists=recs('书单');
 const edit=(kind,parent='',x={},initial={})=>{
  const z={...initial,...x},spec=[['name',kind==='书籍'?'书名':'标题',z.name]];
  const field=(k,t,def='',type)=>spec.push([k,t,z[k]??def,type]);
  if(kind==='书籍'){
   field('author','作者');field('edition','出版社 / 版本 / ISBN');field('source','来源','纸质书',['纸质书','微信读书','双版本']);field('state','阅读状态','在读',['在读','想读','已读','搁置','重读']);field('total','纸书总页数','','number');field('at','当前页码','','number');field('pct','微信读书进度 %','','number');field('cover','封面图片在库内的路径');for(const l of lists)field('list_'+l.id,'书单 · '+l.name,z.lists?.includes(l.id)?'加入':'不加入',['加入','不加入']);
  }else if(kind==='阅读记录'||kind==='摘录笔记'){
   field('book','书籍',kind&&u.book||'',opts(books));field('source','来源','纸质书',['纸质书','微信读书']);field('at','页码或章节');if(kind==='阅读记录')field('mins','补记分钟数（已计时请留空）','','number')
  }else if(kind==='文献管理'||kind==='史料管理'){
   field('author',kind==='文献管理'?'作者、出版信息':'出处、馆藏、索书号');field('state','状态',kind==='文献管理'?'待读':'待查',kind==='文献管理'?['待读','在读','已读','已做笔记']:['待查','已获取','待整理','已整理']);field('book','关联阅读书房','',opts(books));field('chapter','关联章节','',opts(recs('论文写作',parent)))
  }else if(kind==='论文写作'){field('order','章节顺序',recs(kind,parent).length+1,'number');field('pct','完成度 %',0,'number')}
  else if(kind==='研究日志'){field('next','下次从哪里开始')}
  else if(kind==='导师反馈'||kind==='问题与想法'){field('state','状态','待处理',['待处理','进行中','已解决']);field('chapter','关联章节','',opts(recs('论文写作',parent)))}
  else if(kind==='知识卡')field('category','分类','经典著作',['经典著作','法律常识','人际策略','其他']);
  field('date','日期',today,'date');field('body',kind==='研究日志'?'已完成内容和待解决问题':'笔记 / 说明','','area');field('link','资料入口 · [[笔记名]] 或网址');
  form((x.id?'编辑':'新建')+kind,spec,async o=>{
   for(const k of ['total','pct','mins','order'])if(o[k]&&(!Number.isFinite(+o[k])||+o[k]<0||k==='pct'&&+o[k]>100))throw Error('请检查数字范围');
   if(kind==='书籍'&&(+o.at<0||+o.total&&+o.at>+o.total))throw Error('请检查页码');
   if(kind==='阅读记录'&&o.book&&!books.some(b=>b.id===o.book))throw Error('请重新选择书籍');
   if(kind==='书籍'){o.lists=(x.lists||[]).filter(id=>!lists.some(l=>l.id===id));for(const l of lists){if(o['list_'+l.id]==='加入')o.lists.push(l.id);delete o['list_'+l.id]}}
   if(kind==='书籍'&&o.at&&!/^\d+$/.test(o.at))throw Error('纸书页码须为整数');
   if(x.id)return patch(x,o);
   return update((data,st)=>st.records.unshift({...o,id:newId('record'),kind,parent}))
  })
 };

 const link=(a,x)=>{if(x.link)B(a,'打开资料 ↗',()=>openLink(p.app,x.link),'soft')};
 const records=(kind,parent='',filter=()=>true)=>{
  let list=recs(kind,parent).filter(filter);
  list.sort((a,b)=>kind==='论文写作'?a.order-b.order:(b.date||'').localeCompare(a.date||''));
  const r=head(m);B(r,'＋ '+kind,()=>edit(kind,parent,{},kind==='知识卡'&&u.tab>0&&u.tab<4?{category:['','经典著作','法律常识','人际策略'][u.tab]}:{}),'primary');
  const search=input(r,'search',u.query,'搜索');search.placeholder='搜索标题、状态、笔记';
  const target=div(m,'');function draw(){target.replaceChildren();const visible=list.filter(x=>Object.values(x).join(' ').toLowerCase().includes(search.value.toLowerCase()));batch(target,visible);
   if(!visible.length)small(target,'暂无匹配记录');
   for(const x of visible){
    const row=div(target,'row'),body=div(row,'grow');
    B(body,x.name,()=>edit(kind,parent,x),'plain');
    small(body,[x.date,x.author,x.category,x.state,x.source,lookup(d,x.book)?.name,x.at,x.mins?x.mins+' 分钟':'',lookup(d,x.chapter)?.name].filter(Boolean).join(' · '));
    if(x.pct){small(body,x.pct+'%');meter(body,+x.pct)}
    if(x.body||x.next){const more=el(body,'details');el(more,'summary','muted',x.next?'下一步 · '+x.next:'展开内容');div(more,'text',x.body)}
    link(body,x);if(x.book&&books.some(b=>b.id===x.book))B(body,'查看书籍',()=>go(4,{book:x.book}));
    if(kind==='研究日志')B(body,'复制交接',()=>navigator.clipboard.writeText([x.name,x.date,x.body,x.next].join('\n')));
    menu(row,x,()=>edit(kind,parent,x),[['安排为任务',()=>taskForm(lookup(d,parent),{title:x.next||x.name,date:today})]])
   }
  }search.oninput=()=>{u.query=search.value;draw()};draw()
 };
 const taskForm=(x,initial={})=>new TaskModal(p,v,null,x?.id||'',x?.direction||'',{date:v.date,...initial}).open();
 const taskRow=(a,t)=>{
  const r=div(a,'row'),cb=input(r,'checkbox','',t.title);cb.className='check';cb.checked=t.done;
  cb.onchange=async()=>{cb.disabled=true;try{await p.updateTask(t,{done:cb.checked});await refresh()}catch(e){new Notice(e.message);cb.checked=t.done}finally{cb.disabled=false}};
  const text=div(r,'grow');B(text,t.title,()=>new TaskModal(p,v,t).open(),'plain'+(t.done?' done':''));
  small(text,[t.itemName||t.category,t.date!==v.date?t.date:''].filter(Boolean).join(' · '));small(r,t.time||'');
  B(r,'···',()=>{const {a,close}=popup(t.title);v.taskRow(a,t);B(a,'编辑 / 删除提醒事项',()=>{close();new TaskModal(p,v,t).open()},'soft')});
 };
 const taskList=(a,ts)=>{
  const todo=ts.filter(t=>!t.done).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'));
  for(const [i,name] of ['上午','下午','晚上','全天'].entries()){
   const list=todo.filter(t=>(!t.time?3:t.time<'12:00'?0:t.time<'18:00'?1:2)===i);
   if(list.length){small(a,name+'  ·  '+list.length);list.forEach(t=>taskRow(a,t))}
  }
  if(!todo.length)small(a,'暂无待办');
  const done=ts.filter(t=>t.done);
  if(done.length){const more=el(a,'details');el(more,'summary','muted','已完成 '+done.length+' 项');done.forEach(t=>taskRow(more,t))}
 };
 const localStart=(name,group,book)=>{if(p.ti?.active)throw Error('请先结束 TiTi 计时');return focusRun(p,g=>startFocus(g,{title:name,group,key:book?'book:'+book:'free:'+name,book}))};
 const clock=a=>{
  const r=head(a);h(r,'今日计时');const act=f.active||p.ti?.active;
  if(act){
   const live=div(a,'flex'),label=el(live,'strong');v.tickFocus=()=>label.textContent=(act.title||act.name)+' '+(act.start?focusTime(Math.max(0,Date.now()-act.start)):'');v.tickFocus();
   B(r,'结束并保存',()=>f.active?finishFocus(p,f.active):commandClock(p,act.name,act),'primary')
  }else{
   v.tickFocus=null;
   B(r,'▷ 开始计时',()=>{const {a,close}=popup('开始计时');B(a,'工作台计时',()=>{close();form('工作台计时',[['name','项目名称','看书']],o=>localStart(o.name,o.name))},'primary');B(a,'TiTi 计时',()=>{close();chooseClock(v)});for(const x of items)B(div(a,'row'),x.name,()=>{close();return localStart(x.name,x.name)})},'soft')
  }
  const date=head(a);el(date,'strong','',today.replaceAll('-','.'));const week=div(date,'flex');
  'Mon Tue Wed Thu Fri Sat Sun'.split(' ').forEach((t,i)=>el(week,'small',i===(new Date().getDay()+6)%7?'tag':'',t));
  const data=cSummary(p,today),groups=[...data.groups].sort((a,b)=>b[1]-a[1]);
  const title=small(a,'TimeLine');title.style.textAlign='center';
  const plot=div(a,'plot'),hours=div(a,'hours');
  for(let j=0;j<24;j++)el(hours,'span','',String((j+5)%24));
  const base=+new Date(today+'T00:00:00'),hr=3600000;
  const color=k=>cColors[groups.findIndex(g=>g[0]===k)%cColors.length];
  let longest=0;
  for(const l of data.lines){
   if(!l.ms)continue;longest=Math.max(longest,l.ms);
   const end=Math.min(l.end,base+24*hr),begin=end-l.ms;
   for(const [from,to,off]of [[0,5,19],[5,24,-5]]){
    const lo=Math.max(from,(begin-base)/hr),hi=Math.min(to,(end-base)/hr);if(hi<=lo)continue;
    const bar=el(plot,'i');Object.assign(bar.style,{left:(lo+off)*100/24+'%',width:(hi-lo)*100/24+'%',height:Math.max(5,Math.min(96,l.ms/hr*75))+'%',background:color(l.group)});bar.title=l.title+' · '+focusTime(l.ms)
   }
  }
  const sum=div(a,'sum'),left=div(sum,'scroll'),right=div(sum,'nums');let offset=0,segments=[];
  for(const [name,ms] of groups){const line=div(left,'row');el(line,'i','dot').style.background=color(name);div(line,'grow',name);small(line,focusTime(ms));const next=offset+100*ms/data.total;segments.push(color(name)+' '+offset+'% '+next+'%');offset=next}
  if(!groups.length)small(left,'还没有已结束的计时');
  for(const [k,n] of [['Total',data.total],['Max',longest]]){small(right,k);el(right,'b','',focusTime(n))}
  div(right,'ring').style.background=segments.length?'conic-gradient('+segments.join(',')+')':'#eee4de';
  if(p.tiError)small(left,'TiTi 暂未刷新');B(left,'专注日志 ›',()=>go(5))
 };
 const calendar=(a,month,count)=>{
  const r=head(a),base=u.date.slice(0,7)+'-01';
  const move=n=>{const dt=new Date(base+'T12:00:00');dt.setMonth(dt.getMonth()+n);u.date=month?localDate(dt):shiftDate(u.date,n*7);return refresh()};
  B(r,'‹',()=>move(-1));const day=input(r,'date',u.date,'选择日期');day.onchange=()=>{if(day.value){u.date=day.value;refresh()}};B(r,'今天',()=>{u.date=today;return refresh()});B(r,'›',()=>move(1));
  const g=div(a,'calendar');for(const n of '一二三四五六日')small(g,n);
  const start=month?base:u.date,first=shiftDate(start,-((new Date(start+'T12:00:00').getDay()+6)%7));
  for(let i=0;i<(month?42:7);i++){
   const day=shiftDate(first,i);if(month&&day.slice(0,7)!==base.slice(0,7)){div(g);continue}
   const b=B(g,String(+day.slice(-2)),()=>{u.date=day;return refresh()},day===u.date?'active':'');small(b,count(day)||'·')
  }
 };
 const openProject=x=>go(2,{project:x.id});
 const projectMenu=(r,x)=>menu(r,x,()=>new ItemModal(p,v,x).open(),[
  ['复制项目基本信息',()=>p.saveItem({...x,id:'',name:x.name+'（副本）',cType:cType(x)})],
  ['移动到其他方向',()=>form('移动项目',[['direction','所属方向',x.direction,getGroups(d).map(g=>[directionId(d,g),g])]],o=>p.saveItem({...x,...o}))],
  ['添加任务',()=>taskForm(x)]]);
 const projectTop=x=>{
  const r=head(m);B(r,'‹ 返回项目管理',()=>go(2));projectMenu(r,x);el(m,'h1','',x.name);
  small(m,[directionName(d,x.direction),cType(x),x.dueDate?'目标 '+x.dueDate:''].filter(Boolean).join(' · '));link(m,x);div(m,'sp')
 };
 const projectTasks=(x,a)=>{const r=head(a);h(r,'项目任务');B(r,'＋ 任务',()=>taskForm(x),'soft');taskList(a,tasks.filter(t=>t.itemId===x.id))};
 const resume=(x,a)=>{
  const logs=recs('研究日志',x.id),recent=logs[0];
  small(a,'上次做到哪里'+(recent?'  ·  '+recent.date:''));h(a,recent?.name||x.stage||'尚未记录进度');
  if(recent)el(a,'p','text',recent.body);const next=recent?.next||x.next;
  if(next){el(a,'p','text','下一步　'+next);B(a,'安排为任务',()=>taskForm(x,{title:next,date:x.nextDate||today,time:x.nextTime||''}),'soft')}
  if(cType(x)==='科研项目')B(a,'更新交接',()=>edit('研究日志',x.id),'primary');
  B(a,'编辑进度',()=>new ItemModal(p,v,x).open())
 };
 const groups=getGroups(d).filter(g=>!d.directions.find(x=>x.name===g&&x.cStatus));
 const navLabels=cPages;
 h(side,'我的工作台');for(const [i,t] of navLabels.entries()){
  if(i===0||i===2)small(side,i?'成长与工作':'日常');
  if(i===7){div(side,'grow');B(side,'知识库 ↗',()=>p.app.workspace.openLinkText('首页','',true))}
  B(side,t,()=>go(i),u.page===i?'active':'')
 }
 v.date=u.page===0?today:u.date;
 if(u.page===0){
  const ts=tasks.filter(t=>t.date===today),n=ts.filter(t=>t.done).length;
  metrics([['当日任务',ts.length],['已经完成',n],['待完成',ts.length-n]]);
  const pair=div(m,'pair'),a=el(pair,'section'),r=head(a);h(r,'待办事项');B(r,'全部日程 ›',()=>go(1));
  taskList(div(a,'scroll'),ts);B(a,'⊕  新建提醒事项',()=>taskForm(),'soft');
  const right=el(pair,'section');v.redrawTi=()=>{right.replaceChildren();clock(right)};v.redrawTi();return
 }
 if(u.page===1){
  top('日程计划','任务',()=>taskForm());tabs(m,['周视图','月视图','近期计划','已完成','无日期','同步与计时']);
  const a=card(m);
  if(u.tab===2){const ls=plannedEntries(items).filter(e=>e.date<=shiftDate(today,7));if(!ls.length)small(a,'未来 7 天暂无项目计划');for(const e of ls)B(div(a,'row'),e.date+' · '+e.item.name+' · '+e.title,()=>openProject(e.item));h(a,'此前未完成');taskList(a,tasks.filter(t=>!t.done&&t.date&&t.date<today));return}
  if(u.tab<2)calendar(a,u.tab===1,date=>{const n=tasks.filter(t=>t.date===date).length;return n?n+' 项':''});
  const selectGroup=select(a,[['','全部方向'],...groups.map(g=>[g,g])],u.filter);selectGroup.onchange=()=>{u.filter=selectGroup.value;refresh()};
  let ls=tasks.filter(t=>(!u.filter||u.filter===t.category)&&(u.tab===3?t.done:u.tab===4?!t.date:t.date===u.date));
  if(u.tab===5)ls.forEach(t=>v.taskRow(a,t));else if(u.tab===3)ls.forEach(t=>taskRow(a,t));else taskList(a,ls);
  if(!ls.length&&[3,5].includes(u.tab))small(a,'暂无记录');return
 }

 if(u.page===2){
  const x=items.find(y=>y.id===u.project);
  if(x){
   projectTop(x);
   if(cType(x)==='科研项目'){
    tabs(m,cResearch);
    if(u.tab){records(cResearch[u.tab],x.id);return}
    const chapters=recs('论文写作',x.id).sort((a,b)=>a.order-b.order),pending=recs('史料管理',x.id).filter(t=>t.state==='待查');
    metrics([['项目待办',tasks.filter(t=>t.itemId===x.id&&!t.done).length],['论文章节',chapters.length],['待查史料',pending.length]]);
    resume(x,card(m,'box'));
    const g=div(m,'grid');projectTasks(x,card(g));const b=card(g);
    h(b,'章节进度');for(const ch of chapters){B(b,ch.name+' · '+ch.pct+'%',()=>edit(ch.kind,x.id,ch));meter(b,+ch.pct)}
    B(b,'＋ 论文章节',()=>edit('论文写作',x.id),'soft');
    const a=card(g);h(a,'待查史料');for(const t of pending)B(div(a,'row'),t.name,()=>edit(t.kind,x.id,t));B(a,'查看史料 ›',()=>sub(2));
    const plan=card(g);h(plan,'研究日程');for(const e of plannedEntries([x]))div(plan,'row',e.date+' · '+e.title);B(plan,'设置时间',()=>new ItemModal(p,v,x).open());return
   }
   resume(x,card(m,'box'));projectTasks(x,card(m));if(cType(x)==='学习项目')B(m,'进入学习中心 ›',()=>go(3,{project:x.id}));return
  }
  top('项目管理','新建项目',()=>new ItemModal(p,v).open());tabs(m,['进行中','各方向推进','已归档','回收站']);
  if(u.tab>=2){bin(d.items.filter(x=>x.cStatus===(u.tab===2?'archive':'trash')));return}
  if(u.tab===1){
   B(m,'＋ 新建方向',()=>new DirectionModal(p,v).open(),'soft');const g=div(m,'grid');
   for(const t of groups){const id=directionId(d,t),summary=summaryFor(tasks,items,id),a=card(g),r=head(a);h(r,t);
    const custom=d.directions.find(y=>y.id===id);if(custom)menu(r,custom,()=>form('编辑方向',[['name','方向名称',t]],o=>{if(getGroups(d).some(n=>n!==t&&sameName(n,o.name)))throw Error('已有同名方向');return patch(custom,{name:itemName(o.name)})}));
    small(a,summary.items.length+' 个项目 · '+summary.pending+' 项待办');for(const item of summary.items)B(div(a,'row'),item.name,()=>openProject(item));
    B(a,'＋ 添加项目',()=>new ItemModal(p,v,null,id).open(),'soft')
   }return
  }
  const choices=['全部',...groups,'未分类'];tabs(m,choices,Math.max(0,choices.indexOf(u.filter)),i=>{u.filter=i?choices[i]:'';u.ids.clear();return refresh()});
  const list=items.filter(x=>!u.filter||(u.filter==='未分类'?!x.direction:directionName(d,x.direction)===u.filter));batch(m,list);const g=div(m,'grid');
  for(const t of list){const a=card(g),r=head(a);div(r,'tag',directionName(d,t.direction)+' · '+cType(t));projectMenu(r,t);
   const b=B(a,t.name,()=>openProject(t),'plain');b.style.font='600 18px/2 "Songti SC",serif';
   small(a,t.stage||'尚未记录进度');const ts=tasks.filter(l=>l.itemId===t.id),n=ts.filter(l=>l.done).length;
   meter(a,n/(ts.length||1)*100);small(a,'任务完成 '+n+' / '+ts.length+(t.dueDate?' · '+t.dueDate+' 截止':''));
   if(t.next)div(a,'row','下一步　'+t.next);
   B(a,cType(t)==='科研项目'?'进入科研工作台 ›':'项目详情 ›',()=>openProject(t))
  }if(!list.length)small(m,'没有符合条件的项目');return
 }
 if(u.page===3){
  top('学习中心','学习项目',()=>new ItemModal(p,v,null,'语言学习').open());
  const courses=items.filter(x=>cType(x)==='学习项目'),x=courses.find(t=>t.id===u.project)||courses.find(t=>t.id==='study-1')||courses[0];if(!x)return small(m,'请先添加一门课程');
  tabs(m,courses.map(t=>t.name),courses.indexOf(x),i=>go(3,{project:courses[i].id}));
  const a=card(m,'box'),r=head(a);h(r,x.name);projectMenu(r,x);el(a,'p','',x.stage||x.next||'尚未记录进度');link(a,x);
  const checks=recs('学习打卡',x.id),check=checks.find(y=>y.date===today);
  if(x.id==='study-1'){
   const region=card(m);v.reloadKorean=async()=>{const panel=document.createElement('div');try{await inlineStudy(v,panel)}catch(e){small(panel,e.message)}region.replaceChildren(panel)};await v.reloadKorean()
  }else{
   const start=shiftDate(today,-((new Date().getDay()+6)%7));const cal=div(a,'calendar');
   for(let i=0;i<7;i++){const date=shiftDate(start,i),z=checks.find(y=>y.date===date);B(cal,'周'+'一二三四五六日'[i]+(z?' ✓':''),()=>z?status([z],'trash'):edit('学习打卡',x.id,{}, {date,name:x.name}),z?'active':'')}
   B(a,check?'查看今日打卡':'今日打卡',()=>edit('学习打卡',x.id,check||{},{name:x.name}),'soft')
  }
  projectTasks(x,card(m));records('学习打卡',x.id);return
 }
 if(u.page===4){
  const x=books.find(b=>b.id===u.book),read=recs('阅读记录'),notes=recs('摘录笔记');
  const times=id=>[...read.filter(t=>t.book===id).map(t=>[t.date,+t.mins||0]),...f.logs.filter(l=>l.book===id).map(l=>[localDate(new Date(l.start)),(l.end-l.start)/60000])];
  const minutes=(id,date)=>Math.round(times(id).filter(t=>!date||t[0]===date).reduce((n,t)=>n+t[1],0));
  const pct=b=>b.source!=='微信读书'&&+b.total?Math.round(100*b.at/b.total):+b.pct||0;
  const readBook=b=>f.active?.book===b.id?finishFocus(p,f.active):localStart(b.name,'看书',b.id);
  const bookMenu=(r,b)=>menu(r,b,()=>edit('书籍','',b),[['记录阅读',()=>edit('阅读记录','',{}, {book:b.id,name:b.name})],['添加摘录',()=>edit('摘录笔记','',{}, {book:b.id,name:b.name})]]);
  if(x){
   B(m,'‹ 我的书架',()=>go(4));const r=top(x.name);bookMenu(r,x);
   B(r,x.wrId?'更新微信读书':'关联微信读书',()=>wrDialog(v,x),'soft');
   if(x.wrId){small(m,'微信读书 · '+x.wrSync+(Number.isFinite(x.wrSeconds)?' · 累计 '+focusTime(x.wrSeconds*1000)+'（单独显示，不重复计入本地计时）':''));if(x.wrLink)B(m,'打开阅读 ↗',()=>openLink(p.app,x.wrLink))}
   const a=card(m,'box');small(a,[x.author,x.edition,x.state,x.source].filter(Boolean).join(' · '));
   if(x.source!=='微信读书')div(a,'row','纸书 · '+(x.at||0)+' / '+(x.total||'未填')+' 页');
   if(x.source!=='纸质书')div(a,'row','微信读书 · '+(x.wrId&&!x.pct?'待同步':(x.pct||0)+'%'));
   meter(a,pct(x));small(a,'累计 '+minutes(x.id)+' 分钟');if(x.body)div(a,'text',x.body);
   B(a,f.active?.book===x.id?'结束阅读':'▷ 开始阅读',()=>readBook(x),'primary');B(a,'记录进度',()=>edit('书籍','',x),'soft');link(a,x);
   tabs(m,['阅读记录','摘录笔记','关联研究']);if(u.tab===2){for(const t of s.records.filter(t=>active(t)&&t.parent&&t.book===x.id)){const proj=items.find(i=>i.id===t.parent);if(proj)B(div(m,'row'),proj.name+' · '+t.name,()=>openProject(proj))}return}
   records(u.tab?'摘录笔记':'阅读记录','',t=>t.book===x.id);return
  }
  const bar=top('阅读书房'),actions=div(bar,'flex');
  const full=B(actions,'↻ 同步全部',()=>{if(!wrKey(p))return wrDialog(v);if(p.wrBulkBusy)return new Notice('已有导入正在执行');return wrSyncAll(p)},'primary');
  full.title='读取全部电子书（含私密书），更新进度并补充划线和想法。不回写微信读书。';
  B(actions,'连接微信读书',()=>wrDialog(v),'soft');B(actions,'＋ 添加书籍',()=>edit('书籍'),'soft');
  const panel=div(m,'head'),msg=small(panel,''),stop=B(panel,'停止同步',()=>{if(p.wrAll?.running){p.wrAll.cancel=true;msg.textContent='正在保存已完成的部分…'}},'soft');
  msg.setAttribute('aria-live','polite');
  v.wrPaint=()=>{const j=p.wrAll;panel.style.display=j?'flex':'none';full.disabled=!!j?.running;full.textContent=j?.running?'同步中…':'↻ 同步全部';stop.style.display=j?.running?'':'none';msg.textContent=j?.text||''};v.wrPaint();
  tabs(m,['我的书架','阅读日历','摘录笔记','主题书单','阅读统计']);
  if(u.tab===1){const a=card(m);calendar(a,true,date=>{const n=books.reduce((n,b)=>n+minutes(b.id,date),0);return n?n+'分':''});for(const b of books)if(minutes(b.id,u.date))B(div(a,'row'),b.name+' · '+minutes(b.id,u.date)+' 分钟',()=>go(4,{book:b.id}));records('阅读记录',undefined,t=>t.date===u.date);return}
  if(u.tab===2){records('摘录笔记');return}
  if(u.tab===3){B(m,'＋ 新建书单',()=>edit('书单'),'primary');batch(m,lists);for(const l of lists){const r=div(m,'row');B(r,l.name+' · '+books.filter(b=>b.lists?.includes(l.id)).length+' 本',()=>go(4,{scope:l.id}));menu(r,l,()=>edit('书单','',l))}return}
  if(u.tab===4){metrics([['阅读分钟',books.reduce((n,b)=>n+minutes(b.id),0)],['已读',books.filter(b=>b.state==='已读').length],['摘录',notes.length]]);for(const b of [...books].sort((a,b)=>minutes(b.id)-minutes(a.id)))B(div(m,'row'),b.name+' · '+minutes(b.id)+' 分钟',()=>go(4,{book:b.id}));return}
  const last=[...f.logs].reverse().find(l=>l.book);const recent=books.find(b=>b.id===f.active?.book)||books.find(b=>b.id===last?.book&&b.state==='在读')||books.find(b=>b.state==='在读');
  if(recent){const a=card(m,'box');small(a,'继续阅读 · '+recent.source);h(a,recent.name);meter(a,pct(recent));B(a,f.active?.book===recent.id?'结束阅读':'▷ 开始阅读',()=>readBook(recent),'primary');B(a,'记录进度',()=>edit('书籍','',recent));B(a,'查看书籍 ›',()=>go(4,{book:recent.id}))}
  const r=head(m);const source=select(r,['全部来源','纸质书','微信读书','双版本'].map(t=>[t,t]),u.filter||'全部来源'),state=select(r,['全部状态','在读','想读','已读','搁置','重读'].map(t=>[t,t]),u.state||'全部状态');
  source.onchange=state.onchange=()=>{u.filter=source.value;u.state=state.value;refresh()};
  const query=input(r,'search',u.query,'书名或作者');query.placeholder='搜索书名或作者';query.onchange=()=>{u.query=query.value;refresh()};
  B(r,u.list?'封面':'列表',()=>{u.list=!u.list;return refresh()});
  if(u.scope)B(r,'清除书单筛选',()=>go(4));
  const list=books.filter(b=>(!u.scope||b.lists?.includes(u.scope))&&(source.value==='全部来源'||source.value===b.source||b.source==='双版本')&&(state.value==='全部状态'||state.value===b.state)&&(b.name+b.author).includes(u.query||''));
  batch(m,list);const g=div(m,u.list?'':'shelf');
  for(const [i,b]of list.entries()){const a=div(g,u.list?'row':'');const cover=B(a,b.name,()=>go(4,{book:b.id}),u.list?'plain':'cover');
   if(!u.list){cover.style.backgroundColor=['#e3cfb6','#7e3b2f','#d8d9cc','#273b47'][i%4];cover.style.color=i%2?'#fff1de':'#50372d';el(cover,'span','',b.author);
   const img=b.cover&&p.app.vault.getAbstractFileByPath(b.cover);if(img&&/^(png|jpg|jpeg|webp)$/i.test(img.extension)){cover.replaceChildren();cover.style.padding='0';const pic=el(cover,'img');pic.src=p.app.vault.getResourcePath(img);pic.alt=b.name;pic.style.cssText='width:100%;height:100%;object-fit:cover'}}
   const row=head(a);small(row,b.source+' · '+(b.wrId&&!b.pct?'待同步':pct(b)+'%'));bookMenu(row,b);meter(a,pct(b))}
  if(!list.length)small(m,'暂无书籍。可添加纸质书或手动登记微信读书版本。');return
 }

 function bin(list){
  if(!list.length)small(m,'暂无记录');
  for(const x of list){
   const r=div(m,'row');div(r,'grow',x.name+' · '+(x.kind|| (d.items.includes(x)?cType(x):'方向')));
   B(r,'恢复',()=>status([x],x.cStatus==='trash'?'restore':''),'soft');
   if(x.cStatus==='trash')B(r,'彻底删除',()=>status([x],'purge'),'danger')
  }
 }
 if(u.page===5){
  top('专注统计');v.tiSource??='both';focusDashboard(v,m,tasks);return
 }
 if(u.page===6){
  top('知识积累');const labels=['全部','经典著作','法律常识','人际策略','前天回顾','库内笔记'];tabs(m,labels);
  if(u.tab===5){const files=p.app.vault.getMarkdownFiles().filter(x=>/^(整理\/12-Notes\/|输入\/知识积累\/)/.test(x.path));
   const q=input(m,'search','','检索库内笔记'),a=div(m);q.placeholder='检索标题';q.oninput=()=>{a.replaceChildren();for(const file of files.filter(x=>x.basename.includes(q.value)))B(div(a,'row'),file.basename,()=>p.app.workspace.openLinkText(file.path,'',true))};q.oninput();return}
  records('知识卡',undefined,x=>!u.tab||(u.tab===4?x.date===shiftDate(today,-2):x.category===labels[u.tab]));return
 }
 top('工作台设置');tabs(m,['同步与数据','已归档','回收站','原版工具']);
 if(u.tab===3){v.legacy=true;v.desk.tab=0;return v.renderLegacy()}
 if(u.tab===1)return bin(all.filter(x=>x.cStatus==='archive'));
 if(u.tab===2){
  bin(all.filter(x=>x.cStatus==='trash'));
  for(const rec of s.removed){
   const row=div(m,'row');div(row,'grow',rec.title+' · '+(rec.log?'计时':'提醒事项'));
   B(row,'恢复',()=>confirm('恢复 '+rec.title+(rec.task?'。保存后可能同步至提醒事项。':''),async()=>{
    if(rec.task){
     const file=p.app.vault.getAbstractFileByPath(TASK_PATH);if(!file)throw Error('未找到待办收件箱');
     await p.app.vault.process(file,text=>{
      const t=rec.task;if(parseTasks(text).some(l=>t.id&&l.id===t.id||l.raw===t.raw))throw Error('任务已经存在，请检查日程');
      const lines=text.split('\n'),at=Math.min(lines.length,Math.max(0,t.line-(t.metaRaw?1:0)));
      lines.splice(at,0,...[t.metaRaw,t.raw].filter(Boolean));const result=lines.join('\n');
      if(!parseTasks(result).some(l=>l.raw===t.raw&&l.project===t.project))throw Error('原位置已改变，请手动核对任务原文');
      return result
     });p.requestReminderSync()
    }
    await update((data,st)=>{if(rec.log)addFocus(focusState(data),rec.log);st.removed=st.removed.filter(l=>l.id!==rec.id)})
   },'恢复'));
   B(row,'彻底删除',()=>confirm('不可恢复该备份。',()=>update((data,st)=>{st.removed=st.removed.filter(l=>l.id!==rec.id)}),'彻底删除'),'danger')
  }
  for(const key of s.hidden){const r=div(m,'row');small(r,'TiTi 已隐藏 · '+JSON.parse(key)[2]);B(r,'重新显示',()=>update((data,st)=>{st.hidden=st.hidden.filter(k=>k!==key)}))}
  return
 }
 const sync=card(m);h(sync,'提醒事项');v.syncLabel=small(sync,await p.syncStatus());B(sync,'检查同步',()=>v.updateSyncStatus());B(sync,'打开 Remindian',()=>p.openSyncApp());
 const auto=el(sync,'label','flex'),cb=input(auto,'checkbox','','自动启动同步');cb.checked=d.autoLaunchRemindian!==false;cb.onchange=()=>update(data=>data.autoLaunchRemindian=cb.checked);el(auto,'span','','保存任务时后台启动同步工具');
 B(sync,'任务原文 ↗',()=>p.app.workspace.openLinkText(TASK_PATH,'',true));B(sync,'知识库 ↗',()=>p.app.workspace.openLinkText('首页','',true));
 const other=card(m);h(other,'外部资料');B(other,'连接微信读书',()=>wrDialog(v),'soft');small(other,'微信读书可按书导入进度与笔记。Zotero 可手动关联资料链接。');
 focusDashboard(v,m,tasks)
}
function cLogActions(v,row,l){
 const p=v.plugin,local=focusState(p.data).logs.find(t=>t.id===l.id&&t.start===l.start&&t.end===l.end&&t.source===l.source);
 const modal=new Modal(p.app),a=modal.contentEl;
 const run=fn=>async()=>{try{await p.writeData(fn);modal.close()}catch(e){new Notice(e.message)}};
 if(!local){if(l.source)button(row,'隐藏',()=>{modal.open();el(a,'p','','只在工作台隐藏此段计时，保留 TiTi 原记录。');button(a,'确认隐藏',run(d=>cState(d).hidden.push(cRemote(l))))});return}
 button(row,'编辑 / 删除',()=>{
  modal.open();el(a,'h2','','本地计时');
  const fields=[l.start,l.end].map((n,i)=>{el(a,'p','',i?'结束':'开始');const x=input(a,'datetime-local',localDate(new Date(n))+'T'+new Date(n).toTimeString().slice(0,8),'计时');x.step=1;return x});
  el(a,'p','','标题');const name=input(a,'text',local.title,'标题');
  const take=d=>{const f=focusState(d),i=f.logs.findIndex(x=>JSON.stringify(x)===JSON.stringify(local));if(i<0)throw Error('记录已变化');f.logs.splice(i,1);return f};
  button(a,'保存',run(d=>{if(!name.value.trim())throw Error('请填写标题');addFocus(take(d),{...local,title:name.value.trim(),start:Date.parse(fields[0].value),end:Date.parse(fields[1].value)})}));
  button(a,'移入回收站',run(d=>{take(d);cState(d).removed.push({id:newId('undo'),title:local.title,log:local})}),'mod-warning')
 })
}


class WorkbenchView extends ItemView{
 constructor(leaf,plugin){super(leaf);this.plugin=plugin;this.date=localDate();this.filter='';this.showOverdue=false;this.projectDirection='';this.itemFilter='';this.queue=Promise.resolve();}
 async updateSyncStatus(){const label=this.syncLabel;if(label?.isConnected)label.textContent=await this.plugin.syncStatus();}
 getViewType(){return VIEW;}getDisplayText(){return '我的工作台';}getIcon(){return 'panels-top-left';}async onOpen(){await this.refresh();}
 refresh(){this.queue=this.queue.catch(()=>{}).then(()=>this.render()).catch(e=>new Notice('工作台：'+e.message));return this.queue;}
 taskRow(parent,task){const row=el(parent,'div','yuw-task'+(task.done?' is-done':''));row.setAttribute('data-task-id',task.id||'line-'+task.line);const cb=input(row,'checkbox','','完成任务：'+task.title);cb.checked=task.done;cb.addEventListener('change',async()=>{cb.disabled=true;try{await this.plugin.updateTask(task,{done:cb.checked});}catch(e){cb.checked=task.done;new Notice(e.message);}finally{cb.disabled=false;}});const desc=el(row,'div','yuw-task-desc');el(desc,'span','yuw-task-title',task.title);el(desc,'div','yuw-task-meta',[task.category,task.itemName||(task.missingItem?'所属项目缺失':'未归入项目'),task.date?(task.date+(task.time?' '+task.time:' · 全天')):'未设日期',task.priority!=='none'?'优先级：'+PRIORITIES[task.priority]:''].filter(Boolean).join(' · '));if(task.notes)el(desc,'p','yuw-task-note-preview',task.notes);focusTools(this,desc,task);
 const linked=tiPair(this.plugin.data,task);
 if(linked){
  const t=this.plugin.ti?.todos.find(x=>x.id===linked.remote);
  el(desc,'small','yuw-muted',!t||this.plugin.tiError||task.title.trim()!==linked.title?'TiTi 关联暂停':t.done!==task.done?'TiTi 状态不一致':'已关联 TiTi · '+t.itemName);
  if(t&&task.done!==t.done&&task.title.trim()===linked.title)button(desc,'重试同步至 TiTi',()=>queueTodo(this.plugin,task.id,this.plugin.ti?.data[0].currentGroupName),'yuw-edit');
  button(desc,'解除关联',()=>this.plugin.writeData(d=>{d.tiLinks=d.tiLinks.filter(x=>x.local!==task.id)}),'yuw-edit');
 }else if(this.plugin.data.tiReadOnly&&!task.done){
  const title=task.title.trim();
  const badge=el(desc,'small','yuw-muted');
  const check=()=>{
   const p=this.plugin;
   if(!p.ti||p.tiError){badge.textContent='TiTi 暂无法核对';return}
   const found=p.ti.todos.filter(t=>t.title.trim()===title);
   badge.textContent=found.length>1?'TiTi 有多条同名待办，请核对分组':found.length?'TiTi 同名 · '+found[0].itemName+(found[0].done?' · 已完成':' · 待办'):'';
  };
  badge.classList.add('yu-ti-match');badge.checkTi=check;check();
  const send=button(desc,'发送到 TiTi',()=>task.id?queueTodo(this.plugin,task.id,this.plugin.ti?.data[0].currentGroupName):tiSend(this.plugin,'add',title),'yuw-edit');
  const connect=button(desc,'关联同名待办',async()=>{
   const matches=(await readTiTi()).todos.filter(t=>t.title.trim()===title);
   if(matches.length===1)await pairTi(this.plugin,task,matches[0]);else new Notice('请刷新并检查同名待办');
  },'yuw-edit');
  const update=()=>{check();connect.hidden=!task.id||!!this.plugin.tiError||this.plugin.ti?.todos.filter(x=>x.title.trim()===title).length!==1;send.disabled=!!badge.textContent;send.textContent='发送到 TiTi · '+(this.plugin.ti?.data[0].currentGroupName||'未连接')};
  badge.checkTi=update;update();
  button(desc,'复制标题到 TiTi',async()=>{
   check();
   if(badge.textContent){new Notice(badge.textContent);return}
   try{await navigator.clipboard.writeText(title);new Notice('已复制标题，请在 TiTi 的 Todo 栏粘贴并添加。工作台将核对同名项。')}
   catch{new Notice('复制失败，请手动复制任务标题')}
  },'yuw-edit');
 }
 button(row,'编辑',()=>new TaskModal(this.plugin,this,task).open(),'yuw-edit');}
 async render(){
  if(this.legacy)return this.renderLegacy();
  try{await cRender(this)}catch(e){new Notice('新版工作台：'+e.message);console.error(e);await this.renderLegacy()}
 }
 async renderLegacy(){this.contentEl.classList.remove('yuC');const tasks=await this.plugin.readTasks();const groups=getGroups(this.plugin.data);if(!this.containerEl.isConnected)return;const c=this.contentEl;c.replaceChildren();c.classList.add('yuw-root');const layout=el(c,'div','yuw-layout');const side=el(layout,'aside','yuw-sidebar');el(side,'h2','','我的工作台');button(side,'返回 C 版',()=>{this.legacy=false;this.desk=null;this.refresh()});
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
  if(this.data.tiReadOnly)void pollTiTi(this);
  this.addCommand({id:'ti-access-check',name:'TiTi 辅助功能检测',callback:async()=>{
   const m=new Modal(this.app);m.open();const line=el(m.contentEl,'p','','检测中…');
   try{const result=await tiBridge({op:'inspect'});line.textContent=result==='ready'?'可以访问 TiTi 新增按钮':'请在 TiTi 打开 Todo 页'}catch(e){line.textContent=e.message}
  }});
  this.tiTest=async()=>{
   const m=new Modal(this.app);m.open();const line=el(m.contentEl,'p','','正在检测 TiTi');
   try{
    const snapshot=await readTiTi();const group=snapshot.data[0].currentGroupName;
    line.textContent='已读取 '+snapshot.todos.length+' 项，正在检查 '+group;
    const r=await clockBridge(this,{group,op:'probe'});
    line.textContent='分组 '+group+' · '+r;
    if(r!=='ready')return;
    button(m.contentEl,'新建临时待办并测试勾选与撤销',async e=>{
     e.currentTarget.disabled=true;
     const title='Yu-Test-'+Date.now().toString(36);
     line.textContent=title;
     for(const op of ['add','done','undo']){
      const t=await tiSend(this,op,title,this.ti?.todos.find(t=>t.title===title)?.id);
      line.textContent+=' · '+op+' '+(t?'已读回':this.tiResult||'失败');
      if(!t)break;
     }
    });
   }catch(e){line.textContent='检查失败 '+(e.code||e.message)}
  };this.addCommand({id:'titi-check',name:'TiTi 连接检查',callback:this.tiTest});
  this.addCommand({id:'wechat-reading',name:'连接微信读书',callback:()=>wrDialog({plugin:this})});
  this.registerInterval(window.setInterval(()=>pollTiTi(this),3000));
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
 async addTask(p){const id=newId('task'),group=this.ti?.data?.[0]?.currentGroupName;const project=this.projectForCategory(p.project);const line=makeTask(p.title,project,p.date,id,this.data?.directions||[],p.itemId||'',this.data?.items||[],p);this.writes=(this.writes||Promise.resolve()).catch(()=>{}).then(async()=>{const f=await this.ensureFile();await this.app.vault.process(f,text=>text.replace(/\s*$/,'')+(text.includes('## 工作台任务')?'\n':'\n\n## 工作台任务\n')+line+'\n');this.refreshViews();this.requestReminderSync();if(this.data.tiAutoTodos!==false)queueTodo(this,id,group);});return this.writes;}
 async deleteTask(task){
  const f=this.app.vault.getAbstractFileByPath(TASK_PATH);
  if(!f)throw Error('找不到待办收件箱');
  const snapshot={id:newId('undo'),title:task.title,task};
  await this.writeData(d=>cState(d).removed.push(snapshot));
  try{await this.app.vault.process(f,text=>removeTask(text,task))}
  catch(e){await this.writeData(d=>{const s=cState(d);s.removed=s.removed.filter(x=>x.id!==snapshot.id)});throw e}
  this.refreshViews();this.requestReminderSync();
 }
 async updateTask(task,patch){
 const link=tiPair(this.data,task);
 const f=this.app.vault.getAbstractFileByPath(TASK_PATH);if(!f)throw Error('找不到任务源文件');
 await this.app.vault.process(f,text=>changeTask(text,task,patch,this.data?.directions||[],this.data?.items||[]));
 this.refreshViews();this.requestReminderSync();
 if(link&&patch.done!==undefined)queueTodo(this,task.id,this.ti?.data?.[0]?.currentGroupName);
 if(link&&patch.title!==undefined&&patch.title.trim()!==link.title)new Notice('标题已保存，TiTi 关联已暂停，请核对后重新关联');
 }
 projectForCategory(name){return directionId(this.data,name);}
 writeData(mutator){this.preferenceWrites=(this.preferenceWrites||Promise.resolve()).catch(()=>{}).then(async()=>{const next=JSON.parse(JSON.stringify(this.data));const result=mutator(next);await this.saveData(next);this.data=next;this.refreshViews();return result;});return this.preferenceWrites;}
 async createDirection(value){const name=itemName(value);return this.writeData(next=>{if(getGroups(next).some(n=>sameName(n,name)))throw Error('已有同名方向');const id=newId('自定义');next.directions.push({id,name});return id;});}
 async saveItem(record){const name=itemName(record.name);const link=(record.link||'').trim();if(!linkOK(link))throw Error('请填写有效资料入口');return this.writeData(next=>{
  if(!knownDirection(next,record.direction))throw Error('请选择所属方向');
  const index=record.id?next.items.findIndex(i=>i.id===record.id):-1;if(record.id&&index<0)throw Error('项目已变更，请刷新后再编辑');
  if(next.items.some(i=>i.id!==record.id&&i.direction===record.direction&&sameName(i.name,name)))throw Error('这个方向下已有同名项目');
  const item={...(index>=0?next.items[index]:{}),id:record.id||newId('project'),name,...(record.cType?{cType:record.cType}:{}),direction:record.direction,stage:clean(record.stage),next:clean(record.next),link,...itemSchedule({...((index>=0)?next.items[index]:{}),...record})};
  if(index>=0)next.items[index]=item;else next.items.push(item);return item.id;
 });}
 refreshViews(){for(const l of this.app.workspace.getLeavesOfType(VIEW))l.view.refresh();}
 async open(){if(this.opening)return this.opening;this.opening=(async()=>{let leaf=this.app.workspace.getLeavesOfType(VIEW)[0];if(!leaf){leaf=this.app.workspace.getLeaf('tab');await leaf.setViewState({type:VIEW,active:true});}await this.app.workspace.revealLeaf(leaf);})();try{return await this.opening;}finally{this.opening=null;}}
}
module.exports=YuWorkbench;module.exports.core={wrSyncAll,wrShelfAdd,wrGet,wrMerge,wrRead,cRender,cState,cType,cSummary,queueTodo,clockConfirmed,tiNames,pullTi,pairTi,tiNative,tiRequest,parseTiTi,readTiTi,tiSummary,focusDashboard,focusState,focusKey,focusSummary,addFocus,startFocus,stopFocus,updateSnapshot,period,koToggle,focusTime,removeTask,parseTasks,makeTask,changeTask,localDate,shiftDate,dateOK,groupOf,importProgress,getGroups,getStudies,itemName,GROUPS,STUDIES,migrateData,resolveTasks,summaryFor,directionId,directionName,timeOK,syncMessage,validateSyncConfig,wakeRemindian,itemSchedule,deadlineLabel,plannedEntries};

