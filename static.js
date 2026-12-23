// Static build: read ./data/*.json, keep writes in this browser's localStorage.
// Same shapes as medup.py returns, so desk.js calls the same paths either way.
const KEY = 'medup.'
const get = (name, fallback) => { try { return JSON.parse(localStorage[KEY + name]) ?? fallback } catch { return fallback } }
const put = (name, value) => localStorage[KEY + name] = JSON.stringify(value)
const load = async path => { const res = await fetch(path, { cache: 'no-store' }); if (!res.ok) throw Error('Missing ' + path); return res.json() }
let stateDoc, lectures, passages

// The export writes data/state.json. If it is there, this page is the static build.
export async function staticMode() {
 try { const res = await fetch('./data/state.json', { cache: 'no-store' }); if (!res.ok) return false; stateDoc = await res.json(); return true } catch { return false }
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
  if (path === 'prefs') { put('prefs', obj); return true }
  if (path === 'log') {
   const logs = get('logs', [])
   if (!logs.some(l => l.id === obj.id)) logs.push(obj)
   put('logs', logs)
   return true
  }
  throw Error('Unsupported write ' + path)
 }
 if (path === 'state') {
  const doc = stateDoc || (stateDoc = await load('./data/state.json'))
  const known = new Set(doc.logs.map(l => l.id))
  return { ...doc, prefs: { ...doc.prefs, ...get('prefs', {}) }, logs: [...doc.logs, ...get('logs', []).filter(l => !known.has(l.id))] }
 }
 if (path === 'lectures') return lectures || (lectures = await load('./data/lectures/index.json'))
 if (path.startsWith('lecture?id=')) return load('./data/lectures/' + encodeURIComponent(decodeURIComponent(path.slice(11))) + '.json')
 if (path.startsWith('search?q=')) return searchText(decodeURIComponent(path.slice(9)))
 if (path.startsWith('passage?id=')) { await index(); return passages.find(p => p.id === +path.slice(11))?.text || '' }
 throw Error('Unsupported read ' + path)
}
