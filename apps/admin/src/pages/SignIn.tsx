import { APP_NAME } from '@marketplace/core'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText, isDemo } from '../api'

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
        <h1 className="text-2xl font-bold">{APP_NAME} admin</h1>
        {send.isSuccess ? (
          <label className="flex flex-col gap-1.5 font-semibold">
            6-digit code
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
              {isDemo ? 'Preview: type any 6 digits.' : `Sent to ${email.trim()}.`}
            </span>
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 font-semibold">
            Email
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
          {send.isSuccess ? 'Sign in' : 'Send the code'}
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
            Use another email
          </button>
        )}
      </form>
    </main>
  )
}
