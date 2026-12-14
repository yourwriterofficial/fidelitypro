import { useState, useEffect } from 'react';
import { Languages, Send, Check, X, RefreshCw, ChevronDown, ChevronUp, BookOpen } from 'lucide-react';
import { 
  SUPPORTED_LANGUAGES, 
  getSavedComposeLanguage, 
  saveComposeLanguage, 
  getSavedReadingLanguage, 
  saveReadingLanguage, 
  translateText,
  saveSentTranslation
} from '../lib/translator';
import { toast } from 'sonner';

interface ChatTranslationBarProps {
  hasAccess: boolean;
  currentDraft: string;
  onApplyTranslation: (text: string) => void;
  onSendDirectly: (text: string) => void;
  partnerLanguageHint?: string;
  currentUserId?: string;
  className?: string;
  variant?: 'user' | 'admin';
}

export default function ChatTranslationBar({
  hasAccess,
  currentDraft,
  onApplyTranslation,
  onSendDirectly,
  partnerLanguageHint,
  currentUserId,
  className = '',
  variant = 'user',
}: ChatTranslationBarProps) {
  const isAdmin = variant === 'admin';
  const [targetLang, setTargetLang] = useState<string>(() => {
    return getSavedComposeLanguage(currentUserId) || 'en';
  });

  const [readingLang, setReadingLang] = useState<string>(() => {
    return getSavedReadingLanguage(currentUserId) || 'en';
  });

  const [isTranslating, setIsTranslating] = useState(false);
  const [preview, setPreview] = useState<{ original: string; translated: string; targetName: string } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [composeDropdownOpen, setComposeDropdownOpen] = useState(false);
  const [readingDropdownOpen, setReadingDropdownOpen] = useState(false);

  useEffect(() => {
    const handleReadingChanged = (e: any) => {
      if (e.detail?.lang) {
        setReadingLang(e.detail.lang);
      }
    };
    window.addEventListener('rpm_reading_language_changed', handleReadingChanged);
    return () => window.removeEventListener('rpm_reading_language_changed', handleReadingChanged);
  }, []);

  // 100% Stealth: If user is not entitled, render absolutely nothing
  if (!hasAccess) return null;

  const handleSelectComposeLanguage = (code: string) => {
    setTargetLang(code);
    saveComposeLanguage(code, currentUserId);
    setComposeDropdownOpen(false);
    // If a preview was open, refresh translation for new language
    if (preview && currentDraft.trim()) {
      doTranslate(currentDraft, code);
    }
  };

  const handleSelectReadingLanguage = (code: string) => {
    setReadingLang(code);
    saveReadingLanguage(code, currentUserId);
    setReadingDropdownOpen(false);
    const matched = SUPPORTED_LANGUAGES.find(l => l.code === code);
    toast.success(`Incoming messages will now display in ${matched?.name || code}`);
  };

  const doTranslate = async (textToTranslate: string, langCode: string) => {
    const clean = textToTranslate.trim();
    if (!clean) {
      toast.info('Please type a message first to translate');
      return;
    }

    setIsTranslating(true);
    try {
      const res = await translateText(clean, langCode, 'auto');
      const targetObj = SUPPORTED_LANGUAGES.find(l => l.code === langCode);
      setPreview({
        original: clean,
        translated: res.text,
        targetName: targetObj?.name || langCode,
      });
    } catch (err: any) {
      toast.error('Could not translate draft: ' + (err.message || 'Network error'));
    } finally {
      setIsTranslating(false);
    }
  };

  const handleTranslateClick = () => {
    doTranslate(currentDraft, targetLang);
  };

  const handleSendTranslated = () => {
    if (!preview) return;
    saveSentTranslation(preview.translated, preview.original, preview.targetName);
    onSendDirectly(preview.translated);
    setPreview(null);
  };

  const handleApplyToInput = () => {
    if (!preview) return;
    saveSentTranslation(preview.translated, preview.original, preview.targetName);
    onApplyTranslation(preview.translated);
    setPreview(null);
  };

  const currentLangObj = SUPPORTED_LANGUAGES.find(l => l.code === targetLang) || SUPPORTED_LANGUAGES[0];
  const currentReadingObj = SUPPORTED_LANGUAGES.find(l => l.code === readingLang) || SUPPORTED_LANGUAGES[0];
  const partnerLangObj = partnerLanguageHint ? SUPPORTED_LANGUAGES.find(l => l.code === partnerLanguageHint) : null;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {/* ── PREVIEW CARD (Visible when translation generated) ────────────── */}
      {preview && (
        <div className={`rounded-2xl p-3 shadow-sm text-left border animate-in fade-in slide-in-from-bottom-2 duration-200 ${
          isAdmin
            ? 'bg-slate-50 border-slate-200'
            : 'bg-emerald-50/70 border-emerald-200/80'
        }`}>
          <div className={`flex items-center justify-between pb-1.5 border-b mb-2 ${
            isAdmin ? 'border-slate-200' : 'border-emerald-200/70'
          }`}>
            <div className={`flex items-center gap-1.5 text-xs font-bold ${
              isAdmin ? 'text-gray-900' : 'text-emerald-950'
            }`}>
              <Languages size={14} className={isAdmin ? 'text-gray-900' : 'text-[#00a884]'} />
              <span>Preview Translation ({preview.targetName})</span>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="p-1 hover:bg-black/5 rounded-lg text-gray-400 hover:text-gray-700 transition"
              title="Close preview"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="bg-white p-2 rounded-xl border border-slate-200/70">
              <span className="text-[10px] uppercase font-bold text-gray-400 block mb-0.5">Original (Draft)</span>
              <p className="text-gray-700 whitespace-pre-wrap">{preview.original}</p>
            </div>

            <div className={`text-white p-2 rounded-xl shadow-xs ${
              isAdmin ? 'bg-gray-900' : 'bg-[#00a884]'
            }`}>
              <span className={`text-[10px] uppercase font-bold block mb-0.5 ${
                isAdmin ? 'text-gray-300' : 'text-emerald-100'
              }`}>
                {currentLangObj.flag} Translated ({preview.targetName})
              </span>
              <p className="font-medium whitespace-pre-wrap">{preview.translated}</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mt-2.5 pt-2 border-t border-slate-200/60">
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-100 rounded-lg transition font-medium"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleApplyToInput}
              className={`px-2.5 py-1 text-xs bg-white border rounded-lg transition font-semibold flex items-center gap-1 ${
                isAdmin
                  ? 'text-gray-900 border-gray-300 hover:bg-gray-100'
                  : 'text-[#00a884] border-emerald-200 hover:bg-emerald-50'
              }`}
            >
              <Check size={12} /> Use in Input
            </button>
            <button
              type="button"
              onClick={handleSendTranslated}
              className={`px-3 py-1 text-xs text-white rounded-lg transition font-bold shadow-xs flex items-center gap-1 ${
                isAdmin
                  ? 'bg-gray-900 hover:bg-gray-800'
                  : 'bg-[#00a884] hover:bg-[#008f72]'
              }`}
            >
              <Send size={12} /> Send Translated
            </button>
          </div>
        </div>
      )}

      {/* ── COLLAPSIBLE HEADER STRIP ───────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 py-1 transition min-w-0"
        >
          <Languages size={13} className={isAdmin ? 'text-gray-900 shrink-0' : 'text-[#00a884] shrink-0'} />
          <span className="truncate">
            Translate: <strong className="text-slate-900">{currentLangObj.flag} {currentLangObj.code.toUpperCase()}</strong>
            <span className="text-slate-400 mx-1">·</span>
            Read: <strong className="text-slate-900">{currentReadingObj.flag} {currentReadingObj.code.toUpperCase()}</strong>
          </span>
          {expanded ? <ChevronDown size={13} className="text-slate-400 shrink-0" /> : <ChevronUp size={13} className="text-slate-400 shrink-0" />}
        </button>

        <button
          type="button"
          onClick={handleTranslateClick}
          disabled={!currentDraft.trim() || isTranslating}
          className={`flex items-center gap-1 px-2.5 py-1 disabled:opacity-40 rounded-lg font-bold transition text-[11px] border whitespace-nowrap shrink-0 ${
            isAdmin
              ? 'bg-gray-900 text-white border-gray-900 hover:bg-gray-800 disabled:hover:bg-gray-900'
              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200 disabled:hover:bg-emerald-50'
          }`}
        >
          {isTranslating ? (
            <>
              <RefreshCw size={11} className="animate-spin" />
              <span>Translating...</span>
            </>
          ) : (
            <>
              <Languages size={11} />
              <span>Translate &amp; Preview</span>
            </>
          )}
        </button>
      </div>

      {/* ── EXPANDED LANGUAGE PICKERS ──────────────────────────────────────── */}
      {expanded && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 pb-0.5 text-xs">
          {/* Outgoing target language selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setComposeDropdownOpen(!composeDropdownOpen);
                setReadingDropdownOpen(false);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium transition text-[11px] border border-slate-200/80 whitespace-nowrap"
              title="Select language to translate your outgoing message into"
            >
              <Languages size={12} className={isAdmin ? 'text-gray-900' : 'text-[#00a884]'} />
              <span>Draft:</span>
              <span className="font-bold text-slate-900 flex items-center gap-1">
                <span>{currentLangObj.flag}</span>
                <span>{currentLangObj.name}</span>
              </span>
              <ChevronDown size={11} className="text-slate-400" />
            </button>

            {composeDropdownOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setComposeDropdownOpen(false)} />
                <div className="absolute left-0 bottom-full mb-1 z-50 w-56 max-h-64 overflow-y-auto bg-white rounded-2xl shadow-xl border border-gray-100 p-1.5 divide-y divide-gray-50">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Draft Translation Target
                  </div>
                  <div className="py-1">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => handleSelectComposeLanguage(lang.code)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition ${
                          targetLang === lang.code
                            ? isAdmin
                              ? 'bg-gray-100 text-gray-900 font-bold'
                              : 'bg-emerald-50 text-emerald-700 font-bold'
                            : 'hover:bg-gray-50 text-gray-700'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-sm">{lang.flag}</span>
                          <span>{lang.name}</span>
                        </span>
                        <span className="text-[10px] text-gray-400">{lang.nativeName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Reading language preference selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setReadingDropdownOpen(!readingDropdownOpen);
                setComposeDropdownOpen(false);
              }}
              className="flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium transition text-[11px] border border-slate-200/80 whitespace-nowrap"
              title="Language you want to read all incoming messages in"
            >
              <BookOpen size={12} className={isAdmin ? 'text-gray-900' : 'text-[#00a884]'} />
              <span>Read in:</span>
              <span className="font-bold text-slate-900 flex items-center gap-1">
                <span>{currentReadingObj.flag}</span>
                <span>{currentReadingObj.name}</span>
              </span>
              <ChevronDown size={11} className="text-slate-400" />
            </button>

            {readingDropdownOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setReadingDropdownOpen(false)} />
                <div className="absolute left-0 bottom-full mb-1 z-50 w-56 max-h-64 overflow-y-auto bg-white rounded-2xl shadow-xl border border-gray-100 p-1.5 divide-y divide-gray-50">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Default Reading Language
                  </div>
                  <div className="py-1">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => handleSelectReadingLanguage(lang.code)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition ${
                          readingLang === lang.code
                            ? isAdmin
                              ? 'bg-gray-100 text-gray-900 font-bold'
                              : 'bg-emerald-50 text-emerald-700 font-bold'
                            : 'hover:bg-gray-50 text-gray-700'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-sm">{lang.flag}</span>
                          <span>{lang.name}</span>
                        </span>
                        <span className="text-[10px] text-gray-400">{lang.nativeName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Hint if partner's browser language is detected */}
          {partnerLangObj && targetLang !== partnerLangObj.code && (
            <button
              type="button"
              onClick={() => handleSelectComposeLanguage(partnerLangObj.code)}
              className={`text-[10px] hover:underline flex items-center gap-1 ${
                isAdmin ? 'text-gray-700' : 'text-[#00a884]'
              }`}
              title={`Partner uses ${partnerLangObj.name} browser`}
            >
              <span>Match recipient ({partnerLangObj.flag} {partnerLangObj.name})</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
