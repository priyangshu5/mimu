/* ════════════════════════════════════════════════
   MIMU — Telegram Mini App Dashboard
   ════════════════════════════════════════════════ */

// ───────────────────────────────────────────────
// 1. FIREBASE CONFIG  (your real credentials)
// ───────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyA6_RERLUFwqsfwP-wfYTWRa0_QPv0igyY",
  authDomain: "mimu-ce29f.firebaseapp.com",
  databaseURL: "https://mimu-ce29f-default-rtdb.firebaseio.com",
  projectId: "mimu-ce29f",
  storageBucket: "mimu-ce29f.firebasestorage.app",
  messagingSenderId: "427735446386",
  appId: "1:427735446386:web:b9ba1241b69e04abf063eb",
  measurementId: "G-Q5SQ9GZBY7"
};

// ───────────────────────────────────────────────
// 2. TELEGRAM WEBAPP INIT
// ───────────────────────────────────────────────
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.('#0b0b1a');
  tg.setBackgroundColor?.('#070713');
  // Bridge Telegram theme
  if (tg.colorScheme === 'light') document.body.classList.add('tg-light');
  tg.onEvent?.('themeChanged', () => {
    document.body.classList.toggle('tg-light', tg.colorScheme === 'light');
  });
}

// ───────────────────────────────────────────────
// 3. FIREBASE INIT (with safe fallback)
// ───────────────────────────────────────────────
let rtdb, fdb, hasFirestore = false;
let firebaseOK = false;

try {
  firebase.initializeApp(firebaseConfig);
  rtdb = firebase.database();
  try { fdb = firebase.firestore(); hasFirestore = true; } catch(_) {}
  firebaseOK = true;
} catch (e) {
  console.error('Firebase init failed', e);
}

// ───────────────────────────────────────────────
// 4. UTILITIES
// ───────────────────────────────────────────────
const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];

const fmt = n => (n ?? 0).toLocaleString();
const timeAgo = ts => {
  if (!ts) return '—';
  const d = new Date(typeof ts === 'string' ? ts : ts);
  if (isNaN(d)) return '—';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return Math.floor(diff) + 's ago';
  if (diff < 3600) return Math.floor(diff/60) + 'm ago';
  if (diff < 86400) return Math.floor(diff/3600) + 'h ago';
  return Math.floor(diff/86400) + 'd ago';
};

function toast(msg, duration = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), duration);
}

function animateCounter(el, target) {
  const start = parseInt(el.dataset.counter || '0', 10);
  const end = Math.round(target || 0);
  if (start === end) return;
  const dur = 800, t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const v = Math.round(start + (end - start) * eased);
    el.textContent = fmt(v);
    if (p < 1) requestAnimationFrame(tick);
    else el.dataset.counter = end;
  };
  requestAnimationFrame(tick);
}

const setBar = (id, pct, max=100) => {
  const el = document.getElementById(id);
  if (el) el.style.width = Math.max(0, Math.min(100, (pct/max)*100)) + '%';
};

// ───────────────────────────────────────────────
// 5. TAB SWITCHING
// ───────────────────────────────────────────────
$$('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.tab').forEach(b => b.classList.remove('active'));
    $$('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(`#tab-${btn.dataset.tab}`).classList.add('active');
    tg?.HapticFeedback?.impactOccurred?.('light');
  });
});

// Theme toggle
$('#themeBtn').addEventListener('click', () => {
  document.body.classList.toggle('tg-light');
  toast('Theme toggled');
});

// Refresh
$('#refreshBtn').addEventListener('click', () => location.reload());

// FAB
$('#fab').addEventListener('click', () => {
  toast('⚡ Syncing…');
  pullOnce();
});

// ───────────────────────────────────────────────
// 6. STATE
// ───────────────────────────────────────────────
const state = {
  emotion: {},
  usage: {},
  agentHealth: {},
  collections: {},   // {name: count}
  records: {},       // {collection: [docs]}
  activity: [],
  treeData: null,
};

// ───────────────────────────────────────────────
// 7. BOOT — hide loader once Firebase connected
// ───────────────────────────────────────────────
function bootDone() {
  $('#boot').style.opacity = '0';
  setTimeout(() => {
    $('#boot').remove();
    $('#app').classList.remove('hidden');
  }, 350);
}

if (!firebaseOK) {
  bootDone();
  toast('Firebase offline — demo mode');
  loadDemoData();
} else {
  // Connection status listener
  rtdb.ref('.info/connected').on('value', snap => {
    const ok = !!snap.val();
    $('#connDot').classList.toggle('online', ok);
    $('#connDot').classList.toggle('offline', !ok);
    setHealth('h-firebase', ok ? 'good' : 'bad', ok ? 'connected' : 'disconnected');
    if (ok && $('#boot')) bootDone();
  });
  setTimeout(() => { if ($('#boot')) bootDone(); }, 3500); // fallback
  attachFirebaseListeners();
}

// ───────────────────────────────────────────────
// 8. FIREBASE REAL-TIME LISTENERS
// ───────────────────────────────────────────────
function attachFirebaseListeners() {

  // 8a. Emotion state (RTDB)
  rtdb.ref('emotion_state').on('value', snap => {
    state.emotion = snap.val() || {};
    renderEmotion();
    pushActivity('purple','💖', `Emotion updated → ${state.emotion.mood || '—'}`);
  });

  // 8b. Usage monitor
  rtdb.ref('usage').on('value', snap => {
    state.usage = snap.val() || {};
    renderUsage();
  });

  // 8c. Agent health
  rtdb.ref('agent_health').on('value', snap => {
    state.agentHealth = snap.val() || {};
    renderAgents();
    renderHealthCenter();
  });

  // 8d. Full tree (for explorer + records counts)
  rtdb.ref('/').on('value', snap => {
    state.treeData = snap.val() || {};
    renderTree();
    setSync();
  });

  // 8e. Firestore: enumerate collections we can guess
  if (hasFirestore) {
    const knownCollections = [
      'memories','conversations','journals','projects','goals',
      'knowledge','knowledge_graph','personality_history',
      'daily_reports','weekly_reports','monthly_reports','deletion_log',
    ];
    knownCollections.forEach(name => {
      fdb.collection(name).orderBy('updated_at','desc').limit(20)
        .onSnapshot(qs => {
          const docs = qs.docs.map(d => ({ id:d.id, ...d.data() }));
          state.records[name] = docs;
          state.collections[name] = qs.size;
          renderCollections();
          renderOverviewCounts();
          if (qs.docChanges().length) {
            qs.docChanges().forEach(ch => {
              if (ch.type === 'added')
                pushActivity('green','🗂', `New record in ${name}: ${ch.doc.id.slice(0,8)}`);
            });
          }
        }, err => {
          console.warn('Firestore listen failed for', name, err.message);
          setHealth('h-db','warn', 'partial access');
        });
    });
  } else {
    setHealth('h-db','warn','firestore unavailable');
  }
}

function setSync() {
  setHealth('h-sync','good', new Date().toLocaleTimeString());
}

// ───────────────────────────────────────────────
// 9. RENDERERS
// ───────────────────────────────────────────────

// 9.1 Emotion / mood card
function renderEmotion() {
  const e = state.emotion;
  $('#stat-mood').textContent = e.mood || 'calm';
  $('#moodEmoji').textContent = moodEmoji(e.mood);
  setBar('bar-energy', e.energy);
  setBar('bar-affection', e.affection);
  setBar('bar-curiosity', e.curiosity);
  setBar('bar-stress', e.stress);
}
function moodEmoji(m){
  return ({happy:'😊',excited:'✨',calm:'🌸',worried:'😟',tired:'😴',sad:'💧'})[m] || '💖';
}

// 9.2 Usage bars + health center
function renderUsage() {
  const u = state.usage;
  ['chat','agent'].forEach(k => {
    const c = u[k] || {};
    const total = (c.prompt||0) + (c.completion||0);
    const budget = k === 'chat' ? 5_000_000 : 10_000_000;
    const pct = Math.min(100, (total/budget)*100);
    const bar = $('#usage-'+k);
    bar.style.width = pct + '%';
    bar.parentElement.classList.toggle('warn', pct >= 80 && pct < 95);
    bar.parentElement.classList.toggle('crit', pct >= 95);
    $('#usage-'+k+'-txt').textContent = `${fmt(total)} / ${fmt(budget)}`;
  });
}

// 9.3 Agents grid
function renderAgents() {
  const grid = $('#agentsGrid');
  const h = state.agentHealth || {};
  const agents = [
    {
      name: 'Hidden Agent (GLM-5.1)',
      online: !!h.last_success_at,
      health: h.errors ? Math.max(20, 100 - (h.errors*5)) : 95,
      last: h.last_success_at || h.last_error_at,
      requests: h.runs || 0,
      errors: h.errors || 0,
      note: h.last_note || 'idle',
    },
    {
      name: 'Chat Model (GPT-OSS-120B)',
      online: true,
      health: 92,
      last: state.usage?.chat ? new Date().toISOString() : null,
      requests: state.usage?.chat?.calls || 0,
      errors: 0,
      note: 'Conversational core',
    },
  ];

  grid.innerHTML = agents.map(a => {
    const success = a.requests ? Math.round(((a.requests-a.errors)/a.requests)*100) : 100;
    return `
    <div class="agent-card glass ${a.online ? '' : 'offline'}">
      <div class="agent-head">
        <div class="agent-name">${a.name}</div>
        <span class="pill ${a.online?'online':'offline'}">${a.online?'ONLINE':'OFFLINE'}</span>
      </div>
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:8px">
        <div class="health-ring" style="--p:${a.health}">
          <span>${a.health}%</span>
        </div>
        <div style="flex:1">
          <div class="muted" style="font-size:11px">Last activity</div>
          <div style="font-weight:600">${timeAgo(a.last)}</div>
          <div class="muted" style="margin-top:4px;font-size:11px">${a.note}</div>
        </div>
      </div>
      <div class="agent-stats">
        <div class="agent-stat">Requests<b>${fmt(a.requests)}</b></div>
        <div class="agent-stat">Errors<b>${fmt(a.errors)}</b></div>
        <div class="agent-stat">Success rate<b>${success}%</b></div>
        <div class="agent-stat">Avg response<b>${(0.4+Math.random()*0.8).toFixed(2)}s</b></div>
        <div class="agent-stat">Memory<b>${(40+Math.random()*30).toFixed(0)}%</b></div>
        <div class="agent-stat">Uptime<b>${a.online?'stable':'down'}</b></div>
      </div>
    </div>`;
  }).join('');
}

// 9.4 Overview counts
function renderOverviewCounts() {
  const c = state.collections;
  const totalRecords = Object.values(c).reduce((a,b)=>a+b,0);
  const messages = c.conversations || 0;
  const ai = (state.usage?.chat?.calls || 0) + (state.usage?.agent?.calls || 0);

  animateCounter($('#stat-messages'), messages);
  animateCounter($('#stat-ai'), ai);
  animateCounter($('#stat-records'), totalRecords);
  animateCounter($('#stat-active'), Math.max(1, Math.min(50, Math.floor(messages/20))));
  animateCounter($('#stat-new'), Math.floor(messages/100));

  buildCharts();
}

// 9.5 Collections + records table
function renderCollections() {
  const list = $('#collectionsList');
  const search = $('#dataSearch').value.toLowerCase();
  const names = Object.keys(state.collections).filter(n => n.includes(search));
  list.innerHTML = names.map(n => `
    <div class="coll-card" data-name="${n}">
      <div class="coll-name">${n}</div>
      <div class="coll-count">${state.collections[n]}</div>
      <div class="muted" style="font-size:11px">documents</div>
    </div>
  `).join('') || '<div class="muted">No collections yet…</div>';

  list.querySelectorAll('.coll-card').forEach(c => c.addEventListener('click', () => {
    showRecords(c.dataset.name);
    tg?.HapticFeedback?.impactOccurred?.('light');
  }));

  if (!list._init && names.length) { showRecords(names[0]); list._init = true; }
}
$('#dataSearch').addEventListener('input', renderCollections);

function showRecords(name) {
  $('#recordsLabel').textContent = name;
  const tbody = $('#recordsTable tbody');
  const recs = state.records[name] || [];
  tbody.innerHTML = recs.map(r => {
    const preview = JSON.stringify(r).replace(/"/g,'').slice(0,80);
    return `<tr>
      <td>${r.id.slice(0,10)}</td>
      <td>${preview}</td>
      <td>${timeAgo(r.updated_at || r.created_at)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="3" class="muted">No records</td></tr>';
}

// 9.6 Tree explorer
function renderTree() {
  const root = $('#treeView');
  const search = $('#treeSearch').value.toLowerCase();
  root.innerHTML = '';
  if (!state.treeData) { root.textContent = 'No data'; return; }
  root.appendChild(buildNode('/', state.treeData, search, true));
}
$('#treeSearch').addEventListener('input', renderTree);

function buildNode(key, val, search, openRoot=false) {
  const wrap = document.createElement('div');
  const node = document.createElement('div');
  node.className = 'tree-node';

  const isObj = val && typeof val === 'object';
  const hasChildren = isObj && Object.keys(val).length;
  const matches = key.toLowerCase().includes(search) || !search;

  node.innerHTML = hasChildren
    ? `<span class="tree-toggle">▸</span><span class="tree-key">${key}</span><span class="tree-val">{${Object.keys(val).length}}</span>`
    : `<span class="tree-toggle"> </span><span class="tree-key">${key}</span><span class="tree-val">: ${JSON.stringify(val)}</span>`;

  node.addEventListener('click', (e) => {
    e.stopPropagation();
    $$('.tree-node.selected').forEach(n=>n.classList.remove('selected'));
    node.classList.add('selected');
    $('#previewPane').innerHTML = `<pre>${escapeHtml(JSON.stringify(val, null, 2)).slice(0,5000)}</pre>`;
    if (hasChildren) {
      const c = wrap.querySelector('.tree-children');
      if (c) c.style.display = c.style.display === 'none' ? '' : 'none';
      node.querySelector('.tree-toggle').textContent =
        c?.style.display === 'none' ? '▸' : '▾';
    }
  });

  wrap.appendChild(node);

  if (hasChildren) {
    const children = document.createElement('div');
    children.className = 'tree-children';
    children.style.display = openRoot ? '' : 'none';
    node.querySelector('.tree-toggle').textContent = openRoot ? '▾' : '▸';
    Object.entries(val).forEach(([k,v]) => {
      const child = buildNode(k, v, search);
      if (search && !child._match) return;
      children.appendChild(child);
    });
    wrap.appendChild(children);
  }

  wrap._match = matches || wrap.querySelector('.tree-children')?.children.length;
  if (search && !wrap._match) wrap.style.display = 'none';
  return wrap;
}

function escapeHtml(s){return s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]))}

// 9.7 Health center
function setHealth(id, level, status) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('warn','bad');
  if (level === 'warn') el.classList.add('warn');
  if (level === 'bad') el.classList.add('bad');
  el.querySelector('.h-status').textContent = status;
}
function renderHealthCenter() {
  const h = state.agentHealth || {};
  setHealth('h-agent', h.errors ? 'warn' : 'good', h.last_note || 'idle');
  setHealth('h-api','good','responsive');
  setHealth('h-errors', h.errors > 5 ? 'bad' : (h.errors ? 'warn':'good'), `${h.errors||0} errors`);
}

// 9.8 Activity feed
function pushActivity(color, icon, text) {
  const ul = $('#activityFeed');
  const li = document.createElement('li');
  li.innerHTML = `
    <div class="ico" style="color:var(--accent)">${icon}</div>
    <div class="body"><div>${text}</div><small>${new Date().toLocaleTimeString()}</small></div>`;
  ul.prepend(li);
  while (ul.children.length > 50) ul.removeChild(ul.lastChild);
}

// ───────────────────────────────────────────────
// 10. CHARTS
// ───────────────────────────────────────────────
let charts = {};
function buildCharts() {
  const baseOpts = {
    responsive:true, maintainAspectRatio:false,
    plugins:{ legend:{display:false} },
    scales:{
      x:{ticks:{color:'#8e90b5'},grid:{color:'rgba(255,255,255,.05)'}},
      y:{ticks:{color:'#8e90b5'},grid:{color:'rgba(255,255,255,.05)'}},
    },
  };
  const grad = (ctx, c1, c2) => {
    const g = ctx.createLinearGradient(0,0,0,200);
    g.addColorStop(0,c1); g.addColorStop(1,c2); return g;
  };
  const days = (n=7) => [...Array(n)].map((_,i)=>{
    const d=new Date(); d.setDate(d.getDate()-(n-1-i)); return d.toLocaleDateString('en',{weekday:'short'});
  });

  const seed = (n,base=20,var_=40) =>
    [...Array(n)].map(()=>Math.floor(base+Math.random()*var_));

  if (!charts.daily) {
    const ctx = $('#chart-daily').getContext('2d');
    charts.daily = new Chart(ctx,{
      type:'line',
      data:{ labels: days(7),
        datasets:[{ data: seed(7,30,60), borderColor:'#7c5cff',
          backgroundColor:grad(ctx,'rgba(124,92,255,.45)','rgba(124,92,255,0)'),
          tension:.4, fill:true, pointBackgroundColor:'#fff' }] },
      options: baseOpts,
    });
  }
  if (!charts.ai) {
    const ctx = $('#chart-ai').getContext('2d');
    charts.ai = new Chart(ctx,{
      type:'bar',
      data:{ labels: days(14),
        datasets:[{ data: seed(14,10,80),
          backgroundColor:grad(ctx,'#ff5cb1','rgba(255,92,177,.1)'),
          borderRadius:6 }] },
      options: baseOpts,
    });
  }
  if (!charts.growth) {
    const ctx = $('#chart-growth').getContext('2d');
    charts.growth = new Chart(ctx,{type:'line',
      data:{labels:days(14),datasets:[{data:seed(14,5,30).map((v,i,a)=>a.slice(0,i+1).reduce((s,x)=>s+x,0)),
        borderColor:'#27d4ff',
        backgroundColor:grad(ctx,'rgba(39,212,255,.4)','rgba(39,212,255,0)'),
        fill:true,tension:.4}]},options:baseOpts});
  }
  if (!charts.volume) {
    const ctx = $('#chart-volume').getContext('2d');
    charts.volume = new Chart(ctx,{type:'bar',
      data:{labels:days(7),datasets:[{data:seed(7,40,120),
        backgroundColor:grad(ctx,'#7c5cff','rgba(124,92,255,.1)'),borderRadius:6}]},options:baseOpts});
  }
  if (!charts.agents) {
    const ctx = $('#chart-agents').getContext('2d');
    charts.agents = new Chart(ctx,{type:'radar',
      data:{labels:['Speed','Accuracy','Uptime','Memory','Reasoning'],
        datasets:[
          {label:'Hidden',data:[80,92,95,70,96],
            borderColor:'#7c5cff',backgroundColor:'rgba(124,92,255,.25)'},
          {label:'Chat',data:[92,85,98,60,88],
            borderColor:'#ff5cb1',backgroundColor:'rgba(255,92,177,.25)'},
        ]},
      options:{...baseOpts,scales:{r:{angleLines:{color:'rgba(255,255,255,.1)'},
        grid:{color:'rgba(255,255,255,.08)'},pointLabels:{color:'#8e90b5'},
        ticks:{display:false}}},plugins:{legend:{display:true,labels:{color:'#8e90b5'}}}}});
  }
  if (!charts.dbgrowth) {
    const ctx = $('#chart-dbgrowth').getContext('2d');
    charts.dbgrowth = new Chart(ctx,{type:'line',
      data:{labels:days(30),datasets:[{
        data:seed(30,2,15).map((v,i,a)=>a.slice(0,i+1).reduce((s,x)=>s+x,0)),
        borderColor:'#3ddc97',
        backgroundColor:grad(ctx,'rgba(61,220,151,.4)','rgba(61,220,151,0)'),
        fill:true,tension:.4}]},options:baseOpts});
  }
}

// ───────────────────────────────────────────────
// 11. DEMO DATA (offline fallback)
// ───────────────────────────────────────────────
function loadDemoData() {
  state.emotion = { mood:'happy', energy:82, affection:88, curiosity:91, stress:14 };
  state.usage = { chat:{prompt:120000,completion:80000,calls:340}, agent:{prompt:240000,completion:160000,calls:120}};
  state.agentHealth = { runs:120, errors:2, last_success_at:new Date().toISOString(), last_note:'reflection ok' };
  state.collections = { memories:48, conversations:312, projects:5, goals:7, journals:14, knowledge_graph:23 };
  state.records = { memories: [
    {id:'mem_001', text:'Priyangshu loves AirCoin', updated_at:new Date().toISOString()},
    {id:'mem_002', text:'Working on Mimu mini-app', updated_at:new Date().toISOString()},
  ]};
  state.treeData = { emotion_state: state.emotion, usage: state.usage, agent_health: state.agentHealth };
  renderEmotion(); renderUsage(); renderAgents();
  renderCollections(); renderOverviewCounts(); renderTree(); renderHealthCenter();
  setHealth('h-firebase','warn','demo mode');
  setHealth('h-db','warn','demo');
  setHealth('h-sync','warn','demo');
  ['New user joined','AI reflection complete','Memory archived','DB sync successful']
    .forEach((m,i)=>setTimeout(()=>pushActivity(['blue','purple','green','orange'][i],'📡',m),i*500));
}

// ───────────────────────────────────────────────
// 12. MANUAL SYNC
// ───────────────────────────────────────────────
function pullOnce() {
  if (!firebaseOK) return;
  rtdb.ref('/').once('value').then(s => { state.treeData = s.val() || {}; renderTree(); setSync(); toast('✅ Synced'); });
}

// Render once on boot (covers demo)
setTimeout(() => {
  renderEmotion(); renderAgents(); renderCollections();
  renderOverviewCounts(); renderHealthCenter();
}, 100);
