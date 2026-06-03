'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { FileText, AlertTriangle, CreditCard, Bot, Shield, Users, Gavel, Clock } from 'lucide-react'

type TocItem = {
  href: string
  label: string
}

const PAGE_BACKGROUND_CLASS = 'min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900'
const CONTENT_WRAPPER_CLASS = 'relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16'
const CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8'
const NAV_CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6 mb-8'
const NAV_LINK_CLASS = 'text-purple-400 hover:text-purple-300 transition-colors'

const LAST_UPDATED_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
}

const TOC_ITEMS: TocItem[] = [
  { href: '#penerimaan', label: '1. Penerimaan Syarat' },
  { href: '#layanan', label: '2. Deskripsi Layanan' },
  { href: '#akun', label: '3. Akun Pengguna' },
  { href: '#pembayaran', label: '4. Pembayaran & Langganan' },
  { href: '#penggunaan', label: '5. Aturan Penggunaan' },
  { href: '#konten', label: '6. Konten & Hak Kekayaan' },
  { href: '#tanggung-jawab', label: '7. Tanggung Jawab' },
  { href: '#pemutusan', label: '8. Pemutusan Layanan' },
]

function getSectionMotionProps(delay: number) {
  return {
    initial: { opacity: 0, y: 30 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, delay },
  }
}

export function TermsOfService() {
  return (
    <div className={PAGE_BACKGROUND_CLASS}>
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl" />
      </div>

      <div className={CONTENT_WRAPPER_CLASS}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="bg-gradient-to-br from-purple-500 to-purple-600 w-16 h-16 rounded-2xl flex items-center justify-center">
              <FileText className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-white">
              Syarat & Ketentuan
            </h1>
          </div>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Syarat dan ketentuan penggunaan platform RuncubesApps untuk layanan bot Telegram dan toko digital.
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
            id="penerimaan"
            {...getSectionMotionProps(0.2)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Gavel className="w-6 h-6 text-purple-400" />
              <h2 className="text-2xl font-bold text-white">1. Penerimaan Syarat</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>
                Dengan mengakses dan menggunakan platform RuncubesApps, Anda setuju untuk terikat dengan
                syarat dan ketentuan ini. Jika Anda tidak setuju dengan syarat ini, mohon tidak menggunakan layanan kami.
              </p>
              <div className="p-4 bg-yellow-500/20 border border-yellow-500/30 rounded-lg">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-yellow-400 mt-0.5" />
                  <div>
                    <strong className="text-yellow-400">Penting:</strong>
                    <p className="text-sm mt-1">
                      Syarat ini dapat berubah sewaktu-waktu. Perubahan akan diberitahukan melalui email
                      atau notifikasi di platform. Penggunaan berkelanjutan setelah perubahan dianggap sebagai persetujuan.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="layanan"
            {...getSectionMotionProps(0.3)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Bot className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">2. Deskripsi Layanan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>RuncubesApps menyediakan platform untuk:</p>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Bot Telegram Otomatis:</strong> Pembuatan dan pengelolaan bot untuk toko digital</li>
                <li>• <strong>Sistem Pembayaran:</strong> Integrasi dengan gateway pembayaran (QRIS, Bank Transfer)</li>
                <li>• <strong>Manajemen Produk:</strong> Upload, kategorisasi, dan distribusi produk digital</li>
                <li>• <strong>Dashboard Analytics:</strong> Laporan penjualan dan statistik performa</li>
                <li>• <strong>Customer Support:</strong> Dukungan teknis dan bantuan penggunaan</li>
              </ul>

              <div className="mt-6 p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                <h4 className="font-semibold text-white mb-2">Ketersediaan Layanan</h4>
                <p className="text-sm">
                  Kami berusaha menjaga uptime 99.9%, namun tidak menjamin layanan akan tersedia 24/7
                  tanpa gangguan. Maintenance terjadwal akan diberitahukan sebelumnya.
                </p>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="akun"
            {...getSectionMotionProps(0.4)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Users className="w-6 h-6 text-green-400" />
              <h2 className="text-2xl font-bold text-white">3. Akun Pengguna</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <h3 className="text-lg font-semibold text-white">Registrasi Akun</h3>
              <ul className="space-y-2 ml-4">
                <li>• Anda harus berusia minimal 18 tahun atau memiliki izin wali</li>
                <li>• Informasi yang diberikan harus akurat dan terkini</li>
                <li>• Satu orang hanya boleh memiliki satu akun aktif</li>
                <li>• Verifikasi email diperlukan untuk aktivasi akun</li>
              </ul>

              <h3 className="text-lg font-semibold text-white mt-6">Keamanan Akun</h3>
              <ul className="space-y-2 ml-4">
                <li>• Anda bertanggung jawab menjaga kerahasiaan password</li>
                <li>• Segera laporkan jika akun Anda diakses tanpa izin</li>
                <li>• Kami tidak bertanggung jawab atas kerugian akibat kelalaian keamanan Anda</li>
                <li>• Gunakan password yang kuat dan unik</li>
              </ul>
            </div>
          </motion.section>

          <motion.section
            id="pembayaran"
            {...getSectionMotionProps(0.5)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <CreditCard className="w-6 h-6 text-yellow-400" />
              <h2 className="text-2xl font-bold text-white">4. Pembayaran & Langganan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <h3 className="text-lg font-semibold text-white">Paket Langganan</h3>
              <ul className="space-y-2 ml-4">
                <li>• <strong>Trial Gratis:</strong> 7 hari untuk semua paket</li>
                <li>• <strong>Basic Plan:</strong> Rp 30.000/bulan - 1 bot, 10.000 transaksi</li>
                <li>• <strong>Pro Plan:</strong> Rp 80.000/bulan - 3 bot, unlimited transaksi</li>
                <li>• Harga dapat berubah dengan pemberitahuan 30 hari sebelumnya</li>
              </ul>

              <h3 className="text-lg font-semibold text-white mt-6">Kebijakan Pembayaran</h3>
              <ul className="space-y-2 ml-4">
                <li>• Pembayaran dilakukan di muka (prepaid)</li>
                <li>• Auto-renewal dapat diaktifkan/dinonaktifkan di dashboard</li>
                <li>• Gagal bayar akan menyebabkan suspend layanan setelah 7 hari</li>
                <li>• Refund hanya berlaku dalam 7 hari pertama langganan</li>
              </ul>

              <div className="mt-6 p-4 bg-red-500/20 border border-red-500/30 rounded-lg">
                <h4 className="font-semibold text-white mb-2">Kebijakan Refund</h4>
                <p className="text-sm">
                  Refund 100% jika dibatalkan dalam 7 hari pertama. Setelah itu, tidak ada refund
                  untuk sisa periode langganan. Pelanggaran ToS tidak berhak mendapat refund.
                </p>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="penggunaan"
            {...getSectionMotionProps(0.6)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Shield className="w-6 h-6 text-red-400" />
              <h2 className="text-2xl font-bold text-white">5. Aturan Penggunaan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <h3 className="text-lg font-semibold text-white">Penggunaan yang Diizinkan</h3>
              <ul className="space-y-2 ml-4">
                <li>• Menjual produk digital legal (software, ebook, course, dll)</li>
                <li>• Menggunakan bot untuk customer service dan otomasi penjualan</li>
                <li>• Mengintegrasikan dengan sistem pembayaran yang disediakan</li>
                <li>• Menggunakan fitur analytics untuk optimasi bisnis</li>
              </ul>

              <h3 className="text-lg font-semibold text-white mt-6">Penggunaan yang Dilarang</h3>
              <ul className="space-y-2 ml-4">
                <li>• Menjual konten ilegal, bajakan, atau melanggar hak cipta</li>
                <li>• Spam, phishing, atau aktivitas penipuan</li>
                <li>• Menyebarkan malware, virus, atau kode berbahaya</li>
                <li>• Melanggar Terms of Service Telegram</li>
                <li>• Menggunakan bot untuk harassment atau cyberbullying</li>
                <li>• Menjual produk dewasa, judi, atau narkoba</li>
                <li>• Reverse engineering atau mencoba hack sistem</li>
              </ul>

              <div className="mt-6 p-4 bg-red-500/20 border border-red-500/30 rounded-lg">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-red-400 mt-0.5" />
                  <div>
                    <strong className="text-red-400">Peringatan:</strong>
                    <p className="text-sm mt-1">
                      Pelanggaran aturan dapat mengakibatkan suspend atau terminasi akun tanpa refund.
                      Kami berhak melaporkan aktivitas ilegal kepada pihak berwajib.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="konten"
            {...getSectionMotionProps(0.7)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <FileText className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-bold text-white">6. Konten & Hak Kekayaan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <h3 className="text-lg font-semibold text-white">Konten Anda</h3>
              <ul className="space-y-2 ml-4">
                <li>• Anda memiliki hak penuh atas konten yang Anda upload</li>
                <li>• Anda bertanggung jawab memastikan konten tidak melanggar hak pihak lain</li>
                <li>• Kami berhak menghapus konten yang melanggar aturan</li>
                <li>• Backup konten adalah tanggung jawab Anda</li>
              </ul>

              <h3 className="text-lg font-semibold text-white mt-6">Hak Kekayaan Kami</h3>
              <ul className="space-y-2 ml-4">
                <li>• Platform, kode, dan teknologi adalah milik RuncubesApps</li>
                <li>• Logo, merek dagang, dan desain dilindungi hak cipta</li>
                <li>• Dilarang menyalin, memodifikasi, atau mendistribusikan tanpa izin</li>
                <li>• API dan dokumentasi hanya untuk penggunaan yang sah</li>
              </ul>
            </div>
          </motion.section>

          <motion.section
            id="tanggung-jawab"
            {...getSectionMotionProps(0.8)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <AlertTriangle className="w-6 h-6 text-orange-400" />
              <h2 className="text-2xl font-bold text-white">7. Batasan Tanggung Jawab</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <p>
                Layanan disediakan &quot;sebagaimana adanya&quot; tanpa jaminan apapun. Kami tidak bertanggung jawab atas:
              </p>
              <ul className="space-y-2 ml-4">
                <li>• Kerugian finansial akibat downtime atau gangguan layanan</li>
                <li>• Kehilangan data akibat kesalahan pengguna atau force majeure</li>
                <li>• Tindakan pihak ketiga (Telegram, payment gateway, dll)</li>
                <li>• Kerugian akibat pelanggaran keamanan oleh pengguna</li>
                <li>• Perubahan kebijakan platform pihak ketiga</li>
              </ul>

              <div className="mt-6 p-4 bg-orange-500/20 border border-orange-500/30 rounded-lg">
                <h4 className="font-semibold text-white mb-2">Batas Ganti Rugi</h4>
                <p className="text-sm">
                  Dalam hal apapun, total ganti rugi kami tidak akan melebihi jumlah yang Anda bayarkan
                  untuk layanan dalam 12 bulan terakhir.
                </p>
              </div>
            </div>
          </motion.section>

          <motion.section
            id="pemutusan"
            {...getSectionMotionProps(0.9)}
            className={CARD_CLASS}
          >
            <div className="flex items-center gap-3 mb-6">
              <Clock className="w-6 h-6 text-red-400" />
              <h2 className="text-2xl font-bold text-white">8. Pemutusan Layanan</h2>
            </div>

            <div className="text-white/70 space-y-4">
              <h3 className="text-lg font-semibold text-white">Pemutusan oleh Pengguna</h3>
              <ul className="space-y-2 ml-4">
                <li>• Anda dapat membatalkan langganan kapan saja melalui dashboard</li>
                <li>• Layanan akan tetap aktif hingga akhir periode yang dibayar</li>
                <li>• Data akan dihapus 30 hari setelah berakhirnya langganan</li>
                <li>• Export data dapat dilakukan sebelum penghapusan</li>
              </ul>

              <h3 className="text-lg font-semibold text-white mt-6">Pemutusan oleh Kami</h3>
              <ul className="space-y-2 ml-4">
                <li>• Pelanggaran syarat dan ketentuan</li>
                <li>• Aktivitas ilegal atau merugikan</li>
                <li>• Gagal bayar lebih dari 30 hari</li>
                <li>• Penyalahgunaan sistem atau resources</li>
              </ul>

              <div className="mt-6 p-4 bg-blue-500/20 border border-blue-500/30 rounded-lg">
                <h4 className="font-semibold text-white mb-2">Proses Pemutusan</h4>
                <p className="text-sm">
                  Kami akan memberikan peringatan 7 hari sebelum pemutusan (kecuali untuk pelanggaran berat).
                  Anda memiliki kesempatan untuk memperbaiki masalah dalam periode ini.
                </p>
              </div>
            </div>
          </motion.section>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 1.0 }}
          className="mt-12"
        >
          <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-8 text-center">
            <h3 className="text-xl font-bold text-white mb-4">Pertanyaan tentang Syarat & Ketentuan?</h3>
            <p className="text-white/70 mb-6">
              Tim legal kami siap membantu menjelaskan syarat dan ketentuan ini.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <Link
                href="/privacy"
                className="text-purple-400 hover:text-purple-300 transition-colors font-medium"
              >
                Kebijakan Privasi
              </Link>
              <span className="text-white/30 hidden sm:block">•</span>
              <a
                href={`mailto:${process.env.NEXT_PUBLIC_LEGAL_EMAIL || 'legal@runcubesapps.id'}`}
                className="text-blue-400 hover:text-blue-300 transition-colors font-medium"
              >
                {process.env.NEXT_PUBLIC_LEGAL_EMAIL || 'legal@runcubesapps.id'}
              </a>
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
