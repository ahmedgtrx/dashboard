// Same queue and due dates as the dashboard. No network or browser required.
import {readFileSync} from 'node:fs'
import {plannerState,today,modules,sum} from './planner.mjs'
const data=JSON.parse(readFileSync(0,'utf8'))
const {topics,plan,nextExams,remaining}=plannerState(data)
const day=today()
const line=v=>String(v??'').replace(/[\r\n<>\[\]\x60#|]+/g,' ').trim().slice(0,145)
const recent=data.logs.filter(l=>l.day===day)
const out=['# Current state','',day+' · Semester 402 · Group B · MedUp snapshot',
 'Generated from the local database. Keep handwritten observations in [[Learning patterns]].','',
 '## Today',sum(recent,'minutes')+' minutes logged · '+remaining()+' minutes available · GPA aim '+(data.prefs.target||3.8).toFixed(2)]
for(const c of data.classes.filter(c=>c.day===new Date().toLocaleDateString('en-US',{weekday:'long'})).sort((a,b)=>a.start.localeCompare(b.start)))
 out.push('- '+c.start+'–'+c.end+' '+line(c.subject)+(c.group?' · Clinical B':''))
const tasks=plan()
out.push('','## Next study blocks')
for(const t of tasks.slice(0,5))out.push('- '+line(t.name)+' · '+line(t.task)+' · '+t.minutes+' min · '+modules[t.m]+(t.locked?' · locked':''))
if(!tasks.length)out.push('No blocks scheduled.')
out.push('','## Upcoming assessments','Initial dates from RxFlow on 2026-12-22, with local edits. Verify changes before relying on deadlines.')
for(const e of nextExams().slice(0,6))out.push('- '+e.d+' · '+modules[e.m]+' · '+line(e.type))
if(!nextExams().length)out.push('No upcoming dates recorded. Check current notices.')
const due=topics.filter(t=>t.due&&t.due<=day)
const gaps=data.logs.filter(l=>!data.prefs.closed?.[l.id]&&(l.note||l.right<l.total))
out.push('','## Evidence',topics.filter(t=>t.studied).length+' of '+topics.length+' marked studied · '+due.length+' due · '+gaps.length+' open gaps')
for(const t of due.slice(0,4))out.push('- Due '+t.due+' · '+line(t.name))
for(const l of gaps.slice(-4))out.push('- '+l.day+' · '+line(l.name)+' · '+line(l.kind)+' · '+l.right+'/'+l.total)
out.push('','## Recent results')
for(const l of data.logs.slice(-5))out.push('- '+l.day+' · '+line(l.name)+' · '+line(l.mode)+' · '+l.minutes+' min'+(l.total?' · '+l.right+'/'+l.total:''))
if(!data.logs.length)out.push('No new dashboard results yet. Earlier Notion history and filled summaries are separate.')
out.push('','[[Semester 402]] · [[Study preferences]] · [[index]]')
process.stdout.write(out.join('\n')+'\n')
