import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { Truck } from 'lucide-react';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      key="stockwise-splash"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      onClick={onComplete}
      role="status"
      aria-label="Loading StockWise"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B111E] overflow-hidden cursor-pointer select-none"
    >
      {/* Subtle radial ambient glow */}
      <motion.div
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: [0, 0.9, 0.65], scale: [0.7, 1.15, 1] }}
        transition={{ duration: 1.8, ease: 'easeOut' }}
        className="pointer-events-none absolute h-[420px] w-[420px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(22,199,154,0.22) 0%, rgba(20,184,166,0.08) 42%, transparent 72%)',
        }}
      />

      {/* Subtle architectural grid lines */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      {/* Center Emblem */}
      <div className="relative flex flex-col items-center text-center px-6">
        <div className="relative flex items-center justify-center mb-6">
          {/* Animated outer ring */}
          <motion.span
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0, 0.6, 0], scale: [0.85, 1.45, 1.7] }}
            transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut' }}
            className="absolute h-24 w-24 rounded-2xl border border-[#16C79A]/50"
          />

          {/* Main Logo Tile */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-[#16C79A] text-[#0B111E] shadow-[0_0_50px_rgba(22,199,154,0.35)]"
          >
            <motion.div
              initial={{ x: -16, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <Truck className="h-10 w-10 stroke-[2.2]" />
            </motion.div>
          </motion.div>
        </div>

        {/* Wordmark */}
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.32, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white"
        >
          Stock<span className="text-[#16C79A]">Wise</span>
        </motion.h1>

        {/* Tagline */}
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.52, duration: 0.5, ease: 'easeOut' }}
          className="mt-2.5 text-sm sm:text-base text-slate-400 tracking-wide"
        >
          Voice-First Distribution, Van Inventory &amp; Khata Copilot
        </motion.p>

        {/* Progress Bar */}
        <div className="mt-8 w-56 sm:w-64 h-1 rounded-full bg-white/10 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 2.15, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: '0% 50%' }}
            className="h-full w-full rounded-full bg-gradient-to-r from-[#14B8A6] to-[#16C79A]"
          />
        </div>

        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.75, duration: 0.45 }}
          className="mt-3 text-[11px] text-slate-500 font-mono"
        >
          Preparing route ledger &amp; voice engine…
        </motion.span>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9, duration: 0.5 }}
          className="mt-6 text-xs text-slate-400"
        >
          Created by <span className="text-slate-200 font-semibold">Muhammad Aryan Ali</span>
        </motion.div>
      </div>
    </motion.div>
  );
};
