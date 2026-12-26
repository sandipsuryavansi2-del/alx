import cyberALogo from '../assets/images/aruu_logo_cyber_a_1797481120498.jpg';
import quantumOrbLogo from '../assets/images/aruu_logo_quantum_orb_1797481119132.jpg';
import cyberFoxLogo from '../assets/images/aruu_logo_cyber_fox_1797481120546.jpg';
import type { AppLogoId, IdentitySettings } from '../types/aruu';

export interface AppLogoOption {
  id: Exclude<AppLogoId, 'custom'>;
  name: string;
  subtitle: string;
  url: string;
}

export const APP_LOGO_CATALOG: AppLogoOption[] = [
  {
    id: 'cyber-a',
    name: 'Cyber A Core',
    subtitle: 'Recommended · Monogram + Orb',
    url: cyberALogo,
  },
  {
    id: 'quantum-orb',
    name: 'Quantum Orb',
    subtitle: 'Futuristic Glass Rings',
    url: quantumOrbLogo,
  },
  {
    id: 'cyber-fox',
    name: 'Neon Cyber Fox',
    subtitle: 'Geometric Mascot Emblem',
    url: cyberFoxLogo,
  },
];

export function resolveAppLogoUrl(identity: IdentitySettings): string {
  if (identity.appLogoId === 'custom' && identity.customLogoDataUrl) {
    return identity.customLogoDataUrl;
  }
  const found = APP_LOGO_CATALOG.find((item) => item.id === (identity.appLogoId || 'cyber-a'));
  return found?.url || cyberALogo;
}
