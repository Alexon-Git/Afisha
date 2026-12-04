import { PlacementForm } from '../../components/PlacementForm';
import { pageMetadata } from '../../domain/seo';

export const metadata = pageMetadata('Размещение — Бизнес Афиша', 'Тестовая заявка на публикацию события, партнёрство или рекламу.', '/advertising', false);

export default function AdvertisingPage() {
  return <main id="main" className="shell main narrow-page">
    <p className="eyebrow">Демонстрационный контур</p>
    <h1>Заявка на размещение</h1>
    <p className="intro">Форма проверяет редакционный путь заявки. Она не принимает оплату, не запускает рекламу и предназначена только для вымышленных тестовых данных.</p>
    <PlacementForm />
  </main>;
}
