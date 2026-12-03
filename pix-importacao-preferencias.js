import {normalizar,cargoTipo,ativoImportacaoPix} from './pix-importacao-core.js?v=20261203-preferencias13';
// Altera somente o cadastro selecionado, preservando os demais campos e todo o histórico financeiro.
export function criarPreferenciasImportacaoPix(cliente,{agora=()=>new Date().toISOString()}={}){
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
  async vincular(p,{nome,tipo}){
   const alias=String(nome||'').trim();if(normalizar(alias).length<3||alias.length>240||!['tecnico','balcao','nps'].includes(tipo))throw Error('Nome ou setor inválido para vínculo.');
   return alterar(p,atual=>{
    if(!ativoImportacaoPix(atual))throw Error('Este colaborador está inativo. Reative-o na Base de participantes para vincular.');
    if(tipo!=='nps'&&cargoTipo(atual.cargo)!==tipo)throw Error('O cargo do cadastro não pertence ao setor do relatório.');
    const aliases=Array.isArray(atual.aliasesImportacaoPix)?atual.aliasesImportacaoPix:[];
    const novos=aliases.filter(a=>!(normalizar(a.nome)===normalizar(alias)&&a.tipo===tipo&&normalizar(a.filial)===normalizar(atual.filial)));
    novos.push({nome:alias,tipo,filial:atual.filial,vinculadoEm:agora()});
    return {...atual,aliasesImportacaoPix:novos,atualizadoEm:agora()};
   });
  },
  async inativar(p){return alterar(p,atual=>({...atual,ativo:false,atualizadoEm:agora(),inativacaoImportacaoPix:{em:agora(),filial:atual.filial}}));}
 };
}
