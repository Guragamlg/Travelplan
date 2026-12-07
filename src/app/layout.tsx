import type { Metadata, Viewport } from 'next';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'The Long Way | Our family road trip',
  description: 'The family field guide to 23 days on Australia’s east coast.',
  manifest:'/manifest.webmanifest',
  appleWebApp: {capable:true, statusBarStyle:'black-translucent', title:'The Long Way'},
  icons: {icon:'/icons/icon.svg', apple:'/icons/apple-touch-icon.png'},
};
export const viewport: Viewport = {themeColor:'#101c1d', width:'device-width', initialScale:1, viewportFit:'cover'};
export default function RootLayout({ children }: {children:React.ReactNode}) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
