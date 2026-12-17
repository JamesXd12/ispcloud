import { Link } from 'react-router-dom';
import { useSeo } from '@/lib/seo';

const DESCRIPTION = 'Clientes, facturas, pagos, cortes y tareas de tu proveedor de internet en un solo lugar, desde la computadora o el celular.';

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'ISP Cloud',
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: DESCRIPTION,
};

export default function Landing() {
  useSeo({ title: 'ISP Cloud | Administración para proveedores de internet', description: DESCRIPTION, path: '/', jsonLd });
  return (
    <div className="landing">
      <h1>Sabe quién te debe y qué tienes que hacer hoy</h1>
      <p>ISP Cloud ordena el día a día de un proveedor de internet pequeño, sin hojas de cálculo.</p>
      <Link className="cta" to="/admin">Entrar al panel</Link>
      <ul>
        <li><strong>Clientes.</strong> Su plan, contacto, ubicación, deuda y notas en una sola ficha.</li>
        <li><strong>Cobranza.</strong> Genera las facturas del mes, registra pagos completos o parciales y marca cortes.</li>
        <li><strong>Tareas.</strong> Instalaciones y soportes que tu equipo inicia y completa desde el celular.</li>
      </ul>
    </div>
  );
}
