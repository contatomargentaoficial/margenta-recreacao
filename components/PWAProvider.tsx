'use client';

import { useEffect } from 'react';

export function PWAProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js')
        .then((registration) => {
          console.log('SW registered:', registration.scope);

          // Check for updates periodically
          setInterval(() => {
            registration.update();
          }, 60 * 60 * 1000); // Every hour
        })
        .catch((error) => {
          console.log('SW registration failed:', error);
        });

      // Handle offline/online events
      window.addEventListener('online', () => {
        console.log('App is online');
        // Trigger sync if needed
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'SYNC' });
        }
      });

      window.addEventListener('offline', () => {
        console.log('App is offline');
      });
    }

    // Permissão de notificação: só pedir quando o push estiver pronto e a pessoa tocar num botão.
    // Pedir ao abrir a página faz muita gente negar para sempre (e no iPhone nem funciona).
  }, []);

  return <>{children}</>;
}