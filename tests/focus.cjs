const assert=require('node:assert/strict'),Module=require('node:module'),load=Module._load;
Module._load=function(id,...args){return id==='obsidian'?{Plugin:class{},Modal:class{},ItemView:class{}}:load.call(this,id,...args)};
const c=require('../main.js').core; Module._load=load;
const f=c.focusState({}),clock=Date.now;
let ms=Date.parse('2026-11-30T23:45:00');
Date.now=()=>ms;
try{
 c.startFocus(f,{title:'示例',group:'阅读'});
 assert.throws(()=>c.startFocus(f,{}));
 const id=f.active.id; ms+=1800000;c.stopFocus(f,id);
 assert.throws(()=>c.stopFocus(f,id));assert.throws(()=>c.addFocus(f,f.logs[0]));
 for(const day of ['2026-11-30','2026-12-01'])assert.equal(c.focusSummary(f,day,1).total,900000);
 for(const n of [7,30,90])assert.equal(c.focusSummary(f,'2026-12-01',n).total,1800000);
 c.updateSnapshot(f,'[ ] 示例');const key=f.todos[0].id;c.updateSnapshot(f,'[x] 示例');
 assert.equal(f.todos[0].id,key);assert.equal(f.todos[0].done,true);
 assert.throws(()=>c.updateSnapshot(f,'[ ] A\n[x] A'));
 const s='| 2026-12-28 | · | · | · | · | 休 | · | · |';
 const checked=c.koToggle(s,'2026-12-29','精听',true);
 assert.equal(c.koToggle(checked,'2026-12-29','精听',false),s);
 const raw=c.makeTask('测试','个人管理','','one');
 assert.equal(c.removeTask(raw,c.parseTasks(raw)[0]),'');
 assert.throws(()=>c.removeTask(raw+'\n'+raw,c.parseTasks(raw)[0]));
}finally{Date.now=clock}
