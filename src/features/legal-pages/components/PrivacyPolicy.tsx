'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { Shield, Lock, Eye, Database, Mail, Phone, CreditCard, Bot, Users, FileText } from 'lucide-react'

type TocItem = {
  href: string
  label: string
}

const PAGE_BACKGROUND_CLASS = 'min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900'
const CONTENT_WRAPPER_CLASS = 'relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16'
const CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8'
const NAV_CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6 mb-8'
const NAV_LINK_CLASS = 'text-blue-400 hover:text-blue-300 transition-colors'

const LAST_UPDATED_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
}

const TOC_ITEMS: TocItem[] = [
  { href: '#informasi-dikumpulkan', label: '1. Informasi yang Kami Kumpulkan' },
  { href: '#penggunaan-informasi', label: '2. Penggunaan Informasi' },
  { href: '#pembagian-informasi', label: '3. Pembagian Informasi' },
  { href: '#keamanan-data', label: '4. Keamanan Data' },
  { href: '#hak-pengguna', label: '5. Hak Pengguna' },
  { href: '#cookies', label: '6. Cookies & Teknologi Pelacakan' },
  { href: '#pihak-ketiga', label: '7. Layanan Pihak Ketiga' },
  { href: '#kontak', label: '8. Hubungi Kami' },
]

function getSectionMotionProps(delay: number) {
  return {
    initial: { opacity: 0, y: 30 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, delay },
  }
}

export function PrivacyPolicy() {
  return (
    <div className={PAGE_BACKGROUND_CLASS}>
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl" />
      </div>

      <div className={CONTENT_WRAPPER_CLASS}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="bg-gradient-to-br from-blue-500 to-blue-600 w-16 h-16 rounded-2xl flex items-center justify-center">
              <Shield className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-white">
              Kebijakan Privasi
            </h1>
          </div>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Kami berkomitmen melindungi privasi dan keamanan data pribadi Anda.
            Kebijakan ini menjelaskan bagaimana kami mengumpulkan, menggunakan, dan melindungi informasi Anda.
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
            id="informasi-dikumpulkan"
            {...getSectionMotionProps(0.2)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Database className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">1. Informasi yang Kami Kumpulkan</h2>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Users className="w-5 h-5 text-green-400" />
                  Informasi Pribadi
                </h3>
                <ul className="text-white/70 space-y-2 ml-7">
                  <li>• <strong>Data Akun:</strong> Nama lengkap, alamat email, nomor telepon</li>
                  <li>• <strong>Data Profil:</strong> Avatar, nama perusahaan, preferensi notifikasi</li>
                  <li>• <strong>Data Perbankan:</strong> Nama bank, nomor rekening, nama pemilik rekening (untuk pembayaran)</li>
                  <li>• <strong>Data Telegram:</strong> User ID, username, chat ID (untuk integrasi bot)</li>
                </ul>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Bot className="w-5 h-5 text-purple-400" />
                  Informasi Bot & Toko
                </h3>
                <ul className="text-white/70 space-y-2 ml-7">
                  <li>• <strong>Data Bot:</strong> Token Telegram, nama bot, username, pengaturan webhook</li>
                  <li>• <strong>Data Toko:</strong> Nama toko, deskripsi, logo, banner, produk digital</li>
                  <li>• <strong>Data Transaksi:</strong> Riwayat pesanan, metode pembayaran, status pembayaran</li>
                  <li>• <strong>Data Pelanggan:</strong> Informasi pelanggan toko Anda (nama, Telegram ID, riwayat pembelian)</li>
                </ul>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                  <Eye className="w-5 h-5 text-yellow-400" />
                  Informasi Teknis
                </h3>
                <ul className="text-white/70 space-y-2 ml-7">
                  <li>• <strong>Log Aktivitas:</strong> Waktu login, IP address, browser, perangkat</li>
                  <li>• <strong>Data Penggunaan:</strong> Fitur yang digunakan, statistik bot, performa toko</li>
                  <li>• <strong>Cookies:</strong> Session cookies, preferensi pengguna, data autentikasi</li>
                </ul>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="penggunaan-informasi"
            {...getSectionMotionProps(0.3)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <FileText className="w-6 h-6 text-green-400" />
              <h2 className="text-2xl font-bold text-white">2. Penggunaan Informasi</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Kami menggunakan informasi yang dikumpulkan untuk:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Menyediakan Layanan:</strong> Menjalankan bot Telegram, memproses transaksi, mengelola toko digital</li>
                <li>• <strong>Autentikasi & Keamanan:</strong> Verifikasi identitas, mencegah penipuan, melindungi akun</li>
                <li>• <strong>Komunikasi:</strong> Mengirim notifikasi penting, update layanan, dukungan pelanggan</li>
                <li>• <strong>Pembayaran:</strong> Memproses pembayaran langganan, transfer saldo, refund</li>
                <li>• <strong>Analitik:</strong> Meningkatkan layanan, menganalisis penggunaan, optimasi performa</li>
                <li>• <strong>Kepatuhan Hukum:</strong> Memenuhi kewajiban hukum, merespons permintaan otoritas</li>
              </ul>
            </div>
          </motion.section>

          <motion.section
            id="pembagian-informasi"
            {...getSectionMotionProps(0.4)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Users className="w-6 h-6 text-orange-400" />
              <h2 className="text-2xl font-bold text-white">3. Pembagian Informasi</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Kami <strong>TIDAK</strong> menjual data pribadi Anda. Kami hanya membagikan informasi dalam situasi berikut:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Penyedia Layanan:</strong> Supabase (database), Sekalipay (payment gateway), Cloudflare (CDN & security)</li>
                <li>• <strong>Telegram API:</strong> Untuk menjalankan bot dan mengirim pesan (sesuai ToS Telegram)</li>
                <li>• <strong>Kewajiban Hukum:</strong> Jika diwajibkan oleh hukum atau perintah pengadilan</li>
                <li>• <strong>Persetujuan Anda:</strong> Dengan persetujuan eksplisit dari Anda</li>
                <li>• <strong>Keamanan:</strong> Untuk melindungi hak, properti, atau keselamatan kami dan pengguna lain</li>
              </ul>
            </div>
          </motion.section>

          <motion.section
            id="keamanan-data"
            {...getSectionMotionProps(0.5)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Lock className="w-6 h-6 text-red-400" />
              <h2 className="text-2xl font-bold text-white">4. Keamanan Data</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Kami menerapkan langkah-langkah keamanan tingkat industri:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Enkripsi:</strong> Data sensitif dienkripsi menggunakan AES-256-GCM</li>
                <li>• <strong>HTTPS/SSL:</strong> Semua komunikasi dienkripsi dengan TLS 1.3</li>
                <li>• <strong>Row Level Security (RLS):</strong> Isolasi data antar pengguna di database</li>
                <li>• <strong>Autentikasi Multi-Faktor:</strong> Verifikasi email dan Captcha</li>
                <li>• <strong>Monitoring:</strong> Pemantauan aktivitas mencurigakan 24/7</li>
                <li>• <strong>Backup:</strong> Backup data reguler dengan enkripsi</li>
                <li>• <strong>Audit:</strong> Log aktivitas untuk audit keamanan</li>
              </ul>
            </div>
          </motion.section>

          <motion.section
            id="hak-pengguna"
            {...getSectionMotionProps(0.6)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Shield className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">5. Hak Pengguna</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Sesuai dengan peraturan perlindungan data, Anda memiliki hak:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Akses:</strong> Melihat data pribadi yang kami simpan tentang Anda</li>
                <li>• <strong>Koreksi:</strong> Memperbarui atau memperbaiki data yang tidak akurat</li>
                <li>• <strong>Penghapusan:</strong> Meminta penghapusan data pribadi Anda</li>
                <li>• <strong>Portabilitas:</strong> Mendapatkan salinan data Anda dalam format yang dapat dibaca</li>
                <li>• <strong>Pembatasan:</strong> Membatasi pemrosesan data pribadi Anda</li>
                <li>• <strong>Keberatan:</strong> Menolak pemrosesan data untuk tujuan tertentu</li>
                <li>• <strong>Penarikan Persetujuan:</strong> Menarik persetujuan kapan saja</li>
              </ul>
              <p className="mt-4 p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                <strong>Cara Menggunakan Hak Anda:</strong> Hubungi kami melalui email atau live chat.
                Kami akan merespons dalam 30 hari kerja.
              </p>
            </div>
          </motion.section>

          <motion.section
            id="cookies"
            {...getSectionMotionProps(0.7)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Eye className="w-6 h-6 text-purple-400" />
              <h2 className="text-2xl font-bold text-white">6. Cookies & Teknologi Pelacakan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Kami menggunakan cookies dan teknologi serupa untuk:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Cookies Esensial:</strong> Autentikasi, keamanan, fungsi dasar website</li>
                <li>• <strong>Cookies Preferensi:</strong> Menyimpan pengaturan dan preferensi Anda</li>
                <li>• <strong>Cookies Analitik:</strong> Memahami penggunaan website untuk perbaikan</li>
                <li>• <strong>Session Storage:</strong> Data sementara selama sesi browsing</li>
              </ul>
              <p className="mt-4 p-4 bg-yellow-500/20 border border-yellow-500/30 rounded-lg">
                <strong>Kontrol Cookies:</strong> Anda dapat mengatur preferensi cookies di browser Anda.
                Namun, menonaktifkan cookies tertentu dapat mempengaruhi fungsi website.
              </p>
            </div>
          </motion.section>

          <motion.section
            id="pihak-ketiga"
            {...getSectionMotionProps(0.8)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <CreditCard className="w-6 h-6 text-green-400" />
              <h2 className="text-2xl font-bold text-white">7. Layanan Pihak Ketiga</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Kami berintegrasi dengan layanan pihak ketiga berikut:</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Supabase</h4>
                  <p className="text-sm">Database dan autentikasi</p>
                  <a href="https://supabase.com/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Sekalipay</h4>
                  <p className="text-sm">Payment gateway</p>
                  <a href="https://sekalipay.com/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Telegram</h4>
                  <p className="text-sm">Bot API dan messaging</p>
                  <a href="https://telegram.org/privacy" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>
                <div className="p-4 bg-slate-700/30 rounded-lg">
                  <h4 className="font-semibold text-white mb-2">Cloudflare</h4>
                  <p className="text-sm">CDN dan keamanan</p>
                  <a href="https://www.cloudflare.com/privacy/" className="text-blue-400 text-xs hover:underline">Privacy Policy</a>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="kontak"
            {...getSectionMotionProps(0.9)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Mail className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">8. Hubungi Kami</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>Jika Anda memiliki pertanyaan tentang kebijakan privasi ini atau ingin menggunakan hak Anda:</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                <div className="flex items-center gap-3">
                  <Mail className="w-5 h-5 text-blue-400" />
                  <div>
                    <div className="font-semibold text-white">Email</div>
                    <div className="text-sm">{process.env.NEXT_PUBLIC_PRIVACY_EMAIL || 'privacy@runcubesapps.id'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-green-400" />
                  <div>
                    <div className="font-semibold text-white">Live Chat</div>
                    <div className="text-sm">24/7 Support</div>
                  </div>
                </div>
              </div>
              <p className="mt-6 p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                <strong>Waktu Respons:</strong> Kami berkomitmen merespons pertanyaan privasi dalam 30 hari kerja.
                Untuk pertanyaan mendesak, gunakan live chat untuk respons lebih cepat.
              </p>
            </div>
          </motion.section>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 1.0 }}
          className="mt-12 text-center"
        >
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link
              href="/terms"
              className="text-blue-400 hover:text-blue-300 transition-colors font-medium"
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
        </motion.div>
      </div>
    </div>
  )
}
