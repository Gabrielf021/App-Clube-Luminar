if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
{
/* ---------- base ---------- */
const API = (window.LUMINAR_API_URL || "").trim();
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store = { get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}}, del(k){try{localStorage.removeItem(k)}catch(e){}} };
const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
const money = s => { const n = parseFloat(String(s ?? "").replace(/R\$|\s/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",",".")); return isFinite(n) ? Math.round(n*100)/100 : NaN; };
const num = s => { const n = money(String(s ?? "").replace("%","")); return isFinite(n) ? n : 0; };
const brl = n => n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
let SES = null; try { SES = JSON.parse(store.get("luminar_sessao") || "null"); } catch (e) { SES = null; }
let TK = (SES && SES.token) || "";
store.del("luminar_pin");
const perfil = () => (SES && SES.perfil) || "";
const ehDirecao = () => perfil() === "Direção";
const NAV = { "Direção": ["inicio", "mapa", "crachas", "menu"], "Diretoria": ["inicio", "mapa", "cracha", "menu"], "Apoio": ["inicio", "mapa", "cracha", "menu"] };
const PODE = { "Diretoria": ["menu", "crono", "biblia", "inicio", "unidade", "mapa", "evento", "cracha", "provas", "cozinha", "checklist", "avisos", "onibus"], "Apoio": ["menu", "crono", "biblia", "inicio", "cozinha", "mapa", "evento", "cracha", "checklist", "avisos", "onibus", "provas"] };
const pode = v => ehDirecao() || (PODE[perfil()] || []).includes(v);
async function tkSW(t){ try { const c = await caches.open("luminar-auth"); const u = k => new URL(k, location.href).href; if (t) { await c.put(u("tk-luminar"), new Response(t)); await c.put(u("api-luminar"), new Response(API)); } else { await c.delete(u("tk-luminar")); } } catch (e) {} }

class ApiError extends Error { constructor(m, code){ super(m); this.code = code; } }
/* cache local: cada aba aparece na hora com os últimos dados e depois se atualiza */
const CACHE_ACOES = ["pendentes", "documentos", "onibus", "mapa", "inicio", "pagamentos", "painel", "camisetas", "barracas", "provas", "membros", "unidade", "evento", "cozinha", "checklist", "avisos"];
let modoCache = false, avisouOffline = false;
const cacheLer = a => { try { const v = localStorage.getItem("luminar_c_" + a); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const cacheGravar = (a, j) => { try { localStorage.setItem("luminar_c_" + a, JSON.stringify(j)); } catch (e) {} };
const cacheLimpar = () => { try { Object.keys(localStorage).filter(k => k.indexOf("luminar_c_") === 0).forEach(k => localStorage.removeItem(k)); } catch (e) {} };
let frescoProx = false;
const REPETE_POST = { login: 1, lactea: 1, pushSub: 1 };
const LEITURA_DE = { lancar: "pagamentos", camiseta: "camisetas", barraca: "barracas", ponto: "mapa", chamada: "unidade", refeicao: "cozinha", assento: "onibus" };
const OCUPADO = /too many|invoked|tempor|rate|exceeded|ocupad|try again|Service|Servi[çc]o/i;
function dispId(){ let d = store.get("luminar_disp"); if (!d) { d = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); store.set("luminar_disp", d); } return d; }
/* fila: o que foi feito sem sinal fica guardado no celular e vai sozinho quando a internet voltar */
const FILA_ACOES = { documento: 1, lancar: 1, chamada: 1, ponto: 1, camiseta: 1, barraca: 1, refeicao: 1, assento: 1, sos: 1 };
const filaLer = () => { try { return JSON.parse(localStorage.getItem("luminar_fila") || "[]"); } catch (e) { return []; } };
const filaGravar = L => { try { localStorage.setItem("luminar_fila", JSON.stringify(L)); } catch (e) {} filaUI(); };
const novoUid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
function rotuloFila(a, d){
  d = d || {};
  if (a === "lancar") return `Pagamento de ${brl(+d.valor || 0)} · ${(d.inscritos || []).join(", ")}`;
  if (a === "chamada") return `Chamada · ${d.unidade || "unidade"}`;
  if (a === "ponto") return d.excluir ? "Excluir ponto do mapa" : `Ponto no mapa · ${d.nome || ""}`;
  if (a === "camiseta") return `Camiseta · ${d.nome || ""}`;
  if (a === "barraca") return "Barraca";
  if (a === "refeicao") return "Cozinha";
  if (a === "assento") return `Ônibus · lugar ${d.assento}`;
  if (a === "sos") return "Pedido de ajuda (SOS)";
  if (a === "documento") return `Documento · ${d.nome || ""}`;
  return a;
}
async function api(action, data, post){
  const cacheavel = !post && !data && CACHE_ACOES.includes(action);
  if (cacheavel && modoCache) { const c = cacheLer(action); if (c) return c; }
  if (!API || API.indexOf("http") !== 0) throw new ApiError("O app ainda não foi ligado ao Apps Script. Edite o arquivo config.js.", "config");
  const filaOk = post && FILA_ACOES[action] && !(data && data.__daFila);
  if (filaOk) { data = Object.assign({}, data); if (!data.uid) data.uid = novoUid(); }
  const guardar = () => {
    const d = Object.assign({}, data); delete d.__daFila;
    filaGravar(filaLer().concat([{ action, data: d, t: Date.now(), rotulo: rotuloFila(action, d) }]));
    return new ApiError("Sem sinal: ficou guardado no celular e será enviado sozinho quando a internet voltar.", "fila");
  };
  if (filaOk && navigator.onLine === false) throw guardar();
  if (data && data.__daFila) { data = Object.assign({}, data); delete data.__daFila; }
  const base = action === "login" ? { action, disp: dispId() } : { action, tk: TK };
  if (!post && frescoProx && action !== "login") { base.fresco = 1; frescoProx = false; }
  // muita gente ao mesmo tempo: se o Google responder "ocupado", tenta de novo sozinho (sem duplicar gravações)
  const tentativas = !post || data && data.uid || REPETE_POST[action] ? 3 : 1;
  let j;
  for (let t = 0; ; t++) {
    let res, motivo = "";
    try {
      res = post ? await fetch(API, { method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body: JSON.stringify(Object.assign({}, base, data || {})) })
                 : await fetch(API + "?" + new URLSearchParams(Object.assign({}, base, data || {})));
    } catch (e) { motivo = "net"; }
    if (!motivo) { try { j = await res.json(); } catch (e) { motivo = "bad"; } }
    if (!motivo && j && !j.ok && OCUPADO.test(j.error || "")) motivo = "bad";
    if (!motivo) break;
    if (t + 1 >= (motivo === "net" ? Math.min(2, tentativas) : tentativas) || (motivo === "net" && navigator.onLine === false)) {
      if (motivo === "net") { if (filaOk) throw guardar(); throw new ApiError("Sem conexão. Verifique a internet e tente de novo.", "net"); }
      throw new ApiError("O servidor está ocupado agora. Tente de novo em alguns segundos.", "bad");
    }
    await new Promise(r => setTimeout(r, 600 * 2 ** t + Math.random() * 600));
  }
  if (!j.ok) { if (j.code === "pin" && TK) sairSessao("A sua sessão terminou. Digite o seu PIN de novo."); throw new ApiError(j.error || "Erro.", j.code); }
  // a 1ª tentativa já tinha gravado (a resposta se perdeu): busca os dados atuais para a tela
  if (j.repetido && LEITURA_DE[action]) { try { j = Object.assign({ linhas: [], cada: data && data.valor }, await api(LEITURA_DE[action])); } catch (e) {} }
  if (post) { Object.keys(loaded).forEach(k => { if (k !== view) delete loaded[k]; }); verChecado = 0; }
  if (cacheavel) cacheGravar(action, j);
  return j;
}

let toastTimer;
function toast(msg, err, undo){
  const t = $("toast"); $("toastTxt").textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
  const b = $("toastBtn"); b.hidden = !undo; b.onclick = undo ? async () => { t.hidden = true; await undo(); } : null;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 9000 : 4000);
}

/* ---------- LOGIN ---------- */
function showGate(msg){ $("gate").hidden = false; const lf = $("lxFab"); if (lf) lf.hidden = true; $("gateMsg").textContent = msg || ""; setTimeout(() => $("pin").focus(), 50); }
function sairSessao(msg){
  SES = null; TK = ""; store.del("luminar_sessao"); store.del("luminar_lactea"); cacheLimpar(); tkSW(null);
  lxMsgs = []; mcAtual = null; uSelU = ""; Object.keys(loaded).forEach(k => delete loaded[k]);
  try { fecharConta(); } catch (e) {}
  showGate(msg);
}
function entrar(j){
  SES = { token: j.token, id: j.id, nome: j.nome, cargo: j.cargo, perfil: j.perfil, unidade: j.unidade, temCracha: j.temCracha };
  TK = j.token; store.set("luminar_sessao", JSON.stringify(SES)); tkSW(TK);
  cacheLimpar(); Object.keys(loaded).forEach(k => delete loaded[k]);
  $("gate").hidden = true; $("pin").value = ""; $("lxFab").hidden = false;
  aplicarPerfil(); boot(); pushReassociar();
  toast(`Olá, ${primeiro(j.nome)}! Você entrou como ${j.perfil === "Direção" ? "direção" : j.perfil === "Apoio" ? "apoio" : "diretoria"}.`);
}
$("gateForm").addEventListener("submit", async e => {
  e.preventDefault();
  const v = $("pin").value.replace(/\D/g, "");
  if (v.length < 4) { $("gateMsg").textContent = "Digite o seu PIN (6 números)."; return; }
  const b = $("gateGo"); b.disabled = true; b.textContent = "Entrando…"; $("gateMsg").textContent = "";
  try { entrar(await api("login", { pin: v }, true)); }
  catch (err) { $("gateMsg").textContent = err.message; }
  finally { b.disabled = false; b.textContent = "Entrar"; }
});
$("logout").addEventListener("click", async () => { const b = $("logout"); b.disabled = true; await desativarPush(); store.del("luminar_bio"); b.disabled = false; sairSessao("Digite o seu PIN pessoal para entrar."); });

/* ---------- navegação ---------- */
const TITLES = { menu:"Menu", crono:"Cronograma", panorama:"Panorama", pndet:"Detalhes", docs:"Documentos", biblia:"Bíblia", onibus:"Ônibus", inicio:"Início", lancar:"Lançamentos", painel:"Financeiro", camisetas:"Camisetas", barracas:"Barracas", crachas:"Crachás", provas:"Provas DSA", mapa:"Mapa do Parque", unidade:"Minha unidade", evento:"Campori DSA", cozinha:"Cozinha", checklist:"O que levar", avisos:"Avisos", acessos:"Acessos", cracha:"Meu crachá" };
let view = "inicio";
const loaded = {};
let pilha = [];
const ehAba = v => (NAV[perfil()] || NAV.Diretoria).includes(v);
function go(v, opt){
  if (!TITLES[v] || !pode(v)) v = "inicio";
  const ant = view, aba = ehAba(v);
  if (!(opt && opt.pop)) {
    if (aba) { pilha = []; history.replaceState({ v }, "", "#" + v); }
    else if (v !== ant || !pilha.length) { pilha.push(ant && ant !== v ? ant : "inicio"); history.pushState({ v }, "", "#" + v); }
  }
  $("voltar").hidden = aba; $("logoTop").hidden = !aba;
  view = v;
  const tabV = aba ? v : "menu";
  document.querySelectorAll(".nav button").forEach(b => b.setAttribute("aria-selected", b.dataset.v === tabV));
  document.querySelectorAll(".view").forEach(s => s.hidden = s.id !== "v-" + v);
  // transição: avançar desliza da direita, voltar da esquerda, trocar de aba sobe de leve
  const el = $("v-" + v);
  if (el && ant && ant !== v) {
    const tr = "tr-" + (opt && opt.pop ? "volta" : aba ? "aba" : "vai");
    el.classList.remove("tr-vai", "tr-volta", "tr-aba"); void el.offsetWidth; el.classList.add(tr);
    el.addEventListener("animationend", () => el.classList.remove(tr), { once: true });
    const t = $("title"); t.classList.remove("tr-tit"); void t.offsetWidth; t.classList.add("tr-tit");
  }
  $("title").textContent = TITLES[v];
  window.scrollTo(0, 0);
  document.body.classList.toggle("no-scroll", v === "mapa");
  const lf = $("lxFab"); if (lf && TK && !travado) lf.hidden = v === "mapa";
  if (v !== "mapa" && navegando) sairNav(false);
  if (v !== "mapa" && typeof pararGPS === "function" && !compartilhando()) pararGPS();
  refresh();
}
document.querySelectorAll(".nav button").forEach(b => b.addEventListener("click", () => go(b.dataset.v)));
window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h && h !== view && TITLES[h] && TK && !travado) go(h); });
// Voltar: botão no topo, botão "voltar" do Android e gesto de puxar da borda esquerda no iPhone
window.addEventListener("popstate", e => {
  if (!TK || travado) return;
  const h = (e.state && e.state.v) || location.hash.slice(1) || "inicio";
  pilha.pop(); go(TITLES[h] ? h : "inicio", { pop: true });
});
function voltar(){ if (pilha.length) history.back(); else go("inicio"); }
$("voltar").addEventListener("click", voltar);
(() => {
  let x0 = 0, y0 = 0, ok = false;
  document.addEventListener("touchstart", e => { const t = e.touches[0]; ok = !$("voltar").hidden && t.clientX < 28 && instalado; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  document.addEventListener("touchend", e => { if (!ok) return; ok = false; const t = e.changedTouches[0]; if (t.clientX - x0 > 70 && Math.abs(t.clientY - y0) < 60) voltar(); }, { passive: true });
})();
const VIEW_ACAO = { crono: "inicio", onibus: "onibus", mapa: "mapa", inicio: "inicio", lancar: "pagamentos", painel: "painel", camisetas: "camisetas", barracas: "barracas", provas: "provas", crachas: "membros", unidade: "unidade", evento: "evento", cozinha: "cozinha", checklist: "checklist", avisos: "avisos" };
function carregarView(v){
  if (v === "inicio" || v === "crono") return loadInicio();
  if (v === "menu") return loadMenu();
  if (v === "panorama") return loadPanorama();
  if (v === "pndet") return loadPnDet();
  if (v === "docs") return loadDocs();
  if (v === "onibus") return loadOnibus();
  if (v === "biblia") return loadBiblia();
  if (v === "lancar") return loadLanc();
  if (v === "barracas") return loadBarr();
  if (v === "provas") return loadProvas();
  if (v === "crachas") return loadCrachas();
  if (v === "painel") return loadPainel();
  if (v === "camisetas") return loadCam();
  if (v === "mapa") return loadMapa();
  if (v === "unidade") return loadUnidade();
  if (v === "evento") return loadEvento();
  if (v === "cozinha") return loadCozinha();
  if (v === "checklist") return loadChecklist();
  if (v === "avisos") return loadAvisos();
  if (v === "acessos") return loadAcessos();
  if (v === "cracha") return loadCracha();
}
async function comCache(v){ modoCache = true; try { await carregarView(v); } finally { modoCache = false; } }
/* versão dos dados: a aba só busca de novo quando algo mudou na planilha */
const SEMPRE_BUSCAR = { mapa: 1 };      // o mapa tem as localizações ao vivo
const CACHE_MAX = 10 * 60000;           // mesmo sem mudança, renova a cada 10 min
let verServ = null, verChecado = 0, verPromessa = null;
const cacheMeta = a => { try { return JSON.parse(localStorage.getItem("luminar_cm_" + a) || "null"); } catch (e) { return null; } };
const cacheMetaGravar = (a, v) => { try { localStorage.setItem("luminar_cm_" + a, JSON.stringify({ v, t: Date.now() })); } catch (e) {} };
async function versaoServidor(forcar){
  if (!forcar && verServ && Date.now() - verChecado < 30000) return verServ;
  if (verPromessa) return verPromessa;
  verPromessa = (async () => {
    try { const j = await api("dadosV"); if (j && j.v != null) { verServ = String(j.v); verChecado = Date.now(); } } catch (e) {}
    finally { verPromessa = null; }
    return verServ;
  })();
  return verPromessa;
}
let refreshSeq = 0;
async function refresh(){
  const v = view, acao = VIEW_ACAO[v], seq = ++refreshSeq, forcado = frescoProx;
  const r = $("refresh"); r.classList.add("spin");
  const salvo = acao && !(v === "unidade" && uSelU) ? cacheLer(acao) : null;
  try {
    if (salvo) { try { await comCache(v); loaded[v] = true; } catch (e) {} }   // 1) mostra na hora o que já estava salvo
    if (!acao) { await carregarView(v); loaded[v] = true; return; }
    if (v === "unidade" && uSelU) { await carregarView(v); loaded[v] = true; return; }
    const pVer = SEMPRE_BUSCAR[acao] ? null : versaoServidor(forcado);
    let verAgora = null;
    if (!forcado && pVer && salvo) {
      verAgora = await pVer;
      const m = cacheMeta(acao);
      if (verAgora && m && m.v === verAgora && Date.now() - m.t < CACHE_MAX) { loaded[v] = true; return; }   // nada mudou: fica o que já está na tela
    }
    const novo = await api(acao);                                             // 2) busca a versão nova
    if (!verAgora && pVer) verAgora = await pVer;
    if (verAgora) cacheMetaGravar(acao, verAgora);
    avisouOffline = false;
    if (!salvo || JSON.stringify(novo) !== JSON.stringify(salvo)) {            // 3) redesenha só se mudou
      if (seq === refreshSeq && view === v) await comCache(v);
    }
    loaded[v] = true;
  } catch (err) {
    if (err.code === "pin") return;
    if (salvo && err.code === "net") { if (!avisouOffline) { toast("Sem internet: mostrando os últimos dados salvos."); avisouOffline = true; } }
    else toast(err.message, true);
  }
  finally { if (seq === refreshSeq) r.classList.remove("spin"); }
}
$("refresh").addEventListener("click", () => { frescoProx = true; refresh(); });
setInterval(async () => {
  if (!TK || document.hidden || travado || view === "mapa" || !VIEW_ACAO[view]) return;
  const antes = verServ, agora = await versaoServidor(true);
  if (antes && agora && agora !== antes) refresh();        // alguém mudou algo: atualiza a aba aberta
}, 40000 + Math.floor(Math.random() * 15000));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { saiuEm = Date.now(); return; }
  if (!TK) return;
  if (bioAtivo() && saiuEm && Date.now() - saiuEm > 5 * 60 * 1000 && !travado) { travar(); return; }
  if (travado) return;
  Object.keys(loaded).forEach(k => delete loaded[k]); refresh();
});

/* ---------- LANÇAR ---------- */
let inscritos = [], picked = [], lancs = [], editRow = null;
$("lData").value = today();
function renderChips(){
  $("lChips").innerHTML = picked.map((n,i) => `<span class="chip"><span>${esc(n)}</span><button type="button" data-i="${i}" aria-label="Remover ${esc(n)}">×</button></span>`).join("");
  const v = money($("lValor").value);
  $("lSplit").textContent = picked.length > 1 && isFinite(v) ? `Dividido: ${brl(Math.round(v/picked.length*100)/100)} para cada um (${picked.length} linhas).` : "";
  $("lGo").disabled = !picked.length;
}
async function loadLanc(dados){
  const j = dados || await api("pagamentos");
  if (dados) cacheGravar("pagamentos", dados);
  inscritos = j.inscritos || []; lancs = j.lancamentos || [];
  const s = $("lInsc"); s.disabled = false;
  s.innerHTML = '<option value="">Escolha o inscrito…</option>' + inscritos.map(n => `<option>${esc(n)}</option>`).join("");
  $("lList").innerHTML = lancs.length ? lancs.slice(0,10).map(r => `<li class="it"><span class="n">${esc(r.para || "—")}</span><span class="v">${esc(r.valor)}</span><span class="d">${esc(r.data)}${r.quem ? " · pago por " + esc(r.quem) : ""}${r.obs ? " · " + esc(r.obs) : ""}</span><button type="button" class="fix" data-row="${r.row}">Corrigir ou excluir</button></li>`).join("") : '<li class="empty">Nenhum lançamento ainda.</li>';
  renderChips();
}
$("lInsc").addEventListener("change", e => { const n = e.target.value; if (n && !(editRow && picked.length) && !picked.includes(n)) picked.push(n); else if (n && editRow) picked = [n]; e.target.value = ""; renderChips(); });
$("lChips").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; picked.splice(+b.dataset.i, 1); renderChips(); });
$("lValor").addEventListener("input", renderChips);
const toISO = t => { const m = String(t||"").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}` : today(); };
function startEdit(row){
  const r = lancs.find(x => x.row === row); if (!r) return;
  editRow = row; $("lEdit").hidden = false; $("lEditTxt").textContent = "Corrigindo lançamento";
  $("lValor").value = String(r.valor || "").replace(/R\$\s?/, ""); $("lData").value = toISO(r.data); $("lQuem").value = r.quem || ""; $("lObs").value = r.obs || "";
  picked = r.para ? [r.para] : []; renderChips();
  $("lGo").textContent = "Salvar correção"; const d = $("lDel"); d.hidden = false; d.dataset.armed = ""; d.textContent = "Excluir este lançamento";
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function endEdit(){
  editRow = null; $("lEdit").hidden = true; $("lDel").hidden = true; $("lGo").textContent = "Lançar na planilha";
  picked = []; $("lValor").value = ""; $("lQuem").value = ""; $("lObs").value = ""; $("lData").value = today(); renderChips();
}
$("lList").addEventListener("click", e => { const b = e.target.closest("button.fix"); if (b) startEdit(+b.dataset.row); });
$("lCancel").addEventListener("click", endEdit);
$("lDel").addEventListener("click", async () => {
  const b = $("lDel"); if (!editRow) return;
  if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Toque de novo para confirmar"; return; }
  b.disabled = true;
  try { const j = await api("excluir", { rows: [editRow] }, true); endEdit(); toast("Lançamento excluído."); await loadLanc(j); delete loaded.painel; }
  catch (err) { toast(err.message, true); } finally { b.disabled = false; }
});
$("lForm").addEventListener("submit", async e => {
  e.preventDefault();
  const v = money($("lValor").value), d = $("lData").value;
  if (!isFinite(v) || v <= 0) { toast("Digite um valor válido.", true); $("lValor").focus(); return; }
  if (!d) { toast("Escolha a data.", true); return; }
  if (!picked.length) { toast("Escolha o inscrito.", true); return; }
  const b = $("lGo"); b.disabled = true; const lbl = b.textContent; b.textContent = editRow ? "Salvando…" : "Lançando…";
  const base = { data: d, quem: $("lQuem").value.trim(), valor: v, obs: $("lObs").value.trim() };
  try {
    if (editRow) {
      if (picked.length !== 1) throw new ApiError("Na correção, deixe só um inscrito.");
      const j = await api("editar", Object.assign({ row: editRow, inscrito: picked[0] }, base), true);
      endEdit(); toast("Lançamento corrigido."); await loadLanc(j);
    } else {
      // aparece na lista na hora; a planilha é gravada em segundo plano
      const sel = picked.slice(), who = sel.join(", "), cada = Math.round(v / sel.length * 100) / 100, guard = Object.assign({}, base);
      endEdit(); b.disabled = false; b.textContent = "Lançar na planilha";
      $("lList").insertAdjacentHTML("afterbegin", sel.map(n => `<li class="it pend"><span class="n">${esc(n)}</span><span class="v">${esc(brl(cada))}</span><span class="d">${esc(d.split("-").reverse().join("/"))} · salvando na planilha…</span></li>`).join(""));
      toast(`Lançando ${brl(cada)} para ${who}…`);
      try {
        const j = await api("lancar", Object.assign({ inscritos: sel }, guard), true);
        const rows = j.linhas; await loadLanc(j);
        toast(`Lançado ${brl(j.cada)} para ${who}.`, false, async () => {
          try { await loadLanc(await api("excluir", { rows }, true)); toast("Lançamento desfeito."); } catch (err) { toast(err.message, true); }
        });
      } catch (err) {
        picked = sel; $("lValor").value = String(guard.valor).replace(".", ","); $("lData").value = guard.data; $("lQuem").value = guard.quem; $("lObs").value = guard.obs; renderChips();
        if (err.code === "fila") { picked = []; renderChips(); $("lValor").value = ""; $("lQuem").value = ""; $("lObs").value = ""; document.querySelectorAll("#lList .pend .d").forEach(x => { x.textContent = x.textContent.replace("salvando na planilha…", "sem sinal · vai quando a internet voltar"); }); toast(err.message); }
        else { document.querySelectorAll("#lList .pend").forEach(x => x.remove()); toast(`Não lançou: ${err.message}`, true); }
      }
    }
    delete loaded.painel;
  } catch (err) { toast(err.message, true); }
  finally { b.disabled = !picked.length; if (b.textContent.endsWith("…")) b.textContent = editRow ? "Salvar correção" : "Lançar na planilha"; }
});

/* ---------- PAINEL ---------- */
const COLS = { "Quitado":"#1f7a45", "Em andamento":"#F5C518", "Só iniciou":"#e08a2e", "Sem pagamento":"#b3261e", "Isento":"#8a93a8" };
let owe = [], oweAll = false;
async function loadPainel(){
  const j = await api("painel");
  const meta = num(j.meta), pago = num(j.pago), falta = num(j.falta), pct = meta ? pago / meta * 100 : 0;
  $("pPago").textContent = brl(pago); $("pMeta").textContent = "de " + brl(meta) + " (meta total)";
  $("pBar").style.width = Math.min(100, pct) + "%";
  $("pFalta").textContent = brl(falta); $("pPct").textContent = pct.toLocaleString("pt-BR",{maximumFractionDigits:1}) + "%";
  $("pQuit").textContent = j.quitados || "–";
  const ins = (j.situacao || []).find(x => x.nome === "Inscrição paga"); $("pInsc").textContent = ins ? ins.total : "–";
  $("pCmp").innerHTML = (j.grupos || []).map(g => { const p = num(g.pago), t = p + num(g.falta), w = t ? p / t * 100 : 0;
    return `<div><div class="l"><span>${esc(g.nome)}</span><span>${brl(p)} de ${brl(t)}</span></div><div class="track"><i style="width:${w.toFixed(1)}%"></i></div></div>`; }).join("");
  const st = (j.situacao || []).filter(x => COLS[x.nome]).map(x => ({ n: x.nome, t: num(x.total) }));
  const tot = st.reduce((a,b) => a + b.t, 0) || 1;
  $("pStack").innerHTML = st.map(x => `<i style="width:${(x.t/tot*100).toFixed(2)}%;background:${COLS[x.n]}"></i>`).join("");
  $("pLeg").innerHTML = st.map(x => `<div><span class="dot" style="background:${COLS[x.n]}"></span>${esc(x.n)}<b>${x.t}</b></div>`).join("");
  const ms = (j.meses || []).map(x => ({ m: x.mes, v: num(x.total) })); const mx = Math.max(1, ...ms.map(x => x.v));
  $("pMonths").innerHTML = ms.map(x => `<div class="col" title="${esc(x.m)}: ${brl(x.v)}"><div class="bar" style="height:${(x.v/mx*100).toFixed(1)}%"></div><span class="m">${esc(String(x.m).slice(0,1))}</span></div>`).join("");
  const best = ms.reduce((a,b) => b.v > a.v ? b : a, { v: 0 });
  $("pBest").textContent = best.v ? `Melhor mês: ${best.m}, com ${brl(best.v)}.` : "";
  owe = j.semPagamento || []; drawOwe();
  pAbaIr(pAba);
  if (pAba !== "pend") api("pendentes").then(d => { pdDados = d; $("pPendN").textContent = (d.pessoas || []).length ? `(${d.pessoas.length})` : ""; }).catch(() => {});
}
function drawOwe(){
  const L = oweAll ? owe : owe.slice(0, 8);
  $("pOwe").innerHTML = L.length ? L.map(x => `<li><span>${esc(x.nome)}<small>${esc(x.categoria)}${x.unidade ? " · " + esc(x.unidade) : ""}</small></span><b>${esc(x.falta || "")}</b></li>`).join("") : "<li><span>Todo mundo já começou a pagar.</span></li>";
  const m = $("pMore"); m.hidden = owe.length <= 8; m.textContent = oweAll ? "Mostrar menos" : `Ver todos (${owe.length})`;
}
$("pMore").addEventListener("click", () => { oweAll = !oweAll; drawOwe(); });

/* ---------- CAMISETAS ---------- */
const SIZES = ["P","M","G","GG","XG","XGG","Plus size"];
let cam = [], cS = "all", cC = "all", cSel = null;
$("cSizesIn").innerHTML = SIZES.map(s => `<label><input type="radio" name="csz" value="${s}"><span>${s === "Plus size" ? "Plus" : s}</span></label>`).join("");
async function loadCam(){ const j = await api("camisetas"); cam = (j.pessoas || []).sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR")); renderCam(); }
function renderCam(){
  const ok = cam.filter(r => r.status === "PAGO");
  $("cOk").textContent = ok.length; $("cNo").textContent = cam.length - ok.length;
  const p = cam.length ? Math.round(ok.length / cam.length * 100) : 0;
  $("cBar").style.width = p + "%"; $("cPct").textContent = `${p}% de ${cam.length} pessoas`;
  const cnt = {}; ok.forEach(r => { const k = SIZES.find(s => s.toLowerCase() === r.tamanho.toLowerCase()) || (r.tamanho || "?"); cnt[k] = (cnt[k] || 0) + 1; });
  const order = [...SIZES, ...Object.keys(cnt).filter(k => !SIZES.includes(k) && k !== "?"), "?"].filter(k => cnt[k]);
  $("cSizes").innerHTML = order.map(k => `<div class="sz"><b>${cnt[k]}</b><span>${k === "?" ? "sem tam." : esc(k === "Plus size" ? "Plus" : k)}</span></div>`).join("");
  const q = $("cQ").value.trim().toLowerCase();
  const L = cam.filter(r => (cS === "all" || r.status === cS) && (cC === "all" || r.categoria === cC) && (!q || r.nome.toLowerCase().includes(q)));
  $("cList").innerHTML = L.length ? L.map(r => `<li><button type="button" data-k="${r.categoria}:${r.row}"><span class="tag${r.tamanho ? "" : " empty"}">${r.tamanho ? esc(r.tamanho === "Plus size" ? "Plus" : r.tamanho) : "?"}</span><span><span class="pn">${esc(r.nome)}</span><span class="pc">${r.categoria === "DIRETORIA" ? "Diretoria" : "Desbravador"}${r.valor ? " · " + esc(r.valor) : ""}${r.obs ? " · " + esc(r.obs) : ""}</span></span><span class="pill ${r.status === "PAGO" ? "ok" : "no"}">${r.status === "PAGO" ? "Pago" : "Pendente"}</span></button></li>`).join("") : '<li class="empty">Ninguém com esse filtro.</li>';
}
document.querySelectorAll("[data-cs]").forEach(b => b.addEventListener("click", () => { cS = b.dataset.cs; document.querySelectorAll("[data-cs]").forEach(x => x.setAttribute("aria-pressed", x === b)); renderCam(); }));
document.querySelectorAll("[data-cc]").forEach(b => b.addEventListener("click", () => { cC = cC === b.dataset.cc ? "all" : b.dataset.cc; document.querySelectorAll("[data-cc]").forEach(x => x.setAttribute("aria-pressed", x.dataset.cc === cC)); renderCam(); }));
$("cQ").addEventListener("input", renderCam);
function openSheet(r){
  cSel = r;
  $("cNewFields").hidden = !!r; $("cName").textContent = r ? r.nome : "Pessoa nova";
  $("cSub").textContent = r ? (r.categoria === "DIRETORIA" ? "Diretoria" : "Desbravador") : "Será adicionada na próxima linha livre da tabela.";
  document.querySelectorAll("input[name=csz]").forEach(i => i.checked = !!r && i.value.toLowerCase() === r.tamanho.toLowerCase());
  document.querySelectorAll("input[name=cst]").forEach(i => i.checked = i.value === "PAGO");
  $("cValor").value = r && r.valor ? String(r.valor).replace(/R\$\s?/, "") : "80,00";
  $("cObs").value = r ? r.obs : ""; $("cNewName").value = "";
  $("cSheetBg").hidden = false; document.body.style.overflow = "hidden";
  setTimeout(() => (r ? document.querySelector("input[name=csz]") : $("cNewName")).focus({ preventScroll: true }), 60);
}
function closeSheet(){ $("cSheetBg").hidden = true; document.body.style.overflow = ""; }
$("cList").addEventListener("click", e => { const b = e.target.closest("button[data-k]"); if (!b) return; const [c, row] = b.dataset.k.split(":"); openSheet(cam.find(x => x.categoria === c && x.row == row)); });
$("cAdd").addEventListener("click", () => openSheet(null));
$("cClose").addEventListener("click", closeSheet);
$("cSheetBg").addEventListener("click", e => { if (e.target === $("cSheetBg")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("cSheetBg").hidden) closeSheet(); });
document.addEventListener("change", e => { if (e.target.name === "csz" && e.target.checked) $("cValor").value = e.target.value === "Plus size" ? "120,00" : ($("cValor").value === "120,00" ? "80,00" : ($("cValor").value || "80,00")); });
$("cForm").addEventListener("submit", async e => {
  e.preventDefault();
  const tam = (document.querySelector("input[name=csz]:checked") || {}).value || "";
  const st = (document.querySelector("input[name=cst]:checked") || {}).value || "PENDENTE";
  const v = money($("cValor").value || "80");
  if (!isFinite(v)) { toast("Valor inválido.", true); return; }
  const payload = cSel ? { row: cSel.row, categoria: cSel.categoria, nome: cSel.nome } : { categoria: $("cNewCat").value, nome: $("cNewName").value.trim() };
  if (!payload.nome) { toast("Digite o nome.", true); return; }
  const dados = Object.assign(payload, { tamanho: tam, status: st, valor: v, obs: $("cObs").value.trim() });
  closeSheet(); toast(`Salvando ${payload.nome}…`);
  try { const j = await api("camiseta", dados, true); cacheGravar("camisetas", j);
    cam = (j.pessoas || []).sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR")); renderCam();
    toast(`${payload.nome}: ${st === "PAGO" ? "pago" : "pendente"}${tam ? " · " + tam : ""}.`); }
  catch (err) { toast(err.code === "fila" ? err.message : `Não salvou ${payload.nome}: ${err.message}`, err.code !== "fila"); }
});

/* ---------- utilidades de data e nome ---------- */
const WD = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const MO = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const WDL = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
const toDate = (iso, hora) => { if (!iso) return null; const [y,m,d] = iso.split("-").map(Number); const [hh,mm] = (hora || "00:00").split(":").map(Number); return new Date(y, m-1, d, hh || 0, mm || 0); };
const dm = iso => iso ? iso.slice(8,10) + "/" + iso.slice(5,7) : "";
const dayDiff = iso => { const a = toDate(today()), b = toDate(iso); return Math.round((b - a) / 864e5); };
const relDay = iso => { const n = dayDiff(iso); return n === 0 ? "hoje" : n === 1 ? "amanhã" : n === -1 ? "ontem" : n > 1 ? `em ${n} dias` : `há ${-n} dias`; };
const LOW = ["de","da","do","das","dos","e"];
const tc = s => String(s || "").toLowerCase().split(/\s+/).map((w,i) => i && LOW.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const curto = s => { const p = String(s || "").trim().split(/\s+/).filter(w => !LOW.includes(w.toLowerCase())); return tc(p.length > 1 ? p[0] + " " + p[p.length-1] : p[0] || ""); };

/* ---------- INÍCIO ---------- */
let crono = [], tick = null;
function target(){ const s = crono.find(x => x.tipo === "Saída" && x.data) || crono.filter(x => x.data).slice(-1)[0]; return s ? { d: toDate(s.data, s.hora), ev: s } : null; }
function drawCount(){
  const t = target(); if (!t) return;
  const ms = t.d - new Date();
  if (ms <= 0) { $("iLbl").textContent = "Chegou a hora"; $("iDays").textContent = "🏕"; $("iUnit").textContent = "Bom Campori, Luminar!"; $("iH").textContent = "0"; $("iM").textContent = "0"; }
  else {
    const days = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    $("iLbl").textContent = days === 0 ? "É hoje! Faltam" : "Faltam";
    $("iDays").textContent = days; $("iUnit").textContent = (days === 1 ? "dia" : "dias") + " para a saída";
    $("iH").textContent = h; $("iM").textContent = String(m).padStart(2, "0");
  }
  const d = t.d; $("iWhen").textContent = `${WDL[d.getDay()].replace(/^./, c => c.toUpperCase())}, ${dm(t.ev.data)}${t.ev.hora ? " às " + t.ev.hora.replace(":", "h") : ""} · ${t.ev.evento}`;
}
let cronoOrd = [];
/* card de presença (direção): total da última chamada, do mesmo cache da aba Unidades */
function desenhaPresenca(j){
  const rs = (j && j.resumoChamada) || [], com = rs.filter(x => x.presentes != null);
  const pres = com.reduce((a, x) => a + (+x.presentes || 0), 0), tot = com.reduce((a, x) => a + (+x.total || 0), 0);
  const ch = (j && j.chamada) || {}, d = ch.data ? toDate(ch.data) : null;
  $("tPresL").textContent = `Presença · ${ch.evento || "último encontro"}${d ? " · " + dm(ch.data) : ""}`;
  $("tPres").textContent = com.length ? `${pres} de ${tot} presentes` : "Nenhuma chamada feita ainda";
  const falta = rs.length - com.length;
  $("tPresF").textContent = !rs.length ? "Toque para abrir as unidades ›" : falta ? `${falta} ${falta === 1 ? "unidade ainda não fez" : "unidades ainda não fizeram"} a chamada · ver por unidade ›` : "Todas as unidades fizeram a chamada · ver por unidade ›";
  $("tPresT").className = "tile wide pres" + (com.length && !falta ? " good" : falta ? " warn" : "");
}
async function presencaInicio(){
  const t = $("tPresT"); if (!ehDirecao()) { t.hidden = true; return; }
  t.hidden = false;
  const c = cacheLer("unidade"); if (c) desenhaPresenca(c);
  try {
    const v = await versaoServidor(), m = cacheMeta("unidade");
    if (c && v && m && m.v === v && Date.now() - m.t < CACHE_MAX) return;
    const j = await api("unidade"); if (v) cacheMetaGravar("unidade", v); desenhaPresenca(j);
  } catch (e) {}
}
function textoLembrete(x){
  const d = toDate(x.data), hoje = today(), amanha = (() => { const t = new Date(); t.setDate(t.getDate() + 1); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); })();
  const quando = x.data === hoje ? "Hoje" : x.data === amanha ? "Amanhã" : `${WDL[d.getDay()].replace(/^./, c => c.toUpperCase())}, ${dm(x.data)}`;
  return { titulo: `Lembrete: ${x.evento}`.slice(0, 60), mensagem: `${quando}${x.hora ? " às " + x.hora.replace(":", "h") : ""}: ${x.evento}${x.detalhe ? " · " + x.detalhe : ""}. Contamos com você!` };
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-lembrar]"); if (!b || !ehDirecao()) return;
  const x = cronoOrd[+b.dataset.lembrar]; if (!x) return;
  const t = textoLembrete(x);
  go("avisos");
  $("avTit").value = t.titulo; $("avMsg").value = t.mensagem;
  const r = document.querySelector('input[name=avPara][value="Todos"]'); if (r) r.checked = true;
  setTimeout(() => { $("avForm").scrollIntoView({ behavior: "smooth", block: "start" }); }, 80);
  toast("Confira o lembrete e toque em Enviar. Todos com notificação ligada recebem no celular.");
});
async function loadInicio(){
  const j = await api("inicio");
  crono = (j.cronograma || []).slice().sort((a, b) => !a.data ? 1 : !b.data ? -1 : (a.data + (a.hora || "")).localeCompare(b.data + (b.hora || "")));
  drawCount(); clearInterval(tick); tick = setInterval(drawCount, 30000);
  const hoje = today();
  const nx = crono.find(x => x.data && x.data >= hoje && x.tipo !== "Saída") || crono.find(x => x.data && x.data >= hoje);
  if (nx) { const d = toDate(nx.data);
    $("iNext").innerHTML = `<div class="cal"><span>${MO[d.getMonth()]}</span><b>${d.getDate()}</b></div><div><span class="badge">${nx.data === hoje ? "Hoje" : "Próximo compromisso"}</span><div class="ev">${esc(nx.evento)}</div><div class="rel">${WDL[d.getDay()].replace(/^./, c => c.toUpperCase())}${nx.hora ? " às " + esc(nx.hora.replace(":", "h")) : ""} · ${relDay(nx.data)}${nx.detalhe ? " · " + esc(nx.detalhe) : ""}</div></div>`;
  } else $("iNext").innerHTML = `<div style="grid-column:1/-1" class="muted">Nenhum compromisso marcado. Adicione na aba App Cronograma.</div>`;
  drawAviso(j.aviso); drawDica();
  if (!ehDirecao()) {
    const mo = mochila(); $("tMoc").textContent = mo.t ? `${mo.n}/${mo.t}` : "–"; $("tMocB").style.width = (mo.t ? mo.n / mo.t * 100 : 0) + "%"; $("tMocF").textContent = mo.t ? (mo.n === mo.t ? "Tudo pronto" : "itens prontos") : "Toque para ver a lista";
    const u = j.unidade; $("tUnL").textContent = u ? u.unidade : "Minha unidade";
    $("tUnQ").textContent = u ? `${u.quitados}/${u.total}` : "–"; $("tUnF").textContent = u ? `quitados · ${u.camisetas} com camiseta · ${u.barracas} com barraca` : "Sem unidade na aba App Membros";
  }
  const sorted = crono.filter(x => x.data).sort((a, b) => (a.data + (a.hora || "")).localeCompare(b.data + (b.hora || ""))).concat(crono.filter(x => !x.data));
  cronoOrd = sorted; presencaInicio();
  $("iNext").insertAdjacentHTML("beforeend", `<button type="button" class="lembrar ver" style="grid-column:1/-1" data-ir="crono">Ver o cronograma completo ›</button>`);
  if (nx && ehDirecao()) $("iNext").insertAdjacentHTML("beforeend", `<button type="button" class="lembrar" style="grid-column:1/-1" data-lembrar="${sorted.indexOf(nx)}">🔔 Mandar lembrete para todos</button>`);
  let nowSet = false;
  $("iTl").innerHTML = sorted.map(x => {
    let cls = "";
    if (!x.data) cls = "tbd"; else if (x.data < hoje) cls = "past"; else if (!nowSet) { cls = "now"; nowSet = true; }
    if (x.tipo === "Saída") cls += " big";
    const d = x.data ? toDate(x.data) : null;
    const lem = ehDirecao() && x.data && x.data >= hoje ? `<button type="button" class="lembrar" data-lembrar="${sorted.indexOf(x)}">🔔 Lembrar todos</button>` : "";
    return `<li class="${cls}"><span class="dt">${d ? dm(x.data) + `<small>${WD[d.getDay()]}</small>` : "a conf."}</span><span class="dot"></span><span class="tx"><b>${esc(x.evento)}</b><span>${[x.hora ? x.hora.replace(":", "h") : "", x.detalhe].filter(Boolean).map(esc).join(" · ")}</span></span>${lem}</li>`;
  }).join("") || '<li><span></span><span></span><span class="tx">Nada no cronograma ainda.</span></li>';
}
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
document.addEventListener("click", e => { const b = e.target.closest("[data-ir]"); if (b && TK && !travado) go(b.dataset.ir); });

/* ---------- BARRACAS ---------- */
const MASC = ["trovão azul","escorpião"];
let barr = [], bPeople = [], bSel = null, bOcc = [];
const tentName = x => x.modelo + (/^\d+$/.test(x.num) ? " · nº " + x.num : x.num ? " · " + x.num : "");
const pessoa = n => bPeople.find(p => p.nome === n) || { nome: n, unidade: "", categoria: "" };
const lado = n => { const u = (pessoa(n).unidade || "").toLowerCase(); return !u ? "" : MASC.includes(u) ? "M" : "F"; };
const ondeEsta = n => barr.find(x => x.ocupantes.includes(n));
const TENT_IC = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2 20h20L12 3z"/><path d="M12 3v17"/><path d="M12 20l-4-7"/></svg>';
async function loadBarr(){ const j = await api("barracas"); barr = j.barracas || []; bPeople = j.pessoas || []; renderBarr(); }
function renderBarr(){
  const div = barr.filter(x => x.uso !== "Reservada");
  const aloc = new Set(); div.forEach(x => x.ocupantes.forEach(n => aloc.add(n)));
  const sem = bPeople.filter(p => !aloc.has(p.nome));
  const prontos = div.filter(x => x.situacao !== "Pendência").reduce((a,x) => a + x.cap, 0);
  const todos = div.reduce((a,x) => a + x.cap, 0);
  const total = bPeople.length || 1;
  $("bAloc").textContent = aloc.size; $("bSem").textContent = sem.length; $("bVagas").textContent = prontos;
  $("bBar").style.width = Math.min(100, aloc.size / total * 100) + "%";
  const pend = barr.filter(x => x.situacao === "Pendência");
  let al = "";
  if (prontos < bPeople.length) al += `<div class="alert">Com as barracas prontas há ${prontos} lugares para ${bPeople.length} pessoas: faltam ${bPeople.length - prontos}.${pend.length ? ` Consertando ${pend.length === 1 ? "a barraca com pendência" : `as ${pend.length} barracas com pendência`}, ficam ${todos} lugares.` : ""}</div>`;
  else if (!sem.length) al += `<div class="alert ok">Todo mundo já tem barraca.</div>`;
  $("bAlert").innerHTML = al;
  $("bList").innerHTML = barr.map(x => {
    const res = x.uso === "Reservada", pendente = x.situacao === "Pendência";
    const seats = Array.from({ length: Math.max(x.cap, x.ocupantes.length) }, (_, i) => `<i class="${i < x.ocupantes.length ? "on" : ""}"></i>`).join("");
    const lados = new Set(x.ocupantes.map(lado).filter(Boolean));
    return `<li><button type="button" data-row="${x.row}"><div class="hd"><span class="ic">${TENT_IC}</span><span class="nm">${esc(tentName(x))}<small>${res ? esc(x.obs || "Reservada") : `${x.ocupantes.length} de ${x.cap} ${x.cap === 1 ? "lugar" : "lugares"}`}</small></span><span class="pill ${res ? "res" : pendente ? "no" : "ok"}">${res ? "Reservada" : pendente ? "Pendência" : "Completa"}</span></div>${res ? "" : `<div class="seats">${seats}</div><div class="occ">${x.ocupantes.length ? x.ocupantes.map(n => `<span>${esc(curto(n))}</span>`).join("") : '<span class="none">Ninguém ainda · toque para escolher</span>'}</div>`}${pendente && x.falta ? `<div class="miss">Falta: ${esc(x.falta)}</div>` : ""}${lados.size > 1 ? '<div class="mix">Atenção: unidades masculinas e femininas na mesma barraca.</div>' : ""}${x.ocupantes.length > x.cap && !res ? '<div class="mix">Acima da capacidade.</div>' : ""}</button></li>`;
  }).join("") || '<li class="empty">Nenhuma barraca na aba App Barracas.</li>';
  $("bNoT").hidden = !sem.length; $("bNo").parentElement.hidden = !sem.length;
  const ord = sem.slice().sort((a,b) => (a.unidade || "").localeCompare(b.unidade || "", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
  $("bNo").innerHTML = ord.map(p => `<li><span>${esc(tc(p.nome))}</span><small>${esc(p.unidade || p.categoria)}</small></li>`).join("");
}
function drawOcc(){
  $("bOcc").innerHTML = bOcc.length ? bOcc.map((n,i) => `<div><span>${esc(tc(n))}</span><small>${esc(pessoa(n).unidade)}</small><button type="button" data-i="${i}" aria-label="Tirar ${esc(tc(n))}">×</button></div>`).join("") : '<small class="muted">Ninguém nesta barraca.</small>';
  const outros = bPeople.filter(p => !bOcc.includes(p.nome));
  const livres = outros.filter(p => !ondeEsta(p.nome)), ocupados = outros.filter(p => ondeEsta(p.nome) && ondeEsta(p.nome).row !== bSel.row);
  const opt = p => `<option value="${esc(p.nome)}">${esc(tc(p.nome))}${p.unidade ? " · " + esc(p.unidade) : ""}</option>`;
  const optO = p => `<option value="${esc(p.nome)}">${esc(tc(p.nome))} (está na ${esc(tentName(ondeEsta(p.nome)))})</option>`;
  $("bAdd").innerHTML = '<option value="">+ Adicionar pessoa…</option>' + (livres.length ? `<optgroup label="Sem barraca">${livres.map(opt).join("")}</optgroup>` : "") + (ocupados.length ? `<optgroup label="Trocar de barraca">${ocupados.map(optO).join("")}</optgroup>` : "");
  const c = bSel.cap; $("bCap").textContent = `${bOcc.length} de ${c} ${c === 1 ? "lugar" : "lugares"}` + (bOcc.length > c ? " · acima da capacidade" : "");
}
function drawFalta(){ $("bFaltaF").hidden = (document.querySelector("input[name=bst]:checked") || {}).value !== "Pendência"; }
function openBarr(x){
  bSel = x; bOcc = x.ocupantes.slice();
  $("bName").textContent = tentName(x); $("bSub").textContent = x.obs || (x.uso === "Reservada" ? "Reservada" : "Toque no × para tirar alguém.");
  document.querySelectorAll("input[name=bst]").forEach(i => i.checked = i.value === x.situacao);
  $("bFalta").value = x.falta || ""; drawFalta(); drawOcc();
  $("bSheetBg").hidden = false; document.body.style.overflow = "hidden";
}
function closeBarr(){ $("bSheetBg").hidden = true; document.body.style.overflow = ""; }
$("bList").addEventListener("click", e => { const b = e.target.closest("button[data-row]"); if (b) openBarr(barr.find(x => x.row == b.dataset.row)); });
$("bOcc").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (!b) return; bOcc.splice(+b.dataset.i, 1); drawOcc(); });
$("bAdd").addEventListener("change", e => { const n = e.target.value; if (n && !bOcc.includes(n)) bOcc.push(n); drawOcc(); });
document.querySelectorAll("input[name=bst]").forEach(i => i.addEventListener("change", drawFalta));
$("bClose").addEventListener("click", closeBarr);
$("bSheetBg").addEventListener("click", e => { if (e.target === $("bSheetBg")) closeBarr(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("bSheetBg").hidden) closeBarr(); if (e.key === "Escape" && !$("mSheetBg").hidden) closeEdit(); });
$("bForm").addEventListener("submit", async e => {
  e.preventDefault();
  const st = (document.querySelector("input[name=bst]:checked") || {}).value || "Completa";
  const nomeB = tentName(bSel), dados = { row: bSel.row, ocupantes: bOcc.slice(), situacao: st, falta: $("bFalta").value.trim() };
  closeBarr(); toast(`Salvando ${nomeB}…`);
  try {
    const j = await api("barraca", dados, true); cacheGravar("barracas", j);
    barr = j.barracas || barr; bPeople = j.pessoas || bPeople; renderBarr(); toast(`${nomeB} salva.`);
  } catch (err) { toast(err.code === "fila" ? err.message : `Não salvou ${nomeB}: ${err.message}`, err.code !== "fila"); }
});

/* ---------- CRACHÁS ---------- */
// cópia local (IndexedDB) para usar sem internet
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open("luminar", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { get: k => tx("readonly", s => s.get(k)).catch(() => null), set: (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => null) };
})();
const loadScript = src => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Não foi possível carregar " + src)); document.head.appendChild(s); });
const iniciais = n => { const p = String(n || "").split(/\s+/).filter(w => w && !LOW.includes(w.toLowerCase())); return ((p[0] || "")[0] || "") + ((p.length > 1 ? p[p.length-1] : "")[0] || ""); };
const brDate = iso => iso ? iso.slice(8,10) + "/" + iso.slice(5,7) + "/" + iso.slice(0,4) : "";
let membros = [], kF = "all", credIdx = -1, credList = [], offline = {}, mSel = null, mFoto = null, mFotoDel = false, mQRimg = null;

async function loadOffline(){ const o = await idb.get("cred"); offline = {}; if (o && o.membros) o.membros.forEach(m => offline[m.id || m.row] = m); return o; }
async function saveOne(m){ const o = (await idb.get("cred")) || { membros: [], ts: null }; const i = o.membros.findIndex(x => x.row === m.row); if (i >= 0) o.membros[i] = m; else o.membros.push(m); await idb.set("cred", o); offline[m.id || m.row] = m; }
function drawSaved(o){ $("kSaved").textContent = o && o.ts ? `${o.membros.length} crachás salvos no celular em ${new Date(o.ts).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}. Funciona sem internet.` : "Para abrir os crachás sem internet no Campori."; }
async function loadCrachas(){
  const o = await loadOffline(); drawSaved(o);
  try { const j = await api("membros"); membros = j.membros || []; }
  catch (err) { if (o && o.membros && o.membros.length) { membros = o.membros.map(m => Object.assign({}, m, { temFoto: !!m.foto, temQR: !!(m.qrTexto || m.qrImg) })); toast("Sem internet: mostrando os crachás salvos no celular."); } else throw err; }
  renderCrachas();
}
const falta = m => !m.temFoto || !m.temQR || !m.nascimento;
function renderCrachas(){
  const n = membros.length;
  $("kFoto").textContent = `${membros.filter(m => m.temFoto).length}/${n}`;
  $("kQR").textContent = `${membros.filter(m => m.temQR).length}/${n}`;
  $("kNasc").textContent = `${membros.filter(m => m.nascimento).length}/${n}`;
  const q = $("kQ").value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  credList = membros.filter(m => (kF === "all" || (kF === "falta" ? falta(m) : m.categoria === kF)) && (!q || (m.nome + " " + m.cracha + " " + m.id).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)));
  $("kList").innerHTML = credList.map((m, i) => { const off = offline[m.id || m.row];
    return `<li><button type="button" data-i="${i}"><span class="av">${off && off.foto ? `<img src="${off.foto}" alt="">` : esc(iniciais(m.nome).toUpperCase())}</span><span><span class="pn">${esc(m.cracha || m.nome)}</span><span class="pc">${esc(m.cargo || m.categoria)}${m.unidade ? " · " + esc(m.unidade) : ""}</span></span><span class="flags">${!m.temFoto ? "<i>sem foto</i>" : ""}${!m.temQR ? "<i>sem QR</i>" : ""}${m.temFoto && m.temQR ? '<i class="ok">pronto</i>' : ""}</span></button></li>`; }).join("") || '<li class="empty">Ninguém com esse filtro.</li>';
}
document.querySelectorAll("[data-kf]").forEach(b => b.addEventListener("click", () => { kF = b.dataset.kf; document.querySelectorAll("[data-kf]").forEach(x => x.setAttribute("aria-pressed", x === b)); renderCrachas(); }));
$("kQ").addEventListener("input", renderCrachas);
$("kList").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) openCred(+b.dataset.i); });
$("kSave").addEventListener("click", async () => {
  const b = $("kSave"); b.disabled = true; b.textContent = "Baixando crachás…";
  try { const j = await api("credenciais"); const o = { ts: Date.now(), membros: j.membros || [] }; await idb.set("cred", o); await loadOffline(); drawSaved(o); renderCrachas(); toast(`${o.membros.length} crachás salvos no celular.`); }
  catch (err) { toast(err.message, true); } finally { b.disabled = false; b.textContent = "Atualizar crachás salvos"; }
});

// credencial em tela cheia
async function qrSvg(text){ await loadScript("vendor/qrcode.js"); qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"]; const q = qrcode(0, "M"); q.addData(text, "Byte"); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
async function drawCred(m, isOff){
  $("credPh").innerHTML = m.foto ? `<img src="${m.foto}" alt="Foto de ${esc(m.nome)}">` : esc(iniciais(m.nome).toUpperCase());
  $("credN").textContent = m.nome; $("credC").textContent = m.cargo || m.categoria || "Membro";
  $("credD").textContent = brDate(m.nascimento) || "—"; $("credU").textContent = m.unidade || "—"; $("credI").textContent = m.id || "—";
  const Q = $("credQ");
  if (m.qrTexto) { Q.className = "cred-qr"; try { Q.innerHTML = await qrSvg(m.qrTexto); } catch (err) { Q.className = "cred-qr none"; Q.textContent = "Não foi possível desenhar o QR Code."; } }
  else if (m.qrImg) { Q.className = "cred-qr"; Q.innerHTML = `<img src="${m.qrImg}" alt="QR Code">`; }
  else if (m.temQR && !isOff) { Q.className = "cred-qr none"; Q.textContent = "Carregando QR Code…"; }
  else { Q.className = "cred-qr none"; Q.textContent = "QR Code ainda não cadastrado. Toque em Editar dados para enviar."; }
  Q.classList.toggle("tap", !!(m.qrTexto || m.qrImg)); credAtual = m;
  $("credTip").hidden = !(m.qrTexto || m.qrImg);
  $("credOff").hidden = !isOff;
}
async function openCred(i){
  credIdx = i; const base = credList[i]; if (!base) return;
  $("credCt").textContent = `${i + 1} de ${credList.length}`;
  $("credPrev").disabled = i === 0; $("credNext").disabled = i === credList.length - 1;
  const off = offline[base.id || base.row];
  mSel = Object.assign({}, base, off || {});
  $("credBg").hidden = false; document.body.style.overflow = "hidden"; $("credBg").scrollTop = 0;
  await drawCred(Object.assign({}, base, off || {}, { temQR: base.temQR }), false);
  try { const j = await api("membro", { row: base.row }); if (credIdx !== i) return; await drawCred(j.membro, false); if (off) saveOne(j.membro); mSel = j.membro; }
  catch (err) { if (credIdx !== i) return; if (off) { await drawCred(off, true); mSel = off; } else if (err.code !== "pin") toast(err.message, true); }
}
let credAtual = null, wakeLock = null;
async function openQRF(){
  const m = credAtual; if (!m || !(m.qrTexto || m.qrImg)) return;
  $("qrfQ").innerHTML = m.qrTexto ? await qrSvg(m.qrTexto) : `<img src="${m.qrImg}" alt="QR Code">`;
  $("qrfN").textContent = m.nome; $("qrfC").textContent = [m.cargo || m.categoria, m.id].filter(Boolean).join(" · ");
  $("qrf").hidden = false;
  try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
}
function closeQRF(){ $("qrf").hidden = true; try { wakeLock && wakeLock.release(); } catch (e) {} wakeLock = null; }
$("credQ").addEventListener("click", openQRF);
$("credQ").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openQRF(); } });
$("qrf").addEventListener("click", closeQRF);
function closeCred(){ $("credBg").hidden = true; credIdx = -1; document.body.style.overflow = ""; }
$("credX").addEventListener("click", closeCred); $("credClose").addEventListener("click", closeCred);
$("credPrev").addEventListener("click", () => credIdx > 0 && openCred(credIdx - 1));
$("credNext").addEventListener("click", () => credIdx < credList.length - 1 && openCred(credIdx + 1));
{ let sx = null; const c = $("cred");
  c.addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
  c.addEventListener("touchend", e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) $(dx < 0 ? "credNext" : "credPrev").click(); }, { passive: true }); }
document.addEventListener("keydown", e => { if (!$("qrf").hidden) { if (e.key === "Escape") closeQRF(); return; } if ($("credBg").hidden || !$("mSheetBg").hidden) return; if (e.key === "Escape") closeCred(); if (e.key === "ArrowRight") $("credNext").click(); if (e.key === "ArrowLeft") $("credPrev").click(); });

// edição
function fileImage(file){ return new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Não consegui abrir essa imagem.")); }; im.src = u; }); }
function canvasOf(im, w, h, sx, sy, sw, sh){ const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); return c; }
function drawMPh(src, nome){ $("mPh").innerHTML = src ? `<img src="${src}" alt="">` : esc(iniciais(nome).toUpperCase()); }
function openEdit(m){
  mSel = m; mFoto = null; mFotoDel = false; mQRimg = null;
  $("mTitle").textContent = m ? (m.cracha || m.nome) : "Membro novo"; $("mSub").textContent = m ? `${m.id} · ${m.nome}` : "Será adicionado no fim da aba App Membros.";
  $("mNomeF").hidden = !!m; $("mNome").value = "";
  drawMPh(m && m.foto, m ? m.nome : "?"); $("mFotoDel").hidden = !(m && (m.foto || m.temFoto));
  $("mQRt").value = (m && m.qrTexto) || ""; const st = $("mQRst"); st.className = "qrst"; st.textContent = m && (m.qrTexto || m.qrImg || m.temQR) ? "QR Code já cadastrado. Envie outro para trocar." : "Nenhum QR Code ainda.";
  $("mCr").value = (m && m.cracha) || ""; $("mNasc").value = (m && m.nascimento) || ""; $("mCargo").value = (m && m.cargo) || "";
  $("mCat").value = (m && m.categoria) || "Desbravador"; $("mUn").value = (m && m.unidade) || "";
  $("mFoto").value = ""; $("mQRf").value = "";
  $("mSheetBg").hidden = false; document.body.style.overflow = "hidden";
}
function closeEdit(){ $("mSheetBg").hidden = true; if ($("credBg").hidden) document.body.style.overflow = ""; }
$("credEdit").addEventListener("click", () => mSel && openEdit(mSel));
$("kAdd").addEventListener("click", () => openEdit(null));
$("mClose").addEventListener("click", closeEdit);
$("mSheetBg").addEventListener("click", e => { if (e.target === $("mSheetBg")) closeEdit(); });
$("mFoto").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const im = await fileImage(f); const s = Math.min(im.naturalWidth, im.naturalHeight); const c = canvasOf(im, 360, 360, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s);
    mFoto = c.toDataURL("image/jpeg", 0.82); mFotoDel = false; drawMPh(mFoto); $("mFotoDel").hidden = false; }
  catch (err) { toast(err.message, true); }
});
$("mFotoDel").addEventListener("click", () => { mFoto = null; mFotoDel = true; drawMPh(null, mSel ? mSel.nome : "?"); $("mFotoDel").hidden = true; });
$("mQRf").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return; const st = $("mQRst"); st.className = "qrst"; st.textContent = "Lendo o QR Code…";
  try {
    const im = await fileImage(f); const k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight));
    const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    const c = canvasOf(im, w, h, 0, 0, im.naturalWidth, im.naturalHeight);
    mQRimg = c.toDataURL("image/jpeg", 0.9);
    await loadScript("vendor/jsqr.js");
    const r = jsQR(c.getContext("2d").getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" });
    if (r && r.data) { $("mQRt").value = r.data; st.className = "qrst ok"; st.textContent = "QR Code lido com sucesso. Ele será redesenhado nítido no crachá."; }
    else { st.className = "qrst no"; st.textContent = "Não consegui ler o código nessa imagem. Vou guardar a imagem assim mesmo; se puder, envie um print mais nítido."; }
  } catch (err) { st.className = "qrst no"; st.textContent = err.message; }
});
$("mForm").addEventListener("submit", async e => {
  e.preventDefault();
  const novo = !mSel;
  if (novo && !$("mNome").value.trim()) { toast("Digite o nome completo.", true); return; }
  const data = { cracha: $("mCr").value.trim(), nascimento: $("mNasc").value, cargo: $("mCargo").value.trim(), categoria: $("mCat").value, unidade: $("mUn").value, qrTexto: $("mQRt").value.trim() };
  if (novo) data.nome = $("mNome").value.trim(); else data.row = mSel.row;
  if (mFoto) data.foto = mFoto; else if (mFotoDel) data.removerFoto = true;
  if (mQRimg) data.qrImg = mQRimg;
  if (!mQRimg && !data.qrTexto && mSel && (mSel.qrTexto || mSel.temQR) && !mSel.qrImg) delete data.qrTexto; // não apaga um QR salvo só como imagem
  const b = $("mGo"); b.disabled = true; b.textContent = "Salvando…";
  try {
    const j = await api("salvarMembro", data, true); const m = j.membro;
    if (novo) { m.foto = m.foto || ""; m.qrImg = m.qrImg || ""; }
    else if ((m.foto == null && (!mSel || mSel.foto === undefined)) || (m.qrImg == null && (!mSel || mSel.qrImg === undefined))) Object.assign(m, (await api("membro", { row: m.row })).membro);
    else { if (m.foto == null) m.foto = mSel.foto; if (m.qrImg == null) m.qrImg = mSel.qrImg; }
    closeEdit(); toast(`${m.cracha || m.nome}: dados salvos.`);
    if (offline[m.id || m.row] || (await idb.get("cred"))) await saveOne(m);
    const i = membros.findIndex(x => x.row === m.row); const pub = Object.assign({}, m, { temFoto: !!m.foto, temQR: !!(m.qrTexto || m.qrImg) });
    if (i >= 0) membros[i] = pub; else membros.push(pub);
    renderCrachas();
    if (!$("credBg").hidden && !novo) { mSel = m; await drawCred(m, false); }
  } catch (err) { toast(err.message, true); }
  finally { b.disabled = false; b.textContent = "Salvar"; }
});

/* ---------- LACTEA (IA) ---------- */
// Pôr do sol em Osasco (algoritmo NOAA simplificado), em minutos do dia no horário de Brasília
function porDoSolMin(ano, mes, dia){
  const lat = -23.53, lon = -46.79, rad = Math.PI / 180;
  const N = Math.floor((Date.UTC(ano, mes - 1, dia) - Date.UTC(ano, 0, 0)) / 864e5);
  const lngH = lon / 15, t = N + ((18 - lngH) / 24), M = 0.9856 * t - 3.289;
  const L = (M + 1.916 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad) + 282.634 + 360) % 360;
  let RA = (Math.atan(0.91764 * Math.tan(L * rad)) / rad + 360) % 360;
  RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
  const sinD = 0.39782 * Math.sin(L * rad), cosD = Math.cos(Math.asin(sinD));
  const H = Math.acos((Math.cos(90.833 * rad) - sinD * Math.sin(lat * rad)) / (cosD * Math.cos(lat * rad))) / rad / 15;
  const UT = ((H + RA - 0.06571 * t - 6.622 - lngH) % 24 + 24) % 24;
  return Math.round(((UT - 3 + 24) % 24) * 60);
}
function ehSabado(){
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date()).map(x => [x.type, x.value]));
  if (p.weekday !== "Fri" && p.weekday !== "Sat") return false;
  const min = (+p.hour) * 60 + (+p.minute), sol = porDoSolMin(+p.year, +p.month, +p.day);
  return p.weekday === "Fri" ? min >= sol : min < sol;
}
const LX_SUG = ["Quem ainda não pagou nada do Campori?", "Qual é o próximo compromisso?", "Como funciona a prova P4 e como treinar?", "O que cada classe precisa recitar na P1?", "Quais os requisitos da especialidade de Nós e Amarras?", "Quais barracas têm pendência e quem está sem barraca?", "Vai fazer calor em Barretos em janeiro?"];
const LX_SUG_D = ["Qual é o próximo compromisso?", "Como está a minha unidade?", "Como funciona a prova P4 e como treinar?", "O que levar para o Campori?", "Quais os requisitos da especialidade de Nós e Amarras?", "Vai fazer calor em Barretos em janeiro?"];
let lxMsgs = []; try { lxMsgs = JSON.parse(store.get("luminar_lactea") || "[]"); } catch (e) { lxMsgs = []; }
let lxBusy = false;
function lxMd(t){
  const lines = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>").split("\n");
  let h = "", ul = false;
  lines.forEach(l => { const m = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)/);
    if (m) { if (!ul) { h += "<ul>"; ul = true; } h += `<li>${m[1]}</li>`; }
    else { if (ul) { h += "</ul>"; ul = false; } if (l.trim()) h += `<p>${l.replace(/^#+\s*/, "")}</p>`; } });
  return h + (ul ? "</ul>" : "");
}
function lxSrc(f){ if (!f || !f.length) return ""; return `<div class="lx-src"><span>Pesquisado no Google:</span>${f.map(x => /^https?:\/\//.test(x.url) ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.titulo)}</a>` : "").join("")}</div>`; }
function lxDraw(pending){
  const B = $("lxBody");
  if (!lxMsgs.length && !pending) {
    B.innerHTML = `<div class="lx-hello"><span class="lx-logo" style="margin:0 auto;width:64px;height:64px;border-radius:20px"><svg width="40" height="40" viewBox="0 0 32 32" fill="none"><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(-25 16 16)" stroke="#F5C518" stroke-width="1.8"/><ellipse cx="16" cy="16" rx="8" ry="3" transform="rotate(-25 16 16)" stroke="#c9d2ea" stroke-width="1.4" opacity=".8"/><circle cx="16" cy="16" r="3" fill="#fff"/></svg></span><b>${ehSabado() ? "Feliz Sábado! Eu sou a Lactea." : "Oi! Eu sou a Lactea."}</b><p>Conheço o clube, as planilhas do Campori e o manual das provas, e posso pesquisar no Google (com o Desbrava7 para especialidades e classes). Pergunte o que precisar.</p><div class="lx-sug">${(ehDirecao() ? LX_SUG : LX_SUG_D).map(s => `<button type="button">${esc(s)}</button>`).join("")}</div></div>`;
    return;
  }
  B.innerHTML = lxMsgs.map(m => `<div class="msg ${m.role === "user" ? "u" : "a"}${m.err ? " err" : ""}">${m.role === "user" ? esc(m.texto).replace(/\n/g, "<br>") : bbLinkar(lxMd(m.texto)) + lxSrc(m.fontes)}</div>`).join("") + (pending ? '<div class="msg a"><span class="dots" aria-label="Lactea está pensando"><i></i><i></i><i></i></span></div>' : "");
  B.scrollTop = B.scrollHeight;
}
function lxSave(){ store.set("luminar_lactea", JSON.stringify(lxMsgs.slice(-30))); }
async function lxSend(texto){
  texto = String(texto || "").trim(); if (!texto || lxBusy) return;
  lxBusy = true; $("lxGo").disabled = true; $("lxIn").value = ""; lxGrow();
  lxMsgs.push({ role: "user", texto }); lxDraw(true);
  try {
    const hist = lxMsgs.filter(m => !m.err).slice(-12).map(m => ({ role: m.role, texto: m.texto }));
    const j = await api("lactea", { mensagens: hist }, true);
    lxMsgs.push({ role: "model", texto: j.resposta, fontes: j.fontes || [] });
  } catch (err) { if (err.code !== "pin") lxMsgs.push({ role: "model", texto: err.message, err: true }); }
  finally { lxBusy = false; $("lxGo").disabled = false; lxSave(); lxDraw(false); }
}
function lxGrow(){ const t = $("lxIn"); t.style.height = "auto"; t.style.height = Math.min(120, t.scrollHeight) + "px"; }
let lxAquecido = 0;
function lxOpen(){
  // deixa o resumo das planilhas pronto no servidor enquanto a pessoa digita: a 1ª resposta sai mais rápido
  if (Date.now() - lxAquecido > 15 * 60000) { lxAquecido = Date.now(); api("lacteaAquecer").catch(() => {}); }
  $("lx").hidden = false; document.body.style.overflow = "hidden"; lxDraw(false); setTimeout(() => $("lxIn").focus({ preventScroll: true }), 80); }
function lxClose(){ $("lx").hidden = true; document.body.style.overflow = ""; }
$("lxFab").addEventListener("click", lxOpen);
$("lxX").addEventListener("click", lxClose);
$("lxNew").addEventListener("click", () => { lxMsgs = []; lxSave(); lxDraw(false); });
$("lxBody").addEventListener("click", e => { const b = e.target.closest(".lx-sug button"); if (b) lxSend(b.textContent); });
$("lxForm").addEventListener("submit", e => { e.preventDefault(); lxSend($("lxIn").value); });
$("lxIn").addEventListener("input", lxGrow);
$("lxIn").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(hover:hover)").matches) { e.preventDefault(); lxSend($("lxIn").value); } });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("lx").hidden) lxClose(); });

/* ---------- MAPA ---------- */
const PARQUE = [-20.5094, -48.6007];
const TIPO_COR = { "Cozinha": "#d9480f", "Acampamento": "#2b8a3e", "Arena": "#b08900", "Banheiro": "#1c7ed6", "Ponto de encontro": "#7048e8", "Enfermaria": "#e03131", "Provas": "#0c8599", "Outro": "#495057" };
const TIPO_SIG = { "Cozinha": "CZ", "Acampamento": "AC", "Arena": "AR", "Banheiro": "WC", "Ponto de encontro": "PE", "Enfermaria": "+", "Provas": "PV", "Outro": "•" };
let mapa = null, camadas = {}, grpPontos = null, grpPessoas = null, meMk = null, meCirc = null, linha = null;
let pontos = [], pessoas = [], minhaPos = null, watchId = null, alvo = null, modoAdd = false, ptEdit = null, ptNovo = null;
let pollMapa = null, ultimoEnvio = 0, posEnviada = null, membrosEu = [];
const eu = () => SES ? { id: SES.id, nome: SES.nome } : null;
const compartilhando = () => store.get("luminar_share") === "1";
function distM(a, b){ const R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function rumo(a, b){ const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r), x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r); return (Math.atan2(y, x) / r + 360) % 360; }
const DIRS = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
const fmtD = m => m < 1000 ? Math.round(m / 5) * 5 + " m" : (m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " km";
const ha = s => s < 60 ? "agora" : s < 3600 ? `há ${Math.floor(s / 60)} min` : "há mais de 1 h";
function posTopo(){ const h = document.querySelector(".top"); if (h) document.documentElement.style.setProperty("--map-top", h.getBoundingClientRect().bottom + "px"); }
async function garantirMapa(){
  if (mapa) { setTimeout(() => mapa.invalidateSize(), 50); return; }
  if (!document.querySelector('link[href="vendor/leaflet/leaflet.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "vendor/leaflet/leaflet.css"; document.head.appendChild(l); }
  await loadScript("vendor/leaflet/leaflet.js");
  try { await loadScript("vendor/leaflet-rotate/leaflet-rotate.js"); } catch (e) {}
  posTopo();
  mapa = L.map("map", { zoomControl: false, attributionControl: true, rotate: true, rotateControl: false, touchRotate: false, shiftKeyRotate: false, pitchDrag: false, pitchMaxDistance: 2 }).setView(PARQUE, 16);
  mapa.on("dragstart", () => { if (navegando) { navSeguir = false; $("nvCentro").hidden = false; } });
  const mc = mapa.getContainer();
  mc.addEventListener("touchstart", e => { toques = e.touches.length; }, { passive: true });
  ["touchend", "touchcancel"].forEach(ev => mc.addEventListener(ev, e => { toques = e.touches.length; if (!toques) navGlide = performance.now() + 600; }, { passive: true }));
  camadas.sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 20, maxNativeZoom: 19, attribution: "© Esri" });
  camadas.rua = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 20, maxNativeZoom: 19, attribution: "© OpenStreetMap" });
  camadas.sat.addTo(mapa); ajustarZoomOffline();
  if (mapa.attributionControl) mapa.attributionControl.setPrefix(false);
  grpPontos = L.layerGroup().addTo(mapa); grpPessoas = L.layerGroup().addTo(mapa);
  mapa.on("click", e => { if (!modoAdd) return; abrirPonto(null, [e.latlng.lat, e.latlng.lng]); setModoAdd(false); });
  setTimeout(() => mapa.invalidateSize(), 100);
}
document.querySelectorAll("[data-camada]").forEach(b => b.addEventListener("click", () => {
  if (!mapa) return; Object.values(camadas).forEach(c => mapa.removeLayer(c)); camadas[b.dataset.camada].addTo(mapa);
  document.querySelectorAll("[data-camada]").forEach(x => x.setAttribute("aria-pressed", x === b));
}));
function iconePonto(t){ const c = TIPO_COR[t] || TIPO_COR.Outro; return L.divIcon({ className: "", html: `<div class="mk" style="background:${c}"><i>${esc(TIPO_SIG[t] || "•")}</i></div>`, iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -32] }); }
function iconePessoa(p){ const old = Date.now() - p.t > 3 * 60 * 1000; return L.divIcon({ className: "", html: `<div class="mkp${old ? " old" : ""}">${esc(iniciais(p.nome).toUpperCase())}</div>`, iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -18] }); }
function popupPonto(p){
  const d = minhaPos ? ` · ${fmtD(distM(minhaPos, [p.lat, p.lng]))} de você` : "";
  return `<div class="pp"><b>${esc(p.nome)}</b><small>${esc(p.tipo)}${d}${p.obs ? "<br>" + esc(p.obs) : ""}</small><div class="acts"><button type="button" class="go" data-ir-ponto="${p.row}">Ir até aqui</button>${ehDirecao() ? `<button type="button" data-edit-ponto="${p.row}">Editar</button>` : ""}</div></div>`;
}
function popupPessoa(p){
  const d = minhaPos ? ` · ${fmtD(distM(minhaPos, [p.lat, p.lng]))} de você` : "";
  return `<div class="pp"><b>${esc(tc(p.nome))}</b><small>Atualizado ${ha(Math.round((Date.now() - p.t) / 1000))}${d}</small><div class="acts"><button type="button" class="go" data-ir-pessoa="${esc(p.id)}">Ir até a pessoa</button></div></div>`;
}
let assDesenho = "";
function desenhar(){
  if (!mapa) return;
  const meu0 = (eu() || {}).id, ass = JSON.stringify([pontos, pessoas.filter(p => p.id !== meu0).map(p => [p.id, p.lat, p.lng, Date.now() - p.t > 3 * 60 * 1000, Date.now() - p.t < 10 * 60 * 1000])]);
  if (ass === assDesenho) { atualizarNav(); if (!$("pplSheetBg").hidden) desenharPessoas(); return; }
  assDesenho = ass;
  grpPontos.clearLayers(); grpPessoas.clearLayers();
  pontos.forEach(p => L.marker([p.lat, p.lng], { icon: iconePonto(p.tipo), title: p.nome, keyboard: true }).bindPopup(() => popupPonto(p)).addTo(grpPontos));
  const meu = (eu() || {}).id;
  const vivos = pessoas.filter(p => Date.now() - p.t < 10 * 60 * 1000 && p.id !== meu);
  vivos.forEach(p => L.marker([p.lat, p.lng], { icon: iconePessoa(p), title: p.nome, keyboard: true, zIndexOffset: 500 }).bindPopup(() => popupPessoa(p)).addTo(grpPessoas));
  $("mpCnt").hidden = !vivos.length; $("mpCnt").textContent = vivos.length;
  atualizarNav();
  if (!$("pplSheetBg").hidden) desenharPessoas();
}
document.addEventListener("click", e => {
  const a = e.target.closest("[data-ir-ponto]"), b = e.target.closest("[data-edit-ponto]"), c = e.target.closest("[data-ir-pessoa]");
  if (a) { seguir({ tipo: "ponto", id: +a.dataset.irPonto }); mapa && mapa.closePopup(); }
  if (b) { const p = pontos.find(x => x.row === +b.dataset.editPonto); mapa && mapa.closePopup(); if (p) abrirPonto(p); }
  if (c) { seguir({ tipo: "pessoa", id: c.dataset.irPessoa }); mapa && mapa.closePopup(); fecharPessoas(); }
});
async function loadMapa(){
  await garantirMapa();
  const j = await api("mapa");
  pontos = j.pontos || []; pessoas = (j.pessoas || []).map(p => Object.assign({}, p, { t: p.t || Date.now() - (p.idade || 0) * 1000 }));
  desenhar(); iniciarGPS();
  if (alvoPendente && (pontos.length || alvoPendente.tipo === "coord")) { const a = alvoPendente; alvoPendente = null; seguir(a); }
  if (!modoCache) agendarPoll();
}
function agendarPoll(){
  clearInterval(pollMapa);
  pollMapa = setInterval(async () => {
    if (view !== "mapa" || document.hidden) return;
    try { const j = await api("mapa"); pontos = j.pontos || []; pessoas = j.pessoas || []; desenhar(); } catch (e) {}
  }, 15000);
}
function iniciarGPS(){
  if (watchId !== null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(onPos, err => { if (err.code === 1) toast("Permita o acesso à localização para ver onde você está no mapa.", true); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
function pararGPS(){ if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; } }
function onPos(pos){
  const ant = minhaPos;
  minhaPos = [pos.coords.latitude, pos.coords.longitude]; window.__posGPS = minhaPos;
  if (pos.coords.heading != null && !isNaN(pos.coords.heading) && (pos.coords.speed || 0) > 0.6) rumoGPS = pos.coords.heading;
  else if (ant && distM(ant, minhaPos) > 4) rumoGPS = rumo(ant, minhaPos);
  const acc = pos.coords.accuracy || 0;
  if (mapa) {
    if (!meMk) { meMk = L.marker(minhaPos, { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000, interactive: false }).addTo(mapa); meCirc = L.circle(minhaPos, { radius: acc, color: "#1c7ed6", weight: 1, fillOpacity: .1, interactive: false }).addTo(mapa); }
    else meCirc.setRadius(acc);
  }
  atualizarNav();
  novoFix();
  enviarLoc(false, acc);
}
async function enviarLoc(forcar, acc){
  const me = eu(); if (!compartilhando() || !me || !minhaPos) return;
  const moveu = !posEnviada || distM(posEnviada, minhaPos) > 15;
  if (!forcar && !moveu && Date.now() - ultimoEnvio < 45000) return;
  if (!forcar && Date.now() - ultimoEnvio < 15000) return;
  ultimoEnvio = Date.now(); posEnviada = minhaPos.slice();
  try { const j = await api("loc", { id: me.id, nome: me.nome, lat: minhaPos[0], lng: minhaPos[1], acc: Math.round(acc || 0) }, true); pessoas = j.pessoas || pessoas; desenhar(); $("pplShareSt").textContent = "Ligado · enviado " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch (e) {}
}
setInterval(() => { if (compartilhando() && !document.hidden && minhaPos) enviarLoc(false, 0); }, 20000);
$("mpMe").addEventListener("click", () => { iniciarGPS(); if (minhaPos && mapa) mapa.setView(minhaPos, Math.max(mapa.getZoom(), 18)); else toast("Procurando a sua localização…"); });
$("mpFit").addEventListener("click", () => { if (!mapa) return; const pts = pontos.map(p => [p.lat, p.lng]); if (pts.length > 1) mapa.fitBounds(pts, { padding: [40, 40] }); else mapa.setView(PARQUE, 16); });
function setModoAdd(on){ modoAdd = on; $("mpAdd").setAttribute("aria-pressed", on); $("mpHint").hidden = !on; if (mapa) mapa.getContainer().style.cursor = on ? "crosshair" : ""; }
$("mpAdd").addEventListener("click", () => setModoAdd(!modoAdd));

// seguir até um ponto ou pessoa
function alvoPos(){
  if (!alvo) return null;
  if (alvo.tipo === "coord") return { nome: alvo.nome, pos: alvo.pos };
  if (alvo.tipo === "ponto") { const p = pontos.find(x => x.row === alvo.id); return p ? { nome: p.nome, pos: [p.lat, p.lng] } : null; }
  const p = pessoas.find(x => x.id === alvo.id); return p ? { nome: tc(p.nome), pos: [p.lat, p.lng], t: p.t } : null;
}
// rota a pé dentro do app (OpenStreetMap / FOSSGIS); sem rota, cai para a linha reta
let rota = null, rotaBusca = 0, rotaAjustada = false;
const ROTA_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";
const MOD = { left: "vire à esquerda", right: "vire à direita", "slight left": "siga levemente à esquerda", "slight right": "siga levemente à direita", "sharp left": "vire bem à esquerda", "sharp right": "vire bem à direita", straight: "siga em frente", uturn: "faça o retorno" };
function instrucao(st){
  if (!st) return "";
  if (st.tipo === "arrive") return "você chega ao destino";
  if (st.tipo === "roundabout" || st.tipo === "rotary") return "entre na rotatória" + (st.nome ? " para a " + st.nome : "");
  const m = MOD[st.mod] || "siga em frente";
  return m + (st.nome ? (/frente/.test(m) ? " pela " : " na ") + st.nome : "");
}
function pertoIdx(c){ let k = 0, best = Infinity; for (let i = 0; i < c.length; i++) { const d = distM(minhaPos, c[i]); if (d < best) { best = d; k = i; } } return { k, d: best }; }
async function buscarRota(t){
  if (!minhaPos || !navigator.onLine || Date.now() - rotaBusca < 8000) return;
  rotaBusca = Date.now();
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
  try {
    const u = `${ROTA_URL}${minhaPos[1]},${minhaPos[0]};${t.pos[1]},${t.pos[0]}?overview=full&geometries=geojson&steps=true`;
    const j = await (await fetch(u, { signal: ctl.signal })).json();
    const r = j.routes && j.routes[0]; if (!r || j.code !== "Ok") throw new Error("sem rota");
    const c = r.geometry.coordinates.map(x => [x[1], x[0]]);
    const ix = p => { let k = 0, best = Infinity; c.forEach((q, i) => { const d = distM(p, q); if (d < best) { best = d; k = i; } }); return k; };
    const steps = r.legs[0].steps.filter(x => x.maneuver.type !== "depart").map(x => ({ tipo: x.maneuver.type, mod: x.maneuver.modifier, nome: x.name, idx: ix([x.maneuver.location[1], x.maneuver.location[0]]) }));
    rota = { c, steps, dest: t.pos.slice(), alvo: alvo && (alvo.tipo + alvo.id) }; rotaTrimPos = null;
    if (mapa && !rotaAjustada && !navegando) { rotaAjustada = true; mapa.fitBounds(c.concat([minhaPos, t.pos]), { padding: [60, 60], maxZoom: 18 }); }
    atualizarNav();
  } catch (e) { /* sem internet ou sem caminho: fica a linha reta */ }
  finally { clearTimeout(to); }
}
// trecho do caminho onde a pessoa está agora (projeção no segmento mais próximo)
let rotaRumo = null;
function noCaminho(c, P){
  const minhaPos = P || window.__posGPS;
  const la0 = minhaPos[0] * Math.PI / 180, kx = 111320 * Math.cos(la0), ky = 110540;
  let best = { i: 0, pt: c[0], d: Infinity };
  for (let i = 0; i < c.length - 1; i++) {
    const ax = (c[i][1] - minhaPos[1]) * kx, ay = (c[i][0] - minhaPos[0]) * ky, bx = (c[i + 1][1] - minhaPos[1]) * kx, by = (c[i + 1][0] - minhaPos[0]) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py);
    if (d < best.d - 0.5) best = { i, d, pt: [minhaPos[0] + py / ky, minhaPos[1] + px / kx] };
  }
  if (c.length < 2) best = { i: 0, d: 0, pt: c[0] };
  return best;
}
let rotaCasa = null, rotaLin = null, rotaFim = null, rotaTrimPos = null;
function tirarRotaLinhas(){ [rotaCasa, rotaLin, rotaFim].forEach(l => l && mapa && mapa.removeLayer(l)); rotaCasa = rotaLin = rotaFim = null; rotaTrimPos = null; }
function limparRota(){ tirarRotaLinhas(); if (linha && mapa) { mapa.removeLayer(linha); linha = null; } }
function linhaRota(pts){
  const w = navegando ? [12, 7] : [9, 5];
  if (!rotaCasa) {
    rotaCasa = L.polyline(pts, { color: "#0B1638", weight: w[0], opacity: .55, lineCap: "round", lineJoin: "round", interactive: false }).addTo(mapa);
    rotaLin = L.polyline(pts, { color: "#F5C518", weight: w[1], lineCap: "round", lineJoin: "round", interactive: false }).addTo(mapa);
  } else {
    rotaCasa.setLatLngs(pts); rotaLin.setLatLngs(pts);
    if (rotaCasa.options.weight !== w[0]) { rotaCasa.setStyle({ weight: w[0] }); rotaLin.setStyle({ weight: w[1] }); }
  }
}
function seguir(a){
  alvo = a; rota = null; rotaAjustada = false; rotaBusca = 0; iniciarGPS(); atualizarNav();
  const t = alvoPos(); if (t && mapa) { const pts = minhaPos ? [minhaPos, t.pos] : [t.pos]; if (pts.length > 1) mapa.fitBounds(pts, { padding: [70, 70], maxZoom: 18 }); else mapa.setView(t.pos, 18); }
}
let sosMk = null;
function marcaCoord(){
  if (!mapa) return;
  const c = alvo && alvo.tipo === "coord" ? alvo.pos : null;
  if (!c) { if (sosMk) { mapa.removeLayer(sosMk); sosMk = null; } return; }
  if (!sosMk) sosMk = L.marker(c, { icon: L.divIcon({ className: "", html: '<div class="mk" style="background:#b3261e"><i>SOS</i></div>', iconSize: [34, 34], iconAnchor: [17, 34] }), zIndexOffset: 1500, interactive: false }).addTo(mapa);
  else sosMk.setLatLng(c);
}
function atualizarNav(){
  marcaCoord();
  const t = alvoPos();
  if (!alvo) { limparRota(); $("mpNav").hidden = true; rota = null; return; }
  if (!t) { limparRota(); $("mpNav").hidden = false; $("mpNavN").textContent = alvo.tipo === "pessoa" ? "A pessoa parou de compartilhar" : "Ponto removido"; $("mpNavD").textContent = "Toque em × para fechar"; $("mpNavR").textContent = ""; return; }
  $("mpNav").hidden = false; $("mpNavN").textContent = t.nome;
  if (!minhaPos) { limparRota(); $("mpNavD").textContent = "Procurando a sua localização…"; $("mpNavR").textContent = ""; return; }
  const reta = distM(minhaPos, t.pos);
  if (reta < 15) { limparRota(); $("mpNavD").textContent = "Você chegou!"; $("mpNavR").textContent = ""; $("mpArw").style.transform = "rotate(0deg)"; navInfo = { chegou: true, nome: t.nome }; if (navegando) navDesenhar(); return; }
  const visto = t.t ? ` · posição ${ha(Math.round((Date.now() - t.t) / 1000))}` : "";
  // rota velha? (o destino andou, eu saí do caminho ou mudou o alvo)
  if (rota && (rota.alvo !== alvo.tipo + alvo.id || distM(rota.dest, t.pos) > 25 || noCaminho(rota.c).d > 35)) { if (Date.now() - rotaBusca > 8000) rota = null; }
  if (!rota) buscarRota(t);
  if (rota && mapa) {
    const c = rota.c, sg = noCaminho(c), k = sg.i + 1, base = navegando && posVis ? posVis : (sg.d < 25 ? sg.pt : minhaPos), inicio = (sg.d < 25 || navegando ? [base] : [minhaPos, sg.pt]).concat(c.slice(k));
    let falta = distM(minhaPos, sg.pt) + distM(sg.pt, c[k]); for (let i = k; i < c.length - 1; i++) falta += distM(c[i], c[i + 1]);
    falta += distM(c[c.length - 1], t.pos);
    const prox = rota.steps.find(x => x.idx >= k) || rota.steps[rota.steps.length - 1];
    let ate = distM(minhaPos, sg.pt) + distM(sg.pt, c[k]); for (let i = k; i < Math.min(prox ? prox.idx : k, c.length - 1); i++) ate += distM(c[i], c[i + 1]);
    const r = rumo(sg.pt, c[k]);
    rotaRumo = r;
    $("mpArw").style.transform = `rotate(${r}deg)`;
    $("mpNavD").textContent = prox ? (ate < 20 ? instrucao(prox).replace(/^./, x => x.toUpperCase()) : `Em ${fmtD(ate)}, ${instrucao(prox)}`) : "Siga a linha amarela";
    $("mpNavR").textContent = `${fmtD(falta)} · ${Math.max(1, Math.round(falta / 75))} min a pé${visto}`;
    navInfo = { prox, ate, falta, k, nome: t.nome };
    if (linha) { mapa.removeLayer(linha); linha = null; }
    if (!navegando || !rotaCasa) linhaRota(inicio);
    else if (rotaCasa.options.weight !== 12) linhaRota(inicio);
    if (distM(c[c.length - 1], t.pos) > 8) { const fp = [c[c.length - 1], t.pos]; if (rotaFim) rotaFim.setLatLngs(fp); else rotaFim = L.polyline(fp, { color: "#F5C518", weight: 4, dashArray: "6 8", interactive: false }).addTo(mapa); }
    else if (rotaFim) { mapa.removeLayer(rotaFim); rotaFim = null; }
    if (navegando) navDesenhar();
    return;
  }
  const r = rumo(minhaPos, t.pos);
  $("mpArw").style.transform = `rotate(${r}deg)`;
  $("mpNavD").textContent = `${fmtD(reta)} para o ${DIRS[Math.round(r / 45) % 8]}`;
  $("mpNavR").textContent = (navigator.onLine ? "Calculando o caminho…" : "Sem internet: seguindo em linha reta") + visto;
  if (mapa) { tirarRotaLinhas(); if (linha) linha.setLatLngs([posVis || minhaPos, t.pos]); else linha = L.polyline([posVis || minhaPos, t.pos], { color: "#F5C518", weight: 4, dashArray: "8 8", interactive: false }).addTo(mapa); }
  navInfo = { reta, rumo: r, nome: t.nome };
  if (navegando) navDesenhar();
}
$("mpNavV").addEventListener("click", () => entrarNav());
// ---------- modo navegação (parecido com o Google Maps) ----------
let navegando = false, navSeguir = true, rumoGPS = null, rumoBussola = null, navLock = null, navUltimaFala = "", navCam = 0, meNavMk = null;
let vozLigada = store.get("luminar_voz") !== "0";
const ICONES_NAV = {
  frente: '<path d="M24 42V8M12 20L24 8l12 12"/>',
  esq: '<path d="M30 42V22a6 6 0 0 0-6-6H10M18 8l-8 8 8 8"/>',
  dir: '<path d="M18 42V22a6 6 0 0 1 6-6h14M30 8l8 8-8 8"/>',
  leveEsq: '<path d="M30 42V26L14 10M14 22V10h12"/>',
  leveDir: '<path d="M18 42V26L34 10M34 22V10H22"/>',
  retorno: '<path d="M14 42V18a8 8 0 0 1 16 0v10M22 22l8 8 8-8"/>',
  chegada: '<path d="M24 44s14-13 14-24a14 14 0 0 0-28 0c0 11 14 24 14 24z"/><circle cx="24" cy="20" r="5"/>'
};
function iconeManobra(st){ if (!st) return "frente"; if (st.tipo === "arrive") return "chegada"; const m = st.mod || ""; if (m === "uturn") return "retorno"; if (m === "slight left") return "leveEsq"; if (m === "slight right") return "leveDir"; if (/left/.test(m)) return "esq"; if (/right/.test(m)) return "dir"; return "frente"; }
const svgNav = k => `<svg viewBox="0 0 48 48" fill="none" stroke="#0B1638" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${ICONES_NAV[k]}</svg>`;
const abrev = n => String(n || "").replace(/^Rua /, "R. ").replace(/^Avenida /, "Av. ").replace(/^Travessa /, "Tv. ").replace(/^Rodovia /, "Rod. ");
function acaoCurta(st){ if (!st) return "Siga em frente"; if (st.tipo === "arrive") return "Chegada"; if (st.tipo === "roundabout" || st.tipo === "rotary") return "Entre na rotatória"; return (MOD[st.mod] || "siga em frente").replace(/^./, x => x.toUpperCase()); }
function rumoAtual(){
  if (rumoBussola != null) return rumoBussola;
  if (rota && posVis && rotaRumo != null) { const sg = noCaminho(rota.c, posVis); if (sg.d < 25) { const c = rota.c, k = Math.min(sg.i + 1, c.length - 1); return distM(sg.pt, c[k]) > 3 || k === c.length - 1 ? rumo(sg.pt, c[k]) : rumo(sg.pt, c[Math.min(k + 1, c.length - 1)]); } }
  if (rumoGPS != null) return rumoGPS;
  if (rota && minhaPos && rotaRumo != null) return rotaRumo;
  const t = alvoPos(); return t && minhaPos ? rumo(minhaPos, t.pos) : 0;
}
function falar(txt){ if (!vozLigada || !("speechSynthesis" in window) || txt === navUltimaFala) return; navUltimaFala = txt; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = "pt-BR"; u.rate = 1.02; speechSynthesis.speak(u); } catch (e) {} }
function navDesenhar(){
  const i = navInfo || {};
  let ic = "frente", sm = "", big = "", fala = "";
  if (i.chegou) { ic = "chegada"; sm = "Você chegou"; big = i.nome || "Destino"; fala = `Você chegou: ${i.nome || "destino"}.`; }
  else if (i.prox) {
    ic = iconeManobra(i.prox);
    const nome = abrev(i.prox.nome);
    if (i.prox.tipo === "arrive") { sm = `Em ${fmtD(i.ate)}`; big = i.nome || "Chegada"; }
    else if (i.ate > 150 && nome) { ic = "frente"; sm = "em direção a"; big = nome; }
    else { sm = `Em ${fmtD(i.ate)}${nome ? " · " + acaoCurta(i.prox).toLowerCase() : ""}`; big = nome || acaoCurta(i.prox); }
    if (i.ate < 45) fala = i.prox.tipo === "arrive" ? `Você está chegando: ${i.nome}.` : `${acaoCurta(i.prox)}${i.prox.nome ? (/rotat/.test(acaoCurta(i.prox)) ? " para a " : " na ") + i.prox.nome : ""}.`;
  } else if (i.reta != null) { sm = `${fmtD(i.reta)} em linha reta`; big = i.nome || "Destino"; }
  $("nvIc").innerHTML = svgNav(ic); $("nvSm").textContent = sm || "–"; $("nvBig").textContent = big || "Calculando o caminho…";
  const resta = i.chegou ? 0 : (i.falta != null ? i.falta : i.reta);
  if (resta != null) {
    const min = Math.max(1, Math.round(resta / 75)), chega = new Date(Date.now() + min * 60000);
    $("nvMin").textContent = i.chegou ? "Chegou" : `${min} min`;
    $("nvKm").textContent = i.chegou ? "" : `${fmtD(resta)} · chega às ${chega.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    $("nvPara").textContent = i.nome ? `Indo para ${i.nome}` : "";
  }
  if (fala) falar(fala);
  navCamera();
}
// ---------- animação contínua (posição deslizando, mapa girando suave) ----------
let posVis = null, posDe = null, posPara = null, posT0 = 0, posDur = 1, ultFix = 0, rumoVis = null, animId = 0, ultQuadro = 0, ultMoveEnd = 0, navGlide = 0, toques = 0;
function alvoVis(){
  if (navegando && rota && minhaPos) { const sg = noCaminho(rota.c, minhaPos); if (sg.d < 25) return sg.pt; }
  return minhaPos;
}
function novoFix(){
  if (!minhaPos) return;
  const agora = performance.now(), ap = alvoVis(), intervalo = ultFix ? agora - ultFix : 1000;
  ultFix = agora;
  if (!posVis || distM(posVis, ap) > 120) { posVis = ap.slice(); posDe = ap.slice(); posPara = ap.slice(); posDur = 1; }
  else { posDe = posVis.slice(); posPara = ap.slice(); posDur = Math.min(Math.max(intervalo, 500), 2500); }
  posT0 = agora; animar();
}
function animar(){ if (!animId) animId = requestAnimationFrame(quadro); }
function quadro(ts){
  animId = 0;
  if (!mapa || !posVis) return;
  const dt = Math.min(100, ultQuadro ? ts - ultQuadro : 16); ultQuadro = ts;
  const u = Math.min(1, Math.max(0, (ts - posT0) / posDur));
  posVis = [posDe[0] + (posPara[0] - posDe[0]) * u, posDe[1] + (posPara[1] - posDe[1]) * u];
  if (meMk) meMk.setLatLng(posVis);
  if (meCirc) meCirc.setLatLng(posVis);
  if (navegando) navQuadro(dt);
  if (navegando || u < 1) animId = requestAnimationFrame(quadro); else ultQuadro = 0;
}
function navQuadro(dt){
  const h = rumoAtual();
  if (rumoVis == null) rumoVis = h;
  const diff = ((h - rumoVis) % 360 + 540) % 360 - 180;
  if (Math.abs(diff) > 1.2) { const lim = 110 * dt / 1000, st = Math.max(-lim, Math.min(lim, diff * (1 - Math.exp(-dt / 380)))); rumoVis = (rumoVis + st + 360) % 360; }
  if (!meNavMk) meNavMk = L.marker(posVis, { icon: L.divIcon({ className: "", html: '<div class="me-nav"><svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z" fill="#F5C518" stroke="#0B1638" stroke-width="1.6" stroke-linejoin="round"/></svg></div>', iconSize: [46, 46], iconAnchor: [23, 23] }), zIndexOffset: 2000, interactive: false }).addTo(mapa);
  else meNavMk.setLatLng(posVis);
  if (meMk && meMk.options.opacity !== 0) meMk.setOpacity(0);
  if (meCirc && meCirc.options.opacity !== 0) meCirc.setStyle({ opacity: 0, fillOpacity: 0 });
  // linha amarela começa exatamente na seta
  if (rota && rotaCasa && (!rotaTrimPos || distM(rotaTrimPos, posVis) > 0.3)) {
    rotaTrimPos = posVis.slice();
    const sg = noCaminho(rota.c, posVis); linhaRota([posVis].concat(rota.c.slice(sg.i + 1)));
  } else if (linha && !rota) { const t = alvoPos(); if (t) linha.setLatLngs([posVis, t.pos]); }
  if (navSeguir && !toques && !mapa._animatingZoom && !(mapa._panAnim && mapa._panAnim._inProgress)) {
    if (mapa.setBearing && Math.abs(((mapa.getBearing() + rumoVis) % 360 + 540) % 360 - 180) > 0.05) mapa.setBearing(-rumoVis);
    const sz = mapa.getSize(), p = mapa.latLngToContainerPoint(posVis);
    let dx = p.x - sz.x / 2, dy = p.y - sz.y * 0.70;
    if (performance.now() < navGlide) { const k = 1 - Math.exp(-dt / 140); dx *= k; dy *= k; }
    if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
      mapa._rawPanBy(L.point(dx, dy)); mapa.fire("move");
      const agora = performance.now(); if (agora - ultMoveEnd > 300) { ultMoveEnd = agora; mapa.fire("moveend"); }
    }
  }
  const el = meNavMk.getElement && meNavMk.getElement(), sv = el && el.querySelector("svg");
  if (sv) sv.style.transform = `rotate(${(rumoVis + (mapa.getBearing ? mapa.getBearing() : 0)) % 360}deg)`;
}
function navCamera(force){
  if (!navegando || !mapa) return;
  if (!posVis && minhaPos) { posVis = alvoVis().slice(); posDe = posVis.slice(); posPara = posVis.slice(); posDur = 1; }
  if (!posVis) return;
  if (force) {
    rumoVis = rumoAtual();
    if (mapa.setBearing) mapa.setBearing(-rumoVis);
    if (Math.round(mapa.getZoom()) !== 18) mapa.setView(posVis, 18, { animate: false });
    navGlide = performance.now() + 700;
  }
  animar();
}
function bussola(e){
  let h = null;
  if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;
  else if (e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h == null || isNaN(h)) return;
  rumoBussola = rumoBussola == null ? h : (rumoBussola + ((((h - rumoBussola) % 360) + 540) % 360 - 180) * 0.25 + 360) % 360;
}
async function pedirTela(){ try { navLock = await navigator.wakeLock.request("screen"); navLock.addEventListener("release", () => { navLock = null; }); } catch (e) {} }
async function entrarNav(){
  if (!alvo) return;
  if (!minhaPos) { toast("Procurando a sua localização…"); iniciarGPS(); }
  navegando = true; navSeguir = true; navUltimaFala = ""; rumoBussola = null;
  document.body.classList.add("navegando"); $("nv").hidden = false; $("nvCentro").hidden = true; somUI();
  if (vozLigada && "speechSynthesis" in window) { try { speechSynthesis.speak(new SpeechSynthesisUtterance("")); } catch (e) {} } // libera a voz no iPhone
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") { if (await DeviceOrientationEvent.requestPermission() === "granted") window.addEventListener("deviceorientation", bussola); }
    else { window.addEventListener("deviceorientationabsolute", bussola); window.addEventListener("deviceorientation", bussola); }
  } catch (e) {}
  pedirTela();
  if (mapa) { mapa.invalidateSize();  }
  tirarRotaLinhas(); atualizarNav(); navCamera(true);
}
function sairNav(parar){
  if (!navegando) return;
  navegando = false; document.body.classList.remove("navegando"); $("nv").hidden = true;
  window.removeEventListener("deviceorientation", bussola); window.removeEventListener("deviceorientationabsolute", bussola);
  try { navLock && navLock.release(); } catch (e) {} navLock = null;
  try { speechSynthesis.cancel(); } catch (e) {}
  if (meNavMk && mapa) { mapa.removeLayer(meNavMk); meNavMk = null; }
  if (meMk) meMk.setOpacity(1);
  if (meCirc) meCirc.setStyle({ opacity: 1, fillOpacity: .1 });
  rumoVis = null; navGlide = 0; toques = 0;
  if (mapa) { if (mapa.setBearing) { mapa.setBearing(0); mapa.setPitch(0); } setTimeout(() => mapa.invalidateSize(), 50); }
  if (parar) { alvo = null; rota = null; }
  tirarRotaLinhas(); atualizarNav();
}
function somUI(){
  const b = $("nvSom"); b.setAttribute("aria-pressed", vozLigada); b.setAttribute("aria-label", vozLigada ? "Desligar a voz" : "Ligar a voz");
  b.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/>${vozLigada ? '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>' : '<path d="M22 9l-6 6M16 9l6 6"/>'}</svg>`;
}
$("nvSom").addEventListener("click", () => { vozLigada = !vozLigada; store.set("luminar_voz", vozLigada ? "1" : "0"); if (!vozLigada) { try { speechSynthesis.cancel(); } catch (e) {} } somUI(); });
$("nvSair").addEventListener("click", () => sairNav(true));
$("nvCentro").addEventListener("click", () => { navSeguir = true; $("nvCentro").hidden = true; navCamera(true); });
$("nvVisao").addEventListener("click", () => {
  const t = alvoPos(); if (!mapa || !t) return;
  navSeguir = false; $("nvCentro").hidden = false;
  if (mapa.setBearing) { mapa.setBearing(0); mapa.setPitch(0); }
  const pts = (rota ? rota.c : []).concat(minhaPos ? [minhaPos] : [], [t.pos]);
  if (pts.length > 1) mapa.fitBounds(pts, { paddingTopLeft: [40, 150], paddingBottomRight: [90, 150], maxZoom: 18 }); else mapa.setView(t.pos, 18);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && navegando && !navLock) pedirTela(); });
$("mpNavX").addEventListener("click", () => { alvo = null; rota = null; atualizarNav(); });
let navInfo = null;

// cadastro de pontos
function abrirPonto(p, pos){
  ptEdit = p; ptNovo = p ? [p.lat, p.lng] : pos;
  $("ptTitle").textContent = p ? "Editar ponto" : "Novo ponto";
  $("ptSub").textContent = p ? `Marcado por ${p.por || "—"}` : "Na posição em que você tocou";
  const tipoSel = p ? p.tipo : "Ponto de encontro";
  $("ptTipos").innerHTML = Object.keys(TIPO_COR).map(t => `<label><input type="radio" name="ptTipo" value="${esc(t)}"${t === tipoSel ? " checked" : ""}><i style="background:${TIPO_COR[t]}"></i>${esc(t)}</label>`).join("");
  $("ptNome").value = p ? p.nome : ""; $("ptObs").value = p ? p.obs : ""; $("ptDel").hidden = !p;
  $("ptSheetBg").hidden = false; document.body.style.overflow = "hidden";
}
function fecharPonto(){ $("ptSheetBg").hidden = true; document.body.style.overflow = ""; }
$("ptClose").addEventListener("click", fecharPonto);
$("ptSheetBg").addEventListener("click", e => { if (e.target === $("ptSheetBg")) fecharPonto(); });
$("ptForm").addEventListener("submit", async e => {
  e.preventDefault();
  const nome = $("ptNome").value.trim(); if (!nome) { toast("Dê um nome ao ponto.", true); return; }
  const me = eu(), tipo = (document.querySelector("input[name=ptTipo]:checked") || {}).value || "Outro";
  const dados = { row: ptEdit ? ptEdit.row : "", tipo, nome, obs: $("ptObs").value.trim(), lat: ptNovo[0], lng: ptNovo[1], por: me ? me.nome : "" };
  const antes = pontos.slice();
  pontos = ptEdit ? pontos.map(x => x.row === ptEdit.row ? Object.assign({}, x, dados, { row: x.row }) : x) : pontos.concat([Object.assign({}, dados, { row: -Date.now() })]);
  desenhar(); fecharPonto(); toast(`Salvando ${nome}…`);
  try { const j = await api("ponto", dados, true); pontos = j.pontos || pontos; cacheGravar("mapa", { ok: true, pontos, pessoas, tipos: [] }); desenhar(); toast(`${nome} salvo no mapa.`); }
  catch (err) { if (err.code === "fila") { toast(err.message); return; } pontos = antes; desenhar(); toast(`Não salvou o ponto: ${err.message}`, true); }
});
let delArm = false;
$("ptDel").addEventListener("click", async () => {
  if (!delArm) { delArm = true; $("ptDel").textContent = "Toque de novo para excluir"; setTimeout(() => { delArm = false; $("ptDel").textContent = "Excluir ponto"; }, 4000); return; }
  delArm = false;
  const row = ptEdit.row, antes = pontos.slice();
  pontos = pontos.filter(x => x.row !== row); if (alvo && alvo.tipo === "ponto" && alvo.id === row) { alvo = null; atualizarNav(); }
  desenhar(); fecharPonto(); toast("Excluindo o ponto…");
  try { const j = await api("ponto", { row, excluir: true }, true); pontos = j.pontos || pontos; desenhar(); toast("Ponto excluído."); }
  catch (err) { pontos = antes; desenhar(); toast(`Não excluiu: ${err.message}`, true); }
});

// achar alguém
async function abrirPessoas(){
  $("pplSheetBg").hidden = false; document.body.style.overflow = "hidden";
  $("pplShare").checked = compartilhando();
  $("pplShareSt").textContent = compartilhando() ? "Ligado. Só aparece enquanto o app está aberto." : "Desligado. Só aparece enquanto o app está aberto.";
  desenharPessoas();
  const me = eu(); $("pplEuTx").textContent = me ? `Você aparece no mapa como ${me.nome}.` : "";
}
function fecharPessoas(){ $("pplSheetBg").hidden = true; document.body.style.overflow = ""; }
function desenharPessoas(){
  const meu = (eu() || {}).id;
  const vivos = pessoas.filter(p => Date.now() - p.t < 10 * 60 * 1000 && p.id !== meu)
    .map(p => Object.assign({ d: minhaPos ? distM(minhaPos, [p.lat, p.lng]) : null }, p)).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
  $("pplList").innerHTML = vivos.map(p => `<li><span class="mkp">${esc(iniciais(p.nome).toUpperCase())}</span><span class="nm"><b>${esc(tc(p.nome))}</b><small>${p.d != null ? fmtD(p.d) + " · " : ""}${ha(Math.round((Date.now() - p.t) / 1000))}</small></span><button type="button" data-ir-pessoa="${esc(p.id)}">Ir até</button></li>`).join("")
    || '<li><span class="nm"><small>Ninguém está compartilhando a localização agora. Peça para a pessoa abrir o app, tocar neste botão e ligar o compartilhamento.</small></span></li>';
}
$("mpPeople").addEventListener("click", abrirPessoas);
$("pplClose").addEventListener("click", fecharPessoas);
$("pplSheetBg").addEventListener("click", e => { if (e.target === $("pplSheetBg")) fecharPessoas(); });
$("pplShare").addEventListener("change", async e => {
  const me = eu();
  if (e.target.checked && !me) { e.target.checked = false; toast("Entre com o seu PIN primeiro.", true); return; }
  if (e.target.checked) { store.set("luminar_share", "1"); iniciarGPS(); $("pplShareSt").textContent = "Ligado. Enviando a sua posição…"; enviarLoc(true, 0); }
  else { store.del("luminar_share"); $("pplShareSt").textContent = "Desligado."; try { const j = await api("loc", { id: me.id, parar: true }, true); pessoas = j.pessoas || pessoas; desenhar(); } catch (err) {} }
});
document.addEventListener("keydown", e => { if (e.key !== "Escape") return; if (!$("ptSheetBg").hidden) fecharPonto(); else if (!$("pplSheetBg").hidden) fecharPessoas(); else if (modoAdd) setModoAdd(false); });
window.addEventListener("resize", () => { posTopo(); mapa && mapa.invalidateSize(); });

/* ---------- PROVAS ---------- */
async function loadProvas(){
  const j = await api("provas"), it = j.itens || [], cr = j.cronograma || [];
  const pv = it.filter(x => /^prova/i.test(x.tipo)), pt = it.filter(x => /^porta/i.test(x.tipo)), co = it.filter(x => /^coord/i.test(x.tipo)), nt = it.filter(x => /^nota/i.test(x.tipo));
  $("prList").innerHTML = pv.map(x => `<li class="pv"><span class="code">${esc(x.codigo || "•")}</span><div><b>${esc(x.nome)}</b>${x.descricao ? `<small>${esc(x.descricao)}</small>` : ""}<div class="who">${x.responsaveis.map(r => `<span>${esc(r)}</span>`).join("")}</div></div></li>`).join("") || '<li class="muted">Nenhuma prova na aba App Provas.</li>';
  $("prDoorsCard").hidden = !pt.length;
  $("prDoors").innerHTML = pt.map(x => `<li><span>${esc(x.nome)}</span><b>${esc(x.responsaveis.join(", "))}</b></li>`).join("");
  $("prCoordCard").hidden = !co.length && !nt.length;
  $("prCoord").innerHTML = co.map(x => `<div><span>${esc(x.nome)}</span><b>${esc(x.responsaveis.join(", "))}</b></div>`).join("");
  $("prNotes").innerHTML = nt.map(x => `<p class="note">${esc(x.nome)}</p>`).join("");
  const hoje = today(), ens = cr.filter(x => x.tipo === "Ensaio");
  $("ens").innerHTML = ens.map(x => { const d = toDate(x.data); return `<span class="${x.data && x.data < hoje ? "past" : ""}">${d ? WD[d.getDay()] + " " + dm(x.data) : "a confirmar"}</span>`; }).join("") || '<span>Nenhum ensaio marcado</span>';
  const sa = cr.find(x => x.tipo === "Saída"), ca = cr.find(x => /caminh/i.test(x.evento));
  $("prSaida").textContent = sa ? `Saída para o Campori: ${WDL[toDate(sa.data).getDay()]}, ${dm(sa.data)}${sa.hora ? ", às " + sa.hora.replace(":", "h") : ""}${ca && ca.hora ? ` (carregar o caminhão às ${ca.hora.replace(":", "h")})` : ""}.` : "";
}


/* ---------- PERFIS E ATALHOS ---------- */
const ICON = {
  avisos: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  unidade: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.6c1.9.7 3.1 2.5 3.5 5.4"/>',
  evento: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  cozinha: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-3z"/><path d="M2 11h20"/><path d="M9 7.5c0-1 1-1.5 1-2.5M14 7.5c0-1 1-1.5 1-2.5"/>',
  checklist: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 18l1.5 1.5 2.5-3"/>',
  acessos: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>',
  provas: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  biblia: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5z"/><path d="M5 21.5V4.5M12 6v7M9.5 8.5h5"/>',
  onibus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/>'
};
const ATALHO_NOME = { biblia: "Bíblia", onibus: "Ônibus", avisos: "Avisos", unidade: "Unidades", evento: "Evento", cozinha: "Cozinha", checklist: "O que levar", acessos: "Acessos", provas: "Provas" };
const ATALHOS = { "Direção": ["biblia", "avisos", "unidade", "evento", "cozinha", "checklist", "acessos"], "Diretoria": ["biblia", "avisos", "cozinha", "checklist"], "Apoio": ["biblia", "avisos", "checklist", "provas"] };
function aplicarPerfil(){
  const p = perfil() || "Diretoria", nav = NAV[p] || NAV.Diretoria;
  document.querySelectorAll(".nav button").forEach(b => { b.hidden = !nav.includes(b.dataset.v); });
  document.querySelector(".nav").style.gridTemplateColumns = `repeat(${nav.length},minmax(0,1fr))`;
  $("iEq").hidden = ehDirecao();
  $("iEqUn").hidden = p === "Apoio";
  $("mpAdd").hidden = !ehDirecao();
  $("avForm").hidden = !ehDirecao();
  TITLES.unidade = ehDirecao() ? "Unidades" : "Minha unidade";
  if (SES) $("contaBtn").setAttribute("aria-label", `Minha conta: ${SES.nome}`);
}
const primeiro = n => String(n || "").trim().split(/\s+/)[0] || "";

/* ---------- AVISO NA TELA INICIAL ---------- */
function quando(iso){ if (!iso) return ""; const d = iso.slice(0, 10), h = iso.slice(11, 16); return `${dm(d)}${h ? " às " + h.replace(":", "h") : ""} · ${relDay(d)}`; }
function drawAviso(a){
  const c = $("iAviso"); c.hidden = !a;
  if (a) c.innerHTML = `<small>Aviso da direção · ${esc(quando(a.data))}</small><b>${esc(a.titulo)}</b><p>${esc(a.mensagem)}</p><em>Ver todos os avisos ›</em>`;
}
$("iAviso").addEventListener("click", () => go("avisos"));
async function drawDica(){
  const d = $("iDica"); if (store.get("luminar_dica_push")) { d.hidden = true; return; }
  const st = await pushEstado();
  if (st === "off") { d.hidden = false; $("iDicaT").innerHTML = "<b>Receba os avisos da direção</b>Ative as notificações neste celular."; $("iDicaGo").hidden = false; }
  else if (st === "sem" && ehIOS && !instalado) { d.hidden = false; $("iDicaT").innerHTML = "<b>Instale o app no iPhone</b>Compartilhar › Adicionar à Tela de Início, para receber notificações e usar o Face ID."; $("iDicaGo").hidden = true; }
  else d.hidden = true;
}
$("iDicaGo").addEventListener("click", async () => { try { await ativarPush(); toast("Notificações ativadas."); } catch (err) { toast(err.message, true); } drawDica(); });
$("iDicaX").addEventListener("click", () => { store.set("luminar_dica_push", "1"); $("iDica").hidden = true; });

/* ---------- MINHA UNIDADE ---------- */
let uDados = null, uF = "all", uSelU = "";
const PAG_CLS = { "Quitado": "ok", "Isento": "res", "Em andamento": "mid", "Só iniciou": "mid", "Sem pagamento": "no" };
const quitou = x => /quitado|isento/i.test(x.pagamento || "");
const camPaga = x => !!(x.camiseta && x.camiseta.status === "PAGO");
async function loadUnidade(){ uDados = await api("unidade", uSelU ? { unidade: uSelU } : undefined); renderUnidade(); }
function renderUnidade(){
  const j = uDados; if (!j) return;
  $("uLbl").textContent = ehDirecao() ? "Unidade" : "Minha unidade";
  $("uNome").textContent = j.unidade || "Sem unidade";
  const sel = $("uSel"); sel.hidden = !(j.unidades && j.unidades.length);
  if (!sel.hidden) sel.innerHTML = j.unidades.map(u => `<option${u === j.unidade ? " selected" : ""}>${esc(u)}</option>`).join("");
  const ps = j.pessoas || [];
  $("uQuit").textContent = `${ps.filter(quitou).length}/${ps.length}`;
  $("uCam").textContent = `${ps.filter(camPaga).length}/${ps.length}`;
  $("uBar").textContent = `${ps.filter(x => x.barraca).length}/${ps.length}`;
  const pend = x => !quitou(x) || !camPaga(x) || !x.barraca;
  const lista = uF === "pend" ? ps.filter(pend) : ps;
  $("uList").innerHTML = lista.map(x => {
    const pg = x.pagamento ? `<span class="pill ${PAG_CLS[x.pagamento] || "res"}">${esc(x.pagamento)}</span>` : "";
    const cm = x.camiseta ? `<span class="pill ${camPaga(x) ? "ok" : "no"}">${camPaga(x) ? "Camiseta " + esc(x.camiseta.tamanho || "paga") : "Camiseta pendente"}</span>` : '<span class="pill res">Sem camiseta</span>';
    const br = `<span class="pill ${x.barraca ? "ok" : "no"}">${x.barraca ? esc(x.barraca) : "Sem barraca"}</span>`;
    return `<li><span class="tag">${esc(iniciais(x.nome).toUpperCase())}</span><span><span class="pn">${esc(x.nome)}</span><span class="pc">${esc(x.cargo || x.categoria)}</span></span><span class="pills">${pg}${cm}${br}</span></li>`;
  }).join("") || `<li><span></span><span class="muted">${j.unidade ? "Ninguém com pendência." : "O seu nome não está em nenhuma unidade na aba App Membros."}</span></li>`;
  const ch = j.chamada || {}, d = ch.data ? toDate(ch.data) : null;
  $("uChCard").hidden = !ps.length;
  $("uChT").textContent = `Presença · ${ch.evento || "encontro"}`;
  $("uChSub").textContent = d ? `${WDL[d.getDay()].replace(/^./, c => c.toUpperCase())}, ${dm(ch.data)}. Marque quem veio; a direção vê o total de cada unidade.` : "";
  $("uCh").innerHTML = ps.map(x => `<li><label><input type="checkbox" value="${esc(x.id)}"${(ch.presentes || []).includes(x.id) ? " checked" : ""}><span>${esc(x.nome)}</span></label></li>`).join("");
  $("uResCard").hidden = !j.resumoChamada;
  if (j.resumoChamada) $("uRes").innerHTML = j.resumoChamada.map(x => `<li><span>${esc(x.unidade)}</span><b>${x.presentes == null ? '<span class="muted" style="font-weight:500">sem chamada</span>' : x.presentes + " de " + x.total}</b></li>`).join("");
}
document.querySelectorAll("[data-uf]").forEach(b => b.addEventListener("click", () => { uF = b.dataset.uf; document.querySelectorAll("[data-uf]").forEach(x => x.setAttribute("aria-pressed", x === b)); renderUnidade(); }));
$("uSel").addEventListener("change", async e => { uSelU = e.target.value; $("uList").innerHTML = '<li><div class="skel" style="grid-column:1/-1"></div></li>'; try { await loadUnidade(); } catch (err) { toast(err.message, true); } });
$("uChGo").addEventListener("click", async () => {
  const b = $("uChGo"); b.disabled = true; b.textContent = "Salvando…";
  const presentes = Array.from(document.querySelectorAll("#uCh input:checked")).map(i => i.value);
  try { uDados = await api("chamada", { presentes, unidade: uDados.unidade }, true); renderUnidade(); toast(`Chamada salva: ${presentes.length} presentes.`); }
  catch (err) { toast(err.message, err.code !== "fila"); } finally { b.disabled = false; b.textContent = "Salvar chamada"; }
});

/* ---------- EVENTO ---------- */
let evDados = null, evDia = "", alvoPendente = null;
async function loadEvento(){ evDados = await api("evento"); renderEvento(); }
function renderEvento(){
  const it = evDados.itens || [];
  const dias = it.map(x => x.data).filter((d, i, a) => d && a.indexOf(d) === i).sort();
  const temSem = it.some(x => !x.data);
  if (!evDia || (evDia !== "_" && !dias.includes(evDia))) evDia = dias.find(d => d >= today()) || dias[0] || (temSem ? "_" : "");
  $("evDias").innerHTML = dias.map(d => { const x = toDate(d); return `<button data-ed="${d}" aria-pressed="${d === evDia}">${WD[x.getDay()]} ${x.getDate()}</button>`; }).join("") + (temSem ? `<button data-ed="_" aria-pressed="${evDia === "_"}">A confirmar</button>` : "");
  const lista = it.filter(x => evDia === "_" ? !x.data : x.data === evDia);
  $("evT").textContent = evDia === "_" ? "Ainda sem data" : evDia ? `Programação · ${dm(evDia)}` : "Programação";
  $("evList").innerHTML = lista.map(x => `<li><span class="dt">${esc(x.hora ? x.hora.replace(":", "h") : "–")}</span><span class="dot"></span><span class="tx"><b>${esc(x.atividade)}</b><span>${[x.local, x.obs].filter(Boolean).map(esc).join(" · ")}</span></span></li>`).join("")
    || '<li><span></span><span></span><span class="tx"><span>A programação ainda não foi publicada. A direção preenche na aba App Evento.</span></span></li>';
  const pts = evDados.pontos || [];
  $("evPts").innerHTML = pts.map(p => `<li><span class="mk-s" style="background:${TIPO_COR[p.tipo] || TIPO_COR.Outro}">${esc(TIPO_SIG[p.tipo] || "•")}</span><span class="nm"><b>${esc(p.nome)}</b><small>${esc(p.tipo)}${p.obs ? " · " + esc(p.obs) : ""}</small></span><button type="button" data-ev-pt="${p.row}">Ir até</button></li>`).join("")
    || '<li><span class="nm"><small>A direção ainda não marcou os pontos no mapa.</small></span></li>';
}
$("evDias").addEventListener("click", e => { const b = e.target.closest("[data-ed]"); if (b) { evDia = b.dataset.ed; renderEvento(); } });
$("evPts").addEventListener("click", e => { const b = e.target.closest("[data-ev-pt]"); if (b) { alvoPendente = { tipo: "ponto", id: +b.dataset.evPt }; go("mapa"); } });

/* ---------- COZINHA ---------- */
let czDados = null, czDia = "";
async function loadCozinha(){ czDados = await api("cozinha"); renderCozinha(); }
function renderCozinha(){
  const rf = czDados.refeicoes || [], rs = czDados.restricoes || [];
  $("czP").textContent = czDados.pessoas || "–";
  const nR = rs.reduce((a, x) => a + (parseInt(x.qtd, 10) || 0), 0);
  $("czR").textContent = nR || "–"; $("czD").textContent = rf.filter(x => x.cardapio).length + "/" + rf.length;
  const dias = rf.map(x => x.data).filter((d, i, a) => d && a.indexOf(d) === i).sort();
  if (!czDia || !dias.includes(czDia)) czDia = dias.find(d => d >= today()) || dias[0] || "";
  $("czDias").innerHTML = dias.map(d => { const x = toDate(d); return `<button data-cd="${d}" aria-pressed="${d === czDia}">${WD[x.getDay()]} ${x.getDate()}${d === today() ? " · hoje" : ""}</button>`; }).join("");
  const lista = rf.filter(x => !dias.length || x.data === czDia);
  const ed = podeCozinha(); $("czAdd").hidden = !ed; $("czRAdd").hidden = !ed; if (ed) $("czRCard").hidden = false;
  $("czList").innerHTML = lista.map(x => `<li${ed ? ` class="ed" data-cz="${x.row}" role="button" tabindex="0"` : ""}><div class="mh"><b>${esc(x.refeicao || "Refeição")}</b><span>${esc(x.hora ? x.hora.replace(":", "h") : "")}</span></div><p class="${x.cardapio ? "" : "tbd"}">${x.cardapio ? esc(x.cardapio) : "Cardápio a definir"}</p>${x.equipe ? `<small>Equipe: ${esc(x.equipe)}</small>` : ""}</li>`).join("")
    || '<li><p class="tbd">Nenhuma refeição na aba App Cozinha ainda.</p></li>';
  const rsv = rs.filter(x => x.qtd);
  $("czRCard").hidden = !rs.length && !podeCozinha();
  $("czRes").innerHTML = rs.map(x => `<li${ed ? ` class="ed" data-cr="${x.row}" role="button" tabindex="0"` : ""}><span>${esc(x.tipo)}</span><b>${esc(x.qtd || "–")}</b></li>`).join("");
}
$("czDias").addEventListener("click", e => { const b = e.target.closest("[data-cd]"); if (b) { czDia = b.dataset.cd; renderCozinha(); } });
// editar cardápio e restrições (direção e equipe de apoio)
const podeCozinha = () => ehDirecao() || perfil() === "Apoio";
let czEd = null, crEd = null;
function abrirCz(x){
  czEd = x || null;
  $("czTitle").textContent = x ? "Editar refeição" : "Nova refeição";
  $("czDia").value = x ? x.data : (czDia || "2027-01-12"); $("czHora").value = x ? x.hora : "";
  const sel = $("czRef"), v = x ? x.refeicao : "Almoço";
  if (![...sel.options].some(o => o.value === v)) sel.insertAdjacentHTML("beforeend", `<option>${esc(v)}</option>`);
  sel.value = v; $("czCard").value = x ? x.cardapio : ""; $("czEq").value = x ? x.equipe : "";
  const d = $("czDel"); d.hidden = !x; d.dataset.armed = ""; d.textContent = "Excluir refeição";
  $("czSheetBg").hidden = false; document.body.style.overflow = "hidden"; setTimeout(() => $(x ? "czCard" : "czDia").focus(), 60);
}
function fecharCz(){ $("czSheetBg").hidden = true; document.body.style.overflow = ""; }
function abrirCr(x){
  crEd = x || null; $("crTipo").value = x ? x.tipo : ""; $("crQtd").value = x ? (parseInt(x.qtd, 10) || "") : "";
  const d = $("crDel"); d.hidden = !x; d.dataset.armed = ""; d.textContent = "Excluir restrição";
  $("crSheetBg").hidden = false; document.body.style.overflow = "hidden"; setTimeout(() => $(x ? "crQtd" : "crTipo").focus(), 60);
}
function fecharCr(){ $("crSheetBg").hidden = true; document.body.style.overflow = ""; }
async function gravarCz(dados, msg){
  toast("Salvando na planilha…");
  try { const j = await api("refeicao", dados, true); czDados = j; cacheGravar("cozinha", Object.assign({ ok: true }, j)); renderCozinha(); toast(msg); }
  catch (err) { toast(err.code === "fila" ? err.message : `Não salvou: ${err.message}`, err.code !== "fila"); }
}
$("czAdd").addEventListener("click", () => abrirCz(null));
$("czRAdd").addEventListener("click", () => abrirCr(null));
$("czList").addEventListener("click", e => { const li = e.target.closest("[data-cz]"); if (li) abrirCz((czDados.refeicoes || []).find(x => x.row === +li.dataset.cz)); });
$("czList").addEventListener("keydown", e => { const li = e.target.closest("[data-cz]"); if (li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); li.click(); } });
$("czRes").addEventListener("click", e => { const li = e.target.closest("[data-cr]"); if (li) abrirCr((czDados.restricoes || []).find(x => x.row === +li.dataset.cr)); });
$("czX").addEventListener("click", fecharCz); $("crX").addEventListener("click", fecharCr);
$("czSheetBg").addEventListener("click", e => { if (e.target === $("czSheetBg")) fecharCz(); });
$("crSheetBg").addEventListener("click", e => { if (e.target === $("crSheetBg")) fecharCr(); });
$("czForm").addEventListener("submit", e => {
  e.preventDefault();
  const dados = { tipoItem: "refeicao", row: czEd ? czEd.row : "", data: $("czDia").value, hora: $("czHora").value, refeicao: $("czRef").value, cardapio: $("czCard").value.trim(), equipe: $("czEq").value.trim() };
  if (!dados.data) { toast("Escolha o dia.", true); return; }
  if (dados.data) czDia = dados.data;
  fecharCz(); gravarCz(dados, `${dados.refeicao} salvo.`);
});
$("czDel").addEventListener("click", () => {
  const d = $("czDel"); if (!d.dataset.armed) { d.dataset.armed = "1"; d.textContent = "Toque de novo para excluir"; return; }
  const row = czEd.row; fecharCz(); gravarCz({ tipoItem: "refeicao", row, excluir: true }, "Refeição excluída.");
});
$("crForm").addEventListener("submit", e => {
  e.preventDefault();
  const dados = { tipoItem: "restricao", row: crEd ? crEd.row : "", tipo: $("crTipo").value.trim(), qtd: $("crQtd").value };
  if (!dados.tipo) { toast("Escreva o tipo de restrição.", true); return; }
  fecharCr(); gravarCz(dados, "Restrição salva.");
});
$("crDel").addEventListener("click", () => {
  const d = $("crDel"); if (!d.dataset.armed) { d.dataset.armed = "1"; d.textContent = "Toque de novo para excluir"; return; }
  const row = crEd.row; fecharCr(); gravarCz({ tipoItem: "restricao", row, excluir: true }, "Restrição excluída.");
});

/* ---------- O QUE LEVAR ---------- */
let ckItens = [];
const ckLer = () => { try { return JSON.parse(store.get("luminar_check") || "{}"); } catch (e) { return {}; } };
async function loadChecklist(){ const j = await api("checklist"); ckItens = j.itens || []; renderChecklist(); }
function renderChecklist(){
  const m = ckLer(), grupos = ckItens.map(x => x.grupo).filter((g, i, a) => a.indexOf(g) === i);
  $("ckGrupos").innerHTML = grupos.map(g => `<div class="card"><h2>${esc(g)}</h2><ul class="chk">${ckItens.filter(x => x.grupo === g).map(x => `<li><label><input type="checkbox" data-ck="${esc(x.item)}"${m[x.item] ? " checked" : ""}><span>${esc(x.item)}${x.obs ? `<small>${esc(x.obs)}</small>` : ""}</span></label></li>`).join("")}</ul></div>`).join("")
    || '<p class="empty">Nenhum item na aba App Checklist.</p>';
  ckConta();
}
function ckConta(){
  const m = ckLer(), n = ckItens.filter(x => m[x.item]).length;
  $("ckBar").style.width = (ckItens.length ? n / ckItens.length * 100 : 0) + "%";
  $("ckCnt").textContent = ckItens.length ? (n === ckItens.length ? "Tudo pronto! Boa viagem." : `${n} de ${ckItens.length} itens prontos`) : "";
}
function mochila(){
  const c = cacheLer("checklist"), it = (c && c.itens) || [], m = ckLer();
  return { n: it.filter(x => m[x.item]).length, t: it.length };
}
$("ckGrupos").addEventListener("change", e => { const i = e.target.closest("[data-ck]"); if (!i) return; const m = ckLer(); if (i.checked) m[i.dataset.ck] = 1; else delete m[i.dataset.ck]; store.set("luminar_check", JSON.stringify(m)); ckConta(); });
$("ckReset").addEventListener("click", () => { const b = $("ckReset"); if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Toque de novo para desmarcar tudo"; setTimeout(() => { b.dataset.armed = ""; b.textContent = "Desmarcar tudo"; }, 4000); return; } b.dataset.armed = ""; b.textContent = "Desmarcar tudo"; store.del("luminar_check"); renderChecklist(); });

/* ---------- AVISOS E NOTIFICAÇÕES ---------- */
const ehIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const pushSuportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64ToU8 = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); s += "===".slice((s.length + 3) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const u8ToB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const nomeAparelho = () => ehIOS ? "iPhone" : /Android/i.test(navigator.userAgent) ? "Android" : "Computador";
const swReg = () => Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
async function pushEstado(){
  if (!pushSuportado()) return "sem";
  if (Notification.permission === "denied") return "negado";
  try { const reg = await swReg(); if (!reg) return "off"; const s = await reg.pushManager.getSubscription(); return s && Notification.permission === "granted" ? "on" : "off"; } catch (e) { return "off"; }
}
async function ativarPush(){
  if (!pushSuportado()) throw new ApiError(ehIOS && !instalado ? "No iPhone, instale o app na Tela de Início primeiro (Compartilhar › Adicionar à Tela de Início)." : "Este navegador não recebe notificações.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new ApiError(perm === "denied" ? "As notificações estão bloqueadas. Libere nos ajustes do celular, em Notificações › Luminar DSA." : "Permissão não concedida.");
  const reg = await swReg();
  if (!reg) throw new ApiError("O app ainda está terminando de instalar. Feche e abra de novo e tente outra vez.");
  const { chave } = await api("pushChave");
  let s = await reg.pushManager.getSubscription();
  if (s && s.options && s.options.applicationServerKey && u8ToB64(s.options.applicationServerKey) !== chave) { await s.unsubscribe(); s = null; }
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(chave) });
  await api("pushSub", { sub: s.toJSON(), aparelho: nomeAparelho() }, true);
}
async function desativarPush(){
  if (!pushSuportado()) return;
  try { const reg = await swReg(); const s = reg && await reg.pushManager.getSubscription(); if (s) { try { await api("pushSub", { sub: s.toJSON(), remover: true }, true); } catch (e) {} await s.unsubscribe(); } } catch (e) {}
}
async function pushReassociar(){ // o mesmo celular passa a receber pela pessoa que entrou
  try { if (await pushEstado() !== "on") return; const reg = await swReg(); const s = await reg.pushManager.getSubscription(); if (s) await api("pushSub", { sub: s.toJSON(), aparelho: nomeAparelho() }, true); } catch (e) {}
}
async function pushUI(){
  const st = await pushEstado();
  const txt = { on: "Ativadas neste celular.", off: "Desligadas. Ligue para receber os avisos da direção.", negado: "Bloqueadas nos ajustes do celular (Notificações › Luminar DSA).",
    sem: ehIOS && !instalado ? "Instale o app na Tela de Início para ativar." : "Este navegador não recebe notificações." }[st];
  ["avPush", "contaPush"].forEach(id => { const el = $(id); el.checked = st === "on"; el.disabled = st === "sem" || st === "negado"; });
  $("avPushSt").textContent = txt; $("contaPushSt").textContent = txt;
  $("avIos").hidden = $("contaIos").hidden = !(ehIOS && !instalado);
}
["avPush", "contaPush"].forEach(id => $(id).addEventListener("change", async e => {
  const on = e.target.checked; e.target.disabled = true;
  try { if (on) { await ativarPush(); toast("Notificações ativadas neste celular."); } else { await desativarPush(); toast("Notificações desligadas neste celular."); } }
  catch (err) { toast(err.message || "Não foi possível mudar as notificações.", true); }
  finally { pushUI(); drawDica(); }
}));
let avs = [];
async function loadAvisos(){ const j = await api("avisos"); avs = j.avisos || []; renderAvisos(); pushUI(); }
function renderAvisos(){
  $("avList").innerHTML = avs.map(a => `<li class="card av-it${/SOS/.test(a.titulo) ? " sos" : ""}"><div class="av-h"><b>${esc(a.titulo)}</b>${a.para === "Direção" ? '<span class="pill res">Só direção</span>' : ""}</div><p>${esc(a.mensagem).replace(/\n/g, "<br>")}</p><small>${esc(a.por)} · ${esc(quando(a.data))}${a.push ? " · notificação: " + esc(a.push) : ""}</small>${coordAviso(a) ? `<button type="button" class="av-go" data-sos-ir="${a.row}">Ir até lá no mapa</button>` : ""}</li>`).join("")
    || '<li class="empty">Nenhum aviso ainda.</li>';
}
$("avForm").addEventListener("submit", async e => {
  e.preventDefault();
  const titulo = $("avTit").value.trim(), mensagem = $("avMsg").value.trim(), para = (document.querySelector("input[name=avPara]:checked") || {}).value || "Todos";
  if (!titulo) { toast("Escreva um título.", true); $("avTit").focus(); return; }
  if (!mensagem) { toast("Escreva a mensagem.", true); $("avMsg").focus(); return; }
  const b = $("avGo"); b.disabled = true; b.textContent = "Enviando…";
  try {
    const j = await api("notificar", { titulo, mensagem, para }, true);
    avs = j.avisos || avs; renderAvisos(); $("avTit").value = ""; $("avMsg").value = "";
    toast(`Aviso publicado. Notificação: ${j.envio ? j.envio.resumo : "—"}.`);
  } catch (err) { toast(err.message, true); }
  finally { b.disabled = false; b.textContent = "Enviar aviso e notificação"; }
});

/* ---------- ACESSOS (direção) ---------- */
let acs = [], acPerfis = [], acVer = {};
const normTxt = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
async function loadAcessos(){ const j = await api("acessos"); acs = j.acessos || []; acPerfis = j.perfis || []; renderAcessos(); }
function waLink(a){
  const txt = `Olá, ${primeiro(a.nome)}! O seu PIN do app Luminar DSA é ${a.pin}. Abra ${location.origin + location.pathname} e digite o PIN. No iPhone, toque em Compartilhar › Adicionar à Tela de Início para receber os avisos.`;
  return "https://wa.me/?text=" + encodeURIComponent(txt);
}
function renderAcessos(){
  const q = normTxt($("acQ").value);
  $("acList").innerHTML = acs.filter(a => !q || normTxt(a.nome + " " + a.cargo + " " + a.perfil).includes(q)).map(a => {
    const sem = a.perfil === "Sem acesso";
    return `<li class="ac-it" data-row="${a.row}"><div class="ac-h"><span class="tag">${esc(iniciais(a.nome).toUpperCase())}</span><span><span class="pn">${esc(a.nome)}</span><span class="pc">${esc(a.cargo || a.id)} · ${a.ultimo ? "entrou em " + esc(a.ultimo.slice(0, 10)) : "ainda não entrou"}</span></span>${a.push ? '<span class="pill ok">Notificações</span>' : ""}</div>
      <div class="ac-r"><select data-ac-perfil aria-label="Perfil de ${esc(a.nome)}">${acPerfis.map(p => `<option${p === a.perfil ? " selected" : ""}>${esc(p)}</option>`).join("")}</select>
      <button type="button" class="ac-pin" data-ac-ver aria-label="Mostrar o PIN de ${esc(a.nome)}"${sem ? " disabled" : ""}>${sem ? "sem PIN" : acVer[a.row] ? esc(a.pin || "–") : "••••••"}</button></div>
      ${sem ? "" : `<div class="ac-a"><a href="${waLink(a)}" target="_blank" rel="noopener noreferrer">Enviar PIN no WhatsApp</a><button type="button" data-ac-novo>Gerar PIN novo</button></div>`}</li>`;
  }).join("") || '<li class="empty">Ninguém encontrado.</li>';
}
$("acQ").addEventListener("input", renderAcessos);
$("acList").addEventListener("click", async e => {
  const li = e.target.closest("[data-row]"); if (!li) return; const row = +li.dataset.row;
  if (e.target.closest("[data-ac-ver]")) { acVer[row] = !acVer[row]; renderAcessos(); return; }
  const nb = e.target.closest("[data-ac-novo]");
  if (nb) {
    if (!nb.dataset.armed) { nb.dataset.armed = "1"; nb.textContent = "Toque de novo para confirmar"; setTimeout(() => { if (nb.isConnected) { nb.dataset.armed = ""; nb.textContent = "Gerar PIN novo"; } }, 4000); return; }
    nb.disabled = true; nb.textContent = "Gerando…";
    try { const j = await api("acesso", { row, novoPin: true }, true); acs = j.acessos || acs; acVer[row] = true; renderAcessos(); toast("PIN novo gerado. O PIN antigo parou de funcionar."); }
    catch (err) { toast(err.message, true); renderAcessos(); }
  }
});
$("acList").addEventListener("change", async e => {
  const s = e.target.closest("[data-ac-perfil]"); if (!s) return; const row = +s.closest("[data-row]").dataset.row;
  s.disabled = true;
  try { const j = await api("acesso", { row, perfil: s.value }, true); acs = j.acessos || acs; renderAcessos(); toast("Perfil atualizado."); }
  catch (err) { toast(err.message, true); renderAcessos(); }
});
$("acForm").addEventListener("submit", async e => {
  e.preventDefault();
  const nome = $("acNome").value.trim(); if (!nome) { toast("Digite o nome.", true); return; }
  const b = $("acGo"); b.disabled = true; b.textContent = "Adicionando…";
  try { const j = await api("acesso", { novo: true, nome, cargo: $("acCargo").value.trim(), perfil: $("acPerfil").value }, true); acs = j.acessos || acs; const n = acs.find(a => a.nome === nome); if (n) acVer[n.row] = true; renderAcessos(); $("acNome").value = ""; $("acCargo").value = ""; toast(`${nome} adicionado. Envie o PIN pelo WhatsApp.`); }
  catch (err) { toast(err.message, true); } finally { b.disabled = false; b.textContent = "Adicionar e gerar PIN"; }
});

/* ---------- MEU CRACHÁ ---------- */
let mcAtual = null;
async function loadCracha(){
  let m = null, off = false;
  const k = "meu_" + (SES && SES.id);
  if (!mcAtual) { const s = await idb.get(k); if (s) await drawMc(s, false); }
  try { const j = await api("meuCracha"); m = j.membro; idb.set(k, m); }
  catch (err) { m = await idb.get(k); if (!m) { $("mcN").textContent = err.message; return; } off = err.code === "net"; }
  await drawMc(m, off);
}
async function drawMc(m, off){
  mcAtual = m;
  $("mcPh").innerHTML = m.foto ? `<img src="${m.foto}" alt="Foto de ${esc(m.nome)}">` : esc(iniciais(m.nome).toUpperCase());
  $("mcN").textContent = m.nome; $("mcC").textContent = m.cargo || m.categoria || "Membro";
  $("mcD").textContent = brDate(m.nascimento) || "—"; $("mcU").textContent = m.unidade || "—"; $("mcI").textContent = m.id || "—";
  const Q = $("mcQ");
  if (m.qrTexto) { Q.className = "cred-qr tap"; try { Q.innerHTML = await qrSvg(m.qrTexto); } catch (e) { Q.className = "cred-qr none"; Q.textContent = "Não foi possível desenhar o QR Code."; } }
  else if (m.qrImg) { Q.className = "cred-qr tap"; Q.innerHTML = `<img src="${m.qrImg}" alt="QR Code">`; }
  else { Q.className = "cred-qr none"; Q.textContent = "QR Code ainda não cadastrado. Peça para a direção enviar."; }
  $("mcOff").hidden = !off;
}
$("mcQ").addEventListener("click", () => { if (mcAtual) { credAtual = mcAtual; openQRF(); } });
$("mcQ").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && mcAtual) { e.preventDefault(); credAtual = mcAtual; openQRF(); } });

/* ---------- MINHA CONTA E FACE ID ---------- */
const bioNome = () => ehIOS ? "Face ID" : "biometria";
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function bioSuportado(){ try { return !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } }
function bioAtivo(){ try { const b = JSON.parse(store.get("luminar_bio") || "null"); return !!(b && SES && b.u === SES.id); } catch (e) { return false; } }
async function bioAtivar(){
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: rnd(32), rp: { name: "Luminar DSA", id: location.hostname },
    user: { id: new TextEncoder().encode(SES.id), name: SES.nome, displayName: SES.nome },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
    timeout: 60000, attestation: "none" } });
  store.set("luminar_bio", JSON.stringify({ id: u8ToB64(cred.rawId), u: SES.id }));
}
async function bioVerificar(){
  const b = JSON.parse(store.get("luminar_bio") || "null"); if (!b) return;
  await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, userVerification: "required", timeout: 60000,
    allowCredentials: [{ type: "public-key", id: b64ToU8(b.id), transports: ["internal"] }] } });
}
let travado = false, saiuEm = 0, iniciado = false;
function travar(){
  travado = true; $("bio").hidden = false; $("bioMsg").textContent = "";
  $("bioN").textContent = `Olá, ${primeiro(SES.nome)}!`; $("bioTx").textContent = `Use o ${bioNome()} para abrir o app.`;
  $("bioGo").textContent = `Entrar com ${bioNome()}`; $("lxFab").hidden = true;
  setTimeout(() => desbloquear(true), 300); // tenta abrir o Face ID sozinho; se o iPhone não deixar, fica o botão
}
let desbloqueando = false;
async function desbloquear(auto){
  if (desbloqueando || !travado) return; desbloqueando = true;
  try { await bioVerificar(); travado = false; $("bio").hidden = true; $("lxFab").hidden = view === "mapa"; if (!iniciado) boot(); else refresh(); }
  catch (err) { if (!auto) $("bioMsg").textContent = `Não deu certo. Tente de novo ou entre com o PIN.`; }
  finally { desbloqueando = false; }
}
$("bioGo").addEventListener("click", () => desbloquear(false));
$("bioPin").addEventListener("click", () => { $("bio").hidden = true; travado = false; sairSessao("Digite o seu PIN pessoal."); });
async function abrirConta(){
  if (!SES) return;
  $("contaAv").textContent = iniciais(SES.nome).toUpperCase(); $("contaN").textContent = SES.nome;
  $("contaC").textContent = [SES.cargo, SES.unidade, SES.perfil === "Direção" ? "Direção · app completo" : SES.perfil === "Apoio" ? "Apoio" : "Diretoria"].filter(Boolean).join(" · ");
  $("contaBioT").textContent = `Entrar com ${bioNome()}`; $("contaBioSt").textContent = `Abre o app com ${ehIOS ? "o seu rosto" : "a sua digital"}, sem digitar o PIN.`;
  $("contaBio").checked = bioAtivo(); $("contaBioBox").hidden = !(await bioSuportado());
  $("contaBg").hidden = false; document.body.style.overflow = "hidden"; pushUI();
}
function fecharConta(){ $("contaBg").hidden = true; document.body.style.overflow = ""; }
$("contaBtn").addEventListener("click", abrirConta);
$("contaX").addEventListener("click", fecharConta);
$("contaBg").addEventListener("click", e => { if (e.target === $("contaBg")) fecharConta(); });
$("contaBio").addEventListener("change", async e => {
  if (e.target.checked) { try { await bioAtivar(); toast(`${bioNome()} ligado: na próxima vez o app abre com ${bioNome()}.`); } catch (err) { e.target.checked = false; toast(`Não foi possível ligar o ${bioNome()}.`, true); } }
  else { store.del("luminar_bio"); toast(`${bioNome()} desligado.`); }
});
async function atualizarEu(){
  try {
    const j = await api("eu"); const mudou = j.perfil !== SES.perfil;
    Object.assign(SES, { id: j.id, nome: j.nome, cargo: j.cargo, perfil: j.perfil, unidade: j.unidade, temCracha: j.temCracha });
    store.set("luminar_sessao", JSON.stringify(SES));
    if (mudou) { cacheLimpar(); aplicarPerfil(); go(pode(view) ? view : "inicio"); }
  } catch (e) {}
}

/* ---------- fila de envio (sem sinal) ---------- */
let filaEnviando = false;
function filaUI(){
  const b = $("filaBtn"); if (!b) return;
  const n = filaLer().length;
  b.hidden = !n || !TK; b.classList.toggle("env", filaEnviando);
  b.textContent = filaEnviando ? "Enviando…" : `${n} aguardando envio`;
  b.setAttribute("aria-label", `${n} ${n === 1 ? "item feito" : "itens feitos"} sem sinal, aguardando envio. Toque para tentar agora.`);
}
async function filaEnviar(manual){
  if (filaEnviando || !TK) return;
  let L = filaLer(); if (!L.length) return;
  if (navigator.onLine === false) { if (manual) toast(`Ainda sem sinal. Guardado: ${L.map(x => x.rotulo).join(" · ")}`); return; }
  filaEnviando = true; filaUI();
  let enviados = 0, erros = [];
  try {
    while ((L = filaLer()).length) {
      const it = L[0];
      try { await api(it.action, Object.assign({}, it.data, { __daFila: 1 }), true); enviados++; }
      catch (err) {
        if (err.code === "net") break;           // sem sinal de novo: tenta depois
        if (err.code === "pin") { filaEnviando = false; filaUI(); return; }
        erros.push(`${it.rotulo}: ${err.message}`);
      }
      filaGravar(filaLer().slice(1));
    }
  } finally { filaEnviando = false; filaUI(); }
  if (enviados) { toast(`Internet de volta: ${enviados} ${enviados === 1 ? "item enviado" : "itens enviados"} para a planilha.`); Object.keys(loaded).forEach(k => delete loaded[k]); refresh(); }
  if (erros.length) toast(`Não foi possível enviar ${erros.join(" · ")}`, true);
  else if (manual && !enviados && filaLer().length) toast("Ainda sem sinal. Vou tentar de novo sozinho.");
}
$("filaBtn").addEventListener("click", () => filaEnviar(true));
window.addEventListener("online", () => setTimeout(() => filaEnviar(), 1500));
document.addEventListener("visibilitychange", () => { if (!document.hidden) filaEnviar(); });
setInterval(() => { if (filaLer().length && !document.hidden) filaEnviar(); }, 25000);

/* ---------- mapa sem internet (imagens de satélite do parque) ---------- */
const TILE_SAT = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const offInfo = () => { try { return JSON.parse(store.get("luminar_mapa_off") || "null"); } catch (e) { return null; } };
function offUI(){
  const i = offInfo(), ok = $("mpOffOk"); if (ok) ok.hidden = !i;
  $("offSt").textContent = i ? `Baixado em ${new Date(i.t).toLocaleDateString("pt-BR")} às ${new Date(i.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${i.n} imagens. Pode baixar de novo para atualizar.` : "Ainda não baixado.";
  $("offGo").textContent = i ? "Baixar de novo" : "Baixar mapa do parque";
}
function tilesParque(){
  let s = PARQUE[0] - 0.008, n = PARQUE[0] + 0.008, w = PARQUE[1] - 0.0085, e = PARQUE[1] + 0.0085;
  (pontos || []).forEach(p => { if (Math.abs(p.lat - PARQUE[0]) < 0.02 && Math.abs(p.lng - PARQUE[1]) < 0.02) { s = Math.min(s, p.lat - 0.002); n = Math.max(n, p.lat + 0.002); w = Math.min(w, p.lng - 0.002); e = Math.max(e, p.lng + 0.002); } });
  const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z), ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
  const out = [];
  for (let z = 14; z <= 18; z++) for (let x = tx(w, z); x <= tx(e, z); x++) for (let y = ty(n, z); y <= ty(s, z); y++) out.push(TILE_SAT.replace("{z}", z).replace("{y}", y).replace("{x}", x));
  return out;
}
let offBaixando = false;
async function baixarMapa(){
  if (offBaixando) return;
  if (navigator.onLine === false) { toast("Conecte-se à internet (de preferência Wi-Fi) para baixar o mapa.", true); return; }
  offBaixando = true; const b = $("offGo"); b.disabled = true; $("offBarW").hidden = false;
  const L = tilesParque(); let feitos = 0, falhas = 0;
  try {
    const cache = await caches.open("luminar-tiles-v1");
    let i = 0;
    const um = async () => {
      while (i < L.length) {
        const u = L[i++];
        try {
          if (!(await cache.match(u))) {
            let r; try { r = await fetch(u, { mode: "cors" }); } catch (e) { r = await fetch(u, { mode: "no-cors" }); }
            if (r.ok || r.type === "opaque") await cache.put(u, r); else falhas++;
          }
        } catch (e) { falhas++; }
        feitos++; $("offBar").style.width = Math.round(feitos / L.length * 100) + "%"; $("offSt").textContent = `Baixando… ${feitos} de ${L.length}`;
      }
    };
    await Promise.all([um(), um(), um(), um(), um(), um()]);
    if (falhas > L.length * 0.2) toast(`O download falhou em ${falhas} imagens. Tente de novo com uma internet melhor.`, true);
    else { store.set("luminar_mapa_off", JSON.stringify({ t: Date.now(), n: L.length - falhas })); toast("Mapa do parque baixado. Ele funciona mesmo sem sinal."); }
  } catch (e) { toast("Não consegui guardar o mapa neste celular.", true); }
  finally { offBaixando = false; b.disabled = false; $("offBarW").hidden = true; offUI(); }
}
$("mpOff").addEventListener("click", () => { offUI(); $("offSheetBg").hidden = false; });
$("offX").addEventListener("click", () => { $("offSheetBg").hidden = true; });
$("offSheetBg").addEventListener("click", e => { if (e.target === $("offSheetBg")) $("offSheetBg").hidden = true; });
$("offGo").addEventListener("click", baixarMapa);
// sem sinal, o mapa usa as imagens baixadas (até o zoom 18) e só aumenta a imagem nos zooms maiores
function ajustarZoomOffline(){ if (!camadas.sat) return; const z = navigator.onLine === false ? 18 : 19; if (camadas.sat.options.maxNativeZoom !== z) { camadas.sat.options.maxNativeZoom = z; if (mapa && mapa.hasLayer(camadas.sat)) camadas.sat.redraw(); } }
window.addEventListener("online", ajustarZoomOffline); window.addEventListener("offline", ajustarZoomOffline);

/* ---------- SOS: pedir ajuda à direção ---------- */
let sosPos = null;
function abrirSos(){
  sosPos = minhaPos ? { lat: minhaPos[0], lng: minhaPos[1], acc: 0 } : null;
  $("sosTx").value = ""; $("sosLoc").textContent = sosPos ? "Localização encontrada." : "Procurando a sua localização…";
  $("sosSheetBg").hidden = false; document.body.style.overflow = "hidden";
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => {
    sosPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) };
    $("sosLoc").textContent = sosPos.acc ? `Localização encontrada (precisão de ${sosPos.acc} m).` : "Localização encontrada.";
  }, err => { if (!sosPos) $("sosLoc").textContent = err.code === 1 ? "Sem permissão de localização: o pedido vai sem o local. Diga onde está no detalhe." : "Não achei a localização: diga onde está no detalhe."; }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
}
function fecharSos(){ $("sosSheetBg").hidden = true; document.body.style.overflow = ""; }
$("iSos").addEventListener("click", abrirSos); $("mpSos").addEventListener("click", abrirSos);
$("sosX").addEventListener("click", fecharSos);
$("sosSheetBg").addEventListener("click", e => { if (e.target === $("sosSheetBg")) fecharSos(); });
$("sosForm").addEventListener("submit", async e => {
  e.preventDefault();
  const m = (document.querySelector("input[name=sosM]:checked") || {}).value || "Outro", tx = $("sosTx").value.trim();
  const motivo = m === "Outro" ? (tx || "Precisa de ajuda") : m + (tx ? " · " + tx : "");
  const b = $("sosGo"); b.disabled = true; b.textContent = "Enviando…";
  try {
    const d = Object.assign({ motivo }, sosPos || {});
    const j = await api("sos", d, true);
    fecharSos();
    const n = j.envio && j.envio.entregues;
    toast(n ? `Pedido enviado: ${n} ${n === 1 ? "celular da direção avisado" : "celulares da direção avisados"}. Fique onde está, se puder.` : "Pedido registrado nos avisos da direção. Se for urgente, ligue para um diretor.");
  } catch (err) {
    if (err.code === "fila") { fecharSos(); toast("Sem sinal: o pedido será enviado assim que houver internet. Se for urgente, procure um adulto ou ligue para um diretor.", true); }
    else toast(err.message, true);
  } finally { b.disabled = false; b.textContent = "Enviar pedido de ajuda"; }
});
function coordAviso(a){ const m = String(a.mensagem || "").match(/Local:\s*(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/); return m ? [+m[1], +m[2]] : null; }
$("avList").addEventListener("click", e => {
  const b = e.target.closest("[data-sos-ir]"); if (!b) return;
  const a = avs.find(x => String(x.row) === b.dataset.sosIr), c = a && coordAviso(a); if (!c) return;
  alvoPendente = { tipo: "coord", id: c.join(","), pos: c, nome: (a.titulo || "SOS").replace(/^\W*SOS\s*·\s*/, "SOS · ") };
  go("mapa");
});

/* ---------- ÔNIBUS (46 lugares, banheiro no fundo à esquerda) ---------- */
let onb = null, onbSel = null;
const ONB_FILAS = 12;
const tipoPessoa = p => /diret|conselh|apoio|instrut/i.test((p && (p.categoria || p.cargo)) || "") ? "Diretoria" : "Criança";
function assentosLayout(){
  // fileiras 1–11: 4 lugares (janela, corredor | corredor, janela); fileira 12: 45 e 46 à esquerda + banheiro à direita
  const out = [];
  for (let f = 1; f <= ONB_FILAS; f++) {
    const b = (f - 1) * 4;
    if (f < ONB_FILAS) out.push([b + 1, b + 2, "a", b + 3, b + 4]);
    else out.push([45, 46, "a", "wc"]);
  }
  return out;
}
async function loadOnibus(){ onb = await api("onibus"); renderOnibus(); }
function renderOnibus(){
  const A = {}; ((onb && onb.assentos) || []).forEach(x => { if (x.nome) A[x.n] = x; });
  const q = $("onbQ").value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  let achou = null;
  const seat = n => {
    const x = A[n], cls = x ? (x.tipo === "Diretoria" ? " d" : " c") : "";
    const hit = q && x && x.nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q);
    if (hit && !achou) achou = n;
    return `<button type="button" class="seat${cls}${hit ? " achou" : ""}${x && x.pend ? " pend" : ""}" data-as="${n}" aria-label="Lugar ${n}${x ? ": " + esc(x.nome) + " (" + esc(x.tipo) + ")" : ": livre"}"><span class="n">${n}</span>${x ? `<span class="p">${esc(primeiro(x.nome))}</span>` : ""}</button>`;
  };
  let html = '<div class="frente"><span class="mot"><i></i>Motorista</span><span>Frente · porta ›</span></div>';
  assentosLayout().forEach(f => f.forEach(c => { html += c === "a" ? '<div class="aisle" aria-hidden="true"></div>' : c === "wc" ? '<div class="wc" aria-label="Banheiro">WC · banheiro</div>' : seat(c); }));
  html += '<div class="fundo">Fundo do ônibus</div>';
  $("bus").innerHTML = html;
  const vals = Object.values(A), nc = vals.filter(x => x.tipo !== "Diretoria").length, nd = vals.length - nc;
  $("onbC").textContent = nc; $("onbD").textContent = nd; $("onbL").textContent = 46 - vals.length;
  $("onbHint").textContent = ehDirecao() ? "Toque num lugar para marcar quem senta nele." : "Toque num lugar para ver quem está sentado.";
  const sentados = new Set(vals.map(x => x.nome.toLowerCase()));
  const falta = ((onb && onb.pessoas) || []).filter(p => !sentados.has(p.nome.toLowerCase()));
  $("onbFaltaC").hidden = !falta.length || !ehDirecao();
  $("onbFaltaN").textContent = `(${falta.length})`;
  $("onbFalta").innerHTML = falta.map(p => `<li class="${tipoPessoa(p) === "Diretoria" ? "d" : "c"}">${esc(p.nome)}</li>`).join("");
  $("asLista").innerHTML = falta.map(p => `<option value="${esc(p.nome)}">`).join("");
  if (achou) { const el = document.querySelector(`.seat[data-as="${achou}"]`); if (el) el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  const t = $("tOnib"); if (t && onb) t.textContent = `${vals.length} de 46 lugares marcados`;
}
$("onbQ").addEventListener("input", () => { if (onb) renderOnibus(); });
$("bus").addEventListener("click", e => {
  const b = e.target.closest("[data-as]"); if (!b) return;
  const n = +b.dataset.as, x = ((onb && onb.assentos) || []).find(a => a.n === n && a.nome);
  if (!ehDirecao()) { toast(x ? `Lugar ${n}: ${x.nome} (${x.tipo === "Diretoria" ? "diretoria" : "criança"}).` : `Lugar ${n} está livre.`); return; }
  onbSel = n; $("asT").textContent = `Lugar ${n}`;
  const fila = Math.ceil(n / 4), pos = n >= 45 ? (n === 45 ? "janela" : "corredor") : ([1, 0].includes(n % 4) ? "janela" : "corredor");
  $("asSub").textContent = `Fileira ${n >= 45 ? 12 : fila} · ${pos} · lado ${n < 45 && (n % 4 === 3 || n % 4 === 0) ? "direito" : "esquerdo"}`;
  $("asNome").value = x ? x.nome : "";
  document.querySelector(`input[name=asT][value="${x && x.tipo === "Diretoria" ? "Diretoria" : "Criança"}"]`).checked = true;
  $("asDel").hidden = !x; $("asSheetBg").hidden = false; document.body.style.overflow = "hidden"; setTimeout(() => $("asNome").focus(), 60);
});
$("asNome").addEventListener("change", () => { const p = ((onb && onb.pessoas) || []).find(x => x.nome.toLowerCase() === $("asNome").value.trim().toLowerCase()); if (p) document.querySelector(`input[name=asT][value="${tipoPessoa(p)}"]`).checked = true; });
function fecharAs(){ $("asSheetBg").hidden = true; document.body.style.overflow = ""; }
$("asX").addEventListener("click", fecharAs);
$("asSheetBg").addEventListener("click", e => { if (e.target === $("asSheetBg")) fecharAs(); });
async function gravarAssento(n, nome, tipo){
  const antes = JSON.parse(JSON.stringify(onb));
  // tira a pessoa de outro lugar (cada pessoa ocupa um lugar só)
  onb.assentos = (onb.assentos || []).filter(a => a.n !== n && !(nome && a.nome.toLowerCase() === nome.toLowerCase()));
  if (nome) onb.assentos.push({ n, nome, tipo, pend: true });
  renderOnibus(); fecharAs();
  try { onb = await api("assento", { assento: n, nome, tipo }, true); cacheGravar("onibus", onb); renderOnibus(); toast(nome ? `${primeiro(nome)} no lugar ${n}.` : `Lugar ${n} liberado.`); }
  catch (err) { if (err.code === "fila") { toast(err.message); return; } onb = antes; renderOnibus(); toast(`Não salvou: ${err.message}`, true); }
}
$("asForm").addEventListener("submit", e => {
  e.preventDefault();
  const nome = $("asNome").value.trim().replace(/\s+/g, " "); if (!nome) { toast("Digite o nome de quem senta aqui.", true); return; }
  gravarAssento(onbSel, nome, (document.querySelector("input[name=asT]:checked") || {}).value || "Criança");
});
$("asDel").addEventListener("click", () => gravarAssento(onbSel, "", ""));

/* ---------- BÍBLIA (Bíblia Livre, guardada no celular: funciona sem internet) ---------- */
const BB_ARQ = "biblia/blivre-2018.json";
let BB = null, bbPromessa = null, bbIdx = null, bbPos = { b: 5, c: 0 }, bbAlvo = null, bbVs = null;
try { const p = JSON.parse(store.get("luminar_bb_pos") || "null"); if (p && p.b >= 0) bbPos = p; } catch (e) {}
const bbNorm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function bbCarregar(){
  if (BB) return Promise.resolve(BB);
  if (!bbPromessa) bbPromessa = fetch(BB_ARQ).then(r => { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then(d => (BB = d)).catch(e => { bbPromessa = null; throw e; });
  return bbPromessa;
}
const bbLivro = b => BB.livros[b];
const bbRefTxt = (b, c, v) => `${bbLivro(b)[1]} ${c + 1}${v ? ":" + v : ""}`;
const bbAraUrl = (b, c, v) => `https://www.bible.com/bible/1608/${bbLivro(b)[0]}.${c + 1}${v ? "." + v : ""}.ARA`;
const bbFavs = () => { try { return JSON.parse(store.get("luminar_bb_fav") || "[]"); } catch (e) { return []; } };
const bbFavKey = (b, c, v) => `${b}.${c}.${v}`;
// "Josué 1:9", "js 1 9", "1 Sm 3", "salmo 23" → {b, c, v}
function bbAcharLivro(t){
  const n = bbNorm(t).replace(/\s+/g, "").replace(/\.$/, "");
  if (!n) return -1;
  const L = BB.livros, exato = String(t).toLowerCase().replace(/\s+/g, "").replace(/\.$/, "");
  // com acento primeiro ("Jó" = Jó, "Jo" = João), depois sem acento
  let i = L.findIndex(x => x[1].toLowerCase().replace(/\s+/g, "") === exato || x[2].toLowerCase().replace(/\s+/g, "") === exato);
  if (i < 0) i = L.findIndex(x => bbNorm(x[1]).replace(/\s+/g, "") === n || bbNorm(x[2]).replace(/\s+/g, "") === n);
  if (i < 0 && /^salmo$/.test(n)) i = L.findIndex(x => x[0] === "PSA");
  if (i < 0 && n.length >= 2) i = L.findIndex(x => bbNorm(x[1]).replace(/\s+/g, "").startsWith(n));
  return i;
}
function bbParseRef(q){
  const m = String(q).trim().match(/^([1-3]?\s*[a-zA-ZÀ-ÿ.]+(?:\s+[a-zA-ZÀ-ÿ]+)?)\s*(\d{1,3})(?:\s*[:.,]\s*(\d{1,3})|\s+(\d{1,3}))?$/);
  if (!m) return null;
  const b = bbAcharLivro(m[1]); if (b < 0) return null;
  const c = Math.min(+m[2], bbLivro(b)[3].length) - 1; const v = +(m[3] || m[4] || 0);
  return { b, c, v };
}
async function loadBiblia(){
  bbPlanoRender(); $("bbPlan").hidden = true;
  try { await bbCarregar(); }
  catch (e) { $("bbTxt").innerHTML = '<p class="muted">Não consegui abrir a Bíblia. Conecte-se à internet uma vez para ela ficar guardada no celular.</p>'; return; }
  if (bbAlvo) { bbPos = { b: bbAlvo.b, c: bbAlvo.c }; }
  bbRender(bbAlvo && bbAlvo.v); bbAlvo = null; bbFavRender();
}
function bbRender(vAlvo){
  const L = bbLivro(bbPos.b), cap = L[3][bbPos.c] || [], favs = new Set(bbFavs());
  store.set("luminar_bb_pos", JSON.stringify(bbPos));
  $("bbLivro").textContent = `${L[1]} ${bbPos.c + 1} ▾`;
  $("bbPlan").hidden = L[0] !== "JOS";
  const plano = L[0] === "JOS" && bbPlanoAtivo();
  const lido = plano && bbLidos().includes(bbPos.c + 1);
  $("bbTxt").innerHTML = `<h2>${esc(L[1])} ${bbPos.c + 1}</h2>` + cap.map((t, i) => t ? `<p data-v="${i + 1}" class="${favs.has(bbFavKey(bbPos.b, bbPos.c, i + 1)) ? "fav" : ""}"><sup>${i + 1}</sup>${esc(t)}</p>` : "").join("") +
    (plano ? `<button type="button" class="btn lido-btn" id="bbLido">${lido ? "✓ Capítulo lido (toque para desmarcar)" : "Marcar Josué " + (bbPos.c + 1) + " como lido"}</button>` : "");
  $("bbAra").href = bbAraUrl(bbPos.b, bbPos.c);
  $("bbAnt").disabled = bbPos.b === 0 && bbPos.c === 0;
  $("bbProx").disabled = bbPos.b === BB.livros.length - 1 && bbPos.c === L[3].length - 1;
  const el = vAlvo && document.querySelector(`#bbTxt p[data-v="${vAlvo}"]`);
  if (el) { el.classList.add("alvo"); setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 60); setTimeout(() => el.classList.remove("alvo"), 2500); }
  else if (!vAlvo) window.scrollTo({ top: 0 });
}
function bbIr(delta){
  let { b, c } = bbPos; c += delta;
  if (c < 0) { if (b === 0) return; b--; c = bbLivro(b)[3].length - 1; }
  else if (c >= bbLivro(b)[3].length) { if (b === BB.livros.length - 1) return; b++; c = 0; }
  bbPos = { b, c }; bbRender();
}
$("bbAnt").addEventListener("click", () => bbIr(-1));
$("bbProx").addEventListener("click", () => bbIr(1));
// tamanho da letra
let bbZ = +(store.get("luminar_bb_z") || 1);
const bbZoom = d => { bbZ = Math.min(1.6, Math.max(0.8, Math.round((bbZ + d) * 10) / 10)); store.set("luminar_bb_z", String(bbZ)); $("bbTxt").style.setProperty("--bbz", bbZ); };
bbZoom(0);
$("bbMenos").addEventListener("click", () => bbZoom(-0.1)); $("bbMais").addEventListener("click", () => bbZoom(0.1));
// escolher livro e capítulo
function bbGradeLivros(){
  const btn = (x, i) => `<button type="button" data-bl="${i}"${i === bbPos.b ? ' class="atual"' : ""}>${esc(x[1])}</button>`;
  $("bbLivT").textContent = "Escolha o livro";
  $("bbGrade").innerHTML = `<h4>Antigo Testamento</h4><div class="bb-gr nomes">${BB.livros.slice(0, 39).map((x, i) => btn(x, i)).join("")}</div><h4>Novo Testamento</h4><div class="bb-gr nomes">${BB.livros.slice(39).map((x, i) => btn(x, i + 39)).join("")}</div>`;
}
$("bbLivro").addEventListener("click", async () => { try { await bbCarregar(); } catch (e) { return; } bbGradeLivros(); $("bbLivBg").hidden = false; });
$("bbGrade").addEventListener("click", e => {
  const l = e.target.closest("[data-bl]"), c = e.target.closest("[data-bc]");
  if (l) { const b = +l.dataset.bl, n = bbLivro(b)[3].length; if (n === 1) { bbPos = { b, c: 0 }; $("bbLivBg").hidden = true; bbRender(); return; }
    $("bbLivT").textContent = bbLivro(b)[1]; $("bbGrade").innerHTML = `<div class="bb-gr caps">${Array.from({ length: n }, (_, i) => `<button type="button" data-bc="${b}.${i}">${i + 1}</button>`).join("")}</div>`; return; }
  if (c) { const [b, k] = c.dataset.bc.split(".").map(Number); bbPos = { b, c: k }; $("bbLivBg").hidden = true; bbRender(); }
});
$("bbLivX").addEventListener("click", () => { $("bbLivBg").hidden = true; });
$("bbLivBg").addEventListener("click", e => { if (e.target === $("bbLivBg")) $("bbLivBg").hidden = true; });
// versículo: favoritar, copiar, ler na ARA
$("bbTxt").addEventListener("click", e => {
  if (e.target.closest("#bbLido")) { bbMarcarLido(bbPos.c + 1); bbRender(); bbPlanoRender(); return; }
  const p = e.target.closest("p[data-v]"); if (!p) return;
  const v = +p.dataset.v; bbVs = { b: bbPos.b, c: bbPos.c, v };
  $("bbVsT").textContent = bbRefTxt(bbVs.b, bbVs.c, v);
  $("bbVsTx").textContent = bbLivro(bbVs.b)[3][bbVs.c][v - 1];
  $("bbVsFav").textContent = bbFavs().includes(bbFavKey(bbVs.b, bbVs.c, v)) ? "★ Tirar dos favoritos" : "☆ Favoritar";
  $("bbVsAra").href = bbAraUrl(bbVs.b, bbVs.c, v);
  $("bbVsBg").hidden = false;
});
const bbVsFechar = () => { $("bbVsBg").hidden = true; };
$("bbVsX").addEventListener("click", bbVsFechar);
$("bbVsBg").addEventListener("click", e => { if (e.target === $("bbVsBg")) bbVsFechar(); });
$("bbVsFav").addEventListener("click", () => {
  const k = bbFavKey(bbVs.b, bbVs.c, bbVs.v), f = bbFavs(), i = f.indexOf(k);
  if (i >= 0) f.splice(i, 1); else f.unshift(k);
  store.set("luminar_bb_fav", JSON.stringify(f.slice(0, 200))); bbVsFechar(); bbRender(); bbFavRender();
  toast(i >= 0 ? "Tirado dos favoritos." : "Guardado nos favoritos.");
});
$("bbVsCop").addEventListener("click", async () => {
  const t = `“${bbLivro(bbVs.b)[3][bbVs.c][bbVs.v - 1]}” — ${bbRefTxt(bbVs.b, bbVs.c, bbVs.v)} (BLIVRE)`;
  try { await navigator.clipboard.writeText(t); toast("Versículo copiado."); } catch (e) { toast("Não consegui copiar neste celular.", true); }
  bbVsFechar();
});
function bbFavRender(){
  const f = bbFavs(); $("bbFavC").hidden = !f.length || !BB;
  if (!BB || !f.length) return;
  $("bbFav").innerHTML = f.slice(0, 30).map(k => { const [b, c, v] = k.split(".").map(Number); const t = (bbLivro(b)[3][c] || [])[v - 1] || "";
    return `<li data-ir="${k}"><b>${esc(bbRefTxt(b, c, v))}</b>${esc(t.length > 110 ? t.slice(0, 110) + "…" : t)}</li>`; }).join("");
}
$("bbFav").addEventListener("click", e => { const li = e.target.closest("[data-ir]"); if (!li) return; const [b, c, v] = li.dataset.ir.split(".").map(Number); bbPos = { b, c }; bbRender(v); });
// busca: referência ou palavras
let bbBuscaT;
$("bbQ").addEventListener("input", () => { clearTimeout(bbBuscaT); bbBuscaT = setTimeout(bbBuscar, 250); });
$("bbQ").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(bbBuscaT); bbBuscar(true); } });
async function bbBuscar(enter){
  const q = $("bbQ").value.trim(), R = $("bbRes");
  if (q.length < 2) { R.hidden = true; return; }
  try { await bbCarregar(); } catch (e) { return; }
  const ref = bbParseRef(q);
  if (ref && (enter || /\d/.test(q))) {
    R.hidden = false;
    R.innerHTML = `<ul><li data-ref="${ref.b}.${ref.c}.${ref.v}"><b>Ir para ${esc(bbRefTxt(ref.b, ref.c, ref.v))}</b>${ref.v ? esc((bbLivro(ref.b)[3][ref.c] || [])[ref.v - 1] || "") : "Abrir o capítulo"}</li></ul>`;
    if (enter) { bbPos = { b: ref.b, c: ref.c }; R.hidden = true; $("bbQ").value = ""; bbRender(ref.v); }
    return;
  }
  if (!bbIdx) { bbIdx = []; BB.livros.forEach((L, b) => L[3].forEach((cap, c) => cap.forEach((t, v) => { if (t) bbIdx.push([b, c, v + 1, bbNorm(t)]); }))); }
  const pal = bbNorm(q).split(/\s+/).filter(w => w.length > 1);
  if (!pal.length) { R.hidden = true; return; }
  const achados = [];
  for (const x of bbIdx) { if (pal.every(w => x[3].includes(w))) { achados.push(x); if (achados.length >= 60) break; } }
  R.hidden = false;
  if (!achados.length) { R.innerHTML = `<p class="muted" style="margin:0">Nada encontrado para “${esc(q)}”.</p>`; return; }
  const marca = t => { let h = esc(t); pal.forEach(w => { h = h.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").split("").map(ch => ({ a: "[aáàâã]", e: "[eéê]", i: "[ií]", o: "[oóôõ]", u: "[uúü]", c: "[cç]" }[ch] || ch)).join("")})`, "gi"), "<mark>$1</mark>"); }); return h; };
  R.innerHTML = `<p class="muted" style="margin:0 0 6px;font-size:13px">${achados.length >= 60 ? "Primeiros 60 resultados" : achados.length + (achados.length === 1 ? " resultado" : " resultados")}</p><ul>${achados.map(([b, c, v]) => `<li data-ref="${b}.${c}.${v}"><b>${esc(bbRefTxt(b, c, v))}</b>${marca(bbLivro(b)[3][c][v - 1])}</li>`).join("")}</ul>`;
}
$("bbRes").addEventListener("click", e => { const li = e.target.closest("[data-ref]"); if (!li) return; const [b, c, v] = li.dataset.ref.split(".").map(Number); bbPos = { b, c }; $("bbRes").hidden = true; $("bbQ").value = ""; bbRender(v); });
// abrir a Bíblia direto num versículo (Início, Lactea, plano)
function bbAbrir(b, c, v){ bbAlvo = { b, c, v }; if (view === "biblia" && BB) { bbPos = { b, c }; bbRender(v); bbAlvo = null; } else go("biblia"); }

/* plano de leitura: Josué até o Campori (24 capítulos, 26/12 a 10/01) */
const BB_PLANO = { ini: "2026-12-26", dias: 16, caps: 24 };
const bbLidos = () => { try { return JSON.parse(store.get("luminar_bb_plano") || "[]"); } catch (e) { return []; } };
function bbMarcarLido(n){ const l = bbLidos(), i = l.indexOf(n); if (i >= 0) l.splice(i, 1); else l.push(n); store.set("luminar_bb_plano", JSON.stringify(l)); }
const bbDia = () => Math.floor((new Date(today() + "T12:00:00") - new Date(BB_PLANO.ini + "T12:00:00")) / 864e5);
const bbPlanoAtivo = () => true;
function bbCapsDoDia(d){ const a = Math.floor(d * BB_PLANO.caps / BB_PLANO.dias) + 1, z = Math.floor((d + 1) * BB_PLANO.caps / BB_PLANO.dias); return [a, Math.max(a, z)]; }
function bbPlanoTexto(){
  const d = bbDia(), lidos = bbLidos().length;
  if (lidos >= BB_PLANO.caps) return { titulo: "Plano concluído! 🎉", sub: "Você leu o livro de Josué inteiro. Que Deus vá com você ao Campori.", ler: 1 };
  if (d < 0) return { titulo: "Plano começa amanhã", sub: "Josué até o Campori: 24 capítulos em 16 dias, 1 ou 2 por dia.", ler: 1 };
  if (d >= BB_PLANO.dias) { const falta = Array.from({ length: BB_PLANO.caps }, (_, i) => i + 1).find(n => !bbLidos().includes(n)); return { titulo: "Reta final", sub: `Faltam ${BB_PLANO.caps - lidos} capítulos. Continue em Josué ${falta}.`, ler: falta }; }
  const [a, z] = bbCapsDoDia(d);
  return { titulo: `Hoje: Josué ${a}${z > a ? "–" + z : ""}`, sub: `Dia ${d + 1} de ${BB_PLANO.dias} · ${lidos} de ${BB_PLANO.caps} capítulos lidos`, ler: a, hoje: [a, z] };
}
function bbPlanoRender(){
  const t = bbPlanoTexto(), lidos = new Set(bbLidos());
  $("bbPlan").innerHTML = `<h2>Plano: Josué até o Campori</h2><p><b>${esc(t.titulo)}</b> · ${esc(t.sub)}</p><div class="bb-chips">${Array.from({ length: BB_PLANO.caps }, (_, i) => i + 1).map(n => `<button type="button" data-pc="${n}" class="${lidos.has(n) ? "lido" : ""}${t.hoje && n >= t.hoje[0] && n <= t.hoje[1] ? " hoje" : ""}" aria-label="Josué ${n}${lidos.has(n) ? ", lido" : ""}">${n}</button>`).join("")}</div><button type="button" class="btn" data-pler="${t.ler}">Ler Josué ${t.ler}</button>`;
  const ip = $("iPlano"); if (ip) ip.textContent = `${t.titulo} · plano de leitura ›`;
}
$("bbPlan").addEventListener("click", async e => {
  const c = e.target.closest("[data-pc], [data-pler]"); if (!c) return;
  const n = +(c.dataset.pc || c.dataset.pler);
  try { await bbCarregar(); } catch (err) { return; }
  bbPos = { b: BB.livros.findIndex(x => x[0] === "JOS"), c: n - 1 }; bbRender();
  $("bbTxt").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("iVerso").addEventListener("click", e => { if (e.target.closest("#iPlano")) { go("biblia"); return; } bbAbrir(5, 0, 9); });
// deixa a Bíblia guardada no celular logo depois de entrar (sem atrapalhar o resto)
function bbPreparar(){ const f = () => fetch(BB_ARQ).catch(() => {}); ("requestIdleCallback" in window) ? requestIdleCallback(f, { timeout: 8000 }) : setTimeout(f, 5000); }

/* referências bíblicas nas respostas da Lactea viram links */
const BB_NOMES = "Gênesis|Genesis|Êxodo|Exodo|Levítico|Levitico|Números|Numeros|Deuteronômio|Deuteronomio|Josué|Josue|Juízes|Juizes|Rute|[1-2] ?Samuel|[1-2] ?Reis|[1-2] ?Crônicas|[1-2] ?Cronicas|Esdras|Neemias|Ester|Jó|Salmos?|Provérbios|Proverbios|Eclesiastes|Cânticos|Canticos|Cantares|Isaías|Isaias|Jeremias|Lamentações|Lamentacoes|Ezequiel|Daniel|Oseias|Oséias|Joel|Amós|Amos|Obadias|Jonas|Miqueias|Miquéias|Naum|Habacuque|Sofonias|Ageu|Zacarias|Malaquias|Mateus|Marcos|Lucas|João|Joao|Atos|Romanos|[1-2] ?Coríntios|[1-2] ?Corintios|Gálatas|Galatas|Efésios|Efesios|Filipenses|Colossenses|[1-2] ?Tessalonicenses|[1-2] ?Timóteo|[1-2] ?Timoteo|Tito|Filemom|Hebreus|Tiago|[1-2] ?Pedro|[1-3] ?João|Judas|Apocalipse";
const BB_RE = new RegExp(`\\b(${BB_NOMES}) (\\d{1,3})(?::(\\d{1,3})(?:[-–]\\d{1,3})?)?`, "g");
function bbLinkar(html){ return html.replace(BB_RE, (m, livro, c, v) => `<a class="bbref" data-bbref="${esc(livro)}|${c}|${v || 0}">${m}</a>`); }
$("lxBody").addEventListener("click", async e => {
  const a = e.target.closest("[data-bbref]"); if (!a) return;
  e.preventDefault();
  try { await bbCarregar(); } catch (err) { toast("A Bíblia ainda não está guardada neste celular.", true); return; }
  const [livro, c, v] = a.dataset.bbref.split("|"); const b = bbAcharLivro(livro); if (b < 0) return;
  $("lx").hidden = true; document.body.style.overflow = "";
  bbAbrir(b, Math.min(+c, bbLivro(b)[3].length) - 1, +v);
});

/* ---------- MENU: tela central com todas as funções ---------- */
const SVGI = (d, s) => `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MI = Object.assign({}, ICON, {
  crono: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6"/>',
  mapa: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  barracas: '<path d="M12 3L2 20h20L12 3z"/><path d="M12 3v17"/><path d="M12 20l-4-7"/>',
  crachas: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v3h6V3"/><circle cx="12" cy="11" r="2.5"/><path d="M8 17c.6-1.8 2-2.7 4-2.7s3.4.9 4 2.7"/>',
  lancar: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>',
  painel: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  camisetas: '<path d="M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3c-.5 1.7-2 3-4 3s-3.5-1.3-4-3z"/>',
  panorama: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6 4"/>',
  docs: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8.5 15l2 2 4-4"/>',
  plano: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5z"/><path d="M9 9l2 2 4-4"/>',
  lactea: '<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)"/><circle cx="12" cy="12" r="2"/>',
  presenca: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5 1.6 0 3 .5 4.1 1.4"/><path d="M15 17l2 2 4-4"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  pendentes: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M8.5 16.5h.01"/>'
});
const MN_COR = { campori: "#FFFFFF", pessoas: "#6CB8FF", fe: "#B9A3FF", gestao: "#5ED3A8" };
const MN_ITENS = [
  { k: "crono", nome: "Cronograma", cat: "campori", pal: "agenda datas compromissos reunião calendário" },
  { k: "evento", nome: "Evento", cat: "campori", pal: "programação campori horários" },
  { k: "provas", nome: "Provas", cat: "campori", pal: "dsa ensaio responsáveis portas" },
  { k: "mapa", nome: "Mapa", cat: "campori", pal: "parque peão rota localização gps" },
  { k: "onibus", nome: "Ônibus", cat: "campori", pal: "lugares assentos viagem banco" },
  { k: "barracas", nome: "Barracas", cat: "campori", pal: "barraca dormir acampamento" },
  { k: "cozinha", nome: "Cozinha", cat: "campori", pal: "refeição cardápio comida almoço jantar restrição" },
  { k: "checklist", nome: "Checklist", cat: "campori", pal: "mochila o que levar lista bagagem" },
  { k: "unidade", nome: "Presença", nomeEq: "Unidade", cat: "pessoas", pal: "chamada unidade presença desbravadores" },
  { k: "crachas", nome: "Crachás", cat: "pessoas", pal: "credencial qr foto membros" },
  { k: "cracha", nome: "Crachá", cat: "pessoas", pal: "credencial qr meu crachá" },
  { k: "docs", nome: "Documentos", cat: "pessoas", pal: "autorização pais ficha saúde médica" },
  { k: "acessos", nome: "Acessos", cat: "pessoas", pal: "pin perfil login usuários" },
  { k: "avisos", nome: "Avisos", cat: "pessoas", pal: "notificação push mensagem lembrete" },
  { k: "biblia", nome: "Bíblia", cat: "fe", pal: "versículo leitura almeida josué" },
  { k: "plano", nome: "Plano", cat: "fe", pal: "leitura josué plano diário" },
  { k: "lactea", nome: "Lactea", cat: "fe", pal: "ia inteligência artificial perguntar ajuda" },
  { k: "lancar", nome: "Lançamentos", cat: "gestao", pal: "pagamento pix lançar dinheiro parcela" },
  { k: "pendentes", nome: "Pendentes", cat: "gestao", pal: "pendentes devedores cobrança quem deve falta pagar lembrete" },
  { k: "painel", nome: "Financeiro", cat: "gestao", pal: "painel arrecadação meta pagamentos devedores balancete" },
  { k: "camisetas", nome: "Camisetas", cat: "gestao", pal: "camiseta tamanho uniforme" },
  { k: "panorama", nome: "Panorama", cat: "gestao", pal: "dashboard resumo geral indicadores prontidão" }
];
const MN_CATS = [["campori", "Campori"], ["pessoas", "Pessoas"], ["fe", "Fé"], ["gestao", "Gestão"]];
const MN_AT = { "Direção": ["panorama", "lancar", "pendentes", "unidade"], "Diretoria": ["unidade", "biblia", "checklist", "evento"], "Apoio": ["cozinha", "biblia", "checklist", "evento"] };
const MN_ACOES = [
  { t: "Marcar lugar no ônibus", sub: "Ação rápida · só a direção", k: "onibus", ir: "onibus", pal: "onibus ônibus lugar assento marcar", dir: 1 },
  { t: "Procurar pessoa no ônibus", sub: "Ação rápida · ex.: Ana", k: "busca", ir: "onibusBusca", pal: "onibus ônibus procurar pessoa onde senta" },
  { t: "Mandar aviso para todos", sub: "Ação rápida · notificação no celular", k: "avisos", ir: "avisos", pal: "aviso mandar notificar push lembrete", dir: 1 },
  { t: "Lançar um pagamento", sub: "Ação rápida · Pix recebido", k: "lancar", ir: "lancar", pal: "lançar pagamento pix", dir: 1 },
  { t: "Fazer a chamada", sub: "Ação rápida · presença da unidade", k: "presenca", ir: "unidade", pal: "chamada presença" },
  { t: "Pedir ajuda (SOS)", sub: "Avisa a direção na hora", k: "avisos", ir: "sos", pal: "sos ajuda emergência socorro perdido" },
  { t: "Marcar autorização ou ficha", sub: "Documentos obrigatórios", k: "docs", ir: "docs", pal: "autorização ficha saúde documento", dir: 1 }
];
const mnPode = it => it.k === "pendentes" ? pode("painel") : it.k === "plano" || it.k === "lactea" ? true : it.k === "cracha" ? !ehDirecao() && pode("cracha") : it.k === "crachas" ? ehDirecao() : pode(it.k);
const mnNome = it => !ehDirecao() && it.nomeEq ? it.nomeEq : it.nome;
function mnMeta(k){
  try {
    if (k === "onibus") { const o = cacheLer("onibus"); if (!o) return ""; const n = (o.assentos || []).filter(x => x.nome).length; if (ehDirecao()) return `${n}/46`; const eu = (o.assentos || []).find(x => normTxt(x.nome) === normTxt(SES && SES.nome)); return eu ? `lugar ${eu.n}` : ""; }
    if (k === "crono") { const c = (cacheLer("inicio") || {}).cronograma || []; const n = c.filter(x => x.data && x.data >= today()).length; return n ? `${n} próximo${n > 1 ? "s" : ""}` : ""; }
    if (k === "plano") { const t = bbPlanoTexto(); return t.hoje ? `Josué ${t.hoje[0]}` : ""; }
    if (k === "barracas") { const b = (cacheLer("inicio") || {}).barracas; return b ? `${b.semBarraca} sem` : ""; }
    if (k === "checklist") { const mo = mochila(); return mo.t ? `${mo.n} de ${mo.t}` : ""; }
    if (k === "lactea") return "IA";
    if (k === "pendentes") { const d = cacheLer("pendentes"); return d && d.pessoas ? `${d.pessoas.length} pessoas` : ""; }
    if (k === "panorama") return "geral";
    if (k === "docs") { const d = (cacheLer("documentos") || {}).docs; if (!d) return ""; const n = d.filter(x => docPend(x)).length; return n ? `${n} pend.` : "em dia"; }
    if (k === "unidade" && ehDirecao()) { const u = cacheLer("unidade"); const r = u && u.resumoChamada; if (!r) return ""; const f = r.filter(x => x.presentes != null); return f.length ? `${f.reduce((a, x) => a + x.presentes, 0)}/${f.reduce((a, x) => a + x.total, 0)}` : ""; }
    if (k === "acessos") { const a = cacheLer("acessos"); return a && a.acessos ? String(a.acessos.length) : ""; }
  } catch (e) {}
  return "";
}
function mnTile(it, extraCls){
  const cor = MN_COR[it.cat], m = mnMeta(it.k);
  return `<button type="button" data-mn="${it.k}"><span class="c" style="background:${cor};box-shadow:0 6px 16px ${cor}40">${SVGI(MI[it.k] || MI.busca, 23)}</span><b>${esc(mnNome(it))}</b>${m ? `<small>${esc(m)}</small>` : ""}</button>`;
}
function loadMenu(){
  const p = perfil() || "Diretoria";
  $("mnNome").textContent = SES ? primeiro(SES.nome) || "Menu" : "Menu";
  $("mnSub").textContent = SES ? [SES.cargo, SES.unidade].filter(Boolean).join(" · ") : "";
  $("mnPf").textContent = p;
  const at = (MN_AT[p] || MN_AT.Diretoria).map(k => MN_ITENS.find(i => i.k === k)).filter(i => i && mnPode(i));
  $("mnAt").innerHTML = at.map(it => { const m = mnMeta(it.k); return `<button type="button" data-mn="${it.k}"><span class="c">${SVGI(MI[it.k], 26)}</span><b>${esc(mnNome(it))}</b>${m ? `<small>${esc(m)}</small>` : ""}</button>`; }).join("");
  $("mnBlocos").innerHTML = MN_CATS.map(([c, nome]) => {
    const L = MN_ITENS.filter(i => i.cat === c && mnPode(i)); if (!L.length) return "";
    return `<section class="mn-b" aria-label="${nome}"><div class="mn-bh"><i style="background:${MN_COR[c]}"></i><h2>${nome}</h2><span>${L.length} ${L.length > 1 ? "funções" : "função"}</span></div><div class="mn-g">${L.map(i => mnTile(i)).join("")}</div></section>`;
  }).join("");
  mnRecentes(); mnBuscar();
}
const mnRecLer = () => { try { return JSON.parse(store.get("luminar_mn_rec") || "[]"); } catch (e) { return []; } };
function mnRecentes(){ const r = mnRecLer(); $("mnRecS").hidden = !r.length; $("mnRec").innerHTML = r.map(t => `<button type="button" data-mnq="${esc(t)}">${esc(t)}</button>`).join(""); }
function mnGuardar(q){ q = String(q || "").trim(); if (q.length < 2) return; const r = mnRecLer().filter(x => normTxt(x) !== normTxt(q)); r.unshift(q); store.set("luminar_mn_rec", JSON.stringify(r.slice(0, 5))); }
const mnMarca = (t, q) => { const n = normTxt(t), i = q ? n.indexOf(q) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); };
let mnBbPedido = false;
function mnBuscar(){
  const raw = $("mnQ").value, q = normTxt(raw).trim();
  $("mnQx").hidden = !raw; $("mnBusca").hidden = !q; $("mnTudo").hidden = !!q;
  if (!q) return;
  const res = [];
  if (typeof BB !== "undefined" && BB) { const r = bbParseRef(raw); if (r) res.push({ html: `<button type="button" data-mnbb="${r.b}.${r.c}.${r.v}"><span class="c">${SVGI(MI.biblia, 21)}</span><span class="t"><b>Abrir ${esc(bbLivro(r.b)[1])} ${r.c + 1}${r.v ? ":" + r.v : ""}</b><small>Bíblia · funciona sem internet</small></span><span class="ar">›</span></button>` }); }
  else if (/\d/.test(raw) && !mnBbPedido) { mnBbPedido = true; bbCarregar().then(() => { if (view === "menu") mnBuscar(); }).catch(() => {}); }
  MN_ITENS.filter(mnPode).forEach(it => { const nm = mnNome(it), alvo = normTxt(nm + " " + it.pal); if (alvo.includes(q) || q.split(/\s+/).every(w => alvo.includes(w))) res.push({ pr: normTxt(nm).startsWith(q) ? 0 : 1, html: `<button type="button" data-mn="${it.k}"><span class="c" style="background:${MN_COR[it.cat]}">${SVGI(MI[it.k], 21)}</span><span class="t"><b>${mnMarca(nm, q)}</b><small>${MN_CATS.find(c => c[0] === it.cat)[1]}${mnMeta(it.k) ? " · " + esc(mnMeta(it.k)) : ""}</small></span><span class="ar">›</span></button>` }); });
  MN_ACOES.filter(a => (!a.dir || ehDirecao()) && (a.ir === "sos" || a.ir === "onibusBusca" ? pode("onibus") || a.ir === "sos" : pode(a.ir))).forEach(a => { const alvo = normTxt(a.t + " " + a.pal); if (q.split(/\s+/).every(w => alvo.includes(w))) res.push({ pr: 2, html: `<button type="button" data-mnacao="${a.ir}"><span class="c">${SVGI(MI[a.k], 21)}</span><span class="t"><b>${mnMarca(a.t, q)}</b><small>${esc(a.sub)}</small></span><span class="ar">›</span></button>` }); });
  res.sort((a, b) => (a.pr ?? -1) - (b.pr ?? -1));
  $("mnBuscaN").textContent = res.length ? `${res.length} resultado${res.length > 1 ? "s" : ""}` : "";
  $("mnRes").innerHTML = res.length ? res.map(r => `<li>${r.html}</li>`).join("") : `<li><p class="mn-vz">Nada encontrado para “${esc(raw.trim())}”. Tente outra palavra, como “ônibus” ou “presença”.</p></li>`;
}
function mnAbrir(k){
  if (k === "lactea") { lxOpen(); return; }
  if (k === "pendentes") { pAba = "pend"; if (view === "painel") pAbaIr("pend"); else { go("painel"); setTimeout(() => { if (view === "painel") pAbaIr("pend"); }, 60); } return; }
  if (k === "plano") { const t = bbPlanoTexto(); bbCarregar().then(() => { const b = BB.livros.findIndex(x => x[0] === "JOS"); bbAbrir(b, (t.ler || 1) - 1, 0); }).catch(() => go("biblia")); return; }
  go(k);
}
$("mnQ").addEventListener("input", mnBuscar);
$("mnQ").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); mnGuardar($("mnQ").value); const b = $("mnRes").querySelector("button"); if (b) b.click(); } });
$("mnQx").addEventListener("click", () => { $("mnQ").value = ""; mnBuscar(); $("mnQ").focus(); });
$("v-menu").addEventListener("click", e => {
  const r = e.target.closest("[data-mnq]"); if (r) { $("mnQ").value = r.dataset.mnq; mnBuscar(); return; }
  const fromBusca = !!e.target.closest("#mnRes"); if (fromBusca) mnGuardar($("mnQ").value);
  const b = e.target.closest("[data-mn]"); if (b) { mnAbrir(b.dataset.mn); return; }
  const bb = e.target.closest("[data-mnbb]"); if (bb) { const [x, c, v] = bb.dataset.mnbb.split(".").map(Number); bbAbrir(x, c, v); return; }
  const a = e.target.closest("[data-mnacao]"); if (!a) return;
  const ir = a.dataset.mnacao;
  if (ir === "sos") abrirSos();
  else if (ir === "onibusBusca") { go("onibus"); setTimeout(() => $("onbQ").focus(), 350); }
  else go(ir);
});

/* ---------- PANORAMA (direção): visão geral, Lactea, previsão, documentos e modo Dia do Campori ---------- */
const PN_ACOES = ["inicio", "painel", "pagamentos", "camisetas", "barracas", "onibus", "provas", "unidade", "documentos", "avisos", "cozinha", "evento"];
let PN = {}, pnAba = "geral", pnPrevia = false, pnSeq = 0, pnPronto = false;
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const docPend = x => (/desbrav/i.test(x.categoria || "") && !x.autorizacao) || !x.ficha;
function pnAnel(p, cor, tam, esp, txt, fs){
  p = Math.max(0, Math.min(100, Math.round(p || 0)));
  return `<div class="pn-anel" style="width:${tam}px;height:${tam}px"><svg width="${tam}" height="${tam}" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="${esp}"/><circle cx="18" cy="18" r="15.9" fill="none" stroke="${cor}" stroke-width="${esp}" stroke-linecap="round" stroke-dasharray="${p} 100" transform="rotate(-90 18 18)"/></svg>${txt ? `<span style="font-size:${fs || 13}px">${p}%</span>` : ""}</div>`;
}
const pnData = s => { s = String(s || "").trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]); m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]); return null; };
async function pnBuscar(forcar){
  const seq = ++pnSeq;
  PN_ACOES.forEach(a => { const c = cacheLer(a); if (c) PN[a] = c; });
  const temCache = PN_ACOES.some(a => PN[a]);
  if (temCache) pnDesenhar();
  const v = await versaoServidor(forcar), m = cacheMeta("panorama");
  if (!forcar && temCache && v && m && m.v === v && Date.now() - m.t < CACHE_MAX && PN_ACOES.every(a => PN[a])) { if (!pnPronto) { pnPronto = true; if (view === "panorama") pnDesenhar(); } return; }
  const r = await Promise.allSettled(PN_ACOES.map(a => api(a)));
  if (seq !== pnSeq) return;
  let falhou = 0;
  r.forEach((x, i) => { if (x.status === "fulfilled") PN[PN_ACOES[i]] = x.value; else falhou++; });
  if (!falhou && v) cacheMetaGravar("panorama", v);
  pnPronto = true;
  if (view === "panorama") pnDesenhar();
  if (falhou === r.length) { const e = r[0].reason; if (e && e.code !== "pin") toast(temCache ? "Sem internet: mostrando os últimos dados salvos." : e.message, !temCache); }
}
async function loadPanorama(){ if (!ehDirecao()) { go("inicio"); return; } await pnBuscar(frescoProx); }
function pnSaida(){
  const c = ((PN.inicio || {}).cronograma || []), s = c.find(x => x.tipo === "Saída" && x.data);
  return s ? { data: s.data, hora: s.hora || "", dt: toDate(s.data, s.hora) } : null;
}
function pnFimEvento(sa){
  const ev = ((PN.evento || {}).itens || []).map(x => x.data).filter(Boolean).sort();
  if (ev.length) return ev[ev.length - 1];
  if (!sa) return null; const d = toDate(sa.data); d.setDate(d.getDate() + 6); return d.toISOString().slice(0, 10);
}
const pnModoCampori = () => { const sa = pnSaida(); if (!sa) return false; const h = today(), fim = pnFimEvento(sa); return h >= sa.data && (!fim || h <= fim); };
function pnCalc(){
  const P = PN.painel || {}, st = (P.situacao || []), tot = st.filter(x => COLS[x.nome]).reduce((a, x) => a + num(x.total), 0);
  const q = st.filter(x => /quitado|isento/i.test(x.nome)).reduce((a, x) => a + num(x.total), 0);
  const meta = num(P.meta), pago = num(P.pago);
  const cam = (PN.camisetas || {}).pessoas || [], camP = cam.filter(camPaga).length;
  const B = PN.barracas || {}, ocup = new Set(); (B.barracas || []).filter(x => x.uso !== "Reservada").forEach(x => (x.ocupantes || []).forEach(n => ocup.add(n)));
  const bp = B.pessoas || [], semB = bp.filter(p => !ocup.has(p.nome));
  const O = PN.onibus || {}, asn = (O.assentos || []).filter(x => x.nome), naoOnib = (O.pessoas || []).filter(p => !asn.some(a => normTxt(a.nome) === normTxt(p.nome)));
  const pv = ((PN.provas || {}).itens || []).filter(x => /^prova/i.test(x.tipo)), pvOk = pv.filter(x => (x.responsaveis || []).length);
  const D = (PN.documentos || {}).docs || [], des = D.filter(x => /desbrav/i.test(x.categoria || "")), aut = des.filter(x => x.autorizacao).length, fic = D.filter(x => x.ficha).length;
  const R = (PN.unidade || {}).resumoChamada || [];
  const sa = pnSaida(), dias = sa ? Math.max(0, Math.ceil((sa.dt - new Date()) / 864e5)) : null;
  // arrecadação: semanas acumuladas a partir dos lançamentos; previsão no ritmo das últimas 4 semanas
  const L = ((PN.pagamentos || {}).lancamentos || []).map(r => ({ d: pnData(r.data), v: num(r.valor) })).filter(x => x.d && x.v > 0);
  const hoje = new Date(); hoje.setHours(23, 59, 59);
  const semanas = [];
  for (let i = 8; i >= 0; i--) { const lim = new Date(hoje - i * 7 * 864e5); semanas.push(L.filter(x => x.d > lim).reduce((a, x) => a + x.v, 0)); }
  const serie = semanas.map(s => meta ? Math.max(0, (pago - s) / meta * 100) : 0);
  const ult4 = L.filter(x => x.d > new Date(hoje - 28 * 864e5)).reduce((a, x) => a + x.v, 0) / 4;
  const sem = dias != null ? dias / 7 : 0;
  const prev = meta ? Math.min(150, (pago + ult4 * sem) / meta * 100) : 0;
  const precisa = meta && sem > 0 ? Math.max(0, (meta - pago) / meta * 100 / sem) : 0;
  const ind = { arrec: pct(pago, meta), quit: pct(q, tot), cam: pct(camP, cam.length), barr: pct(bp.length - semB.length, bp.length), onib: pct(asn.length, Math.min(46, (O.pessoas || []).length || 46)), aut: pct(aut, des.length), fic: pct(fic, D.length), prov: pct(pvOk.length, pv.length) };
  const vals = [["arrec", meta], ["quit", tot], ["cam", cam.length], ["barr", bp.length], ["onib", (O.pessoas || []).length], ["aut", des.length], ["fic", D.length], ["prov", pv.length]].filter(x => x[1]).map(x => ind[x[0]]);
  const prontidao = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  return { meta, pago, tot, q, cam, camP, bp, semB, asn, naoOnib, pv, pvOk, D, des, aut, fic, R, sa, dias, serie, prev, precisa, ind, prontidao, semPag: P.semPagamento || [] };
}
function pnHistorico(p){
  let h = {}; try { h = JSON.parse(store.get("luminar_pn_hist") || "{}"); } catch (e) {}
  h[today()] = p; const ks = Object.keys(h).sort(); ks.slice(0, Math.max(0, ks.length - 21)).forEach(k => delete h[k]);
  store.set("luminar_pn_hist", JSON.stringify(h));
  const lim = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10), ant = Object.keys(h).sort().filter(k => k <= lim).pop();
  return ant != null ? p - h[ant] : null;
}
/* pontos de atenção: regras na hora; a Lactea reescreve e ordena quando os dados mudam */
function pnRegras(C, evento){
  const P = [];
  const urg = C.dias != null && C.dias <= 21;
  if (evento) {
    (C.R || []).filter(x => x.presentes == null).forEach(x => P.push({ nivel: "alto", titulo: `${x.unidade} não fez a chamada`, texto: "As outras unidades já podem conferir a presença.", acao: "unidade" }));
    const hoje = today(), agora = new Date(), ev = ((PN.evento || {}).itens || []).filter(x => x.data === hoje && x.hora).map(x => ({ x, dt: toDate(x.data, x.hora) })).filter(o => o.dt > agora).sort((a, b) => a.dt - b.dt)[0];
    if (ev) { const min = Math.round((ev.dt - agora) / 60000); if (min <= 120) P.push({ nivel: "medio", titulo: `${ev.x.atividade} às ${ev.x.hora.replace(":", "h")}`, texto: `Começa em ${min < 60 ? min + " min" : Math.round(min / 60) + "h"}${ev.x.local ? " · " + ev.x.local : ""}.`, acao: "evento" }); }
    return P;
  }
  if (C.semPag.length) P.push({ nivel: urg ? "alto" : "medio", titulo: `${C.semPag.length} sem nenhum pagamento`, texto: `Ainda não começaram a pagar${C.dias != null ? `, e faltam ${C.dias} dias` : ""}. Vale mandar um lembrete.`, acao: "painel" });
  const fa = C.des.length - C.aut; if (fa > 0) P.push({ nivel: "alto", titulo: `${fa} autorização${fa > 1 ? "ões" : ""} dos pais faltando`, texto: "Sem autorização a criança não embarca.", acao: "docs" });
  if (C.meta && C.prev < 100 && C.dias) P.push({ nivel: "medio", titulo: "Meta abaixo do ritmo", texto: `No ritmo atual a arrecadação chega a ${Math.round(C.prev)}% na saída.`, acao: "prev" });
  const ff = C.D.length - C.fic; if (ff > 0) P.push({ nivel: "medio", titulo: `${ff} ficha${ff > 1 ? "s" : ""} de saúde faltando`, texto: "Peça a ficha preenchida antes da viagem.", acao: "docs" });
  if (C.semB.length) P.push({ nivel: "medio", titulo: `${C.semB.length} pessoa${C.semB.length > 1 ? "s" : ""} sem barraca`, texto: "Feche as barracas antes da última reunião.", acao: "barracas" });
  if (C.naoOnib.length && C.asn.length) P.push({ nivel: "medio", titulo: `${C.naoOnib.length} sem lugar no ônibus`, texto: `${46 - C.asn.length} lugares ainda livres.`, acao: "onibus" });
  const sc = (C.R || []).filter(x => x.presentes == null); if (sc.length && sc.length < (C.R || []).length) P.push({ nivel: "medio", titulo: `${sc.map(x => x.unidade).join(", ")} sem chamada`, texto: "Única(s) unidade(s) sem presença no último encontro.", acao: "unidade" });
  const cp = C.cam.length - C.camP; if (cp > 0) P.push({ nivel: "baixo", titulo: `${cp} camiseta${cp > 1 ? "s" : ""} sem pagamento`, texto: "Confira antes de retirar na fábrica.", acao: "camisetas" });
  const ps = C.pv.length - C.pvOk.length; if (ps > 0) P.push({ nivel: "baixo", titulo: `${ps} prova${ps > 1 ? "s" : ""} sem responsável`, texto: "Defina quem cuida de cada prova.", acao: "provas" });
  const ord = { alto: 0, medio: 1, baixo: 2 }; return P.sort((a, b) => ord[a.nivel] - ord[b.nivel]);
}
const PN_ACAO_TXT = { painel: "Ver quem falta", docs: "Ver quem falta", prev: "Ver previsão", barracas: "Ver quem falta", onibus: "Abrir ônibus", unidade: "Ver presença", camisetas: "Ver camisetas", provas: "Ver provas", evento: "Ver programação", avisos: "Mandar aviso" };
const PN_COR = { alto: "#e5484d", medio: "#ffb020", baixo: "#6CB8FF" };
let pnLxBusy = false;
function pnResumo(C, evento){
  if (evento) return `Modo Dia do Campori. Hoje ${today()}. Chamada: ${(C.R || []).map(x => `${x.unidade} ${x.presentes == null ? "sem chamada" : x.presentes + "/" + x.total}`).join("; ")}. Programação de hoje: ${((PN.evento || {}).itens || []).filter(x => x.data === today()).map(x => `${x.hora || "?"} ${x.atividade}`).join("; ") || "nada"}. Hora agora: ${new Date().toTimeString().slice(0, 5)}.`;
  return `Faltam ${C.dias ?? "?"} dias para a saída. Arrecadação ${C.ind.arrec}% da meta (previsão no ritmo atual: ${Math.round(C.prev)}%; precisa de +${Math.round(C.precisa)}% por semana). Inscritos sem nenhum pagamento: ${C.semPag.length}. Quitados ${C.q}/${C.tot}. Camisetas pagas ${C.camP}/${C.cam.length}. Sem barraca ${C.semB.length}. Ônibus ${C.asn.length}/46 marcados, ${C.naoOnib.length} sem lugar. Autorizações dos pais ${C.aut}/${C.des.length}. Fichas de saúde ${C.fic}/${C.D.length}. Provas com responsável ${C.pvOk.length}/${C.pv.length}. Chamada do último encontro: ${(C.R || []).map(x => `${x.unidade} ${x.presentes == null ? "sem chamada" : x.presentes + "/" + x.total}`).join("; ")}.`;
}
async function pnLactea(C, evento, forcar){
  const resumo = pnResumo(C, evento), chave = (evento ? "E" : "G") + today() + "|" + resumo;
  let salvo = null; try { salvo = JSON.parse(store.get("luminar_pn_lx") || "null"); } catch (e) {}
  if (!forcar && salvo && salvo.k === chave) return salvo.p;
  if (pnLxBusy) return null;
  pnLxBusy = true;
  try {
    const pedido = `Você está olhando o Panorama do clube para a direção. Dados de agora: ${resumo}\nEscolha no máximo 3 pontos de atenção, do mais urgente ao menos urgente, só com base nesses números. Responda APENAS com JSON, sem texto antes ou depois, no formato [{"nivel":"alto|medio","titulo":"até 6 palavras","texto":"1 frase curta e prática","acao":"painel|docs|prev|barracas|onibus|unidade|camisetas|provas|evento|avisos"}]. Sem saudação. Não cite valores em reais.`;
    const j = await api("lactea", { mensagens: [{ role: "model", texto: "Olá! Sou a Lactea." }, { role: "user", texto: pedido }] }, true);
    const m = String(j.resposta || "").match(/\[[\s\S]*\]/); if (!m) return null;
    const p = JSON.parse(m[0]).filter(x => x && x.titulo && PN_ACAO_TXT[x.acao]).slice(0, 3).map(x => ({ nivel: x.nivel === "alto" ? "alto" : x.nivel === "baixo" ? "baixo" : "medio", titulo: String(x.titulo).slice(0, 70), texto: String(x.texto || "").slice(0, 160), acao: x.acao }));
    if (!p.length) return null;
    store.set("luminar_pn_lx", JSON.stringify({ k: chave, p, t: Date.now() }));
    return p;
  } catch (e) { return null; } finally { pnLxBusy = false; }
}
function pnLxHtml(pts, info, evento){
  return `<section class="pn-lx" aria-labelledby="pnLxT"><div><div class="pn-lxh"><span class="c">${SVGI(MI.lactea, 20)}</span><div><h2 id="pnLxT">${evento ? "Lactea · agora" : "Lactea · pontos de atenção"}</h2><small id="pnLxI">${esc(info)}</small></div><button type="button" id="pnLxR" aria-label="Pedir nova análise à Lactea">↻</button></div>
    ${pts.length ? `<ul class="pn-pts">${pts.map(x => `<li><i style="background:${PN_COR[x.nivel]}"></i><div><b>${esc(x.titulo)}</b><p>${esc(x.texto)}</p><button type="button" data-pnir="${x.acao}">${PN_ACAO_TXT[x.acao]} →</button></div></li>`).join("")}</ul>` : `<p class="pn-ok">Tudo em dia por aqui. Nenhum ponto de atenção agora. 🙌</p>`}
    <button type="button" class="pn-ask" id="pnAsk"><span>✦</span> Pergunte sobre o painel…</button></div></section>`;
}
function pnMini(t, v, de, sub, p, cor, det){
  return `<button type="button" class="pn-mini" data-pndet="${det}" aria-label="${esc(t)}: ${v} de ${de}. Ver detalhes"><div class="pn-row" style="align-items:center"><span class="pn-lbl">${esc(t)}</span>${pnAnel(p, cor, 40, 4.5, false)}</div><div class="v">${v}<small> /${de}</small></div><em>${esc(sub)}</em><span class="ar" aria-hidden="true">›</span></button>`;
}
function pnGrafico(C){
  const W = 320, H = 80, s = C.serie.concat([]), prevPts = C.dias ? [C.ind.arrec + (C.prev - C.ind.arrec) / 2, C.prev] : [];
  const n = s.length + prevPts.length - 1, X = i => +(i * W / n).toFixed(1), Y = p => +(H - Math.min(110, p) * H / 110).toFixed(1);
  const linha = s.map((p, i) => `${X(i)},${Y(p)}`).join(" ");
  const lp = [s[s.length - 1]].concat(prevPts).map((p, i) => `${X(s.length - 1 + i)},${Y(p)}`).join(" ");
  return `<svg width="100%" height="96" viewBox="0 -6 ${W} ${H + 12}" preserveAspectRatio="none" role="img" aria-label="Arrecadação nas últimas 9 semanas, chegando a ${C.ind.arrec}% hoje${C.dias ? `; previsão de ${Math.round(C.prev)}% na saída` : ""}; meta 100%" style="display:block;margin-top:8px"><defs><linearGradient id="pnGa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ED3A8" stop-opacity=".45"/><stop offset="1" stop-color="#5ED3A8" stop-opacity="0"/></linearGradient></defs>
    <line x1="0" y1="${Y(100)}" x2="${W}" y2="${Y(100)}" stroke="rgba(245,197,24,.55)" stroke-width="1.5" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
    <polygon points="0,${H} ${linha} ${X(s.length - 1)},${H}" fill="url(#pnGa)"/>
    <polyline points="${linha}" fill="none" stroke="#5ED3A8" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${prevPts.length ? `<polyline points="${lp}" fill="none" stroke="#5ED3A8" stroke-opacity=".7" stroke-width="2.5" stroke-dasharray="4 5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ""}
    <circle cx="${X(s.length - 1)}" cy="${Y(s[s.length - 1])}" r="4" fill="#5ED3A8" stroke="#13214f" stroke-width="2"/></svg>`;
}
function pnDesenhar(){
  if (!PN.inicio && !PN.painel) return;
  const C = pnCalc(), evento = pnModoCampori() || pnPrevia;
  const delta = evento ? null : pnHistorico(C.prontidao);
  const saidaTxt = C.sa ? `${dm(C.sa.data)}${C.sa.hora ? ", " + C.sa.hora.replace(":", "h") : ""}` : "data a definir";
  let h = "";
  if (evento) h += pnEventoHtml(C);
  else {
    h += `<div class="pn-vivo"><i></i>Atualizado ${new Date().toTimeString().slice(0, 5).replace(":", "h")}</div>
    <div class="pn-tabs" role="tablist" aria-label="Visão">${[["geral", "Geral"], ["semana", "Esta semana"], ["unidade", "Por unidade"]].map(([k, t]) => `<button type="button" role="tab" data-pnaba="${k}" aria-selected="${pnAba === k}">${t}</button>`).join("")}</div>`;
    if (pnAba === "semana") h += pnSemanaHtml(C);
    else if (pnAba === "unidade") h += `<div id="pnUni"><div class="pn-skel"></div></div>`;
    else {
      if (C.sa && C.dias != null) h += `<button type="button" class="pn-faixa" id="pnPrevia"><span aria-hidden="true">⛺</span><span style="flex:1"><b>Modo Dia do Campori</b> liga sozinho em ${dm(C.sa.data)}. Ver como fica</span><b aria-hidden="true">›</b></button>`;
      h += `<section class="pn-hero" aria-label="Prontidão do clube"><div class="in">${pnAnel(C.prontidao, "#F5C518", 112, 3.4, true, 26)}<div><div class="pn-k">PRONTIDÃO DO CLUBE</div><div class="pn-big">${C.dias ?? "–"} <small>${C.dias === 1 ? "dia" : "dias"}</small></div><div class="pn-sub">para a saída · ${esc(saidaTxt)}</div>${delta != null && delta !== 0 ? `<div class="pn-up${delta < 0 ? " dn" : ""}">${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)} ponto${Math.abs(delta) > 1 ? "s" : ""} na semana</div>` : ""}</div></div></section>`;
      h += `<div id="pnLxBox"></div>`;
      h += `<section class="pn-card" id="pnArrec" aria-label="Arrecadação"><div class="pn-row"><div><div class="pn-lbl">Arrecadação da meta</div><div class="pn-val">${C.ind.arrec}%</div></div><button type="button" class="pn-pill ok" data-pnir="painel" style="border:0;cursor:pointer">Financeiro ›</button></div>${pnGrafico(C)}<div class="pn-eixo"><span>9 semanas atrás</span><span>hoje</span>${C.dias ? "<span>saída</span>" : ""}</div>
        ${C.dias && C.meta ? `<div class="pn-prev${C.prev >= 100 ? " ok" : ""}"><b>${Math.round(C.prev)}%</b><span>${C.prev >= 100 ? "é a previsão para a saída no ritmo atual. A meta deve ser batida. 🎉" : `é a previsão para a saída no ritmo atual. Para bater a meta, são <b style="color:#fff">+${Math.round(C.precisa)}% por semana</b>.`}</span></div>` : ""}
        <div class="pn-leg"><span>━ real</span>${C.dias ? "<span>┅ previsão</span>" : ""}<span style="color:#F5C518">┅ meta 100%</span></div></section>`;
      h += `<div class="pn-grid">${pnMini("Quitados", C.q, C.tot, `${C.semPag.length} sem nenhum pagamento`, C.ind.quit, "#5ED3A8", "quitados")}${pnMini("Camisetas", C.camP, C.cam.length, "pagas", C.ind.cam, "#5ED3A8", "camisetas")}${pnMini("Barracas", C.bp.length - C.semB.length, C.bp.length, "com lugar", C.ind.barr, "#FFFFFF", "barracas")}${pnMini("Ônibus", C.asn.length, 46, "lugares marcados", pct(C.asn.length, 46), "#FFFFFF", "onibus")}</div>`;
      const fa = C.des.length - C.aut, ff = C.D.length - C.fic, pend = C.D.filter(docPend).length;
      h += `<button type="button" class="pn-card pn-docs" data-pndet="docs" aria-label="Documentos obrigatórios: ver quem falta"><div class="pn-row" style="margin-bottom:12px;align-items:center"><div><div class="pn-lbl">Documentos obrigatórios</div><div style="font:500 11px Inter,sans-serif;color:#7f8bb0">sem eles a criança não embarca</div></div><span class="pn-pill${pend ? "" : " ok"}">${pend ? `${pend} pendente${pend > 1 ? "s" : ""} ›` : "Em dia ›"}</span></div>
        <div style="display:flex;flex-direction:column;gap:10px"><div class="pn-bar"><div class="l"><span>Autorização dos pais</span><span>${C.aut}/${C.des.length}</span></div><div class="pn-tr"><i style="width:${C.ind.aut}%;background:${fa ? "#ffb020" : "#5ED3A8"}"></i></div></div><div class="pn-bar"><div class="l"><span>Ficha de saúde entregue</span><span>${C.fic}/${C.D.length}</span></div><div class="pn-tr"><i style="width:${C.ind.fic}%;background:${ff ? "#ffb020" : "#5ED3A8"}"></i></div></div></div></button>`;
      h += `<button type="button" class="pn-card pn-docs" data-pndet="provas"><div class="pn-row" style="margin-bottom:12px;align-items:baseline"><span class="pn-lbl">Provas com responsável definido</span><span><b style="font:800 22px Montserrat,sans-serif">${C.pvOk.length}</b><span style="font:700 13px Montserrat,sans-serif;color:#7f8bb0"> /${C.pv.length}</span></span></div><div class="pn-seg" style="grid-template-columns:repeat(${Math.max(1, C.pv.length)},1fr)">${C.pv.map(x => `<i class="${(x.responsaveis || []).length ? "on" : ""}"></i>`).join("") || "<i></i>"}</div></button>`;
      h += pnPresencaHtml(C.R, "Presença por unidade");
      h += pnAgendaHtml();
    }
  }
  $("pn").innerHTML = h;
  if (evento && pnPrevia && !pnModoCampori()) $("pn").insertAdjacentHTML("afterbegin", `<button type="button" class="pn-faixa" id="pnPreviaX"><span aria-hidden="true">👀</span><span style="flex:1"><b>Prévia do modo Dia do Campori.</b> Toque para voltar ao Panorama.</span><b aria-hidden="true">×</b></button>`);
  if (pnAba === "unidade" && !evento) pnUnidades();
  const box = $("pnLxBox") || $("pnLxBoxE");
  if (box && (pnAba === "geral" || evento)) {
    const regras = pnRegras(C, evento).slice(0, 3);
    let salvo = null; try { salvo = JSON.parse(store.get("luminar_pn_lx") || "null"); } catch (e) {}
    const chave = (evento ? "E" : "G") + today() + "|" + pnResumo(C, evento);
    const ok = salvo && salvo.k === chave;
    box.innerHTML = pnLxHtml(ok ? salvo.p : regras, ok ? "Análise da Lactea com os dados de agora" : "Lactea analisando os números…", evento);
    if (!ok && pnPronto) pnLactea(C, evento).then(p => { const b = $("pnLxBox") || $("pnLxBoxE"); if (b && view === "panorama") b.innerHTML = pnLxHtml(p || regras, p ? "Análise da Lactea com os dados de agora" : "Lidos deste painel agora", evento); });
  }
}
function pnPresencaHtml(R, titulo){
  if (!R || !R.length) return "";
  const f = R.filter(x => x.presentes != null);
  return `<section class="pn-card" aria-label="${esc(titulo)}"><div class="pn-row" style="align-items:baseline;margin-bottom:14px"><h2 class="pn-h2">${esc(titulo)}</h2><span style="font:700 13px Inter,sans-serif;color:#6CB8FF">${f.reduce((a, x) => a + x.presentes, 0)}/${f.reduce((a, x) => a + x.total, 0)}</span></div>
    <div class="pn-cols" style="grid-template-columns:repeat(${R.length},minmax(0,1fr))">${R.map(x => x.presentes == null ? `<div><b class="sem">—</b><i class="sem"></i><span style="color:#ffb020">${esc(x.unidade.split(" ")[0])}</span></div>` : `<div><b>${x.presentes}/${x.total}</b><i style="height:${Math.max(4, Math.round(110 * x.presentes / (x.total || 1)))}px"></i><span>${esc(x.unidade.split(" ")[0])}</span></div>`).join("")}</div>
    <button type="button" data-pnir="unidade" class="pn-ask" style="margin-top:14px;justify-content:center;color:#fff">Ver presença por unidade ›</button></section>`;
}
function pnAgendaHtml(){
  const c = ((PN.inicio || {}).cronograma || []).filter(x => x.data && x.data >= today()).sort((a, b) => (a.data + (a.hora || "")).localeCompare(b.data + (b.hora || ""))).slice(0, 3);
  if (!c.length) return "";
  return `<section class="pn-card" aria-label="Próximos compromissos"><div class="pn-row"><h2 class="pn-h2">Próximos compromissos</h2><button type="button" class="pn-pill ok" data-pnir="crono" style="border:0;cursor:pointer">Ver todos ›</button></div><ol class="pn-tl">${c.map(x => { const d = toDate(x.data); return `<li><div class="lin"><i style="${x.tipo === "Saída" ? "background:#F5C518" : ""}"></i><u></u></div><div class="tx"><small>${WD[d.getDay()].toUpperCase()} ${dm(x.data)}${x.hora ? " · " + x.hora.replace(":", "h") : ""}</small><b>${esc(x.evento)}</b>${x.detalhe ? `<span>${esc(x.detalhe)}</span>` : ""}</div></li>`; }).join("")}</ol></section>`;
}
function pnSemanaHtml(C){
  const L = ((PN.pagamentos || {}).lancamentos || []).map(r => ({ d: pnData(r.data), v: num(r.valor), para: r.para })).filter(x => x.d && x.d > new Date(Date.now() - 7 * 864e5));
  const soma = L.reduce((a, x) => a + x.v, 0);
  const lim = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const cr = ((PN.inicio || {}).cronograma || []).filter(x => x.data && x.data >= today() && x.data <= lim);
  return `<section class="pn-card"><div class="pn-lbl">Pagamentos nos últimos 7 dias</div><div class="pn-val">${L.length}</div><div class="pn-sub">${L.length ? `lançamento${L.length > 1 ? "s" : ""}, ${C.meta ? pct(soma, C.meta) + "% da meta" : ""}` : "Nenhum lançamento nesta semana."}</div><button type="button" class="pn-ask" data-pnir="lancar" style="justify-content:center;color:#fff">Abrir lançamentos ›</button></section>
    <section class="pn-card"><h2 class="pn-h2">Compromissos desta semana</h2>${cr.length ? `<ol class="pn-tl">${cr.map(x => { const d = toDate(x.data); return `<li><div class="lin"><i></i><u></u></div><div class="tx"><small>${WD[d.getDay()].toUpperCase()} ${dm(x.data)}${x.hora ? " · " + x.hora.replace(":", "h") : ""}</small><b>${esc(x.evento)}</b>${x.detalhe ? `<span>${esc(x.detalhe)}</span>` : ""}</div></li>`; }).join("")}</ol>` : `<p class="pn-ok">Nada marcado para os próximos 7 dias.</p>`}</section>
    ${pnPresencaHtml(C.R, "Presença no último encontro")}`;
}
let pnUniDados = null;
async function pnUnidades(){
  const u = PN.unidade || {}, lista = u.unidades || (u.resumoChamada || []).map(x => x.unidade);
  const desenha = () => { const el = $("pnUni"); if (!el) return; if (!pnUniDados) return; el.innerHTML = `<section class="pn-card"><h2 class="pn-h2" style="margin-bottom:6px">Prontidão por unidade</h2><p class="pn-sub" style="margin:0 0 6px">Média de quitados, camisetas pagas e barracas.</p>${pnUniDados.map(x => `<div class="pn-uni">${pnAnel(x.p, "#F5C518", 48, 4, true, 11)}<div class="t"><b>${esc(x.u)}</b><small>${x.q}/${x.n} quitados · ${x.c}/${x.n} camisetas · ${x.b}/${x.n} barracas</small></div></div>`).join("") || '<p class="pn-ok">Sem unidades na aba App Membros.</p>'}</section>`; };
  if (pnUniDados) { desenha(); return; }
  try {
    const r = await Promise.all(lista.map(n => api("unidade", { unidade: n }).catch(() => null)));
    pnUniDados = r.filter(Boolean).map(j => { const ps = j.pessoas || [], n = ps.length, q = ps.filter(quitou).length, c = ps.filter(camPaga).length, b = ps.filter(x => x.barraca).length; return { u: j.unidade, n, q, c, b, p: n ? Math.round((q + c + b) / (3 * n) * 100) : 0 }; }).sort((a, b) => b.p - a.p);
    desenha(); setTimeout(() => { pnUniDados = null; }, 5 * 60000);
  } catch (e) { const el = $("pnUni"); if (el) el.innerHTML = `<p class="pn-ok">Não deu para carregar agora. ${esc(e.message || "")}</p>`; }
}
function pnEventoHtml(C){
  const hoje = today(), sa = C.sa;
  const dia = sa ? Math.floor((new Date(hoje + "T12:00") - new Date(sa.data + "T12:00")) / 864e5) + 1 : 1;
  const sos = ((PN.avisos || {}).avisos || []).filter(a => /SOS/.test(a.titulo) && a.data && Date.now() - new Date(a.data).getTime() < 3 * 3600e3);
  const f = (C.R || []).filter(x => x.presentes != null), pres = f.reduce((a, x) => a + x.presentes, 0), tot = (C.R || []).reduce((a, x) => a + x.total, 0);
  const rf = ((PN.cozinha || {}).refeicoes || []).filter(x => x.data === hoje).sort((a, b) => (a.hora || "").localeCompare(b.hora || ""));
  const agoraH = new Date().toTimeString().slice(0, 5), prox = rf.find(x => (x.hora || "99") >= agoraH);
  const ev = ((PN.evento || {}).itens || []).filter(x => x.data === hoje).sort((a, b) => (a.hora || "").localeCompare(b.hora || ""));
  const provas = ev.filter(x => /prova/i.test(x.atividade)), provasFeitas = provas.filter(x => x.hora && x.hora < agoraH).length;
  let atual = -1; ev.forEach((x, i) => { if (x.hora && x.hora <= agoraH) atual = i; });
  let h = `<div class="pn-vivo ev"><i></i>Ao vivo · Dia ${Math.max(1, dia)} do Campori</div>`;
  h += sos.length ? `<button type="button" class="pn-sos alerta" data-pnir="avisos"><span class="c">SOS</span><div><b>${sos.length} pedido${sos.length > 1 ? "s" : ""} de ajuda</b><p>${esc(sos[0].titulo.replace(/^\W*/, ""))} · ${esc(quando(sos[0].data))}. Toque para ver e ir até lá.</p></div></button>`
    : `<section class="pn-sos"><span class="c">✓</span><div><b>Nenhum SOS ativo</b><p>Se alguém tocar no SOS, aparece aqui em vermelho, com nome e local.</p></div></section>`;
  h += `<section class="pn-hero" aria-label="Chamada"><div class="in">${pnAnel(pct(pres, tot), "#6CB8FF", 104, 3.4, true, 24)}<div><div class="pn-k" style="color:#6CB8FF">CHAMADA</div><div class="pn-big" style="font-size:34px">${pres}<small style="color:#aeb8d4"> /${tot}</small></div><div class="pn-sub">presentes · ${f.length} de ${(C.R || []).length} unidades já fizeram</div></div></div></section>`;
  h += `<div id="pnLxBoxE"></div>`;
  if ((C.R || []).length) h += `<section class="pn-card"><div class="pn-row" style="margin-bottom:4px"><h2 class="pn-h2">Chamada por unidade</h2><button type="button" class="pn-pill ok" data-pnir="unidade" style="border:0;cursor:pointer">Abrir ›</button></div><ul class="pn-lst">${C.R.map(x => `<li><span class="av" style="${x.presentes == null ? "background:rgba(255,176,32,.25);color:#ffb020" : ""}">${esc(iniciais(x.unidade).toUpperCase())}</span><span class="t"><b>${esc(x.unidade)}</b><small>${x.presentes == null ? "ainda sem chamada" : x.total - x.presentes ? `${x.total - x.presentes} faltando` : "todos presentes"}</small></span><b style="font:800 15px Montserrat,sans-serif">${x.presentes == null ? "—" : x.presentes + "/" + x.total}</b></li>`).join("")}</ul></section>`;
  h += `<div class="pn-grid"><button type="button" class="pn-mini" data-pnir="cozinha"><div class="pn-row" style="align-items:center;justify-content:flex-start;gap:8px"><span class="mn-g" style="display:contents"></span><span style="width:30px;height:30px;border-radius:50%;background:#fff;color:#0B1638;display:grid;place-items:center">${SVGI(MI.cozinha, 16)}</span><span class="pn-lbl">Refeições hoje</span></div><div class="v">${rf.length}</div><em>${prox ? `próxima: ${esc(prox.refeicao || "refeição")} ${esc((prox.hora || "").replace(":", "h"))}` : rf.length ? "todas servidas" : "sem refeições hoje"}</em></button>
    <button type="button" class="pn-mini" data-pnir="evento"><div class="pn-row" style="align-items:center;justify-content:flex-start;gap:8px"><span style="width:30px;height:30px;border-radius:50%;background:#fff;color:#0B1638;display:grid;place-items:center">${SVGI(MI.provas, 16)}</span><span class="pn-lbl">Provas hoje</span></div><div class="v">${provasFeitas}<small> /${provas.length}</small></div><em>concluídas</em></button></div>`;
  h += `<section class="pn-card"><h2 class="pn-h2">Agenda de hoje</h2>${ev.length ? `<ol class="pn-tl">${ev.map((x, i) => { const cls = i < atual ? "feito" : i === atual ? "agora" : ""; return `<li class="${cls}"><div class="lin"><i></i><u></u></div><div class="tx"><small>${esc((x.hora || "–").replace(":", "h"))}${i === atual ? '<span class="pn-tag">AGORA</span>' : ""}</small><b>${esc(x.atividade)}</b>${x.local ? `<span>${esc(x.local)}</span>` : ""}</div></li>`; }).join("")}</ol>` : `<p class="pn-ok">A programação de hoje ainda não foi publicada na aba App Evento.</p>`}</section>`;
  return h;
}
function pnIr(a){
  if (a === "prev") { const el = $("pnArrec"); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  if (a === "docs") { go("docs"); return; }
  if (a === "barracas" || a === "onibus" || a === "camisetas" || a === "provas" || a === "painel") { if (a === "painel") { pnDetTipo = "quitados"; go("pndet"); return; } pnDetTipo = a; go("pndet"); return; }
  go(a);
}
$("v-panorama").addEventListener("click", e => {
  const ab = e.target.closest("[data-pnaba]"); if (ab) { pnAba = ab.dataset.pnaba; pnDesenhar(); return; }
  if (e.target.closest("#pnPrevia")) { pnPrevia = true; pnDesenhar(); window.scrollTo(0, 0); return; }
  if (e.target.closest("#pnPreviaX")) { pnPrevia = false; pnDesenhar(); window.scrollTo(0, 0); return; }
  if (e.target.closest("#pnLxR")) { const C = pnCalc(), ev = pnModoCampori() || pnPrevia; $("pnLxI").textContent = "Lactea analisando os números…"; pnLactea(C, ev, true).then(p => { const b = $("pnLxBox") || $("pnLxBoxE"); if (b) b.innerHTML = pnLxHtml(p || pnRegras(C, ev).slice(0, 3), p ? "Análise da Lactea com os dados de agora" : "A Lactea não respondeu agora. Mostrando a leitura automática.", ev); }); return; }
  if (e.target.closest("#pnAsk")) { lxOpen(); $("lxIn").value = "Sobre o Panorama do clube: "; lxGrow(); return; }
  const d = e.target.closest("[data-pndet]"); if (d) { const t = d.dataset.pndet; if (t === "docs") go("docs"); else { pnDetTipo = t; go("pndet"); } return; }
  const ir = e.target.closest("[data-pnir]"); if (ir) pnIr(ir.dataset.pnir);
});

/* detalhe: quem falta em cada indicador, com atalho para resolver */
let pnDetTipo = "barracas", pnDetFiltro = "falta";
async function loadPnDet(){
  if (!ehDirecao()) { go("inicio"); return; }
  if (!PN.inicio) await pnBuscar(false);
  pnDetDesenhar();
}
function pnDetDados(){
  const C = pnCalc(), t = pnDetTipo;
  const pessoa = (n, sub) => ({ n, sub: sub || "" });
  if (t === "barracas") return { tit: "Barracas", sub: `${C.bp.length - C.semB.length} de ${C.bp.length} com lugar definido`, falta: C.semB.map(p => pessoa(p.nome, p.unidade || p.categoria)), ok: C.bp.filter(p => !C.semB.includes(p)).map(p => pessoa(p.nome, p.unidade || p.categoria)), bt: "Definir", ir: "barracas", grande: "Abrir as barracas" };
  if (t === "onibus") return { tit: "Ônibus", sub: `${C.asn.length} de 46 lugares marcados`, falta: C.naoOnib.map(p => pessoa(p.nome, p.unidade || p.categoria)), ok: C.asn.map(a => pessoa(a.nome, `lugar ${a.n} · ${a.tipo}`)), bt: "Marcar", ir: "onibus", grande: "Abrir o mapa do ônibus" };
  if (t === "camisetas") return { tit: "Camisetas", sub: `${C.camP} de ${C.cam.length} pagas`, falta: C.cam.filter(x => !camPaga(x)).map(x => pessoa(x.nome, x.camiseta && x.camiseta.tamanho ? "tamanho " + x.camiseta.tamanho : "")), ok: C.cam.filter(camPaga).map(x => pessoa(x.nome, x.camiseta && x.camiseta.tamanho ? "tamanho " + x.camiseta.tamanho : "")), bt: "Abrir", ir: "camisetas", grande: "Abrir as camisetas" };
  if (t === "provas") return { tit: "Provas", sub: `${C.pvOk.length} de ${C.pv.length} com responsável`, falta: C.pv.filter(x => !(x.responsaveis || []).length).map(x => pessoa(x.nome, x.codigo || "")), ok: C.pvOk.map(x => pessoa(x.nome, x.responsaveis.join(", "))), bt: "", ir: "provas", grande: "Abrir as provas" };
  return { tit: "Pagamentos", sub: `${C.q} de ${C.tot} quitados`, falta: C.semPag.map(x => pessoa(x.nome, [x.categoria, x.unidade].filter(Boolean).join(" · ") + " · sem nenhum pagamento")), ok: [], okTxt: "Quitados", bt: "", ir: "painel", grande: "Abrir o financeiro", nota: "Só nome e situação, sem valores." };
}
function pnDetDesenhar(){
  const D = pnDetDados(), L = pnDetFiltro === "ok" && D.ok.length ? D.ok : D.falta;
  if (pnDetFiltro === "ok" && !D.ok.length) pnDetFiltro = "falta";
  $("title").textContent = D.tit;
  $("pnDet").innerHTML = `<div class="pn-vivo" style="margin-bottom:2px">${esc(D.sub)}</div>
    ${D.ok.length ? `<div class="pn-tabs" role="tablist"><button type="button" role="tab" data-pdf="falta" aria-selected="${pnDetFiltro === "falta"}">Faltam (${D.falta.length})</button><button type="button" role="tab" data-pdf="ok" aria-selected="${pnDetFiltro === "ok"}">${D.okTxt || "Ok"} (${D.ok.length})</button></div>` : ""}
    <section class="pn-card" style="padding:6px 16px"><ul class="pn-lst">${L.length ? L.map(p => `<li><span class="av">${esc(iniciais(p.n).toUpperCase())}</span><span class="t"><b>${esc(p.n)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ""}</span>${D.bt && pnDetFiltro === "falta" ? `<button type="button" data-pnir="${D.ir}">${D.bt}</button>` : ""}</li>`).join("") : `<li><span class="t"><b>Ninguém faltando 🎉</b><small>Está tudo em dia.</small></span></li>`}</ul></section>
    <button type="button" class="pn-btn" data-pnir="${D.ir}">${esc(D.grande)}</button>${D.nota ? `<p class="pn-nota">${esc(D.nota)}</p>` : ""}`;
}
$("v-pndet").addEventListener("click", e => {
  const f = e.target.closest("[data-pdf]"); if (f) { pnDetFiltro = f.dataset.pdf; pnDetDesenhar(); return; }
  const ir = e.target.closest("[data-pnir]"); if (ir) go(ir.dataset.pnir);
});

/* documentos obrigatórios: autorização dos pais (desbravadores) e ficha de saúde (todos), só sim/não */
let dcs = [], dcF = "pend", dcQ = "";
async function loadDocs(){
  if (!ehDirecao()) { go("inicio"); return; }
  const j = await api("documentos"); dcs = j.docs || []; PN.documentos = j; dcDesenhar();
}
function dcDesenhar(){
  const des = dcs.filter(x => /desbrav/i.test(x.categoria || "")), aut = des.filter(x => x.autorizacao).length, fic = dcs.filter(x => x.ficha).length;
  const q = normTxt(dcQ), L = dcs.filter(x => (dcF === "todos" || docPend(x)) && (!q || normTxt(x.nome + " " + x.unidade).includes(q))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const foco = document.activeElement && document.activeElement.id === "dcQ";
  $("dcs").innerHTML = `<div class="pn-grid"><div class="pn-mini" style="cursor:default"><span class="pn-lbl">Autorização dos pais</span><div class="v">${aut}<small> /${des.length}</small></div><em>desbravadores</em></div><div class="pn-mini" style="cursor:default"><span class="pn-lbl">Ficha de saúde</span><div class="v">${fic}<small> /${dcs.length}</small></div><em>todos que vão</em></div></div>
    <div class="pn-tabs" role="tablist"><button type="button" role="tab" data-dcf="pend" aria-selected="${dcF === "pend"}">Pendentes (${dcs.filter(docPend).length})</button><button type="button" role="tab" data-dcf="todos" aria-selected="${dcF === "todos"}">Todos (${dcs.length})</button></div>
    <label class="pn-dsearch"><span class="sr">Procurar pessoa</span><span style="color:#F5C518;display:flex">${SVGI(MI.busca, 18)}</span><input id="dcQ" type="search" placeholder="Procurar pessoa ou unidade" value="${esc(dcQ)}" autocomplete="off"></label>
    <section class="pn-card" style="padding:6px 16px"><ul class="pn-lst">${L.length ? L.map(x => { const ehD = /desbrav/i.test(x.categoria || ""); return `<li><span class="av">${esc(iniciais(x.nome).toUpperCase())}</span><span class="t"><b>${esc(x.nome)}</b><small>${esc([x.unidade, x.categoria].filter(Boolean).join(" · "))}</small></span><span style="display:flex;flex-direction:column;gap:6px">${ehD ? `<button type="button" class="bt ${x.autorizacao ? "on" : "off"}" data-doc="autorizacao" data-nome="${esc(x.nome)}" aria-pressed="${x.autorizacao}">${x.autorizacao ? "✓ " : ""}Autorização</button>` : ""}<button type="button" class="bt ${x.ficha ? "on" : "off"}" data-doc="ficha" data-nome="${esc(x.nome)}" aria-pressed="${x.ficha}">${x.ficha ? "✓ " : ""}Ficha</button></span></li>`; }).join("") : `<li><span class="t"><b>${dcF === "pend" && !q ? "Tudo entregue 🎉" : "Ninguém encontrado"}</b><small>${dcF === "pend" && !q ? "Autorizações e fichas em dia." : "Tente outro nome."}</small></span></li>`}</ul></section>
    <p class="pn-nota">Marque só quando o papel estiver com a direção. O app guarda apenas “entregue” ou “não entregue”, nenhum dado de saúde.</p>`;
  if (foco) { const i = $("dcQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
$("v-docs").addEventListener("input", e => { if (e.target.id === "dcQ") { dcQ = e.target.value; dcDesenhar(); } });
$("v-docs").addEventListener("click", async e => {
  const f = e.target.closest("[data-dcf]"); if (f) { dcF = f.dataset.dcf; dcDesenhar(); return; }
  const b = e.target.closest("[data-doc]"); if (!b) return;
  const x = dcs.find(d => d.nome === b.dataset.nome); if (!x) return;
  const campo = b.dataset.doc, valor = !x[campo]; x[campo] = valor; dcDesenhar();
  try { const j = await api("documento", { nome: x.nome, campo, valor }, true); if (j.docs) { dcs = j.docs; PN.documentos = j; cacheGravar("documentos", j); dcDesenhar(); } toast(`${primeiro(x.nome)}: ${campo === "ficha" ? "ficha de saúde" : "autorização"} ${valor ? "entregue" : "pendente"}.`); }
  catch (err) { if (err.code === "fila") { toast(err.message); return; } x[campo] = !valor; dcDesenhar(); toast(err.message, true); }
});

/* ---------- PENDENTES (financeiro): quem começou a pagar e não terminou, e quem não pagou nada ---------- */
let pAba = "resumo", pdDados = null, pdF = "todos", pdQ = "", pdAberto = "";
const pdComecou = x => /andamento|iniciou/i.test(x.status);
function pAbaIr(a){
  pAba = a;
  document.querySelectorAll("[data-pab]").forEach(b => { if (b.getAttribute("role") === "tab") b.setAttribute("aria-selected", String(b.dataset.pab === a)); });
  $("pResumo").hidden = a !== "resumo"; $("pPend").hidden = a !== "pend";
  if (a === "pend") pdCarregar();
}
async function pdCarregar(forcar){
  const c = cacheLer("pendentes");
  if (c && !pdDados) { pdDados = c; pdDesenhar(); }
  if (!pdDados) $("pPend").innerHTML = '<div class="pn-skel"></div><div class="pn-skel"></div>';
  try { pdDados = await api("pendentes"); pdDesenhar(); }
  catch (e) { if (!pdDados) $("pPend").innerHTML = `<p class="pn-ok">Não deu para carregar os pendentes agora. ${esc(e.message || "")}</p>`; }
}
function pdDesenhar(){
  const j = pdDados || {}, P = j.pessoas || [];
  $("pPendN").textContent = P.length ? `(${P.length})` : "";
  const com = P.filter(pdComecou), nada = P.filter(x => !pdComecou(x));
  const faltaTot = P.reduce((a, x) => a + num(x.falta), 0);
  const q = normTxt(pdQ).trim();
  let L = pdF === "comecou" ? com : pdF === "nada" ? nada : P;
  if (q) L = L.filter(x => normTxt(`${x.nome} ${x.unidade} ${x.responsavel} ${x.categoria}`).includes(q));
  L = L.slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const foco = document.activeElement && document.activeElement.id === "pdQ";
  const item = x => {
    const pago = num(x.pago), meta = num(x.meta) || (pago + num(x.falta)), p = meta ? Math.min(100, pago / meta * 100) : 0, ini = pdComecou(x);
    const aberto = pdAberto === x.nome;
    return `<li class="pd-it"><button type="button" class="pd-row" data-pdx="${esc(x.nome)}" aria-expanded="${aberto}" style="all:unset;display:flex;align-items:center;gap:12px;width:100%;cursor:pointer">
      <span class="av" style="background:${ini ? "rgba(255,176,32,.22);color:#ffb020" : "rgba(229,72,77,.22);color:#ff8a80"}">${esc(iniciais(x.nome).toUpperCase())}</span>
      <span class="t"><b>${esc(titulo(x.nome))}</b><small>${esc([x.categoria, x.unidade].filter(Boolean).join(" · "))}${x.responsavel ? `<br>Resp.: ${esc(x.responsavel)}` : ""}</small></span>
      <span class="fal"><strong>${brl(num(x.falta))}</strong><span>${ini ? "pagou " + brl(pago) : "nada pago"}</span></span></button>
      ${ini ? `<div class="pd-tr" aria-hidden="true"><i style="width:${p.toFixed(1)}%"></i></div>` : ""}
      ${aberto ? `<div class="pd-acts"><button type="button" class="a1" data-pdl="${esc(x.nome)}">Lançar pagamento</button><button type="button" class="a2" data-pdc="${esc(x.nome)}">Mandar lembrete</button></div>` : ""}</li>`;
  };
  $("pPend").innerHTML = `<section class="pn-card"><div class="pd-top"><div><div class="pn-lbl">Falta receber dos pendentes</div><div class="pn-val" style="color:#F5C518">${brl(faltaTot)}</div></div><button type="button" class="pn-pill ok" id="pdCopiar" style="border:0;cursor:pointer;padding:9px 12px">Copiar lista</button></div>
      <div class="pn-sub" style="margin-top:6px">${P.length} pessoas: ${com.length} ${com.length === 1 ? "começou e não terminou" : "começaram e não terminaram"}, ${nada.length} ${nada.length === 1 ? "não pagou" : "não pagaram"} nada.</div></section>
    <div class="pd-chips" role="group" aria-label="Filtro">${[["todos", "Todos", P.length], ["comecou", "Começaram", com.length], ["nada", "Não pagaram", nada.length]].map(([k, t, n]) => `<button type="button" data-pdf="${k}" aria-pressed="${pdF === k}">${t} (${n})</button>`).join("")}</div>
    <label class="pn-dsearch"><span class="sr">Procurar</span><span style="color:#F5C518;display:flex">${SVGI(MI.busca, 18)}</span><input id="pdQ" type="search" placeholder="Procurar nome ou responsável" value="${esc(pdQ)}" autocomplete="off"></label>
    <section class="pn-card" style="padding:6px 16px"><ul class="pn-lst" style="display:block">${L.length ? L.map(item).join("") : `<li class="pd-it"><span class="t"><b>${P.length ? "Ninguém encontrado" : "Ninguém pendente 🎉"}</b></span></li>`}</ul></section>
    <p class="pn-nota">Toque num nome para lançar um pagamento ou mandar um lembrete.${(j.isentos || []).length ? ` Isentos (fora da conta): ${j.isentos.map(titulo).map(esc).join(", ")}.` : ""}</p>`;
  if (foco) { const i = $("pdQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
const titulo = n => String(n || "").toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
async function pdCompartilhar(texto){
  try { if (navigator.share) { await navigator.share({ text: texto }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(texto); toast("Copiado. É só colar no WhatsApp."); }
  catch (e) { toast("Não deu para copiar neste aparelho.", true); }
}
function pdTextoLista(){
  const P = ((pdDados || {}).pessoas || []).slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const hoje = new Date().toLocaleDateString("pt-BR");
  const linha = x => `• ${titulo(x.nome)}: falta ${brl(num(x.falta))}`;
  const com = P.filter(pdComecou), nada = P.filter(x => !pdComecou(x));
  return `*Pendentes do Campori DSA* (${hoje})\n\n*Começaram e não terminaram (${com.length})*\n${com.map(linha).join("\n")}\n\n*Ainda não pagaram (${nada.length})*\n${nada.map(linha).join("\n")}\n\nTotal a receber: ${brl(P.reduce((a, x) => a + num(x.falta), 0))}`;
}
function pdTextoLembrete(x){
  const ini = pdComecou(x), nome = titulo(x.nome).split(" ")[0];
  return `Olá! Tudo bem? 😊 Passando para lembrar do *Campori DSA*: ${ini ? `já recebemos ${brl(num(x.pago))} e falta *${brl(num(x.falta))}*` : `o valor é *${brl(num(x.meta) || num(x.falta))}*`} referente a ${nome}. Se precisar combinar uma forma de pagamento, é só falar com a gente. Obrigado! 🙏\nClube de Desbravadores Luminar`;
}
document.querySelectorAll("[data-pab]").forEach(b => b.addEventListener("click", () => { pAbaIr(b.dataset.pab); window.scrollTo(0, 0); }));
$("pPend").addEventListener("input", e => { if (e.target.id === "pdQ") { pdQ = e.target.value; pdDesenhar(); } });
$("pPend").addEventListener("click", e => {
  const f = e.target.closest("[data-pdf]"); if (f) { pdF = f.dataset.pdf; pdDesenhar(); return; }
  if (e.target.closest("#pdCopiar")) { pdCompartilhar(pdTextoLista()); return; }
  const l = e.target.closest("[data-pdl]"); if (l) { const n = l.dataset.pdl; endEdit(); picked = [n]; renderChips(); go("lancar"); setTimeout(() => $("lValor").focus(), 450); return; }
  const c = e.target.closest("[data-pdc]"); if (c) { const x = ((pdDados || {}).pessoas || []).find(p => p.nome === c.dataset.pdc); if (x) pdCompartilhar(pdTextoLembrete(x)); return; }
  const r = e.target.closest("[data-pdx]"); if (r) { pdAberto = pdAberto === r.dataset.pdx ? "" : r.dataset.pdx; pdDesenhar(); }
});

/* ---------- início ---------- */
function boot(){
  iniciado = true; filaUI(); setTimeout(() => filaEnviar(), 2000); bbPreparar(); bbPlanoRender(); const h = location.hash.slice(1), v = TITLES[h] && pode(h) ? h : "inicio";
  if (!ehAba(v)) { history.replaceState({ v: "inicio" }, "", "#inicio"); view = "inicio"; pilha = []; }
  go(v);
}
if (!API || API.indexOf("http") !== 0) { boot(); toast("Falta configurar a URL do Apps Script no config.js.", true); }
else if (!TK) showGate();
else { aplicarPerfil(); tkSW(TK); if (bioAtivo()) travar(); else boot(); atualizarEu(); pushReassociar(); }
}
