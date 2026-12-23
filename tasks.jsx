import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {DndContext,closestCenter,KeyboardSensor,PointerSensor,useSensors,useSensor} from '@dnd-kit/core'
import {SortableContext,useSortable,sortableKeyboardCoordinates,verticalListSortingStrategy,arrayMove} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'

function Block({item,index,edit,start,disabled}){
 const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id:item.id,disabled})
 return <div ref={setNodeRef} className={'block'+(isDragging?' moving':'')} style={{transform:CSS.Transform.toString(transform),transition}}>
  <button className="grip" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={'Move '+item.name} title="Drag or press Space, arrows, then Space">
   <svg width="14" height="22" viewBox="0 0 14 22" fill="currentColor">{[4,11,18].map(y=><g key={y}><circle cx="4" cy={y} r="1.6"/><circle cx="10" cy={y} r="1.6"/></g>)}</svg>
  </button>
  <div className="grow"><h3>{item.name}</h3>
   <p className="sub">{item.task} · {item.subject} · {item.minutes} min</p>
   {item.priority&&item.priority!=='Normal'&&<span className={'priority '+item.priority}>{item.priority}</span>}
   {item.locked&&<span className="priority">Locked</span>}
  </div>
  <button className="editBlock" disabled={disabled} aria-label={'Edit '+item.name} onClick={()=>edit(item)} title="Edit task">
   <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 16 17 3a2 2 0 0 1 3 3L7 19l-4 1zM14 6l4 4M12 21h9"/></svg>
  </button>
  <button className="soft" disabled={disabled} onClick={()=>start(item.id)}>Start</button>
 </div>
}
function Editor({item,branches,close,submit,busy,active}){
 const ref=useRef()
 useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[])
 const reset=item.reset
 return <dialog ref={ref} onCancel={close}>
  <div className="between"><h2>{reset?'Reset today’s plan?':item.id?'Edit task':'Add task'}</h2><button className="ghost" onClick={close}>Cancel</button></div>
  {reset?<><p>This restores today’s recommendations and removes today’s changes, including tasks postponed from this list. Logged results and curriculum topics stay intact.</p><button className="primary above" disabled={busy} onClick={()=>submit('reset')}>Reset plan</button></>:
  <form onSubmit={e=>{
   e.preventDefault();e.stopPropagation()
   const v=Object.fromEntries(new FormData(e.currentTarget))
   submit('edit',{...v,name:v.name.trim(),locked:!!v.locked,minutes:Number(v.minutes)})
  }}>
  <label>Topic or task<input name="name" required pattern=".*\S.*" maxLength={140} defaultValue={item.name} /></label>
  {item.custom?<label>Subject<select name="subject" defaultValue={item.subject}>{branches.map(s=><option key={s}>{s}</option>)}</select></label>:<p>Results count toward {item.original} in {item.subject}. Renaming this block leaves your curriculum intact.</p>}
  <div className="two"><label>Minutes<input name="minutes" type="number" min="1" max="900" required defaultValue={item.minutes}/></label>
  <label>Priority<select name="priority" defaultValue={item.priority||'Normal'}>{['High','Normal','Low'].map(x=><option key={x}>{x}</option>)}</select></label></div>
  <label>Activity<select name="task" defaultValue={item.task}>{[...new Set([item.task,'Study','Test recall','Delayed recall','Practice exam','Clinical','Repair gaps','Summarize'])].map(x=><option key={x}>{x}</option>)}</select></label>
  <label className="lock"><input type="checkbox" name="locked" defaultChecked={item.locked}/> Keep this block even if time runs out</label>
  <button disabled={busy} className="primary">{item.id?'Save changes':'Add task'}</button>
  {item.id&&<div className="between"><button type="button" disabled={busy||active} onClick={()=>submit('postpone')}>Move to tomorrow</button><button disabled={busy||active} type="button" className="remove" onClick={()=>submit('remove')}>Remove today</button></div>}
  </form>}
 </dialog>
}

function Board({items,config,save,start,branches,budget,duration,active,topics,completed}){
 const [editor,setEditor]=useState(null),[busy,setBusy]=useState(false)
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}))
 const ids=items.map(t=>t.id)
 const outside=Object.entries(config.edits).filter(([id])=>!ids.includes(id)&&!completed.has(id))
 const mins=items.reduce((s,t)=>s+t.minutes,0)
 async function persist(next){
  setBusy(true)
  try{await save(next);setEditor(null)}catch(e){alert('Could not save your plan. Check the local server and try again.')}finally{setBusy(false)}
 }
 function submit(op,fields){
  if(op==='reset')return persist(null)
  const id=editor.id||crypto.randomUUID()
  const order=ids.filter(x=>x!==id)
  const edits={...config.edits},skip=[...config.skip],tomorrow={...config.tomorrow}
  if(op==='edit'){
   edits[id]={...fields,custom:!!editor.custom}
   const pos=fields.priority==='High'?0:order.length
   order.splice(ids.includes(id)&&fields.priority===(editor.priority||'Normal')?ids.indexOf(id):pos,0,id)
  }else{
   if(op==='postpone'){
    const {name,subject,task,minutes,locked,priority,custom}=editor
    tomorrow[id]={name,subject,task,minutes,locked:true,priority,custom}
   }
   delete edits[id];skip.push(id)
  }
  persist({...config,edits,skip,order,tomorrow})
 }
 function drag({active,over}){
  if(!over||over.id===active.id||busy)return
  persist({...config,order:arrayMove(ids,ids.indexOf(active.id),ids.indexOf(over.id))})
 }
 return <>
  <div className="between"><h2>Today’s plan</h2><button className="soft" disabled={busy} onClick={()=>setEditor({custom:true,minutes:25,task:'Study',subject:branches[0]})}>+ Add task</button></div>
  <div className="between planInfo"><p aria-live="polite">{busy?'Saving…':duration(mins)+' planned · '+duration(budget)+' available'}</p><button className="ghost" disabled={busy} onClick={()=>setEditor({reset:true})}>Reset</button></div>
  {mins>budget&&<p className="over">Over budget by {duration(mins-budget)}. Adjust a task or your daily goal.</p>}
  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drag}>
   <SortableContext items={ids} strategy={verticalListSortingStrategy}>
    {items.map((item,index)=><Block key={item.id} item={item} index={index} disabled={busy} start={start} edit={t=>setEditor({...t,original:topics.find(x=>x.id===t.id)?.name})}/>)}
   </SortableContext>
  </DndContext>
  {!items.length&&<p className="blank">No more blocks scheduled today.</p>}
  {!!outside.length&&<p className="over">Outside today’s budget · Shorten a task or lock it to keep it in the plan.</p>}
  {outside.map(([id,t])=><div key={id} className="row"><div className="grow">{t.name} · {t.minutes} min</div>
    <button onClick={()=>setEditor({...t,id,original:topics.find(x=>x.id===id)?.name})}>Edit</button></div>)}
  {Object.values(config.tomorrow).map((t,i)=><p key={i} className="above">Tomorrow · {t.name} · {t.minutes} min</p>)}
  {editor&&<Editor item={editor} branches={branches} close={()=>setEditor(null)} submit={submit} busy={busy} active={active===editor.id}/>}
 </>
}
let root
export function mount(node,props){
 root?.unmount()
 root=node?createRoot(node):null
 root?.render(<Board {...props}/>)
}
