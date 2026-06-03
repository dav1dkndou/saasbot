'use client';

import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { RegisterForm } from '../../../features/auth-register/components/RegisterForm';
import { Bot, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { usePublicSystemSettings } from '@/features/system-setting';

export default function RegisterPage() {
  const { getSetting } = usePublicSystemSettings();
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  const toSafeString = (value: unknown) => (typeof value === 'string' ? value : '');

  const siteName = useMemo(() => getSetting('site_name', 'RuncubesApps'), [getSetting]);
  const logoUrl = useMemo(() => {
    const navbarLogo = toSafeString(getSetting('navbar_logo'));
    const sidebarLogo = toSafeString(getSetting('sidebar_logo'));
    const resolved = (navbarLogo || sidebarLogo || '').trim();
    return resolved || null;
  }, [getSetting]);

  const showImageLogo = Boolean(logoUrl) && !logoLoadFailed;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-500/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-slate-600/30 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-400/10 rounded-full blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5 }}
        className="absolute top-4 left-4 md:top-6 md:left-6"
      >
        <Link
          href="/"
          className="group inline-flex items-center gap-2 text-white/80 hover:text-blue-300 transition-colors p-2 md:p-0 rounded-md md:rounded-none hover:bg-white/10 md:hover:bg-transparent"
        >
          <ArrowLeft className="w-4 h-4 md:w-5 md:h-5 group-hover:-translate-x-1 transition-transform" />
          <span className="text-sm md:text-base">Kembali</span>
        </Link>
      </motion.div>

      <div className="relative z-10 w-full max-w-lg mt-10">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-8"
        >
          <div className="flex items-center justify-center mb-6">
            {showImageLogo ? (
              <div className="bg-gradient-to-br from-blue-500 to-blue-600 p-3 rounded-2xl">
                <Image
                  width={32}
                  height={32}
                  src={logoUrl as string}
                  alt="Logo"
                  className="w-8 h-8 object-contain"
                  onError={() => setLogoLoadFailed(true)}
                />
              </div>
            ) : (
              <div className="bg-gradient-to-br from-blue-500 to-blue-600 p-3 rounded-2xl">
                <Bot className="w-8 h-8 text-white" />
              </div>
            )}
          </div>

          <h1 className="text-3xl md:text-4xl font-bold text-white mb-4">
            Join{' '}
            <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
              {siteName}
            </span>
          </h1>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          <RegisterForm />
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="mt-8 text-center"
        >
          <p className="text-white/60 text-sm mb-4">
            Sudah punya akun?{' '}
            <Link href="/auth/login" className="text-blue-400 hover:text-blue-300 font-semibold">
              Login di sini
            </Link>
          </p>
          <div className="flex items-center justify-center gap-6 text-sm">
            <Link href="/privacy" className="text-white/60 hover:text-blue-300 transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="text-white/60 hover:text-blue-300 transition-colors">
              Terms of Service
            </Link>
          </div>
        </motion.div>
      </div>

      <motion.div
        animate={{
          y: [0, -20, 0],
          rotate: [0, 5, 0]
        }}
        transition={{
          duration: 4,
          repeat: Infinity,
          ease: 'easeInOut'
        }}
        className="absolute top-20 right-20 bg-gradient-to-br from-blue-500/20 to-blue-600/20 backdrop-blur-sm border border-white/10 rounded-2xl p-4 hidden lg:block"
      >
        <div className="text-center">
          <div className="text-white text-sm font-semibold">Trial 7 Hari</div>
          <div className="text-white/60 text-xs">New Users</div>
        </div>
      </motion.div>

      <motion.div
        animate={{
          y: [0, 15, 0],
          rotate: [0, -3, 0]
        }}
        transition={{
          duration: 3,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: 1
        }}
        className="absolute bottom-20 left-20 bg-gradient-to-br from-blue-500/20 to-blue-600/20 backdrop-blur-sm border border-white/10 rounded-2xl p-4 hidden lg:block"
      >
        <div className="text-center">
          <div className="text-white text-sm font-semibold">Setup Mudah</div>
          <div className="text-white/60 text-xs">3 Menit</div>
        </div>
      </motion.div>
    </div>
  );
}
