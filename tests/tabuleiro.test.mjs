// Testes do grid, da busca de monstros e das imagens dos tokens. Rodar com: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const base = new URL('../mesa-rpg-online/', import.meta.url);
const ctx = { console, URLSearchParams, setTimeout, clearTimeout };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['js/rpg/grid.js', 'data/token-images.js', 'data/monstros-pt.js', 'js/rpg/monsters.js']) {
  vm.runInContext(fs.readFileSync(new URL(f, base), 'utf8'), ctx, { filename: f });
}
const { grid, monsters, tokenImages, DATA } = ctx.RPG;
const simples = (x) => JSON.parse(JSON.stringify(x));

test('grid quadrado encaixa como antes', () => {
  assert.deepEqual(simples(grid.encaixar(70, 10, 1, 'quadrado')), { x: 90, y: 30 });
  assert.deepEqual(simples(grid.encaixar(70, 10, 2, 'quadrado')), { x: 60, y: 0 });
  assert.equal(grid.distancia(30, 30, 210, 30, 'quadrado'), 3);
});

test('grid hexagonal: encaixe estável, espaço mais próximo e 6 vizinhos a 1 espaço', () => {
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 1800, y = Math.random() * 1200;
    for (const escala of [1, 2, 3, 4]) {
      const a = grid.encaixar(x, y, escala, 'hexagonal');
      const b = grid.encaixar(a.x + 0.01, a.y - 0.01, escala, 'hexagonal');
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
      assert.ok(Math.hypot(a.x - x, a.y - y) <= 60 / Math.sqrt(3) + 1e-6);
    }
  }
  const c = grid.encaixar(600, 600, 1, 'hexagonal');
  const vizinhos = new Set();
  for (let g = 0; g < 360; g += 5) {
    const v = grid.encaixar(c.x + 60 * Math.cos(g * Math.PI / 180), c.y + 60 * Math.sin(g * Math.PI / 180), 1, 'hexagonal');
    assert.equal(grid.distancia(c.x, c.y, v.x, v.y, 'hexagonal'), 1);
    vizinhos.add(`${v.x.toFixed(2)},${v.y.toFixed(2)}`);
  }
  assert.equal(vizinhos.size, 6);
});

test('busca de monstros traduz o nome e usa os filtros que a Open5e entende', () => {
  assert.deepEqual(simples(monsters.termosParaBusca('Lobo')), ['wolf']);
  assert.deepEqual(simples(monsters.termosParaBusca('Urso-Coruja')), ['owlbear']);
  assert.deepEqual(simples(monsters.termosParaBusca('  dragão   vermelho ')), ['red dragon']);
  assert.deepEqual(simples(monsters.termosParaBusca('Owlbear')), ['owlbear']);
  assert.ok(monsters.termosParaBusca('esque').includes('skeleton'));
  assert.deepEqual(simples(monsters.termosParaBusca('')), []);
  const url = new URL(monsters.montarUrlBusca('wolf', 'srd-2024'));
  assert.equal(url.searchParams.get('name__icontains'), 'wolf');
  assert.equal(url.searchParams.has('search'), false);
});

test('todas as imagens da galeria existem e o monstro certo recebe a sua', () => {
  const ids = DATA.TOKEN_IMAGES.flatMap((g) => g.itens.map((i) => i.id));
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.ok(fs.existsSync(new URL(tokenImages.caminho(id), base)), id));
  const imagem = (n) => (/([^/]+)\.svg$/.exec(tokenImages.paraMonstro(n)) || [])[1];
  assert.equal(imagem('Goblin Warrior'), 'goblin');
  assert.equal(imagem('Hobgoblin Captain'), 'hobgoblin');
  assert.equal(imagem('Giant Wolf Spider'), 'aranha');
  assert.equal(imagem('Ogre Zombie'), 'zumbi');
  assert.equal(imagem('Pirate'), 'bandido');
  assert.equal(imagem('Swarm of Rats'), 'rato');
  assert.equal(imagem('Aboleth'), undefined);
});

test('o d100 lança só os próprios dados (sem d10 extra)', () => {
  const dados = fs.readFileSync(new URL('js/rpg/dice3d.js', base), 'utf8');
  assert.match(dados, /const notacao = `\$\{parsed\.qtd\}d\$\{parsed\.lados\}`;/);
});
