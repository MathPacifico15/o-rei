import { avatarPalette, avatarUniformKit, parseAvatarIdentity, type AvatarIdentity } from '@/game/avatar';
import './avatar-preview.css';

export interface AvatarPreviewProps {
  identity?: AvatarIdentity;
  age?: number;
  view: 'front' | 'profile';
  name: string;
  number: number;
  shirt?: string;
  shorts?: string;
  className?: string;
}

/** Deterministic vector study, shared across creation and career. The final 3D model remains a separate gate. */
export function AvatarPreview({ identity, age = 16, view, name, number, shirt, shorts, className = '' }: AvatarPreviewProps) {
  const appearance = parseAvatarIdentity(identity, age);
  const uniform = avatarUniformKit(appearance);
  const skin = avatarPalette.skinTone[appearance.skinTone];
  const hair = avatarPalette.hairColor[appearance.hairColor];
  const eye = avatarPalette.eyes[appearance.eyes];
  const long = appearance.face === 'oval';
  const wide = appearance.face === 'redondo';
  const hairTop = appearance.hairStyle === 'raspado' ? 0 : appearance.hairStyle === 'crespo' ? 7 : appearance.hairStyle === 'medio' ? 9 : 5;
  const caption = `${name}, camisa ${number}, vista de ${view === 'front' ? 'frente' : 'perfil'}`;
  return <figure className={`avatar-preview ${className}`}>
    <svg viewBox="0 0 180 220" role="img" aria-label={caption} xmlns="http://www.w3.org/2000/svg">
      <rect width="180" height="220" fill="#10232a" />
      <path d="M0 165 H180 M18 24 H162 M18 196 H162" stroke="#587169" strokeOpacity=".48" strokeWidth="1" />
      <circle cx="90" cy="111" r="69" fill="none" stroke="#658473" strokeOpacity=".28" />
      <path d="M20 220 V178 Q27 152 58 146 L90 135 122 146 Q153 152 160 178 V220Z" fill={shirt??uniform.shirt} stroke="#8ea49a" strokeWidth="2" />
      <path d="M20 202 L38 188 45 220 H20 M160 202 L142 188 135 220 H160" fill={shorts??uniform.shorts} opacity=".9" />
      <path d="M71 142 L90 158 109 142" fill="none" stroke="#f1e8ce" strokeWidth="6" strokeLinejoin="round" />
      <path d="M74 132 V151 Q90 159 106 151 V132" fill={skin} stroke="#392920" strokeOpacity=".38" />
      {view === 'front' ? <>
        <path d={wide ? 'M56 80 Q59 55 90 53 Q121 55 124 80 V105 Q123 133 90 142 Q57 133 56 105Z' : long ? 'M60 77 Q63 51 90 51 Q117 51 120 77 V109 Q116 138 90 146 Q64 138 60 109Z' : 'M59 81 L66 56 90 51 114 56 121 81 V110 L111 135 90 145 69 135 59 110Z'} fill={skin} stroke="#3c3028" strokeOpacity=".65" strokeWidth="1.5" />
        {hairTop > 0 && <path d={appearance.hairStyle === 'crespo' ? 'M59 81 Q51 66 61 55 Q66 45 76 48 Q83 39 93 45 Q103 37 109 49 Q124 47 124 64 L120 81 Q111 66 103 67 Q90 73 77 66 Q64 65 59 81Z' : appearance.hairStyle === 'medio' ? 'M55 88 Q54 51 84 47 Q119 43 124 82 L117 101 114 68 Q89 75 64 66 L63 105Z' : 'M59 81 Q58 53 88 50 Q119 48 121 77 L113 71 Q88 78 65 69Z'} fill={hair} />}
        {appearance.accessory === 'faixa' && <path d="M58 79 Q90 66 122 78" fill="none" stroke="#e3c678" strokeWidth="5" />}
        <path d={appearance.brows === 'marcada' ? 'M68 91 L82 87 M98 87 L112 91' : 'M68 91 Q75 87 82 90 M98 90 Q105 87 112 91'} stroke={hair} strokeWidth={appearance.brows === 'marcada' ? 3.5 : 2.2} fill="none" strokeLinecap="round" />
        <ellipse cx="76" cy="98" rx="3.2" ry="2.8" fill={eye} /><ellipse cx="104" cy="98" rx="3.2" ry="2.8" fill={eye} />
        <path d="M89 100 L87 113 Q90 116 94 113" fill="none" stroke="#674330" strokeOpacity=".62" strokeWidth="1.8" />
        <path d="M80 123 Q90 127 100 123" fill="none" stroke="#693b35" strokeWidth="2" strokeLinecap="round" />
        {appearance.beard !== 'nenhuma' && <path d="M64 115 Q69 138 90 142 Q111 138 116 115 L107 129 Q90 140 73 129Z" fill={hair} opacity={appearance.beard === 'rala' ? '.48' : '.9'} />}
      </> : <>
        <path d={wide ? 'M62 82 Q62 54 91 52 Q119 53 123 81 L126 99 139 109 126 118 Q120 139 93 143 Q64 133 62 105Z' : long ? 'M65 78 Q66 50 93 49 Q119 51 121 80 L124 100 138 109 124 118 Q118 140 93 147 Q65 136 65 107Z' : 'M65 80 L72 57 93 50 116 57 122 80 L125 100 138 109 125 119 111 138 93 145 68 133 65 107Z'} fill={skin} stroke="#3c3028" strokeOpacity=".65" strokeWidth="1.5" />
        {hairTop > 0 && <path d={appearance.hairStyle === 'medio' ? 'M62 95 Q58 49 91 47 Q120 44 125 83 L116 79 110 68 Q90 76 66 69 L67 108Z' : appearance.hairStyle === 'crespo' ? 'M62 82 Q53 67 64 54 Q69 43 81 47 Q91 39 102 46 Q119 44 125 63 L123 81 Q97 65 68 73Z' : 'M64 80 Q65 52 93 49 Q120 50 123 77 L113 69 Q91 77 67 70Z'} fill={hair} />}
        {appearance.accessory === 'faixa' && <path d="M64 79 Q94 66 123 77" fill="none" stroke="#e3c678" strokeWidth="5" />}
        <path d="M112 89 L122 91" stroke={hair} strokeWidth={appearance.brows === 'marcada' ? 3.4 : 2} strokeLinecap="round" />
        <ellipse cx="118" cy="98" rx="3" ry="2.8" fill={eye} />
        <path d="M126 119 Q117 123 111 121" fill="none" stroke="#693b35" strokeWidth="1.8" />
        {appearance.beard !== 'nenhuma' && <path d="M76 127 Q91 144 109 137 L125 117 116 130 Q97 142 79 133Z" fill={hair} opacity={appearance.beard === 'rala' ? '.48' : '.9'} />}
      </>}
      {appearance.accessory === 'munhequeira' && <path d="M28 187 L42 192 M138 192 L152 187" stroke="#e3c678" strokeWidth="6" />}
      <text x="90" y="205" textAnchor="middle" fill="#f9f1d5" fontSize="34" fontFamily="Arial, sans-serif" fontWeight="800">{number}</text>
    </svg>
    <figcaption>{view === 'front' ? 'Frente' : 'Perfil'}</figcaption>
  </figure>;
}
