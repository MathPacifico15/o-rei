/** Stable, user-editable appearance data. No image URL or executable markup enters a save. */
export interface AvatarIdentity {
  version: 1;
  skinTone: 'claro' | 'medio' | 'escuro' | 'retinto';
  face: 'oval' | 'angular' | 'redondo';
  eyes: 'castanho' | 'mel' | 'verde' | 'azul';
  brows: 'suave' | 'marcada';
  hairStyle: 'curto' | 'crespo' | 'medio' | 'raspado';
  hairColor: 'preto' | 'castanho' | 'loiro' | 'ruivo';
  beard: 'nenhuma' | 'rala' | 'cheia';
  accessory: 'nenhum' | 'faixa' | 'munhequeira';
  /** Uniforme estilizado pessoal; a identidade do clube segue em Player.clubId. */
  uniform?: 'verde' | 'azul' | 'vermelho' | 'branco' | 'dourado';
  nickname?: string;
}

export const avatarOptions = {
  skinTone: ['claro', 'medio', 'escuro', 'retinto'],
  face: ['oval', 'angular', 'redondo'],
  eyes: ['castanho', 'mel', 'verde', 'azul'],
  brows: ['suave', 'marcada'],
  hairStyle: ['curto', 'crespo', 'medio', 'raspado'],
  hairColor: ['preto', 'castanho', 'loiro', 'ruivo'],
  beard: ['nenhuma', 'rala', 'cheia'],
  accessory: ['nenhum', 'faixa', 'munhequeira'],
  uniform: ['verde', 'azul', 'vermelho', 'branco', 'dourado'],
} as const;

export const avatarPalette = {
  skinTone: { claro: '#e6b991', medio: '#b77d57', escuro: '#80533e', retinto: '#4a302b' },
  hairColor: { preto: '#1b1b20', castanho: '#4d3028', loiro: '#b88743', ruivo: '#873b2d' },
  eyes: { castanho: '#513825', mel: '#8c6a34', verde: '#4a765b', azul: '#47748b' },
} as const;
export const avatarUniforms = {
  verde: { shirt: '#277951', shorts: '#172b34', socks: '#e6e5d8' },
  azul: { shirt: '#276caa', shorts: '#142c50', socks: '#eef2fa' },
  vermelho: { shirt: '#a8303b', shorts: '#202027', socks: '#f0ece9' },
  branco: { shirt: '#e8e8de', shorts: '#30363b', socks: '#e8e8de' },
  dourado: { shirt: '#caa548', shorts: '#192729', socks: '#ede1bc' },
} as const;
export function avatarUniformKit(raw: unknown) { const identity = parseAvatarIdentity(raw); return avatarUniforms[identity.uniform ?? 'verde']; }

export function defaultAvatarIdentity(): AvatarIdentity {
  return { version: 1, skinTone: 'medio', face: 'oval', eyes: 'castanho', brows: 'suave', hairStyle: 'curto', hairColor: 'preto', beard: 'nenhuma', accessory: 'nenhum', uniform: 'verde' };
}

export function validateAthleteName(raw: unknown, label: 'nome' | 'apelido' = 'nome'): string {
  if (typeof raw !== 'string') throw new Error(`${label} inválido`);
  const value = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (value.length < 2 || value.length > (label === 'nome' ? 40 : 24) || !/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(value)) throw new Error(`${label} inválido`);
  return value;
}

function choice<K extends Exclude<keyof typeof avatarOptions, never>>(value: unknown, key: K): AvatarIdentity[K] {
  if (typeof value !== 'string' || !(avatarOptions[key] as readonly string[]).includes(value)) throw new Error(`Aparência inválida: ${key}`);
  return value as AvatarIdentity[K];
}

/** Missing appearance is a legitimate legacy save; malformed appearance is rejected. */
export function parseAvatarIdentity(raw: unknown, age = 16): AvatarIdentity {
  if (raw == null) return defaultAvatarIdentity();
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Aparência inválida');
  const value = raw as Record<string, unknown>;
  if (value.version !== 1) throw new Error('Versão de aparência incompatível');
  const nickname = value.nickname == null || value.nickname === '' ? undefined : validateAthleteName(value.nickname, 'apelido');
  const beard = choice(value.beard, 'beard');
  const uniform = value.uniform == null ? 'verde' : value.uniform;
  if (typeof uniform !== 'string' || !Object.hasOwn(avatarUniforms, uniform)) throw new Error('Uniforme inválido');
  return {
    version: 1,
    skinTone: choice(value.skinTone, 'skinTone'),
    face: choice(value.face, 'face'),
    eyes: choice(value.eyes, 'eyes'),
    brows: choice(value.brows, 'brows'),
    hairStyle: choice(value.hairStyle, 'hairStyle'),
    hairColor: choice(value.hairColor, 'hairColor'),
    beard: age >= 18 ? beard : 'nenhuma',
    accessory: choice(value.accessory, 'accessory'),
    uniform: uniform as AvatarIdentity['uniform'],
    ...(nickname ? { nickname } : {}),
  };
}

const safeColor = (value: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

/** One identity feeds the editorial portrait and the 3D proof, with kit kept separate. */
export function toSceneAvatar(
  raw: unknown,
  kit: { shirt: string; shorts: string; socks: string },
  number: number,
  name: string,
  age = 16,
) {
  const appearance = parseAvatarIdentity(raw, age);
  return {
    skin: avatarPalette.skinTone[appearance.skinTone],
    hair: avatarPalette.hairColor[appearance.hairColor],
    shirt: safeColor(kit.shirt, '#277951'),
    shorts: safeColor(kit.shorts, '#172b34'),
    socks: safeColor(kit.socks, '#e6e5d8'),
    number: Number.isInteger(number) && number >= 1 && number <= 99 ? number : 9,
    name: validateAthleteName(name),
    age,
    appearance,
  };
}
