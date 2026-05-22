import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ZyntheraProvider, useAuth } from './context/ZyntheraContext';
import Index from './pages/index';
import Admin from './pages/admin';
import Therapist from './pages/therapist';
import Patient from './pages/patient';

const ProtectedRoute = ({ children, allowedRole }) => {
    const { user } = useAuth();
    if (!user) return <Navigate to="/" />;
    if (allowedRole && user.role !== allowedRole) return <Navigate to={`/${user.role}`} />;
    return children;
};

export default function App() {
    return (
        <ZyntheraProvider>
            <Router>
                <Routes>
                    <Route path="/" element={<Index />} />
                    <Route path="/admin" element={<ProtectedRoute allowedRole="admin"><Admin /></ProtectedRoute>} />
                    <Route path="/therapist" element={<ProtectedRoute allowedRole="therapist"><Therapist /></ProtectedRoute>} />
                    <Route path="/patient" element={<ProtectedRoute allowedRole="patient"><Patient /></ProtectedRoute>} />
                </Routes>
            </Router>
        </ZyntheraProvider>
    );
}