// Janelas abertas a partir da tela inicial precisam ficar acima dela. Rodar com: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = ['styles.css', 'grupo.css']
  .map((f) => fs.readFileSync(new URL(`../mesa-rpg-online/css/${f}`, import.meta.url), 'utf8'))
  .join('\n');

// Última camada (z-index) declarada para o seletor exato, como o navegador aplica
function camada(seletor) {
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => sel.replace(/\/\*[\s\S]*?\*\//g, '').trim() === seletor)
    .map(([, , corpo]) => /z-index:\s*(\d+)/.exec(corpo))
    .filter(Boolean);
  assert.ok(regras.length, `sem z-index: ${seletor}`);
  return Number(regras.at(-1)[1]);
}

test('janelas ficam acima da tela inicial e abaixo do tutorial', () => {
  assert.ok(camada('.modal') > camada('.launcher-overlay'));
  assert.ok(camada('.modal') < camada('.tutorial-overlay'));
});
