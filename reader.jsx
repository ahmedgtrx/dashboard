import React,{useState,useRef,useEffect} from 'react'
import {createRoot} from 'react-dom/client'

function lines(body){
 return body.split(/\n\n+/).map((text,i)=>{
  const figure=text.match(/^!\[(.*)\]\((?:\.\.\/)+images\/([\w-]+\.png)\)$/s)
  if(figure)return <figure key={i}><img loading="eager" src={'./figures/'+figure[2]} alt={figure[1]}/></figure>
  if(text.startsWith('# '))return null
  if(/^#{2,6} /.test(text))return <h3 key={i}>{text.replace(/^#+ /,'')}</h3>
  if(text.startsWith('[RxFlow lecture]'))return null
  if(text.startsWith('> '))return <blockquote key={i}>{text.slice(2)}</blockquote>
  if(text.startsWith('| ')&&text.includes('\n| ---')){
   const rows=text.split('\n').map(r=>r.slice(1,-1).split(/(?<!\\)\|/).map(c=>c.replaceAll('\\|','|').replaceAll('<br>','\n').trim()))
   return <div key={i} className="tableWrap"><table><tbody>{rows.map((r,j)=>j===1?null:<tr key={j}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
  }
  return <p key={i}>{text}</p>
 })
}
function Reader({record,api,back}){
 const [doc,setDoc]=useState(null),ref=useRef(null),[copied,copy]=useState(false)
 useEffect(()=>{
  const dlg=ref.current
  dlg.showModal()
  api('lecture?id='+encodeURIComponent(record.id)).then(setDoc).catch(()=>setDoc({error:true}))
  return ()=>dlg.close()
 },[])
 return <dialog ref={ref} className="reader" onCancel={back}>
  <div className="readerTools"><button onClick={back}>← Library</button>
   <a href={record.url} target="_blank" rel="noreferrer">RxFlow ↗</a>
   {doc?.path&&<button className="soft" onClick={async()=>{await navigator.clipboard.writeText(doc.path);copy(true)}}>{copied?'Copied':'Copy .md path'}</button>}
  </div>
  <small>{record.module} {record.branch}</small>
  <h2>{record.title}</h2>
  <p>Course material · Check OCR and figures against the original.</p>
  {doc?.body?lines(doc.body):doc?.error?'Lecture unavailable. Please refresh the library.':'Opening…'}
 </dialog>
}
function Browser({api,records,selected}){
 const [folder,setFolder]=useState(''),[text,setText]=useState(''),[current,open]=useState(selected)
 const group=r=>[r.module,r.branch].filter(Boolean).join(' / ')
 const groups=[...new Set(records.map(group))]
 const matches=records.filter(r=>(!folder||folder===group(r))&&r.title.replaceAll('_',' ').toLowerCase().includes(text.trim().toLowerCase()))
 return <>
  <div className="between"><h2>402 lectures</h2><span className="pill">{matches.length} of {records.length}</span></div>
  <div className="two">
   <select aria-label="Subject folder" value={folder} onChange={e=>setFolder(e.target.value)}><option value="">All subjects</option>{groups.map(g=><option key={g}>{g}</option>)}</select>
   <input type="search" placeholder="Filter titles" aria-label="Filter titles" value={text} onChange={e=>setText(e.target.value)}/>
  </div>
  {!matches.length&&<p className="blank">No matching lectures.</p>}
  {groups.map(g=>{
   const rows=matches.filter(r=>group(r)===g)
   return rows.length?<details className="folder" key={g} open={!!(text||folder)}>
    <summary>{g} · {rows.length}</summary>
    {rows.map(r=><button className="lectureRow" key={r.id} onClick={()=>open(r)}>{r.title.replaceAll('_',' ')} <span>→</span></button>)}
   </details>:null
  })}
  {current&&<Reader api={api} record={current} back={()=>open(null)}/>}
 </>
}
let root,records=[]
export function libraryRoot(node,api){
 root?.unmount()
 root=null
 if(!node)return
 const instance=root=createRoot(node)
 api('lectures').then(rows=>{
  if(root!==instance)return
  records=rows
  instance.render(<Browser api={api} records={rows}/>)
 }).catch(()=>instance===root&&instance.render(<p>Unable to load the lecture catalog. Run export-static.py on the PC.</p>))
}
export function openLecture(path,api){
 const record=records.find(r=>path.replaceAll('\\','/').endsWith('/'+r.path))
 if(record)root.render(<Browser key={crypto.randomUUID()} api={api} records={records} selected={record}/>)
}
