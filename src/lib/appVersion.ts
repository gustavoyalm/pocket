import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

declare const __APP_VERSION__: string;
declare const __BUILD_TIME__: string;

// No APK o versionCode são os minutos desde 01/01/2026 UTC (android/app/build.gradle)
const CODE_EPOCH = Date.UTC(2026, 0, 1);

export type AppVersion = { version: string; builtAt: Date | null; native: boolean };

/** Versão do app e quando foi gerado: do Android no APK, do build do Vite na web. */
export function useAppVersion(): AppVersion {
  const [info, setInfo] = useState<AppVersion>({
    version: __APP_VERSION__,
    builtAt: new Date(__BUILD_TIME__),
    native: false,
  });
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    App.getInfo()
      .then(({ version, build }) => {
        const minutes = Number(build);
        setInfo({
          version,
          builtAt: Number.isFinite(minutes) && minutes > 1 ? new Date(CODE_EPOCH + minutes * 60_000) : null,
          native: true,
        });
      })
      .catch(() => {});
  }, []);
  return info;
}

const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function versionLabel({ version, builtAt, native }: AppVersion) {
  return [`versão ${version}`, builtAt && `${native ? 'APK gerado' : 'publicado'} em ${fmt.format(builtAt)}`]
    .filter(Boolean)
    .join(' · ');
}
