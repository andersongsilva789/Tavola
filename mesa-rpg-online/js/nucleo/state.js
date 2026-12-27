window.RPG = window.RPG || {};

window.RPG.DEFAULT_SHEET = {
  nome: 'Novo Aventureiro',
  origem: 'Forasteiro',
  especieId: 'humano',
  subraca: '',
  classeId: 'guerreiro',
  subclasse: '',
  nivel: 1,
  exp: 0,
  ca: 14,
  escudo: false,
  pvAtual: 12,
  pvMax: 12,
  pvTemp: 0,
  dadoVida: '1d10',
  morteSucessos: [false, false, false],
  morteFalhas: [false, false, false],
  velocidade: '9m',
  tamanho: 'Médio',
  atributos: { FOR: 15, DES: 14, CON: 14, INT: 10, SAB: 12, CAR: 8 },
  salvaguardas: { FOR: true, DES: false, CON: true, INT: false, SAB: false, CAR: false },
  pericias: {},
  armas: [
    { nome: 'Espada Longa', bonus: '+4', dano: '1d8+2', tipo: 'Cortante' }
  ],
  caracteristicas: 'Retomar o Fôlego, Estilo de Luta.',
  equipamentos: 'Mochila, 10 dias de ração, corda de 15m.',
  personalidade: '',
  avatarUrl: '',
  magiasConhecidas: [],
  spellSlots: {},
  slotsUsados: {}, // { [círculo]: espaços já gastos }
  dadosVidaUsados: 0,
  especializacoes: {}, // { [períciaId]: true } — dobra o bônus de proficiência
  level1Snapshot: null,
  levelHistory: [],
  pendingLevelUp: null,
  moedas: { pc: 0, pp: 0, pe: 0, po: 15, pl: 0 }
};

window.RPG.DEFAULT_AUDIO = {
  modo: 'none', // 'none' | 'youtube' | 'local'
  videoId: '',
  titulo: '',
  localId: '',
  playing: false,
  loop: true,
  position: 0,
  updatedAt: 0
};

window.RPG.DEFAULT_AUDIO_PREFS = {
  volume: 45,
  muted: false,
  playlist: []
};

window.RPG.state = {
  appMode: 'rpg', // Layout visível: 'rpg' (mesa) | 'discord' (grupo). Só muda a tela, nunca a conexão.
  sessao: 'mesa', // Sessão de rede: 'mesa' (sala RPG avulsa pelo ID) | 'grupo' (grupo com canais de voz e texto)
  modoRpgGrupo: false, // true quando o dono do grupo ativou o Modo RPG para todos
  activeGroupId: null,
  voiceChannelId: '',
  profile: null,
  souMestre: true,
  role: 'GM', // 'GM' | 'PLAYER'
  battleMode: false,
  requireJoinApproval: false,
  peerId: null,
  participantes: {},
  tokens: {
    tok_heroi: { id: 'tok_heroi', nome: 'Herói', x: 210, y: 210, cor: '#3b82f6', hp: 24, hpMax: 24, tipo: 'player', ownerPeerId: '', conditions: [] },
    tok_goblin: { id: 'tok_goblin', nome: 'Goblin', x: 390, y: 210, cor: '#ef4444', hp: 7, hpMax: 7, tipo: 'monster', ownerPeerId: '', conditions: [] }
  },
  tokenImages: {}, // Cache local { [imgHash]: dataUrlWebP } — nunca enviado dentro de VTT_SYNC
  pendingActions: [], // Fila de solicitações ACTION_REQUEST (usada no Host/Mestre)
  myPendingAction: null, // Solicitação pendente do jogador local no Modo Batalha
  pendingJoinRequests: [], // Fila de aprovação de entrada na sala (quando ativada pelo Mestre)
  playerLevels: {}, // Mapa { [peerId]: { nivel, nomePersonagem, classeId, pendingTarget } } para o painel do Mestre
  mapaDataUrl: null,
  mapaPresetId: null,
  gridTipo: 'quadrado', // 'quadrado' | 'hexagonal'
  fogEnabled: false,
  fogRevealed: [],
  templates: [],
  iniciativa: [],
  iniciativaRodada: 1,
  audio: JSON.parse(JSON.stringify(window.RPG.DEFAULT_AUDIO)),
  audioPrefs: JSON.parse(JSON.stringify(window.RPG.DEFAULT_AUDIO_PREFS)),
  sheet: JSON.parse(JSON.stringify(window.RPG.DEFAULT_SHEET)),
  customSpells: [],
  gmNotes: '',
  savedNpcs: [],
  monsterCache: [],
  monsterFavorites: []
};

// Verdadeiro quando a conexão atual é de um grupo (canais isolados), não importa qual tela está aberta
window.RPG.emGrupo = function () {
  return RPG.state.sessao === 'grupo';
};

window.RPG.esc = function (str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

// Primeira letra para avatares; nunca quebra com nome vazio ou só com espaços
window.RPG.inicial = function (nome) {
  return (Array.from(String(nome ?? '').trim())[0] || '?').toUpperCase();
};

window.RPG.mod = function (valor) {
  return Math.floor((Number(valor || 10) - 10) / 2);
};

window.RPG.fmtMod = function (n) {
  return n >= 0 ? `+${n}` : `${n}`;
};

window.RPG.profBonus = function (nivel) {
  return Math.ceil(Math.max(1, Number(nivel || 1)) / 4) + 1;
};

window.RPG.getNome = function () {
  const el = document.getElementById('nome');
  return (el && el.value.trim()) || 'Anônimo';
};

window.RPG.saveLocal = function () {
  try {
    localStorage.setItem('rpg_sheet_2024', JSON.stringify(RPG.state.sheet));
    localStorage.setItem('rpg_gm_notes', RPG.state.gmNotes || '');
    localStorage.setItem('rpg_saved_npcs', JSON.stringify(RPG.state.savedNpcs || []));
    localStorage.setItem('rpg_custom_spells', JSON.stringify(RPG.state.customSpells || []));
    localStorage.setItem('rpg_monster_cache', JSON.stringify((RPG.state.monsterCache || []).slice(0, 40)));
    localStorage.setItem('rpg_monster_favorites', JSON.stringify(RPG.state.monsterFavorites || []));
    localStorage.setItem('rpg_audio_prefs', JSON.stringify(RPG.state.audioPrefs || RPG.DEFAULT_AUDIO_PREFS));

    // Só quem é Mestre grava a mesa: o jogador recebe a mesa do Mestre e não pode apagar a dele próprio
    if (RPG.state.souMestre) RPG.salvarMesaLocal();
  } catch (e) {}
};

// Tokens, retratos, mapa, névoa, áreas e iniciativa da mesa do Mestre
window.RPG.salvarMesaLocal = function () {
  try {
    // Persiste tokens leves (sem Base64) e limpa imagens órfãs do cache local
    localStorage.setItem('rpg_tokens_vtt', JSON.stringify(RPG.state.tokens || {}));
    const imgsAtivas = {};
    Object.values(RPG.state.tokens || {}).forEach((t) => {
      const h = t && t.imgHash;
      if (h && RPG.state.tokenImages && RPG.state.tokenImages[h]) imgsAtivas[h] = RPG.state.tokenImages[h];
    });
    localStorage.setItem('rpg_mapa_preset', RPG.state.mapaPresetId || '');
    localStorage.setItem('rpg_mesa_estado', JSON.stringify({
      gridTipo: RPG.state.gridTipo,
      fogEnabled: !!RPG.state.fogEnabled,
      fogRevealed: RPG.state.fogRevealed || [],
      templates: RPG.state.templates || [],
      iniciativa: RPG.state.iniciativa || [],
      iniciativaRodada: RPG.state.iniciativaRodada || 1,
      battleMode: !!RPG.state.battleMode
    }));
    // Por último, por ser o maior: se faltar espaço, o resto da mesa já está salvo
    localStorage.setItem('rpg_token_images', JSON.stringify(imgsAtivas));
  } catch (e) {}
};

window.RPG.carregarMesaLocal = function () {
  try {
    const tk = localStorage.getItem('rpg_tokens_vtt');
    if (tk) {
      const parsedTk = JSON.parse(tk);
      // Um mapa sem tokens também é um estado válido (o Mestre pode ter apagado todos)
      if (parsedTk && typeof parsedTk === 'object') {
        Object.values(parsedTk).forEach((t) => {
          if (t && !Array.isArray(t.conditions)) t.conditions = [];
        });
        RPG.state.tokens = parsedTk;
      }
    }
    const ti = localStorage.getItem('rpg_token_images');
    if (ti) {
      const parsedTi = JSON.parse(ti);
      if (parsedTi && typeof parsedTi === 'object') {
        RPG.state.tokenImages = Object.assign({}, RPG.state.tokenImages, parsedTi);
      }
    }
    RPG.state.mapaPresetId = localStorage.getItem('rpg_mapa_preset') || null;
    const me = JSON.parse(localStorage.getItem('rpg_mesa_estado') || '{}') || {};
    RPG.state.gridTipo = me.gridTipo === 'hexagonal' ? 'hexagonal' : 'quadrado';
    RPG.state.fogEnabled = !!me.fogEnabled;
    RPG.state.fogRevealed = Array.isArray(me.fogRevealed) ? me.fogRevealed : [];
    RPG.state.templates = Array.isArray(me.templates) ? me.templates : [];
    RPG.state.iniciativa = Array.isArray(me.iniciativa) ? me.iniciativa : [];
    RPG.state.iniciativaRodada = Math.max(1, Number(me.iniciativaRodada) || 1);
    RPG.state.battleMode = !!me.battleMode;
  } catch (e) {}
};

window.RPG.mergeSheet = function (parcial) {
  const base = JSON.parse(JSON.stringify(RPG.DEFAULT_SHEET));
  if (!parcial || typeof parcial !== 'object') return base;
  const merged = Object.assign({}, base, parcial);
  merged.atributos = Object.assign({}, base.atributos, parcial.atributos || {});
  merged.salvaguardas = Object.assign({}, base.salvaguardas, parcial.salvaguardas || {});
  merged.pericias = Object.assign({}, base.pericias, parcial.pericias || {});
  merged.moedas = Object.assign({}, base.moedas, parcial.moedas || {});
  if (!Array.isArray(merged.armas)) merged.armas = base.armas;
  if (!Array.isArray(merged.magiasConhecidas)) merged.magiasConhecidas = [];
  if (!Array.isArray(merged.levelHistory)) merged.levelHistory = [];
  if (!merged.spellSlots || typeof merged.spellSlots !== 'object') merged.spellSlots = {};
  if (!merged.slotsUsados || typeof merged.slotsUsados !== 'object') merged.slotsUsados = {};
  if (!merged.especializacoes || typeof merged.especializacoes !== 'object') merged.especializacoes = {};
  if (!Array.isArray(merged.morteSucessos) || merged.morteSucessos.length !== 3) merged.morteSucessos = base.morteSucessos;
  if (!Array.isArray(merged.morteFalhas) || merged.morteFalhas.length !== 3) merged.morteFalhas = base.morteFalhas;
  return merged;
};

window.RPG.loadLocal = function () {
  try {
    const s = localStorage.getItem('rpg_sheet_2024');
    if (s) RPG.state.sheet = RPG.mergeSheet(JSON.parse(s));
    const n = localStorage.getItem('rpg_gm_notes');
    if (n !== null) RPG.state.gmNotes = n;
    const npcs = localStorage.getItem('rpg_saved_npcs');
    if (npcs) {
      const parsedNpcs = JSON.parse(npcs);
      if (Array.isArray(parsedNpcs)) RPG.state.savedNpcs = parsedNpcs;
    }
    const sp = localStorage.getItem('rpg_custom_spells');
    if (sp) RPG.state.customSpells = JSON.parse(sp);
    const mc = localStorage.getItem('rpg_monster_cache');
    if (mc) RPG.state.monsterCache = JSON.parse(mc);
    const mf = localStorage.getItem('rpg_monster_favorites');
    if (mf) RPG.state.monsterFavorites = JSON.parse(mf);
    const ap = localStorage.getItem('rpg_audio_prefs');
    if (ap) RPG.state.audioPrefs = Object.assign(JSON.parse(JSON.stringify(RPG.DEFAULT_AUDIO_PREFS)), JSON.parse(ap));
    RPG.carregarMesaLocal();
  } catch (e) {}
};

// Lê expressões completas: "d20", "2d20kh1+5", "1d8+1d6+3", "1d20+5 vantagem", "2d6-1".
// Cada parte vira { sinal, qtd, lados, keepTipo, keepQtd }; os números soltos somam em "mod".
window.RPG.parsearFormula = function (formula) {
  let txt = String(formula || '').toLowerCase().replace(/[−–]/g, '-');
  let atalho = '';
  txt = txt.replace(/\b(desvantagem|desv|dis)\b/g, () => { atalho = 'kl'; return ''; });
  txt = txt.replace(/\b(vantagem|vant|adv)\b/g, () => { atalho = 'kh'; return ''; });
  txt = txt.replace(/\s+/g, '');
  if (!txt || txt.length > 120) return null;
  if (!/^[+-]/.test(txt)) txt = '+' + txt;
  if (!/^(?:[+-](?:\d*d\d+(?:(?:kh|kl)\d*)?|\d+))+$/.test(txt)) return null;

  const partes = [];
  let mod = 0;
  let totalDados = 0;
  (txt.match(/[+-][^+-]+/g) || []).forEach((termo) => {
    const sinal = termo[0] === '-' ? -1 : 1;
    const m = termo.slice(1).match(/^(\d*)d(\d+)(?:(kh|kl)(\d*))?$/);
    if (!m) {
      mod += sinal * Math.min(100000, parseInt(termo.slice(1), 10));
      return;
    }
    let qtd = Math.min(50, Math.max(1, parseInt(m[1] || '1', 10)));
    const lados = Math.min(1000, Math.max(2, parseInt(m[2], 10)));
    let keepTipo = m[3] || '';
    let keepQtd = keepTipo ? Math.min(qtd, Math.max(1, parseInt(m[4] || '1', 10))) : qtd;
    if (atalho && !keepTipo && lados === 20 && qtd === 1) {
      qtd = 2;
      keepTipo = atalho;
      keepQtd = 1;
      atalho = '';
    }
    totalDados += qtd;
    partes.push({ sinal, qtd, lados, keepTipo, keepQtd });
  });
  if (!partes.length || totalDados > 100) return null;

  const dadosTxt = partes.map((p, i) => {
    const s = p.sinal < 0 ? '-' : i > 0 ? '+' : '';
    return `${s}${p.qtd}d${p.lados}${p.keepTipo ? p.keepTipo + p.keepQtd : ''}`;
  }).join('');
  const modTxt = mod > 0 ? `+${mod}` : mod < 0 ? `${mod}` : '';
  const p0 = partes[0];
  return {
    partes,
    qtd: p0.qtd,
    lados: p0.lados,
    keepTipo: p0.keepTipo,
    keepQtd: p0.keepQtd,
    totalDados,
    mod,
    formula: dadosTxt + modTxt
  };
};

window.RPG.montarResultadoRolagem = function (parsed, rollsBrutos, origem = 'math') {
  if (!parsed || !Array.isArray(rollsBrutos) || !rollsBrutos.length) return null;
  const rolls = rollsBrutos.map((v) => Math.round(Number(v)));
  const partes = parsed.partes || [{ sinal: 1, qtd: parsed.qtd, lados: parsed.lados, keepTipo: parsed.keepTipo, keepQtd: parsed.keepQtd }];

  let pos = 0;
  let soma = 0;
  let critTipo = '';
  const keptRolls = [];
  const textos = partes.map((p, i) => {
    const fatia = rolls.slice(pos, pos + p.qtd);
    pos += p.qtd;
    let mantidos = new Set(fatia.map((_, idx) => idx));
    const corta = (p.keepTipo === 'kh' || p.keepTipo === 'kl') && p.keepQtd < fatia.length;
    if (corta) {
      const ord = fatia.map((val, idx) => ({ val, idx }));
      ord.sort((a, b) => p.keepTipo === 'kh' ? (b.val - a.val) : (a.val - b.val));
      mantidos = new Set(ord.slice(0, p.keepQtd).map((o) => o.idx));
    }
    const kept = fatia.filter((_, idx) => mantidos.has(idx));
    keptRolls.push(...kept);
    soma += p.sinal * kept.reduce((a, b) => a + b, 0);
    if (!critTipo && p.lados === 20 && p.sinal > 0 && kept.length === 1) {
      critTipo = kept[0] === 20 ? 'crit' : kept[0] === 1 ? 'fail' : '';
    }
    const s = p.sinal < 0 ? ' - ' : i > 0 ? ' + ' : '';
    return s + '[' + fatia.map((v, idx) => (mantidos.has(idx) ? String(v) : `(${v})`)).join(', ') + ']';
  });

  const rollsTexto = textos.join('');
  const total = soma + parsed.mod;
  const modTxt = parsed.mod > 0 ? `+${parsed.mod}` : parsed.mod < 0 ? `${parsed.mod}` : '';
  const crit = critTipo === 'crit' ? ' 🎯 CRÍTICO!' : critTipo === 'fail' ? ' 💀 FALHA CRÍTICA!' : '';

  return {
    qtd: parsed.qtd,
    lados: parsed.lados,
    mod: parsed.mod,
    keepTipo: parsed.keepTipo,
    keepQtd: parsed.keepQtd,
    formula: parsed.formula,
    total,
    rolls,
    keptRolls,
    rollsTexto,
    critTipo,
    origem,
    texto: `${parsed.formula} → ${rollsTexto}${modTxt} = ${total}${crit}`
  };
};

// Dobra só os dados (não os modificadores), como manda a regra de acerto crítico
window.RPG.formulaCritica = function (formula) {
  const p = RPG.parsearFormula(formula);
  if (!p) return formula;
  const dados = p.partes.map((d, i) => `${d.sinal < 0 ? '-' : i > 0 ? '+' : ''}${Math.min(50, d.qtd * 2)}d${d.lados}`).join('');
  return dados + (p.mod > 0 ? `+${p.mod}` : p.mod < 0 ? `${p.mod}` : '');
};

// Extrai a primeira expressão de dados de um texto livre, ex.: "10 (2d6+3) cortante" → "2d6+3"
window.RPG.extrairFormula = function (texto) {
  const m = String(texto || '').toLowerCase().replace(/[−–]/g, '-').match(/\d*d\d+(?:\s*[+-]\s*(?:\d*d\d+|\d+))*/);
  return m ? m[0].replace(/\s+/g, '') : '';
};

window.RPG.dadoAleatorio = function (lados) {
  if (window.crypto && window.crypto.getRandomValues) {
    const limite = Math.floor(0x100000000 / lados) * lados;
    const buf = new Uint32Array(1);
    do { window.crypto.getRandomValues(buf); } while (buf[0] >= limite);
    return (buf[0] % lados) + 1;
  }
  return Math.floor(Math.random() * lados) + 1;
};

window.RPG.rolarExpressao = function (formula) {
  const parsed = RPG.parsearFormula(formula);
  if (!parsed) return null;
  const rolls = [];
  parsed.partes.forEach((p) => {
    for (let i = 0; i < p.qtd; i++) rolls.push(RPG.dadoAleatorio(p.lados));
  });
  return RPG.montarResultadoRolagem(parsed, rolls, 'math');
};

window.RPG.rolarExpressaoCom3D = async function (formula, opcoes = {}) {
  const parsed = RPG.parsearFormula(formula);
  if (!parsed) return null;

  // Se 3D estiver ON e disponível, rola a física PRIMEIRO e usa exatamente os valores das faces físicas.
  // Expressões com vários tipos de dado (ex.: 1d8+1d6) usam o sorteio direto.
  if (!opcoes.pularFisica3D && parsed.partes.length === 1 && RPG.dice3d && RPG.dice3d.rolarFisica3D && RPG.dice3d.isAtivo && RPG.dice3d.isAtivo()) {
    const fisica = await RPG.dice3d.rolarFisica3D(parsed, opcoes);
    if (fisica && Array.isArray(fisica.valores) && fisica.valores.length === parsed.qtd) {
      const res3d = RPG.montarResultadoRolagem(parsed, fisica.valores, '3d');
      if (res3d) {
        res3d.diceSeq = fisica.seq;
        return res3d;
      }
    }
  }

  return RPG.rolarExpressao(formula);
};

// Converte o resultado para o formato enviado aos outros participantes (chat + dados 3D)
window.RPG.montarRollData = function (res, autor, label = '', segredo = false) {
  return {
    autor,
    label: label || '',
    formula: res.formula,
    qtd: res.qtd,
    lados: res.lados,
    mod: res.mod,
    rolls: res.rolls,
    rollsTexto: res.rollsTexto,
    total: res.total,
    critTipo: res.critTipo || '',
    segredo: !!segredo
  };
};

window.RPG.logSistema = function (msg) {
  const chat = document.getElementById('chat');
  if (!chat) return;
  const div = document.createElement('div');
  div.className = 'msg sistema';
  div.textContent = msg;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
};

window.RPG.mostrarNoChat = function (pacote) {
  const chat = document.getElementById('chat');
  if (!chat) return;
  const div = document.createElement('div');
  const cls = pacote.tipo === 'dado' ? ' dado' : pacote.tipo === 'dado_gm' ? ' segredo' : pacote.tipo === 'magia' ? ' magia' : '';
  div.className = 'msg' + cls;
  const span = document.createElement('span');
  span.className = 'autor';
  span.textContent = (pacote.tipo === 'dado_gm' ? '🔒 ' : '') + pacote.autor + ':';
  div.appendChild(span);
  div.appendChild(document.createTextNode(pacote.texto));
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
};

window.RPG.enviarRolagem = function (label, formula, segredo = false, opcoes = {}) {
  if (!RPG.parsearFormula(formula)) {
    if (label) RPG.logSistema(`🎲 Não consegui rolar "${label}": a fórmula "${formula || 'vazia'}" não é válida. Use algo como 1d8+3.`);
    return null;
  }

  return (async () => {
    const res = opcoes.pularFisica3D
      ? RPG.rolarExpressao(formula)
      : await RPG.rolarExpressaoCom3D(formula, { segredo });
    if (!res) return null;

    const autor = RPG.getNome();
    const rollData = {
      autor,
      label: label || '',
      formula: res.formula,
      qtd: res.qtd,
      lados: res.lados,
      mod: res.mod,
      rolls: res.rolls,
      rollsTexto: res.rollsTexto,
      total: res.total,
      critTipo: res.critTipo || '',
      segredo: !!segredo
    };
    const pacote = {
      tipo: segredo ? 'dado_gm' : 'dado',
      autor,
      texto: `${label ? label + ' — ' : ''}rolou ${res.texto}`,
      rollData
    };

    RPG.mostrarNoChat(pacote);
    if (RPG.dice3d) {
      if (res.origem === '3d') {
        RPG.dice3d.exibirResultadoAposFisica(rollData, res.diceSeq);
      } else {
        RPG.dice3d.mostrarResultadoRemoto(rollData);
      }
    }
    if (RPG.net) {
      if (segredo) RPG.net.enviarParaMestre(pacote);
      else RPG.net.enviarParaTodos(pacote);
    }
    return res;
  })();
};
