import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import './drivers.css';
import './features.css';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import AdminLayout from './admin/AdminLayout';
import BookingsAdmin from './admin/BookingsAdmin';
import CalendarAdmin from './admin/CalendarAdmin';
import CarsAdmin from './admin/CarsAdmin';
import CustomersAdmin from './admin/CustomersAdmin';
import DriversAdmin from './admin/DriversAdmin';
import Overview from './admin/Overview';
import MaintenanceAdmin from './admin/MaintenanceAdmin';
import MessagesAdmin from './admin/MessagesAdmin';
import PaymentsAdmin from './admin/PaymentsAdmin';
import PromosAdmin from './admin/PromosAdmin';
import ReviewsAdmin from './admin/ReviewsAdmin';
import BookingsPage from './pages/BookingsPage';
import DriverPage from './pages/DriverPage';
import CarDetailPage from './pages/CarDetailPage';
import CarsPage from './pages/CarsPage';
import LandingPage from './pages/LandingPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';

// The map library is only needed on one admin page, so keep it out of the main bundle.
const LiveMap = lazy(() => import('./admin/LiveMap'));

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<LandingPage />} />
        <Route path="cars" element={<CarsPage />} />
        <Route path="cars/:id" element={<CarDetailPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="bookings" element={<BookingsPage />} />
        </Route>
        <Route element={<ProtectedRoute role="driver" />}>
          <Route path="driver" element={<DriverPage />} />
        </Route>
        <Route
          path="*"
          element={
            <div className="center pad">
              <h1>Page not found</h1>
              <Link to="/cars">Back to all cars</Link>
            </div>
          }
        />
      </Route>
      {/* The admin panel has its own shell (sidebar + top bar), so it sits outside the public Layout. */}
      <Route element={<ProtectedRoute role="admin" />}>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Overview />} />
          <Route path="bookings" element={<BookingsAdmin />} />
          <Route path="payments" element={<PaymentsAdmin />} />
          <Route path="cars" element={<CarsAdmin />} />
          <Route path="maintenance" element={<MaintenanceAdmin />} />
          <Route path="drivers" element={<DriversAdmin />} />
          <Route path="live" element={
              <Suspense fallback={<p className="a-muted">Loading map…</p>}>
                <LiveMap />
              </Suspense>
            }
          />
          <Route path="customers" element={<CustomersAdmin />} />
          <Route path="calendar" element={<CalendarAdmin />} />
          <Route path="promos" element={<PromosAdmin />} />
          <Route path="reviews" element={<ReviewsAdmin />} />
          <Route path="messages" element={<MessagesAdmin />} />
        </Route>
      </Route>
    </Routes>
  );
}
