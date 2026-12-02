import React, { useEffect, useMemo, useState } from 'react';
import { Organizer, organizersApi } from '../services/api';

export default function OrganizersAdmin() {
  const [items, setItems] = useState<Organizer[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Organizer | null>(null);
  const [form, setForm] = useState({ name: '', public_contact: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = () => organizersApi.getAll().then(({ data }) => setItems(data));
  useEffect(() => { load().catch(() => setError('Не удалось загрузить организаторов.')); }, []);
  const visible = useMemo(() => items.filter(item => item.name.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'))), [items, query]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      if (editing) await organizersApi.update(editing.id, form); else await organizersApi.create(form);
      setEditing(null); setForm({ name: '', public_contact: '' }); await load();
    } catch (reason: any) {
      const detail = reason?.response?.data?.detail;
      setError(detail?.fields?.name || detail?.message || 'Не удалось сохранить организатора.');
    } finally { setBusy(false); }
  };
  return <main className="space-y-6"><h2 className="text-2xl font-bold">Организаторы</h2>
    <input aria-label="Поиск организаторов" className="input-field" placeholder="Поиск по названию" value={query} onChange={e => setQuery(e.target.value)} />
    <form onSubmit={save} className="space-y-3 rounded-lg bg-white p-4 shadow-sm"><h3>{editing ? 'Редактировать' : 'Новый'} организатор</h3>
      <label className="block">Название *<input className="input-field" required value={form.name} onChange={e => setForm(v => ({ ...v, name: e.target.value }))} /></label>
      <label className="block">Публичный контакт *<input className="input-field" required value={form.public_contact} onChange={e => setForm(v => ({ ...v, public_contact: e.target.value }))} /></label>
      {error && <p role="alert" className="text-red-600">{error}</p>}<button disabled={busy} className="btn-primary">{busy ? 'Сохранение…' : 'Сохранить'}</button>
    </form>
    <ul className="divide-y rounded-lg bg-white shadow-sm">{visible.map(item => <li key={item.id} className="flex justify-between p-4"><span><strong>{item.name}</strong><br />{item.public_contact}</span><button className="btn-secondary" onClick={() => { setEditing(item); setForm({ name: item.name, public_contact: item.public_contact || '' }); }}>Редактировать</button></li>)}</ul>
  </main>;
}
