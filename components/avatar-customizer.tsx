import { useId, useState } from 'react';
import { avatarOptions, validateAthleteName, type AvatarIdentity } from '@/game/avatar';
import { AvatarPreview } from './avatar-preview';
import './avatar-customizer.css';

const labels: Record<keyof typeof avatarOptions,string> = { skinTone:'Tom de pele',face:'Rosto',eyes:'Olhos',brows:'Sobrancelhas',hairStyle:'Cabelo',hairColor:'Cor do cabelo',beard:'Barba',accessory:'Acessório',uniform:'Uniforme estilizado' };
export function AvatarCustomizer({identity,onChange,name,number,age=16}:{identity:AvatarIdentity;onChange:(next:AvatarIdentity)=>void;name:string;number:number;age?:number}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalidNickname, setInvalidNickname] = useState(false);
  const nicknameHelp = useId();
  const commitNickname = (value: string) => {
    try {
      const nickname = value.trim() ? validateAthleteName(value, 'apelido') : undefined;
      setInvalidNickname(false);
      setDraft(null);
      if (nickname !== identity.nickname) onChange({ ...identity, nickname });
    } catch {
      setInvalidNickname(true);
    }
  };
  return <section className="avatar-customizer" aria-label="Aparência do atleta">
    <div className="avatar-customizer-head">
      <div><small>IDENTIDADE DO ATLETA</small><h2>Seu rosto em campo.</h2><p>A aparência acompanha cartas, estreia e legado. A barba fica disponível quando o atleta for adulto.</p></div>
      <div className="avatar-customizer-views">
        <AvatarPreview identity={identity} age={age} view="front" name={name||'Atleta'} number={number}/>
        <AvatarPreview identity={identity} age={age} view="profile" name={name||'Atleta'} number={number}/>
      </div>
    </div>
    <div className="avatar-customizer-grid">
      {(Object.keys(avatarOptions) as Array<keyof typeof avatarOptions>).filter(key=>key!=='beard'||age>=18).map(key=>
        <label key={key}>{labels[key]}<select value={identity[key]} onChange={event=>onChange({...identity,[key]:event.target.value})}>
          {avatarOptions[key].map(value=><option key={value} value={value}>{value}</option>)}
        </select></label>)}
      <div>
        <label>Apelido (opcional)<input value={draft ?? identity.nickname ?? ''} maxLength={24}
          aria-invalid={invalidNickname} aria-describedby={invalidNickname ? nicknameHelp : undefined}
          onChange={(event) => { setDraft(event.target.value); setInvalidNickname(false); }}
          onBlur={(event) => commitNickname(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); } }}/></label>
        {invalidNickname && <p role="alert" id={nicknameHelp}>Use de 2 a 24 caracteres, começando por uma letra, ou deixe o apelido em branco.</p>}
      </div>
    </div>
  </section>;
}
