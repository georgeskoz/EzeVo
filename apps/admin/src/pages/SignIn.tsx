import { APP_NAME } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { LanguageSwitch } from '../LanguageSwitch'
import { api, errorText, isDemo } from '../api'
import { t } from '../lang'
import logo from '../logo.svg'

export function SignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const send = useMutation({ mutationFn: () => api.sendCode(email.trim()) })
  const verify = useMutation({ mutationFn: () => api.verifyCode(email.trim(), code.trim()) })
  const step = send.isSuccess ? verify : send

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <form
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-line bg-white p-6"
        onSubmit={(event) => {
          event.preventDefault()
          step.mutate()
        }}
      >
        <img src={logo} alt="" className="size-12" />
        <h1 className="text-2xl font-bold">{t(`${APP_NAME} admin`, `Administration ${APP_NAME}`)}</h1>
        {send.isSuccess ? (
          <label className="flex flex-col gap-1.5 font-semibold">
            {t('6-digit code', 'Code à 6 chiffres')}
            <input
              key="code"
              className="input font-normal"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <span className="text-sm font-normal text-muted">
              {isDemo
                ? t('Preview: type any 6 digits.', 'Aperçu : entrez 6 chiffres au choix.')
                : t(`Sent to ${email.trim()}.`, `Envoyé à ${email.trim()}.`)}
            </span>
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 font-semibold">
            {t('Email', 'Courriel')}
            <input
              key="email"
              className="input font-normal"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {step.error && (
          <p role="alert" className="text-danger">
            {errorText(step.error)}
          </p>
        )}
        <button type="submit" className="button" disabled={step.isPending}>
          {send.isSuccess ? t('Sign in', 'Se connecter') : t('Send the code', 'Envoyer le code')}
        </button>
        {send.isSuccess && (
          <button
            type="button"
            className="button-plain"
            onClick={() => {
              setCode('')
              verify.reset()
              send.reset()
            }}
          >
            {t('Use another email', 'Utiliser une autre adresse')}
          </button>
        )}
        <LanguageSwitch className="text-brand" />
      </form>
    </main>
  )
}
