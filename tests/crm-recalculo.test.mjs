import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../crm-module.js',import.meta.url),'utf8');
const inicio=source.indexOf('function recalcular() {');
const fim=source.indexOf('/* -------------------------------------------------------------------',inicio);
const recalculo=source.slice(inicio,fim);
test('recalcula todos os participantes sem passar o índice como histórico',()=>{
 const participantes=Array.from({length:15},(_,i)=>({id:i,ativo:i!==7}));
 const dados={calculados:[]};let sincronizacoes=0;
 const recalcular=new Function('estado','dadosCompetencia','calcularParticipante','sincronizarLancamentosManuais',recalculo+';return recalcular;')(
 {participantes},()=>dados,(p,historico)=>{assert.equal(historico,undefined,'índice do array não é um conjunto de dados históricos');return {id:p.id,total:100};},()=>sincronizacoes++);
 recalcular();assert.equal(sincronizacoes,1);assert.equal(dados.calculados.length,14);assert.deepEqual(dados.calculados.map(r=>r.id),participantes.filter(p=>p.ativo).map(p=>p.id));
 assert.equal(dados.calculados.reduce((s,r)=>s+r.total,0),1400);
});
