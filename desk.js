import {libraryRoot,openLecture} from './reader.jsx'
import {modules,credits,branches,mapping,today,shift,diff,sum,plannerState} from './planner.mjs'
import {mount} from './tasks.jsx'
import {staticMode,staticApi,cloudStart,cloudUser,watchAuth,signInPassword,signOutCloud} from './static.js'
'use strict'
const $=s=>document.querySelector(s), main=$('main'), modal=$('dialog')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const nav=[
 ['Today','M3 10 12 3l9 7v11h-6v-7H9v7H3z'],
 ['Planner','M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h3m4 0h3'],
 ['Curriculum','M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15'],
 ['Exams','M5 5h14v16H5zM9 3h6v4H9zM9 14l2 2 5-5'],
 ['Study','M8 3v3m8-3v3M4 4v7a5 5 0 0 0 10 0V4M9 16a5 5 0 0 0 10 0v-3m-2-2a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
 ['Practice','M4 12l5 5L20 6M4 20h16'],
 ['Review','M4 10a8 8 0 1 1 1 7M3 4v7h7'],
 ['Library','M4 4v16M9 4v16m5-15 6 15'],
 ['Progress','M4 20V9m6 11V4m6 16v-7m5 7H2']]
const icon=path=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
const routes=nav.map(([n])=>n.split(' ')[0].toLowerCase())
const art=`<svg class="art" viewBox="0 0 570 290" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><defs><linearGradient id="fade"><stop stop-color="#113f3b"/><stop offset="1" stop-color="#113f3b" stop-opacity="0"/></linearGradient><linearGradient id="sky" x2="0.2" y2="1"><stop stop-color="#15443f"/><stop offset="1" stop-color="#67a48b"/></linearGradient></defs><path fill="url(#sky)" d="M0 0h570v290H0z"/><circle fill="#ffe3a4" cx="427" cy="108" r="54"/><path fill="#a6c1a2" d="M0 190Q145 200 301 115L425 175 570 90V290H0Z"/><path fill="#609983" d="M0 180Q128 106 284 171T570 123V290H0Z"/><path fill="#2f796b" d="M0 177Q180 90 338 210Q490 180 570 134V290H0Z"/><path fill="#15574f" d="M0 185Q135 142 333 224L570 175V290H0Z"/><path fill="#0b3432" d="M0 222Q260 319 570 186V290H0Z"/><path fill="#e2cd96" d="M213 290Q260 260 392 251T382 227Q324 220 404 204Q340 220 396 224Q520 243 403 257T310 290Z"/>${[0,1,2,3,4,5,6,7,8,9].map((x)=>`<path transform="translate(${570-x*11} ${212+x*4}) scale(${1.55-x*.11})" fill="#0b3432" d="M0 -68l-8 28h4l-9 24h5L-17 2H17L8-16h5L4-40h4Z"/>`).join('')}<path d="M294 69q8-4 14 3 4-9 12-9m6-14q5-2 10 2 3-5 8-5" stroke="#f4eac8" stroke-width="2" fill="none"/><path fill="url(#fade)" d="M0 0h350v290H0z"/></svg>`
const btn=(label,action,id='',cls='soft')=>`<button type="button" class="${cls}" data-do="${action}" data-id="${esc(id)}">${label}</button>`
const link=(txt,url)=>`<a target="_blank" rel="noreferrer" href="${esc(url)}">${txt} ↗</a>`
const badge=(txt,c='')=>`<span class="pill ${c}">${esc(txt)}</span>`
const blank=txt=>`<p class="blank">${txt}</p>`
const stat=(name,val,sub='')=>`<div class="card stat"><p>${name}</p><b>${val}</b><p class="sub">${sub}</p></div>`
const choices=(values,sel)=>values.map((v,i)=>`<option value="${i}" ${i==sel?'selected':''}>${esc(v)}</option>`).join('')
const fmt=(d,opts={month:'short',day:'numeric'})=>new Date(d+'T12:00').toLocaleDateString('en-US',opts)
const duration=m=>m<60?m+'m':Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':'')
const percent=(a,b)=>b?Math.round(a*100/b)+'%':'—'
const rail=(a,b)=>`<div class="rail"><i style="width:${Math.min(100,100*a/(b||1))}%"></i></div>`
let data,p,logs,topics,dates,plan,nextExams,config,remaining,route,active,query='',filter='',question,attempt,librarySeq=0,STATIC=false,user=null
let timer=JSON.parse(localStorage.medtimer||'null')
let toastId
function toast(t){$('#toast').textContent=t;clearTimeout(toastId);toastId=setTimeout(()=>$('#toast').textContent='',3500)}
async function api(path,obj){
 if(STATIC)return staticApi(path,obj)
 const res=await fetch('/'+path,{headers:{'X-Desk':'402','Content-Type':'application/json'},...(obj?{method:'POST',body:JSON.stringify(obj)}:{})})
 if(!res.ok)throw Error('Request failed. Please check the local server.')
 return res.json()
}
async function save(changes){
 const next={...p,...changes};await api('prefs',next);p=next;modal.close();render()
}
function plannedTopic(id){
 const t=topicBy(id),edit=config().edits[id]
 if(!edit)return t
 const b=branches.indexOf(edit.subject)
 return {...t,...edit,id,b,m:mapping[b],status:t?.status||'Custom task'}
}
function title(name,sub,tools=''){
 return `<header><div><h1>${name}</h1><p>${sub}</p></div><div class="tools">${tools}</div></header>`
}
const topicBy=id=>topics.find(t=>t.id===id)||logs.find(l=>l.topic===id&&l.custom)?.custom
function examRow({d,m,type}){
 return `<div class="row"><div class="date"><small>${fmt(d,{month:'short'})}</small>${+d.slice(8)}</div><div class="grow"><h3>${modules[m]}</h3><p class="sub">${esc(type)} · ${credits[m]||1} course credits</p></div>${badge(diff(d)?diff(d)+'d':'Today',diff(d)<=7?'warm':'')}</div>`
}
function classes(day){
 return data.classes.filter(c=>c.day===fmt(day,{weekday:'long'})).sort((a,b)=>a.start.localeCompare(b.start)).map(c=>`<div class="row"><b>${c.start}</b><div class="grow"><h3>${esc(c.subject)}</h3><p class="sub">Until ${c.end} · ${esc(c.location)} · ${c.group?'Round B':'Lecture'}</p></div></div>`).join('')||blank('No scheduled classes.')
}
function home(){
 const list=plan(),t=timer?{...(timer.block||topicBy(timer.id)),task:'Current session',minutes:Math.round(elapsed()/60000)}:list[0],done=sum(logs.filter(l=>l.day===today()),'minutes'),budget=p.budget||360
 const finished=topics.filter(t=>t.studied).length,ex=nextExams()
 return title('Hello, Ahmed',fmt(today(),{weekday:'long',month:'long',day:'numeric'})+' · Semester 402 · Group B',btn('Search library','go','library','')+btn('+ Log session','log',t?.id||topics[0].id,'primary'))+
 `<div class="hero">${art}<small>${t?'Up next &nbsp; / &nbsp; '+t.task:'Today’s plan'}</small><h2>${esc(t?.name||'Time to recharge')}</h2><p>${t?modules[t.m]+' · '+t.minutes+' min'+(t.days!==null&&t.days>=0?' · Assessment in '+t.days+' days':''):'No more blocks scheduled. You can still choose a topic.'}</p><div class="tools">${timer?btn('Resume session →','resume','','primary'):t?btn('Start session →','start',t.id,'primary'):btn('Browse topics','go','curriculum','primary')}${btn('Adjust plan','settings','','ghost')}</div></div>
 <div class="stats">${stat('Focus today',duration(done),rail(done,budget)+'Goal '+duration(budget))}${stat('Topics studied',finished+' / '+topics.length,rail(finished,topics.length)+'Includes filled notes')}${stat('Reviews due',topics.filter(t=>t.due&&t.due<=today()).length,'Scheduled from results')}${stat('Library',(data.count||0).toLocaleString(),'Searchable passages')}</div>
 <div class="grid"><section class="card" id="todayPlan"></section>
 <div class="stack"><section class="card"><div class="between"><h2>Next exams</h2><a href="#exams">All →</a></div>${ex.slice(0,3).map(examRow).join('')||blank('No upcoming midterms.')}</section><section class="card"><h2>On campus</h2>${classes(today())}</section></div></div>`
}
function planner(){
 return title('Planner','Group B · Recurring campus timetable and flexible study blocks',btn('Adjust plan','settings'))+
 `<div class="grid"><section class="card" id="todayPlan"></section><div class="stack">${Array.from({length:7},(_,i)=>{let day=shift(i);return `<div class="card"><h2>${fmt(day,{weekday:'short',month:'short',day:'numeric'})}</h2>${nextExams().filter(x=>x.d===day).map(examRow).join('')}${classes(day)}<p class="above">${topics.filter(t=>t.due===day).length} scheduled reviews</p></div>`}).join('')}</div></div>`
}
function topicRow(t){
 return `<div class="row"><div class="grow"><h3>${esc(t.name)}</h3><p class="sub">${esc(t.subject)} · ${esc(t.week)} · ${t.status}${t.due?' · Review '+fmt(t.due):''}</p></div>${!t.last?btn(t.studied?'Unmark':'Studied','flag',t.id,'ghost'):''}${btn('Study','start',t.id)}</div>`
}
function curriculum(){
 return title('Curriculum','Weeks 1–4 from School Brain. Filled notes count as studied. Check uncertain matches.',btn('+ Add topic','add','','primary'))+
 `<section class="card"><div class="between"><select id="filter"><option value="">All modules</option>${choices(modules,filter===''?-1:filter)}</select></div>${topics.filter(t=>filter===''||t.m==filter).map(topicRow).join('')||blank('Add the first lecture for this module.')}</section>`
}
function exams(){
 return title('Exams','RxFlow midterms · Snapshot from 22 Dec 2026 · Verify changes with the university',link('RxFlow','https://ahmedsayed.app/home.html?semester=402'))+
 `<section class="card"><div class="between"><h2>Upcoming deadlines</h2>${btn("Add deadline","deadline")}</div>${nextExams().map(examRow).join("")||blank("No upcoming assessments.")}</section><section class="card"><h2>Midterm dates</h2><p>Blank dates are unconfirmed. Add newly confirmed finals, practicals or assignments above.</p><form id="dates">${modules.map((n,m)=>{let ts=topics.filter(t=>t.m===m);return `<div class="row"><div class="grow"><h3>${n}</h3><p>${credits[m]||'1 pass/fail'} credits · ${ts.filter(t=>t.studied).length}/${ts.length} topics studied</p>${rail(ts.filter(t=>t.mastered).length,ts.length)}<p class="sub">${ts.filter(t=>t.mastered).length} mastered</p></div><input type="date" aria-label="${n}" name="m${m}" value="${dates[m]}"></div>`}).join('')}<button class="primary">Save dates</button></form></section>`
}
const selected=id=>timer?.id===id&&timer.block?timer.block:plannedTopic(id)
const options=id=>[selected(id),...topics.filter(t=>t.id!==id)].filter(Boolean).map(t=>`<option value="${t.id}" ${t.id===id?'selected':''}>${esc(t.subject+' · '+t.name)}</option>`).join('')
const elapsed=()=>timer?timer.ms+(timer.start?Date.now()-timer.start:0):0
function tick(){
 if(!$('#clock'))return
 const n=Math.max(0,Math.floor(elapsed()/1000))
 $('#clock').textContent=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')
}
function storeTimer(){localStorage.medtimer=JSON.stringify(timer)}
function begin(id){
 if(timer&&timer.id!==id){toast('Finish the current session before switching topics.');return go('study')}
 const {name,b,m,subject,status,source,url,task}=plannedTopic(id);timer=timer||{id,start:Date.now(),ms:0,block:{id,name,b,m,subject,status,source,url,task}};storeTimer();go('study')
}
// Theme. The head script sets data-theme before the stylesheet paints, so there is no flash;
// this only flips it, remembers an explicit choice and keeps the browser chrome in step.
const THEME_KEY='medup.theme'
const isDark=()=>document.documentElement.dataset.theme==='dark'
const themeIcon=()=>isDark()
 ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.6 12h2.2M19.2 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>'
 :'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.4A8.6 8.6 0 1 1 10.6 3.5a6.8 6.8 0 0 0 9.9 9.9z"/></svg>'
const themeLabel=()=>isDark()?'Switch to light theme':'Switch to dark theme'
const themeButton=()=>`<button type="button" class="ghost themeToggle" id="theme" data-do="theme" aria-label="${themeLabel()}" title="${themeLabel()}">${themeIcon()}</button>`
function setTheme(dark,remember){
 document.documentElement.dataset.theme=dark?'dark':'light'
 if(remember)try{localStorage[THEME_KEY]=dark?'dark':'light'}catch(e){}
 const b=$('#theme')
 if(b){b.innerHTML=themeIcon();b.setAttribute('aria-label',themeLabel());b.title=themeLabel()}
 const m=document.querySelector('meta[name="theme-color"]')
 if(m)m.content=dark?'#0d1513':'#11675d'
}
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',e=>{if(!localStorage[THEME_KEY])setTheme(e.matches,false)})}catch(e){}
const syncButton=()=>!STATIC?'':user?`<button type="button" class="ghost" data-do="signout" title="Plan, sessions and settings save to your account">☁ Synced</button>`:`<button type="button" class="ghost" data-do="signin" title="Save your plan and sessions to your account">☁ Sign in to sync</button>`
const keywords=t=>t.name.replace(/\(.*?\)/g,'').replace(/introduction to |normal |diseases of the /ig,'').split(/ and | & |,| - |;/)[0].trim().split(' ').slice(0,3).join(' ')
function study(){
 const t=timer?.block||topicBy(timer?.id)||plan()[0]||topics[0]
 return title('Study session',modules[t.m]+' · '+t.status,btn('Log result','log',t.id,'primary'))+
 `<div class="grid"><div class="stack"><section class="card"><small>${esc(t.subject)}</small><h2>${esc(t.name)}</h2><p class="result">${esc(t.source)}</p>
 ${timer?`<div class="time" id="clock"></div><div class="tools">${btn(timer.start?'Pause':'Resume','toggle')} ${btn('Finish & log','log',t.id,'primary')}</div>`:`<form id="pick"><select name="topic" aria-label="Choose topic">${options(t.id)}</select><button class="primary">Start timer</button></form>`}
 <div class="tools above">${t.url?link('Lecture record',t.url):''}${btn('Find material','find',keywords(t),'')}</div></section>
 <section class="card"><h2>Teach it back</h2><p>Close your notes. Explain the topic from memory, then check the missing points against the source.</p><p class="result">Tell Codex “Grill me on ${esc(t.name)} using my local MedUp index. Ask one question at a time, cite the source after I answer and flag anything unsupported.”</p>${btn('Copy study prompt','copy',t.id)}</section></div>
 <section class="card"><h2>Clinical practice</h2><p>Use an assigned case or a supervised station. Explain your reasoning out loud.</p>${['Present a focused history','Describe examination findings','Defend your differential','Justify the next investigation','Check management against your course source'].map(x=>`<div class="row">${x}</div>`).join('')}${btn('Log clinical practice','clinical',t.id,'ghost')}</section></div>`
}
function practice(){
 const qs=data.bank.filter(q=>!q.needsImage)
 const cats=[...new Set(qs.map(q=>q.topic))]
 const seen=new Set(logs.map(l=>l.qid))
 question=question||qs.find(q=>!seen.has(q.id))||qs[0]
 const q=question,src=q.sources?.[0]
 return title('Practice','RxFlow · Medicine 402-1 and Pediatrics · Image-dependent questions excluded')+
 `<section class="card"><div class="between"><select id="category" aria-label="Question topic">${choices(cats,cats.indexOf(q.topic))}</select>${badge(qs.filter(x=>seen.has(x.id)).length+' / '+qs.length+' attempted')}</div>
 <p class="above">${esc(src?src.file+' · '+src.question:'RxFlow · '+q.id)}</p><h3 class="above">${esc(q.question)}</h3>
 ${q.options.map((o,i)=>`<button class="choice ${attempt?(o.id===q.correctOptionId?'good':o.id===attempt?'wrong':''):''}" data-do="answer" data-id="${i}" ${attempt?'disabled':''}>${String.fromCharCode(i+65)}. ${esc(o.text)}</button>`).join('')}
 ${attempt?`<h3>${attempt===q.correctOptionId?'Correct':'Review this answer'}</h3><p class="result">${esc(q.explanation||'Check the keyed option in the original material.')}</p>`:''}
 <div class="tools above">${btn('Next in topic','next',q.topic)}${btn('Mixed question','next','','primary')}</div></section>`
}
function review(){
 const due=topics.filter(t=>t.due&&t.due<=today())
 const gaps=logs.filter(l=>(l.note||l.right<l.total)&&!p.closed?.[l.id]).reverse()
 return title('Review','Delayed recall, corrections and unresolved mistakes')+
 `<div class="grid"><div class="stack"><div class="card"><h2>Due now</h2>${due.map(topicRow).join('')||blank('No overdue reviews. Log a study result to schedule one.')}</div><div class="card"><h2>Coming up</h2>${topics.filter(t=>t.due&&t.due>today()).sort((a,b)=>a.due.localeCompare(b.due)).map(topicRow).join('')||blank('No future reviews yet.')}</div></div>
 <div class="card"><h2>Open mistakes</h2>${gaps.map(l=>`<div class="row"><div class="grow"><small>${esc(l.kind)} · ${fmt(l.day)}</small><h3>${esc(topicBy(l.topic)?.name||l.name)}</h3><p class="result">${esc(l.note||'Recheck the missed items.')}</p>${l.qid?btn('Retry','retry',l.qid):btn('Review','start',l.topic)}${btn('Resolved','resolve',l.id,'ghost')}</div></div>`).join('')||blank('Errors and gaps you log will appear here.')}</div></div>`
}
function library(){
 return title('Library',data.count.toLocaleString()+' passages · RxFlow, notes and local material')+
 `<section class="card"><form id="search" style="display:flex"><input aria-label="Search material" placeholder="Search a topic, e.g. head trauma" class="grow" type="search" name="q" value="${esc(query)}" required maxlength="90"><button class="primary">Search</button></form><p class="above">Search uses all entered words. Verify OCR, incomplete excerpts and personal notes against the original.</p><div id="results"></div></section><section id="lectures" class="card above"></section>`
}
async function results(){
 const seq=++librarySeq,rs=await api('search?q='+encodeURIComponent(query))
 if(!$('#results')||seq!==librarySeq)return
 $('#results').innerHTML=rs.map(r=>`<div class="row"><div class="grow"><small>${esc(r.ref)}</small><h3>${esc(r.title)}</h3><p class="result">${esc(r.excerpt)}</p><div class="tools">${btn('Read passage','passage',r.rowid)}${r.link.endsWith('.md')?btn('Open lecture','lecture',r.link,'ghost'):r.link.startsWith('https://')?link('Source',r.link):r.link?btn('Copy file path','path',r.link,'ghost'):''}</div></div></div>`).join('')||blank('No match. Try fewer words or open the semester folder.')
}
function progress(){
 const week=Array.from({length:7},(_,i)=>shift(i-6))
 const mins=week.map(d=>sum(logs.filter(l=>l.day===d),'minutes'))
 const first=logs.filter((l,i)=>l.qid&&logs.findIndex(x=>x.qid===l.qid)===i)
 const recall=logs.filter(l=>l.mode==='Recall'),clinical=logs.filter(l=>l.mode==='Clinical')
 return title('Progress','Based on results recorded here. Earlier study time is excluded.',btn('+ Log session','log',topics[0].id,'primary'))+
 `<div class="stats">${stat('Last seven days',duration(mins.reduce((a,b)=>a+b,0)))}${stat('First attempts',percent(sum(first,'right'),first.length),first.length+' unique MCQs')}${stat('Recall',percent(sum(recall,'right'),sum(recall,'total')),sum(recall,'total')+' items')}${stat('Clinical practice',duration(sum(clinical,'minutes')),clinical.length+' sessions')}</div>
 <div class="two"><div class="card"><h2>Study minutes</h2><div class="chart">${mins.map((v,i)=>`<div>${v}<i style="height:${v*100/Math.max(1,...mins)}px"></i>${fmt(week[i],{weekday:'short'})}</div>`).join('')}</div><p>Mastery requires two scores of 80% or higher on at least five items, three or more days apart. Clinical work is tracked separately.</p></div>
 <div class="card"><h2>By module</h2>${modules.map((m,i)=>{let a=logs.filter(l=>l.m===i);return `<div class="row"><div class="grow">${m}</div><b>${duration(sum(a,'minutes'))}</b>${badge(percent(sum(a,'right'),sum(a,'total')))}</div>`}).join('')}</div></div>
 <details class="card above"><summary>Earlier School Brain sessions · ${(data.history||[]).length} entries · ${duration(sum(data.history||[],'Minutes'))}</summary>${(data.history||[]).slice().sort((a,b)=>b.day.localeCompare(a.day)).map(h=>`<div class="row"><div class="grow">${esc(h.Session)} · ${fmt(h.day)}</div>${badge(duration(h.Minutes))}</div>`).join('')}</details>
 <div class="card above"><h2>Recent activity</h2>${logs.slice(-20).reverse().map(l=>`<div class="row"><div class="grow"><h3>${esc(l.name)}</h3><p>${fmt(l.day)} · ${esc(l.mode)} · ${duration(l.minutes)}</p></div>${badge(l.total?l.right+'/'+l.total:'Logged')}</div>`).join('')||blank('Start a session to see your history.')}</div>`
}
function render(){
 mount(null)
 ;({topics,dates,plan,nextExams,config,remaining}=plannerState({...data,prefs:p,logs}))
 route=routes.includes(location.hash.slice(1))?location.hash.slice(1):'today'
 $('aside').innerHTML=`<div class="brand"><span class="mark">✚</span>MedUp</div><nav>${nav.map(([n,path],i)=>(i===0?'<small>My semester</small>':i===4?'<small>Learning</small>':i===8?'<small>Insights</small>':'')+`<a class="${route===routes[i]?'active':''}" href="#${routes[i]}">${icon(path)}${n}${i===4&&timer?' •':''}</a>`).join('')}</nav><div class="user"><b>AS</b><span><strong>Ahmed Sayed</strong>402 · Group B</span></div>`
 main.innerHTML=({today:home,planner,curriculum,exams,study,practice,review,library,progress})[route]()
 const headTools=$('main header .tools')
 if(headTools){headTools.insertAdjacentHTML('afterbegin',syncButton());headTools.insertAdjacentHTML('beforeend',themeButton());setTheme(isDark(),false)}
 const board=$('#todayPlan')
 if(board)mount(board,{items:plan(),config:config(),topics,branches,duration,budget:remaining(),active:timer?.id,start:begin,
  completed:new Set(logs.filter(l=>l.day===today()).map(l=>l.topic)),
  save:next=>save({dayPlan:next?{...next,nextDay:shift(1)}:null})})
 libraryRoot($('#lectures'),api)
 if(route==='library'&&query)results()
 tick()
}
function go(r){if(route===r)render();else location.hash=r}
function popup(name,html){
 modal.innerHTML=`<div class="between"><h2>${name}</h2>${btn('Close','close','','ghost')}</div>${html}`
 modal.showModal()
}
function openLog(id,clinical){
 if(timer&&timer.id===id&&timer.start){timer.ms=elapsed();timer.start=0;storeTimer();tick()}
 const block=selected(id)
 const mode=clinical||block?.task==='Clinical'?'Clinical':block?.task==='Practice exam'?'Exam':['Study','Summarize','Check & study'].includes(block?.task)?'Study':'Recall'
 const m=timer?.id===id?Math.min(1440,Math.max(1,Math.round(elapsed()/60000))):plan().find(t=>t.id===id)?.minutes||25
 popup('Log session',`<form id="record"><label>Topic<select name="topic">${options(id)}</select></label>
 <div class="two"><label>Activity<select name="mode">${['Recall','Study','Exam','Clinical'].map(n=>`<option ${n===mode?'selected':''}>${n}</option>`).join('')}</select></label><label>Minutes<input required type="number" min="1" max="1440" name="minutes" value="${m}"></label></div>
 <div class="two"><label>Correct<input type="number" min="0" max="1000" name="right" value="0" required></label><label>Items tested<input type="number" min="0" max="1000" name="total" value="0" required></label></div><p>Leave both scores at zero for an unscored session.</p>
 <label>Gap type<select name="kind">${['Recall gap','Missing knowledge','Confusion','Misread','Guess','Reasoning','Clinical feedback'].map(k=>'<option>'+k+'</option>').join('')}</select></label>
 <label>What needs another look?<textarea name="note" maxlength="1200" placeholder="Optional · no patient identifiers"></textarea></label>
 <button class="primary">Save & replan</button></form>`)
}
async function log(entry){
 const l={...entry,id:crypto.randomUUID(),day:today()}
 await api('log',l);logs.push(l)
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do]');if(!b||b.disabled)return
 const {do:op,id}=b.dataset
 if(op==='go')go(id)
 if(op==='theme')setTheme(!isDark(),true)
 if(op==='start')begin(id)
 if(op==='resume'){if(!timer.start){timer.start=Date.now();storeTimer()}go('study')}
 if(op==='toggle'){timer={...timer,ms:elapsed(),start:timer.start?0:Date.now()};storeTimer();render()}
 if(op==='close'){modal.close();if(route==='study')render()}
 if(op==='signin')popup('Sign in to sync',`<form id="signin"><label>Email<input name="email" type="email" required autocomplete="username" placeholder="you@example.com"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><p>Sign in with the same email on your phone and on your PC and both show the same plan and sessions.</p><button class="primary">Sign in</button></form>`)
 if(op==='signout'){await signOutCloud();user=null;toast('Signed out. This device keeps its own copy.');render()}
 if(op==='settings')popup('Adjust plan',`<form id="settings"><label>Daily focus minutes<input type="number" min="10" max="900" required name="budget" value="${p.budget||360}"></label><p>Excludes university and breaks. The queue adjusts as you log work.</p><button class="primary">Update plan</button></form>`)
 if(op==='log'||op==='clinical')openLog(timer?.id||id,op==='clinical')
 if(op==='add')popup('Add a topic',`<form id="add"><label>Subject<select name="branch">${choices(branches,0)}</select></label><label>Topic<input name="name" required maxlength="160"></label><label>Source or pages<input name="source" maxlength="240"></label><button class="primary">Add to curriculum</button></form>`)
 if(op==='deadline')popup('Add deadline',`<form id="deadline"><label>Module<select name="m">${choices(modules,0)}</select></label><label>Assessment or assignment<input name="type" required maxlength="60"></label><label>Due date<input name="d" type="date" min="${today()}" required></label><button class="primary">Add deadline</button></form>`)
 if(op==='flag')await save({flags:{...p.flags,[id]:!topicBy(id).studied}})
 if(op==='resolve')await save({closed:{...p.closed,[id]:true}})
 if(op==='find'){query=id;go('library')}
 if(op==='lecture')openLecture(id,api)
 if(op==='path'){await navigator.clipboard.writeText(id);toast('Local path copied')}
 if(op==='passage')popup('Source passage','<div class="result">'+esc(await api('passage?id='+id))+'</div>')
 if(op==='copy'){await navigator.clipboard.writeText('Use MedUp in my med up workspace. Grill me on '+selected(id).name+'. Run python medup.py search '+keywords(selected(id))+' and use the local source passages. Ask one question at a time. Cite after I answer. Flag unsupported details.');toast('Copied study prompt')}
 if(op==='retry'){question=data.bank.find(q=>q.id===id);attempt=null;go('practice')}
 if(op==='next'){
  let pool=data.bank.filter(q=>!q.needsImage&&(!id||q.topic===id)),seen=new Set(logs.map(l=>l.qid))
  question=pool.find(q=>q!==question&&!seen.has(q.id))||pool[(pool.indexOf(question)+1)%pool.length];attempt=null;render()
 }
 if(op==='answer'&&!attempt){
  const q=question,a=q.options[+id],right=+(a.id===q.correctOptionId)
  attempt=a.id
  try{await log({topic:'q-'+q.id,qid:q.id,name:q.topic,mode:'MCQ',kind:'Practice question',m:q.moduleId==='ped402'?2:1,minutes:0,total:1,right,note:right?'':q.question});render()}catch(err){attempt=null;throw err}
 }
})
document.addEventListener('change',e=>{
 if(e.target.id==='filter'){filter=e.target.value;render()}
 if(e.target.id==='category'){let qs=data.bank.filter(q=>!q.needsImage);question=qs.find(q=>q.topic===[...new Set(qs.map(x=>x.topic))][e.target.value]);attempt=null;render()}
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const f=e.target,v=Object.fromEntries(new FormData(f)),id=f.id
 if(id==='search'){query=v.q.trim();return results()}
 if(id==='pick')return begin(v.topic)
 if(id==='signin'){
  const b=e.submitter;if(b)b.disabled=true
  try{await signInPassword(v.email.trim(),v.password)}catch(err){if(b)b.disabled=false;toast(err.message);return}
  user=cloudUser();modal.close()
  try{const d=await api('state');data=d;p=d.prefs||{};logs=d.logs||[];render();toast('Signed in. Your plan and sessions are up to date.')}catch(err){console.error(err)}
  return
 }
 if(id==='record'&&+v.right>+v.total){f.elements.right.setCustomValidity('Correct cannot exceed items tested');f.reportValidity();f.elements.right.setCustomValidity('');return}
 if(e.submitter)e.submitter.disabled=true
 try{
  if(id==='deadline')await save({events:[...(p.events||[]),{...v,m:+v.m}]})
  if(id==='settings')await save({budget:+v.budget})
  if(id==='dates')await save({dates:modules.map((_,i)=>v['m'+i])})
  if(id==='add'){filter='';await save({extra:[...(p.extra||[]),{id:crypto.randomUUID(),subject:branches[v.branch],name:v.name,source:v.source,week:'Added',studied:false}]})}
  if(id==='record'){
   const t=selected(v.topic)
   await log({...v,custom:topics.some(x=>x.id===v.topic)?undefined:{id:v.topic,name:t.name,subject:t.subject,b:t.b,m:t.m,status:'Custom task'},m:t.m,name:t.name,right:+v.right,total:+v.total,minutes:+v.minutes})
   if(timer?.id===v.topic){timer=null;storeTimer()}
   modal.close();go('today')
  }
  toast('Saved locally')
 }finally{if(e.submitter)e.submitter.disabled=false}
})
window.addEventListener('unhandledrejection',e=>{console.error(e.reason);toast('Could not complete that action. '+(STATIC?'Check your connection and try again.':'Check the local server.'))})
window.addEventListener('hashchange',()=>{modal.close();render();window.scrollTo(0,0)})
modal.addEventListener('cancel',()=>{if(route==='study')render()})
setInterval(tick,1000)
let renderedDate=today()
setInterval(()=>{if(today()!==renderedDate&&!$('dialog[open]')&&['today','planner'].includes(route)){renderedDate=today();render()}},30000)
;(async()=>{
 STATIC=await staticMode()
 if(STATIC){user=await cloudStart();watchAuth(u=>{user=u;if(data)render()})}
 if(STATIC&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
 try{
  const d=await api('state');data=d;p=d.prefs||{};logs=d.logs||[];render()
 }catch(err){
  console.error(err)
  main.innerHTML='<p class="blank">The study data could not be loaded. On the PC, run export-static.py in this folder, then push again.</p>'
 }
})()

