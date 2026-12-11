const TITULOS={leitura:'Lendo seus relatórios','leitura-nps':'Analisando o NPS',conferencia:'Conferindo lançamentos',gravacao:'Salvando a importação',vinculo:'Vinculando colaborador',inativacao:'Atualizando participante'};
export function criarLoadingImportacaoPix(status){
 const el=document.createElement('section');el.className='pin-loading';el.setAttribute('aria-hidden','true');
 el.innerHTML='<div class="pin-loading-clip"><div class="pin-loading-card"><div class="pin-loading-orbit" aria-hidden="true"><svg viewBox="0 0 48 48"><circle class="pin-loading-track" cx="24" cy="24" r="19"/><circle class="pin-loading-arc" cx="24" cy="24" r="19"/></svg><svg class="pin-loading-document" viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H6V3h1Zm7 0v5h4M9 12h6m-6 4h6"/></svg></div><div class="pin-loading-copy"><span class="pin-loading-eyebrow">PIX DO PRESIDENTE · PROCESSAMENTO</span><h3></h3><p class="pin-loading-message" role="status" aria-live="polite" aria-atomic="true"></p><div class="pin-loading-context"><span class="pin-loading-file"></span><span class="pin-loading-count"></span></div><div class="pin-loading-progress" role="progressbar" aria-label="Arquivos lidos"><i></i></div><small>Você poderá conferir os dados antes de confirmar a importação.</small></div><span class="pin-loading-live" aria-hidden="true">Em andamento</span></div></div>';
 status.before(el);el.style.cssText='position:fixed;inset:0;z-index:99999;align-items:center;justify-content:center;background:rgba(5,12,20,.76);padding:20px';el.firstElementChild.style.cssText='width:min(560px,95vw);margin:auto';const $=s=>el.querySelector(s);el.style.display='none';let timer=null,ativo=false,arquivo='',indice=0,total=0;
 function atualizar({ocupado,fase,mensagem='',erro=false}){
  if(!ocupado||erro){if(timer!==null)clearTimeout(timer);timer=null;el.classList.remove('is-visible');el.style.display='none';el.setAttribute('aria-hidden','true');el.setAttribute('aria-busy','false');ativo=false;status.hidden=false;arquivo='';indice=total=0;return;}
  el.setAttribute('aria-busy','true');
  if(!ativo){ativo=true;timer=setTimeout(()=>{timer=null;if(ativo){el.classList.add('is-visible');el.style.display='flex';el.setAttribute('aria-hidden','false');status.hidden=true;}},120);}
  const etapa=mensagem.match(/Lendo\s+(\d+)\/(\d+)\s*·\s*(.+)/i);if(etapa){indice=Number(etapa[1]);total=Number(etapa[2]);arquivo=etapa[3];}
  $('.pin-loading-copy>small').textContent=fase==='gravacao'?'Salvando os dados conferidos. Aguarde a confirmação do sistema.':fase==='inativacao'?'Atualizando o cadastro compartilhado e preservando o histórico.':fase==='vinculo'?'Salvando a identificação para reutilizar nas próximas importações.':'Você poderá conferir os dados antes de confirmar a importação.';
  $('h3').textContent=TITULOS[fase]||'Preparando sua importação';$('.pin-loading-message').textContent=mensagem||'Organizando os arquivos para a próxima etapa…';
  $('.pin-loading-file').textContent=arquivo;$('.pin-loading-count').textContent=total?`${indice-1} de ${total} arquivos lidos`:'';
  const barra=$('.pin-loading-progress');barra.classList.toggle('is-indeterminate',!total);
  if(total){barra.setAttribute('aria-valuemin','0');barra.setAttribute('aria-valuemax',String(total));barra.setAttribute('aria-valuenow',String(indice-1));barra.setAttribute('aria-valuetext',`${indice-1} de ${total} arquivos lidos; lendo ${arquivo}`);barra.firstElementChild.style.width=((indice-1)/total*100)+'%';}
  else{for(const a of ['aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'])barra.removeAttribute(a);barra.firstElementChild.style.width='';}
 }
 return {atualizar,destruir(){if(timer!==null)clearTimeout(timer);ativo=false;status.hidden=false;el.remove();}};
}
