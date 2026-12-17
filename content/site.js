'use strict';
(() => {
  const asset = new URL('site.json', document.currentScript.src);
  const inline = new URLSearchParams(location.search).get('inline') === '1';
  const preview = window.parent !== window && new URLSearchParams(location.search).get('editor-preview') === '1';
  const el = (tag, value) => {const node = document.createElement(tag); node.textContent = value; return node;};
  const https = value => {
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; }
    catch { return null; }
  };
  function rich(node, value) {
    const pieces = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g;
    let start = 0;
    node.replaceChildren();
    for (const match of value.matchAll(pieces)) {
      node.append(value.slice(start, match.index));
      const url = match[4] && https(match[4]);
      if (match[1]) node.append(el('strong', match[1]));
      else if (match[2]) node.append(el('code', match[2]));
      else if (url) { const link = el('a', match[3]); link.href = url; node.append(link); }
      else node.append(match[0]);
      start = match.index + match[0].length;
    }
    node.append(value.slice(start));
  }
  function apply(data) {
    if (!data?.text || !data?.links || !Array.isArray(data.steps)) return;
    document.querySelectorAll('[data-text]').forEach(node => {
      const key = node.dataset.text, value = data.text[key];
      if (typeof value !== 'string') return;
      if (['flashingIntro','updateIntro','updateReboot','installIntro'].includes(key)) rich(node, value);
      else node.textContent = value;
    });
    document.querySelectorAll('[data-link]').forEach(node => {
      const value = data.links[node.dataset.link], url = https(value?.url);
      if (url && typeof value.label === 'string') { node.href = url; node.textContent = value.label; }
    });
    const steps = document.getElementById('install-steps');
    if (steps && data.steps.every(s => typeof s.text === 'string' && typeof s.command === 'string')) {
      const rows = data.steps.map((step, i) => {
        const row = el('li', ''); row.dataset.step = String(i);
        rich(row, step.text);
        if (step.command) { const pre = el('pre', ''); pre.append(el('code', step.command)); row.append(pre); }
        return row;
      });
      steps.replaceChildren(...rows);
    }
  }
  function editLeaf(item, itemType, key, parts, index) {
    item.contentEditable='plaintext-only';
    item.dataset.inlineEditable='';
    item.spellcheck=true;
    item.setAttribute('aria-label','Edit '+(item.textContent.trim().slice(0,70)||'text'));
    item.addEventListener('keydown', event => {
      if (event.key==='Escape' || event.key==='Enter') {event.preventDefault();item.blur();}
    });
    item.addEventListener('input', () => {
      parts[index].value=item.textContent;
      const value=parts.map(part => part.tag==='STRONG'?'**'+part.value+'**':
        part.tag==='CODE'?'`'+part.value+'`':part.tag==='A'?'['+part.value+']('+part.url+')':part.value
      ).join('');
      parent.postMessage({kind:'site-editor-change',type:itemType,key,value},location.origin);
    });
  }
  function makeEditable(node, type, key, richText) {
    if (!richText) {
      const span=el('span',node.textContent);
      node.replaceChildren(span); editLeaf(span,type,key,[{value:span.textContent}],0);return;
    }
    const leaves = [...node.childNodes].filter(n =>
      (n.nodeType===Node.TEXT_NODE && n.textContent.trim()) ||
      (n.nodeType===Node.ELEMENT_NODE && ['STRONG','CODE','A'].includes(n.tagName)));
    const parts = [...node.childNodes].map(n => ({node:n,value:n.textContent,tag:n.tagName,url:n.getAttribute?.('href')}));
    for(const leaf of leaves) {
      const index=parts.findIndex(part=>part.node===leaf);
      const span=el('span',leaf.textContent);
      if (leaf.nodeType===Node.TEXT_NODE) leaf.replaceWith(span); else leaf.replaceChildren(span);
      editLeaf(span,type,key,parts,index);
    }
  }
  function inlineControls(){
    document.querySelectorAll('[data-text]').forEach(node=>{
      const key=node.dataset.text;
      if (key.endsWith('Brand') || key==='sideloadCommand') return;
      makeEditable(node,'text',key,['flashingIntro','updateIntro','updateReboot','installIntro'].includes(key));
    });
    document.querySelectorAll('[data-link]').forEach(node=>makeEditable(node,'links',node.dataset.link,false));
    document.querySelectorAll('[data-step]').forEach(node=>{
      const command=node.querySelector('pre');
      if(command)command.remove();
      makeEditable(node,'steps',node.dataset.step,true);
      if(command)node.append(command);
    });
  }
  if (preview) {
    if(inline){
      const styles=document.createElement('style');
      styles.textContent='[data-inline-editable]{cursor:text;text-decoration:underline dotted;text-decoration-color:var(--line);text-underline-offset:.25em;white-space:pre-wrap}[data-inline-editable]:focus{outline:2px solid var(--accent);outline-offset:3px;border-radius:2px}body{padding-bottom:55px}';
      document.head.append(styles);
    }
    const guide = document.getElementById('flashing');
    if (guide) guide.open = true;
    document.addEventListener('click', event => {
      if(inline){
        const a=event.target.closest('a');
        if(a){
          event.preventDefault();
          if(event.target.closest('[data-inline-editable]')) return;
          if(a.classList.contains('brand') || a.classList.contains('device-card-link')){
            parent.postMessage({kind:'site-editor-navigation',key:a.classList.contains('brand')?'home':'foles'},location.origin);
          }
        }
        if(event.target.closest('[data-inline-editable]') && event.target.closest('summary')) event.preventDefault();
        return;
      }
      const target = event.target.closest('[data-text],[data-link],[data-step]');
      if (event.target.closest('a')) event.preventDefault();
      if (!target || target.tagName === 'SUMMARY') return;
      const key = target.dataset.text ?? target.dataset.link ?? target.dataset.step;
      const type = target.dataset.text != null ? 'text' : target.dataset.link != null ? 'links' : 'steps';
      parent.postMessage({kind:'site-editor-select',type,key}, location.origin);
    });
    window.addEventListener('message', ({origin,source,data}) => {
      if (origin === location.origin && source === parent && data?.kind === 'site-editor-preview') {
        apply(data.content); if(inline)inlineControls();
      }
    });
    parent.postMessage({kind:'site-editor-ready'}, location.origin);
  } else {
    fetch(asset).then(response => {if (!response.ok) throw Error(); return response.json();}).then(apply).catch(() => {});
  }
})();
