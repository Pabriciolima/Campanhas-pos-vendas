import { perfilValido, nomeMinimizado } from "./security/seguranca.js";
/*
===============================================================================
PRESENÇA COLABORATIVA — HUB DE CAMPANHAS
Salve este arquivo como: presenca-colaborativa.js
===============================================================================
Usa Supabase Realtime Presence. Não grava presença em tabelas.
===============================================================================
*/

const PC_STORAGE = "campanhas_perfil_presenca_v1";
const PC_SESSION = "campanhas_sessao_presenca_v1";
const PC_CHANNEL = "hub-campanhas-presenca-v1";
const PC_VERSION = "2026.12.10-gestores";
const pcNormal = v => String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim().replace(/\s+/g," ");
const pcAdm = v => pcNormal(v)==="ADM";
const pcFilialChave = v => pcNormal(v).replace(/\s*-\s*[A-Z]{2}$/,"");
let pcGestores=[];
async function pcCarregarGestores(){
 if(typeof window.obterBaseImportacaoPix!=="function")throw Error("Base de gestores ainda indisponível. Tente novamente.");
 const base=await window.obterBaseImportacaoPix();
 pcGestores=(base.participantes||[]).filter(p=>/^(GERENTE|SUPERVISOR|COORDENADOR)\b/.test(pcNormal(p.cargo))&&p.ativo!==false&&!/INATIV|DESLIGAD/.test(pcNormal(p.status)));
 if(!pcGestores.length)throw Error("Nenhum gestor disponível na base. Tente novamente.");
 return pcGestores;
}
function pcCorrespondencias(nome,filial){
 const n=pcNormal(nome);if(!/^[A-Z]+(?: [A-Z]+)*$/.test(n)||n.length<3||/^(TESTE|USUARIO|ADMIN|GESTOR|VISITANTE|ANONIMO)$/.test(n))return [];
 return pcGestores.filter(p=>pcFilialChave(p.filial)===pcFilialChave(filial)&&pcNormal(p.nome).split(" ").some((_,i,a)=>a.slice(i,i+n.split(" ").length).join(" ")===n));
}
const PC_SENHA_ONLINE = "123321";
const PC_SENHA_DIRETORIA = "123321";
const pcNomeDiretoria = nome => /^ABEL(?:\s|$)/.test(String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase());

const PC_FILIAIS = [
  "ÁGUA BOA-MT",
  "ANANINDEUA-PA",
  "BACABAL-MA",
  "CUIABÁ-MT",
  "JI-PARANÁ-RO",
  "MACAPÁ-AP",
  "PORTO VELHO-RO",
  "RONDONÓPOLIS-MT",
  "SÃO LUÍS-MA",
  "SINOP-MT",
  "TERESINA-PI",
  "URUÇUÍ-PI",
  "VILHENA-RO"
];

const PC_MODULOS = {
  produtivos: "Produtivos",
  pix: "Pix do Presidente",
  crm: "CRM",
  compras: "Central de Compras",
  garantia: "Garantia",
  diretoria: "Diretoria"
};

let pcPerfil = null;
sessionStorage.removeItem(PC_STORAGE);
let pcSupabase = null;
let pcCanal = null;
let pcConectado = false;
let pcConexaoPromise = null;
let pcResolverConexao = null;
let pcPainelAberto = false;
let pcAcessoOnline = false;
let pcUltimoEstado = "";
let pcTimer = 0;
let pcUltimoCursorEnviado = 0;
let pcCursorRaf = 0;
let pcCursorPendente = null;
let pcObserverTimer = 0;

const pcTimersCursores = new Map();
const pcBloqueados = new Map();
const pcMotivos = ["Removido por falta de identificação","Removido para atualização da ferramenta"];
let pcRefBloqueio, pcFirestoreAPI;
async function pcIniciarBloqueios(){
 const {firestore}=await import("./firebase-config.js");
 pcFirestoreAPI=await import("https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js");
 pcRefBloqueio=pcFirestoreAPI.collection(firestore,"bloqueios_presenca");
 pcFirestoreAPI.onSnapshot(pcRefBloqueio,snapshot=>{
  pcBloqueados.clear();snapshot.forEach(d=>{if(d.data().ativo)pcBloqueados.set(d.id,d.data());});
  const bloqueio=pcBloqueados.get(pcIdSessao());
  let tela=document.getElementById("pcBloqueioIndividual");
  if(bloqueio&&!tela){
   tela=document.createElement("dialog");tela.id="pcBloqueioIndividual";tela.style.cssText="padding:32px;border:1px solid #64748b;border-radius:20px;max-width:420px;background:#142333;color:white";
   const h=document.createElement("h2");h.textContent="Acesso temporariamente bloqueado";const p=document.createElement("p");p.textContent=bloqueio.motivo;const info=document.createElement("p");info.textContent="Aguarde a liberação do administrador.";tela.append(h,p,info);tela.addEventListener("cancel",e=>e.preventDefault());document.body.append(tela);tela.showModal();void pcCanal?.untrack();
  }else if(!bloqueio&&tela){tela.close();tela.remove();void publicarPresenca(true);}
  renderizarPresencas();
 },err=>console.error("Falha ao sincronizar bloqueios individuais",err));
}
window.pcSessaoBloqueada=()=>pcBloqueados.has(pcIdSessao());
async function pcGerenciarBloqueio(pessoa,liberar=false){
 if(!pcPerfil?.adminAutenticado||!pcAcessoOnline||!pcRefBloqueio||pessoa.sessao===pcIdSessao())return;
 const d=document.createElement("dialog");d.style.cssText="padding:24px;border-radius:18px;max-width:420px;background:#142333;color:white";
 const f=document.createElement("form");const h=document.createElement("h3");h.textContent=(liberar?"Liberar ":"Bloquear ")+pessoa.nome;f.append(h);
 const sel=document.createElement("select");pcMotivos.forEach(m=>sel.add(new Option(m,m)));if(!liberar)f.append(sel);
 const senha=document.createElement("input");senha.type="password";senha.placeholder="Senha administrativa";senha.required=true;senha.style.display="block";senha.style.margin="16px 0";f.append(senha);
 const ok=document.createElement("button");ok.textContent=liberar?"Liberar acesso":"Confirmar bloqueio";const cancelar=document.createElement("button");cancelar.type="button";cancelar.textContent="Cancelar";cancelar.onclick=()=>d.close();const msg=document.createElement("p");f.append(ok,cancelar,msg);d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 f.onsubmit=async e=>{e.preventDefault();if(senha.value!==PC_SENHA_ONLINE){msg.textContent="Senha incorreta.";return;}ok.disabled=true;try{await pcFirestoreAPI.setDoc(pcFirestoreAPI.doc(pcRefBloqueio,pessoa.sessao),{ativo:!liberar,nome:pessoa.nome,filial:pessoa.filial,motivo:liberar?"":sel.value,atualizadoEm:pcFirestoreAPI.serverTimestamp()},{merge:true});d.close();}catch(err){msg.textContent="Não foi possível salvar: "+err.message;}finally{ok.disabled=false;}};
}
void pcIniciarBloqueios().catch(console.error);


/*
 * ============================================================
 * ESTADO SEGURO DO SUPABASE REALTIME
 * ============================================================
 * "pcConectado" sozinho não é suficiente durante reconexões.
 * O canal também precisa estar efetivamente no estado "joined".
 */
function pcCanalEstaPronto() {
  return Boolean(
    pcCanal &&
    pcConectado &&
    pcCanal.state === "joined"
  );
}

/*
 * Broadcast transitório seguro.
 *
 * Usado SOMENTE para cursor/presença visual.
 * Se o WebSocket estiver reconectando, o evento é descartado.
 * Isso evita o fallback automático para REST e não afeta dados.
 */
async function pcEnviarBroadcast(evento, payload) {
  if (!pcCanalEstaPronto() || document.hidden) {
    return false;
  }

  try {
    const resposta = await pcCanal.send({
      type: "broadcast",
      event: evento,
      payload
    });

    return resposta === "ok" || resposta === undefined;
  } catch (erro) {
    console.debug(
      "[PRESENÇA] Broadcast temporariamente ignorado:",
      erro?.message || erro
    );
    return false;
  }
}


function pcIdSessao() {
  let id = sessionStorage.getItem(PC_SESSION);
  if (!id) {
    id = `${Date.now().toString(36)}-${crypto.randomUUID?.() || Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(PC_SESSION, id);
  }
  return id;
}

function lerPerfil() {
  try {
    // Remova a cópia persistente antiga; presença não precisa reter nome indefinidamente.
    localStorage.removeItem(PC_STORAGE);
    const perfil = JSON.parse(sessionStorage.getItem(PC_STORAGE) || "null");
    if (perfilValido(perfil)) {
      return { nome: String(perfil.nome).trim(), filial: String(perfil.filial).trim(), expiresAt: perfil.expiresAt, diretoriaAutenticada: perfil.diretoriaAutenticada === true };
    }
    sessionStorage.removeItem(PC_STORAGE);
  } catch (_) {}
  return null;
}

function salvarPerfil(perfil) {
  pcPerfil = {...perfil, nome:String(perfil.nome||'').trim().slice(0,100), filial:String(perfil.filial||'').trim().slice(0,120), expiresAt:Date.now()+8*60*60*1000};
  sessionStorage.setItem(PC_STORAGE, JSON.stringify(pcPerfil));
  window.dispatchEvent(new CustomEvent("campanhas:perfil-alterado"));
}

window.obterPerfilCampanhas = () => perfilValido(pcPerfil) && (!pcNomeDiretoria(pcPerfil.nome) || pcPerfil.diretoriaAutenticada === true) ? {...pcPerfil} : null;

function elementoEstaVisivel(elemento) {
  if (!elemento) return false;
  const estilo = window.getComputedStyle(elemento);
  return estilo.display !== "none" && estilo.visibility !== "hidden" && !elemento.hidden;
}

function secaoAtivaContem(termo) {
  const normalizado = String(termo).toLowerCase();
  return [...document.querySelectorAll("section.active,.view.active,[data-view].active,[data-module].active")]
    .some(elemento => {
      if (!elementoEstaVisivel(elemento)) return false;
      const assinatura = [
        elemento.id,
        elemento.className,
        elemento.getAttribute("data-view"),
        elemento.getAttribute("data-module")
      ].join(" ").toLowerCase();
      return assinatura.includes(normalizado);
    });
}

function moduloAtual() {
  if(document.body.classList.contains("modulo-diretoria-ativo"))return "diretoria";
  if (
    elementoEstaVisivel(document.querySelector("#comprasCampanhas.active,#comprasCampanha.active,#comprasModule.active,#compras-module.active")) ||
    secaoAtivaContem("compra")
  ) return "compras";

  if (elementoEstaVisivel(document.querySelector("#crmCampanhas.active"))) return "crm";

  const tituloVisivel = document.querySelector("#pageTitle")?.textContent?.toUpperCase() || "";
  if (tituloVisivel.includes("COMPRA")) return "compras";
  if (tituloVisivel.includes("CRM")) return "crm";

  if (document.body.classList.contains("crm-mode-active")) return "crm";
  if (document.body.classList.contains("modulo-crm-ativo")) return "crm";
  if (
    document.body.classList.contains("modulo-compras-ativo") ||
    document.body.classList.contains("compras-mode-active") ||
    [...document.body.classList].some(classe => classe.includes("compras") && classe.includes("active"))
  ) return "compras";
  if (document.body.classList.contains("modulo-garantia-ativo")) return "garantia";
  if (document.body.classList.contains("modulo-pix-ativo")) return "pix";
  if (document.body.classList.contains("modulo-produtivos-ativo")) return "produtivos";

  if (document.querySelector(".crm-menu-btn.active[data-crm-view]")) return "crm";
  if (document.querySelector(".compras-menu-btn.active,[data-compras-view].active,[data-module='compras'].active,[data-module-group='compras'] .active")) return "compras";
  if (document.querySelector(".garantia-menu-btn.active[data-garantia-view]")) return "garantia";
  if (document.querySelector(".pix-menu-btn.active[data-pix-view]")) return "pix";
  if (document.querySelector(".nav-btn.active[data-view]")) return "produtivos";

  const titulo = tituloVisivel;
  if (titulo.includes("CRM")) return "crm";
  if (titulo.includes("COMPRA")) return "compras";
  if (titulo.includes("GARANTIA")) return "garantia";
  if (titulo.includes("PIX")) return "pix";

  const salvo = localStorage.getItem("modulo_campanha_ativo");
  if (salvo && PC_MODULOS[salvo]) return salvo;
  return "produtivos";
}

function textoBotaoAtivo(modulo) {
  const seletores = {
    produtivos: ".nav-btn.active[data-view]",
    pix: ".pix-menu-btn.active[data-pix-view]",
    crm: ".crm-menu-btn.active[data-crm-view]",
    compras: "button.compras-menu-btn.active,button[data-compras-view].active,[data-module='compras'] button[data-view].active,[data-module-group='compras'] button.active,[data-module-group='compras'] a.active",
    garantia: ".garantia-menu-btn.active[data-garantia-view]"
  };
  const botao = document.querySelector(seletores[modulo]);
  const textoAtivo = botao?.textContent?.replace(/\s+/g, " ").trim();
  if (textoAtivo && textoAtivo.length <= 80) return textoAtivo;

  const secoes = {
    crm: "#crmCampanhas.active",
    compras: "#comprasCampanhas.active,#comprasCampanha.active,#comprasModule.active,#compras-module.active,section.active[id*='compra' i]"
  };
  const seletorSecao = secoes[modulo];
  const secao = seletorSecao ? document.querySelector(seletorSecao) : null;
  const tituloSecao = secao?.querySelector("[data-page-title],.section-title,.panel-title,h1,h2,h3")
    ?.textContent?.replace(/\s+/g, " ").trim();

  if (tituloSecao && tituloSecao.length <= 80) return tituloSecao;

  const tituloPagina = document.querySelector("#pageTitle")?.textContent?.replace(/\s+/g, " ").trim();
  if (tituloPagina && tituloPagina.length <= 80) return tituloPagina;

  return "Visão geral";
}

function competenciaAtual(modulo) {
  const ids = modulo === "pix"
    ? ["pixDashboardCompetencia", "pixFiltroCompetencia", "competenciaGlobal"]
    : ["competenciaGlobal"];
  for (const id of ids) {
    const valor = document.getElementById(id)?.value;
    if (valor) return valor;
  }
  return new Date().toISOString().slice(0, 7);
}

function estadoAtual() {
  const modulo = moduloAtual();
  return {
    sessao: pcIdSessao(),
    nome: nomeMinimizado(pcPerfil?.nome),
    filial: pcPerfil?.filial || "",
    modulo,
    modulo_rotulo: PC_MODULOS[modulo] || modulo,
    area: textoBotaoAtivo(modulo),
    competencia: competenciaAtual(modulo),
    atualizado_em: new Date().toISOString(),
    versao: PC_VERSION
  };
}

async function publicarPresenca(forcar = false) {
  if (window.pcSessaoBloqueada?.()) return;
  if (!perfilValido(pcPerfil)) { pcPerfil=null;sessionStorage.removeItem(PC_STORAGE);return; }
  if (!pcCanalEstaPronto() || document.hidden) return;
  const atual = estadoAtual();
  const assinatura = JSON.stringify({
    nome: atual.nome,
    filial: atual.filial,
    modulo: atual.modulo,
    area: atual.area,
    competencia: atual.competencia
  });
  if (!forcar && assinatura === pcUltimoEstado) return;
  pcUltimoEstado = assinatura;
  try {
    await pcCanal.track(atual);
  } catch (erro) {
    console.warn("[PRESENÇA] Não foi possível atualizar a localização.", erro);
  }
}

function agendarPublicacao(forcar = false) {
  clearTimeout(pcTimer);
  pcTimer = setTimeout(() => publicarPresenca(forcar), 650);
}

function todasAsPresencas() {
  if (!pcCanal) return [];
  const mapa = new Map();
  const estado = pcCanal.presenceState();
  Object.values(estado).flat().forEach(item => {
    if (!item?.sessao || !item?.nome) return;
    const anterior = mapa.get(item.sessao);
    if (!anterior || String(item.atualizado_em) > String(anterior.atualizado_em)) {
      mapa.set(item.sessao, item);
    }
  });
  return [...mapa.values()].sort((a, b) =>
    String(a.nome).localeCompare(String(b.nome), "pt-BR")
  );
}

function iniciais(nome) {
  return String(nome).trim().split(/\s+/).slice(0, 2).map(p => p[0] || "").join("").toUpperCase();
}

function formatarCompetencia(valor) {
  if (!/^\d{4}-\d{2}$/.test(String(valor))) return "";
  const [ano, mes] = valor.split("-");
  return `${mes}/${ano}`;
}

function formatarDataHora(valor) {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Belem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(data);
}

function areaSeguraParaExibir(valor, modulo) {
  const area = String(valor || "").replace(/\s+/g, " ").trim();
  if (area && area.length <= 80) return area;
  return modulo === "compras" ? "Visão geral" : "Área atual";
}

function renderizarPresencas() {
  const pessoas = todasAsPresencas();
  const numero = document.querySelector("#pcQuantidade");
  const lista = document.querySelector("#pcLista");
  const resumo = document.querySelector("#pcResumo");
  if (numero) numero.textContent = String(pessoas.length);
  if (resumo) resumo.textContent = pessoas.length === 1 ? "1 pessoa online" : `${pessoas.length} pessoas online`;
  if (!lista) return;
  lista.replaceChildren();

  if (!pessoas.length && !pcBloqueados.size) {
    const vazio = document.createElement("div");
    vazio.className = "pc-vazio";
    vazio.textContent = "Nenhum colaborador online neste momento.";
    lista.append(vazio);
    return;
  }

  pessoas.forEach(pessoa => {
    const item = document.createElement("article");
    item.className = "pc-pessoa";
    if (pessoa.sessao === pcIdSessao()) item.classList.add("pc-eu");

    const avatar = document.createElement("span");
    avatar.className = "pc-avatar";
    avatar.textContent = iniciais(pessoa.nome);

    const dados = document.createElement("div");
    const nome = document.createElement("strong");
    nome.textContent = pessoa.sessao === pcIdSessao() ? `${pessoa.nome} (você)` : pessoa.nome;
    const filial = document.createElement("span");
    filial.textContent = pessoa.filial;
    const local = document.createElement("small");
    const comp = formatarCompetencia(pessoa.competencia);
    const horario = formatarDataHora(pessoa.atualizado_em);
    const areaExibida = areaSeguraParaExibir(pessoa.area, pessoa.modulo);
    local.textContent = `${pessoa.modulo_rotulo || pessoa.modulo} › ${areaExibida}${comp ? ` › ${comp}` : ""}${horario ? ` · ${horario}` : ""}`;
    dados.append(nome, filial, local);

    const ponto = document.createElement("i");
    ponto.className = "pc-ponto";
    ponto.title = "Online";
    item.append(avatar, dados, ponto);
    if(pcPerfil?.adminAutenticado&&pcAcessoOnline&&pessoa.sessao!==pcIdSessao()){item.tabIndex=0;item.style.cursor="pointer";item.onclick=()=>pcGerenciarBloqueio(pessoa);item.onkeydown=e=>{if(e.key==="Enter")pcGerenciarBloqueio(pessoa);};}
    lista.append(item);
  });
  if(pcPerfil?.adminAutenticado&&pcAcessoOnline)for(const [sessao,p] of pcBloqueados){const b=document.createElement("button");b.type="button";b.textContent="🔒 "+p.nome+" · "+p.filial+" — Liberar";b.style.cssText="display:block;width:100%;padding:12px;margin-top:8px";b.onclick=()=>pcGerenciarBloqueio({...p,sessao},true);lista.append(b);}
}

function contextoIgual(payload) {
  const atual = estadoAtual();
  return payload.modulo === atual.modulo && payload.area === atual.area;
}

function removerCursor(sessao) {
  document.querySelector(`[data-pc-cursor="${CSS.escape(String(sessao))}"]`)?.remove();
  clearTimeout(pcTimersCursores.get(sessao));
  pcTimersCursores.delete(sessao);
}

function receberCursor(payload) {
  if (!payload?.sessao || payload.sessao === pcIdSessao()) return;
  if (!contextoIgual(payload) || document.hidden) {
    removerCursor(payload.sessao);
    return;
  }

  const camada = document.querySelector("#pcCursores");
  if (!camada) return;

  let cursor = camada.querySelector(`[data-pc-cursor="${CSS.escape(String(payload.sessao))}"]`);
  if (!cursor) {
    cursor = document.createElement("div");
    cursor.className = "pc-cursor-remoto";
    cursor.dataset.pcCursor = payload.sessao;
    const seta = document.createElement("span");
    seta.className = "pc-cursor-seta";
    const nome = document.createElement("b");
    nome.textContent = `${payload.nome} · ${payload.filial}`;
    cursor.append(seta, nome);
    camada.append(cursor);
  }

  const x = Math.max(0, Math.min(1, Number(payload.x) || 0));
  const y = Math.max(0, Math.min(1, Number(payload.y) || 0));
  cursor.style.transform = `translate3d(${Math.round(x * window.innerWidth)}px,${Math.round(y * window.innerHeight)}px,0)`;
  cursor.classList.add("visivel");

  clearTimeout(pcTimersCursores.get(payload.sessao));
  pcTimersCursores.set(payload.sessao, setTimeout(() => removerCursor(payload.sessao), 1800));
}

function limparCursoresForaDoContexto() {
  document.querySelectorAll(".pc-cursor-remoto").forEach(cursor => cursor.remove());
  pcTimersCursores.forEach(timer => clearTimeout(timer));
  pcTimersCursores.clear();
}

function enviarCursor(evento) {
  if (!pcCanalEstaPronto() || document.hidden) {
    return;
  }

  /*
   * pointermove pode disparar dezenas de vezes por segundo.
   * Guardamos apenas a posição mais recente e processamos no próximo frame.
   */
  pcCursorPendente = {
    x: evento.clientX,
    y: evento.clientY
  };

  if (pcCursorRaf) return;

  pcCursorRaf = window.requestAnimationFrame(() => {
    pcCursorRaf = 0;

    const ponto = pcCursorPendente;
    pcCursorPendente = null;

    if (!ponto || !pcCanalEstaPronto() || document.hidden) {
      return;
    }

    const agora = performance.now();

    if (agora - pcUltimoCursorEnviado < 400) {
      return;
    }

    pcUltimoCursorEnviado = agora;

    const atual = estadoAtual();

    void pcEnviarBroadcast(
      "cursor",
      {
        sessao: atual.sessao,
        nome: atual.nome,
        filial: atual.filial,
        modulo: atual.modulo,
        area: atual.area,
        x: ponto.x / Math.max(1, window.innerWidth),
        y: ponto.y / Math.max(1, window.innerHeight),
        enviado_em: new Date().toISOString()
      }
    );
  });
}

function abrirPainel() {
  if (!pcConectado) {
    abrirCadastro();
    return;
  }

  if (!pcAcessoOnline) {
    abrirAcessoOnline();
    return;
  }

  pcPainelAberto = true;
  document.querySelector("#pcPainel")?.classList.add("aberto");
  document.querySelector("#pcBotao")?.setAttribute("aria-expanded", "true");
  renderizarPresencas();
}

function fecharPainel() {
  pcPainelAberto = false;
  document.querySelector("#pcPainel")?.classList.remove("aberto");
  document.querySelector("#pcBotao")?.setAttribute("aria-expanded", "false");
}

function abrirCadastro() {
  fecharPainel();
  const modal = document.querySelector("#pcCadastro");
  const nome = document.querySelector("#pcNome");
  const filial = document.querySelector("#pcFilial");
  if (nome) nome.value = pcPerfil?.nome || "";
  if (filial) filial.value = pcPerfil?.filial || "";
  const senha = document.querySelector("#pcSenhaDiretoria");
  if (senha) senha.value = "";
  atualizarCamposCadastro();
  modal?.classList.add("aberto");
  setTimeout(() => nome?.focus(), 80);
}

function atualizarCamposCadastro() {
  const adm = pcAdm(document.querySelector("#pcNome")?.value);
  const executivo = adm || pcNomeDiretoria(document.querySelector("#pcNome")?.value);
  const filial = document.querySelector("#pcFilial");
  const senha = document.querySelector("#pcSenhaDiretoria");
  document.querySelector("#pcCampoFilial").hidden = executivo;
  document.querySelector("#pcCampoSenhaDiretoria").hidden = !executivo;
  filial.disabled = executivo;
  filial.required = !executivo;
  senha.disabled = !executivo;
  senha.required = executivo;
  senha.value = "";
  senha.removeAttribute("aria-invalid");
  document.querySelector("#pcSugestoes")?.replaceChildren();
  const status = document.querySelector("#pcStatusCadastro");
  status.textContent = "";
  status.classList.remove("erro");
  document.querySelector("#pcCadastro .pc-card-top p").textContent = executivo
    ? "Informe sua senha para acessar o Painel da Diretoria."
    : "Informe seu nome cadastrado como gestor e selecione sua filial.";
  document.querySelector("#pcFormulario .pc-entrar").textContent = adm ? "Entrar como ADM" : executivo ? "Entrar na Diretoria" : "Entrar no sistema";
}

function fecharCadastro() {
  if (!pcConectado || !pcPerfil) return;
  document.querySelector("#pcCadastro")?.classList.remove("aberto");
}

async function conectar() {
  if (!pcPerfil) {
    return false;
  }

  /*
   * Se já estiver conectado, não recria canal nem aguarda novamente.
   */
  if (pcCanalEstaPronto()) {
    return true;
  }

  /*
   * Se uma conexão já está em andamento, todos aguardam a mesma Promise.
   * Isso evita duas inscrições simultâneas e duas chamadas de track().
   */
  if (pcConexaoPromise) {
    return pcConexaoPromise;
  }

  const statusCadastro =
    document.querySelector("#pcStatusCadastro");

  pcConexaoPromise = new Promise(resolve => {
    pcResolverConexao = resolve;
  });

  const concluirConexao = resultado => {
    const resolver = pcResolverConexao;

    pcResolverConexao = null;
    pcConexaoPromise = null;

    resolver?.(resultado);
  };

  try {
    if (!pcSupabase) {
      const modulo =
        await import("./supabase-config.js");

      pcSupabase = modulo.supabase;
    }
  } catch (erro) {
    if (statusCadastro) {
      statusCadastro.textContent =
        "Não foi possível conectar ao servidor. Atualize a página e tente novamente.";
      statusCadastro.classList.add("erro");
    }

    console.error(
      "[PRESENÇA] Falha ao carregar a conexão do Supabase.",
      erro
    );

    concluirConexao(false);
    return false;
  }

  /*
   * Se existe um canal antigo que não está pronto, remove antes de criar
   * outro. Isso evita canal "zumbi" após uma tentativa anterior.
   */
  if (pcCanal && !pcCanalEstaPronto()) {
    try {
      await pcSupabase.removeChannel(pcCanal);
    } catch (_) {}

    pcCanal = null;
  }

  pcCanal = pcSupabase.channel(
    PC_CHANNEL,
    {
      config: {
        presence: {
          key: pcIdSessao()
        }
      }
    }
  );

  let finalizado = false;

  const finalizar = resultado => {
    if (finalizado) return;
    finalizado = true;
    concluirConexao(resultado);
  };

  /*
   * Timeout apenas para liberar a interface.
   * Não fica mais fazendo polling a cada 120 ms por até 8 segundos.
   */
  const timeout =
    window.setTimeout(
      () => {
        if (pcCanalEstaPronto()) {
          finalizar(true);
          return;
        }

        if (statusCadastro) {
          statusCadastro.textContent =
            "A conexão está demorando. Tente novamente.";
          statusCadastro.classList.add("erro");
        }

        finalizar(false);
      },
      5000
    );

  pcCanal
    .on(
      "presence",
      { event: "sync" },
      renderizarPresencas
    )
    .on(
      "presence",
      { event: "join" },
      renderizarPresencas
    )
    .on(
      "presence",
      { event: "leave" },
      renderizarPresencas
    )
    .on(
      "broadcast",
      { event: "cursor" },
      ({ payload }) =>
        receberCursor(payload)
    )
    .subscribe(status => {
      if (status === "SUBSCRIBED") {
        pcConectado = true;
        window.clearTimeout(timeout);

        if (statusCadastro) {
          statusCadastro.textContent =
            "Entrada confirmada. Você já está online.";
          statusCadastro.classList.remove("erro");
        }

        /*
         * IMPORTANTE:
         * Não esperamos track() para liberar a tela.
         * O usuário entra imediatamente e a presença é publicada em background.
         */
        void publicarPresenca(true);
        renderizarPresencas();

        finalizar(true);
        return;
      }

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        pcConectado = false;

        if (
          statusCadastro &&
          status !== "CLOSED"
        ) {
          statusCadastro.textContent =
            "Reconectando ao painel colaborativo...";
        }

        /*
         * Só falha a tentativa inicial se ainda não chegou a SUBSCRIBED.
         * Depois de conectado, o Supabase pode reconectar normalmente.
         */
        if (!finalizado) {
          window.clearTimeout(timeout);
          finalizar(false);
        }
      }
    });

  return pcConexaoPromise;
}

function abrirAcessoOnline() {
  const modal = document.querySelector("#pcAcesso");
  const senha = document.querySelector("#pcSenhaOnline");
  const erro = document.querySelector("#pcErroSenha");
  if (senha) senha.value = "";
  if (erro) erro.textContent = "";
  modal?.classList.add("aberto");
  setTimeout(() => senha?.focus(), 80);
}

function fecharAcessoOnline() {
  document.querySelector("#pcAcesso")?.classList.remove("aberto");
}

function instalarEstilos() {
  if (document.querySelector("#pcEstilos")) return;
  const style = document.createElement("style");
  style.id = "pcEstilos";
  style.textContent = `
    :root{--pc-verde:#0a8f68;--pc-escuro:#12374a;--pc-borda:#dce9e7}
    #pcBotao{position:static;width:fit-content;max-width:100%;min-height:32px;height:auto;margin:8px 0 0;padding:6px 9px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--monaco-muted,#607984);display:flex;align-items:center;gap:7px;box-shadow:none;font:600 11px/1.4 system-ui;cursor:pointer;transition:background .15s ease}
    #pcBotao:hover{background:var(--monaco-soft,#e8f4ef);color:var(--monaco-text,#203346)}
    #pcBotao:focus-visible{outline:2px solid var(--monaco-accent,#087052);outline-offset:2px}
    #pcBotao .pc-live{width:6px;height:6px;border-radius:50%;background:#16b981;box-shadow:none;animation:none}
    #pcQuantidade{min-width:14px;height:auto;border-radius:0;background:transparent;display:inline;font-weight:600}
    #pcPainel{position:fixed;right:22px;bottom:80px;z-index:2147481999;width:min(390px,calc(100vw - 28px));max-height:min(590px,calc(100vh - 110px));border:1px solid rgba(255,255,255,.9);border-radius:24px;background:rgba(250,253,253,.97);box-shadow:0 28px 70px rgba(16,53,70,.25);backdrop-filter:blur(22px);overflow:hidden;opacity:0;visibility:hidden;transform:translateY(15px) scale(.97);transition:.24s cubic-bezier(.16,1,.3,1)}
    #pcPainel.aberto{opacity:1;visibility:visible;transform:none}
    #pcCursores{position:fixed;inset:0;z-index:2147481500;pointer-events:none;overflow:hidden}.pc-cursor-remoto{position:absolute;left:0;top:0;opacity:0;transition:transform .12s linear,opacity .18s ease;will-change:transform}.pc-cursor-remoto.visivel{opacity:1}.pc-cursor-seta{display:block;width:0;height:0;border-top:8px solid #0d765e;border-right:6px solid transparent;filter:drop-shadow(0 2px 3px rgba(9,48,58,.2));transform:rotate(-18deg)}.pc-cursor-remoto b{display:block;max-width:190px;margin:1px 0 0 8px;padding:6px 9px;border:1px solid rgba(255,255,255,.82);border-radius:4px 11px 11px 11px;background:linear-gradient(135deg,#0d765e,#16546a);box-shadow:0 8px 22px rgba(9,48,58,.23);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:800 9px/1.1 system-ui}
    .pc-head{padding:20px 20px 16px;background:linear-gradient(145deg,#123e52,#0b725d);color:#fff;display:flex;align-items:center;justify-content:space-between}.pc-head strong{display:block;font:850 16px/1.2 system-ui}.pc-head span{display:block;margin-top:5px;color:#c8e9df;font:600 11px/1.2 system-ui}.pc-fechar{width:34px;height:34px;border:0;border-radius:11px;background:rgba(255,255,255,.12);color:#fff;font-size:21px;cursor:pointer}
    #pcLista{padding:12px;overflow:auto;max-height:410px}.pc-pessoa{position:relative;display:grid;grid-template-columns:44px 1fr 10px;gap:11px;align-items:center;padding:12px;border:1px solid transparent;border-radius:17px}.pc-pessoa+.pc-pessoa{margin-top:4px}.pc-pessoa:hover,.pc-pessoa.pc-eu{background:#f0f8f6;border-color:#dcece8}.pc-avatar{width:42px;height:42px;border-radius:14px;background:linear-gradient(135deg,#d9f4eb,#cce4ed);color:#11634f;display:grid;place-items:center;font:900 12px system-ui}.pc-pessoa strong,.pc-pessoa span,.pc-pessoa small{display:block;font-family:system-ui}.pc-pessoa strong{color:#183b4c;font-size:12px}.pc-pessoa span{margin-top:3px;color:#65808b;font-size:10px;font-weight:750}.pc-pessoa small{margin-top:5px;color:#78919a;font-size:9px;line-height:1.35}.pc-ponto{width:8px;height:8px;border-radius:50%;background:#1bc887;box-shadow:0 0 0 4px rgba(27,200,135,.11)}.pc-vazio{padding:30px 18px;text-align:center;color:#718991;font:650 11px/1.5 system-ui}.pc-footer{padding:12px 16px 16px;border-top:1px solid #e4eeec}.pc-trocar{width:100%;height:39px;border:1px solid #d9e7e4;border-radius:12px;background:#fff;color:#315665;font:800 10px system-ui;cursor:pointer}.pc-trocar:hover{border-color:#90c8ba;background:#f4faf8}
    #pcCadastro,#pcAcesso{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(8,29,40,.58);backdrop-filter:blur(9px);opacity:0;visibility:hidden;transition:.2s ease}#pcCadastro.aberto,#pcAcesso.aberto{opacity:1;visibility:visible}.pc-card{width:min(450px,100%);border:1px solid rgba(255,255,255,.86);border-radius:27px;background:#fff;box-shadow:0 34px 90px rgba(5,30,43,.34);overflow:hidden;transform:translateY(13px) scale(.98);transition:.3s cubic-bezier(.16,1,.3,1)}#pcCadastro.aberto .pc-card,#pcAcesso.aberto .pc-card{transform:none}.pc-card-top{padding:28px;background:linear-gradient(145deg,#123e52,#08785d);color:#fff}.pc-card-top em{display:inline-flex;padding:6px 9px;border-radius:8px;background:rgba(255,255,255,.12);font:800 9px system-ui;font-style:normal;letter-spacing:.08em}.pc-card-top h2{margin:13px 0 7px;font:850 23px/1.15 system-ui}.pc-card-top p{margin:0;color:#cbe7df;font:500 11px/1.5 system-ui}.pc-form{padding:24px}.pc-form label{display:block;margin-bottom:14px;color:#315565;font:800 10px system-ui}.pc-form input,.pc-form select{box-sizing:border-box;width:100%;height:48px;margin-top:7px;padding:0 14px;border:1px solid #d9e7e4;border-radius:13px;background:#f9fbfb;color:#173d4d;font:700 12px system-ui;outline:none}.pc-form input:focus,.pc-form select:focus{border-color:#39a989;box-shadow:0 0 0 4px rgba(57,169,137,.11);background:#fff}.pc-acoes{display:grid;grid-template-columns:auto 1fr;gap:9px;margin-top:20px}.pc-cancelar,.pc-entrar{height:46px;border-radius:13px;font:850 11px system-ui;cursor:pointer}.pc-cancelar{display:none;padding:0 17px;border:1px solid #dce7e5;background:#fff;color:#607984}.pc-entrar{border:0;background:linear-gradient(135deg,#123e52,#078661);color:#fff;box-shadow:0 12px 24px rgba(7,134,97,.2)}.pc-status{min-height:18px;margin:4px 0 0;color:#4d7468;font:750 10px/1.4 system-ui}.pc-status.erro,.pc-erro-senha{color:#c43d4d}.pc-acesso-card{width:min(390px,100%)}.pc-acesso-card .pc-card-top{background:linear-gradient(145deg,#172f43,#174e61)}.pc-acesso-acoes{display:grid;grid-template-columns:1fr 1.4fr;gap:9px;margin-top:18px}.pc-voltar{height:46px;border:1px solid #dce7e5;border-radius:13px;background:#fff;color:#607984;font:850 11px system-ui;cursor:pointer}.pc-erro-senha{min-height:18px;margin-top:8px;font:750 10px/1.4 system-ui}
    #pcCampoFilial[hidden],#pcCampoSenhaDiretoria[hidden]{display:none!important}
    @keyframes pcPulse{50%{box-shadow:0 0 0 8px rgba(98,242,180,0)}}
    @media(max-width:600px){#pcPainel{right:14px;bottom:72px}.pc-card-top{padding:23px}.pc-form{padding:20px}}
  `;
  document.head.append(style);
}

function instalarInterface() {
  instalarEstilos();
  const raiz = document.createElement("div");
  raiz.id = "pcRaiz";
  raiz.innerHTML = `
    <div id="pcCursores" aria-hidden="true"></div>
    <button id="pcBotao" type="button" aria-expanded="false" aria-controls="pcPainel" title="Ver colaboradores online"><span class="pc-live"></span><span>Online</span><b id="pcQuantidade">0</b></button>
    <aside id="pcPainel" aria-label="Colaboradores online">
      <header class="pc-head"><div><strong>Equipe online</strong><span id="pcResumo">0 pessoas online</span></div><button class="pc-fechar" type="button" aria-label="Fechar">×</button></header>
      <div id="pcLista"></div>
      <footer class="pc-footer"><button class="pc-trocar" type="button">Trocar meu nome ou filial</button></footer>
    </aside>
    <div id="pcCadastro" role="dialog" aria-modal="true" aria-labelledby="pcTitulo">
      <form class="pc-card" id="pcFormulario">
        <div class="pc-card-top"><em>PRESENÇA COLABORATIVA</em><h2 id="pcTitulo">Como podemos identificar você?</h2><p>Seu nome e sua filial serão exibidos somente para quem estiver usando o sistema agora.</p></div>
        <div class="pc-form">
          <label>SEU NOME<input id="pcNome" maxlength="60" autocomplete="name" placeholder="Digite seu nome" required></label>
          <label id="pcCampoFilial">SUA FILIAL<select id="pcFilial" required><option value="">Selecione a filial</option>${PC_FILIAIS.map(f => `<option value="${f}">${f}</option>`).join("")}</select></label>
          <label id="pcCampoSenhaDiretoria" hidden>SENHA DA DIRETORIA<input id="pcSenhaDiretoria" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Digite sua senha" aria-describedby="pcStatusCadastro" disabled></label>
          <div id="pcSugestoes"></div><div id="pcStatusCadastro" class="pc-status" aria-live="polite"></div>
          <div class="pc-acoes"><button class="pc-cancelar" type="button">Cancelar</button><button class="pc-entrar" type="submit">Entrar no sistema</button></div>
        </div>
      </form>
    </div>
    <div id="pcAcesso" role="dialog" aria-modal="true" aria-labelledby="pcAcessoTitulo">
      <form class="pc-card pc-acesso-card" id="pcFormularioAcesso">
        <div class="pc-card-top"><em>ÁREA RESTRITA</em><h2 id="pcAcessoTitulo">Quem está online?</h2><p>Informe a senha administrativa para visualizar a localização da equipe.</p></div>
        <div class="pc-form">
          <label>SENHA DE ACESSO<input id="pcSenhaOnline" type="password" inputmode="numeric" autocomplete="off" placeholder="Digite a senha" required></label>
          <div id="pcErroSenha" class="pc-erro-senha" aria-live="polite"></div>
          <div class="pc-acesso-acoes"><button class="pc-voltar" type="button">Voltar</button><button class="pc-entrar" type="submit">Acessar painel</button></div>
        </div>
      </form>
    </div>`;
  document.body.append(raiz);
  // No rodapé do menu, o indicador não cobre tabelas nem ações da página.
  const rodape = document.querySelector(".sidebar-footer");
  if (rodape) rodape.append(document.querySelector("#pcBotao"));

  document.querySelector("#pcBotao")?.addEventListener("click", () => pcPainelAberto ? fecharPainel() : abrirPainel());
  document.querySelector(".pc-fechar")?.addEventListener("click", fecharPainel);
  document.querySelector(".pc-trocar")?.addEventListener("click", abrirCadastro);
  document.querySelector(".pc-cancelar")?.addEventListener("click", fecharCadastro);
  document.querySelector("#pcCadastro")?.addEventListener("click", evento => {
    if (evento.target.id === "pcCadastro") fecharCadastro();
  });
  document.querySelector("#pcNome")?.addEventListener("input", atualizarCamposCadastro);
  document.querySelector("#pcNome")?.addEventListener("change", atualizarCamposCadastro);
  document.querySelector("#pcFormulario")?.addEventListener("submit", async evento => {
    evento.preventDefault();

    let nome =
      document.querySelector("#pcNome")
        ?.value
        .trim();

    const filial =
      document.querySelector("#pcFilial")
        ?.value;

    const adm = pcAdm(nome);
    const executivo = adm || pcNomeDiretoria(nome);
    if (!nome || (!executivo && !filial)) return;
    if (executivo && document.querySelector("#pcSenhaDiretoria")?.value !== PC_SENHA_DIRETORIA) {
      const status = document.querySelector("#pcStatusCadastro");
      status.textContent = "Senha incorreta. Tente novamente.";
      status.classList.add("erro");
      const senha = document.querySelector("#pcSenhaDiretoria");
      senha.setAttribute("aria-invalid", "true");
      senha.focus();
      senha.select();
      return;
    }
    if(!executivo){
      const status=document.querySelector("#pcStatusCadastro");
      const btn=evento.submitter||document.querySelector("#pcFormulario .pc-entrar");
      btn.disabled=true;
      try{
        await pcCarregarGestores();
        const encontrados=pcCorrespondencias(nome,filial);
        const exatos=encontrados.filter(p=>pcNormal(p.nome)===pcNormal(nome));
        const candidatos=exatos.length?exatos:encontrados;
        if(candidatos.length!==1){
          status.textContent=candidatos.length?"Mais de um gestor encontrado. Selecione o nome completo na lista abaixo.":"Nome não encontrado na lista de gestores ativos desta filial.";
          status.classList.add("erro");
          const lista=document.querySelector("#pcSugestoes");lista.replaceChildren();
          candidatos.forEach(p=>{const b=document.createElement("button");b.type="button";b.textContent=p.nome;b.style.cssText="display:block;margin:5px 0";b.onclick=()=>{document.querySelector("#pcNome").value=p.nome;lista.replaceChildren();};lista.append(b);});
          return;
        }
        nome=candidatos[0].nome;
      }catch(err){status.textContent=err.message;status.classList.add("erro");return;}finally{btn.disabled=false;}
    }
    document.querySelector("#pcSenhaDiretoria").value = "";
    salvarPerfil({ nome: adm?"ADM":executivo?"Abel":nome, filial: adm?"ADMINISTRAÇÃO":executivo?"DIRETORIA":filial, diretoriaAutenticada: executivo&&!adm, adminAutenticado:adm });
    pcAcessoOnline=adm;
    if (executivo&&!adm) {
      document.querySelector("#pcCadastro")?.classList.remove("aberto");
      document.querySelector("#diretoriaNav")?.click();
    }

    const botaoEntrar =
      evento.submitter ||
      document.querySelector(
        "#pcFormulario .pc-entrar"
      );

    const status =
      document.querySelector(
        "#pcStatusCadastro"
      );

    if (botaoEntrar) {
      botaoEntrar.disabled = true;
      botaoEntrar.textContent =
        "Conectando...";
    }

    if (status) {
      status.textContent =
        "Conectando ao painel colaborativo...";
      status.classList.remove("erro");
    }

    pcUltimoEstado = "";

    const conectado =
      await conectar();

    if (conectado) {
      /*
       * Assim que o Supabase responde SUBSCRIBED, fecha imediatamente.
       * Não existe mais um segundo track() bloqueando o botão.
       */
      document
        .querySelector("#pcCadastro")
        ?.classList
        .remove("aberto");

      if (botaoEntrar) {
        botaoEntrar.disabled = false;
        botaoEntrar.textContent =
          "Entrar no sistema";
      }

      return;
    }

    /*
     * Uma tentativa que falhou precisa permitir novo canal.
     */
    if (pcCanal && !pcCanalEstaPronto()) {
      try {
        await pcSupabase?.removeChannel?.(
          pcCanal
        );
      } catch (_) {}

      pcCanal = null;
    }

    /*
     * Presença colaborativa é opcional: indisponibilidade do Realtime
     * não pode impedir o acesso aos módulos nem aos lançamentos.
     * O perfil já foi salvo; permite entrada sem presença online.
     */
    console.warn(
      "[PRESENÇA] Realtime indisponível; acesso ao sistema liberado sem presença online."
    );
    document.querySelector("#pcCadastro")?.classList.remove("aberto");

    if (status) {
      status.textContent = "";
      status.classList.remove("erro");
    }

    if (botaoEntrar) {
      botaoEntrar.disabled = false;
      botaoEntrar.textContent = "Entrar no sistema";
    }
  });

  document.querySelector(".pc-voltar")?.addEventListener("click", fecharAcessoOnline);
  document.querySelector("#pcFormularioAcesso")?.addEventListener("submit", evento => {
    evento.preventDefault();
    const senha = document.querySelector("#pcSenhaOnline")?.value || "";
    const erro = document.querySelector("#pcErroSenha");
    if (senha !== PC_SENHA_ONLINE) {
      if (erro) erro.textContent = "Senha incorreta. Tente novamente.";
      document.querySelector("#pcSenhaOnline")?.select();
      return;
    }
    pcAcessoOnline = true;
    fecharAcessoOnline();
    abrirPainel();
  });
}

function instalarObservadores() {
  document.addEventListener("pointermove", enviarCursor, { passive: true });
  document.addEventListener("click", evento => {
    if (evento.target.closest(".module-toggle,.nav-btn,.pix-menu-btn,.crm-menu-btn,.compras-menu-btn,.garantia-menu-btn,[data-compras-view],[data-module='compras']")) {
      agendarPublicacao();
      setTimeout(limparCursoresForaDoContexto, 700);
    }
    if (pcPainelAberto && !evento.target.closest("#pcPainel,#pcBotao")) fecharPainel();
  }, true);
  document.addEventListener("change", evento => {
    if (evento.target.matches('input[type="month"],select')) {
      agendarPublicacao();
      limparCursoresForaDoContexto();
    }
  }, true);
  document.addEventListener("visibilitychange", async () => {
    if (!pcCanal) return;
    if (document.hidden) {
      try { await pcCanal.untrack(); } catch (_) {}
    } else {
      pcUltimoEstado = "";

      if (pcCanalEstaPronto()) {
        await publicarPresenca(true);
      }
    }
  });
  window.addEventListener("beforeunload", () => {
    if (pcCanalEstaPronto()) {
      void pcCanal.untrack();
    }
  });
  setInterval(() => publicarPresenca(true), 60000);

  let contextoObservado = "";
  const observarContexto = new MutationObserver(() => {
    window.clearTimeout(pcObserverTimer);

    pcObserverTimer = window.setTimeout(() => {
      try {
        const atual = estadoAtual();
        const assinatura =
          `${atual.modulo}|${atual.area}|${atual.competencia}`;

        if (assinatura === contextoObservado) return;

        contextoObservado = assinatura;
        limparCursoresForaDoContexto();
        agendarPublicacao(true);
      } catch (erro) {
        /*
         * O observador é apenas um recurso auxiliar de presença.
         * Nunca pode derrubar ou travar o restante do sistema.
         */
        console.debug(
          "[PRESENÇA] Atualização de contexto ignorada:",
          erro?.message || erro
        );
      }
    }, 140);
  });

  observarContexto.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "aria-selected"]
  });
}

async function iniciarPresenca() {
  instalarInterface();
  instalarObservadores();
  abrirCadastro();

  /*
   * Pré-aquece apenas o módulo de conexão enquanto o usuário preenche
   * nome/filial. Não cria canal, não envia presença e não consome Realtime.
   * Quando ele clicar em "Entrar", a dependência já tende a estar em memória.
   */
  void import("./supabase-config.js")
    .then(modulo => {
      pcSupabase =
        pcSupabase ||
        modulo.supabase;
    })
    .catch(() => {});

  console.info(
    `[PRESENÇA] Módulo ativo — ${PC_VERSION}.`
  );
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarPresenca, { once: true });
} else {
  iniciarPresenca();
}

