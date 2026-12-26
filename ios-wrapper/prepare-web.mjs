import {cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

const publicRepo = 'https://github.com/ahmedgtrx/dashboard.git';
const pinnedCommit='7b657f73265eb3bf865714cd635b76905569891e';
const here=resolve(import.meta.dirname);
const tmp=mkdtempSync(join(tmpdir(),'medup-ios-public-'));
try {
 const source=join(tmp,'source');
 if(process.env.MEDUP_PUBLIC_SOURCE) {
  const local=resolve(process.env.MEDUP_PUBLIC_SOURCE);
  const found=execFileSync('git',['rev-parse','HEAD'],{cwd:local,encoding:'utf8'}).trim();
  if(found!==pinnedCommit||execFileSync('git',['status','--porcelain'],{cwd:local,encoding:'utf8'}).trim())throw Error('Explicit public source must be a clean pinned checkout');
  cpSync(resolve(process.env.MEDUP_PUBLIC_SOURCE),source,{recursive:true,filter:p=>!/(?:^|[\\/])(?:\.git|node_modules)(?:[\\/]|$)/.test(p)});
 }
 else {
  execFileSync('git',['clone','--depth','1','--branch','main',publicRepo,source],{stdio:'inherit'});
  // Fail closed if the pinned version changes rather than silently package new data.
  const found=execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim();
  if(found!==pinnedCommit)throw Error('Public source advanced; explicitly review and pin the updated revision');
 }
 const state=JSON.parse(readFileSync(join(source,'data/state.json'),'utf8'));
 if(Object.keys(state).some(k=>!['topics','exams','classes','prefs','bank','count'].includes(k))||Object.keys(state.prefs??{}).length)throw Error('Unexpected personal fields in public export');
 for(const topic of state.topics){topic.studied=false;if(typeof topic.source==='string')topic.source=topic.source.replace(/\s*\(stopped at[^)]*\)/gi,'');}
 writeFileSync(join(source,'data/state.json'),JSON.stringify(state));
 // The staging build is explicitly offline; no live legacy Supabase calls or credentials.
 const staticPath=join(source,'static.js');
 let js=readFileSync(staticPath,'utf8');
 const start=js.indexOf("import { createClient }");
 const end=js.indexOf('const get =');
 if(start<0||end<0)throw Error('Unknown static data implementation');
 js=js.slice(0,start)+"const KEY='medup.';\nconst cloud=null;\n"+js.slice(end);
 const authStart=js.indexOf('export async function cloudStart()'),authEnd=js.indexOf('// One row per preference key');
 if(authStart<0||authEnd<0)throw Error('Unknown authentication implementation');
 js=js.slice(0,authStart)+"export async function cloudStart(){return null}\nexport const cloudUser=()=>null\nexport function watchAuth(){}\nexport async function signInPassword(){throw Error('Cloud sync is not available in this offline build.')}\nexport async function signOutCloud(){}\n"+js.slice(authEnd);
 writeFileSync(staticPath,js);
 const deskPath=join(source,'desk.js');
 let desk=readFileSync(deskPath,'utf8');
 const syncStart=desk.indexOf('const syncButton='),syncEnd=desk.indexOf('\n',syncStart);
 if(syncStart<0||syncEnd<0)throw Error('Unknown sync-button implementation');
 desk=desk.slice(0,syncStart)+`const syncButton=()=>'<span class="pill" title="No account sync in this staging build">Offline build</span>'`+desk.slice(syncEnd);
 desk=desk.replace("if(STATIC&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})","// Bundle already available offline; no service worker in native app.");
 writeFileSync(deskPath,desk);
 execFileSync('npm',['ci','--no-audit','--no-fund'],{cwd:source,stdio:'inherit'});
 execFileSync('npm',['run','build'],{cwd:source,stdio:'inherit'});
 const www=join(here,'www'); if(www!==join(here,'www'))throw Error('Unexpected output directory');
 rmSync(www,{recursive:true,force:true}); mkdirSync(www,{recursive:true});
 for(const entry of ['index.html','style.css','app.js','manifest.json','icons','data','figures'])cpSync(join(source,entry),join(www,entry),{recursive:true});
 const bundle=readFileSync(join(www,'app.js'),'utf8');
 if(bundle.includes('supabase.co')||bundle.includes('sb_publishable_'))throw Error('Legacy cloud config leaked into offline app');
 const html=readFileSync(join(www,'index.html'),'utf8');
 writeFileSync(join(www,'index.html'),html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; img-src \'self\' data: https:; style-src \'self\' \'unsafe-inline\'; script-src \'self\' \'unsafe-inline\'; connect-src \'self\'; object-src \'none\'; base-uri \'none\'">'));
 console.log('Sanitized bundled offline UI ready; no personal logs/preferences/studied flags or legacy cloud config.');
}finally{rmSync(tmp,{recursive:true,force:true})}
