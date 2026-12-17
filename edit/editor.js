'use strict';
const element = id => document.getElementById(id);
const form = element('fields'), preview = element('preview'), page = element('page');
const status = element('status'), save = element('save'), login = element('login'), pr = element('pr');
const homeKeys = ['homeBrand','headline','intro','devicesHeading','homeDeviceName'];
const labels = {
  homeBrand:'Header brand',headline:'Homepage title',intro:'Homepage description',devicesHeading:'Devices section',homeDeviceName:'Device card title',
  deviceBrand:'Header brand',deviceName:'Device title',flashingHeading:'Flashing section',flashingIntro:'Flashing introduction',
  updateHeading:'Update heading',updateIntro:'Update instructions',sideloadCommand:'Sideload command',
  installHeading:'Clean install heading',installIntro:'Clean install warning',sourcesHeading:'Sources heading',supportHeading:'Support heading',
  mirrorsHeading:'Older builds heading',mirrorsIntro:'Older builds description',footer:'Footer note'
};
let data, baseSha, online = false, busy = false, initial;
const copy = element('copy'), download = element('download'), exported = element('export-text');
const cacheKey = 'fazwalrus-site-editor-draft-v1';
function preserve() {
  try {
    if (dirty()) localStorage.setItem(cacheKey,JSON.stringify({base:initial,content:data}));
    else localStorage.removeItem(cacheKey);
    return true;
  } catch {return false;}
}
function restoreDraft() {
  try {
    const cached=JSON.parse(localStorage.getItem(cacheKey));
    if (cached?.base === initial && cached.content?.text && cached.content?.links && Array.isArray(cached.content?.steps)) {
      data=cached.content; return true;
    }
  } catch {}
  return false;
}
const keymap = new Map();
const node = (tag, text) => {const n = document.createElement(tag); if (text) n.textContent = text; return n;};
const dirty = () => data && JSON.stringify(data) !== initial;
const changed = () => {
  preview.contentWindow?.postMessage({kind:'site-editor-preview',content:data}, location.origin);
  save.disabled = !online || !dirty() || busy;
  copy.disabled = download.disabled = !dirty();
  if (data) preserve();
  if (!element('manual-copy').hidden && data) exported.value = JSON.stringify(data,null,2)+'\n';
};
function field(parent, title, value, onInput, type, fieldKey) {
  const label = node('label',title), control = node(type === 'long' ? 'textarea' : 'input');
  if (type === 'long') control.rows = Math.max(2, Math.min(5, Math.ceil(value.length / 48)));
  else control.type = type || 'text';
  control.value = value;
  control.addEventListener('input', () => { onInput(control.value); changed(); });
  if (fieldKey) keymap.set(fieldKey,control);
  label.append(control); parent.append(label);
}
function button(title, parent, onClick, disabled) {
  const n = node('button',title);
  n.type = 'button'; n.disabled = !!disabled; n.addEventListener('click',onClick); parent.append(n);
  return n;
}
function section(title) {const n = node('fieldset'); n.append(node('legend', title)); form.append(n); return n;}
function render() {
  form.replaceChildren(); keymap.clear();
  const home = page.value === 'home';
  const copy = section('Page text');
  const keys = home ? homeKeys : Object.keys(data.text).filter(k => !homeKeys.includes(k));
  for (const key of keys) {
    const long = ['intro','flashingIntro','updateIntro','installIntro','sideloadCommand','mirrorsIntro','footer'].includes(key);
    field(copy,labels[key],data.text[key],v => data.text[key] = v,long ? 'long' : 'text','text:'+key);
  }
  if (!home) {
    for (const [key, target] of Object.entries(data.links)) {
      const group = section(initial ? JSON.parse(initial).links[key].label : target.label);
      field(group,'Button text',target.label,v => target.label = v,'text','links:'+key);
      field(group,'Link (https://)',target.url,v => target.url = v,'url');
    }
    const steps = section('Clean install steps');
    steps.append(node('p','Use **bold**, `commands`, and [title](https://link) in instructions and steps.'));
    data.steps.forEach((s,i) => {
      const row = node('fieldset'); row.append(node('legend','Step '+(i+1)));
      steps.append(row);
      field(row,'Instructions',s.text,v => s.text = v,'long','steps:'+i);
      field(row,'Command block (optional)',s.command,v => s.command = v,'long');
      const bar = node('div'); bar.className = 'step-toolbar'; row.append(bar);
      const swap = offset => {
        [data.steps[i],data.steps[i+offset]] = [data.steps[i+offset],data.steps[i]];
        render(); changed(); keymap.get('steps:'+(i+offset))?.focus();
      };
      button('Move up',bar,() => swap(-1),i===0);
      button('Move down',bar,() => swap(1),i===data.steps.length-1);
      button('Remove',bar,() => {
        data.steps.splice(i,1); render(); changed(); keymap.get('steps:'+Math.min(i,data.steps.length-1))?.focus();
      },data.steps.length<2);
    });
    button('Add step',steps,() => {
      data.steps.push({text:'New step',command:''}); render(); changed(); keymap.get('steps:'+(data.steps.length-1))?.focus();
    },data.steps.length>=30);
  }
}
async function api(route, options) {
  const response = await fetch('/api/'+route,{cache:'no-store',credentials:'same-origin',...options});
  const value = await response.json();
  if (!response.ok) throw Error(typeof value.error === 'string' ? value.error : 'The editor could not save.');
  return value;
}
function https(value) {
  try {const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password;}
  catch {return false;}
}
page.addEventListener('change',() => {
  if (!data) return;
  render(); preview.src = page.value === 'home' ? '../?editor-preview=1' : '../devices/foles/?editor-preview=1';
});
element('narrow').addEventListener('click',event => {
  event.currentTarget.setAttribute('aria-pressed',String(preview.classList.toggle('phone')));
});
window.addEventListener('message',({origin,source,data:event}) => {
  if (origin !== location.origin || source !== preview.contentWindow) return;
  if (event?.kind === 'site-editor-ready') changed();
  if (event?.kind === 'site-editor-select') keymap.get(event.type+':'+event.key)?.focus();
});
form.addEventListener('submit',event => event.preventDefault());
window.addEventListener('beforeunload',event => {
  if (dirty() && !preserve()) {event.preventDefault();event.returnValue = '';}
});
function exportChanges() {
  if (!data || !dirty()) return null;
  if (!form.reportValidity() || Object.values(data.links).some(link => !https(link.url))) {
    status.textContent = 'Use a valid HTTPS URL for every link.'; return null;
  }
  if (data.steps.some(step => !step.text.trim())) {
    status.textContent = 'Enter instructions for every flashing step.'; return null;
  }
  return JSON.stringify(data,null,2)+'\n';
}
copy.addEventListener('click',async () => {
  const content = exportChanges(); if (content == null) return;
  try {
    await navigator.clipboard.writeText(content);
    status.textContent='Changes copied. Open the file on GitHub and paste.';
    element('manual-copy').hidden=true;
  } catch {
    exported.value=content; element('manual-copy').hidden=false; exported.focus(); exported.select();
    status.textContent='Clipboard unavailable. Copy the selected text or download it.';
  }
});
download.addEventListener('click',() => {
  const content = exportChanges(); if (content == null) return;
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const a=node('a'); a.href=url; a.download='site.json'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  status.textContent='Downloaded site.json. Open it and paste its contents into GitHub.';
});
save.addEventListener('click',async() => {
  if (!online || !dirty() || busy) return;
  if (!form.reportValidity() || Object.values(data.links).some(link => !https(link.url))) {
    status.textContent = 'Use a valid HTTPS URL for every link.'; return;
  }
  busy = true; changed(); status.textContent = 'Opening a draft pull request…'; pr.hidden = true;
  const serialized = JSON.stringify(data);
  try {
    const response = await api('draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:JSON.parse(serialized),baseSha})});
    const target = new URL(response.url);
    if (target.origin !== 'https://github.com' || !/^\/fazwalrus\/android-releases\/pull\/\d+$/i.test(target.pathname)) throw Error('GitHub did not return a pull request link.');
    initial = serialized; pr.href = target.href; pr.hidden = false;
    status.textContent = 'Draft pull request opened. The live site hasn’t changed.';
  } catch(error) {status.textContent = error.message || 'Could not save; your edits are still in the form.';}
  finally {busy = false; changed();}
});
(async () => {
  try {
    const session = await api('session');
    if (!session.authenticated) {
      const loginUrl = new URL(session.loginUrl || '/api/login',location.origin);
      if (loginUrl.origin === location.origin && loginUrl.pathname === '/api/login') {login.href=loginUrl.href; login.hidden=false;}
      status.textContent='Use your existing GitHub sign-in below, or connect the editor to save directly.';
    } else {
      const result = await api('content');
      data=result.content; baseSha=result.baseSha; online=true;
      status.textContent='Signed in. Saving opens a public draft PR; it does not publish to the live site.';
    }
  } catch {status.textContent='Edit and preview here, then copy your changes to GitHub to open a draft.';}
  try {
    if (!data) {
      const response = await fetch('../content/site.json');
      if (!response.ok) throw Error();
      data = await response.json();
    }
    initial=JSON.stringify(data);
    if (restoreDraft()) status.textContent='Restored your unsaved edits from this browser.';
    render(); changed();
  } catch {status.textContent='Could not load site content. Reload the page to try again.';}
})();
