import { useEffect } from 'react';

interface SeoOptions { title: string; description: string; noindex?: boolean; path?: string; jsonLd?: object }

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

/** Aplica título, descripción, robots y Open Graph por página. */
export function useSeo({ title, description, noindex = false, path = '/', jsonLd }: SeoOptions) {
  useEffect(() => {
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('name', 'robots', noindex ? 'noindex,nofollow' : 'index,follow');
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', 'website');
    setMeta('property', 'og:url', `https://isp-cloud.example.com${path}`);
    let script: HTMLScriptElement | null = null;
    if (jsonLd && !noindex) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.text = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }
    return () => { script?.remove(); };
  }, [title, description, noindex, path, jsonLd]);
}
