export const APP_LOGOS = {
  netflix: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/netflix.svg',
  spotify: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/spotify.svg',
  youtube: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/youtube.svg',
  vidio: 'https://cdn.cdnlogo.com/logos/v/27/vidio.svg',
  bstation: 'https://upload.wikimedia.org/wikipedia/commons/f/f2/Bilibili_logo.svg',
  youku: 'https://cdn.cdnlogo.com/logos/y/3/youku.svg',
  apple_music: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/apple-music.svg',
  catchplay: 'https://image.tmdb.org/t/p/original/x21c2V3i0iV52m43s2iGgBTojrs.svg',

  canva: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/canva.svg',
  capcut: 'https://cdn.cdnlogo.com/logos/c/31/capcut.svg',
  alight_motion: 'https://1000logos.net/wp-content/uploads/2023/02/Alight-Motion-Logo.png',
  chatgpt: 'https://cdn.cdnlogo.com/logos/c/89/chatgpt.svg',
  blackbox_ai: 'https://www.vectorlogo.zone/logos/blackbox.ai/blackbox.ai-icon.svg',
  camscanner: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/camscanner.svg',

  mobile_legends: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Mobile_Legends_Bang_Bang_logo.svg',
  free_fire: 'https://cdn.cdnlogo.com/logos/f/89/free-fire.svg',
  genshin_impact: 'https://upload.wikimedia.org/wikipedia/en/thumb/5/5d/Genshin_Impact_logo.svg/2560px-Genshin_Impact_logo.svg.png',
  call_of_duty_mobile: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/callofdutymobile.svg',
  arena_of_valor: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/arenaofvalor.svg',
  arena_breakout: 'https://www.vectorlogo.zone/logos/arenabreakout/arenabreakout-ar21.svg',
  blood_strike: 'https://static.wikia.nocookie.net/logopedia/images/c/c2/Blood_Strike_logo.svg',
  delta_force: 'https://www.vectorlogo.zone/logos/deltaforce.com/deltaforce.com-icon.svg',
  fc_mobile: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/eafc.svg',

  dana: 'https://cdn.cdnlogo.com/logos/d/48/dana.svg',
  gopay: 'https://upload.wikimedia.org/wikipedia/commons/8/86/Gopay_logo.svg',
  ovo: 'https://upload.wikimedia.org/wikipedia/commons/e/eb/Logo_ovo_purple.svg',
  shopeepay: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/ShopeePay_logo.svg',
  default: 'https://cdn.jsdelivr.net/npm/simple-icons@v9/icons/application.svg'
} as const

type AppLogoKey = keyof typeof APP_LOGOS

const APP_LOGO_ALIASES: Record<string, AppLogoKey> = {
  applemusic: 'apple_music',
  callofdutymobile: 'call_of_duty_mobile',
  freefire: 'free_fire',
  mobilelegends: 'mobile_legends',
  genshinimpact: 'genshin_impact',
  arenaofvalor: 'arena_of_valor',
  arenabreakout: 'arena_breakout',
  bloodstrike: 'blood_strike',
  deltaforce: 'delta_force',
  fcmobile: 'fc_mobile',
  alightmotion: 'alight_motion',
  blackboxai: 'blackbox_ai',
  shopee_pay: 'shopeepay',
  eafc: 'fc_mobile'
}

function normalizeAppName(appName: string): string {
  return appName
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
}

export function getAppLogo(appName: string): string {
  const normalizedName = normalizeAppName(appName)
  const compactName = normalizedName.replace(/_/g, '')

  const directMatch = APP_LOGOS[normalizedName as AppLogoKey]
  if (directMatch) {
    return directMatch
  }

  const aliasMatch = APP_LOGO_ALIASES[normalizedName] || APP_LOGO_ALIASES[compactName]
  if (aliasMatch) {
    return APP_LOGOS[aliasMatch]
  }

  return APP_LOGOS.default
}
