import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { montarPreFechamentoPix as montar } from '../pix-pre-fechamento-core.mjs';

const mes = '2026-12';
const pessoas = [
  {id:'a', nome:'Pessoa A', filial:'Ananindeua', cargo:'Consultor Técnico'},
  {id:'b', nome:'Pessoa B', filial:'Ananindeua', cargo:'Consultor Técnico'},
  {id:'c', nome:'Pessoa C', filial:'Macapá', cargo:'Balcão'}
];
const reg = (id, participante, semana=4, competencia=mes, extra={}) => ({
  ...participante, id, funcionarioId:participante.id, semana, competencia, ...extra
});
const preparar = (overrides={}) => montar({
  competencia:mes, semana:4, participantes:pessoas,
  exigeNpsGeral:l=>l.semana===4 && l.cargo==='Consultor Técnico',
  npsGeral:()=> 'NAO_ATINGIDO', pendenciasLancamento:l=>l.erros||[], ...overrides
});

test('distingue registro ausente, indicador faltante e resultado abaixo da meta',()=>{
  const linhas=preparar({lancamentos:[reg('one',pessoas[0],4,mes,{erros:['O.S. em aberto não informada']}),reg('three',pessoas[2])]});
  assert.equal(linhas[0].nome,'Ananindeua');
  assert.equal(linhas[0].status,'pendente');
  assert.deepEqual(linhas[0].itens.map(i=>i.tipo),['indicador','ausente']);
  assert.equal(linhas[0].nps,'NAO_ATINGIDO');
  assert.equal(linhas[1].status,'pronta');
  assert.equal(linhas[1].nps,'NAO_APLICAVEL');
});
test('NPS geral incompleto é listado uma vez e não vaza para semanas anteriores',()=>{
  const lancamentos = pessoas.flatMap((p,i)=>[reg('r'+i,p),reg('s'+i,p,3)]);
  const linhas = preparar({lancamentos,npsGeral:()=> 'PENDENTE'});
  assert.equal(linhas[0].itens.filter(i=>i.tipo==='nps').length,1);
  const s3 = preparar({semana:3,lancamentos,npsGeral:()=> 'PENDENTE'});
  assert(s3.every(l=>l.nps==='NAO_APLICAVEL' && l.status==='pronta'));
});
test('erro de NPS gera conferência, sem confundir com um dado faltante',()=>{
  const linhas = preparar({lancamentos:pessoas.map((p,i)=>reg('a'+i,p)),npsGeral:()=> 'ERRO'});
  assert.equal(linhas.find(l=>l.nome==='Ananindeua').status,'revisar');
});
test('o cadastro atual não cria pendência histórica e a cobertura antiga fica explícita',()=>{
  const linhas = preparar({historico:true,lancamentos:[reg('r',pessoas[0]),reg('old',pessoas[2],3,'2026-11')]});
  assert.equal(linhas.length,1);
  assert.equal(linhas[0].status,'revisar');
  assert.deepEqual(linhas[0].itens,[]);
  assert.equal(linhas[0].previstos,1);
});
test('núcleo consolidado cobre as duas filiais sem listar duas vezes um erro do original',()=>{
  const participantes = [
    {id:'g1',nome:'Gerente Demo',filial:'Ananindeua',cargo:'Gerente'},
    {id:'g2',nome:'Gerente Demo',filial:'Macapá',cargo:'Gerente'}
  ];
  const linhas=preparar({
    participantes,
    lancamentos:[reg('b',participantes[1]),reg('a',participantes[0],4,mes,{erros:['Ticket médio não informado']})],
    nucleo:()=>({nome:'GERENTE DEMO'}), exigeNpsGeral:()=>false
  });
  assert.equal(linhas.filter(l=> l.comLancamento===1).length,2);
  assert.equal(linhas.flatMap(l=>l.itens).length,1);
  assert.equal(linhas[0].nome,'Ananindeua');
});
test('duplicata individual pede revisão sem duplicar a cobertura',()=>{
  const linhas=preparar({participantes:[pessoas[2]],lancamentos:[reg('a',pessoas[2]),reg('b',pessoas[2]),reg('b',pessoas[2])]});
  assert.equal(linhas[0].status,'revisar');
  assert.equal(linhas[0].comLancamento,1);
  assert.equal(linhas[0].itens.length,1);
});
test('filiais com grafias equivalentes são agrupadas',()=>{
  const p = {...pessoas[2],filial:'MACAPA'};
  const linhas = preparar({participantes:[pessoas[2]],lancamentos:[reg('xy',p)]});
  assert.equal(linhas.length,1);
  assert.equal(linhas[0].comLancamento,1);
});
test('integração faz apenas consultas e abre o filtro da tela existente',()=>{
  const s=readFileSync(new URL('../pix-presidente.js',import.meta.url),'utf8');
  const bloco=s.slice(s.indexOf('async function lerPaginasPreFechamentoPix'),s.indexOf('function configurarEventosPix'));
  assert.match(bloco,/pix_lancamentos.*\.select.*\.eq\("competencia", competencia\)/);
  assert.doesNotMatch(bloco,/\.(insert|update|upsert|delete|rpc)\(/);
  assert.match(bloco,/pendenciasCriticasPix/);
  assert.match(bloco,/pixFiltroSemanaLancamento/);
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/id="btnPixPreFechamento"/);
  assert.match(html,/id="pixPreFechamento"/);
});
