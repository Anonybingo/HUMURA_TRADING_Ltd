'use client';

import { CircleCheck, Paperclip } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { FieldError } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { shrinkImage } from '@/lib/images';
import { AVATAR_ACCEPT, DOCUMENT_ACCEPT, MAX_UPLOAD_BYTES } from '@/lib/upload-limits';
import { useFailure } from '../../auth/use-failure';

/** A photo or a document: checked and shrunk here, uploaded at once, and re-checked by the server. */
export function UploadField({
  kind,
  label,
  hint,
  value,
  onChange,
  error,
  removable = true,
}: {
  kind: 'photo' | 'document';
  label: string;
  hint?: string;
  value: string;
  /** The storage path, and for photos the picture itself (to show on the pass preview). */
  onChange: (path: string, preview?: Blob) => void;
  error?: string;
  removable?: boolean;
}) {
  const t = useTranslations('Onboarding.files');
  const errorText = useErrorText();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string>();
  const [pending, setPending] = useState(false);
  const { show, message } = useFailure();

  async function pick(file: File) {
    show(null);
    setPending(true);
    let body: Blob = file;
    if (kind === 'photo') {
      body = (await shrinkImage(file, { maxSide: 640, type: 'image/webp', quality: 0.85 })) ?? file;
    } else if (file.type.startsWith('image/') && file.size > MAX_UPLOAD_BYTES) {
      body =
        (await shrinkImage(file, { maxSide: 2400, type: 'image/jpeg', quality: 0.85 })) ?? file;
    }
    if (body.size > MAX_UPLOAD_BYTES) {
      setPending(false);
      return show({ code: 'file_too_large' });
    }
    const form = new FormData();
    form.append('file', body, file.name);
    const result = await callApi<{ path: string }>(
      `/api/v1/uploads/${kind === 'photo' ? 'avatar' : 'document'}`,
      {
        form,
      },
    );
    setPending(false);
    if (!result.ok) return show(result);
    setName(file.name);
    onChange(result.data.path, kind === 'photo' ? body : undefined);
  }

  const shown = message ?? errorText(error);
  return (
    <div>
      <p id={`${id}-label`} className="text-sm font-semibold">
        {label}
      </p>
      {hint ? <p className="mt-0.5 text-sm text-steel-700">{hint}</p> : null}
      <div
        className={`mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-card p-3 ${
          shown ? 'border-crimson-600' : 'border-steel-300'
        }`}
      >
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-upload={kind}
          accept={kind === 'photo' ? AVATAR_ACCEPT : DOCUMENT_ACCEPT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pick(file);
          }}
        />
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          {pending ? (
            <>
              <PendingPlaceholder inline /> {t('uploading')}
            </>
          ) : value ? (
            <>
              <CircleCheck aria-hidden className="size-5 shrink-0 text-verdict-verified" />
              <span className="truncate">{name ?? t('uploaded')}</span>
            </>
          ) : (
            <>
              <Paperclip aria-hidden className="size-5 shrink-0 text-steel-500" />
              <span className="text-steel-700">{t('hint')}</span>
            </>
          )}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-describedby={`${id}-label`}
          onClick={() => input.current?.click()}
        >
          {value ? t('replace') : kind === 'photo' ? t('choosePhoto') : t('choose')}
        </Button>
        {value && removable && !pending ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-describedby={`${id}-label`}
            onClick={() => {
              setName(undefined);
              onChange('');
            }}
          >
            {t('remove')}
          </Button>
        ) : null}
      </div>
      <FieldError>{shown}</FieldError>
    </div>
  );
}
