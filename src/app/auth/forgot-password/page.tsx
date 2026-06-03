'use client';

import { motion } from 'framer-motion';
import { ForgotPasswordForm } from '@/features/auth-forgot-password';

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <ForgotPasswordForm />
      </motion.div>
    </div>
  );
}
