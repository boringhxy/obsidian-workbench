const M=require('module'),old=M._load,assert=require('node:assert/strict')
let count=0,stop=false
M._load=function(n,...r){return n==='obsidian'?{Plugin:class{},ItemView:class{},Modal:class{},Notice:class{},requestUrl:async opt=>{
 const a=JSON.parse(opt.body);let json;
 if(a.api_name==='/shelf/sync'){count++;json={books:[1,2,3].map(id=>({bookId:id,title:'B'+id}))}}
 else if(a.api_name==='/book/getprogress'){json={book:{progress:count+1}};if(stop)p.wrAll.cancel=true}
 else if(a.api_name==='/book/bookmarklist')json={updated:[{bookmarkId:'a',markText:'x'}]}
 else json={reviews:[]};
 return {status:200,json}
}}:old.call(this,n,...r)}
const c=require('../main.js').core,p={app:{secretStorage:{getSecret:()=>'test'},workspace:{getLeavesOfType:()=>[]}},data:{deskC:{records:[{kind:'书籍',id:'x',wrId:'1',name:'paper',at:32,source:'双版本',wrNotesLoaded:true,pct:'1'},{kind:'书籍',wrId:'3',cStatus:'trash'}]}},writeData:async fn=>fn(p.data)}
;(async()=>{await Promise.all([c.wrSyncAll(p),c.wrSyncAll(p)]);assert.equal(count,1);assert.equal(p.wrAll.ok,2);assert.equal(p.wrAll.notes,2);await c.wrSyncAll(p);assert.equal(p.wrAll.notes,0);const x=p.data.deskC.records.find(x=>x.id==='x');assert.equal(x.pct,'3');assert.equal(x.at,32);stop=true;await c.wrSyncAll(p);assert.equal(p.wrAll.ok,1);assert.equal(p.wrBulkBusy,false);console.log('PASS full refresh, lock, dedup, stop')})()
