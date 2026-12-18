/* LeadChecker – konfiguracja Tailwind Play CDN (wspólna dla wszystkich stron).
   Użycie w <head>, PRZED skryptem Tailwinda:
     <script src="/js/tailwind-config.js"></script>
     <script src="https://cdn.tailwindcss.com"></script>
   Preflight wyłączony, żeby Tailwind nie zmieniał wyglądu istniejących stron. */
window.tailwind = window.tailwind || {};
window.tailwind.config = {
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        granat: '#0F172A',
        grafit: '#1E293B',
        akcent: { DEFAULT: '#2563EB', ciemny: '#1D4ED8', tlo: '#EFF6FF' },
        sukces: { DEFAULT: '#10B981', tlo: '#ECFDF5', tekst: '#047857' },
        tlo: '#F8FAFC',
        ramka: '#E2E8F0'
      },
      fontFamily: {
        sans: ['Poppins', 'Segoe UI', 'system-ui', '-apple-system', 'Arial', 'sans-serif']
      },
      borderRadius: { karta: '12px' }
    }
  }
};
