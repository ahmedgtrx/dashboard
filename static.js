// Static build: read ./data/*.json, keep writes in this browser's localStorage.
// Signed in, settings, the planner task list and the session log also live in Supabase, so the phone and the PC share one desk.
import { createClient } from '@supabase/supabase-js'
const KEY = 'medup.'
const CLOUD_URL = 'https://lxoizislvaiyrxcfbtho.supabase.co'
const CLOUD_KEY = 'sb_publishable_bs0-n3aw59o82BYf4du5qQ_LRHm60fI'
const cloud = createClient(CLOUD_URL, CLOUD_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })
const get = (name, fallback) => { try { return JSON.parse(localStorage[KEY + name]) ?? fallback } catch { return fallback } }
const put = (name, value) => localStorage[KEY + name] = JSON.stringify(value)
const load = async path => { const res = await fetch(path, { cache: 'no-store' }); if (!res.ok) throw Error('Missing ' + path); return res.json() }
let stateDoc, lectures, passages, user = null

// The export writes data/state.json. If it is there, this page is the static build.
export async function staticMode() {
 try { const res = await fetch('./data/state.json', { cache: 'no-store' }); if (!res.ok) return false; stateDoc = await res.json(); return true } catch { return false }
}

export async function cloudStart() {
 try { const { data } = await cloud.auth.getSession(); user = data.session?.user || null } catch { user = null }
 return user
}

export const cloudUser = () => user

export function watchAuth(cb) {
 cloud.auth.onAuthStateChange((_event, session) => { user = session?.user || null; cb(user) })
}

export async function sendCode(email) {
 const { error } = await cloud.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.href.split('#')[0] } })
 if (error) throw Error(error.message)
}

export async function verifyCode(email, token) {
 const { data, error } = await cloud.auth.verifyOtp({ email, token: String(token).trim(), type: 'email' })
 if (error) throw Error(error.message)
 user = data.user
}

export async function signOutCloud() {
 await cloud.auth.signOut()
 user = null
}

// One row per preference key and one row per logged session, each stamped with the owning user id.
async function cloudRead() {
 const [state, sessions] = await Promise.all([
  cloud.from('desk_state').select('key,value'),
  cloud.from('desk_sessions').select('payload')
 ])
 if (state.error) throw Error(state.error.message)
 if (sessions.error) throw Error(sessions.error.message)
 const prefs = {}
 for (const row of state.data) prefs[row.key] = row.value
 return { prefs, logs: sessions.data.map(r => r.payload) }
}

// Settings go in desk_state. The day plan is not a setting: it is stored one row per task in desk_tasks.
async function cloudSavePrefs(prefs) {
 const rows = Object.entries(prefs).filter(([key]) => key !== 'dayPlan').map(([key, value]) => ({ user_id: user.id, key, value: value ?? null }))
 if (!rows.length) return
 const { error } = await cloud.from('desk_state').upsert(rows, { onConflict: 'user_id,key' })
 if (error) throw Error('Not saved to your account: ' + error.message)
}

async function cloudSaveLog(entry) {
 const { error } = await cloud.from('desk_sessions').upsert({ user_id: user.id, id: entry.id, day: entry.day || null, payload: entry }, { onConflict: 'user_id,id', ignoreDuplicates: true })
 if (error) throw Error('Not saved to your account: ' + error.message)
}

// The planner list is one row per task, so a task added, edited, finished or removed on one device
// merges into the plan on the other instead of one whole day plan overwriting the other.
const dateOf = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
const todayStr = () => dateOf(new Date())
const shiftDay = (day, n) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); return dateOf(d) }
const planIds = plan => [...new Set([...Object.keys(plan?.edits || {}), ...Object.keys(plan?.tomorrow || {}), ...(plan?.skip || [])])]

async function cloudReadTasks(day) {
 const { data, error } = await cloud.from('desk_tasks').select('id,day,status,name,subject,activity,minutes,priority,locked,custom,position').in('day', [day, shiftDay(day, -1)])
 if (error) throw Error(error.message)
 return data
}

// Rows for one day plan. A task the new plan no longer has is written as deleted, so it cannot come back from the cloud.
function taskRows(plan, before) {
 const day = plan?.day || before?.day
 if (!day) return []
 if (!plan) return planIds(before).map(id => ({ id, day, status: 'deleted' }))
 const order = plan.order || [], edits = plan.edits || {}, rows = [], seen = new Set()
 const row = (id, status, t, position = null) => {
  if (seen.has(id)) return
  seen.add(id)
  rows.push({ id, day, status, position, name: t?.name ?? null, subject: t?.subject ?? null, activity: t?.task ?? null, minutes: t?.minutes ?? null, priority: t?.priority || 'Normal', locked: !!t?.locked, custom: !!t?.custom })
 }
 for (const id of [...new Set([...order.filter(id => edits[id]), ...Object.keys(edits)])]) row(id, 'active', edits[id], order.includes(id) ? order.indexOf(id) : null)
 for (const id of plan.skip || []) row(id, 'skip', edits[id] || before?.edits?.[id])
 for (const [id, t] of Object.entries(plan.tomorrow || {})) row(id, 'tomorrow', t)
 if (before?.day === day) for (const id of planIds(before)) row(id, 'deleted')
 return rows
}

async function cloudSaveTasks(rows) {
 if (!rows.length) return
 const stamp = new Date().toISOString()
 const { error } = await cloud.from('desk_tasks').upsert(rows.map(r => ({ ...r, user_id: user.id, updated_at: stamp })), { onConflict: 'user_id,id' })
 if (error) throw Error('Not saved to your account: ' + error.message)
}

async function cloudDoneTask(id, day) {
 if (!id) return
 const { error } = await cloud.from('desk_tasks').update({ status: 'done', updated_at: new Date().toISOString() }).eq('id', id).eq('day', day || todayStr())
 if (error) console.warn(error)
}

// Same precedence as the rest of the desk: the export first, then this browser, then the account.
function mergeTasks(plan, rows, day) {
 const base = plan?.day === day ? plan
  : plan?.nextDay === day ? { day, edits: { ...(plan.tomorrow || {}) }, order: Object.keys(plan.tomorrow || {}), skip: [], tomorrow: {} }
  : { day, edits: {}, order: [], skip: [], tomorrow: {} }
 const next = { day, edits: { ...base.edits }, order: [...(base.order || [])], skip: [...(base.skip || [])], tomorrow: { ...(base.tomorrow || {}) }, nextDay: shiftDay(day, 1) }
 const drop = id => { delete next.edits[id]; delete next.tomorrow[id]; next.order = next.order.filter(x => x !== id); next.skip = next.skip.filter(x => x !== id) }
 const fill = r => { const t = {}; for (const k of ['name', 'subject', 'minutes', 'priority', 'locked', 'custom']) if (r[k] !== null && r[k] !== undefined) t[k] = r[k]; if (r.activity !== null && r.activity !== undefined) t.task = r.activity; return t }
 const keep = r => { next.edits[r.id] = { ...next.edits[r.id], ...fill(r) }; if (!next.order.includes(r.id)) next.order.push(r.id) }
 const at = new Map()
 for (const r of rows) {
  if (r.day === day) {
   if (r.status === 'deleted' || r.status === 'done') drop(r.id)
   else if (r.status === 'skip') { drop(r.id); if (!next.skip.includes(r.id)) next.skip.push(r.id) }
   else if (r.status === 'active') { keep(r); if (r.position !== null) at.set(r.id, r.position) }
   else if (r.status === 'tomorrow') next.tomorrow[r.id] = { ...next.tomorrow[r.id], ...fill(r) }
  } else if (r.day === shiftDay(day, -1) && r.status === 'tomorrow') keep(r)
 }
 if (at.size) next.order.sort((a, b) => (at.has(a) ? at.get(a) : 1e6) - (at.has(b) ? at.get(b) : 1e6))
 return next
}

async function index() {
 if (passages) return
 const doc = await load('./data/search.json')
 passages = doc.passages.map(p => ({ ...p, low: p.text.toLowerCase(), lowTitle: p.title.toLowerCase() }))
}

const escape = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function searchText(q) {
 await index()
 const terms = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 9)
 if (!terms.length) return []
 const patterns = terms.map(t => new RegExp('(^|[^\\p{L}\\p{N}])' + escape(t), 'gu'))
 const found = []
 for (const p of passages) {
  if (!terms.every(t => p.low.includes(t))) continue
  let score = 0
  for (let i = 0; i < terms.length; i++) score += (p.low.match(patterns[i]) || []).length
  if (terms.every(t => p.lowTitle.includes(t))) score += 20
  const at = Math.max(0, p.low.indexOf(terms[0]) - 70)
  const excerpt = (at ? '… ' : '') + p.text.slice(at, at + 240).replace(/\s+/g, ' ').trim() + ' …'
  found.push({ rowid: p.id, title: p.title, ref: p.ref, link: p.link, excerpt, score })
 }
 return found.sort((a, b) => b.score - a.score).slice(0, 12).map(({ score, ...rest }) => rest)
}

export async function staticApi(path, obj) {
 if (obj) {
  if (path === 'prefs') {
   const before = get('prefs', {})
   put('prefs', obj)
   if (user) { await cloudSavePrefs(obj); await cloudSaveTasks(taskRows(obj.dayPlan, before?.dayPlan)) }
   return true
  }
  if (path === 'log') {
   const logs = get('logs', [])
   if (!logs.some(l => l.id === obj.id)) logs.push(obj)
   put('logs', logs)
   if (user) { await cloudSaveLog(obj); await cloudDoneTask(obj.topic, obj.day) }
   return true
  }
  throw Error('Unsupported write ' + path)
 }
 if (path === 'state') {
  const doc = stateDoc || (stateDoc = await load('./data/state.json'))
  const local = { prefs: get('prefs', {}), logs: get('logs', []) }
  let shared = { prefs: {}, logs: [] }
  if (user) { try { shared = await cloudRead() } catch (err) { console.warn(err) } }
  const known = new Set(doc.logs.map(l => l.id))
  const extra = local.logs.filter(l => !known.has(l.id))
  const seen = new Set(extra.map(l => l.id))
  const prefs = { ...doc.prefs, ...local.prefs, ...shared.prefs }
  if (user) { try { const day = todayStr(); prefs.dayPlan = mergeTasks(prefs.dayPlan, await cloudReadTasks(day), day) } catch (err) { console.warn(err) } }
  return {
   ...doc,
   prefs,
   logs: [...doc.logs, ...extra, ...shared.logs.filter(l => !known.has(l.id) && !seen.has(l.id))]
  }
 }
 if (path === 'lectures') return lectures || (lectures = await load('./data/lectures/index.json'))
 if (path.startsWith('lecture?id=')) return load('./data/lectures/' + encodeURIComponent(decodeURIComponent(path.slice(11))) + '.json')
 if (path.startsWith('search?q=')) return searchText(decodeURIComponent(path.slice(9)))
 if (path.startsWith('passage?id=')) { await index(); return passages.find(p => p.id === +path.slice(11))?.text || '' }
 throw Error('Unsupported read ' + path)
}
