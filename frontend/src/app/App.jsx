import { Outlet } from 'react-router-dom';
import { ToastProvider } from '../shared/ui/index.jsx';

export function App() {
  return (
    <ToastProvider>
      <Outlet />
    </ToastProvider>
  );
}
