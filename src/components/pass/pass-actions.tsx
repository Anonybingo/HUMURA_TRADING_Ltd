'use client';

import { Download, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { QRCodeCanvas } from 'qrcode.react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';

/** Print the pass, or save the QR as a large PNG for a phone's photo library. */
export function PassActions({ code, qrPayload }: { code: string; qrPayload: string }) {
  const t = useTranslations('Pass');
  const canvas = useRef<HTMLCanvasElement>(null);

  const download = () =>
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `HUMURA ${code} QR.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');

  return (
    <div className="flex flex-wrap justify-center gap-3 md:justify-start print:hidden">
      <Button onClick={() => window.print()}>
        <Printer aria-hidden />
        {t('print')}
      </Button>
      <Button variant="outline" onClick={download}>
        <Download aria-hidden />
        {t('download')}
      </Button>
      <QRCodeCanvas
        ref={canvas}
        value={qrPayload}
        level="Q"
        size={1024}
        marginSize={4}
        className="hidden"
        aria-hidden
      />
    </div>
  );
}
