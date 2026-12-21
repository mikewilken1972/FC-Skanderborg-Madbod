import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { LogIn, User } from 'lucide-react';
import { PublicView } from './components/PublicView';
import { AdminView } from './components/AdminView';
import { ShiftHelpersView } from './components/ShiftHelpersView';
import { MyShiftsView } from './components/MyShiftsView';
import { SwapBoardView } from './components/SwapBoardView';
import { VolunteerAuthView } from './components/VolunteerAuthView';
import { AdminAuthProvider, useAdminAuth } from './lib/adminAuth';
import { VolunteerAuthProvider, useVolunteerAuth } from './lib/volunteerAuth';

function TopBar({ isAdminPage }: { isAdminPage: boolean }) {
  const location = useLocation();
  const { isAdmin, currentAdmin } = useAdminAuth();
  const { volunteerUser, displayName } = useVolunteerAuth();

  const isHome = location.pathname === '/' || location.pathname.startsWith('/event/');
  const isSwap = location.pathname === '/vagtbytte';
  const isMyShifts = location.pathname === '/mine-vagter';
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isLoginRoute = location.pathname === '/login';

  const firstName = (displayName || volunteerUser?.email || 'Konto').split(' ')[0];

  return (
    <header
      className={`text-white border-b transition-colors no-print ${
        isAdminPage
          ? 'bg-slate-900 border-slate-950'
          : 'bg-blue-900 border-blue-950/60'
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-sm sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <span className="w-8 h-8 bg-yellow-400 rounded-full flex items-center justify-center font-extrabold text-xs text-blue-950 shrink-0">
            FCS
          </span>
          <span className="hidden md:inline">FC Skanderborg Madbod 2026</span>
          <span className="md:hidden">FCS Madbod</span>
        </Link>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto">
          <Link
            to="/"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isHome
                ? 'border-yellow-400 text-white font-semibold'
                : isAdminPage
                  ? 'border-transparent text-slate-300 hover:text-white'
                  : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Vagtplaner
          </Link>
          <Link
            to="/vagtbytte"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isSwap
                ? 'border-yellow-400 text-white font-semibold'
                : isAdminPage
                  ? 'border-transparent text-slate-300 hover:text-white'
                  : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Vagtbytte
          </Link>
          <Link
            to="/mine-vagter"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isMyShifts
                ? 'border-yellow-400 text-white font-semibold'
                : isAdminPage
                  ? 'border-transparent text-slate-300 hover:text-white'
                  : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Mine vagter
          </Link>
          <Link
            to="/admin"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isAdminRoute
                ? 'border-yellow-400 text-white font-semibold'
                : isAdmin
                  ? 'border-transparent text-yellow-300 hover:text-white'
                  : isAdminPage
                    ? 'border-transparent text-slate-300 hover:text-white'
                    : 'border-transparent text-blue-200/80 hover:text-white'
            }`}
            title={isAdmin && currentAdmin ? `Admin: ${currentAdmin.name}` : 'Admin login'}
          >
            Admin
          </Link>
        </nav>

        {/* Zone 3: Single primary Volunteer Login / Account action */}
        <div className="flex items-center shrink-0">
          {volunteerUser ? (
            <Link
              to="/login"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 max-w-[140px] ${
                isLoginRoute
                  ? 'bg-yellow-400 text-blue-950'
                  : isAdminPage
                    ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    : 'bg-blue-800 hover:bg-blue-700 text-white border border-blue-700'
              }`}
              title={`Logget ind som ${displayName || volunteerUser.email}`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{firstName}</span>
            </Link>
          ) : (
            <Link
              to="/login"
              state={{ from: location.pathname }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                isLoginRoute
                  ? 'bg-white text-blue-950'
                  : 'bg-yellow-400 hover:bg-yellow-300 text-blue-950'
              }`}
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Log ind</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function AppShell() {
  const location = useLocation();
  const { isAdmin } = useAdminAuth();
  const isAdminPage =
    location.pathname.startsWith('/admin') ||
    (location.pathname.startsWith('/shift/') && isAdmin);

  return (
    <div
      className={`min-h-screen font-sans text-slate-900 flex flex-col transition-colors print:bg-white ${
        isAdminPage ? 'bg-slate-200' : 'bg-slate-50'
      }`}
    >
      <TopBar isAdminPage={isAdminPage} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <Routes>
          <Route path="/" element={<PublicView />} />
          <Route path="/event/:eventId" element={<PublicView />} />
          <Route path="/vagtbytte" element={<SwapBoardView />} />
          <Route path="/mine-vagter" element={<MyShiftsView />} />
          <Route path="/login" element={<VolunteerAuthView />} />
          <Route path="/admin" element={<AdminView />} />
          <Route path="/shift/:shiftId/helpers" element={<ShiftHelpersView />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <VolunteerAuthProvider>
      <AdminAuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AdminAuthProvider>
    </VolunteerAuthProvider>
  );
}
