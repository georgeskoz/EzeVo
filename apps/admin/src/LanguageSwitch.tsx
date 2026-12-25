import { setLang, t, useLang } from './lang'

export function LanguageSwitch({ className = '' }: { className?: string }) {
  const lang = useLang()
  const other = lang === 'fr' ? 'en' : 'fr'
  return (
    <button
      type="button"
      lang={other}
      className={`min-h-[44px] self-start font-semibold underline ${className}`}
      onClick={() => setLang(other)}
    >
      {t('Français', 'English')}
    </button>
  )
}
