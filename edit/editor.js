'use strict';
const frame=document.getElementById('preview'), save=document.getElementById('save');
const download=document.getElementById('download');
const exit=document.getElementById('exit'), status=document.getElementById('status');
const cacheKey='fazwalrus-inline-editor-v1';
const page=()=>new URLSearchParams(location.search).get('page')==='foles'?'foles':'home';
const pagePath=key=>key==='foles'?'../devices/foles/':'../';
let content, base, saved;
function navigate(key) {
  const chosen=key==='foles'?'foles':'home';
  const path=pagePath(chosen);
  if (page()!==chosen) history.replaceState(null,'',chosen==='foles'?'?page=foles':location.pathname);
  frame.src=path+'?editor-preview=1&inline=1';
  exit.href=path;
}
if(page()==='foles') navigate('foles');
function snapshot() {
  if(!content) return false;
  try {localStorage.setItem(cacheKey,JSON.stringify({base,content}));return true;}
  catch {return false;}
}
function send() {
  if(content) frame.contentWindow?.postMessage({kind:'site-editor-preview',content},location.origin);
}
function sync() { save.disabled=!content || JSON.stringify(content)===saved; download.disabled=!content || JSON.stringify(content)===base; }
window.addEventListener('message',({origin,source,data})=>{
  if(origin!==location.origin || source!==frame.contentWindow || !data) return;
  if(data.kind==='site-editor-ready') send();
  if(data.kind==='site-editor-navigation'){navigate(data.key);return;}
  if(data.kind!=='site-editor-change'||!content||typeof data.value!=='string'||data.value.length>8000) return;
  const {type,key,value}=data;
  if(type==='text' && Object.hasOwn(content.text,key)) content.text[key]=value;
  else if(type==='links' && Object.hasOwn(content.links,key)) content.links[key].label=value;
  else if(type==='steps' && /^\d+$/.test(key) && content.steps[key]) content.steps[key].text=value;
  else return;
  sync();status.textContent='Draft not yet saved.';
});
window.addEventListener('beforeunload',event=>{
  if(content && JSON.stringify(content)!==base && !snapshot()){event.preventDefault();event.returnValue='';}
});
save.addEventListener('click',()=>{
  if(save.disabled) return;
  if(snapshot()){saved=JSON.stringify(content);status.textContent='Saved in this browser.';sync();}
  else status.textContent='Browser storage unavailable. Download your draft instead.';
});
download.addEventListener('click',()=>{
  if(download.disabled) return;
  const file=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)+'\\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=file;a.download='fazwalrus-site-draft.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(file),1000);
  status.textContent='Draft downloaded. Site unchanged.';
  sync();
});
(async()=>{
  try {
    if(!content){const response=await fetch('../content/site.json',{cache:'no-store'});if(!response.ok)throw Error();content=await response.json();}
    base=JSON.stringify(content);
    try{const draft=JSON.parse(localStorage.getItem(cacheKey));if(draft?.base===base&&draft.content){content=draft.content;status.textContent='Local draft restored.';}}catch{}
    saved=JSON.stringify(content);sync();send();
  }catch{status.textContent='Could not load editable text.';}
})();
