'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Database } from 'lucide-react';

interface ConsoleBootScreenProps {
  label: string;
  sublabel?: string;
}

/**
 * Full-screen boot loader modeled after vzdashboard's calm centered brand splash:
 * always renders immediately visible at full opacity from frame 0 (no invisible
 * SSR fade-in blank screen) while animating only the orbital ring and sweep bar.
 */
export function ConsoleBootScreen({ label, sublabel }: ConsoleBootScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="console-boot-screen"
      className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-6 text-slate-900 dark:bg-[#0B0D11] dark:text-[#F3F4F6]"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center">
          {/* Calm orbital spinner ring */}
          <motion.span
            aria-hidden="true"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1.35, ease: 'linear' }}
            className="absolute inset-0 rounded-2xl border-2 border-slate-200/90 border-t-[#2563EB] dark:border-[#1E2330] dark:border-t-[#60A5FA]"
          />
          {/* Centered NurDB Brand Mark */}
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
            <Database className="h-5 w-5" />
          </span>
        </div>

        <div className="text-center">
          <p className="font-display text-sm font-semibold tracking-tight text-slate-800 dark:text-[#E8EAED]">
            {label}
          </p>
          {sublabel && (
            <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              {sublabel}
            </p>
          )}
        </div>

        {/* Minimal indeterminate sweep bar */}
        <div className="h-1 w-36 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1A1F2B]">
          <motion.div
            aria-hidden="true"
            initial={{ x: '-100%' }}
            animate={{ x: '220%' }}
            transition={{ repeat: Infinity, duration: 1.25, ease: [0.4, 0, 0.2, 1] }}
            className="h-full w-1/2 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
          />
        </div>
      </div>
    </div>
  );
}
