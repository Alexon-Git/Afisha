import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, Calendar, Menu, X, Tag, Users } from 'lucide-react';
import { PLACEMENT_REQUESTS_UPDATED_EVENT, placementRequestsApi } from '../services/api';

interface AdminLayoutProps {
  children: React.ReactNode;
  title: string;
}

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { label: 'Мероприятия', path: '/events', icon: <Calendar className="h-5 w-5" /> },
  { label: 'Категории', path: '/categories', icon: <Tag className="h-5 w-5" /> },
  { label: 'Организаторы', path: '/organizers', icon: <Users className="h-5 w-5" /> },
  { label: 'Импорт', path: '/import', icon: <Calendar className="h-5 w-5" /> },
  { label: 'Статьи', path: '/articles', icon: <Calendar className="h-5 w-5" /> },
  { label: 'Размещения', path: '/promotions', icon: <Calendar className="h-5 w-5" /> },
  { label: 'Заявки', path: '/placement-requests', icon: <Calendar className="h-5 w-5" /> },
];

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children, title }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newRequests, setNewRequests] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () => {
      if (!placementRequestsApi) return;
      placementRequestsApi.list()
        .then(({ data }) => { if (active) setNewRequests(Number(data?.new_count) || 0); })
        .catch(() => {});
    };
    load();
    window.addEventListener(PLACEMENT_REQUESTS_UPDATED_EVENT, load);
    const timer = window.setInterval(load, 30000);
    return () => {
      active = false;
      window.removeEventListener(PLACEMENT_REQUESTS_UPDATED_EVENT, load);
      window.clearInterval(timer);
    };
  }, [location.pathname]);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    navigate('/login');
  };

  const isActive = (path: string) => {
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center space-x-3">
              <div className="bg-primary-600 p-2 rounded-lg">
                <Calendar className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Админ-панель</h1>
                <p className="text-sm text-gray-600">{title}</p>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden p-2 rounded-lg hover:bg-gray-100"
              >
                {mobileMenuOpen ? (
                  <X className="h-6 w-6 text-gray-600" />
                ) : (
                  <Menu className="h-6 w-6 text-gray-600" />
                )}
              </button>
              <button
                onClick={handleLogout}
                className="flex items-center space-x-2 px-3 py-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
                aria-label="Выйти"
              >
                <LogOut className="h-5 w-5" />
                <span className="hidden sm:inline text-sm font-medium">Выйти</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="flex h-[calc(100vh-73px)]">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'block' : 'hidden'
          } md:block w-full md:w-64 bg-white border-r border-gray-200 overflow-y-auto`}
        >
          <nav className="p-4 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.path}
                aria-current={isActive(item.path) ? 'page' : undefined}
                onClick={() => {
                  navigate(item.path);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors text-left ${
                  isActive(item.path)
                    ? 'bg-primary-50 text-primary-600 font-medium'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.path === '/placement-requests' && newRequests > 0 && (
                  <span
                    data-testid="placement-requests-badge"
                    aria-label={`Новых заявок: ${newRequests}`}
                    className="ml-auto inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
                  >
                    {newRequests > 99 ? '99+' : newRequests}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
