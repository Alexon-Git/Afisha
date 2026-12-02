import React, { useEffect, useState } from 'react';
import { PlacementRequest, placementRequestsApi } from '../services/api';

const types = { event: 'Мероприятие', advertising: 'Реклама', partnership: 'Партнёрство' };

export default function PlacementRequestsAdmin() {
  const [items, setItems] = useState<PlacementRequest[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => { placementRequestsApi.list().then(r => setItems(r.data.items)).catch(() => setError(true)); }, []);
  return <main className="max-w-7xl mx-auto p-6 space-y-4">
    <a href="/admin/">К мероприятиям</a>
    <h1 className="text-2xl font-bold">Заявки на размещение</h1>
    <p className="text-sm text-gray-600">Демонстрационный список. Контакты доступны только администратору.</p>
    {error && <p role="alert" className="text-red-700">Не удалось загрузить заявки</p>}
    <ul className="divide-y bg-white rounded shadow">
      {!error && items.length === 0 && <li className="p-4">Заявок пока нет</li>}
      {items.map(item => <li key={item.id} className="p-4 space-y-1">
        <strong>{types[item.request_type]}</strong> · {item.contact_name} · {item.contact_email}
        {item.organization && <div>{item.organization}</div>}
        <p className="whitespace-pre-wrap">{item.message}</p>
        <small>{new Date(item.created_at).toLocaleString('ru-RU')} · {item.status}</small>
      </li>)}
    </ul>
  </main>;
}
