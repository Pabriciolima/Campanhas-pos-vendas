import {normalizar,cargoTipo,ativoImportacaoPix,candidatosNomeImportacaoPix} from './pix-importacao-core.js?v=20261210-filial-segura';
// Altera somente o cadastro selecionado, preservando os demais campos e todo o histórico financeiro.
export function criarPreferenciasImportacaoPix(cliente,{agora=()=>new Date().toISOString(),filiais=[]}={}){
 async function alterar(esperado,aplicar){
  if(!esperado?.id||!esperado.filial)throw Error('Selecione o cadastro e a filial antes de continuar.');
  const {data:row,error}=await cliente.from('pix_funcionarios').select('id,dados,ativo,updated_at').eq('id',esperado.id).single();
  if(error)throw error;if(!row)throw Error('Cadastro não encontrado. Atualize a base.');
  const p={...row.dados,id:row.id,ativo:row.ativo!==false&&row.dados?.ativo!==false&&row.dados?.ativo!=='false'};
  if(normalizar(p.filial)!==normalizar(esperado.filial)||normalizar(p.nome)!==normalizar(esperado.nome)||normalizar(p.cargo)!==normalizar(esperado.cargo))throw Error('O cadastro mudou. Atualize e confira a filial antes de continuar.');
  const dados=aplicar(p),updated_at=agora();delete dados.id;
  let q=cliente.from('pix_funcionarios').update({dados,ativo:ativoImportacaoPix(dados),updated_at}).eq('id',row.id);
  q=row.updated_at?q.eq('updated_at',row.updated_at):q.is('updated_at',null);
  const {data,error:err}=await q.select('id,dados,ativo,updated_at').maybeSingle();
  if(err)throw err;if(!data)throw Error('Outro usuário alterou este cadastro. Atualize a base e tente novamente.');
  return {...data.dados,id:data.id,ativo:data.ativo!==false};
 }
 return {
  async desvincular(p,{nome,tipo}){return alterar(p,atual=>({...atual,aliasesImportacaoPix:(atual.aliasesImportacaoPix||[]).filter(a=>!(normalizar(a.nome)===normalizar(nome)&&a.tipo===tipo)),atualizadoEm:agora()}));},
  async vincular(p,{nome,tipo,filial}){
   if(tipo!=='nps'&&(!filial||normalizar(filial)!==normalizar(p.filial)))throw Error('Vínculo entre filiais diferentes não permitido.');
   const alias=String(nome||'').trim();if(normalizar(alias).length<3||alias.length>240||!['tecnico','balcao','nps'].includes(tipo))throw Error('Nome ou setor inválido para vínculo.');
   return alterar(p,atual=>{
    if(!ativoImportacaoPix(atual))throw Error('Este colaborador está inativo. Reative-o na Base de participantes para vincular.');
    const aliases=Array.isArray(atual.aliasesImportacaoPix)?atual.aliasesImportacaoPix:[];
    const novos=aliases.filter(a=>!(normalizar(a.nome)===normalizar(alias)&&a.tipo===tipo&&normalizar(a.filial)===normalizar(atual.filial)));
    novos.push({nome:alias,tipo,filial:atual.filial,vinculadoEm:agora(),somenteIdentidade:tipo!=='nps'&&cargoTipo(atual.cargo)!==tipo,cargoConfirmado:atual.cargo});
    return {...atual,aliasesImportacaoPix:novos,atualizadoEm:agora()};
   });
  },
  async reativar(p){return alterar(p,atual=>({...atual,ativo:true,atualizadoEm:agora(),reativacaoImportacaoPix:{em:agora(),filial:atual.filial}}));},
  async inativar(p,alias){return alterar(p,atual=>{
   const dados={...atual,ativo:false,atualizadoEm:agora(),inativacaoImportacaoPix:{em:agora(),filial:atual.filial}};
   if(alias){const nome=String(alias.nome||'').trim();if(normalizar(nome).length<3||nome.length>240||!['tecnico','balcao'].includes(alias.tipo)||cargoTipo(atual.cargo)!==alias.tipo)throw Error('Nome ou setor inválido para inativação.');const anteriores=Array.isArray(atual.aliasesImportacaoPix)?atual.aliasesImportacaoPix:[];dados.aliasesImportacaoPix=[...anteriores.filter(a=>!(normalizar(a.nome)===normalizar(nome)&&a.tipo===alias.tipo&&normalizar(a.filial)===normalizar(atual.filial))),{nome,tipo:alias.tipo,filial:atual.filial,vinculadoEm:agora()}];}
   return dados;
  });},
  async excluirNome({nome,tipo,filial}){
   nome=String(nome||'').trim();const unidade=filiais.find(f=>normalizar(f.unidade)===normalizar(filial));
   if(normalizar(nome).length<3||nome.length>240||!['tecnico','balcao'].includes(tipo)||!unidade)throw Error('Confirme o nome, o setor e uma filial válida.');
   const rows=[];for(let offset=0;;offset+=500){const {data,error}=await cliente.from('pix_funcionarios').select('id,dados,ativo,updated_at').order('id').range(offset,offset+499);if(error)throw error;rows.push(...data);if(data.length<500)break;}
   const ps=rows.map(r=>({...r.dados,id:r.id,ativo:r.ativo!==false&&r.dados?.ativo!==false&&r.dados?.ativo!=='false'})).filter(p=>normalizar(p.filial)===normalizar(unidade.unidade));
   const candidatos=candidatosNomeImportacaoPix({nome,tipo},ps).candidatos;
   if(candidatos.length>1)throw Error('Há mais de um cadastro correspondente nesta filial. Confira a Base de participantes antes de inativar.');
   if(candidatos.length){const p=candidatos[0];if(!ativoImportacaoPix(p))return p;return alterar(p,atual=>({...atual,ativo:false,atualizadoEm:agora(),inativacaoImportacaoPix:{em:agora(),filial:atual.filial},aliasesImportacaoPix:[...(atual.aliasesImportacaoPix||[]),{nome,tipo,filial:atual.filial,vinculadoEm:agora()}]}));}
   // Nome ainda sem cadastro: mantém uma entrada inativa na própria base, sem criar apuração.
   const chave=[normalizar(unidade.unidade),tipo,normalizar(nome)].join('|'),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(chave)),id='pix_inativo_'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
   const dados={nome,cargo:tipo==='balcao'?'Consultor Peças Balcão':'Consultor Técnico',filial:unidade.unidade,dn:unidade.dn,ativo:false,campanha:'PIX_DO_PRESIDENTE',criadoEm:agora(),atualizadoEm:agora(),inativacaoImportacaoPix:{em:agora(),filial:unidade.unidade,origem:'nome-sem-vinculo'},aliasesImportacaoPix:[{nome,tipo,filial:unidade.unidade,vinculadoEm:agora()}]};
   const {data,error}=await cliente.from('pix_funcionarios').insert({id,dados,ativo:false,updated_at:agora()}).select('id,dados,ativo').single();
   if(error){if(error.code==='23505')throw Error('Este nome acabou de ser cadastrado. Atualize a base e confirme a situação antes de continuar.');throw error;}
   return {...data.dados,id:data.id,ativo:false};
  }
 };
}

