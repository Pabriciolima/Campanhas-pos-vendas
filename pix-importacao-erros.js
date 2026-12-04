export function explicarErroImportacaoPix(erro,contexto={}){
 const texto=typeof erro==='string'?erro:erro?.message||'Não foi possível concluir esta operação.';
 const legado=texto.match(/^(.*?) tem um registro antigo sem detalhamento diário consistente/i);
 if(erro?.code==='PIX_DIARIO_INCONSISTENTE'||legado){
  const nome=erro?.colaborador||legado?.[1]||'este colaborador',competencia=erro?.competencia||contexto.competencia,semana=erro?.semana||contexto.semana;
  const periodo=[competencia?'competência '+competencia:'competência deste lote',semana?'Semana '+semana:'semana selecionada'].join(' · ');
  return {titulo:'Confira o lançamento anterior de '+nome,ocorreu:'A apuração antiga de '+nome+' ('+periodo+') não tem os dias detalhados ou os valores diários não conferem com o total semanal. A importação foi bloqueada para preservar esse histórico.',passos:['Na área Lançamentos, selecione a '+periodo+' e abra o registro de '+nome+'.','Confira as datas avaliadas e preencha a meta e o realizado de cada dia. A soma dos dias deve corresponder aos totais semanais já registrados.','Salve a correção. Depois volte a este lote e clique em Confirmar importação novamente.'],detalhe:texto};
 }
 let passos=['Confira a mensagem acima e corrija o campo indicado na revisão do lote.','Depois da correção, tente confirmar a importação novamente.'];
 if(/O\.S\.|O\.S|percentual de 0 a 100/i.test(texto))passos=['Na seção O.S. em aberto, informe o percentual do consultor técnico na Semana 4. Use 0 para zero; o valor permitido vai de 0 a 100.','Confira a lista e confirme a importação novamente.'];
 else if(/Compare|mudou após|mudou.*comparação/i.test(texto))passos=['Confira novamente os valores da mesma data que já estão salvos.','Escolha Manter informação salva ou Usar nova importação para cada conflito e confirme.'];
 else if(/datas diferentes|competência|data inválida|Data de importação|Domingos|mesmo mês/i.test(texto))passos=['Confira a data de cada arquivo e a semana selecionada. Em um lote, use documentos diários da mesma competência e semana da campanha.','Retire o arquivo com data incorreta ou ajuste a data do lote de um dia. Depois tente novamente.'];
 else if(/bloquead/i.test(texto))passos=['Solicite ao responsável a liberação dos lançamentos desta campanha.','Após a liberação, confira a semana e confirme novamente.'];
 else if(/conexão|fetch|network|Failed to fetch|consultar|atualizar/i.test(texto))passos=['Verifique sua conexão e tente atualizar a consulta.','Antes de repetir uma gravação interrompida, confira se os valores já aparecem nos lançamentos.'];
 return {titulo:'Não foi possível continuar',ocorreu:texto,passos,detalhe:''};
}
export function renderizarErroImportacaoPix(el,erro,contexto={}){
 const d=explicarErroImportacaoPix(erro,contexto);el.replaceChildren();el.classList.add('pin-error');el.setAttribute('role','alert');el.setAttribute('aria-live','assertive');el.setAttribute('aria-atomic','true');
 const criar=(classe,texto)=>{const n=document.createElement('span');n.className=classe;n.textContent=texto;el.append(n);return n;};
 criar('pin-error-eyebrow','! Atenção na importação');criar('pin-error-title',d.titulo);criar('pin-error-label','O que aconteceu');criar('pin-error-description',d.ocorreu);criar('pin-error-label','Como corrigir');d.passos.forEach((p,i)=>criar('pin-error-step',(i+1)+'. '+p));
 return d;
}
