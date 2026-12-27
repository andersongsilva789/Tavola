window.RPG = window.RPG || {};
window.RPG.DATA = window.RPG.DATA || {};

// Imagens prontas para os tokens, em assets/tokens/<id>.svg (100% offline).
// "en" lista as palavras do nome em inglês (Open5e) que recebem a imagem sozinhas ao invocar o monstro.
window.RPG.DATA.TOKEN_IMAGES = [
  { grupo: 'Povos', itens: [
    { id: 'humano', nome: 'Humano' }, { id: 'humana', nome: 'Humana' },
    { id: 'elfo', nome: 'Elfo' }, { id: 'elfa', nome: 'Elfa' },
    { id: 'anao', nome: 'Anão' }, { id: 'ana', nome: 'Anã' },
    { id: 'halfling', nome: 'Halfling' }, { id: 'gnomo', nome: 'Gnomo' },
    { id: 'meio-orc', nome: 'Meio-orc' }, { id: 'tiefling', nome: 'Tiefling' },
    { id: 'draconato', nome: 'Draconato', en: ['half-dragon'] }
  ] },
  { grupo: 'Aventureiros', itens: [
    { id: 'guerreiro', nome: 'Guerreiro', en: ['warrior infantry', 'warrior veteran', 'veteran', 'gladiator'] },
    { id: 'cavaleira', nome: 'Cavaleira', en: ['knight'] },
    { id: 'mago', nome: 'Mago', en: ['mage', 'archmage'] },
    { id: 'feiticeira', nome: 'Feiticeira' },
    { id: 'clerigo', nome: 'Clérigo', en: ['priest', 'acolyte'] },
    { id: 'ladino', nome: 'Ladino', en: ['assassin', 'spy', 'scout'] },
    { id: 'barbaro', nome: 'Bárbaro', en: ['berserker'] },
    { id: 'druida', nome: 'Druida', en: ['druid'] }
  ] },
  { grupo: 'Pessoas', itens: [
    { id: 'guarda', nome: 'Guarda', en: ['guard'] },
    { id: 'nobre', nome: 'Nobre', en: ['noble'] },
    { id: 'aldeao', nome: 'Aldeão', en: ['commoner'] },
    { id: 'bandido', nome: 'Bandido', en: ['bandit', 'thug', 'tough', 'pirate'] },
    { id: 'cultista', nome: 'Cultista', en: ['cultist'] }
  ] },
  { grupo: 'Monstros', itens: [
    { id: 'goblin', nome: 'Goblin', en: ['goblin'] },
    { id: 'hobgoblin', nome: 'Hobgoblin', en: ['hobgoblin'] },
    { id: 'orc', nome: 'Orc', en: ['orc'] },
    { id: 'kobold', nome: 'Kobold', en: ['kobold'] },
    { id: 'ogro', nome: 'Ogro', en: ['ogre'] },
    { id: 'esqueleto', nome: 'Esqueleto', en: ['skeleton'] },
    { id: 'zumbi', nome: 'Zumbi', en: ['zombie', 'ghoul', 'ghast'] },
    { id: 'vampiro', nome: 'Vampiro', en: ['vampire'] },
    { id: 'fantasma', nome: 'Fantasma', en: ['ghost', 'specter', 'wraith', 'shadow'] },
    { id: 'limo', nome: 'Limo', en: ['ooze', 'jelly', 'pudding', 'gelatinous cube'] },
    { id: 'mimico', nome: 'Mímico', en: ['mimic'] },
    { id: 'dragao', nome: 'Dragão', en: ['dragon', 'wyvern'] }
  ] },
  { grupo: 'Animais', itens: [
    { id: 'lobo', nome: 'Lobo', en: ['wolf', 'worg', 'werewolf'] },
    { id: 'urso', nome: 'Urso', en: ['bear', 'werebear'] },
    { id: 'aranha', nome: 'Aranha', en: ['spider'] },
    { id: 'rato', nome: 'Rato', en: ['rat', 'rats', 'wererat'] },
    { id: 'morcego', nome: 'Morcego', en: ['bat', 'bats'] },
    { id: 'cobra', nome: 'Cobra', en: ['snake', 'snakes'] },
    { id: 'cavalo', nome: 'Cavalo', en: ['horse', 'warhorse', 'pony', 'mule'] }
  ] }
];

window.RPG.tokenImages = (function () {
  const caminho = (id) => `assets/tokens/${id}.svg`;

  // Quando mais de uma palavra combina, vale a última do nome: "Wolf Spider" é aranha, "Ogre Zombie" é zumbi
  function paraMonstro(nomeEn) {
    const nome = ` ${String(nomeEn || '').toLowerCase().replace(/[^a-z-]+/g, ' ').trim()} `;
    let melhor = '';
    let posicao = -1;
    RPG.DATA.TOKEN_IMAGES.forEach((g) => g.itens.forEach((item) => (item.en || []).forEach((termo) => {
      const inicio = nome.lastIndexOf(` ${termo} `);
      if (inicio >= 0 && inicio + termo.length > posicao) {
        posicao = inicio + termo.length;
        melhor = caminho(item.id);
      }
    })));
    return melhor;
  }

  return { caminho, paraMonstro };
})();
