import { useEffect, useState } from 'react';
import { EngagementRow, Promotion, PromotionPayload, promotionsApi, SiteConfig } from '../services/api';
import { eventInputToInstant, instantToEventInput } from '../utils/eventTime';

const empty = (): PromotionPayload => ({ event_id: null, external_url: null, image_url: null, title: '', cta: 'Подробнее', starts_at: null, ends_at: null, sort_order: 0, is_active: false, is_ad: false, label: null, erid: null });

export default function PromotionsAdmin() {
  const [items, setItems] = useState<Promotion[]>([]);
  const [rows, setRows] = useState<EngagementRow[]>([]);
  const [settings, setSettings] = useState<SiteConfig>({ telegram_url: null, utm_source: 'business-afisha' });
  const [form, setForm] = useState<PromotionPayload>(empty);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [promotions, config, engagement] = await Promise.all([promotionsApi.list(), promotionsApi.settings(), promotionsApi.engagement()]);
    setItems(promotions.data); setSettings(config.data); setRows(engagement.data);
  };
  useEffect(() => { void load().catch(() => setError('Не удалось загрузить размещения.')); }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (editing) await promotionsApi.update(editing, form);
      else await promotionsApi.create(form);
      setEditing(null); setForm(empty()); await load(); setMessage('Размещение сохранено.');
    } catch { setError('Проверьте ссылку, период, изображение и маркировку.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    if (!window.confirm('Удалить размещение?')) return;
    try { await promotionsApi.delete(id); await load(); } catch { setError('Не удалось удалить размещение.'); }
  };
  const upload = async (file?: File) => {
    if (!file) return;
    try { const result = await promotionsApi.upload(file); setForm(value => ({ ...value, image_url: result.data.image_url })); }
    catch { setError('Не удалось загрузить изображение.'); }
  };
  const metric = (type: 'event' | 'promotion', id: number, kind: 'view' | 'click') => rows.find(row => row.target_type === type && row.target_id === id && row.kind === kind)?.count || 0;
  return <main className="p-6 space-y-8 max-w-5xl">
    <h2 className="text-2xl font-bold">Размещения и настройки</h2>
    {error && <p role="alert" className="text-red-700">{error}</p>}{message && <p role="status">{message}</p>}
    <section className="bg-white p-5 rounded shadow space-y-3" aria-label="Настройки сайта">
      <h3 className="text-lg font-semibold">Настройки сайта</h3>
      <label className="block">Telegram URL<input className="input-field" type="url" placeholder="https://t.me/channel" value={settings.telegram_url || ''} onChange={e => setSettings(v => ({ ...v, telegram_url: e.target.value || null }))} /></label>
      <label className="block">UTM source бренда<input className="input-field" value={settings.utm_source} onChange={e => setSettings(v => ({ ...v, utm_source: e.target.value }))} /></label>
      <button className="btn-primary" onClick={async () => { try { await promotionsApi.saveSettings(settings); setMessage('Настройки сохранены.'); setError(''); } catch { setError('Telegram должен быть ссылкой https://t.me/имя, UTM source — латиница, цифры и дефис.'); } }}>Сохранить настройки</button>
    </section>
    <section className="bg-white p-5 rounded shadow space-y-3" aria-label="Рекламная карусель">
      <h3 className="text-lg font-semibold">Карусель</h3>
      <p>Публично видны только активные размещения в заданный период. Рекламные объявления требуют маркировку и ERID.</p>
      <form className="space-y-3" onSubmit={save}>
        <div className="grid md:grid-cols-2 gap-3">
          <label>Заголовок<input required maxLength={200} className="input-field" value={form.title} onChange={e => setForm(v => ({ ...v, title: e.target.value }))} /></label>
          <label>Текст кнопки<input required maxLength={80} className="input-field" value={form.cta} onChange={e => setForm(v => ({ ...v, cta: e.target.value }))} /></label>
          <label>ID опубликованного события<input type="number" min="1" className="input-field" value={form.event_id ?? ''} onChange={e => setForm(v => ({ ...v, event_id: e.target.value ? Number(e.target.value) : null, external_url: null }))} /></label>
          <label>Или внешняя ссылка<input type="url" className="input-field" value={form.external_url || ''} onChange={e => setForm(v => ({ ...v, external_url: e.target.value || null, event_id: null }))} /></label>
          <label>Начало · Новосибирск<input type="datetime-local" className="input-field" value={form.starts_at ? instantToEventInput(form.starts_at) : ''} onChange={e => setForm(v => ({ ...v, starts_at: e.target.value ? eventInputToInstant(e.target.value) : null }))} /></label>
          <label>Окончание · Новосибирск<input type="datetime-local" className="input-field" value={form.ends_at ? instantToEventInput(form.ends_at) : ''} onChange={e => setForm(v => ({ ...v, ends_at: e.target.value ? eventInputToInstant(e.target.value) : null }))} /></label>
          <label>Порядок<input type="number" className="input-field" value={form.sort_order} onChange={e => setForm(v => ({ ...v, sort_order: Number(e.target.value) }))} /></label>
          <label>Изображение<input type="file" accept="image/jpeg,image/png,image/webp" className="input-field" onChange={e => void upload(e.target.files?.[0])} />{form.image_url && <span>{form.image_url}</span>}</label>
          <label>Маркировка<input className="input-field" value={form.label || ''} onChange={e => setForm(v => ({ ...v, label: e.target.value || null }))} /></label>
          <label>ERID<input className="input-field" value={form.erid || ''} onChange={e => setForm(v => ({ ...v, erid: e.target.value || null }))} /></label>
        </div>
        <label className="block"><input type="checkbox" checked={form.is_ad} onChange={e => setForm(v => ({ ...v, is_ad: e.target.checked }))} /> Реклама</label>
        <label className="block"><input type="checkbox" checked={form.is_active} onChange={e => setForm(v => ({ ...v, is_active: e.target.checked }))} /> Активно</label>
        <button className="btn-primary" disabled={busy} type="submit">{editing ? 'Сохранить размещение' : 'Добавить размещение'}</button>
        {editing && <button type="button" className="btn-secondary ml-2" onClick={() => { setEditing(null); setForm(empty()); }}>Отмена</button>}
      </form>
      <ul className="space-y-2">{items.map(item => <li key={item.id} className="border-t pt-2 flex justify-between gap-3"><span>{item.title} · {item.is_active ? 'активно' : 'выключено'} · просмотры {metric('promotion', item.id, 'view')} · переходы {metric('promotion', item.id, 'click')}</span><span><button className="btn-secondary" onClick={() => { setEditing(item.id); const { id, ...payload } = item; setForm(payload); }}>Изменить</button> <button className="btn-secondary" onClick={() => void remove(item.id)}>Удалить</button></span></li>)}</ul>
    </section>
    <section className="bg-white p-5 rounded shadow"><h3 className="text-lg font-semibold">Переходы к регистрации</h3><p>Просмотры и переходы — запросы сайта, не продажи и не уникальные люди.</p><ul>{rows.filter(row => row.target_type === 'event' && row.kind === 'click').map(row => <li key={row.target_id}>Событие {row.target_id}: просмотры {metric('event', row.target_id, 'view')}, переходы {row.count}</li>)}</ul></section>
  </main>;
}
