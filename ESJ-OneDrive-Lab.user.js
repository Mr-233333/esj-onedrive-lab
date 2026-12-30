// ==UserScript==
// @name         ESJ Helper OneDrive 全自动实验入口
// @namespace    https://github.com/Mr-233333/ESJ-Helper
// @version      0.1.0
// @description  Via / Safari：测试页跨站桥接探针及自动进入 OAuth 测试
// @match        https://www.esjzone.one/*
// @match        https://esjzone.one/*
// @match        https://www.esjzone.cc/*
// @match        https://esjzone.cc/*
// @include      https://www.esjzone.one/*
// @include      https://esjzone.one/*
// @include      https://www.esjzone.cc/*
// @include      https://esjzone.cc/*
// @run-at       document-end
// @grant        none
// @noframes
// ==/UserScript==
(function () {
  'use strict';
  if (window.top !== window.self || document.getElementById('esj-od-lab-entry')) return;
  const allowed = /^(www\.)?esjzone\.(one|cc)$/i;
  if (!allowed.test(location.hostname)) return;
  const DEFAULT = 'https://mr-233333.github.io/esj-onedrive-lab/';
  const KEY = 'esj-od-lab-url-v01';
  const panel = document.createElement('div');
  panel.id = 'esj-od-lab-entry';
  panel.style.cssText = 'position:fixed;z-index:2147483647;left:12px;bottom:max(70px,env(safe-area-inset-bottom));font:14px/1.5 system-ui,sans-serif;color:#172331';
  const btn = document.createElement('button');
  btn.textContent = 'OneDrive 测试';
  btn.style.cssText = 'background:#0769bb;color:white;font:inherit;border:0;border-radius:9px;padding:12px 16px;min-height:44px;box-shadow:0 2px 10px #0003';
  const box = document.createElement('div');
  box.style.cssText = 'display:none;width:min(335px,calc(100vw - 26px));background:#fff;color:#172331;border:1px solid #aaa;border-radius:12px;padding:12px;box-shadow:0 2px 12px #0003;margin-bottom:8px';
  const title = document.createElement('strong'); title.textContent='OneDrive 全自动试验 v0.1.0';
  const label = document.createElement('div'); label.textContent='你自己部署的 GitHub Pages 地址';
  const input = document.createElement('input'); input.type='url'; input.style.cssText='width:100%;box-sizing:border-box;padding:8px;font:14px system-ui;margin:6px 0'; input.autocapitalize='off';
  try {input.value=localStorage.getItem(KEY)||DEFAULT;} catch (_) {input.value=DEFAULT;}
  const start = document.createElement('button'); start.textContent='启动全自动测试'; start.style.cssText='font:inherit;padding:10px;background:#0769bb;color:white;border:0;border-radius:8px';
  const status = document.createElement('div'); status.style.cssText='margin-top:8px';status.textContent='只发送随机测试标记，不发送账号或章节内容。';
  box.append(title,label,input,start,status); panel.append(box,btn); document.body.appendChild(panel);
  btn.addEventListener('click',()=>{box.style.display=box.style.display==='none'?'block':'none';});
  start.addEventListener('click', async ()=>{
    let url;
    try {
      url=new URL(input.value.trim());
      if(url.protocol!=='https:' || !/^[a-z0-9-]+\.github\.io$/i.test(url.hostname) || url.pathname!=='/esj-onedrive-lab/' || url.username || url.password || url.search || url.hash || url.port) throw Error('invalid');
    } catch(_){status.textContent='请输入 HTTPS 地址，格式：https://你的用户名.github.io/esj-onedrive-lab/';return;}
    try {localStorage.setItem(KEY,url.href);}catch(_){}
    start.disabled=true;status.textContent='正在测试跨站 iframe（最长 6 秒）…';
    let nonce;
    try {nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}catch(_){start.disabled=false;status.textContent='浏览器不提供安全随机数，请直接打开测试页。';return;}
    const frame=document.createElement('iframe'); frame.style.cssText='position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';frame.setAttribute('aria-hidden','true');
    const probe=new URL(url);probe.hash=new URLSearchParams({probe:nonce,parent:location.origin}).toString();
    // 只接收固定来源、固定窗口、固定随机标记；绝不转发任何 OAuth 凭据。
    const bridgePromise=new Promise(resolve=>{
      let settled=false,timer;
      function finish(result,write){
        if(settled)return;settled=true;clearTimeout(timer);window.removeEventListener('message',receive);frame.remove();resolve({result,write});
      }
      function receive(e){
        if(e.origin!==url.origin||e.source!==frame.contentWindow||!e.data||e.data.type!=='esj-od-probe-v01'||e.data.nonce!==nonce)return;
        finish('ok',e.data.write===true);
      }
      window.addEventListener('message',receive);timer=setTimeout(()=>finish('timeout',false),6000);
      frame.src=probe.href;document.body.appendChild(frame);
    });
    // A deliberately invalid synthetic token checks CORS without using any real credentials.
    const corsPromise=(async()=>{
      if(!window.fetch||!window.AbortController)return 'unsupported';
      const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5500);
      try{
        const r=await fetch('https://graph.microsoft.com/v1.0/me/drive/special/approot',{headers:{Authorization:'Bearer esj-lab-intentionally-invalid'},credentials:'omit',redirect:'error',signal:ac.signal});
        return 'http'+r.status;
      }catch(_){return ac.signal.aborted?'timeout':'network_or_cors';}finally{clearTimeout(timer);}
    })();
    const [bridge,cors]=await Promise.all([bridgePromise,corsPromise]);
    status.textContent='即将进入可信授权页…';
    const target=new URL(url);target.hash=new URLSearchParams({launch:nonce,bridge:bridge.result,write:bridge.write?'1':'0',cors}).toString();
    location.assign(target.href);
  });
})();
