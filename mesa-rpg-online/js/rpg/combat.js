window.RPG = window.RPG || {};

/**
 * Regras de combate: ataque contra CA, dano, cura, PV temporários e a ligação entre
 * os PV da ficha e os PV do token no mapa.
 */
window.RPG.combat = (function () {
  function souMestre() {
    return !RPG.permissions || RPG.permissions.isGM();
  }

  function numero(valor, padrao = 0) {
    const n = Number(valor);
    return valor === '' || valor === null || valor === undefined || !Number.isFinite(n) ? padrao : n;
  }

  // "5", "+5", 5 e "-1" viram sempre "+5" / "-1"
  function normalizarBonus(bonus) {
    const n = parseInt(String(bonus ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-'), 10);
    return RPG.fmtMod(Number.isFinite(n) ? n : 0);
  }

  function caTotalDaFicha(s = RPG.state.sheet) {
    return numero(s && s.ca, 10) + (s && s.escudo ? 2 : 0);
  }

  // Dano consome primeiro os PV temporários; cura nunca passa do máximo
  function calcularPV(atual, delta) {
    const hpMax = Math.max(0, numero(atual.hpMax));
    let hp = Math.max(0, numero(atual.hp));
    let hpTemp = Math.max(0, numero(atual.hpTemp));
    if (delta < 0) {
      let dano = -delta;
      const absorvido = Math.min(hpTemp, dano);
      hpTemp -= absorvido;
      dano -= absorvido;
      hp = Math.max(0, hp - dano);
    } else {
      hp = hpMax > 0 ? Math.min(Math.max(hp, hpMax), hp + delta) : hp + delta;
    }
    return { hp, hpMax, hpTemp };
  }

  // ===== FICHA <-> TOKEN =====
  function obterTokenDaFicha() {
    const tokens = Object.values(RPG.state.tokens || {});
    const meuId = RPG.state.peerId;
    const ehPersonagem = (t) => !RPG.permissions || !RPG.permissions.ehMonstroOuNpc(t);
    const meu = tokens.find((t) => meuId && t.ownerPeerId === meuId && ehPersonagem(t));
    if (meu || !souMestre()) return meu || null;
    // O Mestre só liga a própria ficha a tokens que não são de nenhum jogador
    return tokens.find((t) => t.sheetLinked && !t.ownerPeerId && ehPersonagem(t)) || null;
  }

  function redesenhar() {
    if (RPG.vtt) {
      RPG.vtt.sincronizarPainelToken();
      RPG.vtt.desenhar();
    }
    if (RPG.initiative && RPG.initiative.renderBarraVTT) RPG.initiative.renderBarraVTT();
  }

  function publicarToken(tok) {
    RPG.saveLocal();
    redesenhar();
    if (RPG.net) RPG.net.enviarParaTodos({ tipo: 'TOKEN_UPSERT', token: tok });
  }

  function sincronizarFichaParaToken() {
    const s = RPG.state.sheet;
    const tok = obterTokenDaFicha();
    if (!s || !tok) return false;
    tok.hpMax = Math.max(1, numero(s.pvMax, 1));
    tok.hp = Math.max(0, numero(s.pvAtual));
    tok.hpTemp = Math.max(0, numero(s.pvTemp));
    tok.ca = caTotalDaFicha(s);
    tok.sheetLinked = true;
    publicarToken(tok);
    return true;
  }

  // Quando o Mestre causa dano ou cura no meu token, a ficha acompanha
  function sincronizarTokenParaFicha(tok = obterTokenDaFicha()) {
    const s = RPG.state.sheet;
    const meu = obterTokenDaFicha();
    if (!s || !tok || !meu || meu.id !== tok.id || !tok.sheetLinked) return false;
    const hp = Math.min(Math.max(0, numero(tok.hp)), Math.max(1, numero(s.pvMax, 1)));
    const temp = Math.max(0, numero(tok.hpTemp));
    if (hp === numero(s.pvAtual) && temp === numero(s.pvTemp)) return false;
    if (numero(s.pvAtual) <= 0 && hp > 0) limparTestesDeMorte(s);
    s.pvAtual = hp;
    s.pvTemp = temp;
    RPG.saveLocal();
    // Atualiza só os campos de PV: redesenhar a ficha inteira apagaria o que estiver sendo digitado
    [['sh-pv', hp], ['sh-pvtemp', temp]].forEach(([id, v]) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = v;
    });
    return true;
  }

  function limparTestesDeMorte(s) {
    s.morteSucessos = [false, false, false];
    s.morteFalhas = [false, false, false];
  }

  function anunciar(texto, autor = '❤️ PV') {
    const pacote = { tipo: 'chat', autor, texto };
    RPG.mostrarNoChat(pacote);
    if (RPG.net) RPG.net.enviarParaTodos(pacote);
  }

  function avisarConcentracao(tok, dano) {
    const conds = RPG.conditions && RPG.conditions.obterDoToken ? RPG.conditions.obterDoToken(tok) : (tok.conditions || []);
    if (dano > 0 && conds.includes('concentrando')) {
      const cd = Math.min(30, Math.max(10, Math.floor(dano / 2)));
      anunciar(`${tok.nome} sofreu dano enquanto se concentrava: salvaguarda de CON, CD ${cd}.`, '🧠 Concentração');
    }
  }

  // delta negativo = dano, positivo = cura
  function alterarPV(tokenId, delta) {
    const tok = (RPG.state.tokens || {})[tokenId];
    const d = Math.trunc(numero(delta));
    if (!tok || !d) return null;
    if (RPG.permissions && !RPG.permissions.podeControlarToken(tok, RPG.state.peerId)) return null;
    const antes = numero(tok.hp);
    Object.assign(tok, calcularPV(tok, d));
    publicarToken(tok);
    sincronizarTokenParaFicha(tok);
    if (d < 0) {
      avisarConcentracao(tok, -d);
      if (antes > 0 && tok.hp <= 0) anunciar(`${tok.nome} caiu a 0 PV!`, '💀 Combate');
    }
    return tok;
  }

  // Dano/cura digitados na própria ficha
  function alterarPVFicha(delta) {
    const s = RPG.state.sheet;
    const d = Math.trunc(numero(delta));
    if (!s || !d) return false;
    const r = calcularPV({ hp: s.pvAtual, hpMax: s.pvMax, hpTemp: s.pvTemp }, d);
    if (numero(s.pvAtual) <= 0 && r.hp > 0) limparTestesDeMorte(s);
    s.pvAtual = r.hp;
    s.pvTemp = r.hpTemp;
    RPG.saveLocal();
    sincronizarFichaParaToken();
    const tok = obterTokenDaFicha();
    if (tok && d < 0) avisarConcentracao(tok, -d);
    return true;
  }

  // ===== ATAQUE COMPLETO: rola contra a CA, dobra os dados no crítico e aplica o dano =====
  async function resolverAtaque({ ator, autorChat, alvoId = '', alvoNome = '', descricao = '', rotulo = 'Ataque', formulaAtaque = '', formulaDano = '', tipoDano = '', prefixo = '' }) {
    const rolar = RPG.rolarExpressaoCom3D || RPG.rolarExpressao;
    const alvo = alvoId ? (RPG.state.tokens || {})[alvoId] : null;
    const nomeAlvo = (alvo && alvo.nome) || alvoNome;
    const ataque = formulaAtaque ? await rolar(formulaAtaque, { segredo: false }) : null;

    const ca = alvo ? numero(alvo.ca) : 0;
    const critico = !!ataque && ataque.critTipo === 'crit';
    let acertou = null; // null = quem decide é o Mestre (sem CA, ou magia com salvaguarda)
    if (ataque) {
      if (critico) acertou = true;
      else if (ataque.critTipo === 'fail') acertou = false;
      else if (ca > 0) acertou = ataque.total >= ca;
    }

    let texto = prefixo || `${ator}${nomeAlvo ? ' → ' + nomeAlvo : ''}: ${descricao || rotulo}`;
    if (ataque) texto += ` • Ataque: ${ataque.texto}`;
    if (critico) texto += ' • 🎯 CRÍTICO!';
    else if (acertou === true) texto += ' • ✅ Acertou!';
    else if (acertou === false) texto += ' • ❌ Errou.';

    let dano = null;
    if (formulaDano && acertou !== false) {
      const f = critico ? RPG.formulaCritica(formulaDano) : formulaDano;
      dano = ataque ? RPG.rolarExpressao(f) : await rolar(f, { segredo: false });
      if (dano) texto += ` • 💥 Dano: ${dano.texto}${tipoDano ? ' ' + tipoDano : ''}`;
    }

    const principal = ataque || dano;
    const pacote = { tipo: principal ? 'dado' : 'chat', autor: autorChat || ator, texto };
    if (principal) pacote.rollData = RPG.montarRollData(principal, ator, rotulo, false);
    RPG.mostrarNoChat(pacote);
    if (principal && RPG.dice3d) {
      if (principal.origem === '3d') RPG.dice3d.exibirResultadoAposFisica(pacote.rollData, principal.diceSeq);
      else RPG.dice3d.mostrarResultadoRemoto(pacote.rollData);
    }
    if (RPG.net) RPG.net.enviarParaTodos(pacote);

    // Só o Mestre altera os PV do alvo, e só quando o acerto é certo
    const aplicado = !!(alvo && dano && acertou === true && souMestre());
    if (aplicado) alterarPV(alvo.id, -Math.max(0, dano.total));
    return { ataque, dano, acertou, critico, aplicado };
  }

  return {
    normalizarBonus,
    caTotalDaFicha,
    calcularPV,
    obterTokenDaFicha,
    sincronizarFichaParaToken,
    sincronizarTokenParaFicha,
    limparTestesDeMorte,
    alterarPV,
    alterarPVFicha,
    resolverAtaque
  };
})();
