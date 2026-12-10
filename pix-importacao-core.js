// Leitura e consolidação independentes da interface e da gravação.
export const normalizar = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export const centavos = n => Math.round((n + Number.EPSILON) * 100) / 100;
export function numeroBR(v) {
 const t=String(v??'').replace(/R\$|%|\s/g,'');
 if(!/^-?(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2}$/.test(t))return null;
 return Number(t.replace(/\./g,'').replace(',','.'));
}
export function cargoTipo(cargo) {
 const c=normalizar(cargo);
 if(c.startsWith('NAO BONIFICADO'))return c.includes('PECAS')?'balcao':'tecnico';
 if(c.includes('GERENTE'))return 'gerente';
 if(c.includes('COORDENADOR'))return 'coordenador';
 if(c.includes('ORCAMENT')||c.includes('FACILITADOR'))return 'orcamentista';
 if(c.includes('SUPERVISOR')&&/PECAS|BALCAO/.test(c))return 'supervisor-balcao';
 if(c.includes('SUPERVISOR')&&/ASSIST|ATEND|TECNIC/.test(c))return 'supervisor-tecnico';
 if(c.includes('SUPERVISOR')&&/POS\s*VENDAS/.test(c))return 'supervisor-posvendas';
 if(c.includes('CONSULTOR')&&/BALCAO|PECAS/.test(c))return 'balcao';
 if(c.includes('CONSULTOR')&&c.includes('TECNIC'))return 'tecnico';
 return 'outro';
}
function iso(s){const [d,m,y]=s.split('/');const v=`${y}-${m}-${d}`;if(new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)throw Error('Data inválida no relatório.');return v;}
export function alinharPaginaRelatorioPix(pagina){
 const ancora=pagina.items.find(i=>normalizar(i.str)==='VENDEDOR');if(!ancora)return pagina;
 const [a,b]=ancora.transform,angulo=Math.atan2(b,a);if(Math.abs(angulo)<.00001)return pagina;
 const cos=Math.cos(angulo),sen=Math.sin(angulo);
 return {...pagina,items:pagina.items.map(i=>{const t=i.transform,x=t[4],y=t[5];return {...i,transform:[Math.hypot(t[0],t[1]),0,0,Math.hypot(t[2],t[3]),x*cos+y*sen,-x*sen+y*cos]};})};
}
// OCR pode ler a cedilha de Peças como g; exigir o título completo mantém a classificação restrita.
export function tipoTituloRelatorioPix(texto){const n=normalizar(texto);return n.includes('CONSULTOR TECNICO')&&n.includes('O S FATURADAS')?'tecnico':/\bVENDA DE PE[CG]AS POR VENDEDOR\b/.test(n)?'balcao':null;}
export function analisarPaginas(paginas, arquivo='Relatório.pdf') {
 paginas=paginas.map(alinharPaginaRelatorioPix);
 const textos=paginas.flatMap(p=>p.items.map(i=>i.str)).join(' ');
 const n=normalizar(textos);
 const tipo=tipoTituloRelatorioPix(textos);
 if(!tipo)throw Error(`${arquivo}: formato não reconhecido. Use o relatório de peças por vendedor ou consultor técnico / O.S. faturadas.`);
 const periodo=textos.match(/Data\s*Ref\.?\s*:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/i);
 if(!periodo)throw Error(`${arquivo}: período de referência não identificado.`);
 const inicio=iso(periodo[1]),fim=iso(periodo[2]);if(inicio>fim||inicio.slice(0,7)!==fim.slice(0,7))throw Error('Use um período dentro da mesma competência.');
 const linhas=[];
 for(let pagina=0;pagina<paginas.length;pagina++){
  const items=paginas[pagina].items.filter(i=>i.str?.trim());
  const vendedor=items.find(i=>normalizar(i.str)==='VENDEDOR');if(!vendedor)continue;
  const hy=vendedor.transform[5],tol=Math.max(1,Math.abs(vendedor.transform[0])*.3);
  const headers=items.filter(i=>Math.abs(i.transform[5]-hy)<=tol);
  const header=label=>headers.find(i=>normalizar(i.str)===label);
  const requeridas=tipo==='tecnico'?['VLR TOTAL','TICKET MEDIO','OBJETIVO M O','OBJETIVO PECAS']:['VALOR VENDA','OBJETIVO','RENT'];
  const cols={};for(const label of requeridas){let h=header(label);if(label==='RENT'&&tipo==='balcao')h=headers.find(i=>/%/.test(i.str)&&normalizar(i.str)==='RENT');if(!h)throw Error(`${arquivo}: coluna ${label} não encontrada na página ${pagina+1}.`);const x=h.transform[4];const proximo=headers.filter(i=>i.transform[4]>x+1).sort((a,b)=>a.transform[4]-b.transform[4])[0];cols[label]=[x,proximo?.transform[4]??Infinity];}
  const rows=[];
  for(const item of items.filter(i=>i.transform[5]<hy-tol).sort((a,b)=>b.transform[5]-a.transform[5])){let row=rows.find(r=>Math.abs(r.y-item.transform[5])<=tol);if(!row){row={y:item.transform[5],items:[]};rows.push(row);}row.items.push(item);}
  for(const row of rows){
   const nomes=row.items.filter(i=>Math.abs(i.transform[4]-vendedor.transform[4])<4&&/[A-Za-zÀ-ÿ]/.test(i.str)&&numeroBR(i.str)===null);
   if(!nomes.length)continue;
   const nome=nomes.sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str).join(' ').trim();
   const obter=label=>{const [min,max]=cols[label];const values=row.items.filter(i=>{const mid=i.transform[4]+i.width/2;return mid>=min-2&&mid<max-2&&numeroBR(i.str)!==null;});if(values.length!==1)throw Error(`${arquivo}: valor ausente ou ambíguo em ${label}, ${nome}.`);return numeroBR(values[0].str);};
   // Rodapés sem valores nunca viram colaboradores.
   if(!row.items.some(i=>numeroBR(i.str)!==null))continue;
   const realizado=obter(tipo==='tecnico'?'VLR TOTAL':'VALOR VENDA');
   // Sem movimento: não exigir ticket/margem nem criar dia de trabalho.
   if(realizado<=0){linhas.push({nome,tipo,realizado,meta:null,ticket:null,margem:null,semMovimento:true,inicio,fim,arquivo,pagina:pagina+1});continue;}
   linhas.push({nome,tipo,realizado,meta:tipo==='tecnico'?centavos(obter('OBJETIVO M O')+obter('OBJETIVO PECAS')):obter('OBJETIVO'),ticket:tipo==='tecnico'?obter('TICKET MEDIO'):null,margem:tipo==='balcao'?obter('RENT'):null,inicio,fim,arquivo,pagina:pagina+1});
  }
 }
 if(!linhas.length)throw Error(`${arquivo}: nenhuma linha de vendedor foi identificada.`);
 return {arquivo,tipo,inicio,fim,linhas};
}
// Correspondências fortes são automáticas; aproximações ficam como sugestões.
export const ativoImportacaoPix=p=>p?.ativo!==false&&p?.ativo!=='false';
export function nomeAliasImportacaoPix(p,nome,tipo){
 return (Array.isArray(p.aliasesImportacaoPix)?p.aliasesImportacaoPix:[]).some(a=>normalizar(a.nome)===normalizar(nome)&&normalizar(a.filial)===normalizar(p.filial)&&(a.tipo===tipo||tipo==='nps'&&a.tipo===cargoTipo(p.cargo)));
}
const tokensNomePix=s=>normalizar(s).replace(/[^A-Z0-9 ]/g,' ').split(/\s+/).filter(t=>t&&!['DA','DE','DO','DAS','DOS','E'].includes(t));
function prefixoNomePix(origem,destino){
 const a=tokensNomePix(origem),b=tokensNomePix(destino);
 if(a.length<3||a.filter(t=>t.length>=3).length<2||a.join('').length<12||a.length>b.length||a[0]!==b[0])return false;
 return a.every((t,i)=>t===b[i]||(t.length===1&&b[i].startsWith(t))||(i===a.length-1&&t.length>=2&&b[i].startsWith(t)));
}
export function candidatosNomeImportacaoPix(linha,participantes){
 const nome=normalizar(linha.nome),filial=linha.filial?normalizar(linha.filial):'';
 const escopo=participantes.filter(p=>!filial||normalizar(p.filial)===filial);
 const exatos=escopo.filter(p=>normalizar(p.nome)===nome||nomeAliasImportacaoPix(p,nome,linha.tipo));
 const palavras=v=>tokensNomePix(v).sort().join('|');
 const variantes=nome.split(' ').length>=3?escopo.filter(p=>palavras(p.nome)===palavras(nome)):[];
 const prefixos=escopo.filter(p=>prefixoNomePix(nome,p.nome)&&!(p.aliasesImportacaoPix||[]).some(a=>normalizar(a.nome)===nome&&normalizar(a.filial)!==normalizar(p.filial)));
 // Nome único completo de primeiro nome, restrito à filial e sem homônimos.
 const primeiro=tokensNomePix(nome);
 const homonimos=filial&&primeiro.length&&primeiro[0].length>=3?escopo.filter(p=>{const t=tokensNomePix(p.nome);return primeiro.length<=t.length&&primeiro.every((v,i)=>v===t[i]);}):[];
 const primeiroUnico=homonimos.length===1&&ativoImportacaoPix(homonimos[0])&&cargoTipo(homonimos[0].cargo)===linha.tipo?homonimos:[];
 const fortes=exatos.length?exatos:variantes.length?variantes:homonimos.length>1?homonimos:prefixos.length?prefixos:primeiroUnico;
 const compativeis=fortes.filter(p=>cargoTipo(p.cargo)===linha.tipo||linha.tipo==='nps');
 // Nunca escolher automaticamente entre homônimos ou cargos de setores diferentes.
 const candidatos=exatos.length?exatos:homonimos.length>1?homonimos:compativeis;
 const partes=tokensNomePix(nome),sugestoes=escopo.filter(p=>fortes.includes(p)||(partes[0]===tokensNomePix(p.nome)[0]&&partes.filter(t=>t.length>2&&tokensNomePix(p.nome).some(v=>v.startsWith(t)||t.startsWith(v))).length>=2));
 return {candidatos,variacao:!exatos.length,metodo:exatos.length?'exato':variantes.length?'mesmas-palavras':prefixos.length||primeiroUnico.length?'abreviado':'nenhum',sugestoes,incompativel:fortes.length>0&&!compativeis.length};
}
export function opcoesVinculoPix(linha,participantes){
 const r=candidatosNomeImportacaoPix(linha,participantes),ids=new Set(r.sugestoes.map(p=>String(p.id)));
 return participantes.filter(p=>ativoImportacaoPix(p)&&linha.filial&&normalizar(p.filial)===normalizar(linha.filial)).map(p=>({...p,sugerido:ids.has(String(p.id)),compativel:cargoTipo(p.cargo)===linha.tipo})).sort((a,b)=>Number(b.sugerido)-Number(a.sugerido)||Number(b.compativel)-Number(a.compativel)||a.nome.localeCompare(b.nome,'pt-BR')||a.filial.localeCompare(b.filial,'pt-BR'));
}
function consolidarPeriodoPix(documentos, participantes, nucleos=[], vinculos={}, excluidos=new Set()) {
 const periodos=new Set(documentos.map(d=>d.inicio+'|'+d.fim));if(periodos.size>1)throw Error('Importe documentos do mesmo período. Os arquivos atuais têm datas diferentes.');
 const ativos=participantes.filter(p=>p.ativo!==false&&p.ativo!=='false');const individuais=[],semMovimento=[],pendencias=[],ignorados=[],vistos=new Map();
 documentos.forEach((doc,di)=>doc.linhas.forEach((original,ri)=>{
  const r={...original,inicio:doc.inicio,fim:doc.fim,filial:doc.filialImportacao||original.filial}; if(!r.filial)throw Error('Confirme a filial de origem do relatório antes de importar.');
  const key=`${di}:${r.indiceRevisao??ri}`,correspondencia=candidatosNomeImportacaoPix(r,participantes),candidatos=correspondencia.candidatos;
  const manual=vinculos[key];if(manual==='__ignorar__'){ignorados.push({...r,key,motivo:'Fora da campanha, confirmado na conferência.'});return;}if(candidatos.length&&candidatos.every(p=>!ativoImportacaoPix(p))&&!manual){ignorados.push({...r,key,motivo:'Cadastro inativo: não será importado.'});return;}const p=manual?ativos.find(p=>String(p.id)===String(manual)&&normalizar(p.filial)===normalizar(r.filial)):candidatos.length===1&&ativoImportacaoPix(candidatos[0])?candidatos[0]:null;
  if(!p&&Number.isFinite(r.realizado)&&r.realizado<=0){ignorados.push({...r,key,motivo:'Sem movimento no relatório (realizado zerado ou negativo): não será considerado dia trabalhado.'});return;}
  if(!p){pendencias.push({...r,key,motivo:correspondencia.incompativel?'Nome identificado, mas o cargo cadastrado pertence a outro setor. Confira o relatório e o cargo na Base de participantes.':candidatos.length?'Nome presente em mais de uma filial. Selecione o cadastro correto.':'Nome não localizado. Selecione o cadastro ou deixe fora da importação.'});return;}
  if(excluidos.has(String(p.id))){ignorados.push({...r,key,motivo:'Removido deste lote de importação.'});return;}
  const cargo=cargoTipo(p.cargo);
  if(cargo!==r.tipo){ignorados.push({...r,key,motivo:`Nome vinculado a ${p.nome} · ${p.filial}. Cargo cadastrado: ${p.cargo}. Este relatório é de outro setor; o vínculo foi preservado, mas os indicadores não serão usados para apurar este cargo.`});return;}
  const identidade=[p.id,r.tipo,r.inicio,r.fim].join('|');
  if(vistos.has(identidade)){const anterior=vistos.get(identidade);pendencias.push({...r,key,duplicidade:true,anterior,nome:r.nome,motivo:`Possível duplicidade de ${p.nome} na data ${doc.inicio}. Confira a origem e ignore somente esta linha se repetida.`});return;}vistos.set(identidade,{key,arquivo:r.arquivo,pagina:r.pagina,meta:r.meta,realizado:r.realizado,ticket:r.ticket,margem:r.margem});
  if(Number.isFinite(r.realizado)&&r.realizado<=0){semMovimento.push({...r,key,filial:p.filial});ignorados.push({...r,key,nome:p.nome,filial:p.filial,motivo:'Sem movimento no relatório (realizado zerado ou negativo): não será considerado dia trabalhado.'});return;}
  individuais.push({...r,key,funcionarioId:p.id,nome:p.nome,filial:p.filial,cargo:p.cargo,dn:p.dn,origem:'Individual',vinculoNome:manual?'manual':nomeAliasImportacaoPix(p,r.nome,r.tipo)?'salvo':correspondencia.metodo==='abreviado'?'abreviado':correspondencia.variacao?'mesmas-palavras':'exato',arquivosDetalhes:[{nome:r.arquivo,pagina:r.pagina,tipo:r.formatoFonte==='imagem'?'imagem':'pdf'}],arquivos:r.arquivo?[r.arquivo]:[],fontes:[r.nome],completo:true});
 }));
 const saida=[...individuais];const cobertura=[...individuais,...semMovimento];const filiais=new Set(cobertura.map(r=>normalizar(r.filial)));
 for(const p of ativos){
  if(excluidos.has(String(p.id)))continue;
  const tipo=cargoTipo(p.cargo);if(!['supervisor-tecnico','supervisor-balcao','supervisor-posvendas','orcamentista','gerente','coordenador'].includes(tipo))continue;
  const nucleo=tipo==='gerente'?nucleos.find(n=>normalizar(n.nome)===normalizar(p.nome)):null;
  const unidades=nucleo?.filiais?.length?nucleo.filiais:[p.filial];if(!unidades.some(f=>filiais.has(normalizar(f))))continue;
  // Replica de cadastro do mesmo gerente não cria um segundo pagamento.
  if(saida.some(r=>r.origem==='Consolidado'&&normalizar(r.nome)===normalizar(p.nome)))continue;
  const tipos=['gerente','coordenador','supervisor-posvendas'].includes(tipo)?['tecnico','balcao']:tipo==='supervisor-balcao'?['balcao']:['tecnico'];
  const fontes=individuais.filter(r=>unidades.some(f=>normalizar(f)===normalizar(r.filial))&&tipos.includes(r.tipo));
  // Um setor enviado só com valores não positivos está conferido, mas não gera lançamento zerado.
  if(!fontes.length)continue;
  const faltantes=unidades.flatMap(f=>tipos.filter(t=>!cobertura.some(r=>normalizar(r.filial)===normalizar(f)&&r.tipo===t)).map(t=>`${f} / ${t==='tecnico'?'Técnicos':'Balcão'}`));
  const pendentes=pendencias.some(r=>{if(r.filial)return unidades.some(f=>normalizar(f)===normalizar(r.filial));const doc=r.key.split(':')[0],casas=individuais.filter(i=>i.key.split(':')[0]===doc).map(i=>i.filial);return !casas.length||casas.some(c=>unidades.some(f=>normalizar(f)===normalizar(c)));});
  const sum=k=>centavos(fontes.reduce((s,r)=>s+(r[k]??0),0));const margens=fontes.filter(r=>r.tipo==='balcao'&&!normalizar(r.cargo).startsWith('NAO BONIFICADO'));
  // Supervisão técnica: média dos tickets de quem teve movimento na filial.
  const tecnicos=fontes.filter(r=>r.tipo==='tecnico'&&!normalizar(r.cargo).startsWith('NAO BONIFICADO'));
  const ticketConsolidado=['supervisor-tecnico','supervisor-posvendas'].includes(tipo)?(tecnicos.length?centavos(tecnicos.reduce((s,r)=>s+(r.ticket??0),0)/tecnicos.length):null):tipos.includes('tecnico')&&tecnicos.length?centavos(tecnicos.reduce((s,r)=>s+(r.ticket??0),0)):null;
  saida.push({funcionarioId:p.id,nome:p.nome,cargo:p.cargo,filial:nucleo?unidades[0]:p.filial,dn:p.dn,tipo,origem:'Consolidado',inicio:documentos[0]?.inicio,fim:documentos[0]?.fim,meta:sum('meta'),realizado:sum('realizado'),ticket:ticketConsolidado,margem:margens.length?centavos(margens.reduce((s,r)=>s+r.margem,0)/margens.length):null,arquivosDetalhes:[...new Map(fontes.map(r=>[r.arquivo+'|'+r.pagina,{nome:r.arquivo,pagina:r.pagina,tipo:r.formatoFonte==='imagem'?'imagem':'pdf'}])).values()],arquivos:[...new Set(fontes.map(r=>r.arquivo).filter(Boolean))],fontes:fontes.map(r=>`${r.nome} · ${r.filial}`),nucleoFiliais:nucleo?unidades:[],completo:!faltantes.length&&!pendentes,motivo:faltantes.length?'Aguardando '+faltantes.join(', '):pendentes?'Há nomes sem vínculo; total sujeito à conferência.':'',faltantes});
 }
 const coberturaEquipe=[...new Map(cobertura.map(r=>[normalizar(r.filial)+'|'+r.tipo,{filial:r.filial,tipo:r.tipo}])).values()];
 saida.forEach(r=>{r.coberturaEquipe=coberturaEquipe;r.pendenciasEquipe=pendencias.map(p=>({nome:p.nome,filiais:p.filial?[p.filial]:[...new Set(cobertura.filter(c=>c.key?.split(':')[0]===p.key.split(':')[0]).map(c=>c.filial))]}));});
 return {linhas:saida,pendencias,ignorados,periodo:documentos[0]?{inicio:documentos[0].inicio,fim:documentos[0].fim}:null};
}




// Consolida cada data isoladamente, inclusive supervisores e núcleos.
export function consolidar(documentos,participantes,nucleos,vinculos={},excluidos=new Set()){
 const grupos=new Map();documentos.forEach((doc,index)=>{const key=doc.inicio+'|'+doc.fim;if(!grupos.has(key))grupos.set(key,[]);grupos.get(key).push({doc,index});});
 if(grupos.size<=1)return consolidarPeriodoPix(documentos,participantes,nucleos,vinculos,excluidos);
 if(documentos.some(d=>d.inicio!==d.fim))throw Error('Documentos com datas diferentes devem representar uma única data cada.');
 if(new Set(documentos.map(d=>d.inicio.slice(0,7))).size>1)throw Error('Importe dias da mesma competência e semana da campanha.');
 const resultado={linhas:[],pendencias:[],ignorados:[],periodo:null,datas:[]};
 for(const grupo of [...grupos.values()].sort((a,b)=>a[0].doc.inicio.localeCompare(b[0].doc.inicio))){
  const links={};grupo.forEach(({index},di)=>{for(const [key,value]of Object.entries(vinculos))if(key.startsWith(index+':'))links[di+key.slice(key.indexOf(':'))]=value;});
  const r=consolidarPeriodoPix(grupo.map(g=>g.doc),participantes,nucleos,links,excluidos);
  const corrigir=l=>({...l,...(l.key?{key:grupo[Number(l.key.split(':')[0])].index+':'+l.key.split(':')[1]}:{})});
  resultado.linhas.push(...r.linhas.map(corrigir));resultado.pendencias.push(...r.pendencias.map(corrigir));resultado.ignorados.push(...r.ignorados.map(corrigir));resultado.datas.push(r.periodo.inicio);
 }
 resultado.periodo={inicio:resultado.datas[0],fim:resultado.datas[resultado.datas.length-1]};return resultado;
}
