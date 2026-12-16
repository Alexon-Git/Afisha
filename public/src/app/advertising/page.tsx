import { PlacementForm } from '../../components/PlacementForm';
import { pageMetadata } from '../../domain/seo';

export const metadata = pageMetadata('Размещение — Бизнес Афиша', 'Заявка на публикацию события, партнёрство или рекламу.', '/advertising', false);

export default function AdvertisingPage() {
  return <main id="main" className="shell main narrow-page">
    <h1>Заявка на размещение</h1>
    <p className="intro">Оставьте заявку — менеджер свяжется с вами и обсудит условия размещения.</p>
    <PlacementForm />
  </main>;
}
