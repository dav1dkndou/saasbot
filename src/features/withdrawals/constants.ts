export const WITHDRAWAL_LIMITS = {
  minAmount: 50000,
  maxAmount: 10000000,
  adminFee: 7500,
  maxBankAccounts: 2
} as const

export const CUSTOM_BANK_VALUE = 'Custom'

type BankOption = readonly [value: string, label: string]

function option(value: string, label: string): BankOption {
  return [value, label] as const
}

export const E_WALLET_PROVIDERS = [
  'GoPay',
  'OVO',
  'DANA',
  'LinkAja',
  'ShopeePay',
  'SpayLater',
  'Paymi',
  'i.Saku',
  'Flip',
  'Jenius Pay',
] as const

export const BANK_OPTION_GROUPS = [
  {
    label: 'Bank Konvensional',
    options: [
      option('BCA', 'BCA (Bank Central Asia)'),
      option('BNI', 'BNI (Bank Negara Indonesia)'),
      option('BRI', 'BRI (Bank Rakyat Indonesia)'),
      option('Mandiri', 'Bank Mandiri'),
      option('CIMB Niaga', 'CIMB Niaga'),
      option('Danamon', 'Bank Danamon'),
      option('Permata', 'Bank Permata'),
      option('Maybank', 'Maybank Indonesia'),
      option('OCBC NISP', 'OCBC NISP'),
      option('BTN', 'BTN (Bank Tabungan Negara)'),
      option('Bank Mega', 'Bank Mega'),
      option('Bank Bukopin', 'Bank Bukopin'),
      option('Bank Panin', 'Bank Panin'),
      option('Bank BTPN', 'Bank BTPN'),
      option('Bank Sinarmas', 'Bank Sinarmas'),
      option('Bank UOB Indonesia', 'Bank UOB Indonesia'),
      option('Bank MNC Internasional', 'Bank MNC Internasional'),
      option('Bank Artha Graha', 'Bank Artha Graha Internasional'),
      option('Bank Capital Indonesia', 'Bank Capital Indonesia'),
      option('Bank Bumi Arta', 'Bank Bumi Arta'),
      option('Bank Ekonomi Raharja', 'Bank Ekonomi Raharja'),
      option('Bank Ganesha', 'Bank Ganesha'),
      option('Bank Himpunan Saudara', 'Bank Himpunan Saudara 1906'),
      option('Bank Index Selindo', 'Bank Index Selindo'),
      option('Bank Mayapada', 'Bank Mayapada International'),
      option('Bank Mestika Dharma', 'Bank Mestika Dharma'),
      option('Bank Nusantara Parahyangan', 'Bank Nusantara Parahyangan'),
      option('Bank QNB Indonesia', 'Bank QNB Indonesia'),
      option('Bank Resona Perdania', 'Bank Resona Perdania'),
      option('Bank SBI Indonesia', 'Bank SBI Indonesia'),
      option('Bank Tabungan Pensiunan Nasional', 'Bank Tabungan Pensiunan Nasional'),
      option('Bank Windu Kentjana International', 'Bank Windu Kentjana International'),
      option('Bank Woori Saudara', 'Bank Woori Saudara')
    ]
  },
  {
    label: 'Bank Digital & Neo Bank',
    options: [
      option('Jenius', 'Jenius (BTPN)'),
      option('Bank Jago', 'Bank Jago (GoTo Financial)'),
      option('SeaBank', 'SeaBank (Sea Limited)'),
      option('Bank Neo Commerce', 'Bank Neo Commerce (Akulaku)'),
      option('Bank Digital BCA', 'blu by BCA Digital'),
      option('Allo Bank', 'Allo Bank (Bank Hana)'),
      option('Digibank', 'Digibank by DBS'),
      option('TMRW', 'TMRW by UOB'),
      option('Bank Raya', 'Bank Raya'),
      option('Bank Ina Perdana', 'Bank Ina Perdana'),
      option('Bank Sahabat Sampoerna', 'Bank Sahabat Sampoerna')
    ]
  },
  {
    label: 'Bank Syariah',
    options: [
      option('BSI', 'BSI (Bank Syariah Indonesia)'),
      option('Muamalat', 'Muamalat'),
      option('BCA Syariah', 'BCA Syariah'),
      option('BNI Syariah', 'BNI Syariah'),
      option('BRI Syariah', 'BRI Syariah'),
      option('Mandiri Syariah', 'Mandiri Syariah'),
      option('CIMB Niaga Syariah', 'CIMB Niaga Syariah')
    ]
  },
  {
    label: 'E-Wallet',
    options: E_WALLET_PROVIDERS.map((provider) => option(provider, provider))
  },
  {
    label: 'Lainnya',
    options: [option(CUSTOM_BANK_VALUE, 'Bank / E-Wallet Lainnya')]
  }
] as const

export const WITHDRAWAL_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  completed: { label: 'Selesai', color: 'bg-green-100 text-green-800 border-green-200' },
  approved: { label: 'Disetujui', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  pending: { label: 'Menunggu', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  rejected: { label: 'Ditolak', color: 'bg-red-100 text-red-800 border-red-200' },
}

export const WITHDRAWAL_TUTORIAL_STEPS = [
  'Pastikan saldo tersedia dan memenuhi minimum withdraw.',
  'Isi nominal withdraw dan data rekening tujuan dengan benar.',
  'Klik Submit untuk mengajukan permintaan.',
  'Admin akan memproses dalam 1x24 jam pada hari kerja.',
]

export const WITHDRAWAL_REQUIREMENTS = [
  'Withdraw hanya bisa dilakukan dari revenue penjualan',
  'Pastikan data bank yang dimasukkan benar dan aktif',
]

export const WITHDRAWAL_PROCESS_STEPS = [
  {
    step: '1',
    title: 'Submit Request',
    description: 'Ajukan permintaan withdraw dengan data lengkap',
    badgeClass: 'bg-amber-500/10 border border-amber-500/20',
    textClass: 'text-amber-400',
  },
  {
    step: '2',
    title: 'Admin Review',
    description: 'Tim admin akan review dalam 1x24 jam',
    badgeClass: 'bg-blue-500/20 border border-blue-500/30',
    textClass: 'text-blue-400',
  },
  {
    step: '3',
    title: 'Transfer',
    description: 'Dana ditransfer ke rekening Anda',
    badgeClass: 'bg-green-500/20 border border-green-500/30',
    textClass: 'text-green-400',
  },
] as const

export const WITHDRAWAL_BANK_ACCOUNT_INFO = [
  `Maksimal ${WITHDRAWAL_LIMITS.maxBankAccounts} rekening bank/e-wallet per akun`,
  'Nama pemilik harus sama dengan nama profil Anda',
  'Untuk e-wallet, pastikan nomor HP sudah terdaftar',
  'Data akan diverifikasi sebelum withdraw diproses',
  'Transfer ke e-wallet mungkin memerlukan waktu lebih lama',
]

export const WITHDRAWAL_SUPPORT_MESSAGE = 'Widget Live Chat Pojok Kanan Bawah'