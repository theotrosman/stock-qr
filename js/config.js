/* ===== LO QUE SE CAMBIA PARA CADA NEGOCIO =====
   Con SUPABASE_URL vacío, la aplicación anda en modo demo: datos inventados que quedan solo en este navegador.
   La clave de acá es la publicable (sb_publishable_…): se puede ver, porque lo que protege los datos son las reglas de la base.
   La secreta (sb_secret_…) va solo en Vercel, nunca en un archivo. */
window.CONFIG = {
  NEGOCIO: 'Ferretería Demo',
  COLOR: '#0f7a55',
  WHATSAPP: '',            // con código de país y sin el +, por ejemplo 5491122334455. Vacío: el pedido llega igual, sin abrir WhatsApp
  SUPABASE_URL: '',
  SUPABASE_KEY: '',
};
