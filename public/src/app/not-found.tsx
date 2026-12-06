import { notFoundMetadata } from '../domain/seo';

export const metadata = notFoundMetadata();

export default function NotFound() {
  return <main id="main" className="shell main"><p className="eyebrow">404</p>
    <h1>Страница не найдена</h1><p>Проверьте адрес или <a href="/">вернитесь на главную</a>.</p></main>;
}
