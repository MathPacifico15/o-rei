import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null } });
try {
  const avatar = await server.ssrLoadModule('/game/avatar.ts');
  const defaultOne = avatar.defaultAvatarIdentity();
  const defaultTwo = avatar.defaultAvatarIdentity();
  assert.deepEqual(defaultOne, defaultTwo);
  assert.notEqual(defaultOne, defaultTwo, 'fresh defaults avoid shared save mutation');
  assert.deepEqual(avatar.parseAvatarIdentity(undefined), defaultOne, 'old save receives safe default');
  assert.throws(() => avatar.parseAvatarIdentity({ ...defaultOne, skinTone: '<script>' }), /Aparência inválida/);
  assert.throws(() => avatar.parseAvatarIdentity({ ...defaultOne, version: 2 }), /incompatível/);
  assert.throws(() => avatar.parseAvatarIdentity({ ...defaultOne, nickname: '<b>Gol</b>' }), /apelido inválido/);
  assert.equal(avatar.validateAthleteName('  João   da Silva  '), 'João da Silva');
  assert.throws(() => avatar.validateAthleteName('A'), /nome inválido/);
  assert.throws(() => avatar.validateAthleteName('Teste\u0000'), /nome inválido/);
  const adult = { ...defaultOne, beard: 'cheia', hairStyle: 'crespo', skinTone: 'retinto', eyes: 'verde', nickname: 'O Maestro' };
  assert.equal(avatar.parseAvatarIdentity(adult, 17).beard, 'nenhuma');
  assert.equal(avatar.parseAvatarIdentity(adult, 18).beard, 'cheia');
  assert.equal(avatar.avatarUniformKit({ ...defaultOne, uniform: 'azul' }).shirt, avatar.avatarUniforms.azul.shirt);
  assert.throws(() => avatar.parseAvatarIdentity({ ...defaultOne, uniform: 'javascript:unsafe' }), /Uniforme inválido/);
  const render = avatar.toSceneAvatar(adult, { shirt: '#234567', shorts: '#102030', socks: '#ffffff' }, 10, 'João da Silva', 20);
  assert.equal(render.skin, avatar.avatarPalette.skinTone.retinto);
  assert.equal(render.hair, avatar.avatarPalette.hairColor.preto);
  assert.equal(render.appearance.beard, 'cheia');
  assert.equal(render.number, 10);
  assert.deepEqual(render, avatar.toSceneAvatar(adult, { shirt: '#234567', shorts: '#102030', socks: '#ffffff' }, 10, 'João da Silva', 20));
  assert.equal(avatar.toSceneAvatar(adult, { shirt: 'url(unsafe)', shorts: '#102030', socks: '#ffffff' }, 100, 'João da Silva', 20).shirt, '#277951');
  console.log('Avatar identity: validation, legacy fallback, age gate and deterministic scene mapping passed.');
} finally { await server.close(); }
