/* ============================================================
   store.js — tiny namespaced localStorage wrapper shared by
   every page. Nothing here ever leaves the browser.
   ============================================================ */
const Store = (() => {
  const PREFIX = 'nbx.';

  function get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); }
    catch (e) { /* storage unavailable / full — fail silently */ }
  }
  function remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch (e) {}
  }

  // ── video bookmarks — specific videos you paste a link to, not
  // whole sites. The app never fetches these URLs; it only stores
  // what you typed in and links out to it. ──
  function getVideoBookmarks() { return get('video_bookmarks', []); } // [{id,url,title,note,tags,addedAt}]
  function addVideoBookmark({ url, title, note, tags }) {
    const list = getVideoBookmarks();
    const entry = {
      id: 'vb_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      url, title: (title || '').trim(), note: (note || '').trim(),
      tags: (tags || []).map(t => t.trim()).filter(Boolean),
      addedAt: Date.now(),
    };
    list.unshift(entry);
    set('video_bookmarks', list);
    return entry;
  }
  // returns { entry, index } so a caller can offer undo via restoreVideoBookmark
  function removeVideoBookmark(id) {
    const list = getVideoBookmarks();
    const index = list.findIndex(b => b.id === id);
    if (index === -1) return null;
    const [entry] = list.splice(index, 1);
    set('video_bookmarks', list);
    return { entry, index };
  }
  function restoreVideoBookmark(entry, index) {
    const list = getVideoBookmarks();
    if (list.some(b => b.id === entry.id)) return;
    list.splice(Math.min(index, list.length), 0, entry);
    set('video_bookmarks', list);
  }
  function updateVideoBookmark(id, patch) {
    const list = getVideoBookmarks();
    const i = list.findIndex(b => b.id === id);
    if (i === -1) return null;
    const next = {
      ...list[i],
      url: patch.url !== undefined ? patch.url : list[i].url,
      title: patch.title !== undefined ? String(patch.title).trim() : list[i].title,
      note: patch.note !== undefined ? String(patch.note).trim() : list[i].note,
      tags: patch.tags !== undefined ? patch.tags.map(t => String(t).trim()).filter(Boolean) : list[i].tags,
    };
    list[i] = next;
    set('video_bookmarks', list);
    return next;
  }

  // ── custom (user-added) sites — layered on top of the curated
  // sites.js directory, shown in the Directory grid and folded into
  // search/recommendations alongside it (see NB.allSites()). Never
  // written back to sites.js — this is a per-browser addition only. ──
  function getCustomSites() { return get('custom_sites', []); } // [{id,name,url,category,tags,note,addedAt}]
  function addCustomSite({ name, url, category, tags, note }) {
    const list = getCustomSites();
    const entry = {
      id: 'cs_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: (name || '').trim(), url, category: category || 'taboo',
      tags: (tags || []).map(t => t.trim()).filter(Boolean),
      note: (note || '').trim(),
      addedAt: Date.now(),
    };
    list.unshift(entry);
    set('custom_sites', list);
    return entry;
  }
  function removeCustomSite(id) {
    const list = getCustomSites();
    const index = list.findIndex(s => s.id === id);
    if (index === -1) return null;
    const [entry] = list.splice(index, 1);
    set('custom_sites', list);
    return { entry, index };
  }
  function restoreCustomSite(entry, index) {
    const list = getCustomSites();
    if (list.some(s => s.id === entry.id)) return;
    list.splice(Math.min(index, list.length), 0, entry);
    set('custom_sites', list);
  }

  // ── visit counts (directory — drives "most visited" ordering) ──
  function getVisits() { return get('visits', {}); } // { siteId: count }
  function recordVisit(id) {
    const v = getVisits();
    v[id] = (v[id] || 0) + 1;
    set('visits', v);
    return v[id];
  }

  function ageVerified() { return get('age_ok', false) === true; }
  function setAgeVerified() { set('age_ok', true); }

  return {
    get, set, remove,
    getVideoBookmarks, addVideoBookmark, removeVideoBookmark, restoreVideoBookmark, updateVideoBookmark,
    getCustomSites, addCustomSite, removeCustomSite, restoreCustomSite,
    getVisits, recordVisit,
    ageVerified, setAgeVerified,
  };
})();
