import { ChatMessage, Feature, Step } from '@/types/constant';
import {
  BarChart3,
  Bot,
  CheckCircle,
  Clock,
  CreditCard,
  Gift,
  Instagram,
  Linkedin,
  LucideIcon,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Play,
  Rocket,
  Settings,
  Shield,
  ShoppingCart,
  Star,
  TrendingUp,
  Twitter,
  UserPlus,
  Users,
  Youtube,
  Zap,
} from 'lucide-react';

const LANDING_PRIMARY_GRADIENT = 'from-blue-500 to-blue-500';
const DEFAULT_PLAN_COLOR = 'from-blue-500 to-blue-600';

const PLAN_SLUG_PATTERNS = [
  'free',
  'basic',
  'pro',
  'premium',
  'enterprise',
] as const;

export const defaultNavbarLinks = [
  { label: 'Fitur', href: '/#features' },
  { label: 'Cara Kerja', href: '/#how-it-works' },
  { label: 'Marketplace', href: '/store', mobileLabel: 'Toko' },
  { label: 'Harga', href: '/#pricing' }
];

export const iconMap: Record<string, LucideIcon> = {
  Bot,
  Zap,
  ShoppingCart,
  MessageSquare,
  CreditCard,
  BarChart3,
  Shield,
  Clock,
  Users,
  Star
};

export const defaultFeatures: Feature[] = [
  {
    icon: 'ShoppingCart',
    title: 'Katalog Produk',
    description: 'Tampilkan produk dengan gambar, harga, dan deskripsi langsung di chat Telegram',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'CreditCard',
    title: 'Payment Gateway',
    description: 'Integrasi dengan berbagai metode pembayaran: QRIS, Bank Transfer, E-wallet',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'Zap',
    title: 'Automasi Penuh',
    description: 'Dari order hingga konfirmasi pembayaran, semua berjalan otomatis tanpa campur tangan manual',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'BarChart3',
    title: 'Analytics Dashboard',
    description: 'Monitor penjualan, customer behavior, dan performa bot dalam satu dashboard',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'Shield',
    title: 'Keamanan Tinggi',
    description: 'Enkripsi end-to-end dan sistem keamanan berlapis untuk melindungi data customer',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'Clock',
    title: 'Quick Setup',
    description: 'Setup bot hanya dalam 5 menit tanpa coding! Drag & drop interface yang user-friendly',
    color: LANDING_PRIMARY_GRADIENT
  }
];
export const iconMapSteps: Record<string, LucideIcon> = {
  UserPlus,
  Settings,
  Zap,
  TrendingUp,
  CheckCircle,
  Play,
  Bot,
  Shield,
  Clock,
  BarChart3
};

export const defaultSteps: Step[] = [
  {
    icon: 'UserPlus',
    title: 'Daftar & Buat Bot',
    description: 'Registrasi akun dan buat bot Telegram melalui @BotFather',
    details: '• Daftar gratis di platform\n• Buat bot via @BotFather\n• Dapatkan bot token\n• Hubungkan bot ke sistem',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'Settings',
    title: 'Setup Toko & Produk',
    description: 'Buat toko digital dan upload produk dengan detail lengkap',
    details: '• Buat store dan hubungkan bot\n• Upload produk (nama, harga, stok)\n• Tambah varian produk (opsional)\n• Set kategori dan deskripsi',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'Zap',
    title: 'Customer Order via Bot',
    description: 'Customer mulai order produk melalui bot Telegram Anda',
    details: '• Customer /start bot\n• Lihat katalog produk\n• Pilih produk & varian\n• Generate payment QRIS otomatis',
    color: LANDING_PRIMARY_GRADIENT
  },
  {
    icon: 'TrendingUp',
    title: 'Proses & Delivery',
    description: 'Sistem otomatis proses pembayaran dan kirim produk digital',
    details: '• Auto-check payment status\n• Kirim produk otomatis via bot\n• Customer terima notifikasi\n• Track analytics & revenue\n• Monitor performa real-time',
    color: LANDING_PRIMARY_GRADIENT
  }
];
export const chatMessages: ChatMessage[] = [
  {
    sender: 'Customer',
    type: 'customer',
    message: '/start',
    style: { container: 'bg-white/10', sender: 'text-white/80', message: 'text-white' }
  },
  {
    sender: 'Bot',
    type: 'bot',
    message: 'Selamat datang di RuncubesApps!',
    submessage: 'Pilih menu di bawah:',
    buttons: [' Lihat Katalog', ' Cek Pesanan'],
    style: { container: 'bg-blue-500/20 ml-4', sender: 'text-blue-300', message: 'text-white text-sm' }
  },
  {
    sender: 'Customer',
    type: 'customer',
    message: ' Lihat Katalog',
    style: { container: 'bg-white/10', sender: 'text-white/80', message: 'text-white' }
  },
  {
    sender: 'Bot',
    type: 'bot',
    message: 'KATALOG PRODUK',
    product: {
      name: 'Akun Netflix Premium',
      price: 'Rp 45.000',
      stock: ' Stok: 10 tersedia',
      button: ' Checkout'
    },
    style: { container: 'bg-blue-500/20 ml-4', sender: 'text-blue-300', message: 'text-white text-sm' }
  },
  {
    sender: 'Customer',
    type: 'customer',
    message: ' Checkout',
    style: { container: 'bg-white/10', sender: 'text-white/80', message: 'text-white' }
  },
  {
    sender: 'Bot',
    type: 'bot',
    message: ' Total: Rp 45.000',
    payment: {
      text: 'Scan QRIS untuk bayar:',
      qr: ' [QR Code]',
      expired: 'Expired: 10 menit'
    },
    style: { container: 'bg-blue-500/20 ml-4', sender: 'text-blue-300', message: 'text-white text-sm' }
  },
  {
    sender: 'Bot (Auto)',
    type: 'success',
    message: ' Pembayaran berhasil!',
    delivery: {
      title: 'Akun Netflix Premium',
      email: 'Email: xxx@netflix.com',
      password: 'Password: ********'
    },
    style: { container: 'bg-blue-500/20 ml-4 mt-2', sender: 'text-green-300', message: 'text-white text-sm' }
  }
];

export const bottomStats = [
  { number: '5 Min', label: 'Setup Time', icon: 'Zap' },
  { number: '300%', label: 'Sales Increase', icon: 'TrendingUp' },
  { number: '24/7', label: 'Automated', icon: 'Bot' },
  { number: '99.9%', label: 'Uptime', icon: 'Shield' }
];
export const iconMapStats: Record<string, LucideIcon> = {
  Zap,
  TrendingUp,
  Bot,
  Shield
};

export const defaultTestimonials = [
  {
    name: 'Rizki Pratama',
    company: 'Seller Akun Premium Netflix & Spotify',
    quote: 'Sejak pakai platform ini, jualan akun premium jadi otomatis! Bot langsung kirim akun ke customer setelah bayar. Omset naik 300% dalam 2 bulan. Sistem QRIS-nya juga instant!',
    rating: 5
  },
  {
    name: 'Dewi Lestari',
    company: 'Toko Voucher Game & Diamond ML',
    quote: 'Setup bot cuma 5 menit, langsung bisa jualan! Customer senang karena proses cepat, pembayaran QRIS langsung terdeteksi otomatis. Sekarang bisa jualan 24/7 tanpa harus online terus.',
    rating: 5
  },
  {
    name: 'Andi Wijaya',
    company: 'Digital Products Store',
    quote: 'Platform terbaik untuk jualan produk digital! Fitur varian produk membantu banget untuk jual berbagai paket. Payment gateway QRIS-nya reliable, auto-delivery produk langsung ke customer via bot.',
    rating: 5
  },
  {
    name: 'Sinta Maharani',
    company: 'Reseller Akun Premium & E-Book',
    quote: 'Dulunya manual kirim produk satu-satu, sekarang semua otomatis! Bot kirim produk langsung setelah payment confirmed. Analytics dashboard-nya juga lengkap, bisa track revenue real-time.',
    rating: 5
  },
  {
    name: 'Budi Hermawan',
    company: 'Seller Akun Canva Pro & Adobe',
    quote: 'Sistem pembayaran QRIS-nya mantap! Customer scan QR, bayar, langsung dapet produk otomatis. Gak perlu repot cek manual lagi. Support-nya juga responsif banget!',
    rating: 5
  },
  {
    name: 'Linda Kusuma',
    company: 'Toko Digital Multi-Product',
    quote: 'Bisa jualan berbagai produk digital dalam satu bot! Dari akun premium, voucher game, sampai e-course. Fitur stock management-nya juga akurat. Recommended untuk seller digital products!',
    rating: 5
  }
];

export const defaultFAQs = (siteName: string) => [
  {
    question: `Bagaimana cara kerja ${siteName}?`,
    answer: `${siteName} menggunakan AI untuk mengotomatisasi seluruh proses e-commerce Anda di Telegram. Bot akan menangani pertanyaan customer, memproses pesanan, dan mengelola pembayaran secara otomatis 24/7.`
  },
  {
    question: 'Apakah saya perlu coding untuk menggunakan platform ini?',
    answer: `Tidak sama sekali! ${siteName} dirancang untuk non-technical users. Anda hanya perlu mengikuti setup wizard yang mudah dan dalam 5 menit bot Anda sudah siap beroperasi.`
  },
  {
    question: 'Metode pembayaran apa saja yang didukung?',
    answer: 'Kami mendukung berbagai metode pembayaran populer di Indonesia seperti QRIS, Bank Transfer, GoPay, OVO, DANA, dan masih banyak lagi. Semua terintegrasi langsung dengan bot Anda.'
  },
  {
    question: `Berapa biaya untuk menggunakan ${siteName}?`,
    answer: 'Kami menawarkan berbagai paket mulai dari gratis untuk pemula hingga paket enterprise. Anda bisa memulai dengan trial gratis 14 hari tanpa perlu kartu kredit.'
  },
  {
    question: 'Apakah data customer saya aman?',
    answer: 'Keamanan adalah prioritas utama kami. Semua data dienkripsi end-to-end dan kami menggunakan sistem keamanan berlapis untuk melindungi informasi customer Anda.'
  },
  {
    question: 'Bisakah saya mengintegrasikan dengan sistem yang sudah ada?',
    answer: `Ya! ${siteName} menyediakan API yang lengkap untuk integrasi dengan sistem inventory, CRM, atau platform e-commerce yang sudah Anda gunakan.`
  }
];

export interface PlanLimits {
  bots?: number;
  transactions?: number;
  transactions_per_month?: number;
  stores?: number;
  products?: number;
  products_per_store?: number;
  [key: string]: unknown;
}

export interface PricingPlan {
  id: string;
  name: string;
  slug: string;
  price: number;
  billing_cycle: 'monthly' | 'yearly';
  features: string[];
  limits: PlanLimits;
  is_active: boolean;
  created_at: string;
  trial_days: number;
  is_permanent: boolean;
  platform_fee_percentage: number;
  description: string | null;
  badge_color: string;
}

export const defaultPricingPlans: PricingPlan[] = [
  {
    id: 'basic_monthly',
    name: 'Basic Monthly',
    slug: 'basic_monthly',
    price: 8999,
    billing_cycle: 'monthly',
    features: ['1 Bot Telegram', '10,000 transaksi/bulan', 'Payment Gateway', 'Dashboard Analytics'],
    limits: {
      bots: 1,
      transactions: 9999,
      stores: 1,
    },
    is_active: true,
    created_at: new Date().toISOString(),
    trial_days: 14,
    is_permanent: false,
    platform_fee_percentage: 0,
    description: null,
    badge_color: '#6B7280',
  },
  {
    id: 'pro_monthly',
    name: 'Pro Monthly',
    slug: 'pro_monthly',
    price: 12999,
    billing_cycle: 'monthly',
    features: ['3 Bot Telegram', 'Unlimited transaksi', 'Integrasi H2H', 'Multi Store'],
    limits: {
      bots: 3,
      transactions: -1,
      stores: 3,
    },
    is_active: true,
    created_at: new Date().toISOString(),
    trial_days: 14,
    is_permanent: false,
    platform_fee_percentage: 0,
    description: null,
    badge_color: '#6B7280',
  }
];

export const getBaseSlug = (slug: string) => {
  const normalized = slug.toLowerCase().trim().replace(/[_\s]+(monthly|yearly)$/i, '');

  for (const key of PLAN_SLUG_PATTERNS) {
    if (normalized.includes(key)) {
      return key;
    }
  }

  return 'basic';
};

export const planIcons = {
  free: Gift,
  basic: Zap,
  pro: Rocket,
  premium: Star,
  enterprise: Shield
};

export type PlanIconKey = keyof typeof planIcons;

export const getPlanIconKey = (slug: string): PlanIconKey => {
  const baseSlug = getBaseSlug(slug);
  return (baseSlug in planIcons ? baseSlug : 'basic') as PlanIconKey;
};

export const footerIcons = {
  Bot,
  Mail,
  Phone,
  MapPin,
  Instagram,
  Twitter,
  Youtube,
  Linkedin
} as const;

export type FooterIconKey = keyof typeof footerIcons;

export const defaultSocialLinks = [
  { iconKey: 'Instagram' as FooterIconKey, href: '#', label: 'Instagram', color: 'hover:text-pink-400' },
  { iconKey: 'Twitter' as FooterIconKey, href: '#', label: 'Twitter', color: 'hover:text-blue-400' },
  { iconKey: 'Youtube' as FooterIconKey, href: '#', label: 'YouTube', color: 'hover:text-red-400' },
  { iconKey: 'Linkedin' as FooterIconKey, href: '#', label: 'LinkedIn', color: 'hover:text-blue-300' }
];

export const defaultFooterLinks = {
  Produk: [
    { name: 'Bot Telegram', href: '#features' },
    { name: 'Analytics Dashboard', href: '#features' },
    { name: 'Payment Gateway', href: '#features' },
    { name: 'Customer Service', href: '#features' }
  ],
  Solusi: [
    { name: 'E-commerce', href: '#' },
    { name: 'Digital Store', href: '#' },
    { name: 'Dropshipping', href: '#' },
    { name: 'Affiliate Marketing', href: '#' }
  ],
  Resources: [
    { name: 'Documentation', href: '#' },
    { name: 'API Reference', href: '#' },
    { name: 'Tutorials', href: '#' },
    { name: 'Blog', href: '#' }
  ],
  Support: [
    { name: 'Help Center', href: '#' },
    { name: 'Contact Sales', href: '#' },
    { name: 'Community', href: '#' },
    { name: 'Status Page', href: '#' }
  ]
};

const PLAN_DESCRIPTIONS: Record<string, string> = {
  free: 'Gratis selamanya dengan biaya platform 1%',
  basic: 'Perfect untuk memulai bisnis digital',
  pro: 'Untuk bisnis yang ingin berkembang pesat',
  premium: 'Solusi lengkap untuk bisnis besar',
  enterprise: 'Paket khusus untuk perusahaan'
};

const PLAN_COLORS: Record<string, string> = {
  free: 'from-green-500 to-emerald-500',
  basic: DEFAULT_PLAN_COLOR,
  pro: 'from-purple-500 to-pink-500',
  premium: DEFAULT_PLAN_COLOR,
  enterprise: DEFAULT_PLAN_COLOR
};

export const getPlanDescription = (slug: string) => {
  const baseSlug = getBaseSlug(slug);

  return PLAN_DESCRIPTIONS[baseSlug] || 'Paket subscription untuk bisnis Anda';
};

export const getPlanColor = (slug: string) => {
  const baseSlug = getBaseSlug(slug);

  return PLAN_COLORS[baseSlug] || DEFAULT_PLAN_COLOR;
};
