/* Directory — every free site, one flat grid, browse only, plus a
   small "add a site" tool at the bottom. A site added there is saved
   only in this browser (Store.addCustomSite) and layered on top of
   the curated sites.js list everywhere via NB.allSites() — it's not
   written back to sites.js, not shared, not synced anywhere.
   The one search bar lives on Home — this page is just the full list. */
(function(){
  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function isHttpUrl(s){if(/\s/.test(s))return false;try{const u=new URL(s);return u.protocol==='http:'||u.protocol==='https:'}catch(e){return false}}
  function taggedSites(){return NB.allSites().map(s=>({...s,_custom:s.id.startsWith('cs_')}))}
  function withVisits(list){const v=Store.getVisits();return list.map(x=>({...x,_visits:v[x.id]||0}))}
  function meta(e){const tags=(e.tags||[]).slice(0,3).map(t=>`<span class="site-meta-chip">${esc(t)}</span>`).join('');return `<div class="site-card-meta">${tags}${e._custom?`<span class="site-meta-chip">yours</span>`:''}${e._visits?`<span class="site-meta-chip site-meta-hot">🔥 ${e._visits}</span>`:''}</div>`}
  function card(e){
    const removeBtn=e._custom?`<button class="c-fav on" data-remove-site="${esc(e.id)}" title="Remove" aria-label="Remove ${esc(e.name)}">✕</button>`:'';
    return `<a class="card richer-card" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer" data-visit="${esc(e.id)}">${removeBtn}<div class="c-title-row">${NB.siteIcon(e.name,e.url)}<div class="c-name">${esc(e.name)}</div></div>${e.note?`<div class="c-note">${esc(e.note)}</div>`:''}${meta(e)}</a>`;
  }
  function addSitePanel(){
    return `<div class="panel" id="addSitePanel" style="padding:16px 18px;margin-top:22px">
      <div class="eyebrow" style="margin-bottom:10px">Add a site</div>
      <div class="row">
        <div class="field"><label>Name</label><input id="asName" type="text" placeholder="Site name" autocomplete="off"></div>
        <div class="field"><label>URL</label><input id="asUrl" type="url" placeholder="https://…" autocomplete="off"></div>
      </div>
      <div class="row">
        <div class="field"><label>Category</label><select id="asCategory">${CATEGORIES.map(c=>`<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></div>
        <div class="field" style="flex:2"><label>Tags (optional, comma separated)</label><input id="asTags" type="text" placeholder="tube, free…" autocomplete="off"></div>
      </div>
      <div class="field"><label>Note (optional)</label><input id="asNote" type="text" placeholder="Short description" autocomplete="off"></div>
      <button class="btn btn-gold" id="asAdd" style="width:auto;padding:10px 18px">+ Add Site</button>
      <div class="small" style="margin-top:10px;color:var(--t3)">Saved only in this browser — a local addition layered on top of the curated directory, not shared or synced anywhere.</div>
    </div>`;
  }
  function render(){
    const el=document.getElementById('content');
    if(!el)return; // the Undo toast can outlive this view — nothing to redraw once navigated away
    const data=withVisits(taggedSites()).sort((a,b)=>b._visits-a._visits||a.name.localeCompare(b.name));
    el.innerHTML=`<div class="res-hdr">${data.length} sites</div><div class="card-grid">${data.map(card).join('')}</div>${addSitePanel()}`;
    wire();
  }
  function wire(){
    document.querySelectorAll('[data-visit]').forEach(a=>a.onclick=()=>Store.recordVisit(a.dataset.visit));
    document.querySelectorAll('[data-remove-site]').forEach(b=>b.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      const removed=Store.removeCustomSite(b.dataset.removeSite);
      render();
      if(removed)toast('Removed',null,{label:'Undo',onClick:()=>{Store.restoreCustomSite(removed.entry,removed.index);render()}});
    }));
    const addBtn=document.getElementById('asAdd');
    if(addBtn)addBtn.onclick=()=>{
      const name=document.getElementById('asName').value.trim();
      const url=document.getElementById('asUrl').value.trim();
      if(!name){toast('Give it a name first');return}
      if(!isHttpUrl(url)){toast('Paste a valid http(s) URL first');return}
      const host=NB.hostOf(url),existing=NB.allSites().find(s=>NB.hostOf(s.url)===host);
      if(existing){toast(`${existing.name} is already in the directory`);return}
      Store.addCustomSite({
        name,url,
        category:document.getElementById('asCategory').value,
        tags:document.getElementById('asTags').value.split(','),
        note:document.getElementById('asNote').value,
      });
      toast('Site added','gold');
      render();
    };
  }
  function randomOpen(){const all=NB.allSites(),x=all[Math.floor(Math.random()*all.length)];Store.recordVisit(x.id);window.open(x.url,'_blank','noopener,noreferrer');toast('Opening '+x.name)}
  function render_(container){
    container.innerHTML=`<div id="content"></div>`;
    NB.configureHeader({actions:[{id:'randBtn',icon:'⚡',title:'Random (R)',onClick:randomOpen}]});
    render();
    function key(e){if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return;if(e.key.toLowerCase()==='r')randomOpen()}
    document.addEventListener('keydown',key);
    return()=>document.removeEventListener('keydown',key);
  }
  Router.register('/directory',{id:'directory',title:'Directory — Noir Index',render:render_});
})();
