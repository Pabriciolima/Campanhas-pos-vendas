// Separa a apresentação do bônus já apurado. Não recalcula política nem total.
const normalizar=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
export function separarBonusTicketMargem(resultado={}){
 const base=resultado.auditoriaDados||resultado;
 const valor=Number(resultado.bonusFaixa??resultado.bonusTicket??base.bonusFaixa??0);
 if(!Number.isFinite(valor)||valor<0)throw Error('Bônus de ticket/margem inválido para exportação.');
 const metrica=normalizar(resultado.politica?.metrica||base.politica?.metrica||resultado.metrica);
 let tipoBonusFaixa=metrica==='MARGEM'?'margem':metrica==='TICKET'||metrica==='TICKET MEDIO'?'ticket':null;
 if(!tipoBonusFaixa){
  const cargo=normalizar(resultado.cargo||base.cargo);
  if(['CONSULTOR PECAS BALCAO','CONSULTOR DE PECAS BALCAO','CONSULTOR DE PECAS','SUPERVISOR PECAS','SUPERVISOR DE PECAS'].includes(cargo))tipoBonusFaixa='margem';
  else if(['CONSULTOR TECNICO','SUPERVISOR DE ASSISTENCIA','SUPERVISOR POS-VENDAS','COORDENADOR','GERENTE','ORCAMENTISTA / FACILITADOR DE NEGOCIOS'].includes(cargo))tipoBonusFaixa='ticket';
 }
 if(!tipoBonusFaixa&&valor>0)throw Error('Não foi possível identificar a modalidade do bônus. Confira o cargo e a política do colaborador.');
 return {tipoBonusFaixa,bonusTicketMedio:tipoBonusFaixa==='ticket'?valor:0,bonusMargem:tipoBonusFaixa==='margem'?valor:0};
}
export const COLUNAS_BONUS_PIX_PDF=Object.freeze({
 0:{cellWidth:15},1:{cellWidth:9},2:{cellWidth:18},3:{cellWidth:32},4:{cellWidth:30},5:{cellWidth:57},
 6:{cellWidth:18,halign:'right'},7:{cellWidth:18,halign:'right'},8:{cellWidth:18,halign:'right'},
 9:{cellWidth:14,halign:'right'},10:{cellWidth:14,halign:'right'},11:{cellWidth:16,halign:'right'},12:{cellWidth:18}
});
