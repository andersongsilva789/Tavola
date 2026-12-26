// Testes das regras de jogo, sem navegador. Rodar com: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const base = new URL('../mesa-rpg-online/', import.meta.url);

function carregar() {
  const guardado = new Map();
  const ctx = {
    console, setTimeout, clearTimeout, crypto: globalThis.crypto,
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], activeElement: null }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['data/classes.js', 'data/races.js', 'js/nucleo/state.js', 'js/rpg/permissions.js', 'js/rpg/initiative.js', 'js/rpg/combat.js', 'js/rpg/levelup.js', 'js/rpg/sheet.js']) {
    vm.runInContext(fs.readFileSync(new URL(f, base), 'utf8'), ctx, { filename: f });
  }
  ctx.RPG.mostrarNoChat = () => {};
  ctx.RPG.logSistema = () => {};
  ctx.RPG.enviados = [];
  ctx.RPG.net = { enviarParaTodos: (p) => ctx.RPG.enviados.push(p) };
  return ctx.RPG;
}

const simples = (x) => JSON.parse(JSON.stringify(x));

test('rolador entende expressões mistas, vantagem e recusa texto inválido', () => {
  const R = carregar();
  assert.equal(R.parsearFormula('1d8+1d6+3').partes.length, 2);
  assert.equal(R.parsearFormula('1d8+1d6+3').mod, 3);
  assert.deepEqual([R.parsearFormula('1d20+5 vantagem').qtd, R.parsearFormula('1d20+5 vantagem').keepTipo], [2, 'kh']);
  assert.equal(R.parsearFormula('1d20+5 desvantagem').keepTipo, 'kl');
  for (const ruim of ['', 'abc', '1d', '5', 'd20+x', '101d6+100d6+100d6']) assert.equal(R.parsearFormula(ruim), null, ruim);
  for (let i = 0; i < 300; i++) {
    const t = R.rolarExpressao('2d6+1d4-1').total;
    assert.ok(t >= 2 && t <= 15);
  }
});

test('crítico dobra os dados e mantém o modificador', () => {
  const R = carregar();
  assert.equal(R.formulaCritica('1d8+3'), '2d8+3');
  assert.equal(R.formulaCritica('2d6+1d4-1'), '4d6+2d4-1');
  assert.equal(R.extrairFormula('10 (2d6 + 3) cortante'), '2d6+3');
});

test('dano gasta PV temporários primeiro e a cura respeita o máximo', () => {
  const { combat } = carregar();
  assert.deepEqual(simples(combat.calcularPV({ hp: 10, hpMax: 12, hpTemp: 4 }, -6)), { hp: 8, hpMax: 12, hpTemp: 0 });
  assert.deepEqual(simples(combat.calcularPV({ hp: 3, hpMax: 12, hpTemp: 0 }, -50)), { hp: 0, hpMax: 12, hpTemp: 0 });
  assert.equal(combat.calcularPV({ hp: 10, hpMax: 12 }, 50).hp, 12);
  assert.equal(combat.normalizarBonus(5), '+5');
  assert.equal(combat.normalizarBonus('-1'), '-1');
  assert.equal(combat.normalizarBonus(undefined), '+0');
});

test('ataque compara com a CA: acerto, erro, crítico, falha crítica e alvo sem CA', async () => {
  const R = carregar();
  const atacar = async (d20, ca) => {
    R.state.tokens.tok_goblin.hp = 7;
    R.state.tokens.tok_goblin.ca = ca;
    R.rolarExpressaoCom3D = async (f) => R.montarResultadoRolagem(R.parsearFormula(f), [d20]);
    return R.combat.resolverAtaque({ ator: 'Herói', alvoId: 'tok_goblin', formulaAtaque: '1d20+5', formulaDano: '1d4+1' });
  };
  let r = await atacar(10, 15);
  assert.equal(r.acertou, true);
  assert.equal(R.state.tokens.tok_goblin.hp, 7 - r.dano.total);
  r = await atacar(9, 15);
  assert.equal(r.acertou, false);
  assert.equal(R.state.tokens.tok_goblin.hp, 7);
  r = await atacar(20, 99);
  assert.ok(r.critico && r.acertou && r.dano.rolls.length === 2);
  assert.equal((await atacar(1, 2)).acertou, false);
  r = await atacar(15, 0);
  assert.equal(r.acertou, null);
  assert.equal(R.state.tokens.tok_goblin.hp, 7, 'sem CA o Mestre decide');
});

test('jogador não altera PV de monstro', () => {
  const R = carregar();
  R.state.souMestre = false;
  R.state.role = 'PLAYER';
  R.state.peerId = 'p1';
  assert.equal(R.combat.alterarPV('tok_goblin', -3), null);
  assert.equal(R.state.tokens.tok_goblin.hp, 7);
});

test('PV da ficha e do token andam juntos, inclusive em 0', () => {
  const R = carregar();
  Object.assign(R.state.tokens.tok_heroi, { sheetLinked: true });
  R.state.sheet.pvMax = 20; R.state.sheet.pvAtual = 0;
  R.combat.sincronizarFichaParaToken();
  assert.equal(R.state.tokens.tok_heroi.hp, 0);
  R.combat.alterarPV('tok_heroi', 5);
  assert.equal(R.state.sheet.pvAtual, 5);
});

test('espaços de magia: gasta o menor livre, bloqueia sem espaço e volta no descanso', () => {
  const R = carregar();
  const s = R.state.sheet;
  s.classeId = 'mago'; s.nivel = 3;
  for (let i = 0; i < 4; i++) assert.equal(R.sheet.gastarEspaco(1).circulo, 1);
  assert.equal(R.sheet.gastarEspaco(1).circulo, 2, 'usa espaço maior');
  assert.equal(R.sheet.gastarEspaco(2).ok, true);
  assert.equal(R.sheet.gastarEspaco(2).ok, false);
  assert.equal(R.sheet.gastarEspaco(0).ok, true, 'truque não gasta');
  R.sheet.descansoCurto();
  assert.equal(R.sheet.gastarEspaco(1).ok, false);
  R.sheet.descansoLongo();
  assert.equal(R.sheet.gastarEspaco(2).circulo, 2);
  R.sheet.devolverEspaco('2');
  assert.equal(R.sheet.listarEspacos(s).find((e) => e.circulo === 2).usados, 0);

  s.classeId = 'bruxo'; s.slotsUsados = {};
  R.sheet.gastarEspaco(1); R.sheet.gastarEspaco(1);
  assert.equal(R.sheet.gastarEspaco(1).ok, false);
  R.sheet.descansoCurto();
  assert.equal(R.sheet.gastarEspaco(1).ok, true, 'bruxo recupera no descanso curto');
  s.classeId = 'paladino'; s.nivel = 1; s.slotsUsados = {};
  assert.equal(R.sheet.listarEspacos(s)[0].total, 2, 'regra 2024');
});

test('dado de vida gasta um por vez e nunca passa do total', async () => {
  const R = carregar();
  const s = R.state.sheet;
  Object.assign(s, { nivel: 2, dadoVida: '2d8', pvMax: 100, pvAtual: 1, dadosVidaUsados: 0 });
  const formulas = [];
  R.enviarRolagem = async (_l, f) => { formulas.push(f); return R.rolarExpressao(f); };
  await R.sheet.gastarDadoDeVida();
  await R.sheet.gastarDadoDeVida();
  assert.equal(await R.sheet.gastarDadoDeVida(), null);
  assert.ok(formulas.length === 2 && formulas.every((f) => f.startsWith('1d8')));
  assert.ok(s.pvAtual > 1);
});

test('testes de morte: 20 levanta, 1 vale duas falhas, três sucessos estabilizam', () => {
  const R = carregar();
  const s = R.state.sheet;
  s.pvAtual = 0;
  assert.equal(R.sheet.registrarTesteDeMorte(1), 'falha');
  assert.deepEqual(simples(s.morteFalhas), [true, true, false]);
  assert.equal(R.sheet.registrarTesteDeMorte(5), 'morto');
  assert.equal(R.sheet.registrarTesteDeMorte(20), 'levantou');
  assert.equal(s.pvAtual, 1);
  assert.ok(!s.morteFalhas.some(Boolean));
  R.sheet.registrarTesteDeMorte(10); R.sheet.registrarTesteDeMorte(12);
  assert.equal(R.sheet.registrarTesteDeMorte(19), 'estavel');
});

test('especialização dobra a proficiência', () => {
  const R = carregar();
  const s = R.state.sheet;
  s.nivel = 5; s.atributos.DES = 16; s.pericias = { Furtividade: true };
  assert.equal(R.sheet.bonusPericia(s, 'Furtividade', 'DES'), 6);
  s.especializacoes = { Furtividade: true };
  assert.equal(R.sheet.bonusPericia(s, 'Furtividade', 'DES'), 9);
});

test('iniciativa: ordena, desempata, troca rolagem repetida e conta rodadas', () => {
  const R = carregar();
  const I = R.initiative;
  I.renderBarraVTT();
  I.adicionar([{ nome: 'A', valor: 15, desempate: 1 }, { nome: 'B', valor: 15, desempate: 4 }, { nome: 'C', valor: 5 }]);
  assert.deepEqual(simples(R.state.iniciativa.map((c) => c.nome)), ['B', 'A', 'C']);
  assert.equal(I.turnoAnterior(), false, 'não volta antes do começo');
  I.adicionarUm('C', 18, { substituir: true });
  assert.equal(R.state.iniciativa.length, 3);
  assert.equal(R.state.iniciativa[0].nome, 'C');
  I.proximoTurno(); I.proximoTurno(); I.proximoTurno();
  assert.equal(R.state.iniciativaRodada, 2);
});

test('token volta para quem reconectou, mas não quando o nome é ambíguo', () => {
  const R = carregar();
  R.state.peerId = 'gm';
  const t = R.state.tokens.tok_heroi;
  Object.assign(t, { ownerPeerId: 'velho', ownerNome: 'Beto' });
  R.state.participantes = { gm: { nome: 'Dora' }, n1: { nome: 'Beto' }, n2: { nome: 'Beto' } };
  R.permissions.devolverTokensAosDonos();
  assert.equal(t.ownerPeerId, 'velho');
  delete R.state.participantes.n2;
  R.permissions.devolverTokensAosDonos();
  assert.equal(t.ownerPeerId, 'n1');
});
