'use strict';
(() => {
  const asset = new URL('site.json', document.currentScript.src);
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
      if (['flashingIntro','updateIntro','installIntro'].includes(key)) rich(node, value);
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
  if (preview) {
    const guide = document.getElementById('flashing');
    if (guide) guide.open = true;
    document.addEventListener('click', event => {
      const target = event.target.closest('[data-text],[data-link],[data-step]');
      if (event.target.closest('a')) event.preventDefault();
      if (!target || target.tagName === 'SUMMARY') return;
      const key = target.dataset.text ?? target.dataset.link ?? target.dataset.step;
      const type = target.dataset.text != null ? 'text' : target.dataset.link != null ? 'links' : 'steps';
      parent.postMessage({kind:'site-editor-select',type,key}, location.origin);
    });
    window.addEventListener('message', ({origin,source,data}) => {
      if (origin === location.origin && source === parent && data?.kind === 'site-editor-preview') apply(data.content);
    });
    parent.postMessage({kind:'site-editor-ready'}, location.origin);
  } else {
    fetch(asset).then(response => {if (!response.ok) throw Error(); return response.json();}).then(apply).catch(() => {});
  }
})();
