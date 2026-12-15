import { Link } from 'react-router-dom';
import { useSeo } from '@/lib/seo';

const DESCRIPTION = 'Monitorea las OLT, MikroTik, routers y switches de tu proveedor de internet, recibe avisos por WhatsApp cuando algo se cae y administra clientes y cobros.';

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'ISP Cloud',
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: DESCRIPTION,
};

export default function Landing() {
  useSeo({ title: 'ISP Cloud | Monitoreo y gestión para proveedores de internet', description: DESCRIPTION, path: '/', jsonLd });
  return (
    <div className="landing">
      <h1>Entérate de que un equipo se cayó antes de que te llamen los clientes</h1>
      <p>ISP Cloud vigila los equipos de tu red, te avisa por WhatsApp y guarda el historial de cada caída.</p>
      <Link className="cta" to="/admin">Entrar al panel</Link>
      <ul>
        <li><strong>Monitoreo.</strong> Latencia, pérdida de paquetes y disponibilidad de OLT, MikroTik, routers, switches y servidores.</li>
        <li><strong>Avisos por WhatsApp.</strong> Caídas, recuperaciones y degradación, con las plantillas aprobadas de tu cuenta de Meta.</li>
        <li><strong>Historial.</strong> Cada incidente con su duración y los eventos de cada equipo.</li>
        <li><strong>Administración.</strong> Clientes, conexiones, cortes, cobros, finanzas y tareas del equipo.</li>
      </ul>
    </div>
  );
}