import React, { useState } from 'react';
import { Globe, Landmark, LogOut, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

const HERO_IMAGE = '/src/assets/images/ismail_town_estate_1798223568577.jpg';

export function LoginScreen() {
  const { user, accessState, authError, signInWithGoogle, logout, refreshAccess } = useAuth();
  const { t, lang, toggleLang } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex items-stretch">
      {/* Visual Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-[#0C4128]">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Ismail Town Entrance Boulevard"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#0F5132] via-[#0C4128] to-[#082E1C] flex items-center justify-center p-12">
            <Landmark className="w-24 h-24 text-emerald-100/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />
        <div className="absolute bottom-0 inset-x-0 p-10 text-white">
          <p className="text-sm font-medium text-emerald-200 mb-2">
            {lang === 'ur' ? 'اسماعیل ٹاؤن ہاؤسنگ سوسائٹی' : 'Ismail Town Housing Society'}
          </p>
          <h2 className="text-3xl font-semibold leading-tight text-balance max-w-md mb-3">
            {t('appFullTitle')}
          </h2>
          <p className="text-sm text-white/80 max-w-md leading-relaxed">
            {lang === 'ur'
              ? 'روزمرہ کھاتوں، معاہدوں، تنخواہوں، رسیدوں اور بقایا جات کا شفاف، محفوظ اور دو لسانی نظام۔'
              : 'Transparent double-entry clarity for daily accounts, contractor commitments, staff payroll, receipts, and society receivables.'}
          </p>
        </div>
      </div>

      {/* Form Panel */}
      <div className="w-full lg:w-1/2 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0F5132] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <span className="font-semibold text-slate-900 text-base whitespace-nowrap shrink-0">
              {t('appFullTitle')}
            </span>
          </div>

          <button
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            {t('languageToggle')}
          </button>
        </div>

        <div className="max-w-md w-full mx-auto my-12">
          {accessState === 'unauthorized' ? (
            <div className="space-y-5">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-slate-900 mb-2">
                  {t('unauthorizedTitle')}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed mb-3">
                  {t('unauthorizedDesc')}
                </p>
                <p className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all">
                  {user?.email}
                </p>
              </div>
              <p className="text-sm text-slate-600">{t('unauthorizedAction')}</p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => void refreshAccess()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  {lang === 'ur' ? 'دوبارہ چیک کریں' : 'Check Again'}
                </button>
                <button
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  {t('signOut')}
                </button>
              </div>
            </div>
          ) : accessState === 'unverified' ? (
            <div className="space-y-5">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-slate-900 mb-2">
                  {t('unverifiedTitle')}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {t('unverifiedDesc')}
                </p>
              </div>
              <button
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                {t('signOut')}
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-medium text-[#0F5132] mb-2">
                  {lang === 'ur' ? 'محفوظ ایڈمن پورٹل' : 'Secure Ledger Portal'}
                </p>
                <h1 className="text-3xl font-semibold text-slate-900 tracking-tight text-balance mb-3">
                  {t('loginHeading')}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {t('loginDesc')}
                </p>
              </div>

              {authError && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {authError}
                </div>
              )}

              <button
                onClick={() => void handleSignIn()}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60 transition-colors min-h-[46px]"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {signingIn ? t('loading') : t('signIn')}
                </span>
              </button>

              <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-start gap-2">
                <span className="leading-relaxed">{t('adminNote')}</span>
              </div>
            </div>
          )}
        </div>

        <div className="text-xs text-slate-400 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <span>© {new Date().getFullYear()} {t('appFullTitle')}</span>
          <span>EN · اردو</span>
        </div>
      </div>
    </div>
  );
}
