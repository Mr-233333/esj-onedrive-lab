/* ESJ Helper OneDrive lab 0.1.2. No runtime dependencies. */
(function(global){
'use strict';
const VERSION='0.1.2', P='esj-od-lab-v01:', GRAPH='https://graph.microsoft.com/v1.0', AUTH='https://login.microsoftonline.com/consumers/oauth2/v2.0', SCOPE='https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access';
const enc=new TextEncoder(), MiB=1024*1024;
const isGuid=x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const safeCode=x=>typeof x==='string'&&/^[a-z0-9_.-]{1,80}$/i.test(x)?x:'unknown';
const err=(kind,status=0,code='')=>Object.assign(new Error(kind),{kind,status,code:safeCode(code)});
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
async function hash(data){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');}
async function pkce(){const verifier=random();return {verifier,challenge:b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(verifier)))),state:random()};}
function verifyState(got,txn){return typeof got==='string'&&!!txn&&got===txn.state&&Date.now()-txn.started<30*60*1000&&Date.now()>=txn.started-5000;}
function safeFailure(e){return {kind:safeCode(e&&e.kind||'unexpected'),http:Number(e&&e.status)||0,code:safeCode(e&&e.code||'unknown'),...(e&&e.stage?{stage:safeCode(e.stage)}:{}),...(e&&Array.isArray(e.attempts)?{downloadURLAttempts:e.attempts.map(x=>({source:safeCode(x.source),result:safeCode(x.result),http:Number(x.http)||0}))}:{})};}
function validateToken(body,old){
  if(!body||typeof body.access_token!=='string'||!body.access_token||!Number.isFinite(Number(body.expires_in))||Number(body.expires_in)<=0)throw err('token_response_invalid');
  if(body.scope&&!/(?:^|[ /])Files\.ReadWrite\.AppFolder(?:\s|$)/i.test(body.scope))throw err('appfolder_scope_missing');
  if(body.scope&&/(?:^|[ /])Files\.ReadWrite(?:\.All)?(?:\s|$)/i.test(body.scope))throw err('unexpected_broad_scope');
  return {access:body.access_token,refresh:typeof body.refresh_token==='string'&&body.refresh_token?body.refresh_token:(old&&old.refresh)||null,accessExpiresAt:Date.now()+Number(body.expires_in)*1000,grantAt:old?old.grantAt:Date.now(),lifetimeSeconds:Number(body.expires_in)};
}
function tokenForm(client,redirect,extra){if(!isGuid(client))throw err('client_id_invalid');return new URLSearchParams(Object.assign({client_id:client,redirect_uri:redirect,scope:SCOPE},extra));}
function authorizeURL(client,redirect,p,quiet){
  const params=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:redirect,response_mode:'query',scope:SCOPE,state:p.state,code_challenge:p.challenge,code_challenge_method:'S256'});
  if(quiet)params.set('prompt','none');return AUTH+'/authorize?'+params;
}
function itemPath(id){return '/me/drive/items/'+encodeURIComponent(id);}
function filePath(root,name){if(!/^esj-lab-[a-z0-9_-]+\.(json|txt|epub|zip)$/i.test(name))throw err('unsafe_filename');return itemPath(root)+':/'+encodeURIComponent(name)+':';}
// Store-only ZIP: valid CRC32, local headers, central directory and EOCD.
const CRCTAB=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(a){let c=0xffffffff;for(let i=0;i<a.length;i++)c=CRCTAB[(c^a[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(files, type='application/zip'){
  const parts=[],central=[];let off=0,cs=0;
  for(const [name,input] of files){
    const n=enc.encode(name),d=typeof input==='string'?enc.encode(input):input,crc=crc32(d);
    const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);h.set(n,30);
    const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,d.length,true);w.setUint32(24,d.length,true);w.setUint16(28,n.length,true);w.setUint32(42,off,true);c.set(n,46);
    parts.push(h,d);central.push(c);off+=h.length+d.length;cs+=c.length;
  }
  const e=new Uint8Array(22),z=new DataView(e.buffer);z.setUint32(0,0x06054b50,true);z.setUint16(8,files.length,true);z.setUint16(10,files.length,true);z.setUint32(12,cs,true);z.setUint32(16,off,true);
  return new Blob([...parts,...central,e],{type});
}
function epub(){return zip([
 ['mimetype','application/epub+zip'],
 ['META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
 ['EPUB/content.opf','<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:5bf92420-5d71-4c52-b1ca-538e3ea0cd80</dc:identifier><dc:title>ESJ 合成测试</dc:title><dc:language>zh</dc:language><meta property="dcterms:modified">2026-12-30T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>'],
 ['EPUB/nav.xhtml','<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh"><head><title>目录</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">合成章节</a></li></ol></nav></body></html>'],
 ['EPUB/chapter.xhtml','<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" lang="zh"><head><title>合成章节</title></head><body><p>繁體中文、简体中文、ひらがな、🙂。仅测试。</p></body></html>']
 ],'application/epub+zip');}
function payload(n){const b=new Uint8Array(n);let x=0x5e721f39;for(let i=0;i<n;i++){x^=x<<13;x^=x>>>17;x^=x<<5;b[i]=x&255;}return b;}
function zipFixture(n){return zip([['synthetic.txt','ESJ Helper synthetic test only.'],['payload.bin',payload(n)]]);}
function jsonFixture(rev){return new Blob([JSON.stringify({schema:1,synthetic:true,rev,reading:[{book:'合成书目',chapter:rev}],stats:{seconds:rev*60}})],{type:'application/json'});}
function txtFixture(){return new Blob(['ESJ Helper 合成测试\r\n繁體中文 / 简体中文 / 日本語 / 🙂\r\n'.repeat(256)],{type:'text/plain;charset=utf-8'});}
async function bodyError(r){
  let code='unknown';try{const b=await r.json();code=safeCode(typeof b.error==='string'?b.error:b.error&&b.error.code);}catch(_){}
  return err('http_error',r.status,code);
}
async function fetchTimed(url,opts={},ms=45000,parentSignal){
  const ac=new AbortController();let timed=false;
  const onAbort=()=>ac.abort();if(parentSignal){if(parentSignal.aborted)throw err('stopped');parentSignal.addEventListener('abort',onAbort,{once:true});}
  const timer=setTimeout(()=>{timed=true;ac.abort();},ms);
  try{
    const r=await fetch(url,Object.assign({credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'},opts,{signal:ac.signal}));
    if(!r.ok)throw await bodyError(r);
    // The timeout covers the response body as well as response headers.
    const mode=opts.result||'json';const data=mode==='bytes'?await r.arrayBuffer():mode==='empty'?null:await r.json();
    return {status:r.status,data};
  }catch(e){if(e.kind)throw e;if(parentSignal&&parentSignal.aborted)throw err('stopped');throw err(timed?'timeout':'network_or_cors');}
  finally{clearTimeout(timer);if(parentSignal)parentSignal.removeEventListener('abort',onAbort);}
}
function xhrUpload(url,token,blob,ms,signal,onProgress){
 return new Promise((resolve,reject)=>{
    const x=new XMLHttpRequest();let ended=false;
    const finish=(e,result)=>{if(ended)return;ended=true;if(signal)signal.removeEventListener('abort',abort);e?reject(e):resolve(result);};
    const abort=()=>{x.abort();finish(err('stopped'));};
    if(signal&&signal.aborted){finish(err('stopped'));return;}
    try{
      x.open('PUT',url,true);x.withCredentials=false;x.timeout=ms;
      x.setRequestHeader('Authorization','Bearer '+token);x.setRequestHeader('Content-Type','application/octet-stream');
      x.onload=()=>{if(x.status>=200&&x.status<300){try{finish(null,{status:x.status,data:JSON.parse(x.responseText)});}catch(_){finish(err('bad_json',x.status));}}else{let code;try{code=JSON.parse(x.responseText).error.code;}catch(_){}finish(err('http_error',x.status,code));}};
      x.onerror=()=>finish(err('network_or_cors'));x.ontimeout=()=>finish(err('timeout'));x.onabort=()=>finish(err('stopped'));
      if(onProgress)x.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded,e.total);};
      if(signal)signal.addEventListener('abort',abort,{once:true});
      x.send(blob);
    }catch(_){finish(err('xhr_unavailable'));}
 });
}
async function exchange(client,redirect,extra,old,signal){const response=await fetchTimed(AUTH+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:tokenForm(client,redirect,extra),redirect:'error'},45000,signal);return validateToken(response.data,old);}
async function graph(path,token,options={},ms=45000,signal){if(!path.startsWith('/me/drive/'))throw err('unsafe_graph_path');return fetchTimed(GRAPH+path,Object.assign({},options,{headers:Object.assign({},options.headers,{'Authorization':'Bearer '+token}),redirect:'error'}),ms,signal);}
function safeDownloadURL(value){try{if(typeof value!=='string'||!value.trim())throw 0;const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw 0;return u.href;}catch(_){throw err('invalid_download_url');}}
function inspectDownloadURL(item){
 let result='missing';
 for(const key of ['@microsoft.graph.downloadUrl','@content.downloadUrl']){
   if(!item||!Object.prototype.hasOwnProperty.call(item,key))continue;
   const x=item[key];if(x==null||x===''){result='empty';continue;}
   if(typeof x!=='string'){result='non_string';continue;}
   try{return {url:safeDownloadURL(x),result:key==='@microsoft.graph.downloadUrl'?'graph_annotation':'content_annotation'};}catch(_){result='invalid_or_non_https';}
 }
 return {result};
}
async function readBack(id,token,blob,signal,options={}){
 const attempts=[];let selected=null,source=null;
 // The documentation uses select (without $). Try unprojected metadata and
 // the generated file's path if the annotation is omitted from that response.
 const candidates=[
  ['documented_select',itemPath(id)+'?select=id,@microsoft.graph.downloadUrl'],
  ['unprojected_item',itemPath(id)],
  ...(options.path?[['unprojected_path',options.path]]:[])
 ];
 for(const [strategy,path] of candidates){
   let r;
   try{r=await graph(path,token,{},45000,signal);}
   catch(e){
     attempts.push({source:strategy,result:safeCode(e.kind),http:e.status||0});
     if(e.status===400||e.status===404)continue;
     Object.assign(e,{stage:'download_url_lookup',attempts});throw e;
   }
   if(!r.data||r.data.id!==id){
     attempts.push({source:strategy,result:'item_id_mismatch',http:r.status});
     if(!r.data||!r.data.id)continue;
     throw Object.assign(err('download_item_id_mismatch'),{stage:'download_url_lookup',attempts});
   }
   const found=inspectDownloadURL(r.data);attempts.push({source:strategy,result:found.result,http:r.status});
   if(found.url){selected=found.url;source=strategy;break;}
 }
 // An upload response may itself contain a short-lived link. This can verify
 // the bytes, but is explicitly NOT proof that a later device can retrieve them.
 if(!selected&&options.uploadedItem&&options.uploadedItem.id===id){
   const found=inspectDownloadURL(options.uploadedItem);attempts.push({source:'upload_response',result:found.result,http:0});
   if(found.url){selected=found.url;source='upload_response';}
 }
 if(!selected)throw Object.assign(err('download_url_unavailable',0,'no_safe_annotation'),{stage:'download_url_lookup',attempts});
 let bytes;
 try{bytes=(await fetchTimed(selected,{result:'bytes',redirect:'follow'},180000,signal)).data;}
 catch(e){Object.assign(e,{stage:'download_bytes',attempts});throw e;}
 const expected=await hash(await blob.arrayBuffer()),actual=await hash(bytes);
 if(bytes.byteLength!==blob.size||actual!==expected)throw Object.assign(err('integrity_mismatch'),{stage:'sha256',attempts});
 return {bytes:bytes.byteLength,sha256:actual,downloadURLSource:source,standaloneLookup:source!=='upload_response',downloadURLAttempts:attempts};
}
const api={VERSION,SCOPE,AUTH,GRAPH,isGuid,pkce,verifyState,validateToken,tokenForm,authorizeURL,itemPath,filePath,zip,epub,zipFixture,jsonFixture,txtFixture,crc32,hash,exchange,graph,readBack,safeFailure,safeDownloadURL,fetchTimed};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
if(!global.document)return;
const $=id=>document.getElementById(id);
let frag=new URLSearchParams(location.hash.slice(1));
if(global.top!==global.self){
  const nonce=frag.get('probe'),parent=frag.get('parent');
  if(nonce&&/^[a-f0-9]{32}$/.test(nonce)&&/^https:\/\/(www\.)?esjzone\.(one|cc)$/.test(parent||'')){
    let write=false;try{localStorage.setItem(P+'probe:'+nonce,'1');write=localStorage.getItem(P+'probe:'+nonce)==='1';}catch(_){}
    global.parent.postMessage({type:'esj-od-probe-v01',nonce,write},parent);
  }
  if($('app'))$('app').hidden=true;return;
}
const store={get(k){try{return JSON.parse(sessionStorage.getItem(P+k)||'null');}catch(_){return null;}},set(k,v){sessionStorage.setItem(P+k,JSON.stringify(v));},del(k){try{sessionStorage.removeItem(P+k);}catch(_){}}};
function saveLocal(k,v){try{localStorage.setItem(P+k,JSON.stringify(v));return true;}catch(_){return false;}}
function delLocal(k){try{localStorage.removeItem(P+k);}catch(_){}}
const isRandom=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const pendingKey=x=>isRandom(x)?'pending:'+x:null;
function purgePending(){
 try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(!k||!k.startsWith(P+'pending:'))continue;
 const x=k.slice((P+'pending:').length),v=loadLocal(k.slice(P.length));
 if(!isRandom(x)||!v||!verifyState(x,v.txn))localStorage.removeItem(k);
 }}catch(_){}
}
function takePending(x){
 const k=pendingKey(x);if(!k)return null;
 const v=loadLocal(k);delLocal(k);return v;
}
function discardPending(x){const k=pendingKey(x);if(k)delLocal(k);}
function validPending(v,x,redirect){
 return !!v&&verifyState(x,v.txn)&&isRandom(v.txn.verifier)&&isGuid(v.txn.client)
   &&v.txn.redirect===redirect&&['first','quiet_after_suite','followup'].includes(v.txn.mode)
   &&v.run&&v.run.client===v.txn.client&&v.run.phase==='waiting_callback'
   &&v.run.report&&Array.isArray(v.run.report.results);
}
function loadLocal(k){try{return JSON.parse(localStorage.getItem(P+k)||'null');}catch(_){return null;}}
const redirect=location.origin+location.pathname;
let state=store.get('run'),report=state&&state.report||loadLocal('lastReport')||null,token=store.get('token'),busy=false,stop=false,controller=null,wake=null;
function label(s){$('status').textContent=s;}
function persist(){if(state){state.report=report;store.set('run',state);}if(report)saveLocal('lastReport',report);}
function render(){
 const entries=report?report.results:[];const counts={PASS:0,FAIL:0,SKIP:0,INFO:0,NEEDS_USER:0};entries.forEach(x=>counts[x.status]=(counts[x.status]||0)+1);
 $('progress').textContent=report?counts.PASS+' PASS · '+counts.FAIL+' FAIL · '+(counts.SKIP+counts.NEEDS_USER)+' 待确认':'等待开始';
 $('log').replaceChildren();for(const row of entries){const li=document.createElement('li'),tag=document.createElement('strong');tag.textContent=row.status+' ';tag.className=row.status==='PASS'?'pass':row.status==='FAIL'?'fail':row.status==='SKIP'||row.status==='NEEDS_USER'?'skip':'';li.append(tag,document.createTextNode(row.test+(row.ms!=null?' · '+row.ms+'ms':'')+(row.detail?' · '+JSON.stringify(row.detail):'')));$('log').append(li);}
 $('log').scrollTop=$('log').scrollHeight;$('stop').disabled=!busy;$('start').disabled=busy;$('resume').hidden=busy||!report;$('clear').disabled=busy;
}
function add(test,status,detail={},ms){report.results.push({test,status,at:new Date().toISOString(),...(ms==null?{}:{ms:Math.round(ms)}),detail});persist();render();}
async function runCase(name,fn){const t=performance.now();label('正在执行：'+name);
 if(stop){add(name,'SKIP',{reason:'stopped'});return null;}
 try{const out=await fn();add(name,'PASS',out||{},performance.now()-t);return out||{};}catch(e){add(name,'FAIL',safeFailure(e),performance.now()-t);return null;}
}
function saveToken(t){token=t;store.set('token',t);}
function clearToken(){const txn=store.get('txn');if(txn)discardPending(txn.state);token=null;store.del('token');store.del('txn');}
async function lock(){if(!busy)return;try{if(navigator.wakeLock&&!document.hidden&&(!wake||wake.released)){wake=await navigator.wakeLock.request('screen');$('wake').textContent='屏幕常亮：已申请';}else if(!navigator.wakeLock)$('wake').textContent='屏幕常亮：不支持，请手动延长锁屏时间';}catch(_){$('wake').textContent='屏幕常亮：系统拒绝；测试仍可继续';}}
function setBusy(on){busy=on;if(on){stop=false;controller=new AbortController();lock();}else{if(wake)wake.release().catch(()=>{});wake=null;$('wake').textContent='屏幕常亮：已释放';}render();}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&busy)lock();});
const signal=()=>controller&&controller.signal;
function newReport(){
 const nonce=frag.get('launch');let bridge={source:'direct_page'};
 if(nonce&&/^[a-f0-9]{32}$/.test(nonce)){
   let visible=false;try{visible=localStorage.getItem(P+'probe:'+nonce)==='1';localStorage.removeItem(P+'probe:'+nonce);}catch(_){}
   bridge={source:'esj_userscript',iframeMessage:frag.get('bridge')==='ok',iframeStorageWrite:frag.get('write')==='1',iframeToTopStorageVisible:visible,esjGraphInvalidTokenProbe:/^(http[0-9]{3}|timeout|network_or_cors|unsupported)$/.test(frag.get('cors')||'')?frag.get('cors'):'not_run',credentialBridgeTested:false};
 }
 const prior=store.get('launch');if(bridge.source==='direct_page'&&prior)bridge=prior;
 return {version:VERSION,createdAt:new Date().toISOString(),environment:{userAgent:navigator.userAgent,secureContext:global.isSecureContext,cryptoSubtle:!!(global.crypto&&crypto.subtle),wakeLock:!!navigator.wakeLock},bridge,testsAreSynthetic:true,real24hExpiryTested:false,results:[]};
}
async function beginAuth(mode,quiet){
 if(!state||!isGuid(state.client))throw err('client_id_invalid');const p=await pkce();
 const previous=store.get('txn');if(previous)discardPending(previous.state);
 purgePending();
 const txn={state:p.state,verifier:p.verifier,started:Date.now(),client:state.client,redirect,mode,quiet};
 store.set('txn',txn);state.phase='waiting_callback';persist();
 // A short-lived, one-time PKCE transaction only. Never store access/refresh tokens here.
 const key=pendingKey(txn.state);
 if(!saveLocal(key,{txn,run:{client:state.client,large:!!state.large,retain:!!state.retain,phase:'waiting_callback',report}})){
   add('跨上下文授权备用恢复','INFO',{available:false,reason:'local_storage_unavailable'});
 }
 location.assign(authorizeURL(state.client,redirect,p,quiet));
}
function finish(text){
 state.phase='done';report.finishedAt=new Date().toISOString();
 if(!state.retain)clearToken();persist();setBusy(false);label(text+(state.retain&&token?' · 已保留本标签页凭据供复测。':' · 本页没有保留测试凭据。'));
}
async function rootCheck(){const r=await graph('/me/drive/special/approot',token.access,{},45000,signal());if(typeof r.data.id!=='string'||!r.data.folder)throw err('approot_invalid');return r.data.id;}
async function callback(params){
 const got=params.get('state');let txn=store.get('txn'),recovered=false;
 const backup=takePending(got);store.del('txn');
 if(txn&&!verifyState(got,txn)){
   discardPending(txn.state);
   if(state&&report){setBusy(true);add('OAuth state / PKCE 回调','FAIL',{reason:'state_missing_mismatch_or_expired'});finish('授权回调校验失败');return;}
   txn=null;
 }
 if(!txn||!state||!state.report){
   if(validPending(backup,got,redirect)){
     txn=backup.txn;state=backup.run;report=state.report;recovered=true;
     // Never reuse a token from an unrelated tab/session.
     token=null;store.del('token');persist();
     $('client').value=state.client;$('large').checked=state.large;$('retain').checked=state.retain;
   }else{
     report=report||newReport();report.results.push({test:'OAuth 回调会话恢复',status:'FAIL',at:new Date().toISOString(),detail:{reason:'session_storage_missing_or_no_valid_backup'}});
     saveLocal('lastReport',report);render();label('授权事务已丢失或失效，请导出报告后重新开始。');return;
   }
 }
 setBusy(true);
 if(!verifyState(got,txn)||txn.client!==state.client||txn.redirect!==redirect){add('OAuth state / PKCE 回调','FAIL',{reason:'state_missing_mismatch_or_expired'});finish('授权回调校验失败');return;}
 if(recovered){
   add('OAuth 回调会话恢复','FAIL',{reason:'session_storage_missing'});
   add('短时 PKCE 事务备用恢复','PASS',{oneTime:true,containsTokens:false});
 }else add('OAuth 回调会话恢复','PASS',{source:'session_storage'});
 add('OAuth state 回调校验','PASS',{mode:txn.mode});
 if(params.has('error')){
   add(txn.quiet?'顶层无交互重新认证':'首次微软授权',txn.quiet?'NEEDS_USER':'FAIL',{oauthError:safeCode(params.get('error')),mode:txn.mode});
   finish(txn.quiet?'静默认证未完成；必要时请手动重新连接':'微软授权未完成');return;
 }
 if(!params.get('code')){add('OAuth 回调','FAIL',{reason:'code_missing'});finish('授权未返回 code');return;}
 const ok=await runCase(txn.quiet?'无交互授权码真实交换':'PKCE 授权码真实交换',async()=>{
   const t=await exchange(state.client,redirect,{grant_type:'authorization_code',code:params.get('code'),code_verifier:txn.verifier},null,signal());saveToken(t);
   return {refreshTokenIssued:!!t.refresh,accessLifetimeSeconds:t.lifetimeSeconds};
 });
 if(!ok){finish('授权码交换失败');return;}
 if(txn.mode==='first'){
   const root=await runCase('仅 AppFolder 权限访问',async()=>{await rootCheck();return {access:'app_folder_only_requested'};});
   if(!root){finish('专属文件夹访问失败，没有请求扩大权限');return;}
   if(recovered){await afterReload(false);return;}
   state.phase='reload_probe';persist();label('正在自动刷新页面，验证凭据与进度能否恢复…');location.reload();return;
 }
 await runCase('重新认证后 Graph 可用性',async()=>{await rootCheck();return {authenticated:true};});
 finish('测试结束');
}
async function forceRefresh(name){
 if(!token||!token.refresh){add(name,'SKIP',{reason:'no_refresh_token'});return false;}
 const old=token;const result=await runCase(name,async()=>{
   const t=await exchange(state.client,redirect,{grant_type:'refresh_token',refresh_token:old.refresh},old,signal());
   saveToken(t);return {refreshTokenRotated:t.refresh!==old.refresh,accessTokenChanged:t.access!==old.access,accessLifetimeSeconds:t.lifetimeSeconds,grantAgeHours:Math.round((Date.now()-old.grantAt)/36000)/100};
 });
 return !!result;
}
async function fileSuite(){
 let root;const found=await runCase('获取应用目录',async()=>{root=await rootCheck();return {folder:true};});
 if(!found)return;
 const prefix='esj-lab-'+Array.from(crypto.getRandomValues(new Uint8Array(10)),x=>x.toString(16).padStart(2,'0')).join('');
 const names=new Set();const ids=new Map();
 async function put(name,blob,method,testName,previousId=null){
   names.add(name);const path=filePath(root,name);let item,uploadMs;
   const uploaded=await runCase(testName+' · 上传确认',async()=>{
     const start=performance.now();
     const r=method==='xhr'?await xhrUpload(GRAPH+path+'/content',token.access,blob,180000,signal(),(done,total)=>label('XHR 上传 '+Math.round(done/total*100)+'%')):await graph(path+'/content',token.access,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:blob},180000,signal());
     if(!r.data||typeof r.data.id!=='string'||!r.data.id)throw err('upload_response_invalid');
     uploadMs=Math.round(performance.now()-start);item=r.data;ids.set(name,item.id);
     const reported=typeof item.size==='number'&&Number.isFinite(item.size)?item.size:null;
     return {method,http:r.status,expectedBytes:blob.size,reportedBytes:reported,sizeMatches:reported===null?null:reported===blob.size,uploadMs,...(previousId==null?{}:{sameItem:item.id===previousId})};
   });
   if(!uploaded){add(testName,'SKIP',{reason:'upload_not_confirmed'});return null;}
   const verified=await runCase(testName,async()=>{
     if(previousId!=null&&item.id!==previousId)throw err('overwrite_id_changed');
     const readStart=performance.now(),check=await readBack(item.id,token.access,blob,signal(),{path,uploadedItem:item});
     return {...check,method,uploadMs,downloadAndVerifyMs:Math.round(performance.now()-readStart),...(previousId==null?{}:{sameItem:true})};
   });
   if(name.endsWith('-sync.json')&&verified&&!verified.standaloneLookup)
     add('JSON 独立读取','FAIL',{reason:'only_upload_response_link_available'});
   return {id:item.id,verified:!!verified};
 }
 async function fixture(labelText,extension,make,method='fetch'){
   if(stop){add(labelText,'SKIP',{reason:'stopped'});return;}
   let blob;try{blob=make();}catch(e){add(labelText,'FAIL',safeFailure(e));return;}
   return put(prefix+'-'+extension+'.'+extension.split('-').pop(),blob,method,labelText);
 }
 try{
   const name=prefix+'-sync.json';
   const first=await put(name,jsonFixture(1),'fetch','JSON 创建 / 下载 / SHA-256');
   if(first&&!stop)await put(name,jsonFixture(2),'fetch','JSON 同路径覆盖 / 下载 / SHA-256',first.id);else add('JSON 覆盖','SKIP',{reason:'create_not_confirmed_or_stopped'});
   await fixture('TXT Unicode 原生 fetch', 'txt',txtFixture);
   await fixture('有效 EPUB 原生 fetch','epub',epub);
   await fixture('有效 ZIP 256 KiB XHR 对照','xhr-zip',()=>zipFixture(256*1024),'xhr');
   await fixture('有效 ZIP 16 MiB 原生 fetch','16m-zip',()=>zipFixture(16*MiB));
   if(state.large)await fixture('有效 ZIP 64 MiB 原生 fetch','64m-zip',()=>zipFixture(64*MiB));
   else add('64 MiB ZIP','SKIP',{reason:'optional_large_not_selected'});
 }finally{
   // Cleanup only names generated in this run, never list/delete any arbitrary user items.
   label('正在清理本轮合成文件…');let gone=0,fails=0;
   for(const name of names){try{
     let id=ids.get(name);
     if(!id){
       try{const r=await graph(filePath(root,name),token.access,{},15000);if(r.data.name!==name||typeof r.data.id!=='string')throw err('cleanup_name_mismatch');id=r.data.id;}catch(e){if(e.status===404){gone++;continue;}throw e;}
     }
     await graph(itemPath(id),token.access,{method:'DELETE',result:'empty'},15000);gone++;
   }catch(e){if(e.status===404)gone++;else fails++;}}
   add('本轮合成文件清理',fails?'FAIL':'PASS',{generatedNames:names.size,removedOrAbsent:gone,failed:fails});
 }
}
async function afterReload(reloadVerified=true){
 setBusy(true);if(!token||!token.access){add('跨刷新后凭据恢复','FAIL',{reason:'session_storage_lost'});finish('自动续跑失败，请直接重新开始');return;}
 if(reloadVerified)add('跨刷新后凭据与进度恢复','PASS',{refreshTokenPresent:!!token.refresh});
 else add('跨刷新后凭据与进度恢复','SKIP',{reason:'callback_context_changed_continue_without_reload'});
 const ok=await forceRefresh('强制使用真实刷新令牌（第 1 次）');
 if(ok){await runCase('刷新后 Graph 访问',async()=>{await rootCheck();return {authenticated:true};});const second=await forceRefresh('再次真实刷新（第 2 次）');if(second)await runCase('再次刷新后 Graph 访问',async()=>{await rootCheck();return {authenticated:true};});}
 else add('刷新后 API 验证','SKIP',{reason:'refresh_not_verified'});
 if(!stop)await fileSuite();
 if(stop){finish('已停止');return;}
 add('真实 24 小时过期','SKIP',{reason:'requires_elapsed_24h'});
 // Test actual top-level SSO without prompting, not a simulated 24h expiry.
 try{await beginAuth('quiet_after_suite',true);}catch(e){add('顶层无交互认证启动','FAIL',safeFailure(e));finish('测试结束');}
}
async function followup(){
 if(!report)return;setBusy(true);if(!state){state={client:$('client').value.trim(),retain:$('retain').checked,large:false,phase:'done',report};}
 if(!isGuid(state.client)){setBusy(false);label('请先输入客户端 ID。');return;}
 if(token&&token.refresh){const age=Date.now()-token.grantAt;const elapsed24h=age>=24*60*60*1000;report.real24hExpiryAttempted=elapsed24h;add('真实续期复测时间','INFO',{grantAgeHours:Math.floor(age/36000)/100,elapsed24h});const ok=await forceRefresh('隔时真实刷新请求');const rr=report.results[report.results.length-1];report.real24hExpiryTested=elapsed24h&&(ok||Number(rr.detail.http)>0);persist();if(ok)await runCase('隔时刷新后 Graph',async()=>{await rootCheck();return {authenticated:true};});}
 else add('隔时真实刷新请求','SKIP',{reason:'no_session_token'});
 if(stop){finish('已停止');return;}
 try{await beginAuth('followup',true);}catch(e){add('重新认证启动','FAIL',safeFailure(e));finish('复测结束');}
}
function exportReport(){if(!report){label('还没有报告。');return;}const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.href=u;a.download='ESJ-OneDrive-Lab-v'+VERSION+'-'+Date.now()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);}
async function copyReport(){if(!report){label('还没有报告。');return;}const txt=JSON.stringify(report,null,2);try{await navigator.clipboard.writeText(txt);label('已复制脱敏报告。');}catch(_){const ta=$('reportText');ta.hidden=false;ta.value=txt;ta.focus();ta.select();label('请长按文本手动复制。');}}
async function start(){
 const client=$('client').value.trim();if(!isGuid(client)){label('请输入正确的应用程序（客户端）ID。');return;}
 if(!global.isSecureContext||!global.crypto||!crypto.subtle){label('需要 HTTPS 和 Web Crypto，无法启动。');return;}
 try{sessionStorage.setItem(P+'check','1');sessionStorage.removeItem(P+'check');}catch(_){label('会话存储不可用，无法安全完成跨页回调。');return;}
 clearToken();report=newReport();store.del('launch');state={client,large:$('large').checked,retain:$('retain').checked,phase:'new',report};saveLocal('client',client);
 persist();setBusy(true);add('OAuth PKCE / Web Crypto / 会话存储','PASS',{publicClient:true,clientSecret:false});
 if(report.bridge.source==='esj_userscript')add('ESJ iframe 非敏感桥接探针',report.bridge.iframeMessage?'PASS':'FAIL',{message:report.bridge.iframeMessage,storageWrite:report.bridge.iframeStorageWrite,iframeToTopStorageVisible:report.bridge.iframeToTopStorageVisible,credentialBridgeTested:false});
 if(report.bridge.source==='esj_userscript')add('ESJ 原生 fetch Graph CORS（无有效凭据）',report.bridge.esjGraphInvalidTokenProbe==='http401'?'PASS':report.bridge.esjGraphInvalidTokenProbe==='not_run'?'SKIP':'INFO',{result:report.bridge.esjGraphInvalidTokenProbe,authenticatedApiTested:false});
 else add('ESJ iframe 非敏感桥接探针','SKIP',{reason:'opened_directly'});
 try{await beginAuth('first',false);}catch(e){add('启动 OAuth','FAIL',safeFailure(e));finish('启动失败');}
}
async function init(){
 purgePending();
 $('redirect').textContent=redirect;$('client').value=state&&state.client||loadLocal('client')||'';if(state){$('large').checked=state.large;$('retain').checked=state.retain;}
 $('start').onclick=()=>start().catch(()=>label('启动异常，请导出已有报告。'));$('stop').onclick=()=>{stop=true;if(controller)controller.abort();label('正在停止并清理…');};$('resume').onclick=()=>followup().catch(()=>label('复测异常，请导出已有报告。'));$('export').onclick=exportReport;$('copy').onclick=copyReport;
 $('clear').onclick=()=>{clearToken();if(state){state.retain=false;persist();}$('retain').checked=false;label('测试令牌已清除，脱敏报告保留。');};
 render();
 const params=new URLSearchParams(location.search);
 if(params.has('code')||params.has('error')){
   history.replaceState(null,'',redirect);await callback(params);return;
 }
 if(frag.has('launch')){
    const tmp=newReport();try{store.set('launch',tmp.bridge);}catch(_){}history.replaceState(null,'',redirect);frag=new URLSearchParams();
 }
 if(state&&state.phase==='reload_probe'){await afterReload();return;}
 if(state&&state.phase==='waiting_callback'){label('上次授权流程未返回，可以重新开始。');return;}
 if(report&&!state&&!report.finishedAt){report.results.push({test:'测试会话恢复',status:'FAIL',at:new Date().toISOString(),detail:{reason:'session_storage_missing'}});saveLocal('lastReport',report);render();label('测试会话已丢失，请导出报告后重新开始。');return;}
 if(report)label('已恢复上次脱敏报告。可重新测试或隔时复测。');
}
init().catch(()=>{if(state&&!state.retain)clearToken();if(report){report.results.push({test:'恢复异常',status:'FAIL',at:new Date().toISOString(),detail:{reason:'unexpected'}});saveLocal('lastReport',report);}setBusy(false);label('出现未预期异常；报告仍可导出。');});
})(typeof window!=='undefined'?window:globalThis);
