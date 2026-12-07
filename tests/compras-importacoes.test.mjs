import test from 'node:test';import assert from 'node:assert/strict';
import {limitarPrevencao,planejarExclusaoImportacao} from '../compras-importacoes-core.js';
import {parcelaCasa} from '../compras-apuracao.js';
import {calcularPrevencaoCasa} from '../compras-prevencao-core.js';
test('prevenção: R$300 por colaborador, parcelas fixas para todas as casas e teto manual',()=>{
 for(const n of [1,2,3,7,22]){const parcelas=Array.from({length:n},(_,i)=>parcelaCasa(300,n,i));assert.equal(Math.round(parcelas.reduce((a,b)=>a+b,0)*100),30000);assert.equal(Math.round(parcelas.map(p=>calcularPrevencaoCasa(100,80,p).bonus).reduce((a,b)=>a+b,0)*100),30000);}
 assert.equal(parcelaCasa(300,2,0),150);assert.equal(parcelaCasa(300,3,0),100);assert.equal(calcularPrevencaoCasa(100,100,150).bonus,0);assert.equal(calcularPrevencaoCasa(null,80,150).bonus,0);
 assert.equal(limitarPrevencao(800),300);assert.equal(limitarPrevencao(-1),0);assert.equal(limitarPrevencao(Infinity),0);
});
const imp={id:'2026-11__obsolescencia',competencia:'2026-11',tipo:'obsolescencia',arquivo:'estoque.xlsx',registros:[{unidade:'A'}]};
test('exclusão retira só prevenção do arquivo/mês/casa, preserva outros indicadores no mesmo registro',()=>{
 const records=[{id:'mix',competencia:'2026-11',unidade:'A',tipoImportacao:'consolidado',prevencaoValorAtual:80,prevencaoValorAnterior:100,prevencaoOrigem:'H/N',disponibilidadeA:98,carroParadoPercentual:20},{id:'outro-mes',competencia:'2026-10',unidade:'A',prevencaoValorAtual:10},{id:'outra-casa',competencia:'2026-11',unidade:'B',prevencaoValorAtual:20}];
 const antes=structuredClone(records),p=planejarExclusaoImportacao(imp,records);assert.equal(p.alteracoes.length,1);assert.equal(p.alteracoes[0].restante.prevencaoValorAtual,undefined);assert.equal(p.alteracoes[0].restante.disponibilidadeA,98);assert.equal(p.alteracoes[0].restante.carroParadoPercentual,20);assert.deepEqual(records,antes);
});
test('exclusão remove registro exclusivo e respeita origem substituída e escopo OS',()=>{
 const p=planejarExclusaoImportacao(imp,[{id:'obs',competencia:'2026-11',unidade:'A',tipoImportacao:'obsolescencia',prevencaoValorAtual:20},{id:'novo',competencia:'2026-11',unidade:'A',arquivoOrigem:'novo.xlsx',prevencaoValorAtual:10}]);assert.equal(p.alteracoes.length,1);assert.equal(p.alteracoes[0].restante,null);
 const os={...imp,tipo:'os',escopoOs:'diesel',registros:[]};assert.equal(planejarExclusaoImportacao(os,[{id:'fiat',competencia:'2026-11',unidade:'FIAT',escopoOs:'fiat',controleOs:5}]).alteracoes.length,0);
});
test('consolidado remove suas métricas; identificação desconhecida impede remoção',()=>{
 const p=planejarExclusaoImportacao({...imp,tipo:'consolidado',registros:[{unidade:'A',disponibilidadeA:95,controleOs:5,prevencaoValorAtual:10}]},[{id:'a',competencia:'2026-11',unidade:'A',disponibilidadeA:95,controleOs:5,prevencaoValorAtual:10}]);assert.equal(p.alteracoes.length,1);assert.equal(p.alteracoes[0].restante,null);assert.throws(()=>planejarExclusaoImportacao({...imp,tipo:'desconhecido'},[]));assert.throws(()=>planejarExclusaoImportacao({...imp,id:''},[]));
});

test('consolidado de um único indicador não remove indicadores de outra origem',()=>{const p=planejarExclusaoImportacao({...imp,tipo:'consolidado',registros:[{unidade:'A',disponibilidadeA:95}]},[{id:'mix',competencia:'2026-11',unidade:'A',disponibilidadeA:95,prevencaoValorAtual:10}]);assert.equal(p.alteracoes[0].restante.prevencaoValorAtual,10);assert.equal(p.alteracoes[0].restante.disponibilidadeA,undefined);});
import fs from 'node:fs';import vm from 'node:vm';import {aplicarCarroParado} from '../compras-carro-parado.js';
test('ajuste manual oficial limita prevenção em 300 antes de recalcular total',()=>{const source=fs.readFileSync(new URL('../compras-module.js',import.meta.url),'utf8');for(const [valor,esperado] of [[9999,300],[-100,0],[Infinity,0],[150,150]]){const ctx={obterAjusteApuracao:()=>({bonusObsolescencia:valor}),aplicarCarroParado};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function aplicarAjusteApuracao('),source.indexOf('async function salvarAjusteApuracao(')),ctx);const r=ctx.aplicarAjusteApuracao({competencia:'2026-12',responsavelId:'p',bonusA:0,bonusB:0,bonusOs:0,bonusObsolescencia:0,bonusCobertura:0,carroParado:{penalidade:0}});assert.equal(r.bonusObsolescencia,esperado);assert.equal(r.bonusTotal,esperado);}});
