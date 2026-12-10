const SHELL_VERSION = 'long-way-shell-v13';

export async function prepareOffline(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('caches' in window)) return false;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'});
    await navigator.serviceWorker.ready;
    // Do not claim an old worker's cache is ready while a newer shell is installing.
    const pending = registration.installing || registration.waiting || (registration.active?.state === 'activating' ? registration.active : null);
    if (pending && pending.state !== 'activated') {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { pending.removeEventListener('statechange', change); reject(new Error('Offline update timed out.')); }, 120000);
        const change = () => {
          if (pending.state === 'activated' || pending.state === 'redundant') {
            clearTimeout(timer); pending.removeEventListener('statechange', change);
            pending.state === 'activated' ? resolve() : reject(new Error('Offline update failed.'));
          }
        };
        pending.addEventListener('statechange', change); change();
      });
    }
    const worker = registration.active;
    if (!worker) return false;
    // The first render can precede service worker activation: explicitly save its JS, CSS and fonts.
    const urls = [...new Set([
      ...Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]')).map(n => n.src),
      ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[href]')).map(n => n.href),
      ...performance.getEntriesByType('resource').map(resource => resource.name),
    ].filter(url => url.startsWith(location.origin + '/_next/')))];
    if (!urls.some(url => /\.js(?:\?|$)/.test(url)) || !urls.some(url => /\.css(?:\?|$)/.test(url))) return false;
    return await new Promise(resolve => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => { channel.port1.close(); resolve(false); }, 120000);
      channel.port1.onmessage = event => {
        clearTimeout(timeout); channel.port1.close();
        resolve(Boolean(event.data?.ready) && event.data?.version === SHELL_VERSION);
      };
      worker.postMessage({ type:'CACHE_URLS', urls }, [channel.port2]);
    });
  } catch { return false; }
}
