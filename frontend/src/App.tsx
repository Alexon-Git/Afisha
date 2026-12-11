import React from 'react';
import { BrowserRouter as Router, Navigate, Outlet, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import ImportDashboard from './pages/ImportDashboard';
import SimpleImportDashboard from './pages/SimpleImportDashboard';
import ArticlesAdmin from './pages/ArticlesAdmin';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';
import PlacementRequestsAdmin from './pages/PlacementRequestsAdmin';
import PromotionsAdmin from './pages/PromotionsAdmin';
import ProtectedRoute from './components/ProtectedRoute';
import { AdminLayout } from './components/AdminLayout';
import OrganizersAdmin from './pages/OrganizersAdmin';

const ProtectedAdmin = () => <ProtectedRoute><AdminLayout title="Управление"><Outlet /></AdminLayout></ProtectedRoute>;

function App() {
  return (
    <Router basename="/admin">
      <div className="App">
        <Routes>
          <Route path="/login" element={<AdminLogin />} />
          <Route element={<ProtectedAdmin />}>
            <Route index element={<Navigate to="/events" replace />} />
            <Route path="/events" element={<AdminDashboard key="events-list" section="events" embedded />} />
            <Route path="/events/new" element={<AdminDashboard key="event-create" section="events" embedded />} />
            <Route path="/events/:id/edit" element={<AdminDashboard key="event-edit" section="events" embedded />} />
            <Route path="/categories" element={<AdminDashboard key="categories-list" section="categories" embedded />} />
            <Route path="/organizers" element={<OrganizersAdmin />} />
            <Route path="/import" element={<SimpleImportDashboard />} />
            <Route path="/import/advanced" element={<ImportDashboard />} />
            <Route path="/articles" element={<ArticlesAdmin />} />
            <Route path="/placement-requests" element={<PlacementRequestsAdmin />} />
            <Route path="/promotions" element={<PromotionsAdmin />} />
          </Route>
        </Routes>
        <Toaster 
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#363636',
              color: '#fff',
            },
          }}
        />
      </div>
    </Router>
  );
}

export default App;
