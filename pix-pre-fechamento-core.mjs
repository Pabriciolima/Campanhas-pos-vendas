const filialChave = valor => String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/[^A-Z0-9]/g, "");
const semanaValida = valor => Number(String(valor ?? "").trim().replace(/^S(?:EMANA\s*)?/i, ""));
const ordem = (a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true });

/** Checklist informativo. As regras financeiras continuam no módulo de apuração. */
export function montarPreFechamentoPix({
  competencia, semana, historico = false, participantes = [], lancamentos = [],
  pendenciasLancamento = () => [], npsGeral = () => "NAO_APLICAVEL",
  exigeNpsGeral = () => false, nucleo = () => null
}) {
  const s = semanaValida(semana);
  const filiais = new Map(), esperado = new Map(), encontrados = new Map();
  const registros = lancamentos.filter(l => l.competencia === competencia);
  const base = new Map(participantes.map(p => [String(p.id), p]));
  function filial(nome) {
    const chave = filialChave(nome);
    if (!chave) return null;
    if (!filiais.has(chave)) filiais.set(chave, { chave, nome, previstos: 0, comLancamento: 0, itens: [], exigeNps: false });
    return filiais.get(chave);
  }
  function identidade(p) {
    const grupo = nucleo(p);
    return grupo ? "nucleo:" + grupo.nome : filialChave(p.filial) + ":" + (p.funcionarioId || p.id);
  }

  // Não projetar o cadastro atual no passado. No histórico, use quem consta na própria competência.
  const referencia = historico ? registros.filter(l => l.funcionarioId) : participantes;
  for (const pessoa of referencia) {
    const p = { ...pessoa, funcionarioId: pessoa.funcionarioId || pessoa.id, competencia, semana: s };
    const unidade = filial(p.filial);
    if (!unidade || !p.funcionarioId) continue;
    const chave = identidade(p);
    if (!esperado.has(chave + "|" + unidade.chave)) esperado.set(chave + "|" + unidade.chave, { p, unidade, chave });
    unidade.exigeNps ||= exigeNpsGeral(p);
  }

  const vistos = new Set();
  for (const item of registros.filter(l => semanaValida(l.semana) === s).sort((a,b) =>
    ordem(a.criadoEm || a.id, b.criadoEm || b.id) || ordem(a.id,b.id))) {
    if (!item.id || vistos.has(item.id)) continue;
    vistos.add(item.id);
    const cadastro = base.get(String(item.funcionarioId));
    const l = { ...item, nome: item.nome || cadastro?.nome, cargo: item.cargo || cadastro?.cargo, semana: s };
    const unidade = filial(l.filial);
    if (!unidade) continue;
    const chave = l.funcionarioId ? identidade(l) : "lancamento:" + l.id;
    const anteriores = encontrados.get(chave) || [];
    const isNucleo = chave.startsWith("nucleo:");
    if (isNucleo && anteriores.length) continue; // a apuração usa um original consolidado
    anteriores.push(l);
    encontrados.set(chave, anteriores);
    unidade.exigeNps ||= exigeNpsGeral(l);
    for (const texto of new Set(pendenciasLancamento(l))) {
      unidade.itens.push({ tipo: "indicador", texto, pessoa: l.nome, id: l.id, filial: unidade.nome });
    }
    if (anteriores.length === 2) {
      unidade.itens.push({ tipo: "verificar", texto: "Mais de um lançamento para o mesmo participante na semana", pessoa: l.nome, filial: unidade.nome });
    }
  }
  for (const { p, unidade, chave } of esperado.values()) {
    unidade.previstos++;
    if (encontrados.has(chave)) unidade.comLancamento++;
    else unidade.itens.push({ tipo: "ausente", texto: "Lançamento não localizado", pessoa: p.nome, filial: unidade.nome });
  }
  const linhas = [...filiais.values()].map(unidade => {
    const temRegistro = [...encontrados.values()].some(grupo => grupo.some(l => filialChave(l.filial) === unidade.chave));
    const nps = unidade.exigeNps ? npsGeral(unidade.nome, competencia) : "NAO_APLICAVEL";
    if (nps === "PENDENTE") unidade.itens.push({ tipo: "nps", texto: "NPS geral da filial não informado por completo", filial: unidade.nome });
    if (nps === "ERRO" || nps === "CARREGANDO") unidade.itens.push({ tipo: "verificar", texto: "Não foi possível confirmar o NPS geral da filial", filial: unidade.nome });
    const status = unidade.itens.some(x => x.tipo !== "verificar") ? "pendente"
      : unidade.itens.length || (!unidade.previstos && !temRegistro) || historico ? "revisar" : "pronta";
    return { ...unidade, nps, status, temRegistro };
  });
  const peso = { pendente: 0, revisar: 1, pronta: 2 };
  return linhas.sort((a,b) => peso[a.status] - peso[b.status] || ordem(a.nome,b.nome));
}
