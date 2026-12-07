import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'The Long Way — Family Road Trip', short_name: 'The Long Way',
    description: 'Our 23-day Australia family road trip, ready for the road.',
    start_url: '/', scope: '/', display: 'standalone',
    background_color: '#101c1d', theme_color: '#101c1d',
    icons: [
      { src:'/icons/icon-192.png', sizes:'192x192', type:'image/png' },
      { src:'/icons/icon-512.png', sizes:'512x512', type:'image/png', purpose:'any' },
    ],
  };
}
