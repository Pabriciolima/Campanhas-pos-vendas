import {escolherNpsIndependentePix} from './pix-importacao-nps-independente.js?v=20261204-npssolo27';
import {explicarErroImportacaoPix,renderizarErroImportacaoPix} from './pix-importacao-erros.js?v=20261204-erro24';
import {criarLoadingImportacaoPix} from './pix-importacao-loading.js?v=20261211-central';
import {atualizarInativosRevisaoPix,linhaRevisaoExcluidaPix,removerLinhaRevisaoPix} from './pix-importacao-revisao-core.js?v=20261204-nomes21';
import {aplicarOsImportacaoPix,preencherOsSalvaPix,chaveOsImportacaoPix,usaOsImportacaoPix} from './pix-importacao-os-core.js?v=20261204-nomes21';
import {lerPdfVisualPix,extrairTextoOuVisualPix} from './pix-importacao-pdf-visual.js?v=20261203-preferencias13';
import {instalarEntradaNpsPix} from './pix-importacao-nps-entrada.js?v=20261202-colar7';
import {lerPrintRelatorioPix,tipoRelatorioPix,concluirRevisaoPrintPix} from './pix-importacao-relatorio-imagem.js?v=20261204-nomes21';
import {resumirNpsSemanaPix} from './pix-importacao-nps-semana.js?v=20261117-aviso1';
import {criarMiniaturasPix,renderizarCartoesPix} from './pix-importacao-miniaturas.js?v=20261203-preferencias13';
import {escolherVersoesImportacaoPix} from './pix-importacao-comparacao.js?v=20261204-data18';
import {lerImagemNps,lerImagemNpsGeral} from './pix-importacao-nps-imagem.js?v=20261204-npsocr28';
import {vincularNps,aplicarNpsImportacao,percentualNpsImportacao,filiaisDestinoNpsGeral,filtrarNpsGeralImportacao} from './pix-importacao-nps-core.js?v=20261210-nps-auto';
import {analisarPaginas,consolidar,cargoTipo,normalizar,ativoImportacaoPix,candidatosNomeImportacaoPix,opcoesVinculoPix} from './pix-importacao-core.js?v=20261210-duplicidade-resolucao';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moeda=n=>n==null?'—':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
let documentos=[],base=null,resultado=null,vinculos={},excluidos=new Set(),ocupado=false,salvo=false,geracao=0,fase='',arquivosImportacao=[],pdfPromise,npsDocs=[],npsLinks={},npsLidos=[];
const npsAtivos=()=>npsDocs.filter(d=>npsLidos.some(r=>r.arquivo===d.arquivo&&(d.tipo!=='geral'||(!documentos.length||Number($('#pin-semana').value)===4)&&r.geral)));
const aptos=()=>resultado?.linhas.filter(r=>r.completo)||[];


let calendarioMensal={},chaveCalendario='',consultaCalendario=0;
const modoMensal=()=>documentos.length>1&&new Set(documentos.map(d=>d.inicio)).size>1&&$('#pin-semana')?.value==='auto';
const semanaData=d=>Number($('#pin-datas-lote')?.querySelector('[data-data="'+d+'"]')?.value||0);
const mensalPronto=()=>modoMensal()&&!resultado?.pendencias?.length&&new Set(documentos.map(d=>d.inicio.slice(0,7))).size===1&&aptos().length>0&&aptos().every(l=>[1,2,3,4].includes(semanaData(l.dataImportacao||l.inicio)))&&!npsDocs.length;
async function calendarioMensalPix(datas,filial){
 const chave=filial+'|'+datas.join('|');if(chave===chaveCalendario)return;
 chaveCalendario=chave;calendarioMensal={};const token=++consultaCalendario;
 try{const mapa=await window.obterCalendarioImportacaoPix(datas[0].slice(0,7),filial);if(token!==consultaCalendario)return;calendarioMensal=mapa;renderCalendarioMensalPix(datas);atualizarAcoes();}catch(e){if(token===consultaCalendario)status('Não foi possível consultar o calendário real. Confira as semanas manualmente.',true);}
}
function renderResumoSemanalPix(){
 const el=$('#pin-resumo-semanal');if(!el)return;
 const rows=resultado?.linhas||[];
 el.innerHTML=[1,2,3,4].map(w=>{
 const ds=[...$('#pin-datas-lote').querySelectorAll('[data-data]')].filter(x=>Number(x.value)===w).map(x=>x.dataset.data);
 const grupos=new Map();
 for(const l of rows.filter(l=>ds.includes(l.dataImportacao||l.inicio))){const k=String(l.funcionarioId);if(!grupos.has(k))grupos.set(k,{nome:l.nome,cargo:l.cargo,meta:0,realizado:0,dias:0,pendentes:0});const g=grupos.get(k);g.meta+=Number(l.meta)||0;g.realizado+=Number(l.realizado)||0;if(l.completo)g.dias++;else{g.pendentes++;g.faltantes=[...new Set([...(g.faltantes||[]),...(l.faltantes||[])])];}}
 return '<details class="pin-group" style="border:1px solid #367b79;border-radius:10px;padding:12px;margin:8px 0" '+(w===1?'open':'')+'><summary style="cursor:pointer;font-weight:700">S0'+w+' · Semana '+w+' — '+ds.length+' dias · '+grupos.size+' colaboradores</summary><p>'+ds.map(d=>esc(d.split('-').reverse().join('/'))).join(' · ')+'</p><div class="pin-table-wrap"><table><thead><tr><th>Colaborador / cargo</th><th>Meta do lote</th><th>Realizado do lote</th><th>Atingimento</th><th>Dias completos / pendentes</th></tr></thead><tbody>'+[...grupos.values()].map(g=>'<tr><td><strong>'+esc(g.nome)+'</strong><small>'+esc(g.cargo)+'</small>'+(g.pendentes?'<small class="pin-pending">Parcial · '+esc((g.faltantes||[]).join(', ')||'Conferência pendente')+'</small>':'')+'</td><td>'+moeda(g.meta)+'</td><td>'+moeda(g.realizado)+'</td><td>'+(g.meta>0?(100*g.realizado/g.meta).toFixed(2)+'%':'—')+'</td><td>'+g.dias+' / '+g.pendentes+'</td></tr>').join('')+'</tbody></table></div></details>';
 }).join('');
}
function renderCalendarioMensalPix(datas){
 const el=$('#pin-datas-lote');if(!el||!modoMensal())return;
 const anteriores=Object.fromEntries([...el.querySelectorAll('[data-data]')].filter(x=>x.value).map(x=>[x.dataset.data,x.value]));
 el.hidden=false;el.style.cssText='padding:16px;border:1px solid #367b79;border-radius:12px;margin:12px 0';
 el.innerHTML='<h2>Central de importação mensal</h2><p>'+esc($('#pin-filial-origem').value)+' · '+esc(datas[0].slice(0,7))+'</p><div style="display:flex;gap:24px;margin:12px 0"><strong>'+documentos.length+' documentos</strong><strong>'+datas.length+' datas</strong></div><p>Prévia dos valores deste lote, não da bonificação final. Datas sem calendário exigem confirmação.</p><details open><summary>Distribuição pelo calendário da campanha</summary><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;padding:12px 0">'+datas.map(d=>{const v=calendarioMensal[d]||[],dia=new Date(d+'T12:00:00').getDay();return '<label>'+esc(d.split('-').reverse().join('/'))+' · '+(v.length===1?'Calendário salvo':'Confirmar')+' <select data-data="'+esc(d)+'" '+(dia===0?'disabled':'')+'><option value="">Selecione</option>'+[1,2,3,4].map(w=>'<option value="'+w+'" '+(Number(anteriores[d]||(v.length===1?v[0]:0))===w?'selected':'')+'>Semana '+w+'</option>').join('')+'</select></label>';}).join('')+'</div></details><div id="pin-resumo-semanal"></div>';
 el.querySelectorAll('[data-data]').forEach(x=>x.onchange=()=>{$('#pin-conferido').checked=false;renderResumoSemanalPix();atualizarAcoes();});renderResumoSemanalPix();
}
async function solicitarOsCentralPix(linhas,semana,vals){
 const pendentes=[...new Map(linhas.filter(l=>l.osErroImportacao).map(l=>[chaveOsImportacaoPix(l,semana),l])).entries()];if(!pendentes.length)return linhas;
 const dialog=document.createElement('dialog');dialog.style.cssText='width:min(560px,92vw);max-height:85vh;overflow:auto;padding:24px;border:1px solid #367b79;border-radius:16px;background:#14232e;color:#fff;z-index:2147483647';
 dialog.innerHTML='<h2>O.S. em aberto — Semana 4</h2><p>O faturamento pode ser importado mesmo sem estes indicadores. Informe os percentuais disponíveis ou deixe em branco para completar depois. A bonificação continua sujeita à política.</p><form method="dialog">'+pendentes.map(([k,l],i)=>'<label style="display:block;margin:12px 0">'+esc(l.nome)+' · '+esc(l.filial)+'<input style="display:block;width:100%;margin-top:5px" type="number" min="0" max="100" step="0.01" placeholder="Pendente" data-os-index="'+i+'"></label>').join('')+'<button type="submit" style="padding:12px;background:#087e72;color:white;border:0;border-radius:8px;width:100%">Continuar importação</button></form>';
 document.body.append(dialog);try{await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close();});dialog.showModal();});for(const input of dialog.querySelectorAll('[data-os-index]'))if(input.value!==''&&input.checkValidity())vals[pendentes[Number(input.dataset.osIndex)][0]]=input.value;return aplicarOsImportacaoPix(linhas,semana,vals);}finally{dialog.remove();}
}
async function confirmarMensalPix(){
 if(!mensalPronto()||!$('#pin-conferido').checked)return;
 if(new Set(documentos.map(d=>d.inicio.slice(0,7))).size!==1){status('Importe uma competência por lote.',true);return;}
 ocupado=true;fase='conferencia';atualizarAcoes();const concluidas=[];
 try{
 const grupos=[1,2,3,4].map(w=>({w,linhas:aptos().filter(l=>semanaData(l.dataImportacao||l.inicio)===w)})).filter(g=>g.linhas.length);
 for(const g of grupos){if(g.w===4){const regs=await window.consultarNpsImportacaoPix(g.linhas[0].inicio.slice(0,7),4);const vals={};preencherOsSalvaPix(g.linhas,regs,4,vals);g.linhas=aplicarOsImportacaoPix(g.linhas,4,vals);g.linhas=await solicitarOsCentralPix(g.linhas,4,vals);}const c=await window.conferirConflitosImportacaoPix(g.linhas,g.w);g.resolucoes=c.length?await escolherVersoesImportacaoPix(c):{};if(g.resolucoes===null){status('Conferência cancelada. Nenhum dado gravado.');return;}}
 fase='gravacao';atualizarAcoes();
 for(const g of grupos){status('Gravando Semana '+g.w+'…');const r=await window.confirmarImportacaoPix(g.linhas,g.w,{resolucoes:g.resolucoes,exigirConferencia:true,excluidos:[...excluidos],arquivos:arquivosImportacao});concluidas.push('S'+g.w+': '+r.quantidade+' lançamento(s)');}
 salvo=true;status(concluidas.join(' · '));ocupado=false;fase='';atualizarAcoes();await informeImportacao(concluidas.join('\n'),{titulo:'Importação mensal concluída'});reiniciarImportacaoConcluidaPix();
 }catch(e){status((concluidas.length?'Semanas já concluídas: '+concluidas.join(', ')+'. ':'')+(e.message||e),true);}finally{ocupado=false;fase='';atualizarAcoes();}
}

const competenciaNpsPix=()=>documentos.length?($('#pin-data')?.value||resultado?.periodo?.inicio||'').slice(0,7):$('#pin-nps-competencia')?.value||'';
const individuaisNpsPix=()=>npsLidos.filter(r=>!r.geral&&r.vinculado&&r.elegivel&&!r.erro);
const geraisNpsPix=()=>npsLidos.filter(r=>r.geral&&r.vinculado&&!r.erro);
async function carregarBaseNpsPix(){
 if(!base)base=await window.obterBaseImportacaoPix();
 if(!documentos.length)recalcular();
}
async function confirmarSomenteNpsPix(){
 const competencia=competenciaNpsPix(),semana=Number($('#pin-semana').value);
 if(!$('#pin-nps-conferido').checked||!competencia||!semana){status('Selecione a competência, a semana e confira os dados do NPS.',true);return;}
 const linhas=individuaisNpsPix();
 if(linhas.some(r=>! [1,2,3,4].includes(r.semanaDestino))){status('Escolha a semana de cada imagem individual.',true);return;}
 const gerais=geraisNpsPix();
 ocupado=true;fase='conferencia';atualizarAcoes();
 try{
  const lotes=[];for(const w of [1,2,3,4]){const grupo=linhas.filter(r=>r.semanaDestino===w);if(!grupo.length)continue; if(new Set(grupo.map(r=>String(r.funcionarioId))).size!==grupo.length)throw Error('NPS repetido na semana '+w+'. Remova a linha duplicada antes de salvar.');const contexto={competencia,semana:w};const conflitos=await window.conferirNpsIndependentePix(grupo,contexto);const resolucoes=await escolherNpsIndependentePix(conflitos);if(resolucoes===null)return;lotes.push({grupo,contexto,resolucoes});}
  fase='gravacao';atualizarAcoes();const r={quantidade:0,mantidos:0};for(const lote of lotes){const x=await window.confirmarNpsIndependentePix(lote.grupo,{...lote.contexto,resolucoes:lote.resolucoes,arquivos:arquivosImportacao});r.quantidade+=x.quantidade||0;r.mantidos+=x.mantidos||0;status('Semana '+lote.contexto.semana+' concluída.');}
  status(`${r.quantidade} NPS salvo(s); ${r.mantidos} mantido(s). Faturamento, dias, ticket, margem e O.S. preservados.${geraisNpsPix().length?' Confira também o NPS geral pelos botões de cada unidade.':''} ${r.aviso||''}`);
  let totalGeral=0;
  for(const g of gerais){ocupado=false;fase='';atualizarAcoes();const ok=await window.conferirNpsFilialImportacao({filial:g.filiais?.[0]||g.filial,competencia,semana:4,meta:g.meta,realizado:g.realizado,origem:g.origem});if(!ok){status('NPS individual salvo quando aplicável. NPS geral ainda pendente; confira e confirme novamente.',true);return;}totalGeral++;}
  salvo=true;ocupado=false;fase='';atualizarAcoes();await informeImportacao(`${r.quantidade} NPS individual(is) salvo(s); ${r.mantidos} mantido(s); ${totalGeral} NPS geral(is) confirmado(s).`,{titulo:'Importação de NPS concluída'});reiniciarImportacaoConcluidaPix();
 }catch(e){status(e,true);}finally{ocupado=false;fase='';atualizarAcoes();}
}


let valoresOsImportacaoPix={};
let painelMiniaturas;
function miniaturasPix(){return painelMiniaturas ||= criarMiniaturasPix({render:itens=>{
 for(const [grupo,id,contador] of [['pdf','pin-arquivos-lista','pin-pdf-resumo'],['nps','pin-nps-miniaturas','pin-nps-resumo'],['geral','pin-nps-geral-miniaturas','pin-geral-resumo']]){
  const lista=itens.filter(i=>i.grupo===grupo),el=$('#'+id),resumo=$('#'+contador);
  if(el)el.innerHTML=renderizarCartoesPix(lista);
  if(grupo==='pdf'&&lista.length){const detalhes=$('#pin-documentos-detalhes');if(detalhes)detalhes.open=true;}
  if(resumo)resumo.textContent=lista.length?lista.length+' arquivo(s) selecionado(s)':grupo==='pdf'?'Adicione relatórios em PDF, PNG, JPG ou WebP':'Adicione uma imagem de NPS';
 }
}});}
async function miniaturaPdfPix(pdf){
 try{const pagina=await pdf.getPage(1),v=pagina.getViewport({scale:1}),viewport=pagina.getViewport({scale:240/Math.max(v.width,v.height)}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await pagina.render({canvasContext:canvas.getContext('2d'),viewport,background:'#ffffff'}).promise;return canvas.toDataURL('image/jpeg',.78);}catch{return '';}
}


let consultaNpsToken=0,consultaNpsChave='';
async function atualizarAvisoNpsSemanaPix(){
 const el=$('#pin-nps-salvo');if(!el)return;
 const competencia=($('#pin-data')?.value||resultado?.periodo?.inicio||'').slice(0,7),semana=Number($('#pin-semana')?.value);
 if(!resultado||!base||!competencia||![1,2,3,4].includes(semana)){consultaNpsToken++;consultaNpsChave='';el.hidden=true;el.replaceChildren();return;}
 const chave=JSON.stringify([geracao,competencia,semana,aptos().map(l=>String(l.funcionarioId)).sort(),npsDocs.length]);
 if(chave===consultaNpsChave)return;
 consultaNpsChave=chave;const token=++consultaNpsToken;
 if(typeof window.consultarNpsImportacaoPix!=='function'){el.hidden=true;return;}
 el.hidden=false;el.className='pin-nps-saved';el.textContent='Consultando o NPS já lançado nesta semana…';
 try{
  const registros=await window.consultarNpsImportacaoPix(competencia,semana);
  if(token!==consultaNpsToken)return;
  if(preencherOsSalvaPix(aptos(),registros,semana,valoresOsImportacaoPix)){resultado.linhas=aplicarOsImportacaoPix(resultado.linhas,semana,valoresOsImportacaoPix);$('#pin-conferido').checked=false;renderOsImportacaoPix();atualizarAcoes();}
  const resumo=resumirNpsSemanaPix(aptos(),base.participantes,registros,competencia,semana);
  if(!resumo.aptos.length){el.hidden=true;return;}
  const pct=v=>Number(v).toLocaleString('pt-BR')+'%';
  const periodo='Semana '+semana+' · '+competencia.slice(5)+'/'+competencia.slice(0,4);
  if(!resumo.salvos.length){el.className='pin-nps-saved is-pending';el.innerHTML='<strong>NPS ainda não lançado · '+esc(periodo)+'</strong><p>Nenhum dos consultores elegíveis deste lote possui NPS salvo nesta semana. Você pode enviar a imagem acima.</p>';return;}
  const completo=!resumo.pendentes.length;
  el.className='pin-nps-saved'+(completo?' is-complete':' is-pending');
  el.innerHTML='<strong>'+(completo?'✓ NPS já lançado nesta semana':'NPS parcialmente lançado nesta semana')+' · '+esc(periodo)+'</strong><p>'+resumo.salvos.length+' de '+resumo.aptos.length+' consultor(es) deste lote já têm NPS salvo. '+(completo?'Não precisa enviar a imagem novamente. Sem uma nova imagem, o NPS já lançado será mantido.':'Envie a imagem somente se precisar preencher os consultores pendentes. Os valores já salvos serão preservados sem nova informação.')+'</p><details><summary>Ver quem já tem NPS lançado</summary>'+resumo.salvos.map(l=>'<div><b>'+esc(l.nome)+'</b><span>'+esc(l.filial)+' · Meta '+pct(l.metaNps)+' · Realizado '+pct(l.realizadoNps)+'</span></div>').join('')+'</details>'+(resumo.pendentes.length?'<details><summary>'+resumo.pendentes.length+' consultor(es) ainda sem NPS confirmado</summary>'+resumo.pendentes.map(l=>'<div><b>'+esc(l.nome)+'</b><span>'+esc(l.filial)+'</span></div>').join('')+'</details>':'')+(npsDocs.length?'<p class="pin-nps-saved-note">Você selecionou uma nova imagem. Ela só substituirá valores diferentes após sua escolha na comparação.</p>':'');
 }catch{
  if(token!==consultaNpsToken)return;consultaNpsChave='';el.className='pin-nps-saved is-pending';el.textContent='Não foi possível consultar o NPS já salvo. Não considere a semana como pendente: tente abrir novamente a importação. Os valores existentes serão preservados.';
 }
}

let loadingImportacaoPix;
function sincronizarLoadingPix(mensagem){const el=$('#pin-status');if(!el)return;loadingImportacaoPix ||= criarLoadingImportacaoPix(el);loadingImportacaoPix.atualizar({ocupado,fase,mensagem:mensagem||el.textContent,erro:el.classList.contains('pin-error')});}
function status(texto,erro=false){const el=$('#pin-status');if(erro)renderizarErroImportacaoPix(el,texto,{competencia:$('#pin-data')?.value.slice(0,7),semana:$('#pin-semana')?.value});else{el.textContent=texto;el.classList.remove('pin-error');el.setAttribute('role','status');el.setAttribute('aria-live','polite');}sincronizarLoadingPix();if(erro){el.tabIndex=-1;el.scrollIntoView({behavior:'smooth',block:'center'});el.focus({preventScroll:true});}}
function atualizarGuiaPix(){
 const filial=$('#pin-filial-origem'),semana=$('#pin-semana');if(!filial||!semana)return;
 const ativo=!salvo;const exigeFilial=!!(documentos.length||$('#pin-arquivos')?.files?.length);const temFilial=!!filial.value;
 for(const [el,estado] of [[filial,ativo&&exigeFilial?(temFilial?'ok':'pendente'):''],[semana,ativo&&(temFilial||!exigeFilial&&npsDocs.length)?(semana.value?'ok':'pendente'):'']]){el.dataset.pinGuia=estado;el.style.borderColor=estado==='ok'?'#22c55e':estado==='pendente'?'#ff365e':'';el.style.boxShadow=estado==='ok'?'0 0 0 1px #22c55e, 0 0 10px #22c55455':estado==='pendente'?'0 0 0 1px #ff365e, 0 0 12px #ff365e80':'';}
}
function atualizarAcoes(){
 atualizarGuiaPix();
 sincronizarLoadingPix();
 const footer=$('#pixImportacaoNova .pin-footer');if(footer)footer.hidden=!documentos.length&&!npsDocs.length;
 const solo=!documentos.length;$('#pin-conferido').closest('label').hidden=solo;const pronto=solo?individuaisNpsPix().length+geraisNpsPix().length>0:aptos().length>0;const osPendente=!solo&&aptos().some(r=>r.osErroImportacao);
 $('#pin-confirmar').setAttribute('aria-busy',String(ocupado&&fase==='gravacao'));
 $('#pin-confirmar').textContent=ocupado&&fase==='conferencia'?'Conferindo registros…':ocupado&&fase==='gravacao'?'Importando lançamentos…':salvo?'Importação concluída':solo?(individuaisNpsPix().length?'Confirmar importação de NPS':'Conferir NPS geral'):`Confirmar importação${pronto?' · '+aptos().length:''}`;
 $('#pin-confirmar').disabled=ocupado||salvo||!pronto||(modoMensal()?!mensalPronto():!$('#pin-semana').value)||!(solo?competenciaNpsPix():modoMensal()?documentos[0]?.inicio:$('#pin-data').value)||(!solo&&!$('#pin-conferido').checked)||(solo&&!$('#pin-nps-conferido').checked)||(npsAtivos().length>0&&!$('#pin-nps-conferido').checked);
 let aviso=$('#pin-motivo-confirmacao');if(!aviso){aviso=document.createElement('p');aviso.id='pin-motivo-confirmacao';aviso.setAttribute('role','status');$('#pin-confirmar').parentElement.before(aviso);}
 const motivos=[];if(!pronto)motivos.push('Nenhum lançamento pronto');if(!solo&&!$('#pin-conferido').checked)motivos.push('Marque a conferência da lista');if(solo&&!$('#pin-nps-conferido').checked)motivos.push('Confira os dados do NPS');if(solo&&!competenciaNpsPix())motivos.push('Selecione a competência do NPS');if(solo&&!$('#pin-semana').value)motivos.push('Selecione a semana');if(solo&&individuaisNpsPix().some(r=>![1,2,3,4].includes(r.semanaDestino)))motivos.push('Escolha a semana de cada imagem');if(modoMensal()){if(resultado?.pendencias?.length)motivos.push('Resolva '+resultado.pendencias.length+' ocorrência(s) na revisão');const faltam=[...new Set(aptos().map(l=>l.dataImportacao||l.inicio).filter(d=>![1,2,3,4].includes(semanaData(d))))];if(faltam.length)motivos.push('Defina a semana das datas: '+faltam.join(', '));if(npsDocs.length)motivos.push('Para faturamento mensal, remova as imagens de NPS e importe-as separadamente');if(new Set(documentos.map(d=>d.inicio.slice(0,7))).size!==1)motivos.push('Selecione relatórios de uma única competência');}else if(!solo){if(!$('#pin-data').value)motivos.push('Informe a data');if(!$('#pin-semana').value)motivos.push('Selecione a semana');}if(npsAtivos().length&&!$('#pin-nps-conferido').checked)motivos.push('Confira as imagens de NPS anexadas');aviso.hidden=(!documentos.length&&!npsDocs.length)||ocupado||salvo||!$('#pin-confirmar').disabled;aviso.textContent=motivos.join(' · ')||'Confira os campos obrigatórios do lote.';
 $('#pin-cancelar').textContent=salvo?'Fechar':'Cancelar importação';
 $('#pin-nps-competencia').disabled=ocupado||salvo||!solo;$('#pin-data').required=!solo;$('#pin-data').disabled=solo||ocupado||salvo||new Set(documentos.map(d=>d.inicio)).size>1;$('#pin-filial-origem').disabled=ocupado||salvo;$('#pin-arquivos').disabled=ocupado;$('#pin-semana').disabled=ocupado||salvo;$('#pin-conferido').disabled=ocupado||salvo;$('#pin-limpar').disabled=ocupado;$('#pin-cancelar').disabled=ocupado&&['gravacao','conferencia','vinculo','inativacao'].includes(fase);$('#pin-fechar').disabled=ocupado&&['gravacao','conferencia','vinculo','inativacao'].includes(fase);
 $('#pin-nps-geral-area').hidden=Number($('#pin-semana').value)!==4;$('#pin-nps-geral-arquivos').disabled=ocupado||salvo||!filiaisDestinoNpsGeral(npsLidos,$('#pin-nps-filial')?.value).length;$('#pin-nps-filial').disabled=ocupado||salvo;
 $('#pin-nps-arquivos').disabled=ocupado||salvo;$('#pin-nps-limpar').disabled=ocupado||salvo;$('#pin-nps-conferido').disabled=ocupado||salvo||!npsAtivos().length;$('#pin-nps-conferido').closest('label').hidden=!npsAtivos().length;
 $('#pin-nps-previa').querySelectorAll('input,select,[data-pin-nps-remover],[data-pin-nps-restaurar]').forEach(b=>b.disabled=ocupado||salvo);
 $('#pin-os-importacao')?.querySelectorAll('input').forEach(b=>b.disabled=ocupado||salvo);
 $('#pin-print-revisao').querySelectorAll('input').forEach(b=>b.disabled=ocupado||salvo);
 $('#pin-resultados').querySelectorAll('button,select').forEach(b=>b.disabled=ocupado||salvo);
 $('#pin-pendencias').querySelectorAll('select').forEach(b=>b.disabled=ocupado||salvo);
 $('#pin-removidos').querySelectorAll('button').forEach(b=>b.disabled=ocupado||salvo);
}
async function abrir(){if(salvo)limpar();consultaNpsChave='';void atualizarAvisoNpsSemanaPix();const panel=$('#pixImportacaoNova');panel.hidden=false;$('#pin-arquivos').focus();panel.scrollIntoView({behavior:'smooth',block:'start'});if(!$('#pin-nps-competencia').value)$('#pin-nps-competencia').value=$('#competenciaGlobal')?.value?.slice(0,7)||new Date().toISOString().slice(0,7);ocupado=true;fase='conferencia';atualizarAcoes();try{await carregarBaseNpsPix();}catch(e){status(e,true);}finally{ocupado=false;fase='';atualizarAcoes();}}
function reiniciarImportacaoConcluidaPix(){
 ocupado=false;fase='';limpar();for(const id of ['pin-filial-origem','pin-data','pin-semana'])$('#'+id).value='';$('#pin-nps-competencia').value=$('#competenciaGlobal')?.value?.slice(0,7)||new Date().toISOString().slice(0,7);const painel=$('#pixImportacaoNova');painel.hidden=false;status('Importação concluída. Painel pronto para receber novos arquivos.');atualizarAcoes();painel.scrollIntoView({behavior:'smooth',block:'start'});$('#pin-arquivos').focus({preventScroll:true});
}
function limpar(){if($('#pin-datas-lote'))$('#pin-datas-lote').remove();chaveCalendario='';calendarioMensal={};consultaCalendario++;
 geracao++;valoresOsImportacaoPix={};consultaNpsToken++;consultaNpsChave='';const aviso=$('#pin-nps-salvo');if(aviso){aviso.hidden=true;aviso.replaceChildren();}painelMiniaturas?.limpar();arquivosImportacao=[];documentos=[];resultado=null;vinculos={};excluidos=new Set();salvo=false;
 npsDocs.forEach(d=>{if(d.preview)URL.revokeObjectURL(d.preview);});npsDocs=[];npsLinks={};npsLidos=[];$('#pin-nps-filial').value='';$('#pin-nps-arquivos').value='';$('#pin-nps-geral-arquivos').value='';$('#pin-nps-conferido').checked=false;$('#pin-nps-previa').replaceChildren();$('#pin-nps-status').textContent='Envie o NPS da semana escolhida, mesmo que o print tenha sido emitido no mês seguinte.';
 $('#pin-arquivos').value='';$('#pin-conferido').checked=false;
 for(const id of ['pin-arquivos-lista','pin-resultados','pin-pendencias','pin-indicadores','pin-removidos','pin-print-revisao','pin-os-importacao'])$('#'+id).replaceChildren();
 $('#pin-os-importacao').hidden=true;
 $('#pixImportacaoNova').classList.remove('pin-has-data');
 status('Envie relatórios ou somente NPS. Escolha a competência e a semana, revise os dados e confirme.');atualizarAcoes();
}
async function cancelar(){
 if(ocupado&&['gravacao','conferencia','vinculo','inativacao'].includes(fase))return;
 ocupado=false;fase='';$('#pin-semana').value='';limpar();$('#pixImportacaoNova').hidden=true;$('#btnPixImportacaoNova').focus();
}

async function leitor(){
 if(!pdfPromise)pdfPromise=import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs').then(p=>{p.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';return p;}).catch(()=>{pdfPromise=null;throw Error('Não foi possível carregar o leitor de PDF. Verifique a conexão e tente novamente.');});
 return pdfPromise;
}
async function ler(file,token=geracao){
 if(tipoRelatorioPix(file)==='imagem'){
  const d=await lerPrintRelatorioPix(file,t=>{if(token===geracao)status(t);});
  if(token===geracao){const urlLocal=URL.createObjectURL(file);d.preview=urlLocal;miniaturasPix().atualizar(file.name,'pdf',{preview:urlLocal,urlLocal,paginas:1,tipo:d.tipo==='tecnico'?'Print · Consultores técnicos':'Print · Consultores de balcão',estado:d.leituraPendente?'revisao':'pronto'});}
  return d;
 }
 const pdfjs=await leitor(),task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});
 try{const pdf=await task.promise;if(pdf.numPages>60)throw Error('Use relatórios com até 60 páginas.');const paginas=[];for(let n=1;n<=pdf.numPages;n++)paginas.push(await(await pdf.getPage(n)).getTextContent());const d=await extrairTextoOuVisualPix(paginas,()=>analisarPaginas(paginas,file.name),()=>lerPdfVisualPix(pdf,file.name,t=>{if(token===geracao)status(t);},()=>token===geracao)),preview=await miniaturaPdfPix(pdf);if(token===geracao)miniaturasPix().atualizar(file.name,'pdf',{preview,paginas:pdf.numPages,tipo:d.tipo==='tecnico'?'Consultores técnicos':'Consultores de balcão',estado:d.leituraPendente?'revisao':'pronto'});return d;}finally{await task.destroy();}
}
async function importar(files){
 if(ocupado||!files.length)return;
 if(new Set(files.map(f=>f.name)).size!==files.length){status('Há arquivos com o mesmo nome. Renomeie-os antes de importar.',true);return;}

 if(window.bloqueioLancamentos?.bloqueado||document.body.classList.contains('lancamentos-bloqueados')){status('Os lançamentos estão bloqueados pelo diretor.',true);return;}
 // A seleção de arquivos já está capturada; limpar não perde o lote recebido.
 limpar();miniaturasPix().selecionar(files,'pdf');ocupado=true;fase='leitura';const token=geracao;atualizarAcoes();
 try{
  status('Atualizando o cadastro…');if(!window.obterBaseImportacaoPix)throw Error('Aguarde o carregamento do PIX e tente novamente.');const novaBase=await window.obterBaseImportacaoPix();if(token!==geracao)return;base=novaBase;
  const novos=[];for(let i=0;i<files.length;i++){status(`Lendo ${i+1}/${files.length} · ${files[i].name}`);novos.push(await ler(files[i],token));if(token!==geracao)return;}
  if(token!==geracao)return;documentos=novos;arquivosImportacao=files;$('#pin-data').value='';recalcular();

  $('#pixImportacaoNova').classList.add('pin-has-data');
 }catch(e){if(token===geracao){documentos=[];resultado=null;files.forEach(f=>miniaturasPix().atualizar(f.name,'pdf',{estado:'erro'}));status(e.message||'Falha na leitura.',true);}}finally{if(token===geracao){ocupado=false;fase='';if(documentos.length){try{recalcular();}catch(err){status(err.message||String(err),true);}}atualizarAcoes();}}
}
function renderRevisaoPrintPix(){
 const target=$('#pin-print-revisao');if(!target)return;
 target.innerHTML=documentos.map((d,di)=>{const r=d.revisaoImagem;if(!r)return '';
 return `<section class="pin-group"><h3>Conferência da leitura · ${esc(d.arquivo)}</h3><p>${d.leituraPendente?'Algumas células precisam de revisão antes de importar.':'Valores preenchidos automaticamente. Confira os nomes e os valores antes de confirmar.'} ${d.preview?`<a href="${esc(d.preview)}" target="_blank" rel="noopener">Ampliar print original</a>`:''}</p><div class="pin-table-wrap"><table><thead><tr><th>Colaborador</th>${r.labels.map(l=>`<th>${esc(l)}</th>`).join('')}<th>Ações</th></tr></thead><tbody>${r.rows.map((row,ri)=>{const inativo=(r.inativosImportacao||[]).includes(ri),fora=linhaRevisaoExcluidaPix(r,ri);return `<tr class="${fora?'pin-review-excluded':''}"><td><input type="text" aria-label="Nome do colaborador no print" data-pin-print-doc="${di}" data-pin-print-row="${ri}" data-pin-print-col="0" value="${esc(row[0])}" ${fora?'disabled':''}>${fora?`<small>${inativo?'Cadastro Inativo · ignorado nas próximas importações':'Removido somente deste lote'}</small>`:''}</td>${r.indices.map((c,k)=>`<td><input type="text" inputmode="decimal" aria-label="${esc(r.labels[k])} de ${esc(row[0])}" data-pin-print-doc="${di}" data-pin-print-row="${ri}" data-pin-print-col="${c}" value="${esc(row[c]||'')}" placeholder="Confira no print" ${fora?'disabled':row[c]?'':'aria-invalid="true"'}>${!fora&&!row[c]?'<small class="pin-pending">Leitura incerta · informe o valor do print</small>':''}</td>`).join('')}<td>${inativo?'<span class="pin-review-inactive">Inativo</span>':`<button type="button" class="pin-remove" data-pin-print-${fora?'restaurar':'remover'}="${di}:${ri}" aria-label="${fora?'Restaurar':'Excluir'} ${esc(row[0])} da conferência">${fora?'↶ Restaurar':'<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg> Excluir'}</button>`}</td></tr>`;}).join('')}</tbody></table></div></section>`;
 }).join('');
}

function recalcular(){
 salvo=false;$('#pin-conferido').checked=false;
 documentos.forEach(d=>{atualizarInativosRevisaoPix(d,base?.participantes||[]);concluirRevisaoPrintPix(d);});renderRevisaoPrintPix();
 if(documentos.some(d=>d.leituraPendente)){
  resultado=null;for(const id of ['pin-resultados','pin-indicadores','pin-pendencias','pin-removidos','pin-os-importacao'])$('#'+id).replaceChildren();
  status('Print lido. Confira os valores pendentes na tabela acima para continuar.');atualizarAcoes();return;
 }
 if(!base){atualizarAcoes();return;}
 const seletorFilial=$('#pin-filial-origem'); const filialOrigem=seletorFilial.value; seletorFilial.innerHTML='<option value="">Confirme a filial de origem</option>'+[...new Set(base.participantes.map(p=>p.filial).filter(Boolean))].sort().map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join(''); seletorFilial.value=filialOrigem; if(documentos.length&&!filialOrigem){resultado=null;for(const id of ['pin-resultados','pin-indicadores','pin-pendencias','pin-removidos'])$('#'+id).replaceChildren();status('Selecione a filial de origem dos relatórios.');atualizarAcoes();return;} documentos.forEach(d=>d.filialImportacao=filialOrigem);
 resultado=documentos.length?consolidar(documentos,base.participantes,base.nucleos,vinculos,excluidos):{linhas:[],pendencias:[],ignorados:[],periodo:{inicio:competenciaNpsPix()+'-01',fim:competenciaNpsPix()+'-01'}};
 const vinculados=vincularNps(npsDocs,base.participantes,npsLinks,base.filiais||[]).filter(r=>!r.geral||!documentos.length||Number($('#pin-semana').value)===4);
 const seletor=$('#pin-nps-filial'),atual=seletor.value;
 seletor.innerHTML='<option value="">Automático · filiais do NPS individual</option>'+[...new Set([...(base.filiais||[]),...base.participantes.map(p=>p.filial)].filter(Boolean))].sort().map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join('');
 seletor.value=[...seletor.options].some(o=>o.value===atual)?atual:'';
 const destinos=filiaisDestinoNpsGeral(vinculados,seletor.value);
 npsLidos=filtrarNpsGeralImportacao(vinculados,destinos);
 const possuiPainel=npsDocs.some(d=>d.tipo==='geral');
 $('#pin-nps-filial-ajuda').textContent=destinos.length?`NPS geral limitado a: ${destinos.join(' / ')}.${possuiPainel&&!npsLidos.some(r=>r.geral)?' Nenhuma linha vinculada a essas filiais foi identificada no painel; confira a identificação da unidade.':''}`:'Escolha a filial ou importe e vincule primeiro o NPS individual. Nenhuma outra casa será incluída automaticamente.';
 if(!documentos.length){
  npsLidos=npsLidos.map(r=>{if(r.geral)return {...r,competencia:competenciaNpsPix()};const p=base.participantes.find(p=>String(p.id)===String(r.funcionarioId));return {...r,semanaDestino:npsDocs[Number(r.key.split(':')[0])]?.semanaDestino||0,competencia:competenciaNpsPix(),elegivel:r.elegivel&&cargoTipo(p?.cargo)==='tecnico',motivo:p&&cargoTipo(p.cargo)!=='tecnico'?'Este cargo usa o NPS geral da unidade na S4; não recebe NPS individual.':r.motivo,arquivosDetalhes:[{nome:r.arquivo,tipo:'nps',pagina:1}]};});
  $('#pin-os-importacao').hidden=true;$('#pin-data').value='';
  for(const id of ['pin-resultados','pin-pendencias','pin-removidos','pin-print-revisao'])$('#'+id).replaceChildren();
  if($('#pin-datas-lote'))$('#pin-datas-lote').hidden=true;
  $('#pin-indicadores').textContent='';
  renderNps();atualizarAcoes();return;
 }
 $('#pin-nps-competencia').value=competenciaNpsPix();
 resultado.linhas=aplicarNpsImportacao(resultado.linhas,npsLidos,base.participantes,{semana:Number($('#pin-semana').value)});
 const {linhas,pendencias,ignorados,periodo}=resultado;
 status('Leitura concluída · '+documentos.length+' documentos · '+filialOrigem+'. Confira as datas e os colaboradores abaixo.');
 const resumoDocs=$('#pin-documentos-detalhes summary');if(resumoDocs)resumoDocs.textContent=documentos.length+' documentos lidos · visualizar miniaturas';
 const datasLote=[...new Set(documentos.map(d=>d.inicio))].sort(),multiplos=datasLote.length>1;
 if(multiplos||!$('#pin-data').value)$('#pin-data').value=periodo.inicio;
 let calendario=$('#pin-datas-lote');if(!calendario){calendario=document.createElement('div');calendario.id='pin-datas-lote';$('#pin-status').after(calendario);}
 calendario.hidden=!multiplos;calendario.innerHTML=multiplos?'<strong>'+datasLote.length+' dias identificados automaticamente</strong><ul>'+datasLote.map(d=>'<li>'+esc(d.split('-').reverse().join('/'))+' · '+linhas.filter(l=>l.inicio===d&&l.completo).length+' lançamento(s)</li>').join('')+'</ul><small>Cada arquivo será lançado na própria data. Selecione a semana correspondente ao lote.</small>':'';
 if(multiplos){const sel=$('#pin-semana');if(!sel.value)sel.value='auto';if(modoMensal()){renderCalendarioMensalPix(datasLote);void calendarioMensalPix(datasLote,filialOrigem);}}
 $('#pin-data').readOnly=multiplos;
 const rotuloData=$('#pin-data').parentElement.firstChild;if(rotuloData?.nodeType===3)rotuloData.textContent=multiplos?'Primeiro dia do lote · demais datas abaixo':'Data dos lançamentos';
 linhas.forEach(l=>{l.dataImportacao=multiplos?l.inicio:$('#pin-data').value;if(l.npsImportado){const nomes=l.npsImportado.arquivos||[l.npsImportado.arquivo];l.npsImportado.arquivosDetalhes=nomes.filter(n=>typeof n==='string'&&arquivosImportacao.some(f=>f.name===n)).map(nome=>({nome,tipo:'nps',pagina:1}));}});
 resultado.linhas=aplicarOsImportacaoPix(resultado.linhas,Number($('#pin-semana').value),valoresOsImportacaoPix);
 renderOsImportacaoPix();renderNps();void atualizarAvisoNpsSemanaPix();
 const parciais=linhas.filter(r=>!r.completo),prontos=aptos(),semMovimento=ignorados.filter(r=>Number.isFinite(r.realizado)&&r.realizado<=0&&r.motivo.startsWith('Sem movimento'));
 $('#pin-indicadores').innerHTML=`<strong>${multiplos?datasLote.length+' dias no lote':'Dia a preencher: '+esc($('#pin-data').value.split('-').reverse().join('/'))}</strong><span>Referência do relatório: ${esc(periodo.inicio.split('-').reverse().join('/'))}${periodo.inicio===periodo.fim?'':' a '+esc(periodo.fim.split('-').reverse().join('/'))}</span><span>${prontos.length} para importar</span>${semMovimento.length?`<span>${semMovimento.length} sem movimento · dia não trabalhado</span>`:''}<span>${parciais.length} consolidados aguardando setores; os dados já salvos também serão considerados</span>${pendencias.length?`<span>${pendencias.length} vínculo(s) pendente(s)</span>`:''}`;
 $('#pin-pendencias').innerHTML=pendencias.length?`<details open><summary>${pendencias.length} ocorrência(s) para revisar</summary><div class="pin-links">${pendencias.map(r=>r.duplicidade?`<label><strong>${esc(r.nome)} · Duplicidade na mesma data</strong><small>${esc(r.inicio)} · ${esc(r.filial)}</small><small>Primeira linha: ${esc(r.anterior.arquivo)} · Meta ${moeda(r.anterior.meta)} · Realizado ${moeda(r.anterior.realizado)} · Ticket ${r.anterior.ticket==null?'—':moeda(r.anterior.ticket)} · Margem ${esc(r.anterior.margem??'—')}</small><small>Segunda linha: ${esc(r.arquivo)} · Meta ${moeda(r.meta)} · Realizado ${moeda(r.realizado)} · Ticket ${r.ticket==null?'—':moeda(r.ticket)} · Margem ${esc(r.margem??'—')}</small><select data-pin-duplicidade="${esc(r.key)}"><option value="">Escolha qual linha manter…</option><option value="primeira">Manter primeira linha</option><option value="segunda">Manter segunda linha</option></select></label>`:`<label><strong>${esc(r.nome)}</strong><small>${esc(r.motivo)}</small><small>Data: ${esc(r.inicio)} · ${esc(r.arquivo)} · página ${esc(r.pagina)}</small>${base.participantes.filter(p=>normalizar(p.filial)!==normalizar(r.filial)&&(p.aliasesImportacaoPix||[]).some(a=>normalizar(a.nome)===normalizar(r.nome)&&a.tipo===r.tipo)).map(p=>`<button type="button" class="pin-remove" data-pin-alias-errado="${esc(r.key)}" data-pin-alias-id="${esc(p.id)}">Desvincular vínculo antigo: ${esc(p.nome)} · ${esc(p.filial)}</button>`).join("")}<select data-pin-vinculo="${esc(r.key)}"><option value="">Selecionar cadastro…</option><option value="__ignorar__">Ignorar somente neste lote</option><option value="__inativar_nome__">Excluir nome das próximas apurações…</option>${opcoesVinculoPix(r,base.participantes).map(p=>`<option value="${esc(p.id)}">${p.sugerido?'★ Sugestão · ':''}${esc(p.nome)} · ${esc(p.filial)} · ${esc(p.cargo)}${p.compativel?'':' · SETOR DIFERENTE'}</option>`).join('')}</select></label>`).join('')}</div></details>`:'';
 const semBase=linhas.filter(r=>!r.completo&&!r.fontes.length);
 const grupos=[['Individual','Consultores'],['Consolidado','Supervisão e gerência']];
 $('#pin-resultados').innerHTML=grupos.map(([tipo,titulo])=>{
  const rows=linhas.map((r,i)=>({...r,index:i})).filter(r=>r.origem===tipo&&(r.completo||r.fontes.length));
  if(!rows.length)return '';
  return `<section class="pin-group"><h3>${titulo}</h3><div class="pin-table-wrap"><table><thead><tr><th>Colaborador / filial</th><th>Meta</th><th>Realizado</th><th>Ticket / margem</th><th>NPS</th><th>Ações</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.completo?'':'pin-row-partial'}"><td><strong>${esc(r.nome)}</strong><small>${esc(r.cargo)} · ${esc(r.nucleoFiliais?.length?r.nucleoFiliais.join(' / '):r.filial)}</small><small>Data: ${esc((r.dataImportacao||r.inicio).split('-').reverse().join('/'))}</small>${r.vinculoNome==='salvo'?'<small>Vínculo salvo · '+esc(r.filial)+'</small>':''}${r.vinculoNome==='abreviado'?'<small>Nome abreviado reconhecido · confira o cadastro completo acima.</small>':''}${r.vinculoNome==='mesmas-palavras'?'<small class="pin-pending">Nome com ordem diferente no relatório · confira o cadastro vinculado.</small>':''}${r.completo?'':`<small class="pin-pending">Consolidação depende da equipe salva e deste lote · ${esc(r.motivo)}</small>`}<details><summary>Ver origem</summary>${r.fontes.map(f=>`<small>${esc(f)}</small>`).join('')}${r.arquivo?`<small>${esc(r.arquivo)} · página ${r.pagina}</small>`:''}</details></td><td>${moeda(r.meta)}</td><td>${moeda(r.realizado)}</td><td>${r.ticket==null?'':`<span>${moeda(r.ticket)}</span>`}${r.margem==null?'':`<span>${r.margem.toLocaleString('pt-BR',{minimumFractionDigits:2})}%</span>`}</td><td>${r.npsImportado?`<strong>${r.npsImportado.meta.toLocaleString('pt-BR')}% → ${r.npsImportado.realizado.toLocaleString('pt-BR')}%</strong><small>${esc(r.npsStatus)}</small>`:`<small>${esc(r.npsStatus)}</small>`}</td><td><button type="button" class="pin-remove" data-pin-remover="${esc(r.funcionarioId)}" aria-label="Remover ${esc(r.nome)} da importação">Remover</button>${r.key&&r.origem==='Individual'?` <button type="button" class="pin-remove" data-pin-desvincular="${esc(r.key)}">Desvincular</button>`:''}</td></tr>`).join('')}</tbody></table></div></section>`;
 }).join('')+(semBase.length?`<details class="pin-excluded"><summary>${semBase.length} função(ões) aguardando relatórios · não serão importadas</summary>${semBase.map(r=>`<p><strong>${esc(r.nome)}</strong> · ${esc(r.cargo)}<br>${esc(r.motivo)} <button type="button" class="pin-remove" data-pin-remover="${esc(r.funcionarioId)}">Remover</button></p>`).join('')}</details>`:'')+(ignorados.length?`<details class="pin-excluded"><summary>${ignorados.length} linha(s) fora da importação</summary>${ignorados.map(r=>`<p>${esc(r.nome)} · ${esc(r.motivo)} ${r.motivo.startsWith("Cadastro inativo")?`<button type="button" class="pin-review" data-pin-reativar="${esc(r.key)}">Reativar colaborador</button>`:""}</p>`).join('')}</details>`:'');
 $('#pin-removidos').innerHTML=excluidos.size?`<details><summary>${excluidos.size} colaborador(es) removido(s) · desfazer</summary><div class="pin-restore-list">${[...excluidos].map(id=>`<span>${esc(base.participantes.find(p=>String(p.id)===id)?.nome||id)} <button type="button" class="pin-review" data-pin-restaurar="${esc(id)}">Restaurar</button></span>`).join('')}</div></details>`:'';
 status(prontos.some(l=>l.osErroImportacao)?'O.S. em aberto pendente: informe na confirmação ou complete depois.':prontos.length?'Revise a lista e confirme. Colaboradores com realizado zerado ou negativo ficam fora deste dia.':semMovimento.length&&!pendencias.length&&!parciais.length?'Os colaboradores estão sem movimento neste dia. Nenhum dia trabalhado será criado; os registros anteriores serão mantidos.':pendencias.length?`Arquivo lido: ${pendencias.length} nome(s) aguardam vínculo na lista abaixo. Selecione o cadastro correto para preparar os lançamentos.`:ignorados.length&&!parciais.length&&ignorados.every(r=>r.motivo.startsWith('Cadastro inativo'))?'Arquivo lido: cadastros inativos ignorados. Nenhum lançamento será criado; o histórico permanece preservado.':ignorados.length&&!parciais.length?'Arquivo lido: nenhuma linha corresponde ao cargo/setor da campanha. Confira os cargos cadastrados e as linhas fora da importação abaixo.':'Arquivo lido: faltam relatórios dos setores/filiais indicados abaixo para completar a apuração.',!prontos.length&&!semMovimento.length);
 atualizarAcoes();
}
async function informeImportacao(mensagem,{tipo='success',titulo='Importação realizada com sucesso!'}={}) {
 if(typeof window.CampanhaUI?.alert==='function')return window.CampanhaUI.alert(mensagem,{tipo,titulo,rotulo:'PIX DO PRESIDENTE',textoConfirmar:'Entendi'});
 if(typeof window.appAlert==='function')return window.appAlert({mensagem,tipo,titulo,rotulo:'PIX DO PRESIDENTE',textoConfirmar:'Entendi'});
 return window.alert?.(`${titulo}\n\n${mensagem}`);
}
async function confirmar(){
 if(ocupado||salvo)return;
 if(modoMensal()){await confirmarMensalPix();return;}
 if(!documentos.length){await confirmarSomenteNpsPix();return;}
 if(!$('#pin-conferido').checked||!$('#pin-semana').value||!$('#pin-data').value||!aptos().length||(npsAtivos().length>0&&!$('#pin-nps-conferido').checked)){status('Escolha a semana e confira a lista de faturamento. NPS é opcional; se anexou uma imagem, confira-a ou remova-a para enviar somente o faturamento.',true);return;}
 
 if(!window.confirmarImportacaoPix){status('Atualize a página para carregar a confirmação da importação.',true);return;}
 const competencia=$('#pin-data').value.slice(0,7),semana=Number($('#pin-semana').value);
 ocupado=true;fase='conferencia';atualizarAcoes();let r;
 try{
  if(typeof window.conferirConflitosImportacaoPix!=='function')throw Error('Atualize a página para carregar a comparação dos lançamentos.');
  status('Consultando lançamentos já salvos…');
  const linhas=await solicitarOsCentralPix(aptos(),semana,valoresOsImportacaoPix);
  const conflitos=await window.conferirConflitosImportacaoPix(linhas,semana);
  const resolucoes=conflitos.length?await escolherVersoesImportacaoPix(conflitos):{};
  if(resolucoes===null){status('Comparação cancelada. O lote foi mantido para revisão; nenhum dado foi gravado.');return;}
  fase='gravacao';atualizarAcoes();status('Validando as escolhas e salvando a importação…');
  r=await window.confirmarImportacaoPix(linhas,semana,{resolucoes,exigirConferencia:true,excluidos:[...excluidos],arquivos:arquivosImportacao});
  salvo=true;painelMiniaturas?.limpar();arquivosImportacao=[];npsDocs.forEach(d=>{if(d.preview)URL.revokeObjectURL(d.preview);});npsDocs=[];$('#pin-arquivos').value='';$('#pin-nps-arquivos').value='';$('#pin-nps-geral-arquivos').value='';
 }catch(e){
  const detalhe=explicarErroImportacaoPix(e,{competencia,semana});
  const mensagem=detalhe.ocorreu+'\n\nComo corrigir:\n'+detalhe.passos.map((p,i)=>(i+1)+'. '+p).join('\n');
  status(e,true);
  await informeImportacao(mensagem,{tipo:'error',titulo:'Não foi possível concluir a importação'});
  return;
 }finally{ocupado=false;fase='';atualizarAcoes();}
 const resumo=`${r.quantidade} lançamento(s) importado(s): ${r.novos} novo(s), ${r.atualizados} atualizado(s) e ${r.mantidos||0} mantido(s) sem alteração.`;
 status(resumo);$('#pixImportacaoNova').hidden=true;
 // A navegação ocorre assim que a gravação é confirmada; a atualização da lista não atrasa o aviso.
 let navegacao=Promise.resolve('');
 try{
  if(typeof window.abrirVisaoGeralImportacaoPix==='function')navegacao=Promise.resolve(window.abrirVisaoGeralImportacaoPix(competencia)).then(()=>'',()=> 'Os dados foram salvos, mas a Visão geral não atualizou. Recarregue a página.');
  else document.querySelector('.pix-menu-btn[data-pix-view="dashboard"]')?.click();
 }catch{navegacao=Promise.resolve('Os dados foram salvos. Abra a Visão geral pelo menu lateral.');}
 await informeImportacao(`${resumo}\nCompetência: ${competencia.slice(5)}/${competencia.slice(0,4)} · Semana ${semana}.\n${r.aviso||(r.quantidade?'Os dados foram salvos. Acompanhe os resultados na Visão geral.':'Os lançamentos existentes foram mantidos. Nenhum dado foi substituído.')}`,{titulo:r.quantidade?'Importação realizada com sucesso!':'Conferência concluída · lançamentos mantidos'});
 const aviso=await navegacao;
 if(aviso)await informeImportacao(aviso,{tipo:'warning',titulo:'Importação salva · atualização pendente'});
 limpar();for(const id of ['pin-filial-origem','pin-data','pin-semana'])$('#'+id).value='';
}
async function importarNps(files,geral=false){
  if(!files.length||ocupado||salvo||window.bloqueioLancamentos?.podeAlterar()===false)return;
  
 if(geral&&documentos.length&&Number($('#pin-semana').value)!==4){status('O painel de NPS geral é exclusivo da Semana 4.',true);return;}
 if(ocupado||salvo||!files.length)return;
 const statusLeitura=$(geral?'#pin-geral-status':'#pin-nps-status');
 try{await carregarBaseNpsPix();}catch(e){status(e,true);return;}
 if(!competenciaNpsPix()||!$('#pin-semana').value){status('Selecione a competência e a semana do NPS. Não é necessário enviar relatórios de faturamento.',true);return;}
 if(geral&&!filiaisDestinoNpsGeral(npsLidos,$('#pin-nps-filial').value).length){statusLeitura.textContent='Escolha a filial ou vincule o NPS individual antes de enviar o painel geral.';return;}
 if(files.length>12){status('Selecione até 12 imagens por vez.',true);return;}
 miniaturasPix().selecionar(files,geral?'geral':'nps');
 $('#pin-status').classList.remove('pin-error');ocupado=true;fase='leitura-nps';const token=geracao;atualizarAcoes();$('#pin-conferido').checked=false;$('#pin-nps-conferido').checked=false;
 try{
  const novos=[];for(const file of files){const d=await (geral?lerImagemNpsGeral(file,competenciaNpsPix(),4,t=>{if(token===geracao){statusLeitura.textContent=t;sincronizarLoadingPix(t);}}):lerImagemNps(file,competenciaNpsPix(),t=>{if(token===geracao){statusLeitura.textContent=t;sincronizarLoadingPix(t);}}));if(token!==geracao)return;d.semanaDestino=geral?4:([1,2,3,4].includes(Number($('#pin-semana').value))?Number($('#pin-semana').value):0);novos.push(d);miniaturasPix().atualizar(file.name,geral?'geral':'nps',{estado:'pronto',tipo:geral?'NPS geral · S4':'NPS dos consultores'});}
  arquivosImportacao.push(...files.filter(f=>!arquivosImportacao.some(a=>a.name===f.name)));
  npsDocs.push(...novos);recalcular();statusLeitura.textContent=geral?'Leitura concluída. Confira os nomes e os percentuais; corrija qualquer valor antes de confirmar.':`Leitura concluída. NPS destinado à Semana ${$('#pin-semana').value} da campanha ${competenciaNpsPix()}. O mês do print é apenas a origem das colunas. Confira os nomes e os percentuais antes de confirmar.`;
 }catch(e){if(token===geracao){files.forEach(f=>miniaturasPix().atualizar(f.name,geral?'geral':'nps',{estado:'erro'}));statusLeitura.textContent=e.message+' Tente novamente com uma imagem mais nítida. Corrija os valores na tabela superior quando disponíveis.';}}finally{if(token===geracao){ocupado=false;fase='';atualizarAcoes();}}
}
function renderNps(){
 const target=$('#pin-nps-previa');
 const removidos=npsDocs.flatMap((d,di)=>d.linhas.map((r,ri)=>({...r,key:`${di}:${ri}`}))).filter(r=>r.excluidoImportacao);
 if(!npsLidos.length&&!removidos.length){target.replaceChildren();return;}
 const filiais=[...new Set([...(base.filiais||[]),...base.participantes.map(p=>p.filial)])];
 const tabela=rows=>`<div class="pin-table-wrap"><table><thead><tr><th>Nome / unidade</th><th>Meta (%)</th><th>Realizado (%)</th><th>Vínculo / conferência</th><th>Ações</th></tr></thead><tbody>${rows.map(r=>`<tr><td><strong>${esc(r.nomeCadastro||r.nome)}</strong><small>${esc(r.filial||r.dn||'Unidade não identificada')}</small><small>${esc(r.arquivo)}${!documentos.length&&!r.geral?' · S'+(r.semanaDestino||'?'):''}</small></td><td><input aria-label="Meta NPS de ${esc(r.nome)}" type="number" min="-100" max="100" step="0.01" data-pin-nps-linha="${r.key}" data-pin-nps-campo="meta" value="${r.meta??''}"></td><td><input aria-label="Realizado NPS de ${esc(r.nome)}" type="number" min="-100" max="100" step="0.01" data-pin-nps-linha="${r.key}" data-pin-nps-campo="realizado" value="${r.realizado??''}"></td><td>${r.geral?`<small>S4 · ${esc(r.filiais?.join(' / ')||'Vincule a unidade abaixo')}</small>${!r.vinculado?`<select aria-label="Unidade do NPS geral" data-pin-nps-link="${r.key}"><option value="">Selecione a unidade</option>${filiais.map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join('')}</select>`:''}${(r.filiais||[]).map(f=>`<button type="button" class="pin-review" data-pin-nps-geral="${r.key}" data-pin-nps-filial="${esc(f)}" ${!r.vinculado||r.erro?'disabled':''}>Conferir NPS geral · ${esc(f)}</button>`).join('')}<small>Revisão oficial do fechamento S4. Mantém a proteção já existente.</small>`:`<select aria-label="Colaborador do NPS" data-pin-nps-link="${r.key}"><option value="">Selecione o colaborador</option>${base.participantes.filter(ativoImportacaoPix).map(p=>`<option ${String(p.id)===String(r.funcionarioId)?'selected':''} value="${esc(p.id)}">${esc(p.nome)} · ${esc(p.filial)}${p.usaNps?'':' · sem NPS'}</option>`).join('')}</select><small>${esc(r.motivo||'Nome vinculado ao cadastro')}</small>`}${r.erro?`<small class="pin-pending">${esc(r.erro)}</small>`:''}</td><td><button type="button" class="pin-remove" data-pin-nps-remover="${r.key}" aria-label="Remover NPS de ${esc(r.nomeCadastro||r.nome)} desta importação" title="Remover somente deste lote; mantém o NPS já salvo">× Remover</button></td></tr>`).join('')}</tbody></table></div>`;
 const individuais=npsLidos.filter(r=>!r.geral),gerais=npsLidos.filter(r=>r.geral);
 target.innerHTML=(!documentos.length?'<h3>Destino de cada imagem individual</h3>'+npsDocs.map((d,i)=>d.tipo==='geral'?'':`<label>${esc(d.arquivo)} <select data-pin-nps-semana-doc="${i}"><option value="0">Selecione a semana</option>${[1,2,3,4].map(w=>`<option value="${w}" ${d.semanaDestino===w?'selected':''}>Semana ${w}</option>`).join('')}</select></label>`).join(''):'')+(individuais.length?`<h3>NPS individual · ${documentos.length?'Semana '+esc($('#pin-semana').value):'semanas selecionadas por imagem'} · ${esc(competenciaNpsPix())}</h3>`+tabela(individuais):'')+(gerais.length?'<h3>NPS geral das unidades · fechamento S4</h3>'+tabela(gerais):'')+(removidos.length?`<details class="pin-nps-help" open><summary>${removidos.length} NPS removido(s) deste lote</summary><p>Os valores já salvos serão mantidos.</p>${removidos.map(r=>`<p><span>${esc(r.nome)} · ${esc(r.arquivo)}</span> <button type="button" class="pin-review" data-pin-nps-restaurar="${r.key}" aria-label="Restaurar NPS de ${esc(r.nome)}">Desfazer</button></p>`).join('')}</details>`:'')+'<p class="pin-nps-help">O TOTAL da imagem dos consultores é desconsiderado. O NPS geral usa exclusivamente o painel por unidade, na Semana 4. Somente cargos com bônus de NPS recebem esses indicadores.</p>';
}
function renderOsImportacaoPix(){
 const area=$('#pin-os-importacao');if(!area)return;const semana=Number($('#pin-semana').value),rows=(resultado?.linhas||[]).filter(l=>l.completo&&usaOsImportacaoPix(l,semana)).filter((l,i,rs)=>rs.findIndex(r=>r.funcionarioId===l.funcionarioId)===i);area.hidden=!rows.length;if(!rows.length){area.replaceChildren();return;}
 area.innerHTML='<h3>O.S. em aberto · Consultores técnicos · Semana 4</h3><p>Informe o percentual de cada consultor. Acima de 28%, a regra vigente aplica penalidade de 50% no fechamento. Zero deve ser informado como 0. Valores já salvos são carregados para conferência.</p><div class="pin-table-wrap"><table><thead><tr><th>Consultor / filial</th><th>O.S. em aberto (%)</th></tr></thead><tbody>'+rows.map(l=>{const key=chaveOsImportacaoPix(l,semana);return '<tr><td><strong>'+esc(l.nome)+'</strong><small>'+esc(l.filial)+'</small></td><td><input type="number" min="0" max="100" step="0.01" required aria-label="O.S. em aberto (%) de '+esc(l.nome)+'" data-pin-os="'+esc(key)+'" value="'+esc(valoresOsImportacaoPix[key]??'')+'" '+(l.osErroImportacao?'aria-invalid="true"':'')+'>'+ (l.osErroImportacao?'<small class="pin-pending">'+esc(l.osErroImportacao)+'</small>':'')+'</td></tr>';}).join('')+'</tbody></table></div>';
}
async function memorizarVinculoPix(key,id,nps=false){
 const links=nps?npsLinks:vinculos;
 if(id==='__inativar_nome__'&&!nps){await excluirNomeSemVinculoPix(key);return;}
 if(!id||id==='__ignorar__'){links[key]=id;recalcular();return;}
 const [di,ri]=key.split(':').map(Number),linha=nps?npsDocs[di]?.linhas?.[ri]:(documentos[di]?.linhas?.find(l=>l.indiceRevisao===ri)||documentos[di]?.linhas?.[ri]),p=base.participantes.find(p=>String(p.id)===String(id)&&ativoImportacaoPix(p));
 if(!linha||!p||(nps&&linha.dn&&String(p.dn||'').trim()!==linha.dn)||(!nps&&normalizar(p.filial)!==normalizar(documentos[di]?.filialImportacao))){status('Cadastro inválido ou inativo. Atualize a base antes de vincular.',true);recalcular();return;}
 if(typeof window.salvarVinculoImportacaoPix!=='function'){status('Atualize a página para salvar o vínculo compartilhado.',true);return;}
 ocupado=true;fase='vinculo';atualizarAcoes();status('Salvando vínculo de '+linha.nome+' em '+p.filial+'…');
 try{base=await window.salvarVinculoImportacaoPix(p,{nome:linha.nome,tipo:nps?'nps':linha.tipo,filial:documentos[di]?.filialImportacao});links[key]=id;recalcular();status('Vínculo salvo para '+p.nome+' · '+p.filial+'. Será reutilizado nas próximas importações.');}
 catch(e){recalcular();status('Não foi possível salvar o vínculo: '+e.message,true);}
 finally{ocupado=false;fase='';atualizarAcoes();}
}
let remocaoAbertaPix=false;
function escolherRemocaoPix(p){
 if(remocaoAbertaPix)return Promise.resolve('cancelar');
 remocaoAbertaPix=true;
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='pin-preference-dialog';d.setAttribute('aria-labelledby','pin-remocao-titulo');
  const h=document.createElement('h2');h.id='pin-remocao-titulo';h.textContent='Remover colaborador da importação';
  const info=document.createElement('p');info.textContent=p.nome+' · '+p.filial;
  const texto=document.createElement('p');texto.textContent='Deseja inativar permanentemente este colaborador nesta filial? Ao confirmar, o cadastro ficará Inativo e será ignorado nos próximos PDFs, prints e NPS. Os lançamentos anteriores serão preservados. Você poderá reativá-lo na Base de participantes.';
  const actions=document.createElement('div');actions.className='pin-preference-actions';let concluido=false;
  const fechar=valor=>{if(concluido)return;concluido=true;remocaoAbertaPix=false;d.close();d.remove();resolve(valor);};
  for(const [rotulo,valor] of [['Cancelar','cancelar'],['Não, só deste lote','lote'],['Sim, inativar na filial','inativar']]){const b=document.createElement('button');b.type='button';b.textContent=rotulo;b.className=valor==='inativar'?'pin-preference-danger':'secondary';b.onclick=()=>fechar(valor);actions.append(b);}
  d.append(h,info,texto,actions);d.addEventListener('cancel',e=>{e.preventDefault();fechar('cancelar');});document.body.append(d);d.showModal();actions.children[1].focus();
 });
}
async function inativarCadastroPix(p,alias){
 if(typeof window.inativarParticipanteImportacaoPix!=='function'){status('Atualize a página para inativar o cadastro.',true);return;}
 ocupado=true;fase='inativacao';atualizarAcoes();status('Inativando '+p.nome+' em '+p.filial+'…');
 try{base=await window.inativarParticipanteImportacaoPix(p,alias);for(const links of [vinculos,npsLinks])for(const [key,id] of Object.entries(links))if(String(id)===String(p.id))delete links[key];excluidos.delete(String(p.id));recalcular();status(p.nome+' está Inativo em '+p.filial+'. Não será importado novamente; o histórico foi preservado.');}
 catch(e){status('Não foi possível inativar: '+e.message+'. O cadastro não foi removido deste lote.',true);}
 finally{ocupado=false;fase='';atualizarAcoes();}
}
async function escolherCadastroRevisaoPix(nome,tipo){
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='pin-preference-dialog';d.setAttribute('aria-label','Identificar cadastro para inativação');
  const h=document.createElement('h2');h.textContent='Confirme o colaborador e a filial';const info=document.createElement('p');info.textContent='Nome lido: '+nome+'. Se o relatório cortou o nome, selecione o cadastro completo. Apenas esse cadastro será inativado.';
  const select=document.createElement('select');select.setAttribute('aria-label','Cadastro e filial para inativar');select.add(new Option('Selecione o cadastro…',''));for(const p of base.participantes.filter(p=>ativoImportacaoPix(p)&&cargoTipo(p.cargo)===tipo))select.add(new Option(p.nome+' · '+p.filial,String(p.id)));
  const actions=document.createElement('div');actions.className='pin-preference-actions';const fim=v=>{d.close();d.remove();resolve(v);};
  const cancelar=document.createElement('button');cancelar.textContent='Cancelar';cancelar.type='button';cancelar.onclick=()=>fim(null);
  const sem=document.createElement('button');sem.textContent='Nome sem cadastro';sem.type='button';sem.onclick=()=>fim('__sem_cadastro__');
  const confirmar=document.createElement('button');confirmar.textContent='Confirmar cadastro e inativar';confirmar.type='button';confirmar.disabled=true;select.onchange=()=>confirmar.disabled=!select.value;confirmar.onclick=()=>{if(select.value)fim(select.value);};
  d.addEventListener('cancel',e=>{e.preventDefault();fim(null);});actions.append(cancelar,sem,confirmar);d.append(h,info,select,actions);document.body.append(d);d.showModal();select.focus();
 });
}
async function removerRevisaoPix(key,remover){
 if(ocupado||salvo)return;const [di,ri]=key.split(':').map(Number),doc=documentos[di],r=doc?.revisaoImagem;if(!r?.rows[ri])return;
 if(!remover){removerLinhaRevisaoPix(doc,ri,false);recalcular();return;}
 const nome=String(r.rows[ri][0]||'').trim(),linha={nome,tipo:doc.tipo};
 const candidatos=candidatosNomeImportacaoPix(linha,base.participantes).candidatos.filter(ativoImportacaoPix);let p=candidatos.length===1?candidatos[0]:null;
 const acao=await escolherRemocaoPix(p||{nome,filial:'Filial a confirmar'});if(acao==='cancelar')return;
 if(acao==='lote'){removerLinhaRevisaoPix(doc,ri);recalcular();return;}
 if(!p){const id=await escolherCadastroRevisaoPix(nome,doc.tipo);if(!id)return;if(id==='__sem_cadastro__'){await excluirNomeSemVinculoPix(key,linha);return;}p=base.participantes.find(p=>String(p.id)===id);if(!p)return;}
 await inativarCadastroPix(p,{nome,tipo:doc.tipo});
}
async function excluirNomeSemVinculoPix(key,override){
 const [di,ri]=key.split(':').map(Number),linha=override||documentos[di]?.linhas?.find(l=>l.indiceRevisao===ri)||documentos[di]?.linhas?.[ri];if(!linha)return;
 const filiais=base.filiais||[...new Set([...(base.filiais||[]),...base.participantes.map(p=>p.filial)].filter(Boolean))];
 const filial=await new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='pin-preference-dialog';d.setAttribute('aria-labelledby','pin-excluir-nome-titulo');
  const h=document.createElement('h2');h.id='pin-excluir-nome-titulo';h.textContent='Excluir nome das próximas apurações';
  const nome=document.createElement('strong');nome.textContent=linha.nome;
  const info=document.createElement('p');info.textContent='Confirme a filial deste nome. O cadastro correspondente ficará Inativo. Se ainda não existir cadastro, será criada uma entrada Inativa para ignorar o nome nos próximos PDFs e prints. O histórico já lançado será preservado. Para voltar a participar, reative-o na Base de participantes.';
  const label=document.createElement('label');label.textContent='Filial do colaborador';const select=document.createElement('select');select.required=true;select.add(new Option('Selecione a filial…',''));for(const f of filiais)select.add(new Option(f,f));label.append(select);
  const actions=document.createElement('div');actions.className='pin-preference-actions';const cancelar=document.createElement('button');cancelar.type='button';cancelar.className='secondary';cancelar.textContent='Cancelar';const confirmar=document.createElement('button');confirmar.type='button';confirmar.className='pin-preference-danger';confirmar.textContent='Sim, excluir das próximas apurações';confirmar.disabled=true;
  const fim=f=>{d.close();d.remove();resolve(f);};cancelar.onclick=()=>fim(null);confirmar.onclick=()=>{if(select.value)fim(select.value);};select.onchange=()=>confirmar.disabled=!select.value;d.addEventListener('cancel',e=>{e.preventDefault();fim(null);});actions.append(cancelar,confirmar);d.append(h,nome,info,label,actions);document.body.append(d);d.showModal();select.focus();
 });
 if(!filial){recalcular();return;}
 if(typeof window.excluirNomeApuracoesImportacaoPix!=='function'){status('Atualize a página para salvar a exclusão permanente.',true);return;}
 ocupado=true;fase='inativacao';atualizarAcoes();status('Salvando exclusão de '+linha.nome+' em '+filial+'…');
 try{base=await window.excluirNomeApuracoesImportacaoPix({nome:linha.nome,tipo:linha.tipo,filial});for(const links of [vinculos,npsLinks])for(const [k,id] of Object.entries(links))if(String(id)===String(base.exclusaoNomeId))delete links[k];delete vinculos[key];recalcular();status(linha.nome+' foi excluído das próximas apurações de '+filial+'. Status Inativo; histórico preservado.');}
 catch(e){recalcular();status('Não foi possível salvar a exclusão: '+e.message,true);}
 finally{ocupado=false;fase='';atualizarAcoes();}
}
function iniciar(){
 const container=$('#pix-lancamentos .panel');if(!container||$('#pixImportacaoNova'))return;
 const button=document.createElement('button');button.id='btnPixImportacaoNova';button.type='button';button.className='pin-launch';button.innerHTML='<span class="pin-launch-icon" aria-hidden="true">↥</span><span>Importar lançamentos</span>';button.onclick=abrir;$('#pixLancamentosAcoes').prepend(button);
 const area=document.createElement('section');area.id='pixImportacaoNova';area.className='pin-panel';area.hidden=true;area.setAttribute('aria-label','Importação de lançamentos PIX');
 area.innerHTML=`<header class="pin-heading"><div><span class="pin-eyebrow">PIX DO PRESIDENTE</span><h2>Importar lançamentos</h2><p>Selecione PDFs ou prints, revise os colaboradores e confirme.</p></div><button type="button" id="pin-fechar" class="pin-close" aria-label="Cancelar e fechar importação">×</button></header><div class="pin-body"><div class="pin-upload-grid"><label class="pin-upload"><strong>Relatórios de técnicos e balcão · opcionais para envio só de NPS</strong><span>PDFs ou prints de um ou vários dias · até 15 MB por arquivo</span><span class="pin-picker"><span class="pin-picker-button">Selecionar PDF ou print</span><span id="pin-pdf-resumo" class="pin-picker-summary" role="status">Adicione relatórios em PDF, PNG, JPG ou WebP</span><input id="pin-arquivos" class="pin-file-input" aria-label="Selecionar relatórios PDF ou prints" type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" multiple></span></label><div class="pin-settings"><label>Filial de origem dos relatórios<select id="pin-filial-origem"><option value="">Confirme a filial de origem</option></select></label><small>Importe somente relatórios de uma filial por lote.</small><label>Data dos lançamentos<input id="pin-data" type="date" required aria-describedby="pin-data-ajuda"></label><small id="pin-data-ajuda">Um arquivo: confira a data abaixo. Vários dias: cada documento usa sua própria data, exibida na revisão. Envie dias da mesma competência e selecione a semana correspondente.</small><label>Semana da campanha<select id="pin-semana"><option value="">Selecione</option><option value="auto">Automático · lote mensal</option><option value="1">Semana 1</option><option value="2">Semana 2</option><option value="3">Semana 3</option><option value="4">Semana 4</option></select></label><label>Competência do NPS<input id="pin-nps-competencia" type="month" min="2026-11"></label><small>Envie somente NPS escolhendo competência e semana. Não é necessário preencher a data nem anexar faturamento. Com relatórios, vale a competência dos lançamentos.</small><button type="button" id="pin-limpar" class="secondary">Trocar documentos</button></div></div><details id="pin-documentos-detalhes" open style="margin:12px 0"><summary style="cursor:pointer;padding:12px;font-weight:600">Documentos selecionados · expandir miniaturas</summary><div id="pin-arquivos-lista" class="pin-attachments" aria-label="Relatórios PDF selecionados"></div></details><p id="pin-status" role="status" aria-live="polite">Envie relatórios ou somente NPS. Escolha a competência e a semana, revise os dados e confirme.</p><section class="pin-nps"><div class="pin-nps-top" id="pin-nps-individual-entrada" tabindex="0" role="group" aria-label="Arrastar ou colar print de NPS individual"><label><strong>NPS dos consultores · opcional (não impede o envio diário)</strong><small>NPS individual da semana selecionada. O mês escrito no print não altera a semana de destino. A linha TOTAL é ignorada.</small><small class="pin-nps-input-hint">Arraste o print aqui ou clique nesta área e pressione Ctrl + V.</small><span class="pin-picker"><span class="pin-picker-button">Selecionar imagens</span><span id="pin-nps-resumo" class="pin-picker-summary" role="status">Adicione uma imagem de NPS</span><input id="pin-nps-arquivos" class="pin-file-input" aria-label="Selecionar imagens de NPS dos consultores" type="file" accept="image/png,image/jpeg,image/webp" multiple></span></label><button type="button" id="pin-nps-limpar" class="pin-cancel">Remover NPS</button></div><div id="pin-nps-miniaturas" class="pin-attachments" aria-label="Imagens de NPS selecionadas"></div><p id="pin-nps-status" role="status" aria-live="polite">Envie o NPS da semana escolhida, mesmo que o print tenha sido emitido no mês seguinte.</p><div id="pin-nps-geral-area" hidden tabindex="0" role="group" aria-label="Arrastar ou colar painel NPS geral da filial"><p class="pin-nps-input-hint">Arraste o painel aqui ou clique nesta área e pressione Ctrl + V. Somente Semana 4.</p><label>Filial do NPS geral<select id="pin-nps-filial" aria-describedby="pin-nps-filial-ajuda"><option value="">Automático · filiais do NPS individual</option></select></label><p id="pin-nps-filial-ajuda" role="status">Escolha a filial ou vincule primeiro o NPS individual. Apenas as casas identificadas serão incluídas.</p><label><strong>NPS geral da unidade · cofrinho técnico e bônus mensal da gestão na S4</strong><small>Envie este painel NPS POR UNIDADE para conferir a liberação do cofrinho. Resultado geral igual ou acima da meta permite a liberação, conforme as demais regras do cofrinho; abaixo da meta bloqueia. Unidade sem pesquisa permanece aguardando. O total dos consultores e o CONSOLIDADO DIESEL não substituem o resultado de cada filial.</small><span class="pin-picker"><span class="pin-picker-button">Selecionar painel</span><span id="pin-geral-resumo" class="pin-picker-summary" role="status">Adicione uma imagem de NPS</span><input id="pin-nps-geral-arquivos" class="pin-file-input" aria-label="Selecionar painel NPS por unidade" type="file" accept="image/png,image/jpeg,image/webp" multiple></span></label><p id="pin-geral-status" role="status" aria-live="polite">Envie o painel completo de NPS por unidade; confira a competência antes de salvar.</p><div id="pin-nps-geral-miniaturas" class="pin-attachments" aria-label="Painéis de NPS selecionados"></div></div><div id="pin-nps-salvo" class="pin-nps-saved" role="status" aria-live="polite" hidden></div><div id="pin-nps-previa"></div><label class="pin-nps-check"><input type="checkbox" id="pin-nps-conferido"> Conferi os nomes, as filiais e os percentuais extraídos da imagem de NPS (somente quando enviada).</label></section><div id="pin-print-revisao"></div><div id="pin-indicadores" class="pin-summary"></div><section id="pin-os-importacao" class="pin-nps" hidden aria-label="O.S. em aberto dos consultores técnicos na Semana 4"></section><div id="pin-pendencias"></div><div id="pin-resultados"></div><div id="pin-removidos"></div><footer class="pin-footer"><div class="pin-checks"><label for="pin-conferido"><input id="pin-conferido" type="checkbox" aria-describedby="pin-conferido-ajuda"><span class="pin-check-copy"><strong>Conferi a lista e quero continuar a importação</strong><span id="pin-conferido-ajuda">Obrigatório. Marque depois de conferir os nomes, as filiais, as metas e os valores. A comparação só aparece se a mesma data já tiver valores diferentes dos que estão sendo importados.</span></span></label><small>Ignorar somente neste lote mantém o cadastro. Excluir das próximas apurações inativa o nome na filial confirmada. Lançamentos anteriores são preservados. Sem imagem de NPS, os valores de NPS existentes são preservados. Somente a reimportação da mesma data com valores diferentes exige comparação. Datas novas são acrescentadas sem alterar as anteriores. Arquivos descartados e duplicados não são enviados ao armazenamento.</small></div><div class="pin-actions"><button type="button" id="pin-cancelar" class="pin-cancel">Cancelar importação</button><button type="button" id="pin-confirmar" class="pin-confirm" disabled>Confirmar importação</button></div></footer></div>`;
 container.querySelector('.panel-header').after(area);
 
 $('#pin-nps-competencia').parentElement.hidden=false;$('#pin-nps-competencia').parentElement.nextElementSibling.hidden=false;
 instalarEntradaNpsPix({area,individual:$('#pin-nps-individual-entrada'),geral:$('#pin-nps-geral-area'),aberto:()=>!area.hidden&&area.getClientRects().length>0,podeReceber:()=>!ocupado&&!salvo,receber:(files,geral)=>importarNps(files,geral),avisar:(texto,geral)=>{$(geral?'#pin-geral-status':'#pin-nps-status').textContent=texto;}});
 $('#pin-nps-arquivos').onchange=e=>importarNps([...e.target.files]);
 $('#pin-nps-geral-arquivos').onchange=e=>importarNps([...e.target.files],true);
 $('#pin-nps-limpar').onclick=()=>{if(ocupado||salvo)return;painelMiniaturas?.removerGrupo('nps');painelMiniaturas?.removerGrupo('geral');$('#pin-nps-geral-arquivos').value='';npsDocs.forEach(d=>{if(d.preview)URL.revokeObjectURL(d.preview);});npsDocs=[];arquivosImportacao=arquivosImportacao.filter(f=>documentos.some(d=>d.arquivo===f.name));npsLinks={};$('#pin-nps-conferido').checked=false;$('#pin-nps-arquivos').value='';$('#pin-nps-status').textContent='Imagem removida. O NPS salvo será preservado.';if(resultado)recalcular();};
 $('#pin-fechar').onclick=cancelar;$('#pin-cancelar').onclick=cancelar;$('#pin-confirmar').onclick=confirmar;
 $('#pin-limpar').onclick=()=>{if(!ocupado){$('#pin-arquivos').value='';$('#pin-arquivos').click();}};$('#pin-arquivos').onchange=e=>importar([...e.target.files]);
 area.addEventListener('change',async e=>{atualizarGuiaPix();if(e.target.id==='pin-filial-origem'){if(!ocupado&&!salvo){chaveCalendario='';calendarioMensal={};try{recalcular();}catch(err){status(err.message||String(err),true);}}return;}if(ocupado||salvo)return;
 if(e.target.hasAttribute('data-pin-os')){valoresOsImportacaoPix[e.target.dataset.pinOs]=e.target.value;$('#pin-conferido').checked=false;recalcular();return;}
 if(e.target.hasAttribute('data-pin-print-doc')){
  const d=documentos[Number(e.target.dataset.pinPrintDoc)],r=d?.revisaoImagem,ri=Number(e.target.dataset.pinPrintRow),c=Number(e.target.dataset.pinPrintCol);
  if(!r?.rows[ri]||!(c===0||r.indices.includes(c)))return;
  r.rows[ri][c]=e.target.value.trim();$('#pin-conferido').checked=false;
  try{recalcular();}catch(err){resultado=null;status(err.message,true);atualizarAcoes();}return;
 }
 if(e.target.dataset.pinNpsLink){const key=e.target.dataset.pinNpsLink,r=npsLidos.find(x=>x.key===key);if(r?.geral){npsLinks[key]=e.target.value;$('#pin-nps-conferido').checked=false;recalcular();}else await memorizarVinculoPix(key,e.target.value,true);return;}
 if(e.target.dataset.pinNpsSemanaDoc!==undefined){npsDocs[Number(e.target.dataset.pinNpsSemanaDoc)].semanaDestino=Number(e.target.value);$('#pin-nps-conferido').checked=false;$('#pin-conferido').checked=false;recalcular();return;}
 if(e.target.dataset.pinNpsCampo){const [di,ri]=e.target.dataset.pinNpsLinha.split(':').map(Number);const r=npsDocs[di].linhas[ri];r[e.target.dataset.pinNpsCampo]=percentualNpsImportacao(e.target.value);r.erro=r.meta==null||r.realizado==null?'Confira os percentuais.':'';$('#pin-nps-conferido').checked=false;recalcular();return;}
 const dup=e.target.dataset.pinDuplicidade;if(dup){const r=resultado?.pendencias.find(x=>x.key===dup&&x.duplicidade);if(!r||!['primeira','segunda'].includes(e.target.value))return;vinculos[e.target.value==='primeira'?r.key:r.anterior.key]='__ignorar__';$('#pin-conferido').checked=false;recalcular();return;}
 const key=e.target.dataset.pinVinculo;if(key){await memorizarVinculoPix(key,e.target.value,false);}else {if(['pin-semana','pin-data','pin-nps-filial','pin-nps-competencia','pin-filial-origem'].includes(e.target.id)){$('#pin-conferido').checked=false;$('#pin-nps-conferido').checked=false;if(documentos.length||resultado||e.target.id==='pin-filial-origem'){recalcular();return;}}atualizarAcoes();}});
 area.addEventListener('click',async e=>{
  const reativar=e.target.closest('[data-pin-reativar]');if(reativar){if(ocupado||salvo)return;const [di,ri]=reativar.dataset.pinReativar.split(':').map(Number),doc=documentos[di],linha=doc?.linhas?.find(l=>l.indiceRevisao===ri)||doc?.linhas?.[ri];if(!linha)return;const filial=$('#pin-filial-origem').value;const candidatos=candidatosNomeImportacaoPix({...linha,filial},base.participantes).candidatos.filter(p=>!ativoImportacaoPix(p)&&normalizar(p.filial)===normalizar(filial));if(candidatos.length!==1){status('Confira o cadastro na Base de participantes: não foi possível identificar um único colaborador inativo nesta filial.',true);return;}const p=candidatos[0];if(!window.confirm('Reativar '+p.nome+' em '+p.filial+' para este e os próximos lotes?'))return;ocupado=true;fase='inativacao';atualizarAcoes();try{base=await window.reativarParticipanteImportacaoPix(p);$('#pin-conferido').checked=false;recalcular();status(p.nome+' reativado. Confira a lista antes de importar.');}catch(err){status(err.message||String(err),true);}finally{ocupado=false;fase='';atualizarAcoes();}return;}
  const geral=e.target.closest('[data-pin-nps-geral]');if(geral&&!ocupado){const r=npsLidos.find(r=>r.key===geral.dataset.pinNpsGeral);if(r&&r.vinculado&&!r.erro){if(typeof window.conferirNpsFilialImportacao!=='function'){status('Atualize a página para abrir a conferência do NPS geral.',true);return;}Promise.resolve(window.conferirNpsFilialImportacao({filial:geral.dataset.pinNpsFilial||r.filial,competencia:r.competencia,meta:r.meta,realizado:r.realizado,semana:4,origem:r.origem})).catch(e=>status(e.message,true));}return;}
  if(ocupado||salvo)return;
  const removerPrint=e.target.closest('[data-pin-print-remover]'),restaurarPrint=e.target.closest('[data-pin-print-restaurar]');
  if(removerPrint||restaurarPrint){const key=(removerPrint||restaurarPrint).dataset[removerPrint?'pinPrintRemover':'pinPrintRestaurar'];await removerRevisaoPix(key,!!removerPrint);return;}
  const removerNps=e.target.closest('[data-pin-nps-remover]'),restaurarNps=e.target.closest('[data-pin-nps-restaurar]');
  if(removerNps||restaurarNps){
   const key=(removerNps||restaurarNps).dataset[removerNps?'pinNpsRemover':'pinNpsRestaurar'];
   const [di,ri]=key.split(':').map(Number),r=npsDocs[di]?.linhas[ri];if(!r)return;
   if(removerNps){const l=npsLidos.find(x=>x.key===key),p=base.participantes.find(p=>String(p.id)===String(l?.funcionarioId));if(p){const acao=await escolherRemocaoPix(p);if(acao==='cancelar')return;if(acao==='inativar'){await inativarCadastroPix(p);return;}}}r.excluidoImportacao=!!removerNps;
   $('#pin-nps-conferido').checked=false;$('#pin-conferido').checked=false;
   recalcular();return;
  }
  const antigo=e.target.closest('[data-pin-alias-errado]');if(antigo){const r=resultado?.pendencias.find(l=>l.key===antigo.dataset.pinAliasErrado),p=base.participantes.find(p=>String(p.id)===antigo.dataset.pinAliasId);if(!r||!p)return;ocupado=true;fase='vinculo';atualizarAcoes();try{base=await window.desvincularImportacaoPix(p,{nome:r.nome,tipo:r.tipo});recalcular();status('Vínculo antigo removido. Confira o cadastro correto.');}catch(err){status(err.message,true);}finally{ocupado=false;fase='';atualizarAcoes();}return;}
  const desv=e.target.closest('[data-pin-desvincular]');if(desv){const key=desv.dataset.pinDesvincular,r=resultado?.linhas.find(l=>l.key===key),p=base.participantes.find(p=>String(p.id)===String(r?.funcionarioId));if(!r||!p)return;try{base=await window.desvincularImportacaoPix(p,{nome:r.fontes[0],tipo:cargoTipo(p.cargo)});vinculos[key]='__revisar__';recalcular();status('Vínculo removido. Selecione o cadastro correto.');}catch(err){status(err.message,true);}return;}
  const remove=e.target.closest('[data-pin-remover]'),restore=e.target.closest('[data-pin-restaurar]');
  if(remove){const id=remove.dataset.pinRemover,p=base.participantes.find(p=>String(p.id)===id);if(!p)return;const acao=await escolherRemocaoPix(p);if(acao==='cancelar')return;if(acao==='inativar'){await inativarCadastroPix(p);return;}excluidos.add(id);recalcular();}
  if(restore){excluidos.delete(restore.dataset.pinRestaurar);recalcular();}
 });
 atualizarAcoes();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciar,{once:true});else iniciar();












