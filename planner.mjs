const modules=['Surgery 402-1','Medicine 402-1','Pediatrics','Medicine 402-2','Gynecology & Obstetrics','Surgery 402-2','Radiology','Maxillofacial Injuries']
const credits=[3,4,5,3,5,1,1,0]
const branches=['Endocrine','Geriatrics','Gynaecology','Neurology','Paediatrics','Psychiatry','Radiology','Surgery','Neurosurgery','Maxillofacial Injuries']
const mapping=[1,1,4,3,2,3,6,0,5,7]
const dateStr=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=()=>dateStr(new Date()), shift=(n,d=today())=>{let x=new Date(d+'T12:00');x.setDate(x.getDate()+n);return dateStr(x)}
const diff=(d,b=today())=>Math.round((Date.parse(d)-Date.parse(b))/86400000)
const sum=(a,key)=>a.reduce((s,x)=>s+x[key],0)
export function dailySettings(saved,day){
 if(saved?.day===day)return saved
 const edits=saved?.nextDay===day?saved.tomorrow:{}
 return {day,edits,order:Object.keys(edits),skip:[],tomorrow:{}}
}

export function arrange(auto,topics,config,budget,logged){
 const byId=new Map([...topics,...auto].map(t=>[t.id,t]))
 const ids=new Set([...config.order,...Object.keys(config.edits),...auto.map(t=>t.id)])
 const candidates=[]
 for(const id of ids){
  if(logged.has(id)||config.skip.includes(id))continue
  const edit=config.edits[id]
  const topic=byId.get(id)||(edit?.custom?{id}:null)
  if(!topic||(!edit&&!topic.task))continue
  candidates.push({...topic,...edit})
 }
 // Reserve locked tasks first, then fit whole edited blocks ahead of automatic suggestions.
 const reserved=new Set(candidates.filter(t=>t.locked))
 let left=budget-[...reserved].reduce((s,t)=>s+t.minutes,0)
 for(const t of candidates){
  if(!reserved.has(t)&&config.edits[t.id]&&t.minutes<=left){
   reserved.add(t)
   left-=t.minutes
  }
 }
 return candidates.filter(t=>{
  if(reserved.has(t))return true
  if(left<10||config.edits[t.id])return false
  t.minutes=Math.min(left,t.minutes)
  left-=t.minutes
  return true
 })
}

export {modules,credits,branches,mapping,today,shift,diff,sum}
export function plannerState(data){
 const p=data.prefs,logs=data.logs
 let topics,dates
function derive(){
 dates=p.dates||data.exams
 topics=[...data.topics,...(p.extra||[])].map(t=>{
  const b=branches.indexOf(t.subject),m=mapping[b],hist=logs.filter(l=>l.topic===t.id)
  const last=hist.at(-1),studied=p.flags?.[t.id]??t.studied
  const evidence=hist.filter(l=>l.total>0&&l.mode!=='Clinical')
  const tests=evidence.filter(l=>l.total>=5)
  const strong=l=>l&&l.right/l.total>=.8
  const mastered=strong(tests.at(-1))&&tests.slice(0,-1).some(l=>strong(l)&&diff(tests.at(-1).day,l.day)>=3)&&strong(evidence.at(-1))
  const latest=evidence.at(-1),weak=latest&&!strong(latest)
  const interval=weak?1:mastered?10:strong(latest)?3:1
  const due=last?shift(interval,last.day):null
  const event=nextExams().find(x=>x.m===m)
  const days=event?diff(event.d):null
  const mistakes=logs.filter(l=>l.qid&&l.m===m&&l.right===0&&!p.closed?.[l.id]).length
  const urgent=days!==null&&days>=0?90/(days+3):0
  const score=Math.min(9,mistakes*2)+urgent*7+credits[m]*1.5+(weak?18:0)+(due&&due<=today()?15:0)+(!studied&&!last?6:0)-(mastered?10:0)
  return {...t,b,m,hist,last,days,due,score,weak,mastered,studied:studied||!!last,
   status:weak?'Needs review':mastered?'Mastered':last||studied?(t.partial?'Studied · verify scope':'Studied'):'Check coverage'}
 }).sort((a,b)=>b.score-a.score)
}
function config(){return dailySettings(p.dayPlan,today())}
function remaining(){return Math.max(0,(p.budget||360)-sum(logs.filter(l=>l.day===today()),'minutes'))}
function plan(day=today()){

 let pool=topics.filter(t=>!t.due||t.due<=day),out=[],counts=modules.map(()=>0)
 while(pool.length){
  pool.sort((a,b)=>(b.score-counts[b.m]*16)-(a.score-counts[a.m]*16))
  const t=pool.shift(),minutes=t.weak?35:t.studied?25:45
  counts[t.m]++
  out.push({...t,minutes,task:t.weak?'Repair gaps':t.due?'Delayed recall':t.studied?(t.partial?'Verify scope':'Test recall'):'Check & study'})
 }
 const completed=new Set(logs.filter(l=>l.day===day).map(l=>l.topic))
 return arrange(out,topics,config(),remaining(),completed).map(t=>({...t,b:branches.indexOf(t.subject),m:mapping[branches.indexOf(t.subject)]}))
}
const nextExams=()=>[...dates.map((d,m)=>({d,m,type:'Midterm'})),...(p.events||[])].filter(x=>x.d&&x.d>=today()).sort((a,b)=>a.d.localeCompare(b.d))
 derive()
 return {topics,dates,plan,nextExams,config,remaining}
}
