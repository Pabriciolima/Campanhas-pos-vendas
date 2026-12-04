import { montarPreFechamentoPix } from "./pix-pre-fechamento-core.mjs?v=20261204-01";

const selo = {
  pronta: ["Sem pendências", "✓"],
  pendente: ["Com pendências", "!"],
  revisar: ["Requer conferência", "·"]
};
const npsTextos = {
  ATINGIDO: "NPS informado · meta atingida",
  NAO_ATINGIDO: "NPS informado · abaixo da meta",
  PENDENTE: "NPS geral pendente",
  ERRO: "NPS não conferido",
  CARREGANDO: "NPS não conferido"
};

export function instalarPreFechamentoPix({
  obterCompetencia, obterSemanaInicial, lerDados, regras, abrirLancamentos, abrirNps
}) {
  const gatilho = document.querySelector("#btnPixPreFechamento");
  const dialogo = document.querySelector("#pixPreFechamento");
  if (!gatilho || !dialogo || gatilho.dataset.iniciado) return;
  gatilho.dataset.iniciado = "true";
  const $ = seletor => dialogo.querySelector(seletor);
  const semana = $("[data-pf-semana]"), status = $("[data-pf-status]"), filial = $("[data-pf-filial]");
  const orientacao = $("[data-pf-orientacao]"), resumo = $("[data-pf-resumo]"), lista = $("[data-pf-lista]");
  const mensagem = $("[data-pf-mensagem]"), atualizar = $("[data-pf-atualizar]");
  let competencia, dados, pedido = 0;
  const abertas = new Set();
  function elemento(tag, texto, classe) {
    const el = document.createElement(tag);
    if (texto != null) el.textContent = texto;
    if (classe) el.className = classe;
    return el;
  }
  function botao(titulo, acao) {
    const b = elemento("button", titulo, "pix-pf-atalho");
    b.type = "button";
    b.addEventListener("click", acao);
    return b;
  }
  function opcoesFilial(linhas) {
    const anterior = filial.value;
    filial.replaceChildren(new Option("Todas as filiais", ""));
    const ordem = [...linhas].sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR"));
    ordem.forEach(l => filial.add(new Option(l.nome, l.chave)));
    if (ordem.some(l => l.chave === anterior)) filial.value = anterior;
  }
  function renderizar({ atualizarFiliais = false } = {}) {
    if (!dados) return;
    const linhas = montarPreFechamentoPix({
      ...dados, ...regras, competencia, semana: Number(semana.value)
    });
    if (atualizarFiliais) opcoesFilial(linhas);
    const visiveis = linhas.filter(l => (!filial.value || l.chave === filial.value) && (!status.value || l.status === status.value));
    const contagens = {
      total: linhas.length,
      pronta: linhas.filter(l => l.status === "pronta").length,
      pendente: linhas.filter(l => l.status === "pendente").length,
      revisar: linhas.filter(l => l.status === "revisar").length
    };
    resumo.replaceChildren();
    for (const [k,titulo] of Object.entries({total:"Filiais na consulta", pronta:"Sem pendências", pendente:"Com pendências", revisar:"Requer conferência"})) {
      const card = elemento("div", null, "pix-pf-metrica");
      card.dataset.metrica = k;
      card.append(elemento("span", titulo), elemento("strong", contagens[k]));
      resumo.append(card);
    }
    lista.replaceChildren();
    if (!visiveis.length) {
      mensagem.textContent = linhas.length ? "Nenhuma filial corresponde aos filtros." : "Nenhum participante ou lançamento disponível para este recorte.";
      return;
    }
    mensagem.textContent = `${visiveis.length} filial(is) exibida(s).`;
    for (const linha of visiveis) {
      const card = elemento("article", null, "pix-pf-filial");
      card.dataset.status = linha.status;
      const cabecalho = elemento("header", null, "pix-pf-filial-topo");
      const titulo = elemento("div");
      titulo.append(elemento("h3", linha.nome), elemento("p", linha.previstos
        ? `${linha.comLancamento} de ${linha.previstos} com lançamento`
        : "Sem base de participantes neste recorte"));
      const badge = elemento("span", `${selo[linha.status][1]} ${selo[linha.status][0]}`, "pix-pf-selo");
      cabecalho.append(titulo, badge);
      card.append(cabecalho);
      if (npsTextos[linha.nps]) card.append(elemento("p", npsTextos[linha.nps], "pix-pf-nps-status"));
      if (linha.itens.length) {
        const detalhes = elemento("details", null, "pix-pf-detalhes");
        detalhes.open = abertas.has(linha.chave);
        detalhes.addEventListener("toggle", () => {
          if (detalhes.open) abertas.add(linha.chave);
          else abertas.delete(linha.chave);
        });
        detalhes.append(elemento("summary", `Ver pontos de conferência (${linha.itens.length})`));
        const itens = elemento("ul");
        for (const item of linha.itens) {
          const li = elemento("li");
          li.append(elemento("span", item.pessoa ? `${item.pessoa}: ${item.texto}` : item.texto));
          itens.append(li);
        }
        detalhes.append(itens);
        card.append(detalhes);
      }
      const acoes = elemento("footer", null, "pix-pf-acoes-filial");
      acoes.append(botao("Abrir lançamentos", () => {
        dialogo.close();
        abrirLancamentos(linha.nome, Number(semana.value));
      }));
      if (linha.nps === "PENDENTE") acoes.append(botao("Ver NPS geral", () => {
        dialogo.close();
        abrirNps(linha.nome, competencia);
      }));
      card.append(acoes);
      lista.append(card);
    }
  }

  async function consultar() {
    const token = ++pedido;
    dados = null;
    resumo.replaceChildren();
    lista.replaceChildren();
    orientacao.textContent = "";
    mensagem.textContent = "Consultando participantes, lançamentos e NPS…";
    atualizar.disabled = true;
    lista.setAttribute("aria-busy", "true");
    try {
      const retorno = await lerDados(competencia);
      if (token !== pedido) return;
      dados = retorno;
      orientacao.textContent = dados.historico
        ? "Competência histórica: a cobertura usa apenas participantes encontrados no próprio mês. Revise ausências antes de concluir."
        : "A cobertura usa o cadastro ativo. Ausência de lançamento é um ponto de conferência, não uma indicação de atraso.";
      renderizar({ atualizarFiliais: true });
    } catch {
      if (token === pedido) mensagem.textContent = "Não foi possível consultar o pré-fechamento. Use Atualizar para tentar de novo.";
    } finally {
      if (token === pedido) {
        atualizar.disabled = false;
        lista.setAttribute("aria-busy", "false");
      }
    }
  }

  gatilho.addEventListener("click", () => {
    if (dialogo.open) return;
    competencia = obterCompetencia();
    const [ano, mes] = competencia.split("-");
    $("[data-pf-competencia]").textContent = `Competência ${mes}/${ano}`;
    semana.value = String(obterSemanaInicial(competencia));
    status.value = "";
    filial.value = "";
    abertas.clear();
    dialogo.showModal();
    void consultar();
  });
  dialogo.addEventListener("close", () => { if (!dialogo.open) pedido++; });
  semana.addEventListener("change", () => renderizar({ atualizarFiliais: true }));
  filial.addEventListener("change", () => renderizar());
  status.addEventListener("change", () => renderizar());
  atualizar.addEventListener("click", () => void consultar());
}
