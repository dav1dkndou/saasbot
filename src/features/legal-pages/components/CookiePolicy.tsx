'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { Cookie, Settings, Eye, Shield, Database, Globe } from 'lucide-react'

type TocItem = {
  href: string
  label: string
}

const PAGE_BACKGROUND_CLASS = 'min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900'
const CONTENT_WRAPPER_CLASS = 'relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16'
const CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8'
const NAV_CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6 mb-8'
const NAV_LINK_CLASS = 'text-orange-400 hover:text-orange-300 transition-colors'

const LAST_UPDATED_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
}

const TOC_ITEMS: TocItem[] = [
  { href: '#apa-itu-cookies', label: '1. Apa itu Cookies?' },
  { href: '#jenis-cookies', label: '2. Jenis Cookies yang Kami Gunakan' },
  { href: '#tujuan-penggunaan', label: '3. Tujuan Penggunaan' },
  { href: '#cookies-pihak-ketiga', label: '4. Cookies Pihak Ketiga' },
  { href: '#kontrol-cookies', label: '5. Kontrol Cookies' },
  { href: '#teknologi-lain', label: '6. Teknologi Pelacakan Lain' },
]

function getSectionMotionProps(delay: number) {
  return {
    initial: { opacity: 0, y: 30 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, delay },
  }
}

export function CookiePolicy() {
  return (
    <div className={PAGE_BACKGROUND_CLASS}>
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-yellow-500/10 rounded-full blur-3xl" />
      </div>

      <div className={CONTENT_WRAPPER_CLASS}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="bg-gradient-to-br from-orange-500 to-orange-600 w-16 h-16 rounded-2xl flex items-center justify-center">
              <Cookie className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-white">
              Kebijakan Cookie
            </h1>
          </div>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Informasi lengkap tentang penggunaan cookies dan teknologi pelacakan di website RuncubesApps.
          </p>
          <div className="mt-4 text-sm text-white/50">
            Terakhir diperbarui: {new Date().toLocaleDateString('id-ID', LAST_UPDATED_DATE_OPTIONS)}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className={NAV_CARD_CLASS}
        >
          <h3 className="text-white font-semibold mb-4">Daftar Isi</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
            {TOC_ITEMS.map((item) => (
              <a key={item.href} href={item.href} className={NAV_LINK_CLASS}>
                {item.label}
              </a>
            ))}
          </div>
        </motion.div>

        <div className="space-y-8">
          <motion.section
            id="apa-itu-cookies"
            {...getSectionMotionProps(0.2)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Cookie className="w-6 h-6 text-orange-400" />
              <h2 className="text-2xl font-bold text-white">1. Apa itu Cookies?</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>
                Cookies adalah file teks kecil yang disimpan di perangkat Anda (komputer, tablet, atau smartphone)
                ketika Anda mengunjungi website. Cookies membantu website mengingat informasi tentang kunjungan Anda,
                seperti preferensi dan pengaturan.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                <div className="p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                    <Database className="w-4 h-4" />
                    Session Cookies
                  </h4>
                  <p className="text-sm">
                    Cookies sementara yang dihapus ketika Anda menutup browser.
                    Digunakan untuk menjaga sesi login dan preferensi sementara.
                  </p>
                </div>

                <div className="p-4 bg-green-500/20 border border-green-500/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                    <Shield className="w-4 h-4" />
                    Persistent Cookies
                  </h4>
                  <p className="text-sm">
                    Cookies yang tersimpan untuk jangka waktu tertentu.
                    Digunakan untuk mengingat login dan preferensi Anda.
                  </p>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="jenis-cookies"
            {...getSectionMotionProps(0.3)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Settings className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">2. Jenis Cookies yang Kami Gunakan</h2>
            </div>

            <div className="space-y-6">
              <div className="p-6 bg-red-500/20 border border-red-500/30 rounded-lg">
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-red-400" />
                  Cookies Esensial (Wajib)
                </h3>
                <p className="text-white/70 mb-3">
                  Cookies yang diperlukan untuk fungsi dasar website. Tidak dapat dinonaktifkan.
                </p>
                <ul className="text-white/60 space-y-1 text-sm ml-4">
                  <li>• <strong>auth-token:</strong> Menyimpan token autentikasi pengguna</li>
                  <li>• <strong>session-id:</strong> Mengidentifikasi sesi browser Anda</li>
                  <li>• <strong>csrf-token:</strong> Perlindungan keamanan dari serangan CSRF</li>
                  <li>• <strong>supabase-auth:</strong> Manajemen autentikasi Supabase</li>
                </ul>
              </div>

              <div className="p-6 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Settings className="w-5 h-5 text-blue-400" />
                  Cookies Fungsional (Opsional)
                </h3>
                <p className="text-white/70 mb-3">
                  Cookies yang meningkatkan pengalaman pengguna dengan mengingat preferensi.
                </p>
                <ul className="text-white/60 space-y-1 text-sm ml-4">
                  <li>• <strong>theme-preference:</strong> Menyimpan pilihan tema (dark/light)</li>
                  <li>• <strong>language-setting:</strong> Bahasa yang dipilih pengguna</li>
                  <li>• <strong>dashboard-layout:</strong> Tata letak dashboard yang dipilih</li>
                  <li>• <strong>notification-settings:</strong> Preferensi notifikasi</li>
                </ul>
              </div>

              <div className="p-6 bg-green-500/20 border border-green-500/30 rounded-lg">
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Eye className="w-5 h-5 text-green-400" />
                  Cookies Analitik (Opsional)
                </h3>
                <p className="text-white/70 mb-3">
                  Cookies yang membantu kami memahami penggunaan website untuk perbaikan.
                </p>
                <ul className="text-white/60 space-y-1 text-sm ml-4">
                  <li>• <strong>_ga:</strong> Google Analytics - mengidentifikasi pengguna unik</li>
                  <li>• <strong>_gid:</strong> Google Analytics - mengidentifikasi sesi</li>
                  <li>• <strong>usage-stats:</strong> Statistik penggunaan fitur internal</li>
                  <li>• <strong>performance-metrics:</strong> Metrik performa website</li>
                </ul>
              </div>

              <div className="p-6 bg-purple-500/20 border border-purple-500/30 rounded-lg">
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Globe className="w-5 h-5 text-purple-400" />
                  Cookies Marketing (Opsional)
                </h3>
                <p className="text-white/70 mb-3">
                  Cookies untuk personalisasi konten dan iklan yang relevan.
                </p>
                <ul className="text-white/60 space-y-1 text-sm ml-4">
                  <li>• <strong>fb-pixel:</strong> Facebook Pixel untuk tracking konversi</li>
                  <li>• <strong>google-ads:</strong> Google Ads untuk remarketing</li>
                  <li>• <strong>user-segment:</strong> Segmentasi pengguna untuk konten</li>
                  <li>• <strong>campaign-source:</strong> Sumber kampanye marketing</li>
                </ul>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="tujuan-penggunaan"
            {...getSectionMotionProps(0.4)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Database className="w-6 h-6 text-green-400" />
              <h2 className="text-2xl font-bold text-white">3. Tujuan Penggunaan Cookies</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-semibold text-white mb-2"> Keamanan & Autentikasi</h4>
                  <ul className="text-sm space-y-1 ml-4">
                    <li>• Menjaga sesi login tetap aman</li>
                    <li>• Mencegah serangan CSRF</li>
                    <li>• Verifikasi identitas pengguna</li>
                    <li>• Deteksi aktivitas mencurigakan</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-semibold text-white mb-2"> Fungsionalitas</h4>
                  <ul className="text-sm space-y-1 ml-4">
                    <li>• Menyimpan preferensi pengguna</li>
                    <li>• Mengingat pengaturan dashboard</li>
                    <li>• Menjaga konsistensi UI/UX</li>
                    <li>• Optimasi performa loading</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-semibold text-white mb-2"> Analitik & Perbaikan</h4>
                  <ul className="text-sm space-y-1 ml-4">
                    <li>• Memahami pola penggunaan</li>
                    <li>• Mengidentifikasi masalah teknis</li>
                    <li>• Optimasi fitur berdasarkan data</li>
                    <li>• Meningkatkan pengalaman pengguna</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-semibold text-white mb-2"> Personalisasi</h4>
                  <ul className="text-sm space-y-1 ml-4">
                    <li>• Konten yang relevan</li>
                    <li>• Rekomendasi fitur</li>
                    <li>• Notifikasi yang tepat sasaran</li>
                    <li>• Pengalaman yang disesuaikan</li>
                  </ul>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="cookies-pihak-ketiga"
            {...getSectionMotionProps(0.5)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Globe className="w-6 h-6 text-purple-400" />
              <h2 className="text-2xl font-bold text-white">4. Cookies Pihak Ketiga</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>
                Kami menggunakan layanan pihak ketiga yang dapat menempatkan cookies di perangkat Anda:
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Supabase</h4>
                  <p className="text-sm mb-2">Database dan autentikasi</p>
                  <ul className="text-xs space-y-1">
                    <li>• sb-auth-token</li>
                    <li>• sb-refresh-token</li>
                  </ul>
                  <a href="https://supabase.com/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Google Analytics</h4>
                  <p className="text-sm mb-2">Analitik website</p>
                  <ul className="text-xs space-y-1">
                    <li>• _ga, _gid, _gat</li>
                    <li>• _ga_[container-id]</li>
                  </ul>
                  <a href="https://policies.google.com/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Cloudflare</h4>
                  <p className="text-sm mb-2">CDN dan keamanan</p>
                  <ul className="text-xs space-y-1">
                    <li>• __cflb, __cf_bm</li>
                    <li>• cf_clearance</li>
                  </ul>
                  <a href="https://www.cloudflare.com/privacy/" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Sekalipay</h4>
                  <p className="text-sm mb-2">Payment gateway</p>
                  <ul className="text-xs space-y-1">
                    <li>• payment-session</li>
                    <li>• transaction-id</li>
                  </ul>
                  <a href="https://sekalipay.com/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="kontrol-cookies"
            {...getSectionMotionProps(0.6)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Settings className="w-6 h-6 text-yellow-400" />
              <h2 className="text-2xl font-bold text-white">5. Kontrol Cookies</h2>
            </div>

            <div className="text-white/70 space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-white mb-3">Pengaturan Browser</h3>
                <p className="mb-4">
                  Anda dapat mengontrol cookies melalui pengaturan browser:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                    <h4 className="font-semibold text-white mb-2">Chrome</h4>
                    <p className="text-sm">Settings {'>'} Privacy and Security {'>'} Cookies and other site data</p>
                  </div>
                  <div className="p-4 bg-orange-500/20 border border-orange-500/30 rounded-lg">
                    <h4 className="font-semibold text-white mb-2">Firefox</h4>
                    <p className="text-sm">Options {'>'} Privacy & Security {'>'} Cookies and Site Data</p>
                  </div>
                  <div className="p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                    <h4 className="font-semibold text-white mb-2">Safari</h4>
                    <p className="text-sm">Preferences {'>'} Privacy {'>'} Manage Website Data</p>
                  </div>
                  <div className="p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                    <h4 className="font-semibold text-white mb-2">Edge</h4>
                    <p className="text-sm">Settings {'>'} Cookies and site permissions {'>'} Cookies and site data</p>
                  </div>
                </div>
              </div>

              <div className="p-4 bg-yellow-500/20 border border-yellow-500/30 rounded-lg">
                <h4 className="font-semibold text-white mb-2">Dampak Menonaktifkan Cookies</h4>
                <ul className="text-sm space-y-1">
                  <li>• Anda harus login ulang setiap kali mengunjungi website</li>
                  <li>• Preferensi dan pengaturan tidak akan tersimpan</li>
                  <li>• Beberapa fitur mungkin tidak berfungsi dengan baik</li>
                  <li>• Pengalaman pengguna menjadi kurang optimal</li>
                </ul>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="teknologi-lain"
            {...getSectionMotionProps(0.7)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Eye className="w-6 h-6 text-red-400" />
              <h2 className="text-2xl font-bold text-white">6. Teknologi Pelacakan Lain</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>
                Selain cookies, kami juga menggunakan teknologi pelacakan lain:
              </p>

              <div className="space-y-4">
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Local Storage</h4>
                  <p className="text-sm">
                    Menyimpan data aplikasi secara lokal di browser untuk performa yang lebih baik.
                    Data ini tidak dikirim ke server secara otomatis.
                  </p>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Session Storage</h4>
                  <p className="text-sm">
                    Menyimpan data sementara selama sesi browser aktif.
                    Data akan hilang ketika tab atau browser ditutup.
                  </p>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Web Beacons</h4>
                  <p className="text-sm">
                    Pixel transparan kecil yang membantu menganalisis efektivitas email dan konten.
                    Digunakan untuk tracking pembukaan email dan interaksi.
                  </p>
                </div>

                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Fingerprinting</h4>
                  <p className="text-sm">
                    Teknik identifikasi perangkat berdasarkan konfigurasi browser dan sistem.
                    Digunakan untuk keamanan dan deteksi penipuan.
                  </p>
                </div>
              </div>
            </div>
          </motion.section>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.8 }}
          className="mt-12"
        >
          <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8 text-center">
            <h3 className="text-xl font-bold text-white mb-4">Pertanyaan tentang Cookies?</h3>
            <p className="text-white/70 mb-6">
              Tim kami siap membantu menjelaskan penggunaan cookies dan cara mengontrolnya.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <Link
                href="/privacy"
                className="text-orange-400 hover:text-orange-300 transition-colors font-medium"
              >
                Kebijakan Privasi
              </Link>
              <span className="text-white/30 hidden sm:block">•</span>
              <Link
                href="/terms"
                className="text-purple-400 hover:text-purple-300 transition-colors font-medium"
              >
                Syarat & Ketentuan
              </Link>
              <span className="text-white/30 hidden sm:block">•</span>
              <Link
                href="/"
                className="text-white/70 hover:text-white transition-colors"
              >
                Kembali ke Beranda
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
