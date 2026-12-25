import type { Bucket } from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { t } from './lang'

function File({ bucket, path, label }: { bucket: Bucket; path: string; label: string }) {
  const [notImage, setNotImage] = useState(false)
  const url = useQuery({
    queryKey: ['file', bucket, path],
    queryFn: () => api.fileUrl(bucket, path),
    staleTime: 30 * 60_000,
  })
  if (url.isError) return <p role="alert">{t('This file could not be opened.', 'Ce fichier n’a pas pu être ouvert.')}</p>
  if (!url.data) return <div className="h-32 w-32 rounded-lg bg-line" />
  return (
    <a
      href={url.data}
      target="_blank"
      rel="noreferrer"
      className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-lg border border-line text-center text-sm font-semibold text-brand"
    >
      {notImage ? (
        `${t('Open', 'Ouvrir')} ${label}`
      ) : (
        <img
          src={url.data}
          alt={label}
          className="h-full w-full object-cover"
          onError={() => setNotImage(true)}
        />
      )}
    </a>
  )
}

/** Private photos and documents, opened through short-lived links. */
export function Files(props: { bucket: Bucket; paths: string[]; label: string }) {
  if (!props.paths.length) return null
  return (
    <div className="flex flex-wrap gap-3">
      {props.paths.map((path) => (
        <File key={path} bucket={props.bucket} path={path} label={props.label} />
      ))}
    </div>
  )
}
